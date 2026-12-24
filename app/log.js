// The one log for all modes: this browser's storage, shared with the previous app (key qrpeako-ft8log), ADIF 3.1 export and import,
// and the activation of a summit or park (the own references in every contact).
import { country } from './geo.js?v=77670042';
const BANDS = [[1.8e6, 2e6, '160m'], [3.5e6, 4e6, '80m'], [5.06e6, 5.45e6, '60m'], [7e6, 7.3e6, '40m'], [10.1e6, 10.15e6, '30m'], [14e6, 14.35e6, '20m'],
  [18.068e6, 18.168e6, '17m'], [21e6, 21.45e6, '15m'], [24.89e6, 24.99e6, '12m'], [28e6, 29.7e6, '10m'], [50e6, 54e6, '6m']];
export const bandName = f => (BANDS.find(b => f >= b[0] && f <= b[1]) || [, , ''])[2];

/* ---- references. need: contacts for a valid activation; key: what counts as another contact */
export const PROGS = { SOTA: { re: /^[A-Z0-9]{1,3}\/[A-Z]{2}-\d{3}$/, need: 4, key: q => q.call }, WWFF: { re: /^[A-Z0-9]{1,3}FF-\d{4}$/, need: 44, key: q => q.call + bandName(q.f) + kind(q) },
  POTA: { re: /^[A-Z0-9]{1,2}-\d{4,5}$/, need: 10, key: q => q.call + bandName(q.f) + kind(q) } };
const kind = q => /^(CW)$/.test(q.mode) ? 'CW' : /^(USB|LSB|SSB|AM|FM)$/.test(q.mode) ? 'PH' : 'DATA';
export const progOf = r => Object.keys(PROGS).find(p => PROGS[p].re.test(r)) || '';
// 'oe/no-001, at-0123' -> { refs: ['OE/NO-001', 'AT-0123'], bad: [] }; in a note only words that look like a reference count
export function refsIn(text) { const w = String(text || '').toUpperCase().split(/[\s,;()]+/).filter(Boolean); return { refs: [...new Set(w.filter(progOf))], bad: w.filter(x => !progOf(x)) }; }
export const activation = (qsos, refs, day) => qsos.filter(q => q.t.slice(0, 10) === day && refs.some(r => (q.myrefs || []).includes(r)));
export const count = (qsos, prog) => new Set(qsos.map(PROGS[prog].key)).size;

