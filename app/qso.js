// One FT8 / FT4 contact as a state machine, without radio, clock or page: node host/test/qso_test.js
// Roles: 'cq' (CQ, report, RR73) and 'answer' (locator, R report, 73). The caller asks next() at the start of each slot,
// says sent() after the transmission and feeds every decoded slot into heard().
const CALL = /^(?=.*\d)(?=.*[A-Z])[A-Z0-9]{1,}(\/[A-Z0-9]+)*$/;
export const isGrid = w => /^[A-R]{2}[0-9]{2}$/.test(w || '') && w !== 'RR73';
export const report = snr => { const v = Math.max(-30, Math.min(49, Math.round(snr))); return (v < 0 ? '-' : '+') + String(Math.abs(v)).padStart(2, '0'); };

// who sends what to whom; from is '' for free text and unresolved hashed calls
export function parse(text) {
  const w = text.trim().split(/\s+/), bare = c => (c || '').replace(/^<|>$/g, '');
  if (w[0] === 'CQ') {
    const g = isGrid(w[w.length - 1]) ? w.pop() : '', from = w.length > 1 ? bare(w[w.length - 1]) : '';
    return { cq: true, to: 'CQ', from: CALL.test(from) ? from : '', grid: g, rest: '', dir: w.length > 2 ? w[1] : '' };
  }
  const to = bare(w[0]), from = bare(w[1]), rest = w.slice(2).join(' ');
  if (!CALL.test(from) || !(CALL.test(to) || /^<?\.\.\.>?$/.test(w[0]))) return { cq: false, to: '', from: '', grid: '', rest: text };
  return { cq: false, to, from, grid: isGrid(rest.replace(/^R /, '')) ? rest.replace(/^R /, '') : '', rest };
}
export const STEPS = { cq: ['cq', 'rpt', 'rr73'], answer: ['grid', 'rrpt', '73'] };
const LIMIT = { cq: 10, '73': 1 };

