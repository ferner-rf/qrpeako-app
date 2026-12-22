// FT8 / FT4 on the clock: cuts the board's audio into slots for the decoder (worker) and keys the board for the QSO's messages.
// Timing and sample-time mapping are those of the old app (measured on the air there).
import { radio } from './radio.js?v=60a3b03';
/* global FT8, FT4 */
export const MODES = {
  FT8: { slot: 15, decodeAt: 13.6, len: 180000, need: 120000, txWin: 2.0, txEnd: 14.2, lib: () => FT8, load: 'ft8 load', bw: 50, mid: 22 },
  FT4: { slot: 7.5, decodeAt: 6.0, len: 90000, need: 66000, txWin: 1.0, txEnd: 6.6, lib: () => FT4, load: 'ft4 load', bw: 83, mid: 31 },
};
// 250 ms clock in a worker: page timers are throttled in a hidden tab, the board ends a TX without the keepalive
export const every250 = (() => {
  const subs = new Set(); let w = null;
  try { w = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 250)'], { type: 'text/javascript' }))); w.onmessage = () => subs.forEach(f => f()); } catch (e) { w = null; }
  return f => { if (!w) { const id = setInterval(f, 250); return () => clearInterval(id); } subs.add(f); return () => subs.delete(f); };
})();

export class Digi {
  // onSlot({ slot, parity, decodes, ms, note }), onChange(), onError(text)
  constructor(qso, cb) { Object.assign(this, { qso, cb, mode: 'FT8', on: false, ring: new Float32Array(12000 * 40), next: -1, offs: null, offsAt: 0, lastSlot: 0, busy: false, worker: null, tx: null, txSlot: 0, hz: 1500 });
    setInterval(() => { this.decodeTick(); this.txTick(); }, 100); }
  get m() { return MODES[this.mode]; }
  parity(t) { return Math.floor(t / this.m.slot) % 2; }
  start(mode) { this.mode = mode; this.on = true; this.offs = null; this.next = -1; this.lastSlot = 0; }
  audio({ first, s }) {
    if (!this.on) return;
    if (this.next >= 0 && (first < this.next - 12000 || first > this.next + 12000)) this.offs = null;     // stream restarted
    for (let i = 0; i < s.length; i++) this.ring[(first + i) % this.ring.length] = s[i] / 32768;
    this.next = first + s.length;
    const now = Date.now() / 1000, est = now - this.next / 12000;      // wall clock of sample 0, from the least delayed frame
    if (this.offs === null || est < this.offs || est > this.offs + 0.25 || now - this.offsAt > 30) { this.offs = est; this.offsAt = now; }
  }
  decodeTick() {
    if (!this.on || !radio.link || this.busy) return;
    const m = this.m, now = Date.now() / 1000, slot = Math.floor(now / m.slot) * m.slot, parity = this.parity(slot);
    if (now - slot < m.decodeAt || slot === this.lastSlot) return;
    this.lastSlot = slot;
    if (this.txSlot === slot) return;                                   // our own transmission
    if (this.offs === null) return this.cb.onSlot({ slot, parity, decodes: [], note: 'No sound from the radio' });
    const i0 = Math.round((slot - this.offs) * 12000), N = this.ring.length, audio = new Float32Array(m.len); let have = 0;
    for (let i = 0; i < m.len; i++) { const k = i0 + i; if (k < this.next - N + 1 || k >= this.next || k < 0) continue; audio[i] = this.ring[k % N]; have++; }
    if (have < m.need) return this.cb.onSlot({ slot, parity, decodes: [], note: 'Slot not complete' });
    if (!this.worker) {
      this.worker = new Worker('ft8worker.js?v=60a3b03');
      this.worker.onmessage = ({ data: r }) => { this.busy = false; if (r.mode === this.mode) this.cb.onSlot({ slot: r.slot, parity: this.parity(r.slot), decodes: r.decodes, ms: r.ms, note: '' }); };
      this.worker.onerror = e => { this.busy = false; this.cb.onError('Decoder: ' + e.message); };
    }
    this.busy = true;
    const fast = matchMedia('(pointer: coarse)').matches ? this.mode === 'FT8' ? { stall: 4, maxCand: 160, maxCand2: 100, passes: 5, peaks: 1 } : { stall: 4, maxCand: 120, passes: 4, peaks: 1 } : {};
    this.worker.postMessage({ slot, mode: this.mode, audio, opt: { fmin: 150, fmax: 3100, dial: radio.wanted, my: this.qso.my || '', ...fast } }, [audio.buffer]);
  }
  txTick() {
    const m = this.m, now = Date.now() / 1000, slot = Math.floor(now / m.slot) * m.slot, into = now - slot;
    if (this.tx) { if (!radio.link || now > this.tx.end || (!radio.transmitting && now - this.tx.at > 2)) this.finish(); return; }
    // 0.3 s after the slot start (the TX sequence takes ~0.2 s); the last slot's decode may still change the message
    if (!this.on || !radio.link || !this.qso.on || radio.transmitting || this.txSlot === slot || into < 0.3 || into > m.txWin || this.busy) return;
    const msg = this.qso.next(this.parity(slot)); if (!msg) return;
    const e = m.lib().encode(msg);
    if (!e) { this.qso.stop(); this.cb.onError(`"${msg}" cannot be sent in ${this.mode}.`); return; }
    this.txSlot = slot;
    radio.cmd(`${m.load} ${this.hz} ${Array.from(e.tones).join('')}`, true); radio.cmd('ptt on');
    this.tx = { msg, at: now, end: slot + m.txEnd, ka: every250(() => radio.cmd('ptt ka', true)) };
    this.cb.onChange();
  }
  finish(aborted) {
    const t = this.tx; if (!t) return;
    t.ka(); this.tx = null;
    if (radio.transmitting) radio.cmd('ptt off', true);
    if (!aborted) {
      // ended long before the message was over: the board stopped it, do not count it as sent
      if (Date.now() / 1000 < t.end - 2.5) { this.qso.stop(); }
      else { if (radio.link && radio.link.hint) radio.link.hint({ sent: t.msg }); this.qso.sent(); }
    }
    this.cb.onChange();
  }
  halt() { this.qso.stop(); this.finish(true); this.cb.onChange(); }
}
