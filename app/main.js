// User interface (docs/app-concept.md): one mode choice sets everything, one main button, the board is the truth.
import { radio, store, connect, disconnect, demo, autoconnect } from './radio.js?v=77670042';
import { txReasons, txStates } from './proto.js?v=77670042';
import { Qso, STEPS, parse, report, freeHz, isGrid } from './qso.js?v=77670042';
import { Digi, MODES, every250 } from './digi.js?v=77670042';
import { player, mic } from './audio.js?v=77670042';
import { Waterfall } from './waterfall.js?v=77670042';
import { country, gridLL, path, gridOf } from './geo.js?v=77670042';
import { Log, bandName } from './log.js?v=77670042';
import { Logbook, saveFile } from './logbook.js?v=77670042';
import { Morse, FILTERS } from './morse.js?v=77670042';
import { Beacon, HALF, PERIOD, toDbm } from './beacon.js?v=77670042';
import { Antenna } from './antenna.js?v=77670042';
import { Crystal } from './crystal.js?v=77670042';
import { last } from './clean.js?v=77670042';
import { WorldMap, Heard, KEEP } from './map.js?v=77670042';
import { Scan } from './scan.js?v=77670042';
import { VoiceCq } from './voice.js?v=77670042';
import { FwUpdate, parseUf2 } from './fwupdate.js?v=77670042';
/* global FT8 */
const $ = i => document.getElementById(i), all = (s, f) => document.querySelectorAll(s).forEach(f);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const mhz = f => (f / 1e6).toFixed(5), utc = t => new Date(t).toISOString().slice(11, 16), hms = t => new Date(t * 1000).toISOString().slice(11, 19);

// usual frequencies per band; the bands and their edges come from the board (caps)
const DIAL = { FT8: { '80m': 3573e3, '60m': 5357e3, '40m': 7074e3, '30m': 10136e3, '20m': 14074e3, '17m': 18100e3, '15m': 21074e3, '12m': 24915e3, '10m': 28074e3 },
  FT4: { '80m': 3575e3, '40m': 7047.5e3, '30m': 10140e3, '20m': 14080e3, '17m': 18104e3, '15m': 21140e3, '12m': 24919e3, '10m': 28180e3 },
  CW: { '80m': 3560e3, '40m': 7030e3, '30m': 10116e3, '20m': 14060e3, '17m': 18086e3, '15m': 21060e3, '12m': 24906e3, '10m': 28060e3 },
  WSPR: { '80m': 3568.6e3, '60m': 5364.7e3, '40m': 7038.6e3, '30m': 10138.7e3, '20m': 14095.6e3, '17m': 18104.6e3, '15m': 21094.6e3, '12m': 24924.6e3, '10m': 28124.6e3 },
  voice: { '80m': 3690e3, '60m': 5354e3, '40m': 7090e3, '20m': 14285e3, '17m': 18130e3, '15m': 21285e3, '12m': 24950e3, '10m': 28360e3 } };
const secs = v => (v > -0.05 ? '+' : '−') + Math.abs(v).toFixed(1) + ' s';
const NAMES = { voice: 'Voice', CW: 'CW', FT8: 'FT8', FT4: 'FT4', WSPR: 'WSPR' };
const st = { view: 'radio', mode: store.get('n-mode', 'FT8'), band: store.get('n-band', '20m'), side: 'usb', zoom: true, last: store.get('n-last', {}), call: '', grid: '', level: 0.3, ptt: null, want: false,
             lock: store.get('n-lock', false), only: store.get('n-only', false), auto: true, slots: [], seenGrid: new Map(), dt: null, swr: null, note: '', started: false, console: '' };
const log = new Log(store), wf = new Waterfall($('spec'), $('wf'));
const digital = () => st.mode === 'FT8' || st.mode === 'FT4', isCw = () => st.mode === 'CW', isW = () => st.mode === 'WSPR', full = () => radio.caps.board === 3 ? 5 : 5.4;      // W at full level (Rev 0.1 measured, Rev 0.3 design value)
const watts = l => full() * l * l, W = p => p < 1 ? p.toFixed(2) + ' W' : p.toFixed(1) + ' W';

let tt; function toast(t) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(tt); tt = setTimeout(() => { $('toast').hidden = true; }, 6000); }
function conlog(t) { st.console = (st.console + t.replace(/\n?$/, '\n')).slice(-20000); if ($('con')) { $('con').textContent = st.console; $('con').scrollTop = 1e6; } }

/* ---- contact and digital modes */
const qso = new Qso({
  onLog: l => { log.add({ t: new Date().toISOString(), call: l.call, grid: l.grid || st.seenGrid.get(l.call) || '', sent: l.sent, rcvd: l.rcvd, f: radio.wanted, mode: digi.mode, txhz: digi.hz, my: st.call, mygrid: st.grid, w: +watts(outLevel()).toFixed(2) }); toast(`${l.call} is in the log.`); },
  onEnd: (why, his) => { if (why === 'no answer') toast(his ? `${his} did not answer. Stopped.` : 'Nobody answered the CQ. Stopped.'); },
});
qso.keepCq = store.get('n-keepcq', false);
const digi = new Digi(qso, {
  onSlot(r) {
    if (scan.on) { r.decodes.forEach(d => { d.p = parse(d.text); }); const b = scan.take(r); if (b) heard('FT8', r.decodes.map(d => [d.p.from, d.p.grid, d.snr]), b); return; }
    st.note = r.note;
    if (!r.note) {
      const dts = r.decodes.map(d => d.dt).sort((a, b) => a - b); st.dt = dts.length > 2 ? dts[dts.length >> 1] : st.dt;
      for (const d of r.decodes) { d.p = parse(d.text); if (d.p.grid) st.seenGrid.set(d.p.from, d.p.grid); }
      heard(digi.mode, r.decodes.map(d => [d.p.from, d.p.grid, d.snr])); st.slots.unshift(r); st.slots.length = Math.min(st.slots.length, 40);
    }
    qso.heard(r.decodes, r.parity); panel(); ui();
  },
  onChange() { panel(); ui(); }, onError: toast,
});
const ready = () => { if (FT8.sendable(st.call) && isGrid(st.grid.slice(0, 4))) return true; toast('Enter your call and locator first.'); show('setup'); return false; };
function prepareTx(parity) {
  Object.assign(qso, { my: st.call, grid: st.grid.slice(0, 4) });
  if (st.auto) digi.hz = freeHz(st.slots.slice(0, 3).filter(s => parity === undefined || s.parity === parity).flatMap(s => s.decodes.map(d => d.freq)), digi.m.bw + 10);
}
digi.effort = store.get('n-effort', 'auto');
function callCq() { if (!allowed() || !ready()) return; const p = digi.parity(Date.now() / 1000 + digi.m.slot); prepareTx(p); qso.cq(p); panel(); ui(); }
function answer(d, parity) {
  if (!allowed() || !ready()) return;
  if (digi.tx) return toast('Stop the running transmission first.');
  prepareTx(1 - parity);
  if (!qso.answer(d, parity)) return toast('There is no call to answer in this line.');
  if (!qso.hisGrid) qso.hisGrid = st.seenGrid.get(qso.his) || '';
  panel(); ui();
}

/* ---- CW: decoder and text to the board's keyer */
const morse = new Morse({
  onSend: () => ui(), before() { radio.cmd('ft8 clear', true); return toTx(); }, onError: toast, allowed: () => allowed(), my: () => st.call || (toast('Enter your call first.'), show('setup'), ''),
  onLog(his, sent, rcvd) { log.add({ t: new Date().toISOString(), call: his, grid: '', sent, rcvd, f: txHz(), mode: 'CW', my: st.call, mygrid: st.grid, w: +watts(outLevel()).toFixed(2) }); toast(`${his} is in the log.`); },
  onPitch(off) { if (!busy()) tune(radio.wanted + off); }, onFilter: () => marks(), store,
});

