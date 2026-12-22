// FT8 / FT4 decoding off the page's main thread: one slot (12 kS/s) per message, results back.
// The hash book (calls heard in full, to name <...> calls) lives as long as the worker.
'use strict';
importScripts('ft8.js?v=cfa2d37', 'ft4.js?v=cfa2d37');
const hashes = new FT8.HashBook();
// what earlier FT8 slots tell (FT8.Memory): only for pages that name the dial frequency (opt.dial); a new one starts afresh
let memory = null, dial = null;
onmessage = e => {
  const { slot, mode, audio, opt } = e.data;
  if (mode === 'FT8' && opt.dial) {
    if (!memory || opt.dial !== dial) { memory = new FT8.Memory(); dial = opt.dial; }
    Object.assign(opt, { memory, slot: Math.round(slot / 15) });
  }
  const res = (mode === 'FT4' ? FT4 : FT8).decode(audio, Object.assign({}, opt, { hashes }));
  postMessage({ slot, mode, ms: res.ms, candidates: res.candidates,
                decodes: res.map(r => ({ text: r.text, freq: r.freq, dt: r.dt, snr: r.snr })) });
};
