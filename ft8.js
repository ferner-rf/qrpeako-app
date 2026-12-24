// FT8 for the QRPeako app: message packing, CRC, LDPC encoding, channel symbols and the GFSK waveform.
// Own code after the protocol definition in docs/ft8-protocol.md (QEX July/August 2020 and the
// authors' public-domain reference files in docs/ft8/qex-public, from which the two tables below are
// generated). Plain script: a global FT8 in the page or a worker (importScripts), module.exports in Node.
(function (root) {
'use strict';

// generator.dat: 83 rows x 91 bits, as 23 hex digits (the 92nd bit is 0)
const GEN = ['8329ce11bf31eaf509f27fc','761c264e25c259335493132','dc265902fb277c6410a1bdc','1b3f417858cd2dd33ec7f62','09fda4fee04195fd034783a','077cccc11b8873ed5c3d48a','29b62afe3ca036f4fe1a9da','6054faf5f35d96d3b0c8c3e','e20798e4310eed27884ae90','775c9c08e80e26ddae56318','b0b811028c2bf997213487c','18a0c9231fc60adf5c5ea32','76471e8302a0721e01b12b8','ffbccb80ca8341fafb47b2e','66a72a158f9325a2bf67170','c4243689fe85b1c51363a18','0dff739414d1a1b34b1c270','15b48830636c8b99894972e','29a89c0d3de81d665489b0e','4f126f37fa51cbe61bd6b94','99c47239d0d97d3c84e0940','1919b75119765621bb4f1e8','09db12d731faee0b86df6b8','488fc33df43fbdeea4eafb4','827423ee40b675f756eb5fe','abe197c484cb74757144a9a','2b500e4bc0ec5a6d2bdbdd0','c474aa53d70218761669360','8eba1a13db3390bd6718cec','753844673a27782cc42012e','06ff83a145c37035a5c1268','3b37417858cc2dd33ec3f62','9a4a5a28ee17ca9c324842c','bc29f465309c977e89610a4','2663ae6ddf8b5ce2bb29488','46f231efe457034c1814418','3fb2ce85abe9b0c72e06fbe','de87481f282c153971a0a2e','fcd7ccf23c69fa99bba1412','f0261447e9490ca8e474cec','4410115818196f95cdd7012','088fc31df4bfbde2a4eafb4','b8fef1b6307729fb0a078c0','5afea7acccb77bbc9d99a90','49a7016ac653f65ecdc9076','1944d085be4e7da8d6cc7d0','251f62adc4032f0ee714002','56471f8702a0721e00b12b8','2b8e4923f2dd51e2d537fa0','6b550a40a66f4755de95c26','a18ad28d4e27fe92a4f6c84','10c2e586388cb82a3d80758','ef34a41817ee02133db2eb0','7e9c0c54325a9c15836e000','3693e572d1fde4cdf079e86','bfb2cec5abe1b0c72e07fbe','7ee18230c583cccc57d4b08','a066cb2fedafc9f52664126','bb23725abc47cc5f4cc4cd2','ded9dba3bee40c59b5609b4','d9a7016ac653e6decdc9036','9ad46aed5f707f280ab5fc4','e5921c77822587316d7d3c2','4f14da8242a8b86dca73352','8b8b507ad467d4441df770e','22831c9cf1169467ad04b68','213b838fe2ae54c38ee7180','5d926b6dd71f085181a4e12','66ab79d4b29ee6e69509e56','958148682d748a38dd68baa','b8ce020cf069c32a723ab14','f4331d6d461607e95752746','6da23ba424b9596133cf9c8','a636bcbc7b30c5fbeae67fe','5cb0d86a07df654a9089a20','f11f106848780fc9ecdd80a','1fbb5364fb8d2c9d730d5ba','fcb86bc70a50c9d02a5d034','a534433029eac15f322e34c','c989d9c7c3d3b8c55d75130','7bb38b2f0186d46643ae962','2644ebadeb44b9467d1f42c','608cc857594bfbb55d69600'];
// parity.dat: for each of the 174 codeword bits the three parity checks (0-based rows)
const COLS = [15,44,72,24,50,61,32,57,77,0,43,44,1,6,60,2,5,53,3,34,47,4,12,20,7,55,78,8,63,68,9,18,65,10,35,59,11,36,57,13,31,42,14,62,79,16,27,76,17,73,82,21,52,80,22,29,33,23,30,39,25,40,75,26,56,69,28,48,64,2,37,77,4,38,81,45,49,72,50,51,73,54,70,71,43,66,71,42,67,77,0,31,58,1,5,70,3,15,53,6,64,66,7,29,41,8,21,30,9,17,75,10,22,81,11,27,60,12,51,78,13,49,50,14,80,82,16,28,59,18,32,63,19,25,72,20,33,39,23,26,76,24,54,57,34,52,65,35,47,67,36,45,74,37,44,46,38,56,68,40,55,61,19,48,52,45,51,62,44,69,74,26,34,79,0,14,29,1,67,79,2,35,50,3,27,50,4,30,55,5,19,36,6,39,81,7,59,68,8,9,48,10,43,56,11,38,58,12,23,54,13,20,64,15,70,77,16,29,75,17,24,79,18,60,82,21,37,76,22,40,49,6,25,57,28,31,80,32,39,72,17,33,47,12,41,63,4,25,42,46,68,71,53,54,69,44,61,67,9,62,66,13,65,71,21,59,73,34,38,78,0,45,63,0,23,65,1,4,69,2,30,64,3,48,57,0,3,4,5,59,66,6,31,74,7,47,81,8,34,40,9,38,61,10,13,60,11,70,73,12,22,77,10,34,54,14,15,78,6,8,15,16,53,62,17,49,56,18,29,46,19,63,79,20,27,68,21,24,42,12,21,36,1,46,50,22,53,73,25,33,71,26,35,36,20,35,62,28,39,43,18,25,56,2,45,81,13,14,57,32,51,52,29,42,51,5,8,51,26,32,64,24,68,72,37,54,82,19,38,76,17,28,55,31,47,70,41,50,58,27,43,78,33,59,61,30,44,60,45,67,76,5,23,75,7,9,77,39,40,69,16,49,52,41,65,67,3,21,71,35,63,80,12,28,46,1,7,80,55,66,72,4,37,49,11,37,63,58,71,79,2,25,78,44,75,80,0,64,73,6,17,76,10,55,58,13,38,53,15,36,65,9,27,54,14,59,69,16,24,81,19,29,30,11,66,67,22,74,79,26,31,61,23,68,74,18,20,70,33,52,60,34,45,46,32,58,75,39,42,82,40,41,62,48,74,82,19,43,47,41,48,56];

const COSTAS = [3, 1, 4, 0, 6, 5, 2];
const GRAY = [0, 1, 3, 2, 5, 6, 4, 7];          // three code bits (MSB first) -> tone
const NSYM = 79, FS = 12000, NSPS = 1920;       // 0.16 s symbols at 12 kS/s
const TONE_HZ = FS / NSPS;                      // 6.25

const genBits = GEN.map(h => {
  const r = new Uint8Array(91);
  for (let j = 0; j < 91; j++) r[j] = (parseInt(h[j >> 2], 16) >> (3 - (j & 3))) & 1;
  return r;
});

// ---- bit fields
function putBits(bits, pos, value, n) {          // value: BigInt or number, MSB first
  let v = BigInt(value);
  for (let i = n - 1; i >= 0; i--) { bits[pos + i] = Number(v & 1n); v >>= 1n; }
  return pos + n;
}
function getBits(bits, pos, n) {
  let v = 0n;
  for (let i = 0; i < n; i++) v = (v << 1n) | BigInt(bits[pos + i]);
  return v;
}

// ---- c28: standard call signs and special words (QEX Table 7, std_call_to_c28.f90)
const NTOKENS = 2063592, MAX22 = 4194304, C28_STD = NTOKENS + MAX22;
const A1 = ' 0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', A2 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ',
      A3 = '0123456789', A4 = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const isDigit = c => c >= '0' && c <= '9';

// the call in 6 characters with its digit 3rd, or null if it is not a standard call
function stdCall6(call) {
  if (!/^[A-Z0-9]{3,6}$/.test(call)) return null;
  let c = isDigit(call[2]) ? call : isDigit(call[1]) ? ' ' + call : null;
  if (!c || c.length > 6) return null;
  c = c.padEnd(6, ' ');
  if (A1.indexOf(c[0]) < 0 || A2.indexOf(c[1]) < 0 || !isDigit(c[2])) return null;
  if (!/^[A-Z ]{3}$/.test(c.slice(3)) || /^ /.test(c.slice(3)) || / [A-Z]/.test(c.slice(3))) return null;
  if (!/[A-Z]/.test(c.slice(0, 2))) return null;        // the prefix needs a letter
  return c;
}
function packCall(call) {
  const c = stdCall6(call);
  if (!c) return null;
  return C28_STD + 36 * 10 * 27 * 27 * 27 * A1.indexOf(c[0]) + 10 * 27 * 27 * 27 * A2.indexOf(c[1]) +
         27 * 27 * 27 * A3.indexOf(c[2]) + 27 * 27 * A4.indexOf(c[3]) + 27 * A4.indexOf(c[4]) + A4.indexOf(c[5]);
}
function unpackC28(n, hashes) {
  if (n === 0) return 'DE';
  if (n === 1) return 'QRZ';
  if (n === 2) return 'CQ';
  if (n <= 1002) return 'CQ ' + String(n - 3).padStart(3, '0');
  if (n <= 532443) {
    let v = n - 1003, s = '';
    for (let i = 0; i < 4; i++) { s = A4[v % 27] + s; v = Math.floor(v / 27); }
    return 'CQ ' + s.trim();
  }
  if (n < NTOKENS) return null;                  // unused tokens
  if (n < C28_STD) { const h = n - NTOKENS; return '<' + (hashes && hashes.get(22, h) || '...') + '>'; }
  let v = n - C28_STD;
  const i6 = v % 27; v = Math.floor(v / 27);
  const i5 = v % 27; v = Math.floor(v / 27);
  const i4 = v % 27; v = Math.floor(v / 27);
  const i3 = v % 10; v = Math.floor(v / 10);
  const i2 = v % 36; v = Math.floor(v / 36);
  if (v >= 37) return null;
  return (A1[v] + A2[i2] + A3[i3] + A4[i4] + A4[i5] + A4[i6]).trim();
}

// ---- hash codes (hashcodes.f90): call as a base-38 number, times 47055833459 mod 2^64, top bits
const H38 = ' 0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ/';
function hashCall(call, bits) {
  const c = call.padEnd(11, ' ').slice(0, 11);
  let n = 0n;
  for (const ch of c) n = 38n * n + BigInt(Math.max(0, H38.indexOf(ch)));
  return Number(((47055833459n * n) & 0xFFFFFFFFFFFFFFFFn) >> BigInt(64 - bits));
}
// calls heard in full, to show hashed calls by name
class HashBook {
  constructor() { this.m = { 10: new Map(), 12: new Map(), 22: new Map() }; }
  add(call) { if (/^[A-Z0-9/]{3,11}$/.test(call)) for (const b of [10, 12, 22]) this.m[b].set(hashCall(call, b), call); }
  get(bits, h) { return this.m[bits].get(h); }
}

// ---- g15: grid, report, RRR / RR73 / 73 (grid4_to_g15.f90)
const MAXGRID4 = 32400;
const isGrid4 = w => /^[A-R][A-R][0-9][0-9]$/.test(w) && w !== 'RR73';
function packG15(w) {
  if (w === 'RR73') return 17 * 1800 + 17 * 100 + 73;   // as the (unused) grid RR73, as WSJT-X sends it; the
                                                        // reference program's 32403 decodes the same (unpackG15)
  if (isGrid4(w)) return (w.charCodeAt(0) - 65) * 1800 + (w.charCodeAt(1) - 65) * 100 + (+w[2]) * 10 + (+w[3]);
  if (w === '') return MAXGRID4 + 1;
  if (w === 'RRR') return MAXGRID4 + 2;
  if (w === 'RR73') return MAXGRID4 + 3;
  if (w === '73') return MAXGRID4 + 4;
  if (/^[+-][0-9]{2}$/.test(w)) { const r = +w; if (r >= -30 && r <= 99) return MAXGRID4 + r + 35; }
  return null;
}
function unpackG15(g, ack) {
  const R = ack ? 'R' : '';
  if (g < MAXGRID4) {
    const s = String.fromCharCode(65 + Math.floor(g / 1800), 65 + Math.floor(g / 100) % 18) + String(g % 100).padStart(2, '0');
    if (s === 'RR73') return 'RR73';
    return ack ? 'R ' + s : s;
  }
  const irpt = g - MAXGRID4;
  if (irpt === 1) return ack ? 'R' : '';
  if (irpt === 2) return 'RRR';
  if (irpt === 3) return 'RR73';
  if (irpt === 4) return '73';
  const r = irpt - 35;
  return R + (r >= 0 ? '+' : '-') + String(Math.abs(r)).padStart(2, '0');
}

// ---- f71 free text (free_text_to_f71.f90): 13 characters as a base-42 number, right-adjusted
const F42 = ' 0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ+-./?';
function packText(t) {
  if (t.length > 13 || [...t].some(c => F42.indexOf(c) < 0)) return null;
  let n = 0n;
  for (const c of t.padStart(13, ' ')) n = 42n * n + BigInt(F42.indexOf(c));
  return n;
}
function unpackText(n) {
  let s = '';
  for (let i = 0; i < 13; i++) { s = F42[Number(n % 42n)] + s; n /= 42n; }
  return s.trim();
}

// ---- message text <-> 77 bits
function cqToken(tokens) {            // "CQ", "CQ DX", "CQ 123": [c28, tokens used]
  if (tokens[0] !== 'CQ') return null;
  const m = tokens[1];
  if (tokens.length >= 4 && /^[0-9]{3}$/.test(m)) return [3 + +m, 2];
  if (tokens.length >= 4 && /^[A-Z]{1,4}$/.test(m) && !stdCall6(m)) {
    let v = 0;
    for (const ch of m.padStart(4, ' ')) v = 27 * v + A4.indexOf(ch);
    return [1003 + v, 2];
  }
  return [2, 1];
}
function packCallR(tok) {             // call with an optional /R or /P: [c28, r1, message type: 1, 2, 0 = no suffix]
  const type = tok.endsWith('/R') ? 1 : tok.endsWith('/P') ? 2 : 0, c = packCall(type ? tok.slice(0, -2) : tok);
  return c === null ? null : [c, type ? 1 : 0, type];
}
const sendable = call => packCallR(call) !== null;   // a call the standard messages carry (with /P or /R)
// returns { bits: Uint8Array(77), type } or null if the text cannot be sent
function pack77(text) {
  const msg = text.toUpperCase().trim().replace(/\s+/g, ' ');
  const t = msg.split(' ');
  // type 1: c28 r1 c28 r1 R1 g15, r1 = /R; type 2: the same with r1 = /P
  let a = null, used = 0;
  const cq = cqToken(t);
  if (cq) { a = [cq[0], 0, 0]; used = cq[1]; }
  else if (t[0] === 'DE' || t[0] === 'QRZ') { a = [t[0] === 'DE' ? 0 : 1, 0, 0]; used = 1; }
  else { a = packCallR(t[0]); used = 1; }
  const b = a && t[used] ? packCallR(t[used]) : null;
  if (a && b && !(a[2] && b[2] && a[2] !== b[2])) {       // /R and /P in one message: not possible
    const i3 = a[2] || b[2] || 1;
    let rest = t.slice(used + 1), ack = 0;
    if (rest[0] === 'R' && rest.length === 2 && isGrid4(rest[1])) { ack = 1; rest = [rest[1]]; }
    else if (rest.length === 1 && /^R[+-][0-9]{2}$/.test(rest[0])) { ack = 1; rest = [rest[0].slice(1)]; }
    const g = rest.length <= 1 ? packG15(rest[0] || '') : null;
    if (g !== null) {
      const bits = new Uint8Array(77);
      let p = putBits(bits, 0, a[0], 28); p = putBits(bits, p, a[1], 1);
      p = putBits(bits, p, b[0], 28); p = putBits(bits, p, b[1], 1);
      p = putBits(bits, p, ack, 1); p = putBits(bits, p, g, 15); putBits(bits, p, i3, 3);
      return { bits, type: String(i3) };
    }
  }
  // type 0.0: free text
  const f = packText(msg);
  if (f !== null) {
    const bits = new Uint8Array(77);
    let p = putBits(bits, 0, f, 71); p = putBits(bits, p, 0, 3); putBits(bits, p, 0, 3);
    return { bits, type: '0.0' };
  }
  return null;
}
// 77 bits -> text (null for types we do not show); hashes: HashBook of calls heard in full
function unpack77(bits, hashes) {
  const i3 = Number(getBits(bits, 74, 3));
  if (i3 === 1 || i3 === 2) {
    const a = Number(getBits(bits, 0, 28)), ra = bits[28], b = Number(getBits(bits, 29, 28)), rb = bits[57];
    const ack = bits[58], g = Number(getBits(bits, 59, 15));
    let ca = unpackC28(a, hashes), cb = unpackC28(b, hashes);
    if (ca === null || cb === null) return null;
    const sfx = i3 === 1 ? '/R' : '/P';
    if (ra && !ca.startsWith('CQ') && !ca.startsWith('<')) ca += sfx;
    if (rb && !cb.startsWith('<')) cb += sfx;
    if (hashes) { if (a >= C28_STD) hashes.add(ca.replace(/\/[RP]$/, '')); if (b >= C28_STD) hashes.add(cb.replace(/\/[RP]$/, '')); }
    if (g < MAXGRID4 || g - MAXGRID4 !== 1 || ack) return `${ca} ${cb} ${unpackG15(g, ack)}`.trim();
    return `${ca} ${cb}`;
  }
  if (i3 === 0) {
    const n3 = Number(getBits(bits, 71, 3));
    if (n3 === 0) return unpackText(getBits(bits, 0, 71));
    return null;                       // DXpedition, Field Day, telemetry: not shown
  }
  if (i3 === 4) {                      // h12 c58 h1 r2 c1
    const h12 = Number(getBits(bits, 0, 12));
    let n = getBits(bits, 12, 58), c = '';
    for (let i = 0; i < 11; i++) { c = H38[Number(n % 38n)] + c; n /= 38n; }
    c = c.trim();
    const h1 = bits[70], r2 = Number(getBits(bits, 71, 2)), c1 = bits[73];
    if (hashes) hashes.add(c);
    const other = '<' + (hashes && hashes.get(12, h12) || '...') + '>';
    if (c1) return 'CQ ' + c;
    const words = ['', 'RRR', 'RR73', '73'];
    return `${h1 ? c : other} ${h1 ? other : c} ${words[r2]}`.trim();
  }
  return null;
}

// ---- CRC-14 (gen_crc14.f90): polynomial 0x6757, the 77 bits zero-extended to 82
const POLY = [1, 1, 0, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1];
function crc14(bits77) {
  const mc = new Uint8Array(96); mc.set(bits77.subarray(0, 77));
  const r = Array.from(mc.subarray(0, 15));
  for (let i = 0; i <= 81; i++) {
    r[14] = mc[i + 14];
    const top = r[0];
    for (let k = 0; k < 15; k++) r[k] ^= top & POLY[k];
    r.push(r.shift());
  }
  return r.slice(0, 14);
}

// ---- LDPC (174, 91) encoding: message + CRC, then 83 parity bits
function encode174(bits77) {
  const c = new Uint8Array(174);
  c.set(bits77.subarray(0, 77));
  c.set(crc14(bits77), 77);
  for (let i = 0; i < 83; i++) {
    let s = 0;
    const g = genBits[i];
    for (let j = 0; j < 91; j++) s ^= g[j] & c[j];
    c[91 + i] = s;
  }
  return c;
}
// 79 tones: Costas, 29 data symbols, Costas, 29 data symbols, Costas
function symbols(cw) {
  const s = new Uint8Array(NSYM);
  s.set(COSTAS, 0); s.set(COSTAS, 36); s.set(COSTAS, 72);
  for (let k = 0; k < 58; k++) s[k < 29 ? 7 + k : 14 + k] = GRAY[cw[3 * k] << 2 | cw[3 * k + 1] << 1 | cw[3 * k + 2]];
  return s;
}

// ---- GFSK waveform (QEX Eq. 3, BT = 2): tone 0 at f0 Hz, 12 kS/s, 79 x 1920 samples, 20 ms ramps
function erf(x) {                       // Abramowitz-Stegun 7.1.26, |error| < 1.5e-7
  const s = x < 0 ? -1 : 1; x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x));
}
let pulse = null;                       // 3 symbols long, centred on the middle one
function gfskPulse() {
  if (pulse) return pulse;
  const k = Math.PI * Math.sqrt(2 / Math.LN2), bt = 2;
  pulse = new Float64Array(3 * NSPS);
  for (let i = 0; i < 3 * NSPS; i++) {
    const t = (i - 1.5 * NSPS) / NSPS;  // in symbols
    pulse[i] = 0.5 * (erf(k * bt * (t + 0.5)) - erf(k * bt * (t - 0.5)));
  }
  return pulse;
}
// phase (radians) of the GFSK waveform, one value per 12 kS/s sample
function gfskPhase(tones, f0) {
  const p = gfskPulse(), n = tones.length * NSPS;
  const dev = new Float64Array(n + 2 * NSPS);   // frequency deviation in tone steps, one symbol margin each side
  const ext = [tones[0], ...tones, tones[tones.length - 1]];   // the end tones held, no sweep from 0
  for (let j = 0; j < ext.length; j++)
    for (let i = 0; i < 3 * NSPS; i++) {
      const at = (j - 1) * NSPS + i;    // pulse j starts 1.5 symbols before its centre
      if (at >= 0 && at < dev.length) dev[at] += ext[j] * p[i];
    }
  const phase = new Float64Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    ph += 2 * Math.PI * (f0 + dev[i + NSPS] * TONE_HZ) / FS;   // dev[] starts one symbol early
    phase[i] = ph;
  }
  return phase;
}
// waveform: amplitude amp with the 20 ms raised-cosine ramps
function synth(tones, f0, amp = 1) {
  const phase = gfskPhase(tones, f0), n = phase.length, out = new Float32Array(n), ramp = NSPS / 8;
  for (let i = 0; i < n; i++) {
    let a = amp;
    if (i < ramp) a *= 0.5 * (1 - Math.cos(Math.PI * i / ramp));
    else if (i >= n - ramp) a *= 0.5 * (1 - Math.cos(Math.PI * (n - 1 - i) / ramp));
    out[i] = a * Math.sin(phase[i]);
  }
  return out;
}
// text -> { tones, bits77, codeword } or null
function encode(text) {
  const p = pack77(text);
  if (!p) return null;
  const cw = encode174(p.bits);
  return { bits77: p.bits, codeword: cw, tones: symbols(cw), type: p.type };
}


