// The one log for all modes: this browser's storage, shared with the old app (key qrpeako-ft8log), and ADIF 3.1 export.
import { country } from './geo.js?v=3d209f7';
const BANDS = [[1.8e6, 2e6, '160m'], [3.5e6, 4e6, '80m'], [5.06e6, 5.45e6, '60m'], [7e6, 7.3e6, '40m'], [10.1e6, 10.15e6, '30m'], [14e6, 14.35e6, '20m'],
  [18.068e6, 18.168e6, '17m'], [21e6, 21.45e6, '15m'], [24.89e6, 24.99e6, '12m'], [28e6, 29.7e6, '10m'], [50e6, 54e6, '6m']];
export const bandName = f => (BANDS.find(b => f >= b[0] && f <= b[1]) || [, , ''])[2];
export function adif(qsos) {
  const f = (k, v) => v === undefined || v === null || v === '' ? '' : `<${k}:${new TextEncoder().encode(String(v)).length}>${v} `;
  let a = `QRPeako QSO log, exported ${new Date().toISOString()}\n${f('ADIF_VER', '3.1.4')}${f('PROGRAMID', 'QRPeako')}<EOH>\n`;
  for (const q of qsos) {
    const t = q.t.replace(/[-:]/g, ''), hz = q.f + (q.txhz || 0), sub = { FT4: 'FT4', USB: 'USB', LSB: 'LSB' }[q.mode];
    a += f('CALL', q.call) + f('GRIDSQUARE', q.grid) + f('MODE', { FT4: 'MFSK', USB: 'SSB', LSB: 'SSB' }[q.mode] || q.mode) + f('SUBMODE', sub) +
      f('QSO_DATE', t.slice(0, 8)) + f('TIME_ON', t.slice(9, 15)) + f('BAND', bandName(hz)) + f('FREQ', (hz / 1e6).toFixed(6)) + f('RST_SENT', q.sent) +
      f('RST_RCVD', q.rcvd) + f('STATION_CALLSIGN', q.my) + f('MY_GRIDSQUARE', q.mygrid) + f('TX_PWR', q.w) + f('COMMENT', q.note) + '<EOR>\n';
  }
  return a;
}
export class Log {
  constructor(store) { this.store = store; this.load(); }
  load() { this.qsos = this.store.get('ft8log', []); this.index(); }
  index() {
    this.onBand = new Set(this.qsos.map(q => q.call + bandName(q.f)));
    this.calls = new Set(this.qsos.map(q => q.call));
    this.countries = new Set(this.qsos.map(q => (country(q.call) || {}).name));
  }
  add(q) { this.load(); this.qsos.push(q); this.save(); }     // read first: another tab may have added contacts
  remove(q) { this.load(); this.qsos = this.qsos.filter(x => x.t !== q.t || x.call !== q.call); this.save(); }
  save() { this.store.set('ft8log', this.qsos); this.index(); }
  // 'worked' on this band, 'country' = not in the log yet, 'band' = known from another band, '' = new station
  mark(call, f) {
    if (this.onBand.has(call + bandName(f))) return 'worked';
    const c = country(call);
    return c && !this.countries.has(c.name) ? 'country' : this.calls.has(call) ? 'band' : '';
  }
}
