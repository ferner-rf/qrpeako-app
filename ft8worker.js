// FT8 / FT4 decoding off the page's main thread: one slot (12 kS/s) per message, results back.
// The hash book (calls heard in full, to name <...> calls) lives as long as the worker.
'use strict';
importScripts('ft8.js?v=77670042', 'ft4.js?v=77670042');
const hashes = new FT8.HashBook();
// what earlier slots tell (FT8.Memory): only for pages that name the dial frequency (opt.dial); a new one or the other
// mode starts afresh
let memory = null, place = '';
onmessage = e => {
  const { slot, mode, audio, opt } = e.data;
  if (opt.dial) {
    if (place !== mode + opt.dial) { memory = mode === 'FT4' ? FT4.newMemory() : new FT8.Memory(); place = mode + opt.dial; }
    Object.assign(opt, { memory, slot: Math.round(slot / (mode === 'FT4' ? 7.5 : 15)) });
  }
  const res = (mode === 'FT4' ? FT4 : FT8).decode(audio, Object.assign({}, opt, { hashes }));
  postMessage({ slot, mode, ms: res.ms, candidates: res.candidates,
                decodes: res.map(r => ({ text: r.text, freq: r.freq, dt: r.dt, snr: r.snr })) });
};