// =====================================================================================================
// Decoder: one 15 s slot of 12 kS/s audio (sample 0 = slot start) -> list of messages.
//   1. coarse search: spectrogram (1920-sample frames every half symbol, 4096-point FFT), Costas
//      correlation over base frequency and start frame
//   2. per candidate: the narrow band around it from one FFT of the whole slot, back to complex
//      baseband at 187.5 S/s (30 samples per symbol); time and frequency refined on the Costas arrays, added in phase
//   3. 8-tone DFT per symbol -> bit log-likelihoods through the Gray map, from single symbols and from triples in phase
//   4. LDPC sum-product decoding on the parity checks of parity.dat, CRC-14, unpack
// =====================================================================================================

// ---- radix-2 complex FFT, in place (re, im: Float64Array of length 2^k), sign -1 forward
const fftCache = new Map();
function fft(re, im, inverse = false) {
  const n = re.length;
  let t = fftCache.get(n);
  if (!t) {
    const rev = new Uint32Array(n), bits = Math.log2(n);
    for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
    const cs = new Float64Array(n / 2), sn = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) { cs[i] = Math.cos(2 * Math.PI * i / n); sn[i] = Math.sin(2 * Math.PI * i / n); }
    t = { rev, cs, sn }; fftCache.set(n, t);
  }
  for (let i = 0; i < n; i++) { const j = t.rev[i]; if (j > i) { let x = re[i]; re[i] = re[j]; re[j] = x; x = im[i]; im[i] = im[j]; im[j] = x; } }
  const sg = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, step = n / len;
    for (let i = 0; i < n; i += len)
      for (let k = 0, w = 0; k < half; k++, w += step) {
        const c = t.cs[w], s = sg * t.sn[w], a = i + k, b = a + half;
        const xr = re[b] * c - im[b] * s, xi = re[b] * s + im[b] * c;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
      }
  }
}