/* ---- WSPR */
st.periods = [];
const beacon = new Beacon({
  station: () => ({ call: st.call, grid: st.grid.slice(0, 4), w: watts(outLevel()) }), onError: toast, onChange: () => { if (isW()) panel(); ui(); },
  reason: () => radio.status && radio.status.txReason > 1 ? txReasons[radio.status.txReason] : '',
  onPeriod(r) { const t = r.spots.map(d => d.dt).sort((a, b) => a - b); if (t.length > 2) st.dt = t[t.length >> 1]; r.spots.sort((a, b) => b.snr - a.snr); heard('WSPR', r.spots.map(d => [d.call, d.grid, d.snr])); st.periods.unshift(r); st.periods.length = Math.min(st.periods.length, 60); beacon.free(st.periods.slice(0, 3).flatMap(p => p.spots.map(d => d.freq))); if (isW()) panel(); ui(); },
});
beacon.share = store.get('n-wshare', 20);
const hhmm = t => new Date(t * 1000).toISOString().slice(11, 16), dbmW = d => { const w = 10 ** (d / 10) / 1000; return w < 0.095 ? Math.round(w * 1000) + ' mW' : w < 9.5 ? +w.toFixed(1) + ' W' : Math.round(w) + ' W'; };
function wsprPanel() {
  if (!$('wlist')) {
    $('panel').innerHTML = `<div id="wsum" class="dim"></div><div class="row tools"><label>Beacon share <select id="wshare">${[10, 20, 33, 50].map(v => `<option value="${v}">${v} %</option>`).join('')}</select></label><button id="wauto"></button></div><div id="wlist"></div>`;
    $('wshare').value = beacon.share; $('wshare').onchange = e => { beacon.share = +e.target.value; store.set('n-wshare', beacon.share); };
    $('wauto').onclick = () => { beacon.auto = !beacon.auto; panel(); };
  }
  $('wauto').textContent = `TX ${beacon.hz} Hz, ${beacon.auto ? 'auto' : 'fixed'}`; $('wauto').setAttribute('aria-pressed', !beacon.auto);
  const S = st.periods, all = S.flatMap(r => r.spots), far = Math.max(0, ...all.map(d => (where(d.call, d.grid).p || { km: 0 }).km)), n = new Set(all.map(d => d.call)).size;
  $('wsum').textContent = n ? `${n} ${n === 1 ? 'station' : 'stations'}, ${(k => `${k} ${k === 1 ? 'country' : 'countries'}`)(new Set(all.map(d => where(d.call, d.grid).name)).size)}${far ? `, up to ${far.toLocaleString('en').replace(/,/g, ' ')} km` : ''}` : 'Beacons of other stations, down to signals you cannot hear.';
  const key = [S.length, S.length && S[0].period, st.grid, !!radio.link].join();
  if ($('wlist').dataset.k !== key) { $('wlist').dataset.k = key; $('wlist').innerHTML = S.map(r => `<div class="slot">${hhmm(r.period)}<span>${r.note || r.spots.length + ' heard'}</span></div>` + r.spots.map(d => { const w = where(d.call, d.grid);
    return `<div class="dec"><span class="snr">${report(d.snr)}</span><span class="msg"><b>${esc(d.call)}</b> ${dbmW(d.dbm)}</span><span class="km">${dist(w)}</span><span class="sub">${[w.name, d.grid, w.p ? w.p.deg + '°' : '', d.freq.toFixed(0) + ' Hz', secs(d.dt), Math.abs(d.drift) >= 1 ? `drift ${d.drift.toFixed(0)} Hz` : ''].filter(Boolean).map(esc).join(' · ')}</span></div>`; }).join('')).join('')
    || `<p class="dim">${radio.link ? 'A period lasts 2 minutes, from one even minute to the next. The first stations appear after a full one.' : 'Connect the radio or start the demo.'}</p>`; }
  marks();
}

/* ---- map of the stations heard, and the band overview */
const map = new WorldMap($('mapc')), mapOn = () => st.map && (digital() || isW()), hear = new Heard(); st.map = false; let mapT = 0, mapAt = 0;
const heard = (mode, L, band = st.band) => hear.add(mode, band, L.map(([call, grid, snr]) => [call, grid || st.seenGrid.get(call), snr]));
const home = () => gridLL(st.grid) || (country(st.call) || { ll: [48, 15] }).ll;
const pins = L => L.map(({ call, grid, kind, snr, age, t }) => { const c = country(call), ll = gridLL(grid) || c && c.ll; return ll && { ll, call, name: call, grid, kind, snr, age, t }; }).filter(Boolean);
WorldMap.flat = store.get('n-flat', true);
function flatMap() { WorldMap.flat = !WorldMap.flat; store.set('n-flat', WorldMap.flat); toast(WorldMap.flat ? 'Flat world map.' : 'Seen from your station: direction and distance are true.'); drawMap(); book.map(); }
$('mapp').onclick = flatMap;
function drawMap() {
  const on = mapOn(); $('mapc').hidden = $('mapp').hidden = !on; $('mapp').setAttribute('aria-pressed', WorldMap.flat); $('marks').hidden = on; document.querySelector('[data-z="2"]').hidden = !digital() && !isW(); if (!on || mapT) return;
  mapT = requestAnimationFrame(() => { mapT = 0; mapAt = Date.now(); const L = hear.list(st.mode, st.band).filter(h => h.call !== st.call);
    map.draw(home(), pins(L.map(h => { const m = log.mark(h.call, radio.wanted); return { ...h, kind: m === 'country' ? 'new' : m === 'worked' ? 'old' : '' }; })), `${st.mode}, last ${KEEP[st.mode] / 60} min: ${L.length} ${L.length === 1 ? 'station' : 'stations'}`); });
}
const scan = new Scan({
  store, bands: () => radio.caps.bands.map(b => b.name).filter(b => DIAL.FT8[b]), lastSlot: () => digi.lastSlot, keep: () => !!radio.link && radio.link.kind === 'usb',
  tuneTo: b => tune(DIAL.FT8[b], false, true), onChange() { if (st.view === 'radio') panel(); ui(); }, onEnd() { const [m, b] = scan.back; setMode(m, b, true); ui(); },
  info(D) { const W = new Map(D.filter(d => d.p.from).map(d => [d.p.from, where(d.p.from, d.p.grid)])).values(), L = [...W]; return { n: L.length, countries: new Set(L.map(w => w.name).filter(Boolean)).size, far: Math.max(0, ...L.map(w => w.p ? w.p.km : 0)) }; },
});
function overview() { if (!radio.link) return toast('Connect the radio first.'); if (busy()) return toast('Stop transmitting first.'); scan.back = [st.mode, st.band]; show('radio'); setMode('FT8', st.band, true); scan.start(); }

/* ---- antenna check: the receiver is paused, transmitting is locked */
const ant = new Antenna({
  onChange() { if (st.view === 'antenna') ant.view($('v-antenna')); ui(); },
  onEnd() { st.setAt = Date.now(); if (st.view === 'antenna') ant.view($('v-antenna')); else if (ant.err) toast(ant.err); ui(); },     // the board goes back to the old frequency by itself
  onOne: name => measure([name]), onTune(name) { show('radio'); setMode(st.mode, name); },
});
function measure(names) { if (!radio.link) return toast('Connect the radio first.'); if (busy()) return toast('Stop transmitting first.'); ant.start(names); }

const crystal = new Crystal(() => { if ($('su-x')) crystal.view($('su-x')); });

/* ---- hold TX (split, RIT): tuning moves only the receiver, the board goes to the held frequency for each transmission */
st.txf = null; st.back = null;
const txHz = () => st.txf ?? radio.wanted, canHold = () => !!radio.link && !digital() && !isW() && st.side !== 'am';
// true: the board has confirmed the held frequency (or none is held). Without the answer nothing is sent
let tuned = null; radio.on('text', t => { const m = t.match(/^tuned (\d+) Hz/m); if (tuned && (m && +m[1] === tuned.f || /^no LO setting|^refused/m.test(t))) tuned.done(!!m); });
async function toTx() {
  if (st.txf === null || st.txf === radio.wanted) return true; clearTimeout(tuneT); tuneT = 0; const f = st.txf; st.back = { f: radio.wanted, at: Date.now() };
  const ok = await new Promise(done => { tuned = { f, done }; setTimeout(() => done(false), 700); radio.cmd(`tune ${f}`, true); }); tuned = null; if (st.back) st.back.at = Date.now();
  if (!ok) toast('Not sent: the radio did not go to the held TX frequency.'); return ok;
}
function toRx() { const b = st.back; if (!b || st.ptt || morse.tx || radio.transmitting || Date.now() - b.at < 400) return; st.back = null; st.setAt = Date.now(); radio.cmd(`tune ${b.f}`, true); }
$('hold').onclick = () => { if (busy()) return toast('Stop transmitting first.'); if (st.txf === null) { st.txf = radio.wanted; toast('TX stays here. Tuning now moves only the receiver.'); marks(); ui(); } else { const f = st.txf; st.txf = null; tune(f); } };

