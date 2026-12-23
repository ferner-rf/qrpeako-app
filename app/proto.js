// Frames of the browser protocol (docs/usb-protocol.md). Taken over from ../index.html, plus STATUS version 6 and 'caps'.
export const T_CMD = 0x01, T_AUDIO_TX = 0x02, T_FW_DATA = 0x03, T_TEXT = 0x81, T_SPECTRUM = 0x82, T_STATUS = 0x83, T_AUDIO = 0x84, T_FW_ACK = 0x85;
export const VID = 0x1209, PID = 0x0001;

export function crc16(bytes, crc = 0xFFFF) {
  for (const b of bytes) {
    crc ^= b << 8;
    for (let k = 0; k < 8; k++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
  }
  return crc;
}
export function encodeFrame(type, payload, flags = 0) {
  const f = new Uint8Array(8 + payload.length);
  f.set([0x51, 0x50, type, flags, payload.length & 255, payload.length >> 8]);
  f.set(payload, 6);
  const c = crc16(f.subarray(2, 6 + payload.length));
  f[6 + payload.length] = c & 255; f[7 + payload.length] = c >> 8;
  return f;
}
export class FrameParser {
  constructor(onFrame) { this.buf = new Uint8Array(0); this.onFrame = onFrame; this.errors = 0; }
  push(chunk) {
    const b = new Uint8Array(this.buf.length + chunk.length); b.set(this.buf); b.set(chunk, this.buf.length); this.buf = b;
    for (;;) {
      let i = 0;
      while (i + 1 < this.buf.length && !(this.buf[i] === 0x51 && this.buf[i + 1] === 0x50)) i++;
      if (i) this.buf = this.buf.slice(i);
      if (this.buf.length < 8) return;
      const len = this.buf[4] | (this.buf[5] << 8);
      if (this.buf.length < len + 8) return;
      const c = crc16(this.buf.subarray(2, 6 + len));
      const got = this.buf[6 + len] | (this.buf[7 + len] << 8);
      if (c === got) this.onFrame(this.buf[2], this.buf[3], this.buf.slice(6, 6 + len));
      else { this.errors++; this.buf = this.buf.slice(2); continue; }
      this.buf = this.buf.slice(len + 8);
    }
  }
}
export function parseSpectrum(p) {
  const v = new DataView(p.buffer, p.byteOffset, p.byteLength);
  const n = v.getUint16(32, true), ref = v.getFloat32(24, true), step = v.getFloat32(28, true);
  const db = new Float32Array(n);
  for (let k = 0; k < n; k++) db[k] = ref + step * p[36 + k];
  return { seq: v.getUint32(0, true), fLo: Number(v.getBigInt64(4, true)) / 1000, wanted: Number(v.getBigInt64(12, true)),
           binHz: v.getFloat32(20, true), db };
}
export function parseStatus(p) {
  const v = new DataView(p.buffer, p.byteOffset, p.byteLength);
  const u32 = o => v.getUint32(o, true), f32 = o => v.getFloat32(o, true);
  return { wanted: Number(v.getBigInt64(0, true)), fLo: Number(v.getBigInt64(8, true)) / 1000,
           offset: Number(v.getBigInt64(16, true)) / 1000, mode: p[24], source: p[25], running: p[26], band: p[27],
           rxEn: p[28], paOn: p[29], audio: p[30], blkAvg: u32(32), blkMax: u32(36), fifo: u32(40), dropped: u32(44),
           overruns: u32(48), audioFrames: u32(52), adc: [f32(56), f32(60), f32(64), f32(68)], paA: f32(72), paC: f32(76),
           version: p[31],
           ...(p.length >= 116 ? { txPeak: f32(80), txRms: f32(84), txRing: u32(88), txOver: u32(92), txUnder: u32(96),
             txUsbUnder: u32(100), txStreaming: !!(p[104] & 1), txLoop: !!(p[104] & 2), txState: p[105], txReason: p[106],
             pttSrc: p[107], txElapsed: u32(108), txTimeout: v.getUint16(112, true), dryRun: !!p[114] } : {}),
           ...(p.length >= 132 ? { txApp: !!(p[104] & 4), supplyOverride: !!(p[104] & 8), levelCap: p[115] ? p[115] / 100 : 1, appLevel: u32(116), appUnder: u32(120), appOver: u32(124),
             appSamples: u32(128) } : {}),
           ...(p.length >= 136 ? { filter: p[132], pitch: v.getUint16(134, true) } : {}),
           ...(p.length >= 144 ? { boardUs: Number(v.getBigInt64(136, true)) } : {}),
           ...(p.length >= 172 ? telemetry(p, v) : {}) };
}
export const txStates = ['RX', 'TX prep', 'TX', 'TX end', 'TX hang'];
export const txReasons = ['none', 'released', 'keepalive lost', 'time-out', 'outside band', 'mode (TX: USB / LSB; CW only from the keyer; no AM)',
                   'USB supply < 1.5 A', 'PA temperature', 'fault', 'busy', 'no valid calibration, or firmware for another board'];
export const pttSources = ['-', 'app', 'CAT', 'console'];

// STATUS version 6: values without their valid bit become undefined ("not measured")
function telemetry(p, v) {
  const bits = v.getUint16(146, true), f = (bit, o) => bits & 1 << bit ? v.getFloat32(o, true) : undefined;
  return { board: p[144], vbus: f(0, 148), vpa: f(1, 152), iin: f(2, 156), pout: f(3, 160), swr: f(4, 164),
           pout50: !!(bits & 32), derate: v.getFloat32(168, true) };
}
// answer of 'caps': { board, dry, bands: [{ n, name, lo, hi }] } or null
export function parseCaps(text) {
  const m = text.match(/^caps: board (\d+) tx (\w+) bands (.+)$/m);
  if (!m) return null;
  const bands = m[3].trim().split(/\s+/).map(x => { const [n, name, lo, hi] = x.split(':'); return { n: +n, name, lo: +lo, hi: +hi }; })
    .filter(b => b.name && b.lo > 0 && b.hi > b.lo).sort((a, b) => a.lo - b.lo);
  return bands.length ? { board: +m[1], dry: m[2] === 'dry', bands } : null;
}
