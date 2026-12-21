// AudioWorklet sources, taken over unchanged from ../index.html: the player for the board's 12 kS/s audio (jitter buffer,
// resampler that follows the board's crystal) and the microphone path down to 12 kS/s.
export const RX_WORKLET = `
class QrpeakoRx extends AudioWorkletProcessor {
  constructor(o) {
    super();
    const p = o.processorOptions;
    this.fsIn = p.fsIn; this.step0 = p.fsIn / sampleRate; this.target = p.targetMs * p.fsIn / 1000;
    this.N = 1 << 15; this.buf = new Float32Array(this.N); this.w = 0; this.r = 0;
    this.playing = false; this.lvl = this.target; this.adj = 0; this.next = -1;
    this.under = 0; this.gaps = 0; this.lost = 0; this.drops = 0; this.blocks = 0;
    const T = 16, P = 128, fc = p.cutoff / p.fsIn;
    this.T = T; this.P = P; this.h = new Float32Array((P + 1) * T);
    for (let ph = 0; ph <= P; ph++) {
      let sum = 0;
      for (let k = 0; k < T; k++) {
        const d = T / 2 - 1 - k + ph / P, a = 2 * Math.PI * fc * d;   // distance of tap k from the read position
        const sinc = Math.abs(a) < 1e-9 ? 1 : Math.sin(a) / a, u = d / (T / 2);
        const win = Math.abs(u) >= 1 ? 0 : 0.42 + 0.5 * Math.cos(Math.PI * u) + 0.08 * Math.cos(2 * Math.PI * u);
        this.h[ph * T + k] = sinc * win; sum += sinc * win;
      }
      for (let k = 0; k < T; k++) this.h[ph * T + k] /= sum;        // unity gain at DC for every phase
    }
    this.port.onmessage = e => this.push(e.data.first, e.data.s);
  }
  push(first, s) {
    if (this.next >= 0) {
      const d = (first - this.next) | 0;                               // u32 index, wraps
      if (d < 0 || d > this.fsIn) { this.next = -1; }                  // stream restarted: resynchronise
      else if (d > 0) { this.gaps++; this.lost += d; for (let i = 0; i < d; i++) this.buf[this.w++ % this.N] = 0; }
    }
    for (let i = 0; i < s.length; i++) this.buf[this.w++ % this.N] = s[i] / 32768;
    this.next = (first + s.length) >>> 0;
    if (this.w - this.r > this.N - 4096) { this.r = this.w - this.target; this.drops++; }
  }
  process(inputs, outputs) {
    const out = outputs[0][0], T = this.T, P = this.P, h = this.h, N = this.N, b = this.buf;
    let level = this.w - this.r;
    if (!this.playing && level >= this.target + T) { this.playing = true; this.lvl = level; }
    if (this.playing && level > 3 * this.target) { this.r = this.w - this.target; this.drops++; level = this.target; }
    if (this.playing) {
      this.lvl += 0.002 * (level - this.lvl);                         // ~1.3 s at 375 blocks/s
      this.adj = Math.max(-0.002, Math.min(0.002, 0.01 * (this.lvl - this.target) / this.target));
    }
    const step = this.step0 * (1 + this.adj);
    for (let j = 0; j < out.length; j++) {
      if (!this.playing) { out[j] = 0; continue; }
      const i = Math.floor(this.r);
      if (this.w - i < T / 2 + 1) { this.playing = false; this.under++; out[j] = 0; continue; }
      const f = (this.r - i) * P, ph = Math.floor(f), t = f - ph, h0 = ph * T, h1 = h0 + T;
      let y = 0;
      for (let k = 0, n = i - T / 2 + 1; k < T; k++, n++) y += b[n % N] * (h[h0 + k] + t * (h[h1 + k] - h[h0 + k]));
      out[j] = y;
      this.r += step;
    }
    if (this.r > 1e9) { const sh = Math.floor(this.r / N) * N; this.r -= sh; this.w -= sh; }   // keep the indices small
    if (++this.blocks % 188 === 0)
      this.port.postMessage({ ms: (this.w - this.r) / this.fsIn * 1000, ppm: this.adj * 1e6, under: this.under,
                              gaps: this.gaps, lost: this.lost, drops: this.drops });
    return true;
  }
}
registerProcessor('qrpeako-rx', QrpeakoRx);
`;
export const TX_WORKLET = `
class QrpeakoTx extends AudioWorkletProcessor {
  constructor() {
    super();
    const T = 64, P = 64, fc = 5000 / sampleRate;
    this.T = T; this.P = P; this.h = new Float32Array((P + 1) * T);
    for (let ph = 0; ph <= P; ph++) {
      let sum = 0;
      for (let k = 0; k < T; k++) {
        const d = T / 2 - 1 - k + ph / P, a = 2 * Math.PI * fc * d, u = d / (T / 2);
        const v = (Math.abs(a) < 1e-9 ? 1 : Math.sin(a) / a) * (Math.abs(u) >= 1 ? 0 : 0.42 + 0.5 * Math.cos(Math.PI * u) + 0.08 * Math.cos(2 * Math.PI * u));
        this.h[ph * T + k] = v; sum += v;
      }
      for (let k = 0; k < T; k++) this.h[ph * T + k] /= sum;
    }
    this.N = 8192; this.buf = new Float32Array(this.N); this.w = 0; this.r = T;
    this.step0 = sampleRate / 12000; this.adj = 0; this.on = false;
    this.out = new Int16Array(144); this.n = 0;
    this.port.onmessage = e => {
      if ('adj' in e.data) this.adj = e.data.adj;
      if ('on' in e.data && e.data.on !== this.on) { this.on = e.data.on; this.n = 0; }
    };
  }
  process(inputs) {
    const x = inputs[0] && inputs[0][0], T = this.T, P = this.P, h = this.h, N = this.N, b = this.buf;
    const len = x ? x.length : 128;
    for (let j = 0; j < len; j++) b[this.w++ % N] = x ? x[j] : 0;
    const step = this.step0 * (1 + this.adj);
    while (this.r + T / 2 < this.w) {
      const i = Math.floor(this.r), f = (this.r - i) * P, ph = Math.floor(f), t = f - ph, h0 = ph * T, h1 = h0 + T;
      let y = 0;
      for (let k = 0, n = i - T / 2 + 1; k < T; k++, n++) y += b[n % N] * (h[h0 + k] + t * (h[h1 + k] - h[h0 + k]));
      this.r += step;
      if (!this.on) continue;
      this.out[this.n++] = Math.max(-32767, Math.min(32767, Math.round(y * 32767)));
      if (this.n === this.out.length) { this.port.postMessage(this.out.slice()); this.n = 0; }
    }
    if (this.w > 1e9) { const sh = Math.floor((this.r - T) / N) * N; this.r -= sh; this.w -= sh; }
    return true;
  }
}
registerProcessor('qrpeako-tx', QrpeakoTx);
`;