/* ---- recorded CQ */
const vcq = new VoiceCq({
  store, onError: toast, allowed: () => allowed(), async key() { const p = st.ptt = { at: Date.now(), seen: false, ka: every250(() => radio.cmd('ptt ka', true)) }; ui(); radio.cmd('ft8 clear', true); const ok = await toTx(); if (st.ptt !== p) return false; if (!ok) { hush(false); return false; } p.at = Date.now(); radio.cmd('ptt on'); ui(); return true; },
  unkey: () => hush(), onChange() { if ($('vcq')) vcq.view($('vcq')); ui(); },
});

/* ---- transmit: one way in, one way out */
const edgeOk = () => { const b = radio.band(txHz()); if (isCw()) return b && txHz() >= b.lo + 100 && txHz() <= b.hi - 100; const up = st.side !== 'lsb', e = txHz() + (up ? 3000 : -3000); return b && e >= b.lo && e <= b.hi; };
const PAUSE = () => ant.on ? 'The antenna is being measured. Wait or stop it first.' : scan.on ? 'The bands are being checked. Wait or stop it first.' : '';
function allowed() {
  if (ant.on || scan.on) { toast(PAUSE()); return false; }
  if (!radio.link) { toast('Connect the radio first.'); return false; }
  if (!edgeOk()) { toast('Not sent: this frequency is outside the amateur band.'); return false; }
  if (!digital() && st.side === 'am') { toast('AM is receive only.'); return false; }
  return true;
}
async function talk() {
  if (!allowed()) return;
  vcq.stop();
  st.want = true;
  if (!mic.ctx) { try { await mic.start(); } catch (e) { st.want = false; return toast(e.name === 'NotAllowedError' ? 'The microphone is not allowed. Allow it for this page in the browser.' : 'Microphone: ' + e.message); } if (!st.want) return; }
  if (st.ptt) return;
  st.ptt = { at: Date.now(), seen: false, ka: every250(() => radio.cmd('ptt ka', true)) };
  const p = st.ptt; mic.send(true); ui(); radio.cmd('ft8 clear', true); if (!await toTx()) { if (st.ptt === p) hush(false); return; }
  if (st.ptt === p) radio.cmd('ptt on'); ui();                 // released in the meantime: nothing is sent
}
function hush(tell = true) { st.want = false; if (!st.ptt) return; st.ptt.ka(); st.ptt = null; mic.send(false); if (tell) radio.cmd('ptt off'); ui(); }
const foreign = () => radio.transmitting && !st.ptt && !digi.tx && !morse.tx && !beacon.tx, busy = () => st.ptt || digi.tx || qso.on || morse.tx || beacon.sending || beacon.tx || ant.on || scan.on || foreign();
function stopAll() { ant.stop(); scan.end(); vcq.stop(); if (morse.tx) morse.stop(); else if (foreign() && !st.back) radio.cmd('tx off'); if (qso.on || digi.tx) digi.halt(); beacon.halt(); hush(); ui(); }
function press() {
  $('toast').hidden = true;
  if (!radio.link) return doConnect();
  if (busy()) return stopAll();
  if (st.view === 'antenna') return measure();
  if (isCw()) morse.go(); else if (isW()) { if (allowed() && ready()) beacon.begin(); } else if (digital()) callCq(); else talk();
}
const release = () => { if (st.mode === 'voice' && !st.lock && !vcq.sending) hush(); };

/* ---- tuning, mode, band */
let tuneT = 0, tuneF = 0;
function tune(f, zero = false, force = false) {
  if (!force && busy()) return toast(PAUSE() || 'Stop transmitting before you tune.');
  if (vcq.state === 'wait') vcq.stop();
  radio.wanted = tuneF = Math.round(f / 10) * 10;
  if (st.txf !== null && radio.band() !== radio.band(st.txf)) st.txf = null;
  if (!tuneT) tuneT = setTimeout(() => { tuneT = 0; radio.cmd(`tune ${tuneF}`, true); }, 60);         // a drag sends at most 16 a second
  const b = radio.band(tuneF); if (b) { st.band = b.name; st.last[st.mode + st.band] = tuneF; store.set('n-last', st.last); store.set('n-band', st.band); }
  if (isCw()) morse.tuned(zero);
  viewRange(); ui();
}
function setMode(mode, band = st.band, keep = false) {
  if (busy()) return toast(PAUSE() || 'Stop transmitting first.'); if (!keep) scan.show = false; vcq.stop(); st.txf = null;
  if (!radio.caps.bands.some(b => b.name === band)) band = radio.caps.bands[0].name;
  if (!DIAL[mode][band]) { const was = mode; mode = 'FT8'; toast(`${NAMES[was]} is not used on ${band.replace('m', ' m')}. Switched to FT8.`); }
  const change = mode !== st.mode; Object.assign(st, { mode, band }); store.set('n-mode', mode); store.set('n-band', band);
  const f = (mode === 'voice' || mode === 'CW') && st.last[mode + band] || DIAL[mode][band];
  if (change) st.zoom = mode !== 'voice';
  st.side = mode === 'CW' ? 'cw' : mode === 'voice' && f < 10e6 && band !== '60m' ? 'lsb' : 'usb';
  radio.cmd(`mode ${st.side}`, true); st.filter = mode === 'CW' ? morse.filter : '2.8k'; radio.cmd(`filter ${st.filter}`, true);
  st.slots = []; st.swr = null; qso.reset();
  if (!digital()) digi.on = false; else { digi.start(mode); if (radio.link && radio.link.hint) radio.link.hint({ mode }); }
  st.periods = []; beacon.stop(); if (isW()) { beacon.start(); if (radio.link && radio.link.hint) radio.link.hint({ mode }); }
  wf.fine(isW()); tune(f); sound(); panel();
}
const sound = () => { player.clean.nr = st.nr; player.clean.notch = st.notch && !isCw(); $('nr').value = st.nr; $('notch').checked = st.notch; $('notchp').hidden = isCw(); };      // a CW signal is a tone
const sideband = () => digital() || isW() ? 'usb' : st.side;
function viewRange() {
  const f = radio.wanted, c = radio.spec ? radio.spec.fLo : f;
  if (st.zoom && isW()) wf.view('audio', f + 1400, f + 1600); else if (st.zoom && digital()) wf.view('audio', f, f + 3000); else if (st.zoom) wf.view('band', f - 5000, f + 5000); else wf.view('band', c - 42e3, c + 42e3);
  marks();
}
function marks() {
  drawMap();
  const { a, z } = wf, x = f => (f - a) / (z - a) * 100, inFt8 = digital() && st.zoom, inW = isW() && st.zoom; let h = '';
  if (inW) h += `<div class="mine" style="left:${x(radio.wanted + beacon.hz - HALF)}%;width:${HALF}%"><span>TX</span></div>`; else
  if (inFt8) h += `<div class="mine" style="left:${x(a + digi.hz)}%;width:${digi.m.bw / 30}%"><span>TX</span></div>`;
  else if (isCw()) h += `<div class="pass" style="left:${x(radio.wanted - FILTERS[morse.filter] / 2)}%;width:${FILTERS[morse.filter] / (z - a) * 100}%"></div>`;
  else { const bw = 2800, l = sideband() === 'lsb' ? radio.wanted - bw : sideband() === 'am' ? radio.wanted - bw : radio.wanted, w = sideband() === 'am' ? 2 * bw : bw; h += `<div class="pass" style="left:${x(l)}%;width:${w / (z - a) * 100}%"></div>`; }
  if (st.txf !== null && x(st.txf) >= 0 && x(st.txf) <= 100) h += `<div class="mine" style="left:${x(st.txf)}%;width:4px"><span>TX</span></div>`;
  const d = st.zoom ? isW() ? 50 : digital() ? 500 : 2000 : 20e3; for (let f = inW ? a + d : Math.ceil((a + 1) / d) * d; f < z; f += d) if (x(f) > 5 && x(f) < 95) h += `<span class="tick" style="left:${x(f)}%">${inFt8 || inW ? Math.round(f - radio.wanted) : (f / 1e6).toFixed(3)}</span>`;
  if (digital()) {
    const s = st.slots.slice(0, 2), seen = new Set(), lanes = [[], [], [], []], gap = 9000 / ($('stage').clientWidth || 900); let k = 0;     // a label is about 90 px wide
    s.forEach((r, i) => r.decodes.forEach((d, j) => { const me = st.call && d.p.to === st.call; if (!d.p.from || seen.has(d.p.from) || !(d.p.cq || me) || !st.zoom) return; seen.add(d.p.from);
      const l = Math.min(88, Math.max(12, x(radio.wanted + d.freq + digi.m.mid))), n = lanes.findIndex(o => o.every(v => Math.abs(v - l) > gap));
      if (k++ < 14 && n >= 0) { lanes[n].push(l); h += `<button class="${me ? 'me' : ''}" data-d="${i}.${j}" style="left:${l}%;top:${42 + 13 * n}%">${esc(d.p.from)}</button>`; } }));
  }
  if (inW) {
    const lanes = [[], [], [], []], gap = 9000 / ($('stage').clientWidth || 900), seen = new Set();
    st.periods.slice(0, 2).flatMap(r => r.spots).forEach(d => { if (seen.has(d.call)) return; seen.add(d.call); const l = Math.min(92, Math.max(8, x(radio.wanted + d.freq))), n = lanes.findIndex(o => o.every(v => Math.abs(v - l) > gap)); if (n >= 0) { lanes[n].push(l); h += `<span class="heard" style="left:${l}%;top:${42 + 11 * n}%">${esc(d.call)}</span>`; } });
  }
  $('marks').innerHTML = h;
}