const INV_GRAY = new Uint8Array(8);
GRAY.forEach((tone, v) => { INV_GRAY[tone] = v; });

// parity-check structure: for each check the variable nodes, built from COLS
const CHECKS = (() => {
  const rows = Array.from({ length: 83 }, () => []);
  for (let n = 0; n < 174; n++) for (let k = 0; k < 3; k++) rows[COLS[3 * n + k]].push(n);
  return rows;
})();

// sum-product decoding; llr > 0 means bit 0. Returns { bits (174 hard decisions), iters } or null.
// Edge 3n + k: variable n and its k-th check (COLS); EDGES[m]: the edges of check m.
const EDGES = CHECKS.map((row, m) => row.map(n => { for (let k = 0; k < 3; k++) if (COLS[3 * n + k] === m) return 3 * n + k; return -1; }));
const EDGE_LIST = Int16Array.from(EDGES.flat()), EDGE_AT = EDGES.reduce((a, e) => { a.push(a[a.length - 1] + e.length); return a; }, [0]);
function ldpcDecodeFast(llr, iters = 40, stall = 99) {
  const q = new Float64Array(522), r = new Float64Array(522), th = new Float64Array(8), fw = new Float64Array(8), hard = new Uint8Array(174);
  for (let n = 0; n < 174; n++) q[3 * n] = q[3 * n + 1] = q[3 * n + 2] = llr[n];
  let bestBad = 84, lastGain = 0;
  for (let it = 0; it < iters; it++) {
    for (let m = 0; m < 83; m++) {
      // product of the other edges' tanh(q / 2) from the left and from the right; 2 atanh(p) = ln((1 + p) / (1 - p))
      const e0 = EDGE_AT[m], L = EDGE_AT[m + 1] - e0;
      let p = 1;
      for (let i = 0; i < L; i++) { let x = q[EDGE_LIST[e0 + i]]; x = x > 30 ? 30 : x < -30 ? -30 : x; const ex = Math.exp(x), t = (ex - 1) / (ex + 1); th[i] = t; fw[i] = p; p *= t; }
      p = 1;
      for (let i = L - 1; i >= 0; i--) {
        let x = fw[i] * p; p *= th[i];
        x = x > 0.999999 ? 0.999999 : x < -0.999999 ? -0.999999 : x;
        r[EDGE_LIST[e0 + i]] = Math.log((1 + x) / (1 - x));
      }
    }
    for (let n = 0, k = 0; n < 174; n++, k += 3) {
      const a = r[k], b = r[k + 1], c = r[k + 2], post = llr[n] + a + b + c;
      q[k] = post - a; q[k + 1] = post - b; q[k + 2] = post - c;
      hard[n] = post < 0 ? 1 : 0;
    }
    let bad = 0;
    for (let m = 0; m < 83; m++) { let x = 0; for (let i = EDGE_AT[m]; i < EDGE_AT[m + 1]; i++) x ^= hard[(EDGE_LIST[i] / 3) | 0]; bad += x; }
    if (!bad) return { bits: hard, iters: it + 1 };
    // give up when the number of unsatisfied checks has not improved for `stall` iterations
    if (bad < bestBad) { bestBad = bad; lastGain = it; } else if (it - lastGain >= stall) return null;
  }
  return null;
}

