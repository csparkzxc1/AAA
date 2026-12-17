// Small-town life: decoration only, nothing here changes the rules.
// Smoke, laundry, school yards, markets, bikes, tractors, bin lorries, emergency vehicles, wind in the trees and fields,
// petals, pets, ducks, traffic lights, level crossings, shop signs, building sites, stop moods and opening-day confetti.
const TOWN = { ready: false, forest: [], grass: [], smoke: [], wash: [], signs: [], schools: [], markets: [], pets: [], ducks: [], sig: [], xing: [], sites: [],
  emotes: [], confetti: [], sigT: 0, emT: 40, siteT: 0, lines: -1 };

/** called for every sampled pixel of the coarse tiles: remember where the woods and the grass are */
function townGreen(r, g, b, x, y) {
  if (g > r + 22 && g > b + 18) {
    if (g < 135) { if (TOWN.forest.length < 7000 && Math.random() < 0.5) TOWN.forest.push({ x, y, p: Math.random() * 6.28 }); }
    else if (g > 180 && TOWN.grass.length < 7000 && Math.random() < 0.6) TOWN.grass.push({ x, y, p: Math.random() * 6.28 });
  }
}
/** the top of a building as drawn (its own pixels straight above its base point) */
function roofOf(d) {
  if (d._rf !== undefined) return d._rf;
  if (!bmap) return null;
  const S = bmap.s, v = d.i + 1, i = d.x * S | 0, j = d.y * S | 0; let top = -1, n = 0;
  if (i < 0 || i >= bmap.w) return d._rf = null;
  for (let q = Math.min(bmap.h - 1, j + 30); q > j - 220 && q >= 0; q--) if (bmap.id[q * bmap.w + i] === v) { top = q; n++; }
  return d._rf = n >= 3 ? { x: d.x, y: (top + 1.5) / S, n } : null;
}
const townClear = (x, y, r, roads) => { if (!WMASK || offMap(x, y) || wet(x, y)) return false;
  for (let a = 0; a < 6.28; a += 1.05) if (bldAt(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.5)) return false;
  return !bldAt(x, y) && (roads || !sim.snap(x, y, r * 0.8)); };