/* ---- mode panel */
const book = new Logbook(log, { where: (c, g) => where(c, g), dist: w => dist(w), toast, grid: () => st.grid, home, pins, flat: () => flatMap(), onChange() { $('logdot').hidden = !book.remind; if ($('declist')) $('declist').dataset.k = ''; panel(); } });
log.onAdd = () => book.added();
const where = (call, grid) => { const me = gridLL(st.grid), c = country(call), ll = gridLL(grid) || c && c.ll, p = path(me, ll); return { name: c ? c.name : '', p, about: !gridLL(grid) }; };
const MARK = { country: 'new country', worked: 'worked', band: 'new on this band', '': '' };
const dist = w => w.p ? `${w.about ? '≈ ' : ''}${w.p.km.toLocaleString('en').replace(/,/g, ' ')} km` : '';
function rowHtml(d, i, j) {
  const p = d.p, g = p.grid || st.seenGrid.get(p.from) || '', w = where(p.from, g), m = p.from ? log.mark(p.from, radio.wanted) : '', me = st.call && p.to === st.call;
  return `<button class="dec ${p.cq ? 'cq' : ''} ${me ? 'me' : ''} ${m === 'worked' ? 'old' : ''}" data-d="${i}.${j}" ${p.from ? '' : 'disabled'}><span class="snr">${report(d.snr)}</span><span class="msg">${esc(d.text)}</span><span class="km">${p.from ? dist(w) : ''}</span>
<span class="sub">${[w.name, g, w.p ? w.p.deg + '°' : '', Math.round(d.freq) + ' Hz', secs(d.dt)].filter(Boolean).map(esc).join(' · ')}${m ? ` <b class="${m}">${MARK[m]}</b>` : ''}</span></button>`;
}
const LABEL = { cq: () => 'CQ', grid: () => 'Locator', rpt: q => 'Report ' + (q.sentRpt || ''), rrpt: q => 'Report R' + (q.sentRpt || ''), rr73: () => 'RR73', 73: () => '73' };
function qsoHtml() {
  if (!qso.role) return '';
  const w = qso.his ? where(qso.his, qso.hisGrid) : null, steps = STEPS[qso.role], k = steps.indexOf(qso.step), done = qso.logged && !qso.on;
  return `<div class="qso"><div class="row"><b class="big">${qso.his ? esc(qso.his) : 'Calling CQ'}</b><span>${w ? [w.name, qso.hisGrid, dist(w), w.p ? w.p.deg + '°' : ''].filter(Boolean).map(esc).join(' · ') : ''}</span></div>
<div class="steps">${steps.map((s, i) => `<button data-step="${s}" class="${done || i < k ? 'done' : i === k && qso.on ? 'now' : ''}" ${s !== 'cq' && !qso.his ? 'disabled' : ''}>${LABEL[s](qso)}</button>`).join('')}</div>
<small>${done ? 'Complete and logged.' : !qso.on ? 'Stopped. Tap a step to go on from there.' : qso.hold ? `${esc(qso.his)} is working someone else. Waiting.` : `${qso.got ? `Received: ${esc(qso.got)}. ` : ''}Try ${qso.tries + (digi.tx ? 0 : 1)} of ${qso.step === 'cq' ? 10 : qso.step === '73' ? 1 : 6}.`}</small></div>
${qso.callers.length ? `<div class="wait">Also calling you: ${qso.callers.map((c, i) => `<button data-c="${i}">${esc(c.from)} ${report(c.d.snr)}</button>`).join(' ')}</div>` : ''}`.replace(`Try 0 of`, 'Try 1 of');
}
function panel() {
  if (scan.show) { const h = scan.html(); if (scan.h !== h || !$('scanb')) { scan.h = h; $('panel').innerHTML = h; } marks(); return; }
  if (isCw()) return morse.panel($('panel')); if (isW()) return wsprPanel();
  if (!digital()) {
    if ($('mg')) return;
    $('panel').innerHTML = `<h2>Voice</h2><div class="row"><label for="side">Sideband</label><select id="side"><option value="usb">USB</option><option value="lsb">LSB</option><option value="am">AM, receive only</option></select></div>
<div class="row"><label for="fil">Filter</label><select id="fil"><option>2.8k</option><option>2.4k</option><option>1.8k</option></select></div>
<div class="row"><label for="mg">Microphone</label><input type="range" id="mg" min="0" max="4" step="0.05" value="${mic.gain}"></div><div class="meter"><i id="ml"></i></div>
<div class="row"><label for="lock">Tap to talk, tap to stop</label><input type="checkbox" id="lock" ${st.lock ? 'checked' : ''}></div>
<div id="vcq"></div>
<h2>Log this contact</h2><form id="vlog"><input id="vcall" placeholder="Call" aria-label="Call" required autocapitalize="characters" autocomplete="off"><div class="row"><input id="vs" value="59" aria-label="Report sent"><input id="vr" value="59" aria-label="Report received"></div><input id="vn" placeholder="Name, park or note" aria-label="Note"><small id="vhint" role="status"></small><button>Add to log</button></form>`;
    $('vcall').oninput = e => { $('vhint').textContent = book.before(e.target.value, radio.wanted); };
    vcq.view($('vcq'));
    $('side').value = st.side; $('fil').value = st.filter || '2.8k';
    $('side').onchange = e => { if (busy()) { e.target.value = st.side; return toast('Stop transmitting first.'); } st.side = e.target.value; radio.cmd(`mode ${st.side}`, true); radio.cmd(st.side === 'am' ? 'filter 10k' : `filter ${$('fil').value}`, true); $('fil').disabled = st.side === 'am'; marks(); ui(); };
    $('fil').onchange = e => { st.filter = e.target.value; radio.cmd(`filter ${st.filter}`, true); };
    $('mg').oninput = e => { mic.setGain(+e.target.value); store.set('n-mic', +e.target.value); };
    $('lock').onchange = e => { st.lock = e.target.checked; store.set('n-lock', st.lock); if (!st.lock) hush(); ui(); };
    $('vlog').onsubmit = e => { e.preventDefault(); const c = $('vcall').value.trim().toUpperCase(); log.add({ t: new Date().toISOString(), call: c, grid: '', sent: $('vs').value, rcvd: $('vr').value, note: $('vn').value.trim(), f: txHz(), mode: st.side.toUpperCase(), my: st.call, mygrid: st.grid, w: +watts(outLevel()).toFixed(2) }); e.target.reset(); $('vhint').textContent = ''; toast(`${c} is in the log.`); };
    return;
  }
  const s = st.slots, list = s.map((r, i) => { const rows = r.decodes.map((d, j) => [d, j]).filter(([d]) => !st.only || d.p.cq || d.p.to === st.call).sort((a, b) => (b[0].p.to === st.call) - (a[0].p.to === st.call) || b[0].snr - a[0].snr);
    return `<div class="slot">${hms(r.slot)}<span>${r.decodes.length} heard</span></div>` + rows.map(([d, j]) => rowHtml(d, i, j)).join(''); }).join('');
  if (!$('declist')) {
    $('panel').innerHTML = `<div id="qbox"></div><div class="row tools"><label><input type="checkbox" id="only"> CQ only</label><label><input type="checkbox" id="keep"> Keep calling CQ</label><button id="autohz"></button></div><div id="declist"></div>`;
    $('only').checked = st.only; $('keep').checked = qso.keepCq;
    $('only').onchange = e => { st.only = e.target.checked; store.set('n-only', st.only); panel(); }; $('keep').onchange = e => { qso.keepCq = e.target.checked; store.set('n-keepcq', qso.keepCq); };
    $('autohz').onclick = () => { st.auto = !st.auto; panel(); };
  }
  $('qbox').innerHTML = qsoHtml(); $('autohz').textContent = `TX ${digi.hz} Hz, ${st.auto ? 'auto' : 'fixed'}`; $('autohz').setAttribute('aria-pressed', !st.auto);
  const key = String([st.mode, !!radio.link, s.length && s[0].slot, st.only, log.qsos.length, log.day, st.grid, st.call]);     // redraw only on a change: a tap must not lose its row
  if ($('declist').dataset.k !== key) { $('declist').dataset.k = key; $('declist').innerHTML = list || `<p class="dim">${radio.link ? `The first stations appear after a full ${digi.m.slot} s slot.` : 'Connect the radio or start the demo.'}</p>`; }
  marks();
}

