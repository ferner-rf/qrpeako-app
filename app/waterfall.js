// Spectrum and waterfall over one frequency axis. Two sources: the board's band spectrum (92 Hz per bin) and, for the FT8 zoom,
// the receive audio (3 Hz per bin). Rows keep their own frequency, so tuning only redraws them.
/* global FT8 */
const W = 1024, H = 240, hann = n => Float32Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / n));
// brand colours: night blue, glacier blue, ice, white
const LUT = (() => {
  const stops = [[0, 9, 22, 36], [0.25, 16, 58, 92], [0.5, 30, 143, 208], [0.75, 108, 197, 242], [1, 255, 255, 255]], out = new Uint8Array(1024);
  for (let i = 0; i < 256; i++) { const x = i / 255, k = Math.max(1, stops.findIndex(s => s[0] >= x)), [a, b] = [stops[k - 1], stops[k]], t = (x - a[0]) / (b[0] - a[0]); for (let c = 0; c < 3; c++) out[4 * i + c] = a[c + 1] + t * (b[c + 1] - a[c + 1]); out[4 * i + 3] = 255; }
  return out;
})();
export class Waterfall {
  constructor(spec, wf) {
    spec.width = wf.width = W; spec.height = 160; wf.height = H;
    Object.assign(this, { sc: spec.getContext('2d'), wc: wf.getContext('2d'), wf, src: { band: this.source(), audio: this.source() }, use: 'band', a: 0, z: 1 }); this.fine(false);
  }
  fine(on) { const n = this.N = on ? 16384 : 4096; this.win = hann(n); this.buf = new Float32Array(n); this.hop = on ? n / 2 : 1536; this.clear('audio'); }   // WSPR: 0.7 Hz per bin
  source() { return { rows: [], floor: null, avg: null }; }
  clear(k) { this.src[k] = this.source(); this.n = 0; }
  view(use, a, z) { if (use === this.use && a === this.a && z === this.z) return; Object.assign(this, { use, a, z }); this.redraw(); }
  feedBand(sp) { this.add('band', sp.fLo - sp.db.length / 2 * sp.binHz, sp.binHz, sp.db); }
  feedAudio(s, dial) {
    const N = this.N, bin = 12000 / N;
    for (let i = 0; i < s.length; i++) {
      this.buf[this.n++] = s[i] / 32768;
      if (this.n < N) continue;
      const re = new Float64Array(N), im = new Float64Array(N); for (let k = 0; k < N; k++) re[k] = this.buf[k] * this.win[k];
      FT8.fft(re, im); const k0 = N > 4096 ? Math.floor(1380 / bin) : 0, n = Math.ceil((N > 4096 ? 240 : 3200) / bin);      // WSPR: 1380 ... 1620 Hz, also for the noise floor
      this.add('audio', dial + k0 * bin, bin, Float32Array.from({ length: n }, (_, k) => 10 * Math.log10(re[k0 + k] ** 2 + im[k0 + k] ** 2 + 1e-9)));
      this.buf.copyWithin(0, this.hop); this.n = N - this.hop;
    }
  }
  add(k, f0, bin, db) {
    const s = this.src[k], med = Float32Array.from(db).sort()[Math.floor(db.length * 0.4)], row = { f0, bin, db };
    s.floor = s.floor === null ? med : s.floor + 0.05 * (med - s.floor);
    s.rows.unshift(row); if (s.rows.length > H) s.rows.pop();
    if (!s.avg || s.avg.f0 !== f0 || s.avg.db.length !== db.length) s.avg = { f0, bin, db: Float32Array.from(db) }; else for (let i = 0; i < db.length; i++) s.avg.db[i] += 0.35 * (db[i] - s.avg.db[i]);
    if (k !== this.use || document.hidden) return;
    this.wc.drawImage(this.wf, 0, 0, W, H - 1, 0, 1, W, H - 1); this.line(row, 0, s.floor); this.trace(s);
  }
  at(r, x) {                                                            // strongest bin under pixel x
    const hz = (this.z - this.a) / W, i = Math.floor((this.a + x * hz - r.f0) / r.bin + 0.5), e = Math.max(i, Math.floor((this.a + (x + 1) * hz - r.f0) / r.bin + 0.5) - 1);
    let m = -200; for (let k = Math.max(0, i); k <= e && k < r.db.length; k++) if (r.db[k] > m) m = r.db[k];
    return m;
  }
  line(r, y, floor) {
    const im = this.wc.createImageData(W, 1);
    for (let x = 0; x < W; x++) { const v = Math.max(0, Math.min(255, (this.at(r, x) - floor + 1) / (this.use === 'audio' ? 30 : 42) * 255 | 0)); for (let c = 0; c < 4; c++) im.data[4 * x + c] = LUT[4 * v + c]; }
    this.wc.putImageData(im, 0, y);
  }
  trace(s) {
    const g = this.sc; g.clearRect(0, 0, W, 160); if (!s.avg) return;
    g.beginPath(); for (let x = 0; x < W; x++) g.lineTo(x, Math.max(4, 150 - (this.at(s.avg, x) - s.floor + 4) * 2.1));
    g.strokeStyle = '#6cc5f2'; g.lineWidth = 1.6; g.stroke(); g.lineTo(W, 160); g.lineTo(0, 160); g.fillStyle = 'rgba(108,197,242,.18)'; g.fill();
  }
  redraw() { const s = this.src[this.use]; this.wc.clearRect(0, 0, W, H); s.rows.forEach((r, y) => this.line(r, y, s.floor)); this.trace(s); }
  // frequency of the strongest line within +-w of f (between the bins), or f itself without a line 6 dB over the noise
  peak(f, w) {
    const s = this.src.band; if (!s.avg) return f; const { f0, bin, db } = s.avg; let k = -1;
    for (let i = Math.max(1, Math.ceil((f - w - f0) / bin)); i <= (f + w - f0) / bin && i < db.length - 1; i++) if (k < 0 || db[i] > db[k]) k = i;
    if (k < 0 || db[k] < s.floor + 6) return f; const a = db[k - 1], b = db[k], c = db[k + 1];
    return f0 + (k + Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / (a - 2 * b + c || 1)))) * bin;
  }
  // signal in [lo, hi] over the noise floor, dB
  over(lo, hi) { const s = this.src.band; if (!s.avg) return 0; let m = -200; for (let i = Math.max(0, Math.floor((lo - s.avg.f0) / s.avg.bin)); i <= (hi - s.avg.f0) / s.avg.bin && i < s.avg.db.length; i++) m = Math.max(m, s.avg.db[i]); return Math.max(0, m - s.floor); }
}