export class Qso {
  constructor({ onEnd = () => {}, onLog = () => {} } = {}) { Object.assign(this, { onEnd, onLog, my: '', grid: '', keepCq: false }); this.reset(); }
  reset() { Object.assign(this, { on: false, role: '', his: '', hisGrid: '', step: '', parity: 0, tries: 0, snr: null, sentRpt: '', rcvd: '', got: '', logged: false, hold: false, callers: [], sentOnce: false }); }
  get message() {
    const { his: h, my, sentRpt: r } = this;
    return { cq: `CQ ${my} ${this.grid}`, grid: `${h} ${my} ${this.grid}`, rpt: `${h} ${my} ${r}`, rrpt: `${h} ${my} R${r}`, rr73: `${h} ${my} RR73`, 73: `${h} ${my} 73` }[this.step] || '';
  }
  go(step) { if (step !== this.step) { this.tries = 0; this.sentOnce = false; } this.step = step; }
  cq(parity) { const c = this.callers; this.reset(); Object.assign(this, { on: true, role: 'cq', parity, callers: c }); this.go('cq'); }
  // answer whoever sent this decode; d = { text, snr }, parity = the slot parity it was heard in. false: nobody to answer
  answer(d, parity) {
    const p = parse(d.text);
    if (!p.from || p.from === this.my) return false;
    const c = this.callers.filter(x => x.from !== p.from);
    this.reset();
    Object.assign(this, { on: true, his: p.from, hisGrid: p.grid, parity: 1 - parity, snr: d.snr, sentRpt: report(d.snr), callers: c });
    if (p.to === this.my) { this.role = /^(R[+-]\d\d|)$/.test(p.rest) || p.grid ? 'cq' : 'answer'; this.reply(p, d); }
    else { this.role = 'answer'; this.go('grid'); }
    return true;
  }
  reply(p, d) {
    this.got = p.rest; this.hold = false; this.snr = d.snr;
    const x = p.rest;
    if (p.grid || x === '') { this.hisGrid = p.grid || this.hisGrid; this.sentRpt = report(d.snr); this.go('rpt'); }
    else if (/^[+-]\d\d$/.test(x)) { this.rcvd = x; this.sentRpt = report(d.snr); this.go('rrpt'); }
    else if (/^R[+-]\d\d$/.test(x)) { this.rcvd = x.slice(1); this.step === 'rr73' && (this.sentOnce = false, this.tries = 0); this.go('rr73'); this.log(); }
    else if (x === 'RR73' || x === 'RRR') { this.log(); this.go('73'); }
    else if (x === '73') { this.log(); this.end('done'); }
  }
  // all decodes of one slot (an empty list counts: "nothing came back")
  heard(decodes, parity) {
    const list = decodes.map(d => ({ d, p: parse(d.text) })), mine = list.filter(x => this.my && x.p.to === this.my && x.p.from);
    const waiting = this.on && this.role === 'cq' && !this.his;
    if (waiting && mine.length) {
      const first = mine.filter(x => x.p.grid || x.p.rest === '' || /^[+-]\d\d$/.test(x.p.rest)).sort((a, b) => b.d.snr - a.d.snr)[0];
      if (first) { this.his = first.p.from; this.parity = 1 - parity; }
    }
    for (const x of mine) if (x.p.from !== this.his) {
      this.callers = this.callers.filter(c => c.from !== x.p.from);
      if (!/73$|^RRR$/.test(x.p.rest)) this.callers.push({ from: x.p.from, grid: x.p.grid, d: x.d, parity });
    }
    if (this.callers.length > 8) this.callers = this.callers.slice(-8);
    if (!this.on || !this.his || parity === this.parity) return;
    const his = list.filter(x => x.p.from === this.his), toMe = his.find(x => x.p.to === this.my);
    if (toMe) return this.reply(toMe.p, toMe.d);
    if (his.length) this.hold = !his[0].p.cq && !/73$/.test(his[0].p.rest);       // busy with somebody else: wait
    if (this.step === 'rr73' && this.sentOnce) this.end('done');                  // no repeat came: the RR73 was heard
  }
  // message for the slot that begins now, or ''
  next(parity) {
    if (!this.on || parity !== this.parity || this.hold) return '';
    if (this.tries >= (LIMIT[this.step] || 6)) { this.end(this.step === '73' ? 'done' : 'no answer'); return ''; }
    return this.message;
  }
  sent() { this.tries++; this.sentOnce = true; if (this.step === '73') this.end('done'); }
  // the operator chooses what goes out next
  pick(step) { if (!this.role || !STEPS[this.role].includes(step) || step !== 'cq' && !this.his) return; this.tries = 0; this.sentOnce = false; this.step = step; this.hold = false; this.on = true; }
  log() { if (!this.logged && this.his) { this.logged = true; this.onLog({ call: this.his, grid: this.hisGrid, sent: this.sentRpt, rcvd: this.rcvd }); } }
  stop() { this.on = false; }
  end(why) {
    const { role, his, parity, callers } = this, again = why === 'done' && role === 'cq' && this.keepCq;
    this.on = false; this.onEnd(why, his);
    if (!again) return;
    const c = callers.pop();
    if (c) this.answer(c.d, c.parity); else this.cq(parity);
  }
}
// quietest place for the own signal: middle of a gap near 1500 Hz; freqs = audio Hz heard lately
export function freeHz(freqs, bw = 50) {
  const f = [250, ...freqs.filter(x => x > 200 && x < 2800).sort((a, b) => a - b), 2750];
  let best = 1500, score = -1e9;
  for (let i = 1; i < f.length; i++) {
    const a = f[i - 1] + (i > 1 ? bw : 0), z = f[i] - bw, w = z - a;
    if (w < bw) continue;
    const m = Math.max(a + Math.min(w / 2, 100), Math.min(z - Math.min(w / 2, 100), 1500)), s = Math.min(w, 200) - Math.abs(m - 1500) / 8;
    if (s > score) { score = s; best = m; }
  }
  return Math.round(best);
}