/* ---- status line and main button */
const outLevel = () => Math.min(st.level, radio.status && radio.status.levelCap || 1);
function tele() {
  const s = radio.status, no = (l, why) => [l, '–', '', why], c = [];
  if (!s) return $('tele').innerHTML = `<span>${radio.link ? 'Waiting for the radio' : 'No radio connected'}</span>`;
  const on = s.txState === 2, b = radio.caps.board;
  c.push(b === 1 ? no('SWR', 'This board has no SWR sensor.') : st.swr ? ['SWR', st.swr.toFixed(1), (st.swr > 3 ? 'bad' : st.swr > 2 ? 'warn' : '') + (on ? '' : ' old'), 'Standing wave ratio of the last transmission. Below 2 is good.'] : no('SWR', 'Measured while transmitting, from about 1 W.'));
  c.push(['Output', on && s.pout !== undefined ? W(s.pout) : on ? '–' : '0 W', on ? 'tx' : '', s.pout50 ? 'Peak power, correct only into 50 ohm.' : 'Measured output power. Set the wanted power with the button at the bottom right.']);
  c.push(['PA', s.paC.toFixed(0) + ' °C', s.paC >= 85 ? 'bad' : s.paC >= 70 ? 'warn' : '', 'Temperature of the power amplifier. From 70 °C the power goes down, at 85 °C transmitting stops.']);
  c.push(s.vbus === undefined ? no('5 V', 'This board does not measure the USB voltage.') : ['5 V', s.vbus.toFixed(2) + ' V', s.vbus < 4.5 || s.vbus > 5.6 ? 'bad' : s.vbus < 4.7 ? 'warn' : '', 'USB voltage at the radio. If it drops below 4.7 V while transmitting, use a shorter cable or a stronger supply.']);
  c.push(s.iin === undefined ? b === 1 ? ['PA current', on ? s.paA.toFixed(2) + ' A' : '0 A', '', 'Current of the power amplifier.'] : ['Current', on ? '–' : '0 A', '', 'USB current while transmitting, estimated.'] : ['Current', s.iin.toFixed(1) + ' A', s.iin > 2.3 ? 'warn' : '', 'USB current, estimated. The radio holds it below 2.3 A.']);
  const cap = s.levelCap ?? 1; c.push(['USB', cap >= 0.95 ? '3 A' : cap >= 0.5 ? '1.5 A' : 'weak', cap < 0.5 ? 'warn' : '', s.supplyOverride ? 'The supply limit is lifted.' : `This supply allows up to ${W(watts(cap))}.`]);
  if (digital() || isW()) c.push(['Clock', st.dt === null ? '–' : secs(st.dt), st.dt !== null && Math.abs(st.dt) > 0.8 ? 'bad' : '', 'Difference between this device and the stations heard. Above 1 s nobody can decode you.']);
  $('tele').innerHTML = c.map(([l, v, k, t]) => `<button class="${k}" data-t="${esc(t)}" title="${esc(t)}"><small>${l}</small>${v}</button>`).join('');
}
function why() {                                              // reason for less power than wanted
  const s = radio.status; if (!s) return ''; const cap = s.levelCap ?? 1;
  return s.derate !== undefined && s.derate < 0.98 ? 'limited by the temperature' : cap < st.level - 0.01 ? 'limited by the USB supply' : '';
}
function ui() {
  const s = radio.status, g = $('go'), air = !!s && s.txState === 2, f = foreign(), b = busy(), now = Date.now() / 1000, m = digi.m;
  document.body.classList.toggle('air', air || !!digi.tx || !!st.ptt || !!morse.tx || !!beacon.tx);
  $('band').textContent = (radio.band() ? radio.band().name.replace('m', ' m') : 'No band') + ' ▾'; if (document.activeElement !== $('freq')) $('freq').value = mhz(radio.wanted);
  all('[data-m]', e => e.setAttribute('aria-pressed', e.dataset.m === st.mode)); all('[data-z]', e => e.setAttribute('aria-pressed', e.dataset.z === (mapOn() ? '2' : st.zoom ? '1' : '0')));
  g.className = !radio.link ? 'plain' : b ? (air || digi.tx || st.ptt || morse.tx || beacon.tx ? 'run air' : ant.on || scan.on ? 'plain' : 'run') : st.view === 'antenna' ? 'plain' : '';
  g.textContent = !radio.link ? 'Connect radio' : f ? 'Stop' : st.ptt ? st.lock || vcq.sending ? 'Stop' : 'Release to stop' : b ? 'Stop' : st.view === 'antenna' ? 'Check all bands' : isCw() ? morse.label() : isW() ? 'Start beacon' : digital() ? 'Call CQ' : st.side === 'am' ? 'AM: receive only' : st.lock ? 'Talk' : 'Hold to talk';
  $('trydemo').hidden = !!radio.link; $('hold').hidden = !canHold(); $('hold').setAttribute('aria-pressed', st.txf !== null); $('hold').textContent = st.txf === null ? 'Hold TX' : `TX ${mhz(st.txf)}${radio.wanted === st.txf ? '' : `, RX ${(d => (d < 0 ? '−' : '+') + (Math.abs(d) / 1000).toFixed(2))(radio.wanted - st.txf)} kHz`}`;
  const left = m.slot - now % m.slot + (digi.parity(now) === qso.parity ? m.slot : 0);
  $('say').textContent = !radio.link ? 'Chrome or Edge, USB cable to the radio' : f ? `${['', 'The app', 'Another program', 'The console'][s.pttSrc] || 'Another source'} is transmitting`
    : ant.on ? ant.say() : scan.on ? scan.say() : st.view === 'antenna' ? 'Measures with the receiver, the transmitter stays off'
    : beacon.tx ? `Sending: ${beacon.tx.msg}, until ${hhmm(beacon.tx.period + PERIOD)}` : beacon.sending ? beacon.first ? `Beacon starts at ${hhmm((Math.floor(now / PERIOD) + 1) * PERIOD)}` : `Beacon on, listening. Next period ${hhmm((Math.floor(now / PERIOD) + 1) * PERIOD)}`
    : morse.tx ? 'Sending: ' + morse.tx.text : digi.tx ? 'Sending: ' + digi.tx.msg : st.ptt ? `On the air, ${mhz(txHz())} MHz` : qso.on ? qso.hold ? `Waiting for ${qso.his}` : `Next in ${Math.max(0, Math.ceil(left > m.slot * 2 - 0.3 ? 0 : left))} s: ${qso.message}`
    : s && s.dryRun ? 'Test firmware: nothing is transmitted' : isW() && !why() ? `Listening until ${hhmm((Math.floor(now / PERIOD) + 1) * PERIOD)}. The beacon would send ${toDbm(watts(outLevel()))} dBm.` : digital() && st.note ? st.note : why() ? `${W(watts(outLevel()))}, ${why()}` : '';
  $('pwrb').textContent = W(watts(outLevel())); $('volb').textContent = !player.on ? 'Listen' : player.muted ? 'Muted' : 'Volume';
  if (radio.wanted) { const up = sideband() !== 'lsb', o = air ? 0 : isCw() ? wf.over(radio.wanted - 150, radio.wanted + 150) : wf.over(up ? radio.wanted : radio.wanted - 2800, up ? radio.wanted + 2800 : radio.wanted); $('smb').style.width = Math.min(100, o * 1.6) + '%'; $('smt').textContent = air ? 'TX' : `+${Math.round(o)} dB`; }
  $('pwrt').textContent = `Wanted ${W(watts(st.level))}${why() ? `, now ${W(watts(outLevel()))}, ${why()}` : ''}.`;
}

