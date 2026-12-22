// Listening aid for the loudspeaker only (the decoders always get the untouched audio): noise reduction and automatic notch.
// 512-point frames at 12 kS/s, step 128. The noise of every bin is the minimum of its smoothed power over 1.6 s: speech and keying
// have gaps, noise has none. Gain: Wiener rule on the decision-directed signal-to-noise ratio (Ephraim / Malah). A bin whose
// minimum stands out from its neighbours carries a steady tone (carrier, whistle): the notch takes it out.
const N = 512, H = 128, K = N / 2 + 1, SUB = 25, BLK = 6;                              // minimum over BLK blocks of SUB frames
const win = Float64Array.from({ length: N }, (_, i) => Math.sin(Math.PI * (i + 0.5) / N) ** 2), SUM = 1.5;      // window squared adds up to 1.5
const cs = Float64Array.from({ length: N / 2 }, (_, i) => Math.cos(2 * Math.PI * i / N)), sn = Float64Array.from({ length: N / 2 }, (_, i) => Math.sin(2 * Math.PI * i / N));
function fft(re, im, inv) {
  for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let l = 2; l <= N; l <<= 1) for (let i = 0, h = l >> 1, st = N / l; i < N; i += l) for (let k = 0; k < h; k++) {
    const c = cs[k * st], s = inv ? sn[k * st] : -sn[k * st], a = i + k, b = a + h, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; }
}
export const DELAY = N;
export class Cleaner {
  constructor() { this.nr = 0; this.notch = false; this.reset(); }                    // nr: 0 off, 1 normal, 2 strong
  get on() { return this.nr > 0 || this.notch; }
  reset() {
    this.x = new Float64Array(N); this.y = new Float64Array(N); this.n = 0; this.fr = 0; this.re = new Float64Array(N); this.im = new Float64Array(N);
    this.p = null; this.min = new Float64Array(K).fill(Infinity); this.hist = []; this.noise = new Float64Array(K); this.avg = new Float64Array(K); this.a = new Float64Array(K); this.g = new Float64Array(K).fill(1); this.tone = new Uint8Array(K);
  }
  process(s) {                                                                       // Int16Array -> the same number of samples, DELAY later
    const o = new Int16Array(s.length);
    for (let i = 0; i < s.length; i++) {
      o[i] = Math.max(-32767, Math.min(32767, Math.round(this.y[this.n]))); this.x[N - H + this.n] = s[i];
      if (++this.n === H) { this.n = 0; this.frame(); this.x.copyWithin(0, H); }
    }
    return o;
  }
  frame() {
    const { re, im, y, noise } = this; for (let i = 0; i < N; i++) { re[i] = this.x[i] * win[i]; im[i] = 0; } fft(re, im, false);
    const first = !this.p; if (first) this.p = new Float64Array(K);
    for (let k = 0; k < K; k++) { const e = re[k] * re[k] + im[k] * im[k]; this.p[k] = first ? e : 0.85 * this.p[k] + 0.15 * e; this.avg[k] += 0.007 * (e - this.avg[k]); if (this.p[k] < this.min[k]) this.min[k] = this.p[k]; }
    if (++this.fr % SUB === 0) { this.hist.push(this.min); if (this.hist.length > BLK) this.hist.shift(); this.min = this.p.slice(); }
    for (let k = 0; k < K; k++) { let m = this.min[k]; for (const h of this.hist) if (h[k] < m) m = h[k]; noise[k] = 1.9 * m + 1; }     // the minimum of a noise lies below its mean
    if (this.fr % 10 === 0) this.tones();
    const floor = [1, 0.3, 0.12][this.nr];
    for (let k = 0; k < K; k++) {
      let g = 1; const e = re[k] * re[k] + im[k] * im[k];
      if (this.nr) { const post = e / noise[k], xi = Math.max(0.96 * this.a[k] / noise[k] + 0.04 * Math.max(0, post - 1), 0.003); g = Math.max(floor, xi / (1 + xi)); this.a[k] = (xi / (1 + xi)) ** 2 * e; }
      if (this.notch && this.tone[k]) g = 0; this.g[k] = g;
    }
    for (let k = 0; k < K; k++) { const g = this.nr && !(this.notch && this.tone[k]) ? 0.25 * (this.g[Math.max(0, k - 1)] || this.g[k]) + 0.5 * this.g[k] + 0.25 * (this.g[Math.min(K - 1, k + 1)] || this.g[k]) : this.g[k]; re[k] *= g; im[k] *= g; if (k && k < N / 2) { re[N - k] *= g; im[N - k] *= g; } }
    fft(re, im, true); y.copyWithin(0, H); y.fill(0, N - H); for (let i = 0; i < N; i++) y[i] += re[i] / N * win[i] / SUM;
  }
  tones() {                                                                          // steady: at least 1.6 s of history; 10 dB over the neighbours in the minimum and near its own mean (speech is not)
    const t = this.tone, q = this.noise; if (this.hist.length < BLK) return; const old = t.slice(); t.fill(0);
    for (let k = 6; k < K - 6; k++) {
      if (q[k] < q[k - 1] || q[k] < q[k + 1]) continue; const nb = []; for (let d = 5; d <= 16; d++) { if (k - d > 3) nb.push(q[k - d]); if (k + d < K) nb.push(q[k + d]); } nb.sort((a, b) => a - b);
      if (q[k] > nb[nb.length >> 1] * (old[k] || old[k - 1] || old[k + 1] ? 5 : 10) && q[k] > 40 * N && q[k] > (old[k] || old[k - 1] || old[k + 1] ? 0.08 : 0.3) * this.avg[k]) for (let d = -3; d <= 3; d++) t[k + d] = 1;
    }
  }
}

// the last minute of the receiver, always running: play it again or keep it as a file
export const last = {
  buf: new Int16Array(720000), n: 0,
  push(s) { for (let i = 0; i < s.length; i++) this.buf[this.n++ % this.buf.length] = s[i]; }, clear() { this.n = 0; }, get seconds() { return Math.min(this.n, this.buf.length) / 12000; },
  wav() {
    const L = this.buf.length, m = Math.min(this.n, L), u = new ArrayBuffer(44 + 2 * m), v = new DataView(u), t = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    t(0, 'RIFF'); v.setUint32(4, 36 + 2 * m, true); t(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 12000, true); v.setUint32(28, 24000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); t(36, 'data'); v.setUint32(40, 2 * m, true);
    for (let i = 0; i < m; i++) v.setInt16(44 + 2 * i, this.buf[(this.n - m + i) % L], true); return new Blob([u], { type: 'audio/wav' });
  },
};
