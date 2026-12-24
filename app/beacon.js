// WSPR: listens to every 2-minute period (decoder in wsprworker.js) and, while the beacon is on, sends in a random share of
// them: 'wspr load' + PTT 0.9 s after the even minute; the board ends the transmission after 110.6 s.
import { radio } from './radio.js?v=77670042';
import { every250 } from './digi.js?v=77670042';
/* global WSPR */
export const DBM = [0, 3, 7, 10, 13, 17, 20, 23, 27, 30, 33, 37, 40, 43, 47, 50, 53, 57, 60];
export const toDbm = w => { const d = 10 * Math.log10(Math.max(1e-3, w) * 1000); return DBM.reduce((a, b) => Math.abs(b - d) < Math.abs(a - d) ? b : a); };
export const PERIOD = 120, HALF = 3;                       // half of the signal's width, Hz
const RATE = 12000, LEN = 114 * RATE;

export class Beacon {
  // cb: onPeriod({ period, spots, note }), onChange(), onError(text), station() -> { call, grid, w }, reason() -> why the board stopped or ''
  // now, decode, random: replaced in the test
  constructor(cb) {
    Object.assign(this, { cb, on: false, sending: false, tx: null, ring: new Float32Array(RATE * 130), next: -1, offs: null, offsAt: 0, last: 0, busy: false, txPeriod: 0, decided: 0, first: false,
      hz: 1500, auto: true, share: 20, now: cb.now || (() => Date.now() / 1000), random: cb.random || Math.random });
    this.decode = cb.decode || (m => this.work(m)); if (!cb.now) every250(() => this.tick());
  }
  start() { this.on = true; this.offs = null; this.next = -1; this.last = 0; this.since = Math.floor(this.now() / PERIOD) * PERIOD; }
  stop() { this.halt(); this.on = false; }
  audio({ first, s }) {                                    // sample numbers against the clock as in digi.js
    if (!this.on) return;
    if (this.next >= 0 && (first < this.next - RATE || first > this.next + RATE)) this.offs = null;
    for (let i = 0; i < s.length; i++) this.ring[(first + i) % this.ring.length] = s[i] / 32768;
    if (this.offs === null) this.from = first;             // older samples in the ring belong to another stream
    this.next = first + s.length;
    const now = this.now(), est = now - this.next / RATE;
    if (this.offs === null || est < this.offs || est > this.offs + 0.25 || now - this.offsAt > 30) { this.offs = est; this.offsAt = now; }
  }
  work(m) {
    if (!this.worker) { this.worker = new Worker('wsprworker.js?v=77670042'); this.worker.onmessage = e => this.result(e.data); this.worker.onerror = e => { this.busy = false; this.cb.onError('Decoder: ' + e.message); }; }
    this.worker.postMessage(m, [m.audio.buffer]);
  }
  result(r) { this.busy = false; if (this.on && r.period >= this.since) this.cb.onPeriod({ period: r.period, spots: r.spots, ms: r.ms, note: '' }); }
  tick() {
    const now = this.now(), period = Math.floor(now / PERIOD) * PERIOD, into = now - period;
    if (this.on && radio.link && !this.busy && into >= 114.3 && period !== this.last) {
      this.last = period; const none = note => this.cb.onPeriod({ period, spots: [], note });
      if (this.txPeriod === period) none('Own transmission');
      else if (this.offs === null) none('No sound from the radio');
      else {
        const i0 = Math.round((period - this.offs) * RATE), N = this.ring.length, audio = new Float32Array(LEN); let have = 0;
        for (let i = 0; i < LEN; i++) { const k = i0 + i; if (k < this.next - N + 1 || k >= this.next || k < this.from) continue; audio[i] = this.ring[k % N]; have++; }
        if (have < 100 * RATE) none('Started in the middle, not decoded'); else { this.busy = true; this.decode({ period, audio }); }
      }
    }
    this.txTick(now, period, into);
  }
  /* ---- transmit */
  begin() { this.sending = this.first = true; this.decided = 0; this.cb.onChange(); }        // the next even minute transmits, then the share decides
  txTick(now, period, into) {
    const t = this.tx;
    if (t) {
      if (radio.transmitting) t.seen = true;
      if (!radio.link || now > t.period + 114 || (!radio.transmitting && now - t.at > 2)) {
        const early = now < t.period + 109, why = this.cb.reason(); this.finish();
        if (early) { this.sending = false; this.cb.onError(`The beacon is off: the radio stopped transmitting${why ? ` (${why})` : ''}.`); this.cb.onChange(); }
      }
      return;
    }
    if (!this.on || !this.sending || !radio.link || into < 0.9 || into > 3 || this.decided === period) return;
    this.decided = period;
    if (radio.transmitting || (!this.first && (this.txPeriod === period - PERIOD || this.random() * 100 >= this.share))) return;
    const s = this.cb.station(), dbm = toDbm(s.w), e = WSPR.encode(s.call, s.grid, dbm);
    if (!e) { this.sending = false; this.cb.onError(`WSPR cannot send "${s.call} ${s.grid}": it needs a call such as OE3XYZ and a locator.`); return this.cb.onChange(); }
    this.first = false; this.txPeriod = period;
    radio.cmd(`wspr load ${(this.hz - 1.5 * WSPR.TONE_HZ).toFixed(2)} ${Array.from(e.symbols).join('')}`, true); radio.cmd('ptt on');
    this.tx = { period, at: now, msg: `${s.call} ${s.grid} ${dbm} dBm`, ka: every250(() => radio.cmd('ptt ka', true)) }; this.cb.onChange();
  }
  finish() { const t = this.tx; if (!t) return; t.ka(); this.tx = null; if (radio.transmitting) radio.cmd('ptt off', true); this.cb.onChange(); }
  halt() { const was = this.sending || this.tx; this.sending = false; this.finish(); if (was) this.cb.onChange(); }
  // TX frequency: the middle of the widest gap between the stations heard
  free(spots) { const f = [1420, ...spots.filter(x => x > 1420 && x < 1580).sort((a, b) => a - b), 1580]; let b = 0; for (let i = 1; i < f.length; i++) if (f[i] - f[i - 1] > f[b + 1] - f[b]) b = i - 1; if (this.auto && !this.tx) this.hz = Math.round((f[b] + f[b + 1]) / 2); }
}