function townSpot(x, y, r0, r1, seed, rad, roads) {      // open ground near a point, the same one every time
  for (let k = 0; k < 60; k++) { const a = h1(seed + k * 1.7) * 6.28, r = r0 + (r1 - r0) * h1(seed * 3.1 + k * 0.7), px = x + Math.cos(a) * r, py = y + Math.sin(a) * r * 0.5; if (townClear(px, py, rad, roads)) return { x: px, y: py }; }
  return null;
}
function segHit(ax, ay, bx, by, cx, cy, dx, dy) {       // where two segments cross: [fraction along a-b, fraction along c-d] or null
  const r = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx); if (Math.abs(r) < 1e-9) return null;
  const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / r, u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / r;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
}
function townInit() {
  const L2 = proj.tiles.levels[2];
  if (TOWN.ready || !sim || !sim.all || !bmap || !WMASK || WMASK.ready < L2.nx * L2.ny || !trains) return TOWN.ready;
  TOWN.ready = true;
  for (const d of sim.all) { if (!d.vis) continue; const h = h1(d.i * 1.31 + 7);
    if (d.k === 'h') { if (h < 0.2) TOWN.smoke.push(d); else if (h > 0.3 && h < 0.36) TOWN.wash.push(d); }
    else if (d.k === 'i' && d.w0 >= 1) { d._big = 1; TOWN.smoke.push(d); }
    else if ((d.k === 'c' && d.floors <= 12 && h < 0.6) || (d.k === 'x' && d.floors <= 5 && h < 0.3)) TOWN.signs.push(d); }
  // schools and markets come from the demand points the rules already made
  for (const d of sim.demand) {
    if (d.prof === 'sch') { const y = townSpot(d.x, d.y, 8, 110, d.x * 0.01 + 1, 10, true); if (y) TOWN.schools.push({ d, x: y.x, y: y.y, h: h1(d.x) }); }
    else if (d.prof === 'shop' || (d.t === 'h' && /시장|마켓|market/i.test(d.name || ''))) { const st = []; for (let j = 0; j < 6; j++) { const s = townSpot(d.x, d.y, 12, 70, d.x * 0.013 + j * 9.1, 5, true); if (s && !st.some(o => Math.hypot(o.x - s.x, o.y - s.y) < 10)) st.push(s); }
      if (st.length >= 2) TOWN.markets.push({ d, st }); } }
  TOWN.markets = TOWN.markets.slice(0, 40);
  for (let k = 0; k < TOWN.grass.length && TOWN.pets.length < 60; k += 37) { const g = TOWN.grass[k]; if (!bldAt(g.x, g.y)) TOWN.pets.push({ x: g.x, y: g.y, p: h1(k) * 50, c: ['#8a5a2a', '#f4f4f0', '#2b2b33', '#e88a2c', '#b4b4bc'][k % 5], cat: k % 3 === 0 }); }
  for (let k = 0; k < WATER.length && TOWN.ducks.length < 40; k += 11) { const w = WATER[k]; if (wet(w.x, w.y) && !openWater(w.x, w.y, 70) && !bldAt(w.x, w.y) && !TOWN.ducks.some(o => Math.hypot(o.x - w.x, o.y - w.y) < 90)) TOWN.ducks.push({ x: w.x, y: w.y, p: h1(k) * 40 }); }
  // traffic lights where three or more main roads meet
  sim.nodes.forEach((n, ni) => { const arms = n.adj.filter(e => e.major && !e.tun && !e.hw && e.len > 25); if (arms.length < 3 || TOWN.sig.some(s => Math.hypot(s.x - n.x, s.y - n.y) < 34)) return;
    const S = { x: n.x, y: n.y, ph: h1(ni) * 18, arms: [] }; let ref = null;
    for (const e of arms) { const atA = sim.nodes[e.a] === n, m = e.x.length, i0 = atA ? 0 : m - 1, i1 = atA ? 1 : m - 2;
      const a = Math.atan2((e.fy[i1] - e.fy[i0]) * sim.my, (e.fx[i1] - e.fx[i0]) * sim.mx); if (ref === null) ref = a;
      const axis = Math.abs(Math.cos(a - ref)) > 0.707 ? 0 : 1, dx = e.x[i1] - e.x[i0], dy = e.y[i1] - e.y[i0], l = Math.hypot(dx, dy) || 1, far = Math.min(l * 0.9, 13 / sim.mx);
      const arm = { S, axis, x: n.x + dx / l * far - dy / l * 7, y: n.y + dy / l * far + dx / l * 3.5 }; S.arms.push(arm); (e.sg || (e.sg = {}))[atA ? 'a' : 'b'] = arm; }
    if (new Set(S.arms.map(a => a.axis)).size > 1) TOWN.sig.push(S); else for (const e of arms) e.sg = undefined; });
  // level crossings: where a road meets a line that trains use
  const used = new Set(trains.map(t => t.r)), X = [];
  for (const r of used) { const P = r.P; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of P) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    for (const e of sim.edges) { if (e.tun || e.hw || e.x1 < x0 || e.x0 > x1 || e.y1 < y0 || e.y0 > y1) continue;
      for (let k = 1; k < e.x.length; k++) for (let q = 1; q < P.length; q++) { if (P[q].t || P[q - 1].t) continue; const h = segHit(e.x[k - 1], e.y[k - 1], e.x[k], e.y[k], P[q - 1].x, P[q - 1].y, P[q].x, P[q].y); if (!h) continue;
        const x = e.x[k - 1] + (e.x[k] - e.x[k - 1]) * h[0], y = e.y[k - 1] + (e.y[k] - e.y[k - 1]) * h[0]; if (bldAt(x, y) || X.some(o => Math.hypot(o.x - x, o.y - y) < 60)) continue;
        const rl = Math.hypot(P[q].x - P[q - 1].x, P[q].y - P[q - 1].y) || 1, el = Math.hypot(e.x[k] - e.x[k - 1], e.y[k] - e.y[k - 1]) || 1;
        X.push({ x, y, e, d: e.cm[k - 1] + (e.cm[k] - e.cm[k - 1]) * h[0], r, dr: P[q - 1].d + (P[q].d - P[q - 1].d) * h[1], ux: (P[q].x - P[q - 1].x) / rl, uy: (P[q].y - P[q - 1].y) / rl, vx: (e.x[k] - e.x[k - 1]) / el, vy: (e.y[k] - e.y[k - 1]) / el, major: e.major, shut: 0, a: 0 }); } } }
  X.sort((a, b) => (a.major ? 1 : 0) - (b.major ? 1 : 0)); TOWN.xing = X.slice(0, 14);
  for (const x of TOWN.xing) (x.e.xg || (x.e.xg = [])).push(x);
  // two standing building sites beside the busiest places
  const hubs = sim.demand.filter(d => d.t === 'h' && !d.prof).sort((a, b) => b.w - a.w).slice(0, 2);
  hubs.forEach((d, k) => { const s = townSpot(d.x, d.y, 50, 190, d.x * 0.02 + k, 18); if (s) TOWN.sites.push({ x: s.x, y: s.y, h: h1(d.x + k), fixed: 1 }); });
  return true;
}
/** once a frame: clocks, emergency traffic, crossing gates, sites that follow the stops, moods at the stops */
function townTick(real, dt) {
  if (!townInit()) return;
  TOWN.sigT += dt; const now = performance.now() / 1000;
  for (const x of TOWN.xing) { let shut = 0; for (const t of trains) if (t.r === x.r && t.wait <= 0) { const lo = Math.min(t.d, t.d - t.dir * t.len) - 230, hi = Math.max(t.d, t.d - t.dir * t.len) + 230; if (x.dr > lo && x.dr < hi) shut = 1; }
    x.shut = shut; x.a += ((shut ? 1 : 0) - x.a) * Math.min(1, real * 4); }
  // an ambulance, a fire engine or a police car now and then
  if (dt && cam.z >= CAR.MINZ && (TOWN.emT -= dt) <= 0) { TOWN.emT = 45 + Math.random() * 60;
    const x0 = cam.x, y0 = cam.y, x1 = cam.x + W / cam.z, y1 = cam.y + H / cam.z, near = sim.edges.filter(e => e.major && !e.tun && !e.hw && e.x1 > x0 && e.x0 < x1 && e.y1 > y0 && e.y0 < y1 && e.len > 40);
    if (near.length) { const e = near[Math.random() * near.length | 0], kind = ['amb', 'fire', 'pol'][Math.random() * 3 | 0], c = { e, d: Math.random() * e.len, dir: Math.random() < 0.5 ? 1 : -1, sp: 185, kind, col: { amb: '#f4f4f0', fire: '#c03a2c', pol: '#28589f' }[kind] }; carPlace(c); cars.push(c); } }
  // a busy stop draws a building site, then a new shop
  if ((TOWN.siteT -= real) <= 0) { TOWN.siteT = 1.5;
    for (const s of sim.stops) { const heat = s.heat || 0; if (heat < 0.25) continue; let site = TOWN.sites.find(o => o.stop === s.id);
      if (!site) { const p = townSpot(s.x, s.y, 36, 120, s.x * 0.017 + s.id, 16); if (!p) { s.heat >= 0 && TOWN.sites.push({ stop: s.id, none: 1 }); continue; } TOWN.sites.push(site = { stop: s.id, x: p.x, y: p.y, h: h1(s.x + s.id) }); }
      if (!site.none && heat >= 0.55 && !site.built) { site.built = now; } }
    for (let i = TOWN.sites.length - 1; i >= 0; i--) { const o = TOWN.sites[i]; if (o.stop !== undefined && !sim.stops.some(s => s.id === o.stop)) TOWN.sites.splice(i, 1); }
    if (TOWN.lines < 0) TOWN.lines = sim.lines.length;
    if (sim.lines.length > TOWN.lines) { const l = sim.lines[sim.lines.length - 1], s = l && sim.stopOf(l.stops[0]); if (s) for (let k = 0; k < 90; k++) TOWN.confetti.push({ x: s.x + (Math.random() - 0.5) * 30, y: s.y - 60 - Math.random() * 40, vx: (Math.random() - 0.5) * 70, vy: -40 - Math.random() * 90, t: now, c: ['#ff3b30', '#f4d840', '#5bc8ff', '#ff7ad1', '#7ef05a', '#ffffff'][k % 6] }); }
    TOWN.lines = sim.lines.length; }
  // a tune when people get on
  for (const b of sim.buses) { if (b._ti !== undefined && b._ti !== b.idx && b.dwell > 0) { const st = sim.stopOf(b.line.stops[b.idx]); if (st && (st._tw || 0) > st.waiting) TOWN.emotes.push({ x: st.x + 10, y: st.y - 34, t: now, ch: '♪' }); } b._ti = b.idx; }
  for (const s of sim.stops) s._tw = s.waiting;
  while (TOWN.emotes.length > 40) TOWN.emotes.shift();
}
/** what a newly spawned car is; false = try another road */
function townKind(c, e) {
  if (!TOWN.ready) return true;
  const h = sim.hour, meal = (h > 11.3 && h < 13.5) || (h > 17.8 && h < 20.5), n = k => cars.filter(o => o.kind === k).length;
  if (!e.major && h > 5 && h < 7.3 && n('bin') < 2 && Math.random() < 0.3) { c.kind = 'bin'; c.sp = 30; c.col = '#3c9a4a'; return true; }
  if (!e.major && h > 7 && h < 18.5 && n('trac') < 3) { if (e._rur === undefined) { let k = 0; const mx = (e.x0 + e.x1) / 2, my = (e.y0 + e.y1) / 2; for (let a = 0; a < 6.28; a += 0.79) for (const r of [30, 60]) if (bldAt(mx + Math.cos(a) * r, my + Math.sin(a) * r * 0.5)) k++; e._rur = k === 0 && e.len > 50 && !wet(mx, my + 20) ? 1 : 0; }
    if (e._rur && Math.random() < 0.6) { c.kind = 'trac'; c.sp = 20; c.col = ['#c03a2c', '#3c9a4a', '#2e5fae'][Math.random() * 3 | 0]; return true; } }
  if (Math.random() < (meal ? 0.22 : 0.1)) { if (e.major && Math.random() < 0.55) return false; c.kind = 'bike'; c.sp = 85 + Math.random() * 40; c.col = PED.COLS[Math.random() * PED.COLS.length | 0]; c.box = Math.random() < (meal ? 0.8 : 0.4) ? ['#c03a2c', '#f4f4f0', '#2b2b33', '#f4d840'][Math.random() * 4 | 0] : null; }
  return true;
}
/** 0 if this car must wait (red light, shut crossing, bin lorry loading), else 1 */
function townHold(c, dt) {
  if (c.kind === 'bin') { c.pt = (c.pt || 0) + dt; if (c.pt % 5 > 3.2) return 0; }
  const e = c.e;
  if (e.sg) { const arm = c.dir > 0 ? e.sg.b : e.sg.a, rem = c.dir > 0 ? e.len - c.d : c.d; if (arm && rem > 9 && rem < 17 && sigState(arm) !== 2) return 0; }
  if (e.xg) for (const x of e.xg) { if (!x.shut) continue; const gap = (x.d - c.d) * c.dir; if (gap > 5 && gap < 14) return 0; }
  return 1;
}
const sigState = arm => { const p = (TOWN.sigT + arm.S.ph) % 18, g = p < 8 ? 0 : p < 9 ? -1 : p < 17 ? 1 : -2; return g === arm.axis ? 2 : (g === -1 && arm.axis === 0) || (g === -2 && arm.axis === 1) ? 1 : 0; };   // 2 green, 1 amber, 0 red
/** the vehicles that are not ordinary cars */
function townCar(c) {
  const S = CAR.S, x = Math.round(c.x), y = Math.round(c.y), now = performance.now() / 1000;
  let dx = Math.cos(c.ang) / sim.mx, dy = Math.sin(c.ang) / sim.my; const dn = Math.hypot(dx, dy) || 1; dx /= dn; dy /= dn;
  if (c.kind === 'bike') { ctx.fillStyle = '#15151c'; ctx.fillRect(x - 2, y - 2, 4, 2); ctx.fillRect(Math.round(x + dx * 2) - 1, y - 1, 2, 1);
    ctx.fillStyle = c.col; ctx.fillRect(x - 1, y - 5, 2, 3); ctx.fillStyle = '#0c0c10'; ctx.fillRect(x - 1, y - 7, 2, 2);
    if (c.box) { ctx.fillStyle = '#15151c'; ctx.fillRect(Math.round(x - dx * 3) - 2, y - 6, 4, 4); ctx.fillStyle = c.box; ctx.fillRect(Math.round(x - dx * 3) - 1, y - 5, 2, 2); } return; }
  if (c.kind === 'trac') { const bx = Math.round(x - dx * 3), fx = Math.round(x + dx * 3);
    ctx.fillStyle = '#15151c'; ctx.fillRect(x - 5, y - 8, 10, 8); ctx.fillStyle = c.col; ctx.fillRect(x - 4, y - 5, 8, 3); ctx.fillStyle = '#f4f4f0'; ctx.fillRect(bx - 2, y - 8, 4, 3);
    ctx.fillStyle = '#2b2b33'; ctx.fillRect(bx - 2, y - 3, 4, 4); ctx.fillRect(fx - 1, y - 2, 2, 3); ctx.fillStyle = '#8e8e9a'; ctx.fillRect(bx - 1, y - 2, 2, 2);
    if (Math.floor(now * 3 + c.sp) % 2) { ctx.fillStyle = 'rgba(214,206,186,.7)'; ctx.fillRect(Math.round(x - dx * 8) - 1, y - 2, 3, 2); } return; }
  ctx.save(); ctx.translate(x, y - 2); const k = c.kind === 'bin' || c.kind === 'fire' ? 1.3 : 1.1; ctx.scale(k, k); ctx.drawImage(carSprite(c.col, c.ang), -S / 2, -S / 2); ctx.restore();
  if (c.kind === 'bin') { if (Math.floor(now * 3) % 2) { ctx.fillStyle = '#f4b028'; ctx.fillRect(x - 1, y - 9, 2, 2); } return; }
  if (c.kind === 'amb') { ctx.fillStyle = '#c03a2c'; ctx.fillRect(x - 1, y - 6, 2, 1); }
  const f = Math.floor(now * 6) % 2; ctx.fillStyle = f ? '#ff3b30' : '#3a8bff'; ctx.fillRect(x - 2, y - 9, 2, 2); ctx.fillStyle = f ? '#3a8bff' : '#ff3b30'; ctx.fillRect(x, y - 9, 2, 2);
  ctx.globalAlpha = 0.3; ctx.fillStyle = f ? '#ff3b30' : '#3a8bff'; ctx.beginPath(); ctx.arc(x, y - 8, 9, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
}
function crane(x, y, h, now) {
  const H = 52, a = now * 0.22 + h * 6.28, jx = Math.cos(a), jy = Math.sin(a) * 0.45;
  ctx.fillStyle = '#15151c'; ctx.fillRect(x - 2, y - H, 4, H); ctx.fillStyle = '#f4c430'; ctx.fillRect(x - 1, y - H, 2, H); ctx.fillStyle = '#15151c'; for (let q = 4; q < H; q += 6) ctx.fillRect(x - 1, y - q, 2, 1);
  for (let s = -12; s <= 34; s += 2) { ctx.fillStyle = s < 0 ? '#6c6c78' : (s >> 1) % 4 ? '#f4c430' : '#15151c'; ctx.fillRect(Math.round(x + jx * s) - 1, Math.round(y - H + jy * s) - 1, 2, 2); }
  ctx.fillStyle = '#6c6c78'; ctx.fillRect(Math.round(x - jx * 12) - 2, Math.round(y - H - jy * 12), 4, 4);
  const hx = Math.round(x + jx * 22), hy = Math.round(y - H + jy * 22), drop = 14 + Math.sin(now * 0.5 + h * 9) * 8; ctx.fillStyle = '#15151c'; ctx.fillRect(hx, hy, 1, drop); ctx.fillStyle = '#8a5a2a'; ctx.fillRect(hx - 2, hy + drop, 5, 3);
  ctx.fillStyle = '#c03a2c'; ctx.fillRect(x - 1, y - H - 3, 2, 2);
}
/** things on the ground and on the roofs: drawn before the night falls over them */
function drawTownGround(vis, px) {
  if (!TOWN.ready) return;
  const now = performance.now() / 1000, wx = sim.weather, hr = sim.hour, N = nightOf(hr), day = 1 - N.dark, wetW = wx === 'rain' || wx === 'snow', z = cam.z, pkk = pk();
  ctx.imageSmoothingEnabled = false; ctx.setLineDash([]);
  // wind runs through the woods and over the grass and the paddies
  if (z >= 0.28 && day > 0.2) { const sp = wetW ? 1.5 : 0.8, skip = z < 0.5 ? 2 : 1;
    ctx.fillStyle = '#6fb04e'; for (let i = 0; i < TOWN.forest.length; i += skip) { const p = TOWN.forest[i]; if (!vis(p.x, p.y, 6)) continue; const w = Math.sin(p.x * 0.006 + p.y * 0.004 - now * sp + Math.sin(p.p) * 0.6); if (w < 0.72) continue; ctx.globalAlpha = (w - 0.72) * 3 * day; ctx.fillRect(p.x + 1, p.y - 1, 3, 2); }
    ctx.fillStyle = '#d4f29c'; for (let i = 0; i < TOWN.grass.length; i += skip) { const p = TOWN.grass[i]; if (!vis(p.x, p.y, 6)) continue; const w = Math.sin(p.x * 0.009 - p.y * 0.005 - now * sp * 1.4 + Math.sin(p.p) * 0.5); if (w < 0.8) continue; ctx.globalAlpha = (w - 0.8) * 4 * day; ctx.fillRect(p.x, p.y, 4, 1); }
    ctx.globalAlpha = 1; }
  // ducks on the ponds and streams
  if (z >= 0.8 && day > 0.4) for (const d of TOWN.ducks) { if (!vis(d.x, d.y, 30)) continue; for (let k = 0; k < 3; k++) { const x = Math.round(d.x + Math.sin(now * 0.13 + d.p + k * 2) * 12 + k * 5), y = Math.round(d.y + Math.cos(now * 0.1 + d.p + k) * 4 + k * 2); if (!wet(x, y)) continue;
      ctx.fillStyle = 'rgba(234,246,255,.7)'; ctx.fillRect(x - 4, y + 1, 2, 1); ctx.fillRect(x + 3, y + 1, 2, 1);
      ctx.fillStyle = k ? '#f4f4f0' : '#8a5a2a'; ctx.fillRect(x - 1, y - 1, 3, 2); ctx.fillRect(x + 1, y - 3, 2, 2); ctx.fillStyle = '#f4a52a'; ctx.fillRect(x + 3, y - 2, 1, 1); } }
  // dogs and cats in the parks
  if (z >= 0.9 && day > 0.3 && !wetW) for (const p of TOWN.pets) { if (!vis(p.x, p.y, 40)) continue; const q = now * (p.cat ? 0.16 : 0.3) + p.p, n = Math.floor(q), f = Math.min(1, (q - n) * 2), wp = m => [p.x + (h1(p.p + m) - 0.5) * 46, p.y + (h1(p.p * 2 + m) - 0.5) * 20], a = wp(n), b = wp(n + 1);
    const x = Math.round(a[0] + (b[0] - a[0]) * f), y = Math.round(a[1] + (b[1] - a[1]) * f), dir = b[0] >= a[0] ? 1 : -1, hop = f < 1 && !p.cat && Math.floor(now * 8) % 2 ? 1 : 0; if (bldAt(x, y)) continue;
    ctx.fillStyle = '#15151c'; ctx.fillRect(x - 2, y - 3 - hop, 5, 4); ctx.fillStyle = p.c; ctx.fillRect(x - 1, y - 2 - hop, 3, 2); ctx.fillRect(x + dir * 2, y - 3 - hop, 1, 2); ctx.fillRect(x - dir * 2, y - (p.cat ? 4 : 3) - hop, 1, p.cat ? 2 : 1); }
  // building sites, and what was built
  for (const s of TOWN.sites) { if (s.none || !vis(s.x, s.y, 80)) continue; const x = Math.round(s.x), y = Math.round(s.y);
    if (s.built) { const up = Math.min(1, (now - s.built) / 2.5), hgt = Math.round(18 * up), roof = ['#c03a2c', '#28589f', '#e88a2c', '#3c9a4a'][(s.h * 4) | 0];
      ctx.fillStyle = '#15151c'; ctx.fillRect(x - 11, y - hgt - 6, 22, hgt + 7); ctx.fillStyle = '#d6d6dc'; ctx.fillRect(x - 10, y - hgt, 14, hgt); ctx.fillStyle = '#a8a8b2'; ctx.fillRect(x + 4, y - hgt, 6, hgt);
      ctx.fillStyle = roof; ctx.fillRect(x - 10, y - hgt - 5, 20, 5); ctx.fillStyle = '#f4d840'; ctx.fillRect(x - 10, y - 5, 14, 2);
      ctx.fillStyle = N.dark > 0.3 ? '#ffd76a' : '#28589f'; for (let r = 9; r < hgt - 1; r += 5) for (let q = -8; q < 3; q += 4) ctx.fillRect(x + q, y - r - 2, 2, 2);
      if (up < 1) for (let k = 0; k < 6; k++) { ctx.fillStyle = 'rgba(214,206,186,.7)'; ctx.fillRect(x - 14 + h1(k + Math.floor(now * 4)) * 28, y - 3 - h1(k * 3) * 6, 4, 3); } continue; }
    ctx.fillStyle = 'rgba(156,114,68,.85)'; ctx.beginPath(); ctx.moveTo(x - 20, y); ctx.lineTo(x, y - 10); ctx.lineTo(x + 20, y); ctx.lineTo(x, y + 10); ctx.fill();
    for (let k = 0; k < 20; k++) { const u = k / 20, sx = u < 0.5 ? x - 20 + u * 80 : x + 20 - (u - 0.5) * 80, sy = u < 0.5 ? y + u * 40 - 10 + 10 : y + 10 - (u - 0.5) * 40 + 10 - 10; ctx.fillStyle = k % 2 ? '#f4d840' : '#15151c'; ctx.fillRect(Math.round(u < 0.5 ? x - 20 + u * 40 : x + (u - 0.5) * 40) - 1, Math.round(u < 0.5 ? y + u * 20 : y + 10 - (u - 0.5) * 20) - 4, 3, 4); }
    ctx.fillStyle = '#8e8e9a'; ctx.fillRect(x - 8, y - 6, 9, 5); ctx.fillStyle = '#6c6c78'; ctx.fillRect(x - 8, y - 9, 6, 3);
    const dig = Math.sin(now * 1.5 + s.h * 9); ctx.fillStyle = '#15151c'; ctx.fillRect(x + 5, y - 6, 8, 6); ctx.fillStyle = '#f4b028'; ctx.fillRect(x + 6, y - 5, 6, 4); ctx.fillRect(x + 11, y - 9 - Math.round(dig * 2), 2, 5); ctx.fillRect(x + 12, y - 10 - Math.round(dig * 2), 5, 2);
    if (dig > 0.6) { ctx.fillStyle = 'rgba(214,206,186,.7)'; ctx.fillRect(x + 15, y - 6, 4, 3); ctx.fillRect(x + 18, y - 9, 3, 2); }
    crane(x - 12, y - 2, s.h, now); }
  // school yards: children arrive in the morning and play at lunch and after class
  if (z >= 0.6 && !wetW) { const arrive = hr > 7.6 && hr < 9, play = (hr > 12 && hr < 13.2) || (hr > 15 && hr < 16.6);
    if (arrive || play) for (const s of TOWN.schools) { if (!vis(s.x, s.y, 160)) continue;
      for (let k = 0; k < 12; k++) { const col = PED.COLS[(k + (s.h * 9 | 0)) % PED.COLS.length]; let x, y;
        if (arrive) { const u = (now * 0.07 + h1(k * 3.3 + s.h)) % 1, a = h1(k + s.h * 5) * 6.28, r = (1 - u) * 130; x = s.x + Math.cos(a) * r; y = s.y + Math.sin(a) * r * 0.5; }
        else { const a = now * (0.8 + h1(k) * 0.9) * (k % 2 ? 1 : -1) + k * 1.9, r = 8 + 22 * h1(k * 7 + s.h); x = s.x + Math.cos(a) * r; y = s.y + Math.sin(a) * r * 0.5 - (Math.floor(now * 6 + k) % 3 === 0 ? 1 : 0); }
        if (!bldAt(x, y)) person(x, y, col, pkk * 0.8); }
      if (play) { const a = now * 2.1 + s.h * 6, bx = s.x + Math.cos(a) * 16, by = s.y + Math.sin(a * 1.3) * 7 - Math.abs(Math.sin(now * 5)) * 5; ctx.fillStyle = '#15151c'; ctx.fillRect(bx - 1.5, by - 1.5, 4, 4); ctx.fillStyle = '#ffffff'; ctx.fillRect(bx - 0.5, by - 0.5, 2, 2); } } }
  // markets: parasol stalls and a slow crowd
  if (z >= 0.6 && hr > 9.3 && hr < 20.8) for (const m of TOWN.markets) { if (!vis(m.d.x, m.d.y, 120)) continue;
    m.st.forEach((s, j) => { const x = Math.round(s.x), y = Math.round(s.y), c = [['#c03a2c', '#f4f4f0'], ['#28589f', '#f4f4f0'], ['#f4d840', '#e88a2c'], ['#3c9a4a', '#f4f4f0']][j % 4];
      if (!wetW || j % 2) { ctx.fillStyle = '#8a5a2a'; ctx.fillRect(x - 4, y - 3, 8, 3); ctx.fillStyle = ['#e24d8b', '#7ec454', '#f4d840', '#e76624'][j % 4]; ctx.fillRect(x - 3, y - 4, 2, 1); ctx.fillRect(x + 1, y - 4, 2, 1);
        ctx.fillStyle = '#15151c'; ctx.fillRect(x, y - 10, 1, 7); ctx.fillRect(x - 6, y - 13, 13, 4); ctx.fillStyle = c[0]; ctx.fillRect(x - 5, y - 12, 11, 2); ctx.fillStyle = c[1]; ctx.fillRect(x - 2, y - 12, 2, 2); ctx.fillRect(x + 2, y - 12, 2, 2); ctx.fillRect(x - 3, y - 13, 7, 1); }
      for (let k = 0; k < (wetW ? 1 : 2); k++) { const a = now * 0.25 * (k ? 1 : -1) + j * 2.3 + k * 3, px2 = s.x + Math.cos(a) * (9 + k * 3) + Math.sin(now * 0.4 + j) * 2, py2 = s.y + 5 + Math.sin(a) * 4; if (!bldAt(px2, py2)) person(px2, py2, PED.COLS[(j * 2 + k) % PED.COLS.length], pkk, wetW ? PED.COLS[(j + k) % 6] : null); } }); }
  // laundry on the roofs on a fine day
  if (z >= 0.9 && wx === 'clear' && hr > 9 && hr < 17.6) for (const d of TOWN.wash) { if (!vis(d.x, d.y, 30)) continue; const r = roofOf(d); if (!r) continue; const x = Math.round(r.x), y = Math.round(r.y + 2), h = d.i * 0.37;
    ctx.fillStyle = '#15151c'; ctx.fillRect(x - 6, y - 4, 1, 4); ctx.fillRect(x + 6, y - 4, 1, 4); ctx.fillRect(x - 6, y - 4, 13, 1);
    for (let k = 0; k < 4; k++) { ctx.fillStyle = ['#ffffff', '#ff9ec4', '#8fc8ff', '#f4d840', '#c8f0a0'][(k + d.i) % 5]; const fl = Math.sin(now * 4 + k * 1.3 + h) > 0 ? 1 : 0; ctx.fillRect(x - 5 + k * 3 + fl, y - 3, 2, 3 + ((k + d.i) % 2)); } }
  // smoke: kitchens at meal times, stoves all day in the snow, works chimneys always
  if (z >= 0.3) { const meal = (hr > 6.3 && hr < 8.6) || (hr > 17.3 && hr < 20.2), snow = wx === 'snow';
    for (const d of TOWN.smoke) { if (d._big ? false : !(meal || snow) || z < 0.55) continue; if (!d._big && !snow && h1(d.i * 3.1) > 0.55) continue; if (!vis(d.x, d.y, 60)) continue; const r = roofOf(d); if (!r) continue; const big = d._big ? 1.8 : 1, h = d.i * 0.713;
      ctx.fillStyle = '#15151c'; ctx.fillRect(Math.round(r.x) + 2, Math.round(r.y) - 3 * big, 2 * big + 1, 3 * big + 1); ctx.fillStyle = d._big ? '#8e8e9a' : '#c03a2c'; ctx.fillRect(Math.round(r.x) + 3, Math.round(r.y) - 3 * big + 1, 2 * big - 1, 3 * big);
      for (let k = 0; k < 5; k++) { const u = (now * (d._big ? 0.16 : 0.24) + k / 5 + h) % 1, s = Math.round((2 + u * 5) * big); const sx = Math.round(r.x + 3 + u * u * 22 * big + Math.sin(u * 7 + h + now * 0.6) * 2), sy = Math.round(r.y - 5 * big - u * 30 * big), al = (1 - u) * (0.45 + 0.55 * day);
        ctx.globalAlpha = 0.45 * al; ctx.fillStyle = '#5c6470'; ctx.fillRect(sx - 1, sy - 1, s + 2, s + 2); ctx.globalAlpha = 0.95 * al; ctx.fillStyle = d._big ? '#d8d8e0' : '#ffffff'; ctx.fillRect(sx, sy, s, s); } ctx.globalAlpha = 1; } }
  // petals drift out of the parks on a clear day
  if (z >= 0.55 && wx === 'clear' && day > 0.5) { for (let i = 0; i < TOWN.grass.length; i += 9) { const p = TOWN.grass[i]; if (!vis(p.x, p.y, 120)) continue; const u = (now * 0.07 + p.p) % 1, x = p.x + u * 110 + Math.sin(now * 2.2 + p.p * 3) * 7, y = p.y - 26 + u * 60 + Math.cos(now * 1.7 + p.p) * 3;
      ctx.globalAlpha = Math.min(1, u * 5) * (1 - u); ctx.fillStyle = i % 2 ? '#ffc4dc' : '#ffe6f0'; ctx.fillRect(Math.round(x), Math.round(y), 2, 2); } ctx.globalAlpha = 1; }
  // level-crossing gates
  if (z >= 0.45) for (const x of TOWN.xing) { if (!vis(x.x, x.y, 40)) continue; for (const sd of [-1, 1]) { const bx = x.x + x.vx * sd * 9, by = x.y + x.vy * sd * 9, px0 = Math.round(bx - x.ux * 9), py0 = Math.round(by - x.uy * 9);
      ctx.fillStyle = '#15151c'; ctx.fillRect(px0 - 1, py0 - 9, 3, 10); ctx.fillStyle = '#f4d840'; ctx.fillRect(px0, py0 - 8, 1, 8);
      const L = 18; for (let s = 0; s < L; s += 2) { const down = x.a, qx = px0 + x.ux * s * down, qy = py0 - 5 + x.uy * s * down - s * (1 - down); ctx.fillStyle = (s >> 1) % 2 ? '#f4f4f0' : '#c03a2c'; ctx.fillRect(Math.round(qx), Math.round(qy), 2, 2); } } }
}
/** things that shine: drawn after the night has fallen over the map */
function drawTownGlow(vis, px) {
  if (!TOWN.ready) return;
  const now = performance.now() / 1000, N = nightOf(sim.hour), z = cam.z;
  ctx.imageSmoothingEnabled = false;
  // shop signs come on at dusk; some of them blink
  if (N.dark > 0.25 && z >= 0.5) { const late = sim.hour < 5 || sim.hour > 23.3;
    for (const d of TOWN.signs) { if (!vis(d.x, d.y, 20)) continue; if (d._sg === undefined) { const sx = d.x + (h1(d.i * 2.9) - 0.5) * 8, sy = d.y - 8 - h1(d.i * 5.3) * 8; d._sg = bldAt(sx, sy) === d && bldAt(sx - 5, sy) === d && bldAt(sx + 5, sy) === d ? { x: Math.round(sx), y: Math.round(sy) } : 0; }
      const s = d._sg; if (!s) continue; const h = h1(d.i * 7.7); if (late && h < 0.6) continue; if (h < 0.35 && Math.floor(now * (1.5 + h * 4) + d.i) % 2) continue;
      const c = ['#ff4d6d', '#4dd2ff', '#ffe14d', '#7dff7a', '#ff8a3d', '#c58bff'][d.i % 6]; ctx.globalAlpha = 0.3 * N.dark; ctx.fillStyle = c; ctx.fillRect(s.x - 8, s.y - 5, 17, 11);
      ctx.globalAlpha = Math.min(1, N.dark * 1.6); ctx.fillStyle = '#15151c'; ctx.fillRect(s.x - 6, s.y - 3, 13, 6); ctx.fillStyle = c; ctx.fillRect(s.x - 5, s.y - 2, 11, 4); ctx.fillStyle = '#ffffff'; for (let q = 0; q < 3; q++) ctx.fillRect(s.x - 4 + q * 4 + (d.i + q) % 2, s.y - 1, 2, 2); } ctx.globalAlpha = 1; }
  // lit windows of what the stops built, lamps on the stalls
  if (N.dark > 0.3 && z >= 0.6 && sim.hour > 17 && sim.hour < 20.8) for (const m of TOWN.markets) { if (!vis(m.d.x, m.d.y, 120)) continue; for (const s of m.st) { ctx.globalAlpha = 0.3; ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(s.x, s.y - 8, 9, 0, 7); ctx.fill(); ctx.globalAlpha = 1; ctx.fillStyle = '#fff2c8'; ctx.fillRect(Math.round(s.x) - 1, Math.round(s.y) - 9, 2, 2); } }
  // traffic lights
  if (z >= 0.5) for (const S of TOWN.sig) { if (!vis(S.x, S.y, 30)) continue; for (const a of S.arms) { const x = Math.round(a.x), y = Math.round(a.y), st = sigState(a);
      ctx.fillStyle = '#15151c'; ctx.fillRect(x, y - 8, 1, 8); ctx.fillRect(x - 1, y - 14, 4, 7);
      ctx.fillStyle = st === 0 ? '#ff3b30' : '#4a1512'; ctx.fillRect(x, y - 13, 2, 1); ctx.fillStyle = st === 1 ? '#ffc21a' : '#4a3a0c'; ctx.fillRect(x, y - 11, 2, 1); ctx.fillStyle = st === 2 ? '#39e86a' : '#0f3a1c'; ctx.fillRect(x, y - 9, 2, 1);
      if (N.dark > 0.3) { ctx.globalAlpha = 0.3 * N.dark; ctx.fillStyle = st === 0 ? '#ff3b30' : st === 1 ? '#ffc21a' : '#39e86a'; ctx.beginPath(); ctx.arc(x + 1, y - 11, 6, 0, 7); ctx.fill(); ctx.globalAlpha = 1; } } }
  // crossing lamps flash while the gates are down
  if (z >= 0.45) for (const x of TOWN.xing) { if (!x.shut || !vis(x.x, x.y, 40)) continue; const f = Math.floor(now * 3) % 2; for (const sd of [-1, 1]) { const px0 = Math.round(x.x + x.vx * sd * 9 - x.ux * 9), py0 = Math.round(x.y + x.vy * sd * 9 - x.uy * 9);
      ctx.fillStyle = f ? '#ff3b30' : '#4a1512'; ctx.fillRect(px0 - 2, py0 - 12, 2, 2); ctx.fillStyle = f ? '#4a1512' : '#ff3b30'; ctx.fillRect(px0 + 1, py0 - 12, 2, 2);
      ctx.globalAlpha = 0.3; ctx.fillStyle = '#ff3b30'; ctx.beginPath(); ctx.arc(px0 + (f ? -1 : 2), py0 - 11, 6, 0, 7); ctx.fill(); ctx.globalAlpha = 1; } }
  // emergency lights carry through the dark
  if (N.dark > 0.3 && z >= CAR.MINZ) for (const c of cars) { if (c.kind !== 'amb' && c.kind !== 'fire' && c.kind !== 'pol') continue; if (!vis(c.x, c.y, 30) || c.e.tun) continue; const f = Math.floor(now * 6) % 2; ctx.globalAlpha = 0.4; ctx.fillStyle = f ? '#ff3b30' : '#3a8bff'; ctx.beginPath(); ctx.arc(c.x, c.y - 8, 14, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
}
/** moods above the stops and confetti for a new line: on top of everything */
function drawTownTop(vis, px) {
  if (!TOWN.ready) return;
  const now = performance.now() / 1000;
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  for (const s of sim.stops) { if (!s.waiting || !vis(s.x, s.y, 60)) continue; let old = sim.t; for (const q of s.wait.values()) if (q.length && q[0].t < old) old = q[0].t;
    if ((sim.t - old) / sim.C.PATIENCE > 0.7 && Math.floor(now * 1.2 + s.id) % 2) { ctx.font = `${13 * px}px sans-serif`; ctx.fillText('💢', s.x - 16 * px, s.y - (30 + Math.sin(now * 8) * 2) * px); } }
  for (let i = TOWN.emotes.length - 1; i >= 0; i--) { const e = TOWN.emotes[i], u = (now - e.t) / 1.4; if (u > 1) { TOWN.emotes.splice(i, 1); continue; } if (!vis(e.x, e.y, 60)) continue;
    ctx.globalAlpha = 1 - u * u; ctx.font = `bold ${15 * px}px sans-serif`; ctx.strokeStyle = '#15151c'; ctx.lineWidth = 3 * px; const x = e.x + Math.sin(u * 6) * 4 * px, y = e.y - u * 26 * px; ctx.strokeText(e.ch, x, y); ctx.fillStyle = '#7dffb0'; ctx.fillText(e.ch, x, y); ctx.globalAlpha = 1; }
  for (let i = TOWN.confetti.length - 1; i >= 0; i--) { const c = TOWN.confetti[i], t = now - c.t; if (t > 3.2) { TOWN.confetti.splice(i, 1); continue; }
    const x = c.x + c.vx * t * (1 - t * 0.12) + Math.sin(t * 6 + i) * 4, y = c.y + c.vy * t + 60 * t * t; ctx.globalAlpha = Math.min(1, (3.2 - t) * 1.5); ctx.fillStyle = c.c; ctx.fillRect(Math.round(x), Math.round(y), Math.floor(t * 9 + i) % 2 ? 4 : 2, 3); }
  ctx.globalAlpha = 1;
}
