// The Log section: contacts, search, summit / park activation, copy to a file and back.
import { adif, parseAdif, bandName, refsIn, progOf, count, PROGS } from './log.js?v=77670042';
import { country } from './geo.js?v=77670042';
import { WorldMap } from './map.js?v=77670042';
const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), num = (n, a, b) => `${n} ${n === 1 ? a : b}`;
export function saveFile(name, data, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); }

export class Logbook {
  // where(call, grid), dist(w), toast(text), onChange(), store
  constructor(log, cb) { this.log = log; this.cb = cb; this.find = ''; this.undo = null; }
  get remind() { return this.log.unsaved() >= 10; }
  added() { if (navigator.storage && navigator.storage.persist && !this.asked) { this.asked = true; navigator.storage.persist().catch(() => {}); } this.cb.onChange(); }     // asks the browser not to clear the log when space runs out
  view(el) {
    el.innerHTML = `<div class="row"><h1>Log</h1><span id="lsum" class="dim"></span><input id="find" placeholder="Search" aria-label="Search the log"><button id="undo" hidden></button><button id="lmapb" aria-pressed="false">Map</button><button id="lmapp" data-flat hidden>Flat map</button><button id="limp">Import</button><button id="adif">Save a copy</button><input type="file" id="lfile" accept=".adi,.adif,text/plain" hidden></div>
<p id="lwarn" class="note" role="status" hidden></p><div class="card" id="lmapc" style="margin-bottom:12px" hidden><canvas id="lmap" aria-label="Map of the stations in the log"></canvas></div><div class="card" id="act"></div><div class="card" style="margin-top:12px"><table><thead><tr><th>UTC</th><th>Station</th><th>Band</th><th class="hidep">Sent / received</th><th></th></tr></thead><tbody id="lrows"></tbody></table></div>`;
    $('find').value = this.find; $('find').oninput = e => { this.find = e.target.value; this.draw(); };
    $('undo').onclick = () => { const u = this.undo; this.undo = null; u.run(); this.log.save(); this.draw(); this.cb.onChange(); };
    $('adif').onclick = () => { this.log.load(); if (!this.log.qsos.length) return this.cb.toast('The log is empty.'); saveFile(`qrpeako_${this.log.today()}.adi`, adif(this.log.qsos), 'text/plain'); this.log.copied(); this.draw(); this.cb.onChange(); };
    $('lmapp').onclick = () => this.cb.flat(); $('lmapb').onclick = () => { this.showMap = !this.showMap; this.map(); }; $('lmap').onclick = e => { const r = e.target.getBoundingClientRect(), h = this.wm.hit(e.clientX - r.left, e.clientY - r.top); if (h) { this.find = $('find').value = h.call; this.draw(); } else { this.wm.world = !this.wm.world; this.map(); } }; this.wm = new WorldMap($('lmap'));
    $('limp').onclick = () => $('lfile').click();
    $('lfile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) this.import(new Uint8Array(await f.arrayBuffer())); };
    $('lrows').onclick = e => { const t = e.target.dataset.del; if (!t) return; const q = this.log.qsos.find(x => x.t === t && x.call === e.target.dataset.call); this.log.remove(q); this.undo = { name: 'Undo delete', run: () => { this.log.load(); this.log.qsos.push(q); this.log.qsos.sort((a, b) => a.t < b.t ? -1 : 1); } }; this.draw(); this.cb.onChange(); };
    this.draw();
  }
  import(bytes) {
    const { qsos, bad } = parseAdif(bytes); if (!qsos.length) return this.cb.toast('No contacts found in this file. It must be an ADIF file (.adi).');
    const add = this.log.merge(qsos), ids = new Set(add);
    if (add.length) this.undo = { name: 'Undo import', run: () => { this.log.load(); const k = new Set([...ids].map(q => q.t + q.call + q.f)); this.log.qsos = this.log.qsos.filter(q => !k.has(q.t + q.call + q.f)); } };
    this.cb.toast(`${num(add.length, 'contact', 'contacts')} added, ${qsos.length - add.length} already in the log${bad ? `, ${bad} not readable` : ''}.`); this.draw(); this.cb.onChange();
  }
  draw() {
    if (!$('lrows')) return; const log = this.log, C = q => (country(q.call) || {}).name || ''; log.load(); const L = [...log.qsos].reverse(), s = this.find.toLowerCase();
    const F = L.filter(q => [q.call, q.grid, q.note, q.mode, bandName(q.f), C(q), ...(q.myrefs || [])].join(' ').toLowerCase().includes(s)), n = log.unsaved();
    $('lsum').textContent = `${num(L.length, 'contact', 'contacts')}, ${num(new Set(L.map(C).filter(Boolean)).size, 'country', 'countries')}`;
    $('undo').hidden = !this.undo; if (this.undo) $('undo').textContent = this.undo.name;
    $('lwarn').hidden = !n; $('lwarn').textContent = `${num(n, 'contact is', 'contacts are')} only in this browser. Save a copy, it can be imported here or in any other log program.`;
    $('lrows').innerHTML = F.slice(0, 300).map(q => { const w = this.cb.where(q.call, q.grid); return `<tr><td>${esc(q.t.slice(5, 10))} ${q.t.slice(11, 16)}</td><td><b>${esc(q.call)}</b><small>${esc([w.name, q.grid, this.cb.dist(w)].filter(Boolean).join(' · '))}${q.note ? '<br>' + esc(q.note) : ''}${q.myrefs ? '<br>from ' + esc(q.myrefs.join(', ')) : ''}</small></td><td>${esc(bandName(q.f).replace('m', ' m'))}<small>${esc(q.mode)}</small></td><td class="hidep">${esc(q.sent)} / ${esc(q.rcvd)}</td><td><button data-del="${esc(q.t)}" data-call="${esc(q.call)}" aria-label="Delete ${esc(q.call)}">Delete</button></td></tr>`; }).join('')
      || `<tr><td colspan="5">${L.length ? 'No contact found.' : 'No contacts yet. Every mode writes into this one log.'}</td></tr>`;
    if (F.length > 300) $('lrows').innerHTML += `<tr><td colspan="5" class="dim">${F.length - 300} older ones: use the search.</td></tr>`;
    this.hits = F; this.map(); this.drawAct();
  }
  // the contacts of the present search on the map
  map() { if (!$('lmap')) return; $('lmapc').hidden = $('lmapp').hidden = !this.showMap; $('lmapp').setAttribute('aria-pressed', WorldMap.flat); $('lmapb').setAttribute('aria-pressed', !!this.showMap); if (!this.showMap) return; const by = new Map(); for (const q of this.hits) if (!by.has(q.call) || q.grid) by.set(q.call, { call: q.call, grid: q.grid, kind: '' }); this.wm.draw(this.cb.home(), this.cb.pins([...by.values()].slice(0, 3000))); }
  // progress per programme, e.g. 'SOTA 3 of 4'
  progress() { const a = this.log.act(); return [...new Set(this.log.refs.map(progOf))].map(p => ({ p, n: count(a, p), need: PROGS[p].need })); }
  drawAct() {
    const log = this.log, on = log.refs.length, P = this.progress(), a = log.act();
    $('act').innerHTML = !on ? `<h2>On a summit or in a park?</h2><form class="row" id="actf"><input id="actr" placeholder="OE/NO-001 or AT-0001" aria-label="Your reference" autocapitalize="characters" autocomplete="off" spellcheck="false"><button>Start activation</button></form><p class="dim">SOTA, POTA or WWFF, several with a comma. Goes into every contact until you end it.</p>`
      : `<div class="row"><h2 style="flex:1">${esc(log.refs.join(', '))}</h2><button id="actx">End activation</button></div>${P.map(({ p, n, need }) => `<div class="row" style="margin:0"><b>${p}</b><span>${n < need ? `${n} of ${need} contacts` : `valid, ${num(n, 'contact', 'contacts')}`}</span></div><div class="meter"><i style="width:${Math.min(100, n / need * 100)}%"></i></div>`).join('')}
<p class="dim">Contacts of today (UTC). Stations you had here on this band are shown as worked. Check the locator in Setup${this.cb.grid() ? `, now ${esc(this.cb.grid())}` : ''}.</p>${a.length ? '<button id="acts">Save only this activation</button>' : ''}`;
    if (!on) $('actf').onsubmit = e => { e.preventDefault(); const { refs, bad } = refsIn($('actr').value); if (bad.length || !refs.length) return this.cb.toast(`${bad[0] ? `"${bad[0]}" is no reference. ` : ''}They look like OE/NO-001 (SOTA), AT-0001 (POTA) or OEFF-0001 (WWFF).`); log.setRefs(refs); this.draw(); this.cb.onChange(); };
    else { $('actx').onclick = () => { log.setRefs([]); this.draw(); this.cb.onChange(); }; if ($('acts')) $('acts').onclick = () => saveFile(`${log.refs[0].replace('/', '_')}_${log.today()}.adi`, adif(a), 'text/plain'); }
  }
  // earlier contacts with this call, for the voice form
  before(call, f) {
    const c = call.trim().toUpperCase(); if (c.length < 3) return ''; const L = this.log.qsos.filter(q => q.call === c); if (!L.length) return '';
    if (this.log.refs.length && this.log.mark(c, f) === 'worked') return 'Already worked on this band in this activation.';
    const q = L[L.length - 1]; return `Worked ${L.length === 1 ? 'once' : L.length + ' times'}, last ${q.t.slice(0, 10)} on ${bandName(q.f).replace('m', ' m')}${q.note ? `: ${q.note}` : ''}`;
  }
}
