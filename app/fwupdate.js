// Firmware update of the radio (docs/usb-protocol.md "Firmware update"): reads the UF2 file, sends it into the partition
// that is not running and waits until the new firmware has confirmed itself. The board decides; every failure before
// that leaves the old firmware running.
import { T_FW_DATA } from './proto.js?v=77670042';
const CHUNK = 512, SECTOR = 4096, FAMILY = 0xe48bff59, XIP = 0x10000000;

// { image, version, board }: board from the image text (undefined if it is not readable, e.g. encrypted)
export function parseUf2(buf) {
  const v = new DataView(buf), parts = []; let at = 0;
  if (!buf.byteLength || buf.byteLength % 512) throw new Error('This is not a firmware file for the radio.');
  for (let o = 0; o < buf.byteLength; o += 512) {
    if (v.getUint32(o, true) !== 0x0a324655 || v.getUint32(o + 4, true) !== 0x9e5d5157) throw new Error('This is not a firmware file for the radio.');
    if (v.getUint32(o + 28, true) !== FAMILY) continue;
    const n = v.getUint32(o + 16, true);
    if (n > 476 || v.getUint32(o + 12, true) !== XIP + at) throw new Error('This firmware file is damaged.');
    parts.push(new Uint8Array(buf, o + 32, n)); at += n;
  }
  if (at < SECTOR) throw new Error('This is not a firmware file for the radio.');
  const image = new Uint8Array(at); let p = 0; for (const x of parts) { image.set(x, p); p += x.length; }
  const board = new TextDecoder('latin1').decode(image).match(/qrpeako_rev0(\d)/);
  return { image, version: version(image), board: board ? +board[1] : undefined };
}
// version item (0x48) of the last metadata block: minor and major number
function version(image) {
  const v = new DataView(image.buffer);
  for (let o = (image.length & ~3) - 4; o >= 0; o -= 4) {
    if (v.getUint32(o, true) !== 0xffffded3) continue;
    for (let i = o + 4; i + 8 <= image.length;) {
      const type = image[i] & 0x7f, words = image[i] & 0x80 ? v.getUint16(i + 1, true) : image[i + 1];
      if (type === 0x48) return `${v.getUint16(i + 6, true)}.${v.getUint16(i + 4, true)}`;
      if (type === 0x7f || !words) break;
      i += 4 * words;
    }
    break;
  }
  return '';
}
export function parseFw(text) {
  const m = text.match(/^fw: version (\S+) build (\S+) board (\d+) partition (\S+) (trial|confirmed)( no-update)?/m);
  return m && { version: m[1], build: m[2], board: +m[3], part: m[4], trial: m[5] === 'trial', can: !m[6] };
}

export class FwUpdate {
  // radio: { cmd(line, quiet), send(type, bytes), link, transmitting }; change() after every step
  constructor(radio, change, wait = {}) { Object.assign(this, { radio, change, info: null, busy: false, share: 0, msg: '', waiting: [], t: { ack: 3000, quiet: 200, back: 30000, poll: 1000, ...wait } }); }
  // text and answers from the board; true: the text belongs to the update
  text(t) {
    if (!/^fw: /.test(t)) return false;
    const i = parseFw(t); if (i) this.info = i;
    this.give('text', t); if (!this.busy) this.change();
    return true;
  }
  ack(p) { this.give('ack', { next: new DataView(p.buffer, p.byteOffset, p.byteLength).getUint32(0, true), err: p[4] }); }
  give(kind, x) { const i = this.waiting.findIndex(w => w.kind === kind); if (i >= 0) this.waiting.splice(i, 1)[0].ok(x); }
  next(kind, ms) {
    return new Promise(ok => { const w = { kind, ok: x => { clearTimeout(t); ok(x); } }, t = setTimeout(() => { this.waiting = this.waiting.filter(y => y !== w); ok(null); }, ms); this.waiting.push(w); });
  }
  async ask(line, ms = 3000) { const r = this.next('text', ms); await this.radio.cmd(line, true); return await r || ''; }
  say(msg, share = this.share) { this.msg = msg; this.share = share; this.change(); }

  async run(file) {          // file: result of parseUf2; resolves to true when the new firmware runs and is confirmed
    if (this.busy) return false;
    this.busy = true; this.share = 0;
    try { await this.steps(file); return true; } catch (e) { this.say(e.message); return false; } finally { this.busy = false; this.change(); }
  }
  async steps({ image, board }) {
    const link = this.radio.link, was = parseFw(await this.ask('fw')), here = () => { if (this.radio.link !== link) throw new Error('The connection was lost. The radio keeps its firmware.'); };
    if (!was || !was.can) throw new Error('This radio cannot be updated from the app.');
    if (board !== undefined && board !== was.board) throw new Error(`This file is for board revision 0.${board}, the radio has 0.${was.board}.`);
    if (this.radio.transmitting) throw new Error('Not while transmitting.');
    const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', image))].map(b => b.toString(16).padStart(2, '0')).join('');
    const refused = t => new Error('The radio refused the update' + (t.match(/refused: (.+)/) ? ': ' + t.match(/refused: (.+)/)[1] : '') + '.');
    let r = await this.ask(`fw begin ${image.length} ${sha}`); if (!/^fw: ok/.test(r)) throw refused(r);
    let at = 0, tries = 0;
    while (at < image.length) {
      here();
      const end = Math.min((Math.floor(at / SECTOR) + 1) * SECTOR, image.length), first = this.next('ack', this.t.ack);
      for (let o = at; o < end; o += CHUNK) {
        const part = image.subarray(o, Math.min(o + CHUNK, end)), f = new Uint8Array(4 + part.length);
        new DataView(f.buffer).setUint32(0, o, true); f.set(part, 4); await this.radio.send(T_FW_DATA, f);
      }
      let a = await first; here();
      if (a && a.err) throw refused(await this.ask('fw commit'));
      if (a && a.next === end) { at = end; tries = 0; this.say('Sending the firmware', at / image.length); continue; }
      if (++tries > 5) throw new Error('The radio does not answer. It keeps its firmware.');
      for (let n; (n = await this.next('ack', this.t.quiet));) a = n;        // a frame was lost: the board names the place
      if (a && !a.err && a.next <= image.length) at = a.next;
    }
    r = await this.ask('fw commit', 5000); if (!/^fw: ok/.test(r)) throw refused(r);
    this.say('The radio restarts', 1);
    const until = Date.now() + this.t.back; let now = null;
    while (Date.now() < until) {
      await new Promise(ok => setTimeout(ok, this.t.poll));
      if (!this.radio.link || (this.radio.link === link && !link.stays)) continue;
      now = parseFw(await this.ask('fw', 1000)); if (!now) continue;
      if (now.part === was.part) throw new Error('The radio did not accept the new firmware and runs the old one.');
      if (!now.trial) { this.info = now; this.say(`Firmware ${now.version} is installed.`); return; }
      this.say('The new firmware checks itself');
    }
    throw new Error(now ? 'The new firmware did not confirm itself. Restart the radio to go back to the old one.' : 'The radio did not come back. Unplug it and plug it in again.');
  }
}