/* ---- firmware of the radio */
const fw = new FwUpdate(radio, () => { if ($('su-fw')) fwCard(); }); let fwFile = null;
function fwCard() {
  const i = radio.link && fw.info, e = $('su-fw');
  if (fw.busy) { e.innerHTML = `<p>${esc(fw.msg)}. Leave the radio connected.</p><progress max="1" value="${fw.share.toFixed(3)}" aria-label="Progress"></progress>`; return; }
  e.innerHTML = `<p>${!radio.link ? 'Shown when the radio is connected.' : i ? `Version ${esc(i.version)}${i.trial ? ', checking itself' : ''}` : 'Older firmware without a version number.'}</p>` + (fw.msg ? `<p><b>${esc(fw.msg)}</b></p>` : '') +
    (!i ? '' : !i.can ? '<p class="dim">This is a development firmware. It is not updated from the app.</p>' : fwFile ? `<p>The file has version ${esc(fwFile.version || 'unknown')}.</p><button id="su-fwgo">Install</button> <button id="su-fwno">Cancel</button>`
      : '<label class="btn" for="su-fwf">Choose a firmware file</label><input type="file" id="su-fwf" accept=".uf2" class="vh"><p class="dim">Settings and calibration stay. If something goes wrong, the radio keeps its present firmware.</p>');
  if ($('su-fwf')) $('su-fwf').onchange = async x => { const f = x.target.files[0]; fw.msg = ''; try { if (f) fwFile = parseUf2(await f.arrayBuffer()); } catch (y) { fw.msg = y.message; } if ($('su-fw')) fwCard(); };
  if ($('su-fwno')) $('su-fwno').onclick = () => { fwFile = null; fw.msg = ''; fwCard(); };
  if ($('su-fwgo')) $('su-fwgo').onclick = async () => { if (busy()) stopAll(); const f = fwFile; fwFile = null; fw.msg = 'Preparing'; const ok = await fw.run(f); toast(fw.msg); if (ok) conlog(fw.msg); };
}
radio.on('fwack', p => fw.ack(p));

/* ---- log, setup, lab */
const field = (id, l, c) => `<div class="f"><label for="${id}">${l}</label>${c}</div>`, card = (t, tag, h) => `<div class="card"><span class="tag">${tag}</span><h2>${t}</h2>${h}</div>`;
const VIEWS = {
  log() { book.view($('v-log')); },
  antenna() { if (!ant.on) ant.err = ''; ant.view($('v-antenna')); },
  async setup() {
    const R = 'Stored on the radio', D = 'Stored on this device', theme = store.get('theme', '');
    $('v-setup').innerHTML = `<h1>Setup</h1><div class="cols">` +
      card('Station', R, field('su-call', 'Call', `<input id="su-call" autocapitalize="characters" autocomplete="off" value="${esc(st.call)}">`) + field('su-grid', 'Locator', `<input id="su-grid" maxlength="6" autocomplete="off" placeholder="JN88" value="${esc(st.grid)}">`) + (navigator.geolocation ? '<button id="su-pos">Locator from my position</button>' : '') + '<p class="dim">The locator gives distance and direction of every station.</p>') +
      card('Sound', D, field('su-out', 'Listen on', '<select id="su-out"></select>') + field('su-in', 'Microphone', '<select id="su-in"></select>') + '<button id="su-names">Show device names</button>') +
      card('USB supply', 'Until the radio restarts', `<p id="su-cap"></p>${field('su-ovr', 'Lift the limit', '<input type="checkbox" id="su-ovr">')}<p class="dim">Only with a supply that can deliver 2.5 A. A weak port may switch off. The protection of the radio stays active.</p>`) +
      card('Frequency accuracy', R, '<div id="su-x"></div>') +
      card('Firmware', R, '<div id="su-fw"></div>') +
      card('Display and app', D, field('su-th', 'Appearance', '<select id="su-th"><option value="">As the system</option><option value="light">Light</option><option value="dark">Dark</option></select>') + field('su-eff', 'Decoding effort', '<select id="su-eff"><option value="auto">Automatic</option><option value="fast">Fast</option><option value="normal">Normal</option><option value="thorough">Thorough</option></select>') + field('su-auto', 'Connect by itself', '<input type="checkbox" id="su-auto">')) +
      card('Not moved yet', '', '<p>The calibration for the antenna check, the component tester and free sweeps are still in the previous app. Station data and log are shared.</p><a class="btn" id="old" href="classic/">Open the previous app</a>') +
      card('About', '', `<p id="su-about"></p>${radio.link ? '<button id="su-off">Disconnect</button>' : ''}<div class="maker">${document.querySelector('#maker').innerHTML}</div><p><a href="impressum.html">Legal notice and privacy</a></p>`) + '</div>';
    crystal.view($('su-x')); fwCard();
    const save = (k, v) => { st[k] = v; radio.myCall = st.call; radio.cmd(`station ${k} ${v || '-'}`, true); store.set('ft8' + k, v); panel(); };
    $('su-call').onchange = e => { const v = e.target.value = e.target.value.trim().toUpperCase(); if (v && !FT8.sendable(v)) toast('FT8 needs a standard call such as OE3XYZ or OE3XYZ/P.'); save('call', v); };
    $('su-grid').onchange = e => { const v = e.target.value.trim(), g = e.target.value = v.slice(0, 4).toUpperCase() + v.slice(4).toLowerCase(); if (g && !gridLL(g)) return toast('A locator looks like JN88 or JN88ee.'); save('grid', g); };
    if ($('su-pos')) $('su-pos').onclick = () => navigator.geolocation.getCurrentPosition(p => { const e = $('su-grid'); if (!e) return; e.value = gridOf(p.coords.latitude, p.coords.longitude); e.onchange({ target: e }); toast(`Locator ${e.value}.`); },
      e => toast(e.code === 1 ? 'The position is not allowed for this page.' : 'No position found. Under the open sky it works also without a network.'), { enableHighAccuracy: true, timeout: 60000, maximumAge: 300000 });
    $('su-th').value = theme; $('su-th').onchange = e => { store.set('theme', e.target.value); applyTheme(); };
    $('su-eff').value = digi.effort; $('su-eff').onchange = e => { digi.effort = e.target.value; store.set('n-effort', digi.effort); };
    $('su-auto').checked = store.get('autoconn', true); $('su-auto').onchange = e => store.set('autoconn', e.target.checked);
    const s = radio.status; $('su-cap').textContent = s ? `The connected supply allows up to ${W(watts(s.levelCap ?? 1))}.` : 'Shown when the radio is connected.'; $('su-ovr').checked = !!(s && s.supplyOverride); $('su-ovr').onchange = e => radio.cmd(`tx supply override ${e.target.checked ? 'on' : 'off'}`);
    $('su-about').textContent = radio.link ? `${radio.name}, board revision 0.${radio.caps.board}${radio.caps.old ? ', older firmware' : ''}.` : 'No radio connected.';
    const fill = async () => { if (!navigator.mediaDevices) return; const ds = await navigator.mediaDevices.enumerateDevices(); if (!$('su-out')) return;
      for (const [id, kind, cur] of [['su-out', 'audiooutput', player.sink], ['su-in', 'audioinput', mic.deviceId]]) { $(id).innerHTML = '<option value="">Automatic</option>' + ds.filter(d => d.kind === kind && d.label && !['default', 'communications'].includes(d.deviceId)).map(d => `<option value="${esc(d.deviceId)}">${esc(d.label)}</option>`).join(''); $(id).value = cur; if ($(id).selectedIndex < 0) $(id).value = ''; } };
    $('su-out').onchange = e => { store.set('n-out', e.target.value); player.setSink(e.target.value).catch(x => toast('Sound: ' + x.message)); }; $('su-in').onchange = e => { hush(); mic.deviceId = e.target.value; store.set('n-in', mic.deviceId); mic.stop(); };
    $('su-names').onclick = async () => { try { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach(t => t.stop()); await fill(); } catch (e) { toast('The browser shows names only after you allow the microphone.'); } };
    if ($('su-off')) $('su-off').onclick = () => { stopAll(); disconnect(); show('setup'); };
    await fill();
  },
  lab() {
    $('v-lab').innerHTML = `<h1>Lab</h1><p class="dim">For measuring and fault finding. Nothing here is needed on the air.</p><div class="cols">` + card('Console', '', '<pre id="con"></pre><form class="row" id="cf"><input id="cmd" aria-label="Command" placeholder="help" autocomplete="off" autocapitalize="off"><button>Send</button></form>') + card('Raw values', '', '<table id="raw"></table>') + '</div>';
    conlog(''); $('cf').onsubmit = e => { e.preventDefault(); const c = $('cmd').value.trim(); if (!c) return; if (!radio.link) return toast('Connect the radio first.'); radio.cmd(c); $('cmd').value = ''; }; raw();
  },
};
function raw() {
  const s = radio.status; if (!$('raw')) return;
  $('raw').innerHTML = !s ? '<tr><td>No radio connected</td></tr>' : [['LO', mhz(s.fLo) + ' MHz'], ['TX state', `${txStates[s.txState]}, last end: ${txReasons[s.txReason]}`], ['V_PA', s.vpa === undefined ? 'not measured' : s.vpa.toFixed(2) + ' V'], ['Core 1', `${(s.blkAvg / 27.31).toFixed(0)} %`], ['Audio FIFO', s.fifo], ['Dropped / ADC overruns', `${s.dropped} / ${s.overruns}`], ['TX ring / underruns', `${s.appLevel} / ${s.appUnder}`], ['ADC', s.adc.map(v => v.toFixed(3)).join('  ') + ' V'], ['Status version', s.version]].map(([k, v]) => `<tr><td>${k}</td><td>${esc(v)}</td></tr>`).join('');
}
function show(v) {
  if (!$('v-' + v)) v = 'radio'; st.view = v; all('.view', e => { e.hidden = e.id !== 'v-' + v; }); all('nav button[data-v]', e => e.dataset.v === v ? e.setAttribute('aria-current', 'page') : e.removeAttribute('aria-current'));
  $('vfo').hidden = v !== 'radio'; all('.pop', e => { e.hidden = true; }); if (location.hash.slice(1) !== v) history.replaceState(null, '', location.search + '#' + v); if (VIEWS[v]) VIEWS[v](); ui();
}
const applyTheme = () => { const t = store.get('theme', ''); if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; };

