// Recorded CQ call for voice: record once, send it with pauses to listen. Talking or tuning ends the repetition.
import { radio } from './radio.js?v=77670042';
import { mic } from './audio.js?v=77670042';
import { T_AUDIO_TX } from './proto.js?v=77670042';
const RATE = 12000, MAX = 15 * RATE, PAD = 2400;       // 0.2 s of silence before and after: the board drops what arrives before its modulator runs
export const pack = s => { const u = new Uint8Array(s.buffer, s.byteOffset, s.byteLength); let t = ''; for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(t); };
export const unpack = t => { const b = atob(t), u = new Uint8Array(b.length & ~1); for (let i = 0; i < u.length; i++) u[i] = b.charCodeAt(i); return new Int16Array(u.buffer); };
// without the silence before and after the words (20 ms pieces, 25 dB below the loudest), 0.1 s kept on both sides
export function trim(s) {
  const n = 240, L = []; for (let i = 0; i + n <= s.length; i += n) { let e = 0; for (let k = 0; k < n; k++) e += s[i + k] ** 2; L.push(Math.sqrt(e / n)); }
  const lim = Math.max(60, Math.max(0, ...L) * 0.056), a = L.findIndex(v => v > lim); if (a < 0) return new Int16Array(0); let z = L.length - 1; while (L[z] <= lim) z--; return s.slice(Math.max(0, a * n - 1200), Math.min(s.length, (z + 1) * n + 1200));
}
export class VoiceCq {
  // allowed(), key() -> promise, true: the transmission starts, unkey(), onChange(), onError(text), store
  constructor(cb) { this.cb = cb; this.clip = null; this.state = ''; this.gap = cb.store.get('n-vcqgap', 5); const t = cb.store.get('n-vcq', ''); if (t) try { this.clip = unpack(t); } catch (e) { this.clip = null; } }
  get sending() { return this.state === 'send'; }
  set(s) { this.state = s; this.cb.onChange(); }
  async record() {
    if (this.state === 'rec') return this.recorded(); this.stop();
    try { if (!mic.ctx) await mic.start(); } catch (e) { return this.cb.onError(e.name === 'NotAllowedError' ? 'The microphone is not allowed. Allow it for this page in the browser.' : 'Microphone: ' + e.message); }
    this.rec = []; this.n = 0; mic.tap = s => { this.rec.push(s); this.n += s.length; if (this.n >= MAX) this.recorded(); }; mic.send(true); this.set('rec');
  }
  recorded() {
    mic.tap = null; mic.send(false); const s = new Int16Array(this.n); let o = 0; for (const c of this.rec) { s.set(c, o); o += c.length; } this.rec = null; const c = trim(s);
    if (c.length < RATE) { this.set(''); return this.cb.onError('Nothing recorded. Speak for at least a second.'); } this.clip = c; this.cb.store.set('n-vcq', pack(c)); this.set('');
  }
  start() { if (!this.clip || this.state === 'rec') return; this.left = this.gap ? 10 : 1; this.call(); }
  async call() {
    if (!this.cb.allowed()) return this.stop(); this.left--; this.i = 0; this.out = new Int16Array(this.clip.length + 2 * PAD); this.out.set(this.clip, PAD); this.set('send'); radio.cmd('stream txaudio on', true); if (!await this.cb.key()) { if (this.state === 'send') this.set(''); return; } if (this.state !== 'send') return; this.at = performance.now(); this.pump(); clearInterval(this.timer); this.timer = setInterval(() => this.pump(), 10);
  }
  pump() {
    const t = performance.now() - this.at, due = Math.min(this.out.length, t * 12 + Math.min(700, Math.max(0, (t - 200) * 6)));     // once it runs, 700 more in its ring of 2048
    while (this.i < due) { const s = this.out.subarray(this.i, this.i + 144), p = new Uint8Array(8 + 2 * s.length), v = new DataView(p.buffer); v.setUint32(0, mic.idx >>> 0, true); v.setUint16(4, s.length, true); for (let k = 0; k < s.length; k++) v.setInt16(8 + 2 * k, s[k], true); mic.idx += s.length; this.i += s.length; radio.send(T_AUDIO_TX, p).catch(() => {}); }
    if (this.i >= this.out.length) { clearInterval(this.timer); this.cb.unkey(); if (this.left > 0) { this.next = Date.now() + this.gap * 1000; this.set('wait'); } else this.set(''); }
  }
  tick() { if (this.state === 'wait' && Date.now() >= this.next && !radio.transmitting) this.call(); }
  stop() { const s = this.state; if (!s) return; clearInterval(this.timer); if (s === 'rec') { mic.tap = null; mic.send(false); } this.state = ''; if (s === 'send') this.cb.unkey(); this.cb.onChange(); }
  html() { const s = this.state, len = this.clip ? (this.clip.length / RATE).toFixed(1) : 0; return `<h2>Recorded CQ</h2><p class="dim">${s === 'rec' ? 'Recording. Say your call, then tap Done (15 s at most).' : s === 'send' ? 'Sending the recorded call.' : s === 'wait' ? `Listening, ${this.left} ${this.left === 1 ? 'call' : 'calls'} to go. Talk to answer.` : this.clip ? `${len} s recorded on this device.` : 'Record your CQ once. The app sends it with pauses in between.'}</p>
<div class="row"><button data-vq="rec" ${s === 'send' ? 'disabled' : ''}>${s === 'rec' ? 'Done' : this.clip ? 'Record again' : 'Record'}</button>${this.clip && s !== 'rec' ? s === 'send' || s === 'wait' ? '<button data-vq="stop">Stop calling</button>' : '<button data-vq="play">Listen</button><button data-vq="go" class="txb">Send CQ</button>' : ''}</div>
${this.clip && !s ? `<div class="row"><label for="vgap">Pause to listen</label><select id="vgap">${[[0, 'once only'], [3, '3 s'], [5, '5 s'], [8, '8 s']].map(([v, t]) => `<option value="${v}" ${v === this.gap ? 'selected' : ''}>${t}</option>`).join('')}</select></div>` : ''}`; }
  view(el) {
    const h = this.html(); if (el.dataset.h === h) return; el.dataset.h = h; el.innerHTML = h; el.onchange = e => { if (e.target.id === 'vgap') { this.gap = +e.target.value; this.cb.store.set('n-vcqgap', this.gap); } };
    el.onclick = async e => { const v = e.target.dataset.vq; if (v === 'rec') this.record(); else if (v === 'go') this.start(); else if (v === 'stop') this.stop(); else if (v === 'play') { const c = new AudioContext(), b = c.createBuffer(1, this.clip.length, RATE), n = c.createBufferSource(); b.getChannelData(0).set(Float32Array.from(this.clip, x => x / 32768)); n.buffer = b; n.connect(c.destination); n.onended = () => c.close(); n.start(); } };
  }
}
