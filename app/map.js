// Map of the stations: flat, or seen from the own station (azimuthal equidistant: direction and distance of every station are true). Works offline.
import { land, border } from './world.js?v=77670042';
const R = 6371, D = Math.PI / 180, HALF = Math.PI * R;
// [lat, lon] -> [km to the east, km to the north] on the map around me
export function project(me, p) {
  const a = me[0] * D, b = p[0] * D, dl = (p[1] - me[1]) * D, c = Math.acos(Math.max(-1, Math.min(1, Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(dl))));
  const az = Math.atan2(Math.sin(dl) * Math.cos(b), Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(dl)); return [R * c * Math.sin(az), R * c * Math.cos(az)];
}
export function inside(poly, [la, lo]) { let r = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [y1, x1] = poly[i], [y2, x2] = poly[j]; if ((y1 > la) !== (y2 > la) && lo < (x2 - x1) * (la - y1) / (y2 - y1) + x1) r = !r; } return r; }
// stations heard, kept per mode and band for KEEP seconds after their last signal: FT8 / FT4 stations send every other slot, WSPR beacons every 10 min or so
export const KEEP = { FT8: 300, FT4: 300, WSPR: 1800 };
export class Heard {
  constructor() { this.all = new Map(); }
  clear() { this.all.clear(); }
  // L: [[call, grid, snr]]
  add(mode, band, L, now = Date.now()) {
    for (const [call, grid, snr] of L) if (call) { const k = `${mode} ${band} ${call}`, o = this.all.get(k); this.all.set(k, { call, mode, band, snr, grid: grid || (o && o.grid) || '', t: now }); }
    for (const [k, v] of this.all) if (now - v.t >= KEEP[v.mode] * 1000) this.all.delete(k);
  }
  // age: 0 = just heard .. 1 = about to leave the map
  list(mode, band, now = Date.now()) { return [...this.all.values()].filter(h => h.mode === mode && h.band === band).map(h => ({ ...h, age: Math.max(0, now - h.t) / KEEP[mode] / 1000 })).filter(h => h.age < 1); }
}
// flat map (Miller cylindrical), the own longitude in the middle: [radians east of me, up]
export const flat = (me, [la, lo]) => { const d = lo - me[1]; return [(d - 360 * Math.round(d / 360)) * D, miller(la)]; };
const miller = la => 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * la * D)), TURN = 2 * Math.PI, TOP = miller(90);
const DARK = '#091624', SEA = '#0f2a42', LAND = '#35546f', BORDER = '#1c3a55';
export class WorldMap {
  static flat = true;                // the same choice for all maps: flat, or seen from the own station
  constructor(cv) { this.cv = cv; this.world = false; this.hits = []; }
  center(me) { const k = String(me); if (this.k === k) return; this.k = k; const anti = [-me[0], me[1] > 0 ? me[1] - 180 : me[1] + 180]; this.land = land.map(p => ({ p: p.map(q => project(me, q)), anti: inside(p, anti) })); this.lines = border.map(p => p.map(q => project(me, q))); }
  centerFlat(me) { if (this.kf === me[1]) return; this.kf = me[1]; const f = p => p.map(([la, lo]) => [(lo - me[1]) * D, miller(la)]); this.flatLand = land.map(f); this.flatLines = border.map(f); }
  // list: [{ ll, name, kind: '' | 'new' | 'old', age: 0..1 (older = fainter) }]; title: text in the corner
  draw(me, list, title = '') {
    const cv = this.cv, dpr = devicePixelRatio || 1, W = cv.width = cv.clientWidth * dpr, H = cv.height = cv.clientHeight * dpr, g = cv.getContext('2d'); if (!W || !H) return;
    g.fillStyle = DARK; g.fillRect(0, 0, W, H); g.font = `${12 * dpr}px system-ui,sans-serif`; g.save();
    const at = WorldMap.flat ? this.drawFlat(g, W, H, dpr, me, list) : this.drawRound(g, W, H, dpr, me, list); g.restore();
    const [hx, hy] = at(me); g.fillStyle = '#fff'; g.beginPath(); g.arc(hx, hy, 4 * dpr, 0, 7); g.fill();
    this.stations(g, W, H, dpr, list.map(s => { const [x, y] = at(s.ll); return { s, x, y }; }), title);
  }
  // both draw the ground and return the function [lat, lon] -> [x, y] on the canvas
  drawFlat(g, W, H, dpr, me, list) {
    this.centerFlat(me); const P = [me, ...list.map(s => s.ll)].map(p => flat(me, p)), xs = P.map(p => p[0]), ys = P.map(p => p[1]), m = 26 * dpr, half = 0.35, world = this.world || !list.length;
    let x0 = Math.min(-half, ...xs), x1 = Math.max(half, ...xs), y0 = Math.min(P[0][1] - half, ...ys), y1 = Math.max(P[0][1] + half, ...ys);
    if (world) { x0 = -Math.PI; x1 = Math.PI; y0 = Math.min(y0, miller(-58)); y1 = Math.max(y1, miller(80)); }
    const k = world ? Math.min(W / (x1 - x0), H / (y1 - y0)) : Math.max(W / TURN, Math.min((W - 2 * m) / (x1 - x0), (H - 2 * m) / (y1 - y0))), mid = (a, b, v, lim) => v >= lim ? 0 : Math.max(-lim + v, Math.min(lim - v, (a + b) / 2));
    const cx = mid(x0, x1, W / 2 / k, Math.PI), cy = mid(y0, y1, H / 2 / k, TOP), X = x => W / 2 + (x - cx) * k, Y = y => H / 2 - (y - cy) * k;
    g.beginPath(); g.rect(X(-Math.PI), Y(TOP), TURN * k, 2 * TOP * k); g.clip(); g.fillStyle = SEA; g.fillRect(0, 0, W, H);
    const turns = [-TURN, 0, TURN].filter(o => X(o + Math.PI - me[1] * D) > 0 && X(o - Math.PI - me[1] * D) < W), path = (p, o) => p.forEach((q, i) => i ? g.lineTo(X(q[0] + o), Y(q[1])) : g.moveTo(X(q[0] + o), Y(q[1])));
    g.strokeStyle = '#6cc5f222'; g.lineWidth = dpr; g.beginPath(); for (let l = -180; l <= 360; l += 30) for (const o of [-TURN, 0]) { const x = X((l - me[1]) * D + o); g.moveTo(x, 0); g.lineTo(x, H); } for (let l = -60; l <= 60; l += 30) { g.moveTo(0, Y(miller(l))); g.lineTo(W, Y(miller(l))); } g.stroke();
    g.fillStyle = LAND; for (const p of this.flatLand) for (const o of turns) { g.beginPath(); path(p, o); g.closePath(); g.fill('evenodd'); }
    g.strokeStyle = BORDER; g.beginPath(); for (const p of this.flatLines) for (const o of turns) path(p, o); g.stroke();
    return ll => { const [x, y] = flat(me, ll); return [X(x), Y(y)]; };
  }
  drawRound(g, W, H, dpr, me, list) {
    this.center(me);
    const far = Math.max(1200, ...list.map(s => Math.hypot(...project(me, s.ll)))), rad = this.world ? HALF : Math.min(HALF, far * 1.12), k = (Math.min(W, H) / 2 - 6 * dpr) / rad, X = p => W / 2 + p[0] * k, Y = p => H / 2 - p[1] * k;
    g.beginPath(); g.arc(W / 2, H / 2, HALF * k, 0, 7); g.clip(); g.fillStyle = SEA; g.fillRect(0, 0, W, H);
    const path = (p, close) => { p.forEach((q, i) => i ? g.lineTo(X(q), Y(q)) : g.moveTo(X(q), Y(q))); if (close) g.closePath(); };
    g.fillStyle = LAND; for (const { p, anti } of this.land) { g.beginPath(); path(p, true); if (anti) { g.moveTo(W / 2 + HALF * k, H / 2); g.arc(W / 2, H / 2, HALF * k, 0, 7); } g.fill('evenodd'); }
    g.strokeStyle = BORDER; g.lineWidth = dpr; g.beginPath(); this.lines.forEach(p => path(p)); g.stroke();
    const step = rad > 12000 ? 5000 : rad > 5000 ? 2000 : rad > 2200 ? 1000 : 500; g.strokeStyle = '#6cc5f255'; g.fillStyle = '#b4c5d3'; g.textAlign = 'center';
    for (let r = step; r < Math.hypot(W, H) / 2 / k && r < HALF; r += step) { g.beginPath(); g.arc(W / 2, H / 2, r * k, 0, 7); g.stroke(); const y = H / 2 + r * k - 4 * dpr; if (y < H - 4) g.fillText(`${r.toLocaleString('en').replace(/,/g, ' ')} km`, W / 2, y); }
    return ll => { const p = project(me, ll); return [X(p), Y(p)]; };
  }
  stations(g, W, H, dpr, L, title) {
    const boxes = WorldMap.flat ? [] : [[W / 2 - 40 * dpr, H - 20 * dpr, 80 * dpr, 20 * dpr]], faint = s => 1 - 0.65 * (s.age || 0); this.hits = []; this.title = title;
    if (title) { g.textAlign = 'left'; const w = g.measureText(title).width + 12 * dpr; g.fillStyle = '#091624b0'; g.fillRect(0, 0, w, 20 * dpr); g.fillStyle = '#b4c5d3'; g.fillText(title, 6 * dpr, 14 * dpr); boxes.push([0, 0, w, 20 * dpr]); }
    const fixed = boxes.length;
    const O = { new: 0, '': 1, old: 2 }, S = L.sort((a, b) => O[a.s.kind] - O[b.s.kind]);
    for (const { s, x, y } of [...S].reverse()) { g.globalAlpha = faint(s); g.beginPath(); g.arc(x, y, (s.kind === 'new' ? 5.5 : 4) * dpr, 0, 7); g.fillStyle = s.kind === 'old' ? '#8199ab' : s.kind === 'new' ? '#ffc078' : '#6cc5f2'; g.fill(); g.strokeStyle = '#091624'; g.stroke(); this.hits.push({ s, x: x / dpr, y: y / dpr }); }
    g.textAlign = 'left'; g.lineWidth = dpr;
    for (const { s, x, y } of S) { const w = g.measureText(s.name).width + 4 * dpr, h = 15 * dpr, at = [[x + 7 * dpr, y - h / 2], [x - w - 6 * dpr, y - h / 2], [x - w / 2, y - h - 6 * dpr], [x - w / 2, y + 6 * dpr]].find(([a, b]) => a > 0 && b > 0 && a + w < W && b + h < H && boxes.every(([p, q, u, v]) => a > p + u || a + w < p || b > q + v || b + h < q));
      if (!at) continue; boxes.push([...at, w, h]); g.globalAlpha = faint(s); g.fillStyle = '#091624b0'; g.fillRect(at[0], at[1], w, h); g.fillStyle = s.kind === 'new' ? '#ffc078' : '#fff'; g.fillText(s.name, at[0] + 2 * dpr, at[1] + 11.5 * dpr); }
    g.globalAlpha = 1; this.labels = boxes.length - fixed;
  }
  hit(x, y) { let b = null, d = 24; for (const h of this.hits) { const e = Math.hypot(h.x - x, h.y - y); if (e <= d) { d = e; b = h.s; } } return b; }
}
