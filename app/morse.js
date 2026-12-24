// CW mode: the decoded text, the station we work, and text to the board's keyer ('cw send <wpm> <text>': the board keys
// itself, appends while it sends, ends 0.6 s after the text). The next message of a contact is on the main button.
import { radio } from './radio.js?v=77670042';
/* global CW */
export const FILTERS = { 500: 500, 250: 250 };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const isCall = w => /^(?:DE|CQ)?(?:[A-Z0-9]{1,3}\/)?(?:[A-Z]{1,2}|\d[A-Z]|[A-Z]\d)\d{1,2}[A-Z]{1,4}(?:\/[A-Z0-9]{1,3})?$/.test(w);
const TEXT = { cq: () => 'CQ CQ DE {MY} {MY} K', answer: () => '{HIS} DE {MY} {MY} K', report: m => `{HIS} DE {MY} UR RST ${m.sent} ${m.sent} BK`, bye: () => '{HIS} DE {MY} TU 73 EE' };
const NAME = { answer: 'Answer', report: 'Report', bye: '73' };
export const clean = t => t.toUpperCase().replace(/[^A-Z0-9.,?/=+\- ]/g, '').replace(/ +/g, ' ').trim();

export class Morse {
  // onSend(), onError(text), allowed(), my() -> own call or '', onLog(his, sent, rcvd), onPitch(Hz), store
  constructor(cb) { Object.assign(this, { cb, dec: null, tx: null, his: '', sent: '599', step: 'answer', lines: [], cur: '', zero: 0, called: false, heard: 0,
    wpm: cb.store.get('n-cwwpm', 18), filter: String(cb.store.get('n-cwfil', '500')) }); if (!FILTERS[this.filter]) this.filter = '500'; }

  /* ---- receive */
  tuned(zero) { this.dec = null; this.flush(); this.lines.push(null); if (zero) this.zero = Date.now() + 20000; this.paint(); }   // another station: a new line
  audio(s, sending) {
    if (sending || this.tx) { this.dec = null; return; }
    if (!this.dec) this.dec = new CW.CwDecoder((c, i) => this.char(c, i.uncertain), { width: FILTERS[this.filter] });
    this.dec.push(Float32Array.from(s, v => v / 32768));
    const i = this.dec.info(), off = i.pitch - 600;
    if (this.zero && Date.now() > this.zero) this.zero = 0;
    if (this.zero && this.dec.marks >= 4 && i.open) {                              // the pitch may still be settling: look again up to the 12th character
      if (Math.abs(off) >= 10) { this.zero = 0; this.shift(off); return; } if (this.dec.marks >= 12) this.zero = 0;
    }
    if (Date.now() - (this.shown || 0) > 200) { this.shown = Date.now(); if (Date.now() - this.heard > 6000) this.flush(); this.live(); }
  }
  shift(off) { const d = this.dec; this.cb.onPitch(off); this.dec = d; d.setPitch(600); const e = this.lines; if (e[e.length - 1] === null) e.pop(); this.live(); }   // the same station, now on 600 Hz
  char(c, weak) { this.heard = Date.now(); if (c === ' ') this.word(); else { this.cur += c; if (weak) this.weak = true; } this.live(); }
  word() { if (!this.cur) return; this.line('rx').words.push({ w: this.cur, weak: this.weak }); this.cur = ''; this.weak = false; this.paint(); }
  flush() { this.word(); const l = this.lines[this.lines.length - 1]; if (l && l.who === 'rx') this.lines.push(null); }
  line(who) {
    let l = this.lines[this.lines.length - 1]; if (l && l.who === who && l.words.length < 60) return l;
    if (l === null) this.lines.pop(); this.lines.push(l = { who, t: new Date().toISOString().slice(11, 16), words: [] }); if (this.lines.length > 200) this.lines.shift(); return l;
  }

