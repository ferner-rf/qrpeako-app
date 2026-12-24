// Frequency accuracy: the board's 25 MHz crystal against this computer's clock. Every STATUS frame carries the board's
// microsecond counter. A frame can arrive late, never early, so the line that rests on the earliest frames gives the error in
// ppm (+ = fast). Saving ('station xtal') stores it on the board; the board answers with the reference of this computer's
// USB clock ('xtal ref'), kept here: with it the radio follows the crystal live.
import { radio, store } from './radio.js?v=77670042';
// slope of the line above all points [t s, us] with the smallest total distance: the edge of the upper hull at the mean time
export function topLine(p) {
  const h = []; for (const q of p) { while (h.length > 1) { const [a, b] = h.slice(-2); if ((b[0] - a[0]) * (q[1] - a[1]) >= (q[0] - a[0]) * (b[1] - a[1])) h.pop(); else break; } h.push(q); }
  const m = p.reduce((a, x) => a + x[0], 0) / p.length, k = Math.max(1, h.findIndex(q => q[0] >= m)); return (h[k][1] - h[k - 1][1]) / (h[k][0] - h[k - 1][0]);
}
// its uncertainty: how far the twelfth of the earliest frames lies below the line, over the time (2026-12-22, 400 runs drawn from
// recorded USB timing: 0.7 ppm rms after 60 s, 0.2 after 120 s, 0.1 after 180 s)
function slope(p) { const k = topLine(p), r = p.map(q => k * q[0] - q[1]).sort((a, b) => a - b); return { k, se: 2 * (r[11] - r[0]) / p[p.length - 1][0] }; }
const END = 240;
export class Fit {
  constructor() { this.a = []; this.d = []; this.t = this.at = 0; }
  // board time in us, the two clocks of the browser in ms. true: finished
  add(b, perf, date) {
    if (this.b0 === undefined) Object.assign(this, { b0: b, h0: perf, d0: date });
    const t = this.t = (perf - this.h0) / 1000; this.a.push([t, b - this.b0 - (perf - this.h0) * 1000]); this.d.push([t, b - this.b0 - (date - this.d0) * 1000]);
    if (t < 15 || t < this.at + 1) return false; this.at = t;
    const x = slope(this.a), y = slope(this.d); Object.assign(this, { ppm: x.k, se: x.se, date: y.k, dse: y.se });
    return (t >= 150 && x.se < 0.6) || t >= END;
  }
  problem() {
    if (Math.abs(this.date - this.ppm) > Math.max(2, 3 * Math.hypot(this.se, this.dse))) return 'The clocks of this computer do not agree. Switch on the automatic time setting, wait a few minutes and measure again.';
    if (this.se >= 1.5) return 'Too uncertain: the USB timing of this computer is irregular. Close other programs or use another USB port.';
    if (Math.abs(this.ppm) > 100) return 'No crystal is that far off. The clock of this computer was probably being set. Measure again.';
    return '';
  }
}
const sgn = (v, n) => (v < 0 ? '−' : '+') + Math.abs(v).toFixed(n);
export class Crystal {
  constructor(cb) { this.cb = cb; this.reset(); }
  reset() { this.fit = this.res = null; this.now = this.stored = this.temp = undefined; this.msg = ''; this.saving = 0; }
  get usb() { return !!radio.link && radio.link.kind === 'usb'; }
  station(s) { if (s.xtal !== undefined) { this.stored = s.xtal; this.temp = s.xtalC; radio.cmd('xtal ref', true); this.cb(); } }
  text(t) {
    const m = t.match(/^xtal ref: (off|[+-][\d.]+)(?: ppm)?, crystal(?: now)? ([+-][\d.]+) ppm/m); if (!m) return;
    this.now = +m[2]; if (Date.now() - this.saving < 5000 && m[1] !== 'off') { this.saving = 0; if (this.usb) store.set('xtalref', +m[1]); this.res = null; this.msg = 'Saved. The radio follows its crystal from now on.'; }
    this.cb();
  }
  start() {
    if (!radio.link) return this.say('Connect the radio first.'); if (radio.transmitting) return this.say('Stop transmitting first.');
    if (!radio.status || radio.status.boardUs === undefined) return this.say('The firmware of this radio is too old for this. Update it first.');
    this.res = null; this.msg = ''; this.fit = new Fit(); radio.cmd('xtal ref', true); this.cb();
  }
  stop(why = '') { if (!this.fit) return; this.fit = null; this.say(why); }
  say(t) { this.msg = t; this.cb(); }
  status(s, perf = performance.now(), date = Date.now()) {
    const f = this.fit; if (!f) return; if (radio.transmitting) return this.stop('Stopped, because the radio is transmitting. Measure again afterwards.');
    const end = f.add(s.boardUs, perf, date); if (end) { this.fit = null; this.res = { ppm: f.ppm, se: f.se, err: f.problem() }; radio.cmd('xtal ref', true); }
    if (end || Date.now() - (this.drawn || 0) > 900) this.cb();
  }
  save() { this.saving = Date.now(); radio.cmd(`station xtal ${this.res.ppm.toFixed(2)}`); }
  view(el) {
    this.drawn = Date.now(); const f = this.fit, r = this.res, known = store.get('xtalref', null) !== null, off = r && this.now !== undefined ? r.ppm - this.now : null, hz = v => Math.abs(v * 14.1).toFixed(0) + ' Hz';
    const state = !radio.link ? 'Shown when the radio is connected.' : this.stored === undefined ? '' : `Crystal ${sgn(this.now ?? this.stored, 1)} ppm, corrected by the radio. ${known || !this.usb ? 'This device knows its crystal and follows it while it warms up.' : 'Not measured on this device yet. FT8 and WSPR need this once per device.'}`;
    const html = (state ? `<p>${state}</p>` : '') + (f ? `<div class="meter" role="progressbar" aria-label="Measuring" aria-valuemin="0" aria-valuemax="${END}" aria-valuenow="${f.t | 0}"><i style="width:${f.t / (f.t < 150 ? 155 : END + 5) * 100}%"></i></div><p>${f.t < 150 ? `Measuring, about ${Math.ceil(152 - f.t)} s left.` : 'It takes a little longer to be exact, 4 minutes at most.'}${f.ppm !== undefined ? ` So far ${sgn(f.ppm, 1)} ± ${f.se.toFixed(1)} ppm.` : ''} Leave this page open and do not transmit.</p><button data-x="stop">Stop</button>`
      : r ? `<p><b>${r.err || (off === null ? `Crystal ${sgn(r.ppm, 2)} ppm.` : Math.abs(off) <= Math.max(0.3, r.se) ? 'The frequency is right.' : `The radio is ${hz(off)} off on 20 m.`)}</b> ${r.err ? '' : `Measured ${sgn(r.ppm, 2)} ± ${r.se.toFixed(2)} ppm${off === null ? '' : `, the radio uses ${sgn(this.now, 2)}`}.`}</p><div class="row">${r.err ? '' : '<button data-x="save">Save on the radio</button>'}<button data-x="start">Measure again</button></div>`
      : `${matchMedia('(pointer:coarse)').matches ? '<p class="dim">The clock of a phone is less exact. Better do this once on a computer with internet time.</p>' : '<p class="dim">Compares the radio with the clock of this computer, two and a half minutes. The computer must set its time automatically.</p>'}<button data-x="start" ${radio.link ? '' : 'disabled'}>Measure</button>`)
      + (this.msg ? `<p role="status">${this.msg}</p>` : '');
    if (el.dataset.h === html) return; el.dataset.h = html; el.innerHTML = html; el.onclick = e => { const x = e.target.dataset.x; if (x) this[x](); };
  }
}
