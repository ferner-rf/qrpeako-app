// Simulated board: the same frames as the real one (docs/usb-protocol.md), nine bands, telemetry of STATUS version 6 and
// stations that answer in FT8 / FT4, so that a whole contact can be tried without a radio. Nothing is transmitted.
import { T_CMD, T_SPECTRUM, T_STATUS, T_AUDIO, T_TEXT, T_FW_DATA, T_FW_ACK } from './proto.js?v=77670042';
/* global FT8, FT4, CW, WSPR */
function loPlan(wanted, cur, forceRef = 0) {   // firmware/src/clocks/lo_plan.c rule, 25 MHz crystal
  const X = 25e6, lo = 3000, hi = 38000, centre = (lo + hi) / 2;
  const evalS = s => { const f = X * s.fb / (s.r * s.p1 * s.p2 * 2 * s.n); return { ...s, f, off: wanted - f, vco: X * s.fb / s.r }; };
  if (cur) { const e = evalS(cur); if (Math.abs(e.off) >= lo && Math.abs(e.off) <= hi && (!forceRef || cur.r === forceRef)) return e; }
  let best = null;
  const better = (a, b) => a.r !== b.r ? a.r < b.r : a.fb !== b.fb ? a.fb > b.fb :
    Math.abs(Math.abs(a.off) - centre) !== Math.abs(Math.abs(b.off) - centre) ? Math.abs(Math.abs(a.off) - centre) < Math.abs(Math.abs(b.off) - centre) :
    a.f !== b.f ? a.f < b.f : a.n < b.n;
  for (let r = 1; X / r >= 5e6; r++) {
    if (forceRef && r !== forceRef) continue;
    for (let fb = 16; fb <= 320; fb++) {
      const vco = X * fb / r; if (vco < 750e6 || vco > 1600e6) continue;
      for (let p1 = 1; p1 <= 7; p1++) for (let p2 = 1; p2 <= p1; p2++) {
        const out = vco / (p1 * p2); if (out > 150e6) continue;
        const n0 = Math.max(1, Math.ceil(out / (2 * (wanted + hi)))), n1 = Math.min(63, Math.floor(out / (2 * (wanted - hi))));
        for (let n = n0; n <= n1; n++) {
          const e = evalS({ r, fb, p1, p2, n });
          if (Math.abs(e.off) < lo || Math.abs(e.off) > hi) continue;
          if (!best || better(e, best)) best = e;
        }
      }
    }
  }
  return best;
}
// name, edges, FT8 dial, FT4 dial, voice, simulated SWR
const BANDS = [['80m', 3500000, 3800000, 3573000, 3575000, 3690000, 7.5], ['60m', 5351500, 5366500, 5357000, 5357000, 5354000, 4.1],
  ['40m', 7000000, 7200000, 7074000, 7047500, 7090000, 1.3], ['30m', 10100000, 10150000, 10136000, 10140000, 0, 2.4], ['20m', 14000000, 14350000, 14074000, 14080000, 14285000, 1.4],
  ['17m', 18068000, 18168000, 18100000, 18104000, 18130000, 2.6], ['15m', 21000000, 21450000, 21074000, 21140000, 21285000, 1.5], ['12m', 24890000, 24990000, 24915000, 24919000, 24950000, 3.4],
  ['10m', 28000000, 29700000, 28074000, 28180000, 28360000, 1.2]];
const CWDIAL = { '80m': 3560e3, '40m': 7030e3, '30m': 10116e3, '20m': 14060e3, '17m': 18086e3, '15m': 21060e3, '12m': 24906e3, '10m': 28060e3 };
// key pattern of a text, one entry per dot length
const units = t => [...(t.split(' ').map(w => [...w].map(c => [...CW.MORSE[c]].map(e => e === '-' ? '111' : '1').join('0')).join('000')).join('0000000') + '0000000')].map(Number);
const CWST = [[0, 20, 'CQ CQ DE DL1ABC DL1ABC K          '], [1300, 25, 'CQ TEST F5ABC F5ABC TEST       '], [-2100, 16, 'G4XYZ DE OH2ABC GM UR RST 579 579 = NAME TIMO = BK        ']];
const CALLS = [['DL1ABC', 'JO62'], ['F5ABC', 'JN18'], ['G4XYZ', 'IO91'], ['K1ABC', 'FN42'], ['JA1ABC', 'PM95'], ['SP9ABC', 'JO90'], ['EA3ABC', 'JN11'], ['VK2XYZ', 'QF56'], ['OH2ABC', 'KP20'], ['PY2ABC', 'GG66']];