/* ---- ADIF */
const enc = new TextEncoder(), dec = new TextDecoder();
export function adif(qsos) {
  const f = (k, v) => v === undefined || v === null || v === '' ? '' : `<${k}:${enc.encode(String(v)).length}>${v} `;
  let a = `QRPeako QSO log, exported ${new Date().toISOString()}\n${f('ADIF_VER', '3.1.4')}${f('PROGRAMID', 'QRPeako')}<EOH>\n`;
  for (const q of qsos) {
    const t = q.t.replace(/[-:]/g, ''), hz = q.f + (q.txhz || 0), sub = { FT4: 'FT4', USB: 'USB', LSB: 'LSB' }[q.mode], mine = q.myrefs || [], his = refsIn(q.note).refs;
    const ref = (pre, L) => ['SOTA', 'WWFF', 'POTA'].map(p => f(`${pre}${p}_REF`, L.filter(r => progOf(r) === p).slice(0, p === 'POTA' ? 9 : 1).join(','))).join('');
    a += f('CALL', q.call) + f('GRIDSQUARE', q.grid) + f('MODE', { FT4: 'MFSK', USB: 'SSB', LSB: 'SSB' }[q.mode] || q.mode) + f('SUBMODE', sub) +
      f('QSO_DATE', t.slice(0, 8)) + f('TIME_ON', t.slice(9, 15)) + f('BAND', bandName(hz)) + f('FREQ', hz ? (hz / 1e6).toFixed(6) : '') + f('RST_SENT', q.sent) +
      f('RST_RCVD', q.rcvd) + f('STATION_CALLSIGN', q.my) + f('MY_GRIDSQUARE', q.mygrid) + f('TX_PWR', q.w) + ref('MY_', mine) + ref('', his) + f('COMMENT', q.note) + '<EOR>\n';
  }
  return a;
}
// any program's ADIF (bytes) -> contacts; lengths count bytes here, characters in some programs: the next '<' is searched either way
export function parseAdif(bytes) {
  const s = Array.from(bytes, c => String.fromCharCode(c)).join(''), out = []; let bad = 0, r = {}, i = Math.max(0, s.search(/<eoh>/i));
  if (i) i += 5; const re = /<([A-Za-z0-9_]+)(?::(\d+))?(?::[^>]*)?>/g; re.lastIndex = i; let m;
  while ((m = re.exec(s))) {
    const k = m[1].toUpperCase();
    if (k === 'EOR') { const q = toQso(r); if (q) out.push(q); else bad++; r = {}; continue; }
    if (m[2] === undefined) continue; const n = +m[2]; r[k] = dec.decode(bytes.subarray(re.lastIndex, re.lastIndex + n)).trim(); re.lastIndex += n;
  }
  return { qsos: out, bad };
}
function toQso(r) {
  const d = r.QSO_DATE || '', t = (r.TIME_ON || '0000').padEnd(6, '0'), band = BANDS.find(b => b[2] === (r.BAND || '').toLowerCase());
  const iso = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T${t.slice(0, 2)}:${t.slice(2, 4)}:${t.slice(4, 6)}.000Z`, f = r.FREQ ? Math.round(parseFloat(r.FREQ.replace(',', '.')) * 1e6) : band ? band[0] : 0;
  if (!r.CALL || !/^\d{8}$/.test(d) || isNaN(Date.parse(iso)) || !f) return null;
  const mode = (r.SUBMODE && /^(FT4|USB|LSB)$/i.test(r.SUBMODE) ? r.SUBMODE : r.MODE || '').toUpperCase(), q = { t: iso, call: r.CALL.toUpperCase(), grid: r.GRIDSQUARE || '', sent: r.RST_SENT || '', rcvd: r.RST_RCVD || '', f, mode };
  const mine = ['MY_SOTA_REF', 'MY_WWFF_REF', 'MY_POTA_REF', 'MY_SIG_INFO'].flatMap(k => refsIn(r[k]).refs), his = ['SOTA_REF', 'WWFF_REF', 'POTA_REF', 'SIG_INFO'].flatMap(k => refsIn(r[k]).refs).filter(x => !refsIn(r.COMMENT).refs.includes(x));
  const note = [r.COMMENT || r.NOTES || '', ...new Set(his)].filter(Boolean).join(' '), add = (k, v) => { if (v) q[k] = v; };
  add('note', note); add('my', r.STATION_CALLSIGN || r.OPERATOR); add('mygrid', r.MY_GRIDSQUARE); add('w', parseFloat(r.TX_PWR) || 0); if (mine.length) q.myrefs = [...new Set(mine)];
  return q;
}

export class Log {
  constructor(store) { this.store = store; this.refs = store.get('n-refs', []); this.load(); }
  load() { this.qsos = this.mem || this.store.get('ft8log', []); this.index(); }
  demo(on) { if (on === !!this.mem) return; this.mem = on ? [] : null; this.load(); }     // simulated contacts never reach the real log
  index() {
    this.onBand = new Set(this.qsos.map(q => q.call + bandName(q.f)));
    this.calls = new Set(this.qsos.map(q => q.call));
    this.countries = new Set(this.qsos.map(q => (country(q.call) || {}).name));
    this.day = this.today(); this.here = new Set(this.act().map(q => q.call + bandName(q.f)));
  }
  today() { return new Date().toISOString().slice(0, 10); }
  act() { return this.refs.length ? activation(this.qsos, this.refs, this.today()) : []; }
  setRefs(r) { this.refs = r; this.store.set('n-refs', r); this.index(); }
  add(q) { this.load(); if (this.refs.length && !q.myrefs) q.myrefs = this.refs; this.qsos.push(q); this.save(); if (this.onAdd) this.onAdd(); }     // read first: another tab may have added contacts
  remove(q) { this.load(); this.qsos = this.qsos.filter(x => x.t !== q.t || x.call !== q.call); this.save(); }
  save() { if (this.mem) this.mem = this.qsos; else this.store.set('ft8log', this.qsos); this.index(); }
  // contacts of a file that are not in the log yet: same call, band and kind of mode within 10 minutes is the same contact
  merge(list) {
    this.load(); const by = new Map(), key = q => q.call + bandName(q.f) + kind(q), near = q => (by.get(key(q)) || []).some(t => Math.abs(t - Date.parse(q.t)) < 600e3), put = q => by.set(key(q), [...(by.get(key(q)) || []), Date.parse(q.t)]);
    this.qsos.forEach(put); const add = list.filter(q => { if (near(q)) return false; put(q); return true; });
    this.qsos = [...this.qsos, ...add].sort((a, b) => a.t < b.t ? -1 : 1); this.save(); return add;
  }
  // 'worked' on this band (on an activation: in this one), 'country' = not in the log yet, 'band' = known from another band, '' = new station
  mark(call, f) {
    if (this.day !== this.today()) this.index();
    if ((this.refs.length ? this.here : this.onBand).has(call + bandName(f))) return 'worked';
    const c = country(call);
    return c && !this.countries.has(c.name) ? 'country' : this.calls.has(call) ? 'band' : '';
  }
  // contacts that exist only in this browser: newer than the last copy that was saved
  unsaved() { if (this.mem) return 0; const s = this.store.get('n-logcopy', null); return s ? this.qsos.filter(q => !(q.t <= s.t)).length + Math.max(0, this.qsos.filter(q => q.t <= s.t).length - s.n) : this.qsos.length; }
  copied() { if (this.mem) return; const L = this.qsos; this.store.set('n-logcopy', { t: L.reduce((a, q) => q.t > a ? q.t : a, ''), n: L.length, at: Date.now() }); }
}