  /* ---- transmit */
  label() { const t = this.typed(); return t ? 'Send text' : !this.his ? 'Call CQ' : this.step === 'answer' ? `Answer ${this.his}` : `Send ${NAME[this.step]}`; }
  typed() { const e = document.getElementById('cwt'); return e ? clean(e.value) : ''; }
  go() { const t = this.typed(); if (t) { if (this.send(t)) document.getElementById('cwt').value = ''; } else this.say(this.his ? this.step : 'cq'); }
  say(k) {
    const my = this.cb.my(); if (!my) return; if (k !== 'cq' && !this.his) return this.cb.onError('Tap the call of the station first, or type it.');
    if (!this.send(TEXT[k](this).replace(/\{MY\}/g, my).replace(/\{HIS\}/g, this.his))) return;
    if (k === 'cq') { this.called = true; this.step = 'report'; } else this.step = { answer: 'report', report: 'bye', bye: 'bye' }[k];
    this.paintHead();
  }
  send(text) {
    const t = clean(text); if (!t || !this.cb.allowed() || this.tx && this.tx.wait) return false;
    if (radio.transmitting && !this.tx) { this.cb.onError('Stop the running transmission first.'); return false; }
    if (this.dec) this.cur += this.dec.tail().trim();
    this.word(); this.line('tx').words.push(...t.split(' ').map(w => ({ w }))); const more = !!this.tx, go = () => radio.cmd(`cw send ${this.wpm} ${more ? ' ' : ''}${t}`);
    this.tx = { text: this.tx ? `${this.tx.text} ${t}` : t, at: Date.now(), seen: !!(this.tx && this.tx.seen) }; const x = this.tx;
    if (more || !this.cb.before) go(); else { x.wait = true; this.cb.before().then(ok => { x.wait = false; if (this.tx !== x) return; if (ok && !x.stopped) { x.at = Date.now(); go(); } else this.reset(); }); }
    this.paint(); this.cb.onSend(); return true;
  }
  stop() { radio.cmd('cw stop'); if (this.tx) this.tx.stopped = Date.now(); }
  refused() { this.reset(); }                                                    // the reason is shown by the caller
  reset() { this.tx = null; this.dec = null; this.cb.onSend(); }
  status(s) {
    const x = this.tx; if (s.txState) { x.seen = true; if (x.stopped && Date.now() - x.stopped > 700) { x.stopped = Date.now(); radio.cmd('tx off'); } return; }
    if (!x.seen && Date.now() - x.at < 2000) return;
    if (x.seen && s.txReason > 1) this.cb.onError('The radio stopped transmitting.'); this.tx = null; this.dec = null; this.lines.push(null); this.cb.onSend();
  }