// ---- ordered-statistics decoding (OSD) when belief propagation fails: the 91 most reliable independent
// positions decide the codeword (Gaussian elimination of the generator matrix in reliability order); then
// variants with one, and for the least reliable of them two, flipped bits; the codeword closest to the
// soft values (sum of |llr| over disagreeing bits) wins. Returns 174 bits or null.
const GROWS = (() => {                   // generator row j (174 bits, 6 words): e_j | column j of the parity rows
  const rows = [];
  for (let j = 0; j < 91; j++) {
    const r = new Uint32Array(6);
    r[j >> 5] |= 1 << (j & 31);
    for (let i = 0; i < 83; i++) if (genBits[i][j]) { const p = 91 + i; r[p >> 5] |= 1 << (p & 31); }
    rows.push(r);
  }
  return rows;
})();
function osdDecode(llr, depth2 = 16) {
  const perm = Array.from({ length: 174 }, (_, i) => i).sort((a, b) => Math.abs(llr[b]) - Math.abs(llr[a]));
  // matrix in permuted column order: M[j] bit c = generator row j at position perm[c]
  const M = GROWS.map(r => { const m = new Uint32Array(6); for (let c = 0; c < 174; c++) { const p = perm[c]; if ((r[p >> 5] >>> (p & 31)) & 1) m[c >> 5] |= 1 << (c & 31); } return m; });
  const piv = [];                         // pivot column per row
  let row = 0;
  for (let c = 0; c < 174 && row < 91; c++) {
    const w = c >> 5, b = 1 << (c & 31);
    let r = row; while (r < 91 && !(M[r][w] & b)) r++;
    if (r === 91) continue;
    [M[row], M[r]] = [M[r], M[row]];
    for (let k = 0; k < 91; k++) if (k !== row && (M[k][w] & b)) for (let x = 0; x < 6; x++) M[k][x] ^= M[row][x];
    piv.push(c); row++;
  }
  if (row < 91) return null;
  // hard decisions and weights in permuted order
  const hard = new Uint32Array(6), wgt = new Float64Array(174);
  for (let c = 0; c < 174; c++) { const v = llr[perm[c]]; wgt[c] = Math.abs(v); if (v < 0) hard[c >> 5] |= 1 << (c & 31); }
  const cw = new Uint32Array(6);
  for (let k = 0; k < 91; k++) { const c = piv[k]; if ((hard[c >> 5] >>> (c & 31)) & 1) for (let x = 0; x < 6; x++) cw[x] ^= M[k][x]; }
  const dist = v => { let d = 0; for (let x = 0; x < 6; x++) { let z = v[x] ^ hard[x]; while (z) { const t = 31 - Math.clz32(z); d += wgt[x * 32 + t]; z ^= 1 << t; } } return d; };
  let best = Uint32Array.from(cw), bd = dist(cw);
  const t = new Uint32Array(6);
  for (let k = 0; k < 91; k++) {                       // order 1
    for (let x = 0; x < 6; x++) t[x] = cw[x] ^ M[k][x];
    const d = dist(t); if (d < bd) { bd = d; best = Uint32Array.from(t); }
  }
  for (let a = 91 - depth2; a < 91; a++) for (let b = a + 1; b < 91; b++) {   // order 2 among the least reliable pivots
    for (let x = 0; x < 6; x++) t[x] = cw[x] ^ M[a][x] ^ M[b][x];
    const d = dist(t); if (d < bd) { bd = d; best = Uint32Array.from(t); }
  }
  const out = new Uint8Array(174);
  for (let c = 0; c < 174; c++) out[perm[c]] = (best[c >> 5] >>> (c & 31)) & 1;
  return { bits: out, dist: bd };
}

const FS2 = 187.5, SPS2 = 30;           // baseband rate after the narrow-band step, samples per symbol
let METRICS = [1, 6], OSD_METRICS = [0, 1];   // metrics of softBits in the order tried; which of them go to OSD
const OSD_SYNC = 3.5, OSD_DEPTH2 = 32;    // OSD from this sync score (a false decode in noise had 2.4, real ones >= 4);
                                          // order 2 among the 32 least reliable pivots
const NBIG = 262144, NSMALL = 4096;     // whole-slot FFT (21.8 s), baseband IFFT (= NBIG x 187.5 / 12000)