/* ---- the radio talks */
radio.on('spectrum', sp => { if (ant.on) return; wf.feedBand(sp); if (!st.zoom && Math.abs((wf.a + wf.z) / 2 - sp.fLo) > 1) viewRange(); });
radio.on('audio', a => { last.push(a.s); if (ant.on) a.s = new Int16Array(a.s.length); player.push(a); digi.audio(a); beacon.audio(a); if (isCw()) morse.audio(a.s, radio.transmitting); if ((digital() || isW()) && !radio.transmitting) wf.feedAudio(a.s, radio.wanted); });
radio.on('status', s => {
  // a stopped FT8 / FT4 / WSPR message stays loaded in the board (firmware before 2026-12-23): any PTT would send it instead of the voice
  if (s.txState === 0 && (st.wasTx || !st.started) && !digi.tx && !beacon.tx && !morse.tx) radio.cmd('ft8 clear', true); st.wasTx = s.txState !== 0;
  if (!st.started) { st.started = true; if (radio.link.kind === 'usb') { if (!s.rxEn && !s.paOn) radio.cmd('rx on', true); if (!s.running) radio.cmd('rx start adc', true); } }
  toRx(); vcq.tick(); if (!tuneT && !st.back && !ant.on && Math.abs(s.wanted - radio.wanted) > 5 && Date.now() - st.setAt > 1500) { radio.wanted = s.wanted; const b = radio.band(); if (b) st.band = b.name; viewRange(); }   // tuned from outside (CAT)
  if (s.swr !== undefined) st.swr = s.swr;
  if (st.ptt) { if (radio.transmitting) st.ptt.seen = true; else if (st.ptt.seen) { vcq.stop(); hush(false); toast('The radio stopped transmitting: ' + txReasons[s.txReason] + '.'); } }
  if (digi.tx && s.txState === 0 && s.txReason > 1 && Date.now() / 1000 - digi.tx.at > 0.6) { digi.halt(); toast('The radio stopped transmitting: ' + txReasons[s.txReason] + '.'); }
  if (morse.tx) morse.status(s);
  crystal.status(s); scan.tick();
  mic.rate(s); player.apply(); tele(); ui(); raw();
});
radio.on('caps', () => { st.setAt = Date.now(); setMode(st.mode, st.band); });
radio.on('station', s => { if (radio.link.kind === 'usb') { st.call = s.call; st.grid = s.grid; } radio.myCall = st.call; st.level = Math.max(0.05, Math.min(1, s.power)); $('pwr').value = st.level; crystal.station(s); panel(); });
radio.on('text', t => {
  if (/^caps:|^ft8: cleared/.test(t) || ant.text(t) || fw.text(t)) return; crystal.text(t); conlog(t);
  const p = t.match(/^ptt on: (.+)/m); if (/^cw send: refused/m.test(t)) morse.refused();
  if (p && !/^ok/.test(p[1])) { digi.halt(); beacon.halt(); vcq.stop(); hush(false); toast('The radio refused to transmit: ' + p[1] + '.'); }
  else if (/^refused|: refused|^cannot /i.test(t)) toast('Radio: ' + t.trim().split('\n')[0]);
});
radio.on('log', conlog);
radio.on('link', w => {
  if (w && !fw.busy) toast(w); fw.info = null; if (!fw.busy) { fw.msg = ''; fwFile = null; } if ($('su-fw')) fwCard(); ant.reset(); scan.show = false; if (scan.on) { scan.on = false; } scan.res = radio.link && radio.link.kind === 'demo' ? {} : store.get('n-scan', {}); hear.clear(); last.clear(); crystal.reset(); vcq.stop(); st.txf = st.back = null; hush(false); digi.halt(); beacon.halt(); beacon.offs = null; morse.reset(); st.started = false; st.setAt = Date.now(); st.slots = []; st.dt = st.swr = null; mic.stop(); if (!radio.link) player.stop();
  document.body.classList.toggle('demo', !!radio.link && radio.link.kind === 'demo'); log.demo(!!radio.link && radio.link.kind === 'demo');
  $('link').textContent = radio.link ? radio.link.kind === 'demo' ? 'Demo, nothing is transmitted' : radio.name : 'Not connected'; $('off').hidden = !radio.link;
  if (radio.link) setTimeout(() => { if (radio.link && radio.caps.old) setMode(st.mode, st.band); }, 1200);      // firmware without caps
  if (radio.link && store.get('listening', false) && radio.link.kind === 'usb') player.start().catch(() => {});
  panel(); tele(); ui();
});
async function doConnect() { try { await connect(); } catch (e) { if (e.name !== 'NotFoundError') toast(e.message); } }