  /* ---- panel */
  pick(c) { this.his = c; if (!this.called) this.step = 'answer'; this.called = false; this.paintHead(); this.cb.onSend(); }
  panel(box) {
    if (box.querySelector('#cwbox')) return this.paintHead();
    box.innerHTML = `<div id="cwbox"><div id="cwinfo" class="dim" role="status"></div><div id="cwlog" role="log" aria-label="Decoded text"></div>
<div class="row"><input id="cwhis" placeholder="Call" aria-label="Call of the station" autocapitalize="characters" autocomplete="off" spellcheck="false"><input id="cwr" aria-label="Report you send" inputmode="numeric" maxlength="3"><button id="cwadd">Add to log</button></div>
<div class="steps">${Object.keys(NAME).map(k => `<button data-cw="${k}">${NAME[k]}</button>`).join('')}</div>
<div class="row"><input id="cwt" placeholder="Own text" aria-label="Text to send" autocapitalize="characters" autocomplete="off" spellcheck="false" enterkeyhint="send"></div>
<div class="row"><label>Speed <select id="cww">${[10, 12, 14, 16, 18, 20, 22, 25, 28, 32].map(w => `<option value="${w}">${w} wpm</option>`).join('')}</select></label><label>Filter <select id="cwf"><option value="500">500 Hz</option><option value="250">250 Hz</option></select></label><button id="cwclr">Clear</button></div></div>`;
    const $ = i => box.querySelector('#' + i); $('cww').value = this.wpm; $('cwf').value = this.filter; $('cwr').value = this.sent;
    $('cwhis').onchange = e => this.pick(clean(e.target.value).replace(/ /g, '')); $('cwr').onchange = e => { this.sent = clean(e.target.value) || '599'; e.target.value = this.sent; };
    $('cww').onchange = e => { this.wpm = +e.target.value; this.cb.store.set('n-cwwpm', this.wpm); };
    $('cwf').onchange = e => { this.filter = e.target.value; this.cb.store.set('n-cwfil', this.filter); radio.cmd(`filter ${this.filter}`, true); this.dec = null; this.cb.onFilter && this.cb.onFilter(); };
    $('cwt').oninput = () => this.cb.onSend(); $('cwt').onkeydown = e => { if (e.key === 'Enter' && this.typed()) { e.preventDefault(); this.go(); } };
    $('cwclr').onclick = () => { this.lines = []; this.cur = ''; this.paint(); };
    $('cwadd').onclick = () => { if (!this.his) return this.cb.onError('Tap the call of the station first, or type it.'); this.cb.onLog(this.his, this.sent, '599'); this.his = ''; this.step = 'answer'; this.paintHead(); this.cb.onSend(); };
    box.querySelector('.steps').onclick = e => { const k = e.target.dataset.cw; if (k) this.say(k); };
    $('cwlog').onclick = e => { const c = e.target.dataset.call; if (c) this.pick(c); };
    this.paint(); this.paintHead();
  }
  paintHead() {
    const h = document.getElementById('cwhis'); if (!h) return; if (document.activeElement !== h) h.value = this.his;
    document.querySelectorAll('[data-cw]').forEach(b => { b.className = this.his && b.dataset.cw === this.step ? 'now' : ''; b.disabled = !this.his; });
  }
  paint() {                                                                      // whole words only: a call to tap stays in place
    const e = document.getElementById('cwlog'); if (!e) return; const end = e.scrollHeight - e.scrollTop - e.clientHeight < 60, my = radio.myCall;
    const last = this.lines[this.lines.length - 1], now = ' <span id="cwcur"></span><span id="cwtail" class="dim"></span>';
    e.innerHTML = this.lines.filter(Boolean).map(l => `<p class="${l.who}"><small>${l.t}${l.who === 'tx' ? ' sent' : ''}</small> ${l.words.map(({ w, weak }) => l.who === 'rx' && isCall(w) && w !== my ? `<button data-call="${esc(w.replace(/^(?:DE|CQ)(?=.{4})/, ''))}">${esc(w)}</button>` : weak ? `<span class="dim">${esc(w)}</span>` : esc(w)).join(' ')}${l === last && l.who === 'rx' ? now : ''}</p>`).join('') + (last && last.who === 'rx' ? '' : `<p class="rx">${now}</p>`);
    this.live(); if (end) e.scrollTop = e.scrollHeight;
  }
  live() {
    const c = document.getElementById('cwcur'); if (!c) return; const i = this.dec && this.dec.info(), e = document.getElementById('cwlog'), end = e.scrollHeight - e.scrollTop - e.clientHeight < 60;
    c.textContent = this.cur; document.getElementById('cwtail').textContent = i ? i.tail : ''; if (end) e.scrollTop = e.scrollHeight;
    document.getElementById('cwinfo').textContent = this.tx ? 'Sending' : !radio.link ? 'Connect the radio or start the demo.' : i && i.open && Date.now() - this.heard < 8000 ? `${i.wpm} wpm, ${i.snrDb} dB${Math.abs(i.pitch - 600) >= 30 ? `, ${Math.abs(i.pitch - 600)} Hz ${i.pitch > 600 ? 'above' : 'below'}` : ''}` : 'Listening. Tap a signal in the spectrum.';
  }
}