// 1. coarse candidates: [{ f0, frame, score }] (f0 = tone 0 in Hz, frame = start in half symbols)
function coarse(audio, fmin, fmax, maxCand) {
  const N = 4096, hop = NSPS / 2, nfr = Math.floor((audio.length - NSPS) / hop) + 1;
  const df = FS / N, bmax = Math.ceil((fmax + 8 * TONE_HZ) / df) + 2, P = [];
  const win = new Float64Array(NSPS);
  for (let i = 0; i < NSPS; i++) win[i] = 1 - X.hann - X.hann * Math.cos(2 * Math.PI * (i + 0.5) / NSPS);
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let f = 0; f < nfr; f++) {
    re.fill(0); im.fill(0);
    for (let i = 0; i < NSPS; i++) re[i] = audio[f * hop + i] * win[i];
    fft(re, im);
    const p = new Float32Array(bmax);
    for (let b = 0; b < bmax; b++) p[b] = re[b] * re[b] + im[b] * im[b];
    P.push(p);
  }
  const off = Array.from({ length: 8 }, (_, k) => Math.round(k * TONE_HZ / df));
  const raw = [];
  const b0min = Math.max(1, Math.floor(fmin / df)), b0max = Math.min(bmax - off[7] - 1, Math.ceil(fmax / df));
  const t0min = -25, t0max = nfr - 2 * 78 - 1 + 10 + X.late;
  const sc = new Float64Array(t0max - t0min + 1);
  for (let b0 = b0min; b0 <= b0max; b0++) {
    for (let t0 = t0min; t0 <= t0max; t0++) {
      let sig = 0, all = 0, share = 0, ns = 0;
      for (const so of [0, 36, 72])
        for (let k = 0; k < 7; k++) {
          const fr = t0 + 2 * (so + k);
          if (fr < 0 || fr >= nfr) continue;
          const row = P[fr];
          const v = row[b0 + off[COSTAS[k]]]; let sum = 0;
          for (let j = 0; j < 8; j++) sum += row[b0 + off[j]];
          sig += v; all += sum; share += v / (sum + 1e-30); ns++;
        }
      const noise = (all - sig) / 7;
      // the same per symbol: a burst of another station on one tone then spoils only that symbol
      const m = share / ns, each = X.robust ? 7 * m / (1 - m + 1e-9) : 0;
      sc[t0 - t0min] = noise > 0 ? Math.max(sig / noise, each) : 0;
    }
    // up to three time peaks per frequency (two stations can share a frequency at different DT)
    const peaks = [];
    for (let i = 0; i < sc.length; i++)
      if (sc[i] > 1.5 && (i === 0 || sc[i] >= sc[i - 1]) && (i === sc.length - 1 || sc[i] >= sc[i + 1])) peaks.push(i);
    peaks.sort((a, b) => sc[b] - sc[a]);
    for (const i of peaks.slice(0, 3)) raw.push({ f0: b0 * df, b0, frame: i + t0min, score: sc[i] });
  }
  // strongest first; drop a candidate next to a stronger one (+-1 bin, +-2 half symbols)
  raw.sort((a, b) => b.score - a.score);
  const out = [];
  for (const c of raw) {
    if (out.some(o => Math.abs(o.b0 - c.b0) <= 1 && Math.abs(o.frame - c.frame) <= 2)) continue;
    out.push(c);
    if (out.length >= maxCand) break;
  }
  return out;
}

// 2. the band around f0 as complex baseband at 187.5 S/s; tone k at (k - 3.5) x 6.25 Hz
function baseband(spec, f0) {
  const dfb = FS / NBIG, fc = f0 + 3.5 * TONE_HZ, kc = Math.round(fc / dfb);
  const re = new Float64Array(NSMALL), im = new Float64Array(NSMALL);
  const flat = Math.round(30 / dfb), edge = Math.round(25 / dfb);   // +-30 Hz flat, 25 Hz cosine taper
  for (let i = -flat - edge; i <= flat + edge; i++) {
    const k = kc + i;
    if (k < 1 || k >= NBIG / 2) continue;
    const a = Math.abs(i) <= flat ? 1 : 0.5 + 0.5 * Math.cos(Math.PI * (Math.abs(i) - flat) / edge);
    const j = (i + NSMALL) % NSMALL;
    re[j] = spec.re[k] * a; im[j] = spec.im[k] * a;
  }
  fft(re, im, true);
  return { re, im, fc: kc * dfb };
}
// complex amplitudes of the 8 tones of every symbol for start sample i0 and frequency offset dfo (Hz);
// the tone tables (cos, sin over one symbol) are cached per offset (0.01 Hz grid)
const toneTabCache = new Map();
function toneTab(dfo) {
  const key = Math.round(dfo * 100);
  let t = toneTabCache.get(key);
  if (!t) {
    t = new Float64Array(8 * SPS2 * 2);
    for (let k = 0; k < 8; k++) {
      const w = 2 * Math.PI * ((k - 3.5) * TONE_HZ + key / 100) / FS2;
      for (let n = 0; n < SPS2; n++) { t[(k * SPS2 + n) * 2] = Math.cos(w * n); t[(k * SPS2 + n) * 2 + 1] = Math.sin(w * n); }
    }
    if (toneTabCache.size > 4000) toneTabCache.clear();
    toneTabCache.set(key, t);
  }
  return t;
}
function toneAmps(bb, i0, dfo, syms) {
  const out = new Float64Array(syms.length * 16), t = toneTab(dfo), bre = bb.re, bim = bb.im;
  for (let si = 0; si < syms.length; si++) {
    const base = i0 + SPS2 * syms[si];
    const n0 = Math.max(0, -base), n1 = Math.min(SPS2, NSMALL - base);
    for (let k = 0; k < 8; k++) {
      let xr = 0, xi = 0;
      for (let n = n0; n < n1; n++) {
        const c = t[(k * SPS2 + n) * 2], sn = t[(k * SPS2 + n) * 2 + 1], r = bre[base + n], i = bim[base + n];
        xr += r * c + i * sn; xi += i * c - r * sn;
      }
      out[si * 16 + 2 * k] = xr; out[si * 16 + 2 * k + 1] = xi;
    }
  }
  return out;
}
const SYNC_SYMS = [0, 1, 2, 3, 4, 5, 6, 36, 37, 38, 39, 40, 41, 42, 72, 73, 74, 75, 76, 77, 78];
// Power of the sync tones against the others (needs no phase): the threshold for a candidate and for OSD.
function syncScore(bb, i0, dfo) {
  const a = toneAmps(bb, i0, dfo, SYNC_SYMS);
  let s = 0, all = 0;
  for (let si = 0; si < 21; si++) {
    const o = si * 16, tk = o + 2 * COSTAS[si % 7];
    for (let k = o; k < o + 16; k++) all += a[k] * a[k];
    s += a[tk] ** 2 + a[tk + 1] ** 2;
  }
  return s / Math.max(1e-30, (all - s) / 7);
}
// Sync for time and frequency: the 7 tones of each Costas array added in phase, scanned over small frequency offsets
// (turning the symbols against each other costs almost nothing). 1.1 s of signal, so it finds the frequency to about
// 0.05 Hz; the triples in softBits need that. Only the sync tones are computed.
function syncPhase(bb, i0, dfo, range, step) {
  const t = toneTab(dfo), bre = bb.re, bim = bb.im, re = new Float64Array(21), im = new Float64Array(21);
  for (let si = 0; si < 21; si++) {
    const base = i0 + SPS2 * SYNC_SYMS[si], n0 = Math.max(0, -base), n1 = Math.min(SPS2, NSMALL - base), o = COSTAS[si % 7] * SPS2;
    let x = 0, y = 0;
    for (let n = n0; n < n1; n++) { const c = t[(o + n) * 2], sn = t[(o + n) * 2 + 1], r = bre[base + n], i = bim[base + n]; x += r * c + i * sn; y += i * c - r * sn; }
    re[si] = x; im[si] = y;
  }
  const w0 = Math.PI + 2 * Math.PI * (Math.round(dfo * 100) / 100) * SPS2 / FS2, ns = Math.round(range / step);
  let coh = -1, d = 0;
  for (let e = -ns; e <= ns; e++) {
    const w = w0 + 2 * Math.PI * e * step * SPS2 / FS2, cw = Math.cos(w), sw = Math.sin(w);
    let p = 0;
    for (let blk = 0; blk < 21; blk += 7) {
      let x = 0, y = 0, c = 1, sn = 0;
      for (let q = blk; q < blk + 7; q++) { x += re[q] * c + im[q] * sn; y += im[q] * c - re[q] * sn; const h = c * cw - sn * sw; sn = sn * cw + c * sw; c = h; }
      p += x * x + y * y;
    }
    if (p > coh) { coh = p; d = e * step; }
  }
  return { coh, dfo: dfo + d, i0 };
}
const DATA_SYMS = Array.from({ length: 58 }, (_, k) => k < 29 ? 7 + k : 14 + k);

