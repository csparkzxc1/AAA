// Zombie survival prototype on the Gyeongju map: all rules, no DOM. Used by index.html and by tools/zbot.js (node).
(function (root, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else root.ZSim = f(); })(this, function () {
  'use strict';
  const C = {
    DAY: 75, NIGHT: 60, NIGHTS: 7,                 // seconds of a day and a night at 1x; nights to survive
    HQ_HP: 200, START: { mat: 70, food: 12, surv: 5 },
    COST: { bar: 12, tur: 30, trap: 8 }, GAP: 14,  // materials; least distance between two things on a road (px)
    BAR_HP: 80, TRAP_USES: 8, TRAP_DMG: 2,
    TUR_R: 260, TUR_EVERY: 0.5, TUR_DMG: 1,        // a guard post: range in px, seconds between shots
    Z_SPEED: 45, Z_HP: 3, Z_BITE: 0.5, Z_BAR: 5,     // px/s, hits to drop, damage per second to the base and to a barricade
    Z_N: [6, 7], SPAWN: [900, 1700], SPAWN_SHARE: 0.55, BAR_COST: 3,   // zombies on night n = a + b*n; where they come from (road px from the base)
    SQUAD_SPEED: 95, SEARCH: 6, SCAV_R: 1500, SQUADS: 3, HQ_R: 200, HQ_EVERY: 0.8,   // a squad spends SEARCH seconds inside; the base itself has one lookout
    REPAIR: { mat: 10, hp: 25 }, SNAP: 70, PICK: 55,
    KIND: { h: '주택', a: '아파트', c: '상가·업무', i: '공장', e: '학교', p: '공공시설', x: '건물' },
    LOOT: { h: [1, 0.5, 0], x: [2, 0.3, 0], a: [1.5, 1, 0.12], c: [3, 2, 0], i: [10, 0, 0], e: [2, 1, 0.6], p: [5, 1, 0.6] },   // materials, food, survivors (a fraction is a chance)
  };
  class Heap { constructor() { this.a = []; } get size() { return this.a.length; }
    push(k, v) { const a = this.a; a.push([k, v]); let i = a.length - 1; while (i) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
    pop() { const a = this.a, t = a[0], l = a.pop(); if (a.length) { a[0] = l; let i = 0; for (;;) { let m = i; const x = 2 * i + 1, y = x + 1; if (x < a.length && a[x][0] < a[m][0]) m = x; if (y < a.length && a[y][0] < a[m][0]) m = y; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return t; } }

  class Sim {
    constructor(roads, blds, seed) {
      this.C = C; this.seed = seed || 20261221;
      this.nodes = roads.nodes.map((n, i) => ({ i, x: n[2], y: n[3], adj: [] }));
      this.edges = [];
      for (const r of roads.edges) { if (r[4]) continue;                               // no tunnels
        const a = this.nodes[r[0]], b = this.nodes[r[1]], pts = [a.x, a.y]; for (let k = 0; k + 3 < r[5].length; k += 4) pts.push(r[5][k + 2], r[5][k + 3]); pts.push(b.x, b.y);
        const cum = [0]; for (let k = 2; k < pts.length; k += 2) cum.push(cum[cum.length - 1] + Math.hypot(pts[k] - pts[k - 2], pts[k + 1] - pts[k - 1]));
        const e = { i: this.edges.length, a, b, pts, cum, len: Math.max(1, cum[cum.length - 1]), items: [] }; this.edges.push(e); a.adj.push({ e, to: b, dir: 1 }); b.adj.push({ e, to: a, dir: -1 }); }
      const N = blds.names || [];
      this.blds = blds.list.map((r, i) => ({ i, x: r[0], y: r[1], w: r[4], floors: r[5], k: C.LOOT[r[8]] ? r[8] : 'x', name: r[9] >= 0 ? N[r[9]] : '', looted: false, node: null }));
      this.grid = new Map(); for (const n of this.nodes) if (n.adj.length) { const k = (n.x >> 7) + '_' + (n.y >> 7); (this.grid.get(k) || this.grid.set(k, []).get(k)).push(n); }
      this.phase = 'setup'; this.day = 1; this.pt = 0; this.hq = null; this.hp = C.HQ_HP; this.mat = C.START.mat; this.food = C.START.food; this.surv = C.START.surv;
      this.items = []; this.zombies = []; this.squads = []; this.shots = []; this.events = []; this.lanes = []; this.kills = 0; this.toSpawn = 0; this.spawned = 0; this.dist = null; this.next = null;
    }
    rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }
    nodeNear(x, y) { let best = null, bd = 1e18; const gx = x >> 7, gy = y >> 7;
      for (let r = 0; r < 6 && !best; r++) for (let i = gx - r; i <= gx + r; i++) for (let j = gy - r; j <= gy + r; j++) { const L = this.grid.get(i + '_' + j); if (L) for (const n of L) { const q = (n.x - x) ** 2 + (n.y - y) ** 2; if (q < bd) { bd = q; best = n; } } }
      return best; }
    nodeOf(b) { return b.node || (b.node = this.nodeNear(b.x, b.y)); }
    bldNear(x, y, ok) { let best = null, bd = C.PICK * C.PICK; for (const b of this.blds) { const q = (b.x - x) ** 2 + (b.y - y) ** 2; if (q < bd && (!ok || ok(b))) { bd = q; best = b; } } return best; }
    xy(e, pa) { const c = e.cum; pa = Math.max(0, Math.min(e.len, pa)); let k = 1; while (k < c.length - 1 && c[k] < pa) k++; const f = (pa - c[k - 1]) / Math.max(1e-6, c[k] - c[k - 1]), p = e.pts, i = 2 * (k - 1);
      return { x: p[i] + (p[i + 2] - p[i]) * f, y: p[i + 1] + (p[i + 3] - p[i + 1]) * f }; }
    /** the point of the road network nearest to (x, y) */
    snap(x, y, maxD) { let best = null, bd = (maxD || C.SNAP) ** 2;
      for (const e of this.edges) { const p = e.pts; if (Math.min(e.a.x, e.b.x) - 300 > x || Math.max(e.a.x, e.b.x) + 300 < x) continue;
        for (let k = 0; k + 3 < p.length; k += 2) { const ax = p[k], ay = p[k + 1], dx = p[k + 2] - ax, dy = p[k + 3] - ay, L2 = dx * dx + dy * dy || 1, f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2)), q = (ax + dx * f - x) ** 2 + (ay + dy * f - y) ** 2;
          if (q < bd) { bd = q; best = { e, pa: e.cum[k / 2] + Math.sqrt(L2) * f, x: ax + dx * f, y: ay + dy * f }; } } }
      return best; }
    /** shortest road distance from every node to the base; barricades make a road look longer, so a crowd may go around */
    field() { const n = this.nodes.length, dist = new Float64Array(n).fill(Infinity), next = new Array(n).fill(null), h = new Heap(); dist[this.hq.node.i] = 0; h.push(0, this.hq.node);
      while (h.size) { const [d, u] = h.pop(); if (d > dist[u.i]) continue;
        for (const l of u.adj) { let w = l.e.len; for (const it of l.e.items) if (it.type === 'bar') w += it.hp * C.BAR_COST; const nd = d + w; if (nd < dist[l.to.i]) { dist[l.to.i] = nd; next[l.to.i] = { e: l.e, to: u, dir: -l.dir }; h.push(nd, l.to); } } }
      this.dist = dist; this.next = next; }
    /** the roads from a node to the base, in walking order */
    path(n) { const P = []; let g = 0; while (n !== this.hq.node && this.next[n.i] && g++ < 5000) { const s = this.next[n.i]; P.push({ e: s.e, dir: s.dir }); n = s.to; } return P; }
    /** the spot on a path that lies q px of road short of the base */
    pathPos(P, q) { for (let i = P.length - 1; i >= 0; i--) { const { e, dir } = P[i]; if (q <= e.len || i === 0) { const s = Math.max(0, e.len - q), pa = dir > 0 ? s : e.len - s; return Object.assign({ e, pa }, this.xy(e, pa)); } q -= e.len; } return null; }
    setHQ(b) { if (this.phase !== 'setup') return '이미 본부가 있습니다'; const n = this.nodeOf(b); if (!n) return '도로가 닿지 않는 건물입니다';
      this.hq = { b, node: n, x: n.x, y: n.y }; b.looted = true; this.field(); this.phase = 'day'; this.pt = 0; this.pickLanes(); this.events.push({ type: 'hq', b }); return null; }
    /** tonight's ways in: a few places out on the roads, known from the morning */
    pickLanes() { const [a, b] = C.SPAWN, cand = this.nodes.filter(n => this.dist[n.i] >= a && this.dist[n.i] <= b), k = Math.min(2 + (this.day >> 1), 5); this.lanes = [];
      for (let g = 0; g < 400 && this.lanes.length < k && cand.length; g++) { const n = cand[this.rnd() * cand.length | 0]; if (this.lanes.every(o => Math.hypot(o.x - n.x, o.y - n.y) > 500)) this.lanes.push(n); }
      if (!this.lanes.length && cand.length) this.lanes.push(cand[0]); }
    get turrets() { return this.items.filter(i => i.type === 'tur'); }
    get manned() { return Math.max(0, Math.min(this.turrets.length, this.surv - this.squads.length)); }
    build(type, x, y) { if (this.phase !== 'day' && this.phase !== 'night') return '지금은 지을 수 없습니다'; const cost = C.COST[type]; if (this.mat < cost) return `자재가 부족합니다 (${cost} 필요)`;
      const s = this.snap(x, y); if (!s) return '도로 위를 탭하세요'; for (const it of this.items) if (Math.hypot(it.x - s.x, it.y - s.y) < C.GAP) return '너무 붙어 있습니다';
      if (Math.hypot(s.x - this.hq.x, s.y - this.hq.y) < 20) return '본부 입구는 비워 두세요';
      const it = { type, e: s.e, pa: s.pa, x: s.x, y: s.y, hp: type === 'bar' ? C.BAR_HP : 1, uses: C.TRAP_USES, cd: 0 }; this.items.push(it); s.e.items.push(it); this.mat -= cost; if (type === 'bar') this.field(); this.events.push({ type: 'build', it }); return null; }
    drop(it) { this.items.splice(this.items.indexOf(it), 1); it.e.items.splice(it.e.items.indexOf(it), 1); it.gone = true; if (it.type === 'bar') this.field(); }
    repair() { if (!this.hq) return '본부가 없습니다'; if (this.hp >= C.HQ_HP) return '본부는 멀쩡합니다'; if (this.mat < C.REPAIR.mat) return `자재가 부족합니다 (${C.REPAIR.mat} 필요)`; this.mat -= C.REPAIR.mat; this.hp = Math.min(C.HQ_HP, this.hp + C.REPAIR.hp); return null; }
    lootOf(b) { const L = C.LOOT[b.k], m = 1 + Math.min(2, b.w / 10); return { mat: Math.max(1, Math.round(L[0] * m)), food: Math.round(L[1] * m), surv: L[2] }; }
    canScav(b) { if (this.phase !== 'day') return '수색은 낮에만 나갑니다'; if (b.looted) return '이미 뒤진 곳입니다'; const n = this.nodeOf(b); if (!n || !(this.dist[n.i] <= C.SCAV_R)) return '너무 멉니다';
      if (this.squads.length >= Math.min(C.SQUADS, this.surv - 1)) return '보낼 사람이 없습니다'; if (this.squads.some(s => s.b === b)) return '이미 가는 중입니다'; return null; }
    eta(b) { return 2 * this.dist[this.nodeOf(b).i] / C.SQUAD_SPEED + C.SEARCH; }
    scavenge(b) { const e = this.canScav(b); if (e) return e; const n = this.nodeOf(b), D = this.dist[n.i]; this.squads.push({ b, P: this.path(n), D, q: 0, back: false, x: this.hq.x, y: this.hq.y }); return null; }
    skipDay() { if (this.phase === 'day') this.pt = C.DAY; }
    get clock() { return this.phase === 'night' ? this.pt / C.NIGHT : this.phase === 'day' ? this.pt / C.DAY : 0; }
    get nightN() { return C.Z_N[0] + C.Z_N[1] * this.day; }
    spawn() { const n = this.lanes[this.spawned % this.lanes.length], s = this.next[n.i]; this.spawned++; if (!s) return;
      this.zombies.push({ e: s.e, dir: s.dir, to: s.to, s: 0, hp: C.Z_HP + (this.day >> 1), sp: C.Z_SPEED * (0.8 + 0.4 * this.rnd()), x: n.x, y: n.y, hit: 0, at: null }); }
    update(dt) { if (this.phase !== 'day' && this.phase !== 'night') return; this.pt += dt;
      // squads
      for (let i = this.squads.length - 1; i >= 0; i--) { const s = this.squads[i]; s.q += (s.back ? -1 : 1) * C.SQUAD_SPEED * dt;
        if (!s.back && s.q >= s.D) { s.q = s.D; s.wait = (s.wait || 0) + dt; if (s.wait < C.SEARCH) continue; s.back = true; s.b.looted = true; s.loot = this.lootOf(s.b); }
        if (s.back && s.q <= 0) { const L = s.loot, got = L.surv >= 1 ? L.surv : this.rnd() < L.surv ? 1 : 0; this.mat += L.mat; this.food += L.food; this.surv += got; this.squads.splice(i, 1); this.events.push({ type: 'loot', b: s.b, mat: L.mat, food: L.food, surv: got }); continue; }
        const p = s.P.length ? this.pathPos(s.P, s.D - s.q) : null; if (p) { s.x = p.x; s.y = p.y; } }
      if (this.phase === 'day') { if (this.pt >= C.DAY) { this.phase = 'night'; this.pt = 0; this.toSpawn = this.nightN; this.spawned = 0; this.spawnT = 0;
          if (this.squads.length) { const n = this.squads.length; this.surv = Math.max(1, this.surv - n); this.squads = []; this.events.push({ type: 'lost', n }); }
          this.events.push({ type: 'night', n: this.toSpawn }); } }
      else { const every = C.NIGHT * C.SPAWN_SHARE / Math.max(1, this.nightN); this.spawnT += dt; while (this.toSpawn > 0 && this.spawnT >= every) { this.spawnT -= every; this.toSpawn--; this.spawn(); } }
      // zombies
      for (let i = this.zombies.length - 1; i >= 0; i--) { const z = this.zombies[i]; if (z.hit > 0) z.hit -= dt;
        if (z.hp <= 0) { this.zombies.splice(i, 1); this.kills++; continue; }
        if (z.atHQ) { this.hp -= C.Z_BITE * dt; continue; }
        let ns = z.s + z.sp * dt, block = null;
        for (const it of z.e.items) { const ip = z.dir > 0 ? it.pa : z.e.len - it.pa; if (it.type === 'bar') { if (z.s <= ip && ns >= ip - 5) { block = it; ns = Math.min(ns, ip - 5); } }
          else if (it.type === 'trap' && z.s < ip && ns >= ip) { z.hp -= C.TRAP_DMG; z.hit = 0.2; if (--it.uses <= 0) { this.drop(it); break; } } }
        if (block) { block.hp -= C.Z_BAR * dt; if (block.hp <= 0) { this.drop(block); this.events.push({ type: 'broken', it: block }); } }
        z.s = Math.max(z.s, ns); z.at = block;
        if (z.s >= z.e.len) { const n = z.to; if (n === this.hq.node) { z.atHQ = true; z.x = n.x + (this.rnd() - 0.5) * 26; z.y = n.y + (this.rnd() - 0.5) * 16; continue; }
          const s = this.next[n.i]; if (!s) { this.zombies.splice(i, 1); continue; } z.e = s.e; z.dir = s.dir; z.to = s.to; z.s = 0; }
        const p = this.xy(z.e, z.dir > 0 ? z.s : z.e.len - z.s); z.x = p.x; z.y = p.y; }
      // guard posts
      let m = this.manned; for (const t of this.items) { if (t.type !== 'tur') continue; t.on = m-- > 0; if (!t.on) continue; t.cd -= dt; if (t.cd > 0) continue;
        let best = null, bd = C.TUR_R * C.TUR_R; for (const z of this.zombies) { if (z.hp <= 0) continue; const q = (z.x - t.x) ** 2 + (z.y - t.y) ** 2; if (q < bd) { bd = q; best = z; } }
        if (best) { best.hp -= C.TUR_DMG; best.hit = 0.15; t.cd = C.TUR_EVERY; this.shots.push({ x0: t.x, y0: t.y - 14, x1: best.x, y1: best.y - 4, t: 0.09 }); } }
      if (this.zombies.length) { this.hqCd = (this.hqCd || 0) - dt; if (this.hqCd <= 0) { let best = null, bd = C.HQ_R * C.HQ_R; for (const z of this.zombies) { if (z.hp <= 0) continue; const q = (z.x - this.hq.x) ** 2 + (z.y - this.hq.y) ** 2; if (q < bd) { bd = q; best = z; } }
          if (best) { best.hp -= C.TUR_DMG; best.hit = 0.15; this.hqCd = C.HQ_EVERY; this.shots.push({ x0: this.hq.x, y0: this.hq.y - 22, x1: best.x, y1: best.y - 4, t: 0.09 }); } } }
      for (let i = this.shots.length - 1; i >= 0; i--) if ((this.shots[i].t -= dt) <= 0) this.shots.splice(i, 1);
      if (this.hp <= 0) { this.hp = 0; this.phase = 'lose'; this.events.push({ type: 'lose' }); return; }
      if (this.phase === 'night' && this.pt >= C.NIGHT) { const left = this.zombies.length; this.zombies = []; this.toSpawn = 0;
        const need = this.surv, short = Math.max(0, need - this.food); this.food = Math.max(0, this.food - need); if (short) this.surv = Math.max(1, this.surv - short);
        if (this.day >= C.NIGHTS) { this.phase = 'win'; this.events.push({ type: 'win' }); return; }
        this.day++; this.phase = 'day'; this.pt = 0; this.field(); this.pickLanes(); this.events.push({ type: 'dawn', left, ate: need - short, short }); }
    }
  }
  return { Sim, C };
});
