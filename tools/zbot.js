// Headless playthroughs of the zombie prototype:  node tools/zbot.js
const fs = require('fs'), { Sim, C } = require('../zombie/zsim.js');
const J = f => JSON.parse(fs.readFileSync(__dirname + '/../game/cities/gyeongju/data/' + f));
const R = J('roads.json'), B = J('buildings.json');
function play(name, hqName, bot, seed) {
  const s = new Sim(R, B, seed); const hq = s.blds.filter(b => b.name && b.name.includes(hqName)).sort((a, b) => b.w - a.w)[0] || s.blds[5000];
  const e = s.setHQ(hq); if (e) return console.log(name, e);
  const log = []; let lastDay = 0;
  while (s.phase === 'day' || s.phase === 'night') { if (bot) bot(s); s.update(0.1); for (const ev of s.events) if (ev.type === 'dawn' || ev.type === 'win' || ev.type === 'lose') log.push(`${Math.round(s.hp)}hp/${s.mat}m/${s.food}f/${s.surv}s`); s.events.length = 0; }
  console.log(`${name.padEnd(26)} ${s.phase.padEnd(4)} day ${s.day} kills ${s.kills} items ${s.items.length} looted ${s.blds.filter(b => b.looted).length - 1} | ${log.join(' ')}`);
}
// scavenges the best reachable buildings all day
const scav = s => { if (s.phase !== 'day' || s.pt > C.DAY - 20) return; while (s.squads.length < Math.min(C.SQUADS, s.surv - 1)) { let best = null, bv = 0;
    for (const b of s.blds) { if (b.looted || s.squads.some(q => q.b === b)) continue; if (Math.abs(b.x - s.hq.x) > 700 || Math.abs(b.y - s.hq.y) > 700) continue; const n = s.nodeOf(b), d = n ? s.dist[n.i] : 1e9; if (d > 1100 || 2 * d / C.SQUAD_SPEED + C.SEARCH > C.DAY - s.pt - 3) continue;
      const L = s.lootOf(b), v = (L.mat + L.food * 1.2 + L.surv * 25) / (20 + d); if (v > bv) { bv = v; best = b; } }
    if (!best || s.scavenge(best)) break; } };
// a guard post 150 px out on each expected lane, a barricade 60 px beyond it, traps further out
const defend = s => { if (s.phase !== 'day' || s._d === s.day) return; if (s.pt < 1) return; let all = true;
  for (const n of s.lanes) { const P = s.path(n); const at = (q, type) => { const p = s.pathPos(P, q); if (!p) return; if (s.items.some(i => i.type === type && Math.hypot(i.x - p.x, i.y - p.y) < (type === 'tur' ? 180 : 40))) return; if (s.mat < C.COST[type]) { all = false; return; } s.build(type, p.x, p.y); };
    if (s.turrets.length < s.surv - 2) at(150, 'tur'); at(215, 'bar'); if (s.day > 2) at(330, 'trap'); if (s.day > 3 && s.mat > 60) at(275, 'bar'); }
  if (s.hp < C.HQ_HP - 30 && s.mat > 40) s.repair();
  if (all || s.pt > C.DAY - 2) s._d = s.day; };
for (const hq of ['중앙시장', '경주시청', '동국대']) {
  play(`${hq}: no defence`, hq, null, 1);
  play(`${hq}: scavenge only`, hq, scav, 1);
  for (const sd of [1, 2, 3]) play(`${hq}: defend+scav #${sd}`, hq, s => { scav(s); defend(s); }, sd);
}
