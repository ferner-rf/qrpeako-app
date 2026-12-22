// Map seen from the own station (azimuthal equidistant): direction and distance of every station are true. Works offline.
import { land, border } from './world.js?v=4d5759a';
const R = 6371, D = Math.PI / 180, HALF = Math.PI * R;
// [lat, lon] -> [km to the east, km to the north] on the map around me
export function project(me, p) {
  const a = me[0] * D, b = p[0] * D, dl = (p[1] - me[1]) * D, c = Math.acos(Math.max(-1, Math.min(1, Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(dl))));
  const az = Math.atan2(Math.sin(dl) * Math.cos(b), Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(dl)); return [R * c * Math.sin(az), R * c * Math.cos(az)];
}
export function inside(poly, [la, lo]) { let r = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [y1, x1] = poly[i], [y2, x2] = poly[j]; if ((y1 > la) !== (y2 > la) && lo < (x2 - x1) * (la - y1) / (y2 - y1) + x1) r = !r; } return r; }
export class WorldMap {
  constructor(cv) { this.cv = cv; this.world = false; this.hits = []; }
  center(me) { const k = String(me); if (this.k === k) return; this.k = k; const anti = [-me[0], me[1] > 0 ? me[1] - 180 : me[1] + 180]; this.land = land.map(p => ({ p: p.map(q => project(me, q)), anti: inside(p, anti) })); this.lines = border.map(p => p.map(q => project(me, q))); }
  // list: [{ ll, name, kind: '' | 'new' | 'old', about }]
  draw(me, list) {
    const cv = this.cv, dpr = devicePixelRatio || 1, W = cv.width = cv.clientWidth * dpr, H = cv.height = cv.clientHeight * dpr, g = cv.getContext('2d'); if (!W || !H) return; this.center(me);
    const far = Math.max(1200, ...list.map(s => Math.hypot(...project(me, s.ll)))), rad = this.world ? HALF : Math.min(HALF, far * 1.12), k = (Math.min(W, H) / 2 - 6 * dpr) / rad, X = p => W / 2 + p[0] * k, Y = p => H / 2 - p[1] * k;
    g.fillStyle = '#091624'; g.fillRect(0, 0, W, H); g.save(); g.beginPath(); g.arc(W / 2, H / 2, HALF * k, 0, 7); g.clip(); g.fillStyle = '#0f2a42'; g.fillRect(0, 0, W, H);
    const path = (p, close) => { p.forEach((q, i) => i ? g.lineTo(X(q), Y(q)) : g.moveTo(X(q), Y(q))); if (close) g.closePath(); };
    g.fillStyle = '#35546f'; for (const { p, anti } of this.land) { g.beginPath(); path(p, true); if (anti) { g.moveTo(W / 2 + HALF * k, H / 2); g.arc(W / 2, H / 2, HALF * k, 0, 7); } g.fill('evenodd'); }
    g.strokeStyle = '#1c3a55'; g.lineWidth = dpr; g.beginPath(); this.lines.forEach(p => path(p)); g.stroke();
    const step = rad > 12000 ? 5000 : rad > 5000 ? 2000 : rad > 2200 ? 1000 : 500; g.strokeStyle = '#6cc5f255'; g.fillStyle = '#b4c5d3'; g.font = `${12 * dpr}px system-ui,sans-serif`; g.textAlign = 'center';
    for (let r = step; r < Math.hypot(W, H) / 2 / k && r < HALF; r += step) { g.beginPath(); g.arc(W / 2, H / 2, r * k, 0, 7); g.stroke(); const y = H / 2 + r * k - 4 * dpr; if (y < H - 4) g.fillText(`${r.toLocaleString('en').replace(/,/g, ' ')} km`, W / 2, y); }
    g.restore(); g.fillStyle = '#fff'; g.beginPath(); g.arc(W / 2, H / 2, 4 * dpr, 0, 7); g.fill();
    const boxes = [[W / 2 - 40 * dpr, H - 20 * dpr, 80 * dpr, 20 * dpr]]; this.hits = [];
    const O = { new: 0, '': 1, old: 2 }, S = [...list].sort((a, b) => O[a.kind] - O[b.kind]).map(s => { const p = project(me, s.ll); return { s, x: X(p), y: Y(p) }; });
    for (const { s, x, y } of [...S].reverse()) { g.beginPath(); g.arc(x, y, (s.kind === 'new' ? 5.5 : 4) * dpr, 0, 7); g.fillStyle = s.kind === 'old' ? '#8199ab' : s.kind === 'new' ? '#ffc078' : '#6cc5f2'; g.fill(); g.strokeStyle = '#091624'; g.stroke(); this.hits.push({ s, x: x / dpr, y: y / dpr }); }
    g.font = `${12 * dpr}px system-ui,sans-serif`; g.textAlign = 'left';
    for (const { s, x, y } of S) { const w = g.measureText(s.name).width + 4 * dpr, h = 15 * dpr, at = [[x + 7 * dpr, y - h / 2], [x - w - 6 * dpr, y - h / 2], [x - w / 2, y - h - 6 * dpr], [x - w / 2, y + 6 * dpr]].find(([a, b]) => a > 0 && b > 0 && a + w < W && b + h < H && boxes.every(([p, q, u, v]) => a > p + u || a + w < p || b > q + v || b + h < q));
      if (!at) continue; boxes.push([...at, w, h]); g.fillStyle = '#091624b0'; g.fillRect(at[0], at[1], w, h); g.fillStyle = s.kind === 'new' ? '#ffc078' : '#fff'; g.fillText(s.name, at[0] + 2 * dpr, at[1] + 11.5 * dpr); }
    this.labels = boxes.length - 1;
  }
  hit(x, y) { let b = null, d = 24; for (const h of this.hits) { const e = Math.hypot(h.x - x, h.y - y); if (e <= d) { d = e; b = h.s; } } return b; }
}