// SNR in 2500 Hz from the slot's FFT (Parseval): noise = the 30th percentile of the bins within -300 ...
// +350 Hz (a crowded band still has gaps), signal = the band's power above that
function snrFromSpectrum(spec, f0) {
  const df = FS / NBIG, k0 = Math.max(1, Math.round((f0 - 300) / df)), k1 = Math.min(NBIG / 2 - 1, Math.round((f0 + 350) / df));
  const s0 = Math.round((f0 - 3) / df), s1 = Math.round((f0 + 53) / df), pw = [];
  let sb = 0;
  for (let k = k0; k <= k1; k++) { const p = spec.re[k] ** 2 + spec.im[k] ** 2; pw.push(p); if (k >= s0 && k <= s1) sb += p; }
  pw.sort((a, b) => a - b);
  const noise = pw[Math.floor(pw.length * 0.3)] / 0.3567;    // mean of exponential bins from the 30th percentile
  if (!(noise > 0)) return null;
  const nb = s1 - s0 + 1, ms = NSYM * NSPS, ns = spec.len;
  const psig = Math.max(1e-12, sb - noise * nb) * 2 / (NBIG * ms), sigma2 = noise / ns;
  return Math.max(-28, Math.round(10 * Math.log10(psig / (sigma2 * 2500 / (FS / 2)))));
}
// Bit metrics of the 58 data symbols, n symbols at a time (1, 2, 3): the complex amplitudes of n neighbouring
// symbols are added in phase for each of the 8^n tone sequences; metric = largest |sum| with the bit = 0 minus the
// largest with the bit = 1, relative to the group's largest. The signal has continuous phase and every tone
// (k - 3.5) x 6.25 Hz turns by an odd number of half turns per symbol, so the phase from symbol to symbol is
// pi + 2 pi dfo T whatever the tones are. Groups stay inside a block of 29 symbols (the last one is shorter).
// n + 3 (4, 5, 6): the same without that division, so strong symbols count more: for signals that are missing or
// covered during a part of the slot. The division helps against bursts of other stations.
function softBits(a, dfo, metric) {
  const n = (metric - 1) % 3 + 1, each = metric <= 3;
  const llr = new Float64Array(174), w = Math.PI + 2 * Math.PI * (Math.round(dfo * 100) / 100) * SPS2 / FS2;
  const m0 = new Float64Array(9), m1 = new Float64Array(9);
  for (let blk = 0; blk < 58; blk += 29) for (let s0 = 0; s0 < 29; s0 += n) {
    const g = Math.min(n, 29 - s0), si = blk + s0;
    m0.fill(0); m1.fill(0);
    let mx = 0;
    const x = [];                                          // g x 8 amplitudes, turned back to the first symbol
    for (let q = 0; q < g; q++) {
      const c = Math.cos(w * q), sn = Math.sin(w * q), v = new Float64Array(16), o = (si + q) * 16;
      for (let k = 0; k < 8; k++) { const r = a[o + 2 * k], i = a[o + 2 * k + 1]; v[2 * k] = r * c + i * sn; v[2 * k + 1] = i * c - r * sn; }
      x.push(v);
    }
    for (let t = 0; t < 1 << (3 * g); t++) {
      let r = 0, i = 0, bits = 0;
      for (let q = 0; q < g; q++) { const k = (t >> (3 * q)) & 7; r += x[q][2 * k]; i += x[q][2 * k + 1]; bits = bits << 3 | INV_GRAY[k]; }
      const m = r * r + i * i;
      if (m > mx) mx = m;
      for (let b = 0; b < 3 * g; b++) { if ((bits >> (3 * g - 1 - b)) & 1) { if (m > m1[b]) m1[b] = m; } else if (m > m0[b]) m0[b] = m; }
    }
    const norm = each ? Math.sqrt(mx) + 1e-30 : 1;
    for (let b = 0; b < 3 * g; b++) llr[3 * si + b] = (Math.sqrt(m0[b]) - Math.sqrt(m1[b])) / norm;
  }
  let ss = 0; for (const v of llr) ss += v * v;
  const scale = 2.83 / Math.sqrt(ss / 174 + 1e-30);
  for (let i = 0; i < 174; i++) llr[i] *= scale;
  return llr;
}
function crcOk(bits) {
  const crc = crc14(bits.subarray(0, 77));
  for (let i = 0; i < 14; i++) if (crc[i] !== bits[77 + i]) return false;
  return true;
}
// A codeword from OSD or with assumed bits always fits somewhat, and the CRC lets 1 in 16384 through: on a full band
// that is a false message every few minutes. So it also needs SURE: share of the soft bits that agree + 0.01 x sync
// (up to 8). Codewords from noise: 0.86 ... 0.91 + 0.035; right ones on the real band 0.96 and more.
const X = { sure: 0.95, z: 5, now: 2.5, minSync: 2.5, win: 2, passes: 6, ap: 1, add: 1, my: 1, maxBp: 40, skip: 1, peaks: 2, late: 5, robust: 1, cand: 500, stall: 6, osd2: 32, hann: 0.25 };
const sureOf = (q, sync) => q + 0.01 * Math.min(sync, 8);
// share of the soft bits' weight that agrees with the codeword, over the bits that were not assumed
function agreement(llr, bits, known) {
  let g = 0, all = 0;
  for (let i = 0; i < 174; i++) { if (known && known[i]) continue; const w = Math.abs(llr[i]); all += w; if ((llr[i] < 0) === !!bits[i]) g += w; }
  return g / all;
}
// bits that can be assumed: "CQ <call> <grid>", and "<my call> <call> ..." (someone answers me)
function assume(text, answer) {
  const m = pack77(text), k = new Int8Array(174);
  if (!m || m.type === '0.0') return null;
  for (let i = 0; i < 77; i++) if (i < 29 || i === 57 || (i === 58 && !answer) || i >= 74) k[i] = m.bits[i] ? -1 : 1;
  return k;
}
const AP_CQ = assume('CQ K1ABC FN42', false);
function assumed(llrs, sync, stall, mine, cq = AP_CQ) {
  if (sync < 3) return null;
  for (const known of mine ? [mine, cq] : [cq]) for (let m = 0; m < llrs.length; m++) {
    const l = Float64Array.from(llrs[m], (v, i) => known[i] ? known[i] * 15 : v);
    let d = ldpcDecodeFast(l, 40, stall);
    if (!d) { const o = osdDecode(l, X.osd2); if (o) d = { bits: o.bits, iters: 0 }; }
    if (!d || !crcOk(d.bits)) continue;
    const sure = sureOf(agreement(llrs[m], d.bits, known), sync);
    if (sure >= X.sure) { d.nsym = m + 1; d.sure = sure; d.how = known === mine ? 'to me' : 'cq'; return d; }
  }
  return null;
}

