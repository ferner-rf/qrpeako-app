// CW decoder for one signal in the 12 kS/s receive audio (CW mode: the station at about 600 Hz). Own algorithm:
//   1. channels: every 5 ms the power in 25 ms windows at 25 Hz steps over the passband
//   2. pitch: the channel with the most keyed power (a steady carrier does not count), near 600 Hz preferred
//   3. noise: median of the channels beside the station, at the same moment. The AGC moves signal and noise alike and
//      clicks are in all channels, so neither looks like a key
//   4. every step gives log p(key down) / p(key up) (Rice against Rayleigh), no hard threshold
//   5. a Viterbi search over dots, dashes, gaps and the tree of valid characters, for each speed in a bank; the speed
//      whose best path explains the last seconds best gives the text. Silence costs nothing and a character has to
//      earn its place, so noise gives no text.
// onText(text, info) gets characters and spaces about 1.8 s late; tail() is the text since then,
// which may still change. info = { wpm, snrDb, pitch, open, uncertain }.
(function (root) {
'use strict';
const MORSE = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--',
  N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', '/': '-..-.', '=': '-...-', '+': '.-.-.', '-': '-....-',
};
const DECODE = Object.fromEntries(Object.entries(MORSE).map(([c, m]) => [m, c]));
DECODE['...-.-'] = '<SK>'; DECODE['-.--.'] = '<KN>'; DECODE['.-...'] = '<AS>'; DECODE['........'] = '<HH>';

const CODE = Object.fromEntries(Object.entries(DECODE).map(([m, c]) => [c, m]));

const FS = 12000, HOP = 60, WIN = 300, STEP_S = HOP / FS;      // 5 ms steps, 25 ms Hann window (60 Hz)
const F0 = 300, DF = 25, NCH = 25;                             // channels 300 ... 900 Hz
const HIST = 1024;                                             // steps kept (5.1 s), a power of two
const AHEAD = 120;                                             // the level is taken from 0.6 s before to 0.6 s after a step (fading)
const LATE = 240;                                              // text is final 1.2 s after that
const DROP = 1.6, SURE = 2.8;                                    // evidence per dot length: below it no text / uncertain
const SPEEDS = []; for (let w = 10; w < 46; w *= 1.09) SPEEDS.push(w);

// tree of the characters: node 0 is the root; per node parent, dash or dot, character, log probability
const NODES = [{ code: '', p: -1 }];
{ const at = { '': 0 };
  for (const code of Object.keys(DECODE).sort((a, b) => a.length - b.length)) for (let k = 1; k <= code.length; k++) {
    const c = code.slice(0, k); if (!(c in at)) { at[c] = NODES.length; NODES.push({ code: c, p: at[c.slice(0, -1)], dash: c.endsWith('-') }); }
  }
  // rough share of the characters in contacts (letters, then digits and signs)
  const share = { E: 9, T: 8, A: 5, N: 6, I: 5, O: 4, S: 5, R: 5, D: 5, C: 4, Q: 3, K: 4, U: 3, M: 3, L: 3, H: 3, G: 2.5, F: 2.5, W: 2.5, B: 2, P: 2, Y: 2, V: 2, X: 1.5, Z: 1.5, J: 1.5 };
  let sum = 0; for (const n of NODES) if (DECODE[n.code]) { n.ch = DECODE[n.code]; n.w = share[n.ch] || (/\d/.test(n.ch) ? 1.5 : n.ch.length > 1 ? 0.15 : 0.5); sum += n.w; }
  for (const n of NODES) n.lp = n.ch ? Math.log(n.w / sum) : -Infinity;
}
const NN = NODES.length;

// ln I0(x)
const lnI0 = x => x < 3.75 ? Math.log(1 + (y => y * (3.5156229 + y * (3.0899424 + y * (1.2067492 + y * (0.2659732 + y * (0.0360768 + y * 0.0045813))))))((x / 3.75) ** 2))
  : x - 0.5 * Math.log(2 * Math.PI * x) + Math.log(1 + 0.125 / x + 0.0703 / (x * x));

// the search at one speed
class Track {
  constructor(wpm) {
    this.wpm = wpm; const u = this.u = 1.2 / wpm / STEP_S;
    const table = (mu, s, lo, hi, share) => {
      const a = Math.max(2, Math.round(lo * u)), b = Math.max(a, Math.round(hi * u)), t = { a, lp: [] };
      for (let d = a; d <= b; d++) t.lp.push(Math.log(share) - 0.5 * (Math.log(d / (mu * u)) / s) ** 2 - Math.log(d * s * 2.507));
      return t;
    };
    this.dot = table(1, 0.2, 0.55, 1.7, 0.5); this.dash = table(3, 0.17, 1.9, 4.6, 0.5);
    this.gap = table(1, 0.24, 0.45, 1.8, 0.75); this.chr = table(3, 0.24, 1.8, 5, 0.2);
    this.word = Math.round(5 * u); this.lpWord = Math.log(0.05) - Math.log(4 * u);
    this.end = Array.from({ length: NN }, () => new Float64Array(HIST).fill(-Infinity));     // a mark ended here
    this.start = Array.from({ length: NN }, () => new Float64Array(HIST).fill(-Infinity));   // a mark may start here
    this.endP = Array.from({ length: NN }, () => new Array(HIST).fill(null));                // text before the open character
    this.startP = Array.from({ length: NN }, () => new Array(HIST).fill(null));
    this.done = new Float64Array(HIST).fill(-Infinity); this.doneP = new Array(HIST).fill(null);
    this.top = new Float64Array(HIST).fill(-Infinity); this.topN = new Int16Array(HIST);
    this.off = 0; this.long = Math.round(5.5 * u); this.car = -Infinity; this.carP = null; this.idle = 0; this.idleP = null; this.best = 0; this.bestP = null; this.bestN = 0; this.score = 0;
  }
  step(t, C) {
    const M = HIST - 1, i = t & M, c = C[i];
    // marks that end now
    let bd = -Infinity, bn = 0;
    for (let n = 1; n < NN; n++) {
      const nd = NODES[n], tb = nd.dash ? this.dash : this.dot, S = this.start[nd.p], lp = tb.lp; let b = -Infinity, bi = 0;
      for (let k = 0, d = tb.a; k < lp.length && d <= t; k++, d++) { const j = (t - d) & M, v = S[j] + lp[k] - C[j]; if (v > b) { b = v; bi = j; } }
      b += c; this.end[n][i] = b; this.endP[n][i] = b > -Infinity ? this.startP[nd.p][bi] : null;
      if (b + nd.lp > bd) { bd = b + nd.lp; bn = n; }
    }
    this.done[i] = bd; this.doneP[i] = bd > -Infinity ? { prev: this.endP[bn][i], ch: NODES[bn].ch, t, s: bd + this.off } : null;
    // silence after a word
    if (t >= this.word) { const j = (t - this.word) & M, v = this.done[j] + this.lpWord; if (v > this.idle) { this.idle = v; this.idleP = { prev: this.doneP[j], ch: ' ', t: t - this.word, s: v + this.off }; } }
    // a steady carrier or a tuning station: key down longer than any dash, without text
    this.car += c - (t ? C[(t - 1) & M] : 0);
    if (t >= this.long) { const j = (t - this.long) & M, v = this.start[0][j] + c - C[j] - 4; if (v > this.car) { this.car = v; this.carP = this.startP[0][j]; } }
    if (this.car - 4 > this.idle) { this.idle = this.car - 4; this.idleP = this.carP; }
    // where a mark may start: inside a character, a new character, a new word
    let top = -Infinity, tn = 0;
    const gaps = (tb, S, P) => { let b = -Infinity, bi = 0; for (let k = 0, d = tb.a; k < tb.lp.length && d <= t; k++, d++) { const j = (t - d) & M, v = S[j] + tb.lp[k]; if (v > b) { b = v; bi = j; } } return [b, b > -Infinity ? P[bi] : null]; };
    for (let n = 1; n < NN; n++) {
      const [b, p] = gaps(this.gap, this.end[n], this.endP[n]); this.start[n][i] = b; this.startP[n][i] = p; if (b > top) { top = b; tn = n; }
    }
    const [b, p] = gaps(this.chr, this.done, this.doneP), w = this.idle - 3;                // a start out of silence
    if (b > w) { this.start[0][i] = b; this.startP[0][i] = p; } else { this.start[0][i] = w; this.startP[0][i] = this.idleP; }
    if (this.start[0][i] > top) { top = this.start[0][i]; tn = 0; }
    this.top[i] = top - c; this.topN[i] = tn;
    // the best path now: silent, between marks, a character just complete, or within a mark
    let q = this.idle, qp = this.idleP; if (this.car > q) { q = this.car; qp = this.carP; } if (top > q) { q = top; qp = this.startP[tn][i]; }
    for (let d = 0, e = Math.min(t, Math.round(1.8 * this.u)); d <= e; d++) { const j = (t - d) & M; if (this.done[j] > q) { q = this.done[j]; qp = this.doneP[j]; } }
    for (let d = 1, e = Math.min(t, Math.round(4 * this.u)); d <= e; d++) { const j = (t - d) & M, v = this.top[j] + c - 2; if (v > q) { q = v; qp = this.startP[this.topN[j]][j]; } }
    this.score = this.score * 0.99917 + (q - this.best); this.best = q; this.bestP = qp;     // forgets within 6 s
  }
  shift(x) { this.off += x;                                                                                 // keep the numbers small
    for (const a of [...this.end, ...this.start, this.done]) for (let k = 0; k < HIST; k++) a[k] -= x;
    for (let k = 0; k < HIST; k++) this.top[k] -= x;
    this.idle -= x; this.car -= x; this.best -= x;
  }
}

class CwDecoder {
  constructor(onText, opt = {}) {
    this.onText = onText; this.width = opt.width || 500; this.centre = opt.pitch || 600;
    this.buf = new Float32Array(WIN); this.n = 0; this.t = 0; this.C = new Float64Array(HIST); this.lastC = 0;
    this.win = Float64Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / WIN));
    this.tab = Array.from({ length: NCH }, (_, k) => this.table(F0 + k * DF));
    this.p = new Float64Array(NCH); this.z = Array.from({ length: NCH }, () => new Float32Array(600));   // 3 s of power over noise
    this.raw = new Float32Array(600); this.noise = 0; this.near = 5; this.S = 6; this.keyed = 0; this.marks = 0;
    this.setPitch(this.centre); this.tracks = SPEEDS.map(w => new Track(w)); this.cur = SPEEDS.findIndex(w => w > 20); this.lastT = -1; this.lastCh = ' '; this.held = 0; this.past = []; this.fresh = [];
  }
  table(f) { const c = new Float64Array(WIN), s = new Float64Array(WIN); for (let i = 0; i < WIN; i++) { const w = 2 * Math.PI * f * i / FS; c[i] = Math.cos(w) * this.win[i]; s[i] = Math.sin(w) * this.win[i]; } return { c, s }; }
  setPitch(f) { this.pitch = f; this.pt = this.table(f); }
  power(tb) { let a = 0, b = 0; const x = this.buf, o = this.n % WIN; for (let i = 0; i < WIN; i++) { const v = x[(o + i) % WIN]; a += v * tb.c[i]; b += v * tb.s[i]; } return a * a + b * b; }
  push(x) { for (let i = 0; i < x.length; i++) { this.buf[this.n++ % WIN] = x[i]; if (this.n % HOP === 0 && this.n >= WIN) this.step(); } }
  step() {
    const t = this.t++, lo = 600 - this.width / 2 + 25, hi = 600 + this.width / 2 - 25, side = [];
    for (let k = 0; k < NCH; k++) { this.p[k] = this.power(this.tab[k]); const f = F0 + k * DF; if (f >= lo && f <= hi && Math.abs(f - this.pitch) > 55) side.push(this.p[k]); }
    side.sort((a, b) => a - b);
    // (a strong station starts: the AGC drops the noise at once, the average has to follow)
    const now = (side[side.length >> 1] || 1e-12) / Math.LN2 + 1e-12;                        // median of exponential powers: mean x ln 2
    this.noise = this.noise ? this.noise + (now > this.noise ? 0.06 : now > 0.3 * this.noise ? 0.1 : 0.5) * (now - this.noise) : now;
    const N = Math.max(this.noise, 0.7 * now), pw = this.power(this.pt), z = pw / N;
    for (let k = 0; k < NCH; k++) this.z[k][t % 600] = this.p[k] / N;
    this.raw[t % 600] = z;
    if (t % 40 === 39) this.follow(t);
    if (t < AHEAD) return;
    if (t % 20 === 0) { const a = []; for (let k = Math.max(0, t - 2 * AHEAD); k <= t; k += 2) a.push(this.raw[k % 600]); a.sort((p, q) => p - q); this.near = 0.8 * a[Math.floor(a.length * 0.85)]; }
    this.decide(t - AHEAD, this.raw[(t - AHEAD) % 600]);
  }
  decide(t, z) {
    // steps overlap: about 3.3 of them carry one independent value
    const S = Math.max(5, 0.1 * this.S, this.near), l = Math.max(-3, Math.min(3, 0.3 * (lnI0(2 * Math.sqrt(z * S)) - S)));
    this.lastC += l; this.C[t & (HIST - 1)] = this.lastC;
    for (const k of this.tracks) k.step(t, this.C);
    if (t % 10 === 9) this.output(t);
    if (t % 20000 === 19999) { const x = Math.min(...this.tracks.map(k => k.idle)); this.tracks.forEach(k => k.shift(x)); }
  }
  follow(t) {                                                                                // every 0.2 s: level, pitch
    const n = Math.min(600, t + 1), stat = a => { const s = Array.from(a.subarray(0, n)).sort((p, q) => p - q); return { hi: s[Math.floor(n * 0.88)], lo: s[Math.floor(n * 0.2)] }; };
    const me = stat(this.raw); this.S = Math.max(6, me.hi * 0.8); this.keyed = me.hi / Math.max(1, me.lo);
    if (n < 100) return;
    let best = -1, bv = 0; const val = this.z.map((a, k) => {
      const f = F0 + k * DF; if (Math.abs(f - 600) > this.width / 2) return 0;
      const s = stat(a); return s.hi < 7 || s.hi / Math.max(1, s.lo) < 3 ? 0 : Math.sqrt(s.hi) * Math.exp(-(((f - this.centre) / 160) ** 2));
    });
    val.forEach((v, k) => { if (v > bv) { bv = v; best = k; } });
    if (best < 0) return;
    const cur = val[Math.max(0, Math.min(NCH - 1, Math.round((this.pitch - F0) / DF)))], f = F0 + best * DF;
    const a = val[best - 1] || 0, b = val[best], c = val[best + 1] || 0, fine = f + DF * Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / (a - 2 * b + c || 1)));
    if (Math.abs(f - this.pitch) <= DF * 1.5) { this.held = 0; if (Math.abs(fine - this.pitch) > 2) this.setPitch(this.pitch + 0.3 * (fine - this.pitch)); }
    else if (bv > 1.4 * cur && ++this.held >= 3) { this.held = 0; this.setPitch(fine); }     // another station, for 0.6 s
  }
  output(t) {
    let b = this.cur; this.tracks.forEach((k, i) => { if (k.score > this.tracks[b].score + (b === this.cur ? 4 : 0)) b = i; }); this.cur = b;
    const out = []; for (let p = this.tracks[b].bestP; p && p.t > this.lastT; p = p.prev) out.push(p);
    out.reverse(); this.pending = [];
    // evidence of a character: what it adds to the path per dot length of its marks and gaps
    // (real stations 4 ... 5, noise and mixed signals 0.5 ... 2); judged over four characters before and two after
    const u = this.tracks[b].u, len = c => [...(CODE[c] || '')].reduce((s, e) => s + (e === '-' ? 4 : 2), 0) || 1;
    const real = out.filter(p => p.ch !== ' ').map(p => ({ p, g: (p.s - (p.prev ? p.prev.s : 0)) / Math.sqrt(u), n: len(p.ch) }));
    const trust = p => { const k = real.findIndex(x => x.p === p), a = [...this.past.slice(-Math.max(0, 4 - k)), ...real.slice(Math.max(0, k - 4), k + 3)]; return a.reduce((s, x) => s + x.g, 0) / a.reduce((s, x) => s + x.n, 0); };
    for (const p of out) {
      const g = p.ch === ' ' ? 9 : trust(p);
      if (p.t > t - LATE) { if (g >= DROP) this.pending.push(p.ch); continue; }
      this.lastT = p.t; if (p.ch !== ' ') this.fresh.push(real.find(x => x.p === p)); if (g < DROP) continue; if (p.ch === ' ' && this.lastCh === ' ') continue;
      this.lastCh = p.ch; if (p.ch !== ' ') this.marks++;
      this.onText(p.ch, { ...this.info(), uncertain: g < SURE });
    }
    this.past = [...this.past, ...this.fresh].slice(-4); this.fresh = [];
  }
  tail() { return (this.pending || []).join(''); }
  info() { return { wpm: Math.round(SPEEDS[this.cur]), snrDb: Math.round(10 * Math.log10(this.S)), open: this.S > 8 && this.keyed > 4, pitch: Math.round(this.pitch), uncertain: false, tail: this.tail() }; }
}

const CW = { CwDecoder, MORSE, DECODE, FS };
if (typeof module !== 'undefined' && module.exports) module.exports = CW; else root.CW = CW;
})(typeof self !== 'undefined' ? self : this);
