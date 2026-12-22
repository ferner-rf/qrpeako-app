// Band overview: one FT8 slot on every band, then: how many stations, how many countries, how far. Receive only.
const nice = b => b.replace('m', ' m'), num = n => n.toLocaleString('en').replace(/,/g, ' ');
export class Scan {
  // bands() -> [name], tuneTo(name), lastSlot(), info(decodes) -> { n, countries, far }, onChange(), onEnd(), onGo(name), store
  constructor(cb) { this.cb = cb; this.on = false; this.show = false; this.res = cb.store.get('n-scan', {}); }
  start(now = Date.now() / 1000) { this.todo = this.cb.bands(); if (!this.todo.length) return; Object.assign(this, { on: true, show: true, k: -1, slots: new Map() }); this.next(now); }
  next(now) { if (++this.k < this.todo.length) { this.cb.tuneTo(this.todo[this.k]); this.need = Math.ceil((now - 0.3) / 15) * 15; this.slots.set(this.need, this.todo[this.k]); } else this.until = now + 12; this.cb.onChange(); }
  // several times a second: once the slot is cut out of the audio, the next band can start
  tick(now = Date.now() / 1000) { if (!this.on) return; if (this.k < this.todo.length) { if (this.cb.lastSlot() >= this.need) this.next(now); } else if (!this.slots.size || now > this.until) this.end(); }
  take(r) { const b = this.slots.get(r.slot); if (!b) return ''; this.slots.delete(r.slot); this.res[b] = r.note ? { t: Date.now(), n: null } : { t: Date.now(), ...this.cb.info(r.decodes) }; this.cb.onChange(); return b; }
  end() { if (!this.on) return; this.on = false; if (this.cb.keep()) this.cb.store.set('n-scan', this.res); this.cb.onEnd(); }
  say(now = Date.now() / 1000) { return this.k < this.todo.length ? `Listening on ${nice(this.todo[this.k])}, ${Math.max(1, Math.ceil(this.need + 14 - now + 15 * (this.todo.length - 1 - this.k)))} s left` : 'Evaluating the last band'; }
  short(b) { const r = this.res[b]; return r && r.n !== null && Date.now() - r.t < 3600e3 ? `${r.n} heard` : ''; }
  html() {
    const B = this.cb.bands(), max = Math.max(5, ...B.map(b => (this.res[b] || {}).n || 0));
    return `<div id="scanb"><h2>Where is something going on?</h2>${B.map(b => { const r = this.res[b], now = this.on && this.todo[this.k] === b, min = r ? Math.round((Date.now() - r.t) / 60000) : 0;
      return `<button class="scan" data-sb="${b}"><b>${nice(b)}</b><i><i style="width:${r && r.n ? r.n / max * 100 : 0}%"></i></i><span>${now ? 'Listening' : !r ? 'Not yet' : r.n === null ? 'No sound' : r.n + ' heard'}</span><small>${r && r.n ? `${r.countries} ${r.countries === 1 ? 'country' : 'countries'}, up to ${num(r.far)} km` : r && r.n === 0 ? 'nothing decoded' : ''}${r && min > 2 ? `, ${min < 120 ? min + ' min' : Math.round(min / 60) + ' h'} ago` : ''}</small></button>`; }).join('')}
<p class="dim">One FT8 slot of 15 s per band. Tap a band to go there.</p><button data-sb="">Close</button></div>`;
  }
}