// ---- what earlier slots tell about this one. Memory: signals that were not readable (their soft bits), and the
// stations heard with frequency and text. Slots are counted; stations send in every other one.
class Memory {
  // enc: text -> { codeword } of the mode; cq: its assumed bits (FT4 sends the message bits scrambled)
  constructor(enc = encode, cq = AP_CQ) { this.enc = enc; this.cq = cq; this.slot = -1; this.failed = []; this.heard = []; this.words = new Map(); }
  start(slot) {
    if (slot < this.slot) { this.failed = []; this.heard = []; }
    this.slot = slot;
    this.failed = this.failed.filter(f => slot - f.slot <= 4); this.heard = this.heard.filter(h => slot - h.slot <= 8);
  }
  codeword(text) {
    let c = this.words.get(text);
    if (c === undefined) { const e = this.enc(text); c = e ? e.codeword : null; if (this.words.size > 20000) this.words.clear(); this.words.set(text, c); }
    return c;
  }
  // texts that may follow on this frequency: the same again, and the next steps of contacts heard there
  expected(freq) {
    const out = new Set(), my = X.my && this.my;
    const steps = (to, from) => {
      for (const e of ['RR73', '73', 'RRR']) out.add(`${to} ${from} ${e}`);
      for (let n = -24; n <= 15; n++) { const v = (n < 0 ? '-' : '+') + String(Math.abs(n)).padStart(2, '0'); out.add(`${to} ${from} ${v}`); out.add(`${to} ${from} R${v}`); }
    };
    for (const h of this.heard) {
      if (Math.abs(h.freq - freq) > 4 || h.text.includes('<')) continue;
      if ((this.slot - h.slot) % 2 === 0) out.add(h.text);
      const w = h.text.split(' '), even = (this.slot - h.slot) % 2 === 0, cq = w[0] === 'CQ';
      // a station heard here may answer me
      if (my && even && w.length >= 3) { const from = cq ? w[w.length - 2] : w[1]; if (from !== my) { steps(my, from); if (/^[A-R]{2}\d\d$/.test(w[w.length - 1]) && w[w.length - 1] !== 'RR73') out.add(`${my} ${from} ${w[w.length - 1]}`); } }
      if (w.length !== 3 || cq) continue;
      if (even) steps(w[0], w[1]); else steps(w[1], w[0]);
    }
    return out;
  }
}
// a signal that could not be read (f) -> decode with the help of the memory, or null
function remembered(f, mem, stall) {
  if (f.sync < X.minSync) return null;
  // how well this slot alone fits a codeword, in standard deviations: on the 97 check bits only, they differ in
  // about half of their places between any two messages, even when only the report differs
  const l = f.llrs[1];
  let ss = 0; for (let i = 77; i < 174; i++) ss += l[i] * l[i];
  const score = cw => { let x = 0; for (let i = 77; i < 174; i++) x += cw[i] ? -l[i] : l[i]; return x / Math.sqrt(ss); };
  // 1. added to the same station's unreadable signals 2 and 4 slots ago (same frequency and start time)
  const old = mem.failed.filter(o => (mem.slot - o.slot) % 2 === 0 && o.slot < mem.slot && Math.abs(o.freq - f.freq) < 1.5 && Math.abs(o.dt - f.dt) < 0.04);
  if (X.add) for (const set of old.length > 1 ? [...old.map(o => [o]), old] : old.map(o => [o])) for (let m = 0; m < f.llrs.length; m++) {
    const sum = Float64Array.from(f.llrs[m], (v, i) => set.reduce((x, o) => x + o.llrs[m][i], v) / Math.sqrt(set.length + 1));
    let d = ldpcDecodeFast(sum, 40, stall);
    if (!d) { const o = osdDecode(sum, X.osd2); if (o) d = { bits: o.bits, iters: 0 }; }
    // the sum may show the older message while the station now sends the next one: this slot must fit too
    if (d && crcOk(d.bits) && score(d.bits) >= X.now) { const sure = sureOf(agreement(sum, d.bits), f.sync); if (sure >= X.sure) return { bits: d.bits, iters: d.iters, nsym: m + 1, sure, how: 'added' }; }
    const c = assumed([sum], f.sync, stall, mem.mine, mem.cq); if (c && score(c.bits) >= X.now) return Object.assign(c, { how: 'added cq', nsym: m + 1 });
  }
  // 2. compared with the texts expected here
  let best = null, z1 = -9, z2 = -9;
  for (const t of mem.expected(f.freq)) {
    const cw = mem.codeword(t); if (!cw) continue;
    const z = score(cw); if (z > z1) { z2 = z1; z1 = z; best = cw; } else if (z > z2) z2 = z;

  }
  if (z1 >= X.z && z1 - z2 >= 1) return { bits: Uint8Array.from(best), iters: 0, nsym: 6, sure: z1, how: 'expected' };
  return null;
}
// Time and frequency of a decoded signal from all 79 known tones (blocks of 6 added in phase), to a fraction of a
// sample and ~0.01 Hz: what is left after subtract() depends on it.
const ALL_SYMS = Array.from({ length: NSYM }, (_, k) => k);
function fitKnown(bb, i0, dfo, tones) {
  const W = 2 * Math.PI * SPS2 / FS2, B = 6;
  const power = (i, f0, es) => {
    const a = toneAmps(bb, i, f0, ALL_SYMS), w0 = Math.PI + W * Math.round(f0 * 100) / 100;
    return es.map(e => {
      const w = w0 + W * e; let p = 0;
      for (let s = 0; s < NSYM; s += B) {
        let x = 0, y = 0;
        for (let q = s; q < Math.min(NSYM, s + B); q++) { const k = q * 16 + 2 * tones[q], c = Math.cos(w * (q - s)), sn = Math.sin(w * (q - s)); x += a[k] * c + a[k + 1] * sn; y += a[k + 1] * c - a[k] * sn; }
        p += x * x + y * y;
      }
      return p;
    });
  };
  const top = (a, b, c) => { const d = a - 2 * b + c; return d < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / d)) : 0; };
  const es = [-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3], P = [-3, -2, -1, 0, 1, 2, 3].map(d => power(i0 + d, dfo, es));
  let bi = 3, bk = 3;
  P.forEach((row, i) => row.forEach((p, k) => { if (p > P[bi][bk]) { bi = i; bk = k; } }));
  return { i0: i0 + bi - 3 + (bi > 0 && bi < 6 ? top(P[bi - 1][bk], P[bi][bk], P[bi + 1][bk]) : 0),
           dfo: Math.round(dfo * 100) / 100 + es[bk] + (bk > 0 && bk < 6 ? 0.1 * top(P[bi][bk - 1], P[bi][bk], P[bi][bk + 1]) : 0) };
}
// a call that can exist: helped decodes with another one are inventions
const callOk = c => /^(?:[A-Z]|[A-Z]{2}|[2-9][A-Z]|[A-Z][2-9])\d[A-Z]{1,3}$/.test(c) && !/^(?:Q|[KNWGFIMRB]\d\d)/.test(c);
// (also refused: rover calls and "R <locator>", both of North American contests, which random bits give half of the time)
const plausible = text => {
  const w = text.split(' ');
  if (w.length > 4 || /\/R\b| R [A-R]{2}\d\d$/.test(text)) return false;
  if (w[0] !== 'CQ') return w.length <= 3 && w.slice(0, 2).every(c => c.startsWith('<') || callOk(c.replace(/\/P$/, '')));
  return callOk((w.length === 4 || (w.length === 3 && !/^[A-R]{2}\d\d$/.test(w[2])) ? w[2] : w[1]).replace(/\/P$/, ''));
};
// messages with a call in full letters (type 4): random bits fill all its 11 places
const plausible4 = text => !text.split(' ').some(c => c.replace(/[<>]/g, '').length > 10);
const helpedOk = (text, bits77) => bits77[74] ? plausible4(text) : plausible(text);
// one candidate -> decode or null
function decodeCandidate(spec, c, hashes, stall, mine, mode) {
  const bb = baseband(spec, c.f0);
  const fOff = c.f0 + 3.5 * TONE_HZ - bb.fc;             // rounding of the band centre
  const i00 = Math.round(c.frame * NSPS / 2 / (FS / FS2)), grid = [];
  for (let di = -18; di <= 18; di += 3)                     // coarse: 3 samples (16 ms), 0.3 Hz
    for (let dfo = -2.4; dfo <= 2.41; dfo += 1.2) grid.push(syncPhase(bb, i00 + di, fOff + dfo, 0.6, 0.3));
  grid.sort((a, b) => b.coh - a.coh);
  const second = mode.peaks > 1 && grid.find(g => g.coh > 0.5 * grid[0].coh && (Math.abs(g.i0 - grid[0].i0) > 4 || Math.abs(g.dfo - grid[0].dfo) > 0.7));
  let fail = null;
  for (const start of second ? [grid[0], second] : [grid[0]]) {
    const d = decodeAt(spec, bb, fOff, start, hashes, stall, mine, mode);
    if (d && !d.fail) return d;
    if (d && (!fail || d.sync > fail.sync)) fail = d;
  }
  return fail;
}
function decodeAt(spec, bb, fOff, best, hashes, stall, mine, mode) {
  const look = (i0, dfo, range, step) => { const r = syncPhase(bb, i0, dfo, range, step); if (r.coh > best.coh) best = r; };
  for (const [r, st] of [[0.3, 0.1], [0.1, 0.05]]) { const b = best; best = { coh: -1 }; for (let di = -1; di <= 1; di++) look(b.i0 + di, b.dfo, r, st); }
  best.s = syncScore(bb, best.i0, best.dfo);
  if (best.s < 2) return null;
  const a = toneAmps(bb, best.i0, best.dfo, DATA_SYMS);
  // bit metrics from single symbols, then from triples added in phase, until one decodes; OSD last
  let d = null;
  const llrs = [];
  for (const n of mode.metrics) {
    const l = softBits(a, best.dfo, n);
    llrs.push(l);
    if ((d = ldpcDecodeFast(l, X.maxBp, stall))) { d.nsym = n; break; }
  }
  // BP failed: OSD for candidates with a usable sync (on the real band +14 % decodes for +8 % time, no
  // false decodes in 40 noise slots; the CRC-14 below is its check)
  if (!d && best.s >= OSD_SYNC) for (const m of mode.osd) {
    const o = osdDecode(llrs[m], X.osd2);
    if (!o || !crcOk(o.bits)) continue;
    const sure = sureOf(agreement(llrs[m], o.bits), best.s);
    if (sure >= X.sure) { d = { bits: o.bits, iters: 0, nsym: m + 1, sure, how: 'osd' }; break; }
  }
  if (!d && X.ap) d = assumed(llrs, best.s, stall, mine);
  if (!d) return { fail: true, freq: bb.fc - 3.5 * TONE_HZ + best.dfo, dt: best.i0 / FS2 - 0.5, sync: best.s, llrs, bb, i0: best.i0, dfo: best.dfo, a, spec };
  return finish(spec, bb, best, a, d, llrs, hashes);
}
// codeword -> message, SNR, exact time and frequency; null if it is not a message
function finish(spec, bb, best, a, d, llrs, hashes) {
  const bits77 = d.bits.subarray(0, 77), crc = crc14(bits77);
  for (let i = 0; i < 14; i++) if (crc[i] !== d.bits[77 + i]) return null;
  if (d.bits.every(x => x === 0)) return null;
  const text = unpack77(bits77, hashes);
  if (text === null || (d.how && d.how !== 'expected' && !helpedOk(text, bits77))) return null;
  // SNR in 2500 Hz: decoded tone power against the other tones (noise per 6.25 Hz bin)
  const tones = symbols(d.bits);
  let ps = 0, pn = 0;
  DATA_SYMS.forEach((sym, si) => { for (let k = 0; k < 8; k++) { const p = a[si * 16 + 2 * k] ** 2 + a[si * 16 + 2 * k + 1] ** 2; if (k === tones[sym]) ps += p; else pn += p; } });
  ps /= 58; pn /= 58 * 7;
  // the other tones of each symbol give the noise for weak signals (their leakage caps strong ones near
  // 0 dB); the spectrum is right for strong ones (neighbours' skirts raise its noise for weak ones): both
  // err low, so the larger of the two
  const st = Math.max(-28, Math.round(10 * Math.log10(Math.max(1e-6, ps - pn) / (pn * 2500 / TONE_HZ))));
  const sp = snrFromSpectrum(spec, bb.fc - 3.5 * TONE_HZ + best.dfo);
  const covered = d.how && d.how !== 'osd';                // the spectrum there is mostly another station
  const snr = sp !== null && !covered ? Math.max(sp, st) : st;
  Object.assign(best, fitKnown(bb, best.i0, best.dfo, tones));
  return { text, freq: bb.fc - 3.5 * TONE_HZ + best.dfo, dt: best.i0 / FS2 - 0.5, snr, iters: d.iters, nsym: d.nsym, sure: d.sure, how: d.how, q: agreement(llrs[0], d.bits), sync: best.s, tones, bits77: Uint8Array.from(bits77) };
}