/* ---- controls */
all('nav button[data-v]', e => { e.onclick = () => show(e.dataset.v); }); addEventListener('hashchange', () => show(location.hash.slice(1)));
all('[data-m]', e => { e.onclick = () => st.mode !== e.dataset.m && setMode(e.dataset.m); }); all('[data-z]', e => { e.onclick = () => { st.map = e.dataset.z === '2'; if (!st.map) st.zoom = !!+e.dataset.z; viewRange(); ui(); }; });
const pop = id => { const h = $(id).hidden; all('.pop', e => { e.hidden = true; }); $(id).hidden = !h; };
$('volb').onclick = async () => { if (player.on) return pop('volp'); try { await player.start(); store.set('listening', true); } catch (e) { toast('Sound: ' + e.message); } ui(); };
$('pwrb').onclick = () => pop('pwrp'); $('band').onclick = () => { pop('bandpop'); $('bandpop').innerHTML = radio.caps.bands.map(b => `<button data-b="${esc(b.name)}" aria-pressed="${b.name === st.band}">${esc(b.name.replace('m', ' m'))}<small>${scan.short(b.name)}</small></button>`).join('') + `<button id="scango">Where is something going on? (${Math.round(scan.cb.bands().length * 15)} s)</button>`; };
$('bandpop').onclick = e => { if (e.target.id === 'scango') { $('bandpop').hidden = true; return overview(); } const t = e.target.closest('[data-b]'), b = t && t.dataset.b; if (b) { $('bandpop').hidden = true; setMode(st.mode, b); } };
$('vol').oninput = e => { player.volume = +e.target.value; store.set('n-vol', player.volume); player.apply(); }; $('nr').onchange = e => { st.nr = +e.target.value; store.set('n-nr', st.nr); sound(); }; $('notch').onchange = e => { st.notch = e.target.checked; store.set('n-notch', st.notch); sound(); };
const again = on => { player.hold = on; player.apply(); $('lastp').textContent = on ? 'Stop' : 'Play'; };
$('lastp').onclick = async () => { const a = $('lasta'); if (player.hold) { a.pause(); return again(false); } if (last.seconds < 1) return toast('Nothing recorded yet.'); if (a.src) URL.revokeObjectURL(a.src); a.src = URL.createObjectURL(last.wav()); a.volume = Math.min(1, player.volume); a.onended = () => again(false); try { if (a.setSinkId) await a.setSinkId(player.sink || ''); await a.play(); again(true); } catch (e) { toast('Sound: ' + e.message); } };
$('lasts').onclick = () => last.seconds < 1 ? toast('Nothing recorded yet.') : saveFile(`qrpeako_${new Date().toISOString().slice(0, 19).replace(/:/g, '')}_${Math.round(radio.wanted / 1000)}kHz.wav`, last.wav(), 'audio/wav');
$('mute').onchange = e => { player.muted = e.target.checked; player.apply(); ui(); }; $('soff').onclick = () => { player.stop(); store.set('listening', false); $('volp').hidden = true; ui(); };
let pt; $('pwr').oninput = e => { st.level = +e.target.value; radio.cmd(`txb limit ${st.level.toFixed(2)}`, true); clearTimeout(pt); pt = setTimeout(() => radio.cmd(`station power ${st.level.toFixed(2)}`, true), 3000); ui(); };
const step = d => tune(radio.wanted + d * (digital() ? 1000 : isCw() ? 50 : 100)); $('up').onclick = () => step(1); $('dn').onclick = () => step(-1);
$('freq').onchange = e => { let f = parseFloat(e.target.value.replace(',', '.')); e.target.blur(); if (!f) return ui(); f = f < 100 ? f * 1e6 : f < 1e5 ? f * 1e3 : f; if (f < 1e6 || f > 30e6) { toast('The radio receives from 1 to 30 MHz.'); return ui(); } tune(f); };
$('trydemo').onclick = () => demo(); $('off').onclick = () => { stopAll(); disconnect(); };
$('tele').onclick = e => { const b = e.target.closest('button'); if (b) toast(b.dataset.t); };
document.addEventListener('click', e => {
  const sb = e.target.closest('[data-sb]'); if (sb) { if (scan.on) { if (sb.dataset.sb) return; stopAll(); } scan.show = false; if (sb.dataset.sb) setMode(digital() ? st.mode : 'FT8', sb.dataset.sb); else panel(); }
  const d = e.target.closest('[data-d]'), c = e.target.closest('[data-c]'), s = e.target.closest('[data-step]');
  if (d) { const [i, j] = d.dataset.d.split('.'), r = st.slots[i]; if (r) answer(r.decodes[j], r.parity); }
  else if (c) { const x = qso.callers[+c.dataset.c]; if (x) answer(x.d, x.parity); }
  else if (s) { if (digi.tx) toast('Wait for the end of this transmission.'); else if (allowed()) { qso.pick(s.dataset.step); panel(); ui(); } }
  const btn = e.target.closest('button'); if (e.detail && btn) btn.blur(); if (!e.target.closest('.pop,#volb,#pwrb,#band')) all('.pop', x => { x.hidden = true; });
});
let drag = null; const S = $('stage'), ftz = () => (digital() || isW()) && st.zoom, at = e => { const r = S.getBoundingClientRect(); return wf.a + (e.clientX - r.left) / r.width * (wf.z - wf.a); };
S.onpointerdown = e => { if (mapOn()) { if (!e.target.closest('button')) { const r = S.getBoundingClientRect(), h = map.hit(e.clientX - r.left, e.clientY - r.top); if (h) { const w = where(h.call, h.grid); toast([h.call, w.name, dist(w), w.p ? w.p.deg + '°' : '', report(h.snr) + ' dB', (m => m ? `${m} min ago` : '')(Math.round((Date.now() - h.t) / 60000))].filter(Boolean).join(', ')); } else { map.world = !map.world; drawMap(); } } return; } if (e.target.closest('button') || !radio.link) return; drag = { x: e.clientX, f: radio.wanted, moved: false }; S.setPointerCapture(e.pointerId); };
S.onpointermove = e => { if (!drag || ftz()) return; const d = e.clientX - drag.x; if (Math.abs(d) > 6) drag.moved = true; if (drag.moved && !busy()) tune(Math.round((drag.f + (st.zoom ? -1 : 1) * d * (wf.z - wf.a) / S.clientWidth) / (isCw() ? 10 : 100)) * (isCw() ? 10 : 100)); };
S.onpointerup = e => {
  if (drag && !drag.moved) { if (ftz()) { if (busy()) toast('Stop first, then choose another TX frequency.'); else if (isW()) { beacon.auto = false; beacon.hz = Math.round(Math.max(1410, Math.min(1590, at(e) - radio.wanted))); panel(); } else { st.auto = false; digi.hz = Math.round(Math.max(200, Math.min(2800, at(e) - radio.wanted))); panel(); } } else if (isCw()) tune(wf.peak(at(e), 6 * (wf.z - wf.a) / S.clientWidth + 100), true); else tune(Math.round((at(e) + (digital() || isW() ? 0 : sideband() === 'lsb' ? 1400 : sideband() === 'usb' ? -1400 : 0)) / 100) * 100); }
  drag = null; }; S.onpointercancel = () => { drag = null; };
S.addEventListener('wheel', e => { e.preventDefault(); if (mapOn()) { map.world = e.deltaY > 0; drawMap(); } else if (!ftz()) step(e.deltaY < 0 ? 1 : -1); }, { passive: false });
const G = $('go'); G.onpointerdown = e => { if (e.button) return; e.preventDefault(); if (radio.link) { G.setPointerCapture(e.pointerId); press(); } }; G.onpointerup = G.onpointercancel = release; G.oncontextmenu = e => e.preventDefault();
G.onclick = e => { if (!radio.link || e.detail === 0) press(); };           // connect needs a click; also assistive technology
addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (busy()) stopAll(); all('.pop', x => { x.hidden = true; }); return; }
  if (e.code === 'Space' && radio.link && (!e.target.closest('input,select,button,textarea,a') || e.target === G)) { e.preventDefault(); if (!e.repeat) press(); }
  if (e.target === S && /^Arrow(Left|Right)$/.test(e.key)) { e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1); }
});
addEventListener('keyup', e => { if (e.code === 'Space') { if (e.target === G) e.preventDefault(); release(); } });
addEventListener('blur', release); addEventListener('pagehide', () => { if (busy() && !foreign()) stopAll(); }); document.addEventListener('visibilitychange', () => { if (document.hidden) hush(); wake(); });
// a phone must not sleep during a contact: the page and its keepalive would stop
let lock = null; async function wake() { if (!navigator.wakeLock || wake.b) return; wake.b = true; try { if ((qso.on || beacon.sending) && !lock && !document.hidden) { lock = await navigator.wakeLock.request('screen'); lock.onrelease = () => { lock = null; }; } else if (!qso.on && !beacon.sending && lock) await lock.release(); } catch (e) { lock = null; } wake.b = false; }
setInterval(() => { ui(); wake(); if (mapOn() && Date.now() - mapAt > 5000) drawMap(); if ($('ml')) $('ml').style.width = mic.level() * 100 + '%'; }, 250);

/* ---- start */
Object.assign(st, { call: store.get('ft8call', ''), grid: store.get('ft8grid', ''), setAt: 0 }); player.volume = store.get('n-vol', 1); $('vol').value = player.volume; player.sink = store.get('n-out', ''); mic.deviceId = store.get('n-in', ''); mic.gain = store.get('n-mic', 1);
st.nr = store.get('n-nr', 0); st.notch = store.get('n-notch', false); sound(); addEventListener('resize', () => { drawMap(); book.map(); });
applyTheme(); if (!NAMES[st.mode]) st.mode = 'FT8'; st.zoom = st.mode !== 'voice'; wf.fine(isW()); radio.wanted = DIAL[st.mode][st.band] || 14074e3; if (digital()) digi.mode = st.mode;
$('logdot').hidden = !book.remind; viewRange(); panel(); tele(); show(location.hash.slice(1) || 'radio');
// installable and offline: sw.js keeps the published files. A new version waits for the Update button, never during a transmission.
// Only over https (?sw: on localhost), so the development server never serves cached files.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || /[?&]sw/.test(location.search))) {
  const sw = navigator.serviceWorker; let waiting = null, reload = false; const offer = w => { waiting = w; $('update').hidden = false; };
  sw.register('sw.js').then(reg => {
    if (reg.waiting && sw.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => { const w = reg.installing; w.addEventListener('statechange', () => { if (w.state === 'installed' && sw.controller) offer(w); }); });
    const check = () => reg.update().catch(() => {}); setInterval(check, 3600e3); document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  }).catch(e => conlog('Offline start not available: ' + e.message));
  sw.addEventListener('controllerchange', () => { if (reload) location.reload(); });
  $('update').onclick = () => { if (busy()) return toast('Stop transmitting before the update.'); if (waiting) { reload = true; waiting.postMessage('skipWaiting'); } };
}
if (/[?&]demo/.test(location.search)) demo(); else if (store.get('autoconn', true)) autoconnect().catch(e => conlog(e.message));