export function startDemo(push) {
  const dec = new TextDecoder(), enc = new TextEncoder(), N = 1024, bin = 93750 / N;
  const st = { wanted: 14074000, mode: 1, filter: 0, lo: null, seq: 0, tx: 0, reason: 0, txT0: 0, ka: 0, src: 1, level: 0.9, audio: null, temp: 31, digi: 'FT8', text: '', reply: null, call: '-', grid: '-', cwq: null, cwtx: 0, xtal: 14.5 };
  const cwKeys = CWST.map(([, , t]) => units(t.trimEnd()).concat(Array(t.length - t.trimEnd().length).fill(0).flatMap(() => [0, 0, 0, 0, 0, 0, 0])));
  const cwKey = (j, t) => { const k = cwKeys[j], u = Math.floor(t / (1.2 / CWST[j][1])); return k[u % k.length]; };                         // station j, seconds
  const cwReply = t => { const q = st.cwq; if (!q || t < q.at) return -1; const u = Math.floor((t - q.at) / 0.06); if (u >= q.k.length) { st.cwq = null; return -1; } return q.k[u]; };
  st.lo = loPlan(st.wanted, null);
  const band = () => BANDS.findIndex(b => st.wanted >= b[1] && st.wanted <= b[2]);
  const end = r => { if (st.tx) { if (performance.now() - st.txT0 > (st.digi === 'FT4' ? 4900 : 12500)) st.loaded = false; st.tx = 3; st.reason = r; setTimeout(() => { st.tx = 0; }, 30); } };
  const text = t => push(T_TEXT, enc.encode(t), 1);
  let rnd = 1; const rand = () => { rnd = (rnd * 1664525 + 1013904223) >>> 0; return rnd / 4294967296; };

  function frame() {
    const t = performance.now() / 1000, p = new Float64Array(N), fLo = st.lo.f, b = BANDS[band()];
    for (let k = 0; k < N; k++) p[k] = 10 ** ((-120 + 3 * Math.exp(-Math.abs(k - N / 2) * bin / 2500)) / 10) * (0.4 + 0.6 * -Math.log(rand() + 1e-9));
    const add = (f, w, db) => { const c = (f - fLo) / bin + N / 2, s = Math.max(w / bin, 0.9); for (let k = Math.max(0, Math.floor(c - 3 * s)); k <= Math.min(N - 1, c + 3 * s); k++) p[k] += 10 ** (db / 10) * Math.exp(-2 * ((k - c) / s) ** 2); };
    if (b) {
      for (let i = 0; i < 9; i++) if (Math.floor(t / 15 + i) % 2) add(b[3] + 300 + i * 290, 50, -95 + 18 * Math.sin(i * 1.7));
      if (b[5]) [[-26e3, -88], [-11e3, -76], [0, -70], [8e3, -92], [21e3, -80]].forEach(([o, db], j) => {
        if (Math.sin(t / 2.1 + j * 2) > -0.4) for (let k = 0; k < 5; k++) add(b[5] + o + (b[5] < 1e7 && b[0] !== '60m' ? -1 : 1) * (400 + k * 450), 200, db - k * 3 + 9 * Math.sin(t * 9 + k * 2 + j)); });
    }
    if (b && CWDIAL[b[0]]) { const s = Date.now() / 1000, r = cwReply(s); CWST.forEach(([o], j) => { if (!(j === 0 && (st.cwq || st.cwtx)) && cwKey(j, s)) add(CWDIAL[b[0]] + o, 40, -88 - 5 * j); }); if (r === 1) add(st.wanted, 40, -88); }
    if (st.tx === 2 && !st.cwtx) { if (performance.now() - st.ka > 1500) end(2); else if (performance.now() - st.txT0 > 180000) end(3); }
    const u = new Uint8Array(36 + N), v = new DataView(u.buffer);
    v.setUint32(0, ++st.seq, true); v.setBigInt64(4, BigInt(Math.round(fLo * 1000)), true); v.setBigInt64(12, BigInt(st.wanted), true);
    v.setFloat32(20, bin, true); v.setFloat32(24, -140, true); v.setFloat32(28, 0.5, true); v.setUint16(32, N, true);
    for (let k = 0; k < N; k++) u[36 + k] = Math.max(0, Math.min(255, Math.round((10 * Math.log10(p[k]) + 140) * 2)));
    push(T_SPECTRUM, u);
    if (st.seq % 5) return;
    const s = new Uint8Array(172), w = new DataView(s.buffer), on = st.tx === 2, swr = b ? b[6] : 1, pw = on ? 5 * st.level ** 2 * (0.97 + 0.03 * rand()) : 0;
    st.temp += ((on ? 58 : 31) - st.temp) * 0.004;
    w.setBigInt64(0, BigInt(st.wanted), true); w.setBigInt64(8, BigInt(Math.round(fLo * 1000)), true); w.setBigInt64(16, BigInt(Math.round((st.wanted - fLo) * 1000)), true);
    s.set([st.mode, 0, 1, band() + 1, 1, 0, 0, 6], 24);
    w.setFloat32(68, 0.8, true); w.setFloat32(76, st.temp, true); w.setFloat32(80, on ? -8 : -120, true); w.setFloat32(84, on ? -14 : -120, true);
    s[105] = st.tx; s[106] = st.reason; s[107] = st.tx ? st.src : 0; w.setUint32(108, st.tx ? performance.now() - st.txT0 : 0, true); w.setUint16(112, 180, true); s[115] = 100;
    w.setUint32(116, on ? 720 : 0, true); s[132] = st.filter; w.setUint16(134, 600, true); w.setBigInt64(136, BigInt(Math.round(performance.now() * 1000 * (1 + 16e-6))), true);      // crystal 16 ppm fast
    s[144] = 3; w.setUint16(146, 3 | (on ? 28 : 0), true);
    [5.08 - 0.12 * pw / 5 * 2 + 0.01 * rand(), on ? 16.7 : 0, on ? 0.25 + 0.36 * pw : 0, pw, on ? swr : 0, 1].forEach((x, i) => w.setFloat32(148 + 4 * i, x, true));
    push(T_STATUS, s);
  }

  // receive audio: noise, five stations per slot and the answer of the station we work
  function slotAudio(slot, len) {
    if (st.digi === 'WSPR') {
      const buf = new Float32Array(len);
      [['DL1ABC', 'JO62', 23, 1452, -12], ['G4XYZ', 'IO91', 37, 1471, -17], ['K1ABC', 'FN42', 37, 1534, -21], ['VK2XYZ', 'QF56', 30, 1561, -23]].forEach(([c, g, p, f, snr]) => {
        const w = WSPR.synth(WSPR.encode(c, g, p).symbols, f, Math.sqrt(2 * 1e-4 / 3 * 2500 / 6000 * 10 ** (snr / 10))); for (let i = 0; i < w.length && 12000 + i < len; i++) buf[12000 + i] += w[i]; });
      return buf;
    }
    const lib = st.digi === 'FT4' ? FT4 : FT8, S = len / 12000, k = Math.floor(slot / S), buf = new Float32Array(len), msgs = [];
    for (let j = 0; j < 6; j++) {
      const [a, g] = CALLS[(k + 3 * j) % 10], b = CALLS[(k + 3 * j + 4) % 10][0];
      if (st.reply && (a === st.reply.call || b === st.reply.call)) continue;
      msgs.push([j % 3 === 2 ? `${b} ${a} -${String(8 + j * 2).padStart(2, '0')}` : `CQ ${a} ${g}`, 450 + 390 * j + (k % 4) * 20, -4 - 3 * j]);
    }
    if (st.reply) { msgs.push([st.reply.text, st.reply.f, -6]); st.reply = null; }
    for (const [m, f, snr] of msgs) {
      const e = lib.encode(m); if (!e) continue;
      const w = lib.synth(e.tones, f, Math.sqrt(2 * 1e-4 / 3 * 2500 / 6000 * 10 ** (snr / 10)));
      for (let i = 0; i < w.length && 6000 + i < len; i++) buf[6000 + i] += w[i];
    }
    return buf;
  }
  function audioFrames() {
    const A = st.audio, due = Math.floor((performance.now() - A.t0) * 12), S = st.digi === 'FT4' ? 7.5 : st.digi === 'WSPR' ? 120 : 15;
    while (due - A.idx >= 96) {
      const n = Math.min(192, due - A.idx), pl = new Uint8Array(8 + 2 * n), v = new DataView(pl.buffer);
      v.setUint32(0, A.idx, true); v.setUint16(4, n, true);
      for (let i = 0; i < n; i++, A.idx++) {
        const t = A.w0 + A.idx / 12000;
        if (st.mode === 3) {
          let x = 0.03 * (rand() + rand() + rand() - 1.5); const b = BANDS[band()], d = b && CWDIAL[b[0]], r = cwReply(t);
          if (d) CWST.forEach(([o], j) => { const f = d + o - st.wanted; if (Math.abs(f) < 250) { const e = A.e = A.e || [0, 0, 0, 0]; e[j] += ((j === 0 && (st.cwq || st.cwtx) ? 0 : cwKey(j, t)) - e[j]) * 0.02; x += 0.2 * e[j] * Math.sin(2 * Math.PI * ((600 + f) * A.idx / 12000 % 1)); } });
          if (r === 1) x += 0.2 * Math.sin(2 * Math.PI * (600 * A.idx / 12000 % 1));
          v.setInt16(8 + 2 * i, Math.round(32767 * x), true); continue;
        }
        const slot = Math.floor(t / S) * S;
        if (!A.cur || A.cur.slot !== slot || A.cur.S !== S) A.cur = { slot, S, buf: slotAudio(slot, S * 12000) };
        v.setInt16(8 + 2 * i, Math.round(32767 * Math.max(-1, Math.min(1, (A.cur.buf[Math.floor((t - slot) * 12000)] || 0) + 0.01 * (rand() + rand() + rand() - 1.5)))), true);
      }
      push(T_AUDIO, pl);
    }
  }
  // what the other station sends after our transmission
  function answerTo(m) {
    const w = m.split(' '), my = w[0] === 'CQ' ? w[1] : w[1], his = w[0] === 'CQ' ? 'OK1ABC' : w[0], x = w[2] || '';
    const r = w[0] === 'CQ' ? 'JO70' : /^[+-]/.test(x) ? 'R-12' : /^R[+-]/.test(x) ? 'RR73' : x === 'RR73' ? '73' : x === '73' ? '' : '-11';
    if (r) st.reply = { call: his, text: `${my} ${his} ${r}`, f: 2650 };
  }
  // antenna: a series resonance per band; the lowest SWR is the one of the table
  const vna = { q: [], n: 0, total: 0, at: 0 };
  function gamma(f) { const i = BANDS.findIndex(b => f >= b[1] && f <= b[2]), b = BANDS[i], f0 = (b[1] + b[2]) / 2 * (1 + [0, 0, -0.008, 0, 0.004, 0, 0.03, 0, -0.012][i]), r = b[6], x = 40 * (f / f0 - f0 / f), d = (r + 1) ** 2 + x * x; return [((r - 1) * (r + 1) + x * x) / d, 2 * x / d]; }
  function vnaRead() {
    const due = Math.min(vna.total, Math.floor((performance.now() - vna.at) / 40)); let out = '', n = 0;
    while (vna.n < due && n++ < 20) { const f = vna.q[vna.n++], [re, im] = gamma(f); out += `P ${f} 1 ${(re + 0.004 * (rand() - 0.5)).toFixed(5)} ${(im + 0.004 * (rand() - 0.5)).toFixed(5)} 0.0040 0\n`; }
    text(`VNAR ${vna.n < vna.total || n ? 1 : 0} ${vna.n} ${vna.total} 0\n${out}`);
  }
  // firmware update: accepts everything, 'restarts' into the other partition and confirms after 3 s
  const fw = { part: 'A', version: '0.1', size: 0, at: 0, since: -1e9, image: null };
  function fwCmd(a) {
    if (a[1] === 'begin') { Object.assign(fw, { size: +a[2], at: 0, image: new Uint8Array(+a[2]) }); return text('fw: ok\n'); }
    if (a[1] === 'commit') { if (!fw.size || fw.at !== fw.size) return text('fw: refused: image incomplete\n'); Object.assign(fw, { part: fw.part === 'A' ? 'B' : 'A', size: 0, since: performance.now() }); return text('fw: ok\n'); }
    text(`fw: version ${fw.version} build demo board 3 partition ${fw.part} ${performance.now() - fw.since < 3000 ? 'trial' : 'confirmed'}\n`);
  }
  function fwData(p) {
    const o = new DataView(p.buffer, p.byteOffset).getUint32(0, true), n = p.length - 4, a = new Uint8Array(5); if (o === fw.at) fw.at += n;
    if (o + n === fw.at && fw.at % 4096 && fw.at !== fw.size) return;
    new DataView(a.buffer).setUint32(0, fw.at, true); push(T_FW_ACK, a);
  }
  function handle(line) {
    const a = line.trim().split(/\s+/), k = a.slice(0, 2).join(' ');
    if (line === 'demo deaf') st.deaf = true;
    else if (a[0] === 'tune') { if (st.tx) return text('refused: transmitting\n'); if (st.deaf) { st.deaf = false; return text('no LO setting in the window\n'); } const f = +a[1], lo = loPlan(f, st.lo); if (!lo) return text('no LO setting in the window\n'); st.wanted = f; st.lo = lo; text(`tuned ${f} Hz\n`); }
    else if (a[0] === 'mode') { st.mode = { iq: 0, usb: 1, lsb: 2, cw: 3, am: 4 }[a[1]] ?? st.mode; text(`mode ${a[1]}\n`); }
    else if (a[0] === 'filter') { st.filter = Math.max(0, ['2.8k', '2.4k', '1.8k', '500', '250'].indexOf(a[1])); text(`filter ${a[1]}\n`); }
    else if (a[0] === 'caps') text('caps: board 3 tx on bands ' + BANDS.map((b, i) => `${i + 1}:${b[0]}:${b[1]}:${b[2]}`).join(' ') + '\n');
    else if (a[0] === 'station') { if (a[1] === 'call' || a[1] === 'grid') st[a[1]] = a[2]; if (a[1] === 'power') st.level = +a[2]; if (a[1] === 'xtal') { st.xtal = +a[2]; text(`xtal ref: +80.000 ppm, crystal now ${st.xtal < 0 ? '' : '+'}${st.xtal.toFixed(3)} ppm\n`); } text(`station: call ${st.call} grid ${st.grid} power ${st.level.toFixed(2)} ft8hz 1500 xtal ${st.xtal < 0 ? '' : '+'}${st.xtal.toFixed(2)} at 31.0 C\n`); }
    else if (k === 'txb limit') st.level = +a[2];
    else if (k === 'stream audio') { clearInterval(st.audio && st.audio.timer); st.audio = null; if (a[2] === 'on') { st.audio = { t0: performance.now(), w0: Date.now() / 1000, idx: 0 }; st.audio.timer = setInterval(audioFrames, 10); } }
    else if (k === 'cw send') {
      const wpm = +a[2], t = a.slice(3).join(' '), b = BANDS[band()], r = st.tx && !st.cwtx ? 'busy' : st.mode !== 3 ? 'mode' : !b ? 'outside band' : b[6] > 3 ? 'fault' : ''; if (r) return text(`cw send: refused (${r})\n`);
      if (!st.tx) { st.tx = 2; st.src = 3; st.reason = 0; st.txT0 = performance.now(); st.cwtx = performance.now() + 600; st.cws = ''; } st.cwtx += units(t).length * 1200 / wpm; st.cws += ' ' + t; clearTimeout(st.cwt);
      const done = () => { const w = st.cws.trim(), my = (w.match(/DE (\S+)/) || [])[1]; st.cwtx = 0; end(1); if (!my) return; const c = /^CQ/.test(w) ? 'OK1ABC' : w.split(' ')[0];
        st.cwq = { at: Date.now() / 1000 + 0.8, k: units(/^CQ/.test(w) ? `${my} DE ${c} ${c} K` : /73/.test(w) ? 'TU 73 EE' : /RST/.test(w) ? `R ${my} DE ${c} TU UR 579 579 BK` : `${my} DE ${c} GM TU UR 599 599 BK`) }; };
      st.cwt = setTimeout(done, st.cwtx - performance.now()); text(`cw: sending, ${wpm} wpm\n`);
    } else if (k === 'cw stop') { if (st.cwtx) { clearTimeout(st.cwt); st.cwtx = 0; end(1); } text('cw: stopping\n'); }
    else if (k === 'ptt ka') st.ka = performance.now();
    else if (k === 'ptt on' || k === 'demo cat') {
      const b = BANDS[band()], edge = st.wanted + (st.mode === 2 ? -3000 : 3000), r = st.tx ? 'busy' : !b || edge < b[1] || edge > b[2] ? 'outside band' : b[6] > 3 ? 'fault' : '';
      if (!r) { st.tx = 1; st.src = k === 'ptt on' ? 1 : 2; st.reason = 0; st.txT0 = st.ka = performance.now(); if (st.src === 2) st.ka += 1e9; setTimeout(() => { if (st.tx === 1) st.tx = 2; }, 47); }
      text(`ptt on: ${r || 'ok'}\n`);
    } else if (k === 'ptt off' || k === 'tx off') { if (k === 'tx off') { clearTimeout(st.cwt); st.cwtx = 0; } if (k === 'tx off' || st.src === 1) end(1); }
    else if (k === 'vna sweep') { if (st.tx) return text('TX active\n'); vna.q = []; for (let f = +a[2]; f <= +a[3]; f += +a[4]) vna.q.push(f); Object.assign(vna, { n: 0, total: vna.q.length, at: performance.now() }); text(`vna sweep: ${vna.total} points, about 1 s\n`); }
    else if (k === 'vna read') vnaRead(); else if (k === 'vna abort') { vna.total = vna.n; }
    else if (/^ft[48] load/.test(line)) st.loaded = true;                                  // as the firmware: a stopped message stays loaded, the next PTT sends it
    else if (line === 'ft8 clear') { if (st.tx) return; st.loaded = false; text('ft8: cleared\n'); }
    else if (line === 'demo loaded') text(`demo loaded ${!!st.loaded}\n`);
    else if (a[0] === 'fw') fwCmd(a);
    else if (a[0] === 'wspr') { text('wspr load: ok\n'); }
    else if (line === 'xtal ref') text(`xtal ref: +80.000 ppm, crystal now ${st.xtal < 0 ? '' : '+'}${st.xtal.toFixed(3)} ppm\n`);
    else if (a[0] === 'stream' || a[0] === 'xtal') return;
    else text(line === 'help' ? 'Demo: tune, mode, filter, caps, station, ptt on|off\n' : `(demo) ${line}: not simulated\n`);
  }
  const timer = setInterval(frame, 1000 / 23);
  return {
    kind: 'demo', stays: true,
    hint(x) { if (x.mode) st.digi = x.mode; if (x.sent) answerTo(x.sent); },     // what the board would hear on the air
    send: async (type, bytes) => { if (type === T_CMD) { const l = dec.decode(bytes); setTimeout(() => handle(l), 5); } else if (type === T_FW_DATA) { const p = bytes.slice(); setTimeout(() => fwData(p), 5); } },
    close: async () => { clearInterval(timer); clearInterval(st.audio && st.audio.timer); },
  };
}
