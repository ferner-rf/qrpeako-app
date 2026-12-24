// Antenna check: SWR of every band, measured by the board with its receiver ('vna sweep' / 'vna read', docs/usb-protocol.md).
// Only frequencies inside the amateur bands, never 'vna arm'. The transmitter stays off, the test signal has about 3 uW.
import { radio, store } from './radio.js?v=77670042';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const nice = b => b.name.replace('m', ' m'), fm = (f, n = 3) => (f / 1e6).toFixed(n);
export const swrOf = (re, im) => { const g = Math.hypot(re, im); return g < 0.98 ? (1 + g) / (1 - g) : 99; };
export const show = s => s > 10 ? '> 10' : s.toFixed(1);
export const verdict = s => s <= 2 ? ['Good', 'ok'] : s <= 3 ? ['Usable', 'warn'] : ['Do not transmit', 'bad'];

// pts: [[Hz, SWR], ...] sorted. best point, usable part, and what to do with the length of the wire
export function analyse(pts, lo, hi) {
  if (pts.length < 3) return null;
  // running median of three: one disturbed point (a strong station on it) must not become the best one
  const s = pts.map(([f, v], i) => [f, i && i < pts.length - 1 ? [pts[i - 1][1], v, pts[i + 1][1]].sort((a, b) => a - b)[1] : v]);
  const min = Math.min(...s.map(p => p[1])), max = Math.max(...s.map(p => p[1])), k = s.findIndex(p => p[1] === min), best = s[k][0], mid = (lo + hi) / 2;
  const lim = min <= 2 ? 2 : 3; let a = k, z = k; while (a > 0 && s[a - 1][1] <= lim) a--; while (z < s.length - 1 && s[z + 1][1] <= lim) z++;
  const all = a === 0 && z === s.length - 1, r = { best, swr: min, lim, from: s[a][0], to: s[z][0], all, off: (best - mid) / mid * 100, edge: '', text: '' };
  // the curve still falls at a band edge: the best point is outside, so only the direction is known
  const m = Math.max(1, Math.round(s.length / 10)); if (k < m) r.edge = 'below'; else if (k >= s.length - m) r.edge = 'above';
  const clear = max - min > 0.15 * min && min < 10;
  if (min > 3 && !(clear && r.edge)) r.text = 'This antenna does not fit this band.' + (clear ? '' : ' Its length alone cannot be judged from here.');
  else if (all && lim === 2) r.text = 'Good on the whole band. Nothing to change.';
  else if (r.edge && clear) r.text = `The best point is ${r.edge} the band: the antenna is too ${r.edge === 'below' ? 'long' : 'short'}. ${r.edge === 'below' ? 'Shorten' : 'Lengthen'} it a little and measure again.`;
  else if (Math.abs(r.off) < 0.4) r.text = 'The best point is in the middle of the band.';
  else r.text = `For the middle of the band the antenna is too ${r.off < 0 ? 'long' : 'short'}, by about ${Math.abs(r.off).toFixed(1)} %.`;
  return r;
}
const REFUSED = [[/^not on Rev/m, 'This board cannot measure the antenna yet. It shows the SWR while transmitting.'], [/^no complete calibration/m, 'The radio is not calibrated for this. Do it in the previous app: Setup, Open the previous app, VNA.'],
  [/^(TX active|PA domain on|RX_EN could)/m, 'The transmitter was still on. Try again in a moment.'], [/^busy \(vna/m, 'The radio is already measuring. Try again in a moment.'], [/^(capture could|leaves the amateur|range 1|at most|folds)/m, 'The radio refused the measurement.']];

export class Antenna {
  constructor(cb) { this.cb = cb; this.run = null; this.sel = ''; this.err = ''; this.load(); }
  load() { this.list = store.get('n-ants', null) || [{ name: 'My antenna', bands: {} }]; this.i = Math.min(store.get('n-ant', 0), this.list.length - 1); }
  get demo() { return !!radio.link && radio.link.kind === 'demo'; }
  get cur() { return this.demo ? this.sim = this.sim || { name: 'Demo antenna', bands: {} } : this.list[this.i]; }
  save() { if (!this.demo) { store.set('n-ants', this.list); store.set('n-ant', this.i); } }
  get on() { return !!this.run; }
  start(names) {
    const todo = radio.caps.bands.filter(b => !names || names.includes(b.name)); if (!todo.length) return;
    this.err = ''; this.run = { todo, k: -1, pts: [], all: 0, ant: this.cur, timer: setInterval(() => this.tick(), 200) }; this.next();
  }
  next() {
    const r = this.run; if (++r.k >= r.todo.length) return this.end();
    const b = r.todo[r.k], step = Math.max(1000, Math.ceil((b.hi - b.lo) / 24 / 1000) * 1000);
    Object.assign(r, { pts: [], bad: 0, ok: false, done: 0, n: Math.floor((b.hi - b.lo) / step) + 1, at: Date.now(), seen: Date.now() }); this.sel = b.name;
    radio.cmd(`vna sweep ${b.lo} ${b.hi} ${step} 4`, true); this.cb.onChange();
  }
  tick() {
    const r = this.run; if (!r) return;
    if (Date.now() - r.seen > 4000) return this.end('The radio does not answer. Its firmware may be too old for this.');
    if (r.ok) radio.cmd('vna read', true);
  }
  // true: the text belonged to the measurement
  text(t) {
    const r = this.run, h = t.match(/^VNAR (\d) (\d+) (\d+) (\d+)/m);
    if (!r) return !!h;
    if (/^vna sweep: /m.test(t)) { r.ok = true; r.seen = Date.now(); return true; }
    if (!h) { const e = !r.ok && REFUSED.find(([x]) => x.test(t)); if (e) { this.end(e[1]); return true; } return false; }
    if (!r.ok) return true;
    r.seen = Date.now(); r.done = +h[2]; let n = 0;
    for (const l of t.split('\n')) { const p = l.split(' '); if (p[0] !== 'P') continue; n++; const v = swrOf(+p[3], +p[4]); if (!(+p[6] & 3) && isFinite(v)) { r.pts.push([+p[1], v]); if (Math.hypot(+p[3], +p[4]) > 1.05) r.bad++; } }
    if (h[1] === '0' && !n) this.finishBand(); else if (n) this.cb.onChange();
    return true;
  }
  finishBand() {
    const r = this.run, b = r.todo[r.k], P = this.sorted(r.pts);
    if (r.done < r.n) return this.end('The radio stopped the measurement.');
    // more comes back than was sent: no antenna does that, so the test signal is missing or the calibration is not for this board
    if (r.bad > r.pts.length / 4) return this.end('The radio returned impossible values: its test signal is missing or its calibration does not fit. This says nothing about the antenna, and nothing was stored.');
    if (P.length < 3) this.err = `${nice(b)}: no reliable values. A strong station may have disturbed it; measure again.`;
    else { const o = r.ant.bands[b.name]; r.ant.bands[b.name] = { t: Date.now(), pts: P, was: o ? o.pts : null }; this.save(); }
    this.next();
  }
  sorted(p) { return [...new Map(p.map(([f, v]) => [Math.round(f), [Math.round(f), +Math.min(99, v).toFixed(2)]])).values()].sort((a, b) => a[0] - b[0]); }   // neighbouring steps may use the same LO setting
  end(why) { const r = this.run; if (!r) return; clearInterval(r.timer); this.run = null; if (why) this.err = why; else if (r.todo.length > 1) this.sel = this.bestBand(r.todo) || this.sel; this.cb.onEnd(); }
  bestBand(todo) { const v = todo.map(b => [b.name, this.result(b)]).filter(x => x[1]).sort((a, b) => a[1].swr - b[1].swr)[0]; return v && v[0]; }
  stop() { if (this.run) { radio.cmd('vna abort', true); this.end('Stopped. Bands not measured keep their last values.'); } }
  reset() { if (this.run) this.end('The connection was lost.'); this.sim = null; }
  result(b) { const d = this.cur.bands[b.name]; return d && analyse(d.pts, b.lo, b.hi); }
  say() { const r = this.run; if (!r) return ''; const left = r.todo.slice(r.k).length * 7 - (Date.now() - r.at) / 1000; return `Measuring ${nice(r.todo[r.k])}, about ${Math.max(1, Math.ceil(left))} s left. The receiver is paused.`; }

  /* ---- view */
  view(el) {
    const bs = radio.caps.bands, cur = this.cur, r = this.run; if (!bs.some(b => b.name === this.sel)) this.sel = (bs.find(b => cur.bands[b.name]) || bs[0]).name;
    const b = bs.find(x => x.name === this.sel), t = Math.max(0, ...bs.map(x => (cur.bands[x.name] || { t: 0 }).t)), dis = r || this.demo ? 'disabled' : '';
    el.innerHTML = `<div class="row"><h1>Antenna</h1><select id="an-sel" aria-label="Antenna" ${dis}>${(this.demo ? [cur] : this.list).map((a, i) => `<option value="${i}">${esc(a.name)}</option>`).join('')}</select><button id="an-add" ${dis}>Add antenna</button></div>
<div class="cols"><div class="card"><h2>Where can I transmit?</h2>${bs.map(x => { const v = this.result(x), [w, c] = v ? verdict(v.swr) : [r && r.todo[r.k] === x ? 'Measuring' : 'Not measured', 'dim'];
      return `<button class="bar" data-ab="${esc(x.name)}" aria-pressed="${x.name === this.sel}"><span>${esc(nice(x))}</span><i><i class="${c}" style="width:${v ? Math.min(100, Math.max(4, (v.swr - 1) * 25)) : 0}%"></i></i><span>${v ? show(v.swr) : '–'}</span><span class="${c}">${w}</span></button>`; }).join('')}
<p class="dim">Best SWR in each band.${t ? ` Last check: ${new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.` : ''} The receiver pauses for a few seconds per band and the radio sends a very weak test signal, about 3 µW.</p>${this.err ? `<p class="bad" role="status">${esc(this.err)}</p>` : ''}</div>
<div class="card">${this.bandHtml(b)}</div></div>
${dis ? '' : `<div class="card row" id="an-edit"><label for="an-name">Name of this antenna</label><input id="an-name" maxlength="40" value="${esc(cur.name)}"><button id="an-del" ${this.list.length < 2 ? 'disabled' : ''}>Delete antenna</button></div>`}`;
    const $ = i => el.querySelector('#' + i), redo = () => { this.err = ''; this.save(); this.view(el); };
    $('an-sel').value = this.demo ? 0 : this.i; $('an-sel').onchange = e => { this.i = +e.target.value; redo(); };
    $('an-add').onclick = () => { this.list.push({ name: `Antenna ${this.list.length + 1}`, bands: {} }); this.i = this.list.length - 1; redo(); el.querySelector('#an-name').select(); };
    if ($('an-name')) { $('an-name').onchange = e => { cur.name = e.target.value.trim() || cur.name; redo(); };
      $('an-del').onclick = e => { if (e.target.dataset.sure) { this.list.splice(this.i, 1); this.i = 0; redo(); } else { e.target.dataset.sure = 1; e.target.textContent = 'Really delete?'; } }; }
    el.querySelectorAll('[data-ab]').forEach(e => { e.onclick = () => { this.sel = e.dataset.ab; this.view(el); el.querySelector(`[data-ab="${this.sel}"]`).focus({ preventScroll: true }); if (matchMedia('(max-width:820px)').matches) $('an-svg').parentNode.scrollIntoView({ block: 'end' }); }; });
    $('an-one').onclick = () => this.cb.onOne(b.name); if ($('an-tune')) $('an-tune').onclick = () => this.cb.onTune(b.name);
  }
  bandHtml(b) {
    const r = this.run, live = r && r.todo[r.k] === b, d = this.cur.bands[b.name], pts = live ? this.sorted(r.pts) : d ? d.pts : [], was = live ? d && d.pts : d && d.was, v = live ? null : this.result(b);
    const W = 600, H = 250, x = f => 44 + (f - b.lo) / (b.hi - b.lo) * 540, y = s => 212 - (Math.min(6, s) - 1) * 38, line = p => p.map(([f, s]) => `${x(f).toFixed(1)},${y(s).toFixed(1)}`).join(' ');
    const head = live ? `${nice(b)}: measuring` : v ? `${nice(b)}: SWR ${show(v.swr)} at ${fm(v.best)} MHz` : `${nice(b)}: not measured yet`;
    const range = v && v.swr <= 3 ? v.all ? `SWR below ${v.lim} on the whole band.` : `SWR below ${v.lim} from ${fm(v.from)} to ${fm(v.to)} MHz.` : '';
    return `<h2>${esc(head)}</h2><svg id="an-svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="SWR over ${esc(nice(b))}"><rect x="44" y="${y(2)}" width="540" height="${y(1) - y(2)}" class="zone"/>
${[1, 2, 3, 4, 5, 6].map(s => `<path class="grid" d="M44 ${y(s)}H584"/><text x="34" y="${y(s) + 5}" text-anchor="end">${s}</text>`).join('')}<text x="44" y="238">${fm(b.lo)}</text><text x="584" y="238" text-anchor="end">${fm(b.hi)} MHz</text>
${was ? `<polyline class="was" points="${line(was)}"/>` : ''}<polyline class="now" points="${line(pts)}"/>${v ? `<circle cx="${x(v.best)}" cy="${y(v.swr)}" r="6"/>` : ''}</svg>
${v ? `<p><b>${esc(v.text)}</b> ${range}</p>` : ''}${was ? '<p class="dim">Dashed: the measurement before.</p>' : ''}
<div class="row"><button id="an-one" ${r || !radio.link ? 'disabled' : ''}>Measure only ${esc(nice(b))}</button>${v && v.swr <= 3 ? `<button id="an-tune" ${r || !radio.link ? 'disabled' : ''}>Go to ${esc(nice(b))}</button>` : ''}</div>`;
  }
}