// cos by a 4096-point table with linear interpolation (|error| < 3e-7)
const COS_N = 4096, COS_T = new Float64Array(COS_N + 1);
for (let i = 0; i <= COS_N; i++) COS_T[i] = Math.cos(2 * Math.PI * i / COS_N);
function fastCos(x) {
  let u = x / (2 * Math.PI); u -= Math.floor(u); u *= COS_N;
  const i = u | 0, f = u - i;
  return COS_T[i] + f * (COS_T[i + 1] - COS_T[i]);
}
// remove a decoded signal from the audio: its waveform phase is known, its complex envelope is
// estimated by mixing the audio down with that phase and averaging over one symbol
function subtract(audio, d) {
  const phase = gfskPhase(d.tones, d.freq), start = Math.round((d.dt + 0.5) * FS), n = phase.length;
  const zr = new Float64Array(n), zi = new Float64Array(n), cs = new Float64Array(n), sn = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const c = fastCos(phase[i]), s = fastCos(phase[i] - Math.PI / 2);
    cs[i] = c; sn[i] = s;
    const k = start + i;
    if (k < 0 || k >= audio.length) continue;
    zr[i] = audio[k] * c; zi[i] = -audio[k] * s;
  }
  // moving average over NSPS samples (centred): 2 x the mean is the complex amplitude
  const half = Math.round(NSPS / 2 * X.win);
  let sr = 0, si = 0;
  const cr = new Float64Array(n + 1), ci = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { sr += zr[i]; si += zi[i]; cr[i + 1] = sr; ci[i + 1] = si; }
  for (let i = 0; i < n; i++) {
    const k = start + i;
    if (k < 0 || k >= audio.length) continue;
    const a = Math.max(0, i - half), b = Math.min(n, i + half), m = b - a;
    const ar = 2 * (cr[b] - cr[a]) / m, ai = 2 * (ci[b] - ci[a]) / m;
    audio[k] -= ar * cs[i] - ai * sn[i];
  }
}

// audio: Float32Array of one slot at 12 kS/s (up to 15 s, sample 0 = slot start); not modified.
// opt.memory (FT8.Memory) and opt.slot (count of 15 s slots) let it use earlier slots, opt.my the user's call.
// Every decode names its way in `how`: undefined = plain, 'osd', 'cq' / 'to me' (bits assumed), 'added' (to earlier slots),
// 'expected' (compared with the texts that can follow here).
// Effort (12 recorded 40 m slots, Node on the PC): the defaults 309 messages in 2.3 s per slot (jt9 -d 3 with history 297, multithreaded
// 329); for phones { stall: 4, maxCand: 160, maxCand2: 100, passes: 5, peaks: 1 }: 293 in 0.9 s.
function decode(audio, opt = {}) {
  const fmin = opt.fmin || 150, fmax = opt.fmax || 3100, hashes = opt.hashes || null, passes = opt.passes || X.passes;
  const t0 = Date.now(), work = Float32Array.from(audio), found = new Map(), mem = opt.memory || null;
  const late = (spare = 0) => Date.now() - t0 > (opt.budgetMs || Infinity) - spare;     // opt.budgetMs: stop there with what is found, a TX must not wait
  const mode = { metrics: opt.metrics || METRICS, osd: opt.metrics ? opt.metrics.map((_, i) => i) : OSD_METRICS, peaks: opt.peaks || X.peaks };
  let ncand = 0;
  const mine = opt.my ? assume(`${opt.my} K1ABC FN42`, true) : null;
  if (mem) { mem.my = opt.my || ''; mem.mine = mine; mem.start(opt.slot); }
  // A candidate that failed fails again as long as nothing was subtracted near it: tried[] remembers them.
  let failed = [], tried = [], fresh = [];
  const take = d => { if (d && !found.has(d.text)) { found.set(d.text, d); fresh.push(d); } };
  for (let pass = 0; pass < passes; pass++) {
    const cands = coarse(work, fmin, fmax, pass ? (opt.maxCand2 || X.cand) : (opt.maxCand || X.cand));
    const re = new Float64Array(NBIG), im = new Float64Array(NBIG);
    re.set(work.subarray(0, Math.min(work.length, NBIG)));
    fft(re, im);
    const spec = { re, im, len: Math.min(work.length, NBIG) };
    if (X.skip) { const near = f => fresh.some(d => Math.abs(d.freq - f) < 60); tried = tried.filter(t => !near(t.f0)); failed = failed.filter(f => !near(f.freq)); } else { tried = []; failed = []; }
    fresh = [];
    for (const c of cands) {                                            // strongest first
      if (late()) break;
      if (tried.some(t => Math.abs(t.f0 - c.f0) < 0.1 && t.frame === c.frame)) continue;
      ncand++;
      const d = decodeCandidate(spec, c, hashes, opt.stall || X.stall, mine, mode);
      if (d && !d.fail) { take(d); continue; }
      tried.push(c); if (d) failed.push(d);
    }
    // nothing new without help, or the last pass: the memory
    if (mem && (!fresh.length || pass === passes - 1)) for (const f of failed) {
      if (f.asked) continue;
      if (late()) break;
      f.asked = true;
      const d = remembered(f, mem, opt.stall || X.stall);
      if (d) { const r = finish(spec, f.bb, { i0: f.i0, dfo: f.dfo, s: f.sync }, f.a, d, f.llrs, hashes); if (r) { f.done = true; take(r); } }
    }
    if (!fresh.length) break;
    if (late(400)) break;                                               // a pass costs a search and a long FFT before its first candidate
    for (const d of fresh) subtract(work, d);
  }
  if (mem) {
    for (const f of failed) if (!f.done && f.sync >= X.minSync) mem.failed.push({ slot: mem.slot, freq: f.freq, dt: f.dt, llrs: f.llrs });
    for (const d of found.values()) mem.heard.push({ slot: mem.slot, freq: d.freq, text: d.text });
  }
  const out = [...found.values()].sort((a, b) => a.freq - b.freq);
  out.ms = Date.now() - t0; out.candidates = ncand;
  return out;
}

const FT8 = { pack77, unpack77, crc14, encode174, symbols, synth, encode, hashCall, HashBook, Memory, remembered, assume, assumed, agreement, sureOf, crcOk, helpedOk, stdCall6, sendable,
              decode, ldpcDecode: ldpcDecodeFast, osdDecode, fft, setMetrics: (m, o) => { METRICS = m; OSD_METRICS = o; }, softBits, X,
              COSTAS, GRAY, COLS, GEN_BITS: genBits, NSYM, FS, NSPS, TONE_HZ };
if (typeof module !== 'undefined' && module.exports) module.exports = FT8; else root.FT8 = FT8;
})(typeof self !== 'undefined' ? self : this);
