// Headless playthroughs on the Gyeongju map:  node tools/balance_gyeongju.js
const fs = require('fs'), { Sim, C } = require('../game/sim.js');
const J = f => JSON.parse(fs.readFileSync(__dirname + '/../game/cities/gyeongju/data/' + f));
C.GATES = [];
const DATA = [J('roads.json'), J('demand.json'), J('projection.json')], BLD = process.env.NOBLD ? null : J('buildings.json');
const withB = s => { if (BLD) s.setBuildings(BLD); if (process.env.DIFF) s.setDiff(process.env.DIFF, true); s.miniOff = !process.env.MINI;   /* MINI=1 turns the mini events on */ return s; };   // DIFF=easy|hard
let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const P = { terminal: [129.2028, 35.8393], jungang: [129.2087, 35.8430], sangga: [129.2110, 35.8425], seongdong: [129.2176, 35.8447], hwangri: [129.2096, 35.8377], daereung: [129.2125, 35.8383],
  cheomseong: [129.2190, 35.8347], wolji: [129.2266, 35.8347], museum: [129.2283, 35.8293], cityhall: [129.2247, 35.8562], dongguk: [129.1945, 35.8625], hwangseong: [129.2120, 35.8650],
  hwangseongApt: [129.2150, 35.8600], dongcheon: [129.2290, 35.8520], seonggeon: [129.2020, 35.8520], yonggang: [129.2200, 35.8700], chunghyo: [129.1900, 35.8400] };
const stop = (s, k) => { const i = s.stops.findIndex(o => o.key === k); if (i >= 0) return s.stops[i].id; const p = s.project(...P[k]); if (s.addStop(p.x, p.y, 300)) return null; s.stops[s.stops.length - 1].key = k; return s.stops[s.stops.length - 1].id; };
const line = (s, keys, nb) => { const ids = keys.map(k => stop(s, k)).filter(v => v !== null); if (s.addLine(ids)) return null; const l = s.lines[s.lines.length - 1]; for (let i = 0; i < nb; i++) s.addBus(l); return l; };
const LATE = require('./stageplay.js')(C); C.STAGE_K = +process.env.STAGEK || 1;
function play(name, setup, think, maxDays = 10) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  const s = withB(new Sim(...DATA)); setup(s);
  while (s.state === 'play' && s.day <= (+process.env.DAYS || maxDays)) { s.update(2); if (think) think(s); }
  console.log(`${name.padEnd(34)} ${s.state.padEnd(5)} day ${String(s.day).padStart(2)} money ${(s.money / 1e4 | 0)}만 stops ${s.stops.length} lines ${s.lines.length} buses ${s.buses.length} stage ${s.stage + 1} cov ${Math.round(s.coverage() * 100)}% pax: ${s.history.map(r => r.pax + (r.grade || "-") + "(" + Math.round((r.income - r.cost) / 1e4) + ")").join(" ")}`);
}
const reinvest = reserve => s => { if (s.money < C.BUS_COST + reserve) return; let best = null, bq = 25;
  for (const l of s.lines) { const q = l.stops.reduce((a, id) => a + s.stopOf(id).waiting, 0) / (l.buses + 1); if (q > bq) { bq = q; best = l; } } if (best) s.addBus(best); };
const randomStops = n => s => { let k = 0; while (k < n) { const e = s.edges[rnd() * s.edges.length | 0]; if (e.tun) continue; if (!s.addStop(e.x[0], e.y[0], 50)) k++; } };
const GOAL = +process.env.GOAL || 1e9; C.GOAL = GOAL; C.BUS_SPEED = +process.env.SPEED || 140;   // same override as the game's Gyeongju entry
for (let i = 0; i < 5; i++) play('random 6 stops, 2 lines, 3 buses', s => { randomStops(6)(s); const id = s.stops.map(o => o.id); s.addLine(id.slice(0, 3)); s.addLine(id.slice(3)); s.addBus(s.lines[0]); s.addBus(s.lines[1]); s.addBus(s.lines[0]); }, null, 8);
const MAIN = ['terminal', 'jungang', 'sangga', 'seongdong'];
play('terminal-market-old station, 2', s => line(s, MAIN, 2), null, 6);
play('same, 3 buses', s => line(s, MAIN, 3), null, 6);
play('tour: terminal-hwangri-cheomseong-wolji, 2', s => line(s, ['terminal', 'hwangri', 'daereung', 'cheomseong', 'wolji'], 2), null, 6);
play('apartments: hwangseong-cityhall-seongdong, 2', s => line(s, ['hwangseong', 'hwangseongApt', 'cityhall', 'seongdong'], 2), null, 6);
play('main + reinvest', s => line(s, MAIN, 2), reinvest(300000), 10);
const plan = [['hwangri', 'daereung', 'cheomseong', 'wolji', 'museum'], ['hwangseong', 'hwangseongApt', 'cityhall'], ['dongguk', 'seonggeon'], ['yonggang', 'dongcheon']];
play('good player: main, then expand', s => { s.plan = plan.map(p => p.slice()); line(s, MAIN, 2); }, s => {
  if (s.plan.length && s.money > s.plan[0].length * C.STOP_COST + 2 * C.BUS_COST + 300000) { const keys = s.plan.shift(), anchor = s.lines.length % 2 ? 'terminal' : 'seongdong'; line(s, [...keys, anchor], 2); }
  else if (s.plan.length) reinvest(Math.max(1200000, s.buses.length * 70000))(s); else LATE(s); }, 14);
