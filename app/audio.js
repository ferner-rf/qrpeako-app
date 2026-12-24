// Sound: the board's receive audio to the speaker, the microphone to the board. Both over the WebUSB stream.
import { radio } from './radio.js?v=77670042';
import { T_AUDIO_TX } from './proto.js?v=77670042';
import { RX_WORKLET, TX_WORKLET } from './worklets.js?v=77670042';
import { Cleaner } from './clean.js?v=77670042';
const BOARD_RE = /qrpeako|pid\.codes test pid|1209:0001/i;
const module = async (ctx, src) => { const u = URL.createObjectURL(new Blob([src], { type: 'application/javascript' })); await ctx.audioWorklet.addModule(u); URL.revokeObjectURL(u); };

export const player = {
  ctx: null, node: null, gain: null, volume: 1, muted: false, hold: false, sink: '', clean: new Cleaner(), next: -1,
  get on() { return !!this.ctx; },
  async start() {
    if (this.ctx) return;
    const ctx = this.ctx = new AudioContext({ latencyHint: 'interactive' });
    try {
      await module(ctx, RX_WORKLET);
      this.node = new AudioWorkletNode(ctx, 'qrpeako-rx', { numberOfInputs: 0, outputChannelCount: [1], processorOptions: { fsIn: 12000, targetMs: 100, cutoff: 5000 } });
      this.gain = ctx.createGain(); this.node.connect(this.gain); this.gain.connect(ctx.destination); this.apply();
      await this.setSink(this.sink); if (ctx.state === 'suspended') await ctx.resume();
    } catch (e) { this.stop(); throw e; }
  },
  stop() { if (this.ctx) this.ctx.close(); this.ctx = this.node = this.gain = null; },
  push({ first, s }) {
    if (!this.node) return; if (first !== this.next) this.clean.reset(); this.next = first + s.length >>> 0;
    this.node.port.postMessage({ first, s: this.clean.on ? this.clean.process(s) : s.slice() });
  },
  apply() { if (this.gain) this.gain.gain.setTargetAtTime(this.muted || this.hold || radio.transmitting ? 0 : this.volume, this.ctx.currentTime, 0.01); },
  async setSink(id) { this.sink = id; if (this.ctx && this.ctx.setSinkId) await this.ctx.setSinkId(id || ''); },
};

export const mic = {
  ctx: null, node: null, stream: null, gate: null, gainNode: null, an: null, idx: 0, adj: 0, lvl: -1, sending: false, gain: 1, deviceId: '',
  async start() {                                          // one permission request; the chain then stays open
    if (this.ctx) return;
    const ctx = this.ctx = new AudioContext({ latencyHint: 'interactive' });
    const open = id => navigator.mediaDevices.getUserMedia({ audio: { ...(id ? { deviceId: { exact: id } } : {}), channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    try {
      this.stream = await open(this.deviceId);
      if (!this.deviceId) {                                // never the board's own receive audio as the microphone
        const ds = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput'), def = ds.find(d => d.deviceId === 'default');
        const groups = ds.filter(d => BOARD_RE.test(d.label)).map(d => d.groupId), board = d => BOARD_RE.test(d.label) || (d.groupId && groups.includes(d.groupId));
        if (def && board(def)) {
          this.stream.getTracks().forEach(t => t.stop());
          const other = ds.find(d => !['default', 'communications'].includes(d.deviceId) && !board(d));
          if (!other) throw new Error('The only microphone is the radio itself. Connect another one.');
          this.stream = await open(other.deviceId);
        }
      }
      const src = ctx.createMediaStreamSource(this.stream), hp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 250, Q: 0.7 }), lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2800, Q: 0.7 });
      const comp = new DynamicsCompressorNode(ctx, { threshold: -30, knee: 6, ratio: 4, attack: 0.005, release: 0.15 });
      this.gainNode = ctx.createGain(); this.gainNode.gain.value = this.gain; this.an = ctx.createAnalyser(); this.an.fftSize = 1024;
      this.gate = ctx.createGain(); this.gate.gain.value = 0;
      if (ctx.setSinkId) { try { await ctx.setSinkId({ type: 'none' }); } catch (e) { /* the muted gain below is enough */ } }
      await module(ctx, TX_WORKLET);
      this.node = new AudioWorkletNode(ctx, 'qrpeako-tx', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
      this.node.port.onmessage = e => this.chunk(e.data);
      const mute = ctx.createGain(); mute.gain.value = 0;
      [src, hp, lp, comp, this.gainNode, this.gate, this.node, mute, ctx.destination].reduce((a, b) => (a.connect(b), b)); this.gainNode.connect(this.an);
      if (ctx.state === 'suspended') await ctx.resume();
      await radio.cmd('stream txaudio on', true);
    } catch (e) { this.stop(); throw e; }
  },
  stop() { this.send(false); if (this.stream) this.stream.getTracks().forEach(t => t.stop()); if (this.ctx) this.ctx.close(); this.ctx = this.node = this.stream = this.gate = this.an = null; },
  setGain(g) { this.gain = g; if (this.gainNode && this.ctx) this.gainNode.gain.setTargetAtTime(g, this.ctx.currentTime, 0.01); },
  send(on) { this.sending = on; if (!this.node) return; this.gate.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.005); this.node.port.postMessage({ on }); },
  chunk(s) {
    if (this.tap) return this.tap(s.slice());               // recording: nothing goes to the board
    if (!this.sending) return;
    const pl = new Uint8Array(8 + 2 * s.length), v = new DataView(pl.buffer);
    v.setUint32(0, this.idx >>> 0, true); v.setUint16(4, s.length, true); for (let i = 0; i < s.length; i++) v.setInt16(8 + 2 * i, s[i], true);
    this.idx += s.length; radio.send(T_AUDIO_TX, pl).catch(() => {});
  },
  rate(st) {                                               // follow the board's crystal: hold its ring at 720 samples
    if (!this.node || st.appLevel === undefined) return;
    if (st.txState === 2 && st.txApp) { this.lvl = this.lvl < 0 ? st.appLevel : this.lvl + 0.2 * (st.appLevel - this.lvl); this.adj = Math.max(-0.002, Math.min(0.002, 0.02 * (this.lvl - 720) / 720)); this.node.port.postMessage({ adj: this.adj }); }
    else this.lvl = -1;
  },
  level() { if (!this.an) return 0; const b = new Float32Array(1024); this.an.getFloatTimeDomainData(b); let s = 0; for (const x of b) s += x * x; return Math.max(0, Math.min(1, (10 * Math.log10(s / 1024 + 1e-12) + 60) / 60)); },
};
