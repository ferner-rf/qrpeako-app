// The board behind one object: link (WebUSB or demo), last status and spectrum, capabilities. The UI only listens.
import * as P from './proto.js?v=77670042';
import { startDemo } from './demo.js?v=77670042';

export const store = {
  get(k, d) { try { const v = localStorage.getItem('qrpeako-' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('qrpeako-' + k, JSON.stringify(v)); } catch (e) {} },
};
// Rev 0.1 with firmware that does not know 'caps'
const CAPS_OLD = { board: 1, dry: false, old: true, bands: [{ n: 3, name: '40m', lo: 7e6, hi: 7.2e6 }, { n: 2, name: '20m', lo: 14e6, hi: 14.35e6 },
  { n: 1, name: '10m', lo: 28e6, hi: 29.7e6 }] };
const enc = new TextEncoder(), dec = new TextDecoder(), subs = {};

export const radio = {
  link: null, status: null, spec: null, caps: CAPS_OLD, wanted: 14074000, name: '',
  on(ev, f) { (subs[ev] = subs[ev] || []).push(f); },
  emit(ev, x) { (subs[ev] || []).forEach(f => f(x)); },
  async cmd(line, quiet = false) {
    if (!this.link) return;
    if (!quiet) this.emit('log', '> ' + line);
    try { await this.link.send(P.T_CMD, enc.encode(line)); } catch (e) { this.emit('log', 'USB: ' + e.message); }
  },
  send(type, bytes) { return this.link ? this.link.send(type, bytes) : Promise.resolve(); },
  get transmitting() { return !!this.status && this.status.txState !== 0 && this.status.txState !== undefined; },
  band(f = this.wanted) { return this.caps.bands.find(b => f >= b.lo && f <= b.hi); },
};
const parser = new P.FrameParser((type, flags, p) => {
  if (type === P.T_SPECTRUM) { radio.spec = P.parseSpectrum(p); radio.emit('spectrum', radio.spec); }
  else if (type === P.T_STATUS) { radio.status = P.parseStatus(p); radio.emit('status', radio.status); }
  else if (type === P.T_AUDIO) {
    const v = new DataView(p.buffer, p.byteOffset, p.byteLength), n = v.getUint16(4, true);
    radio.emit('audio', { first: v.getUint32(0, true), s: new Int16Array(p.buffer.slice(p.byteOffset + 8, p.byteOffset + 8 + 2 * n)) });
  } else if (type === P.T_FW_ACK) radio.emit('fwack', p);
  else if (type === P.T_TEXT) {
    const t = dec.decode(p), c = P.parseCaps(t);
    if (c) { radio.caps = c; radio.emit('caps', c); }
    const st = t.match(/^station: call (\S+) grid (\S+) power ([\d.]+) ft8hz (\d+)(?: xtal ([+-]?[\d.]+))?(?: at ([-\d.]+) C)?/m);
    if (st) radio.emit('station', { call: st[1] === '-' ? '' : st[1], grid: st[2] === '-' ? '' : st[2], power: +st[3], xtal: st[5] && +st[5], xtalC: st[6] && +st[6] });
    radio.emit('text', t);
  }
});

function lost(why) { radio.link = null; radio.status = null; radio.emit('link', why); }
function begin(link, name) {
  Object.assign(radio, { link, name, caps: CAPS_OLD, status: null, spec: null });
  radio.emit('link', '');
  radio.cmd('stream on', true); radio.cmd('caps', true); radio.cmd('station', true); radio.cmd('fw', true); radio.cmd('stream audio on', true);
  if (link.kind === 'usb') {                              // the crystal follows this computer's USB clock, as in the old app
    const xr = store.get('xtalref', null);
    if (xr !== null) radio.cmd(`xtal ref ${xr >= 0 ? '+' : ''}${Number(xr).toFixed(3)}`, true);
    else setTimeout(() => { if (radio.link === link) radio.cmd('xtal ref now', true); }, 3000);
  }
}
export async function connect(given) {
  if (!navigator.usb) throw new Error('This browser has no WebUSB. Use Chrome or Edge.');
  const dev = given || await navigator.usb.requestDevice({ filters: [{ vendorId: P.VID, productId: P.PID }] });
  await dev.open();
  if (!dev.configuration) await dev.selectConfiguration(1);
  // the vendor interface has class 0xFF (number 7 in USB profile "headset", 4 in "app")
  const itf = dev.configuration.interfaces.find(i => i.alternates.some(a => a.interfaceClass === 0xFF));
  if (!itf) throw new Error('This device has no QRPeako app interface.');
  await dev.claimInterface(itf.interfaceNumber);
  const ep = d => itf.alternate.endpoints.find(e => e.direction === d).endpointNumber, epIn = ep('in'), epOut = ep('out');
  const link = { kind: 'usb', dev, open: true, send: (type, bytes) => dev.transferOut(epOut, P.encodeFrame(type, bytes)),
                 close: async () => { link.open = false; try { await dev.close(); } catch (e) {} } };
  (async () => {
    while (link.open) {
      try {
        const r = await dev.transferIn(epIn, 4096);
        if (r.data && r.data.byteLength) parser.push(new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength));
      } catch (e) { if (link.open && radio.link === link) lost('Connection lost: ' + e.message); link.open = false; }
    }
  })();
  begin(link, dev.productName || 'QRPeako');
}
export function demo() { begin(startDemo((type, bytes) => parser.push(P.encodeFrame(type, bytes))), 'Demo'); }
export async function disconnect() { const l = radio.link; lost(''); if (l) await l.close(); }
if (typeof navigator !== 'undefined' && navigator.usb) {
  navigator.usb.addEventListener('disconnect', e => { if (radio.link && radio.link.dev === e.device) { radio.link.open = false; lost('The radio was unplugged.'); } });
  navigator.usb.addEventListener('connect', e => { if (!radio.link && e.device.vendorId === P.VID && e.device.productId === P.PID) connect(e.device).catch(x => radio.emit('log', x.message)); });
}
export async function autoconnect() {
  if (!navigator.usb) return;
  const d = (await navigator.usb.getDevices()).find(x => x.vendorId === P.VID && x.productId === P.PID);
  if (d && !radio.link) await connect(d);
}
