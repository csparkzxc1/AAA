// Headless playthroughs on the Sejong map:  node tools/balance_sejong.js   (GOAL=n to test a goal)
const fs = require('fs'), { Sim, C } = require('../game/sim.js');
const J = f => JSON.parse(fs.readFileSync(__dirname + '/../game/cities/sejong/data/' + f));
C.GATES = [];
const DATA = [J('roads.json'), J('demand.json'), J('projection.json')], BLD = process.env.NOBLD ? null : J('buildings.json');
const withB = s => { if (BLD) s.setBuildings(BLD); if (process.env.DIFF) s.setDiff(process.env.DIFF, true); s.miniOff = !process.env.MINI;   /* MINI=1 turns the mini events on */ return s; };   // DIFF=easy|hard
let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const P = { gov: [127.2620, 36.5045], govS: [127.2690, 36.5005], city: [127.2890, 36.4800], lab: [127.3080, 36.4800], term: [127.2817, 36.4672], naseong: [127.2580, 36.4870],
  dodam: [127.2600, 36.5150], jongchon: [127.2470, 36.5020], hosp: [127.2600, 36.5205], lake: [127.2720, 36.4985], first: [127.2550, 36.4760], saerom: [127.2500, 36.4850],
  areum: [127.2480, 36.5130], goun: [127.2360, 36.5180], sodam: [127.3000, 36.4850], boram: [127.2900, 36.4760], daepyeong: [127.2800, 36.4720], dajeong: [127.2470, 36.4930],
  gBanseok: [127.2835, 36.4630], gOsong: [127.3020, 36.5310] };
const stop = (s, k) => { const i = s.stops.findIndex(o => o.key === k); if (i >= 0) return s.stops[i].id; const p = s.project(...P[k]); if (s.addStop(p.x, p.y, 300)) return null; s.stops[s.stops.length - 1].key = k; return s.stops[s.stops.length - 1].id; };
const line = (s, keys, nb, type = 'blue') => { const ids = keys.map(k => stop(s, k)).filter(v => v !== null); const e = s.addLine(ids, type); if (e) { console.log('  !', e); return null; } const l = s.lines[s.lines.length - 1]; for (let i = 0; i < nb; i++) s.addBus(l); return l; };
const LATE = require('./stageplay.js')(C); C.STAGE_K = +process.env.STAGEK || 1;
function play(name, setup, think, maxDays = 10) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  const s = withB(new Sim(...DATA)); setup(s);
  while (s.state === 'play' && s.day <= (+process.env.DAYS || maxDays)) { s.update(2); if (think) think(s); }
  console.log(`${name.padEnd(38)} ${s.state.padEnd(5)} day ${String(s.day).padStart(2)} money ${(s.money / 1e4 | 0)}만 stops ${s.stops.length} lines ${s.lines.length} buses ${s.buses.length} stage ${s.stage + 1} cov ${Math.round(s.coverage() * 100)}% pax: ${s.history.map(r => r.pax + (r.grade || '-')).join(' ')}`);
  return s;
}
const reinvest = reserve => s => { let best = null, bq = 25;
  for (const l of s.lines) { const q = l.stops.reduce((a, id) => a + s.stopOf(id).waiting, 0) / (l.buses + 1); if (q > bq) { bq = q; best = l; } }
  if (best && s.money >= C.TYPES[best.type || 'blue'].cost + reserve) s.addBus(best); };
const randomStops = n => s => { let k = 0; while (k < n) { const e = s.edges[rnd() * s.edges.length | 0]; if (e.tun) continue; if (!s.addStop(e.x[0], e.y[0], 50)) k++; } };
C.GOAL = +process.env.GOAL || 1e9; C.BUS_SPEED = +process.env.SPEED || 185; C.START_MONEY = +process.env.MONEY || 4000000;   // same overrides as the game's Sejong entry
{ const s = withB(new Sim(...DATA)); console.log('gateways snapped:', s.demand.filter(d => d.t === 'g').map(d => d.name).join(', '));
  for (const k in P) { const p = s.project(...P[k]), q = s.previewStop(p.x, p.y, 300); console.log(k.padEnd(10), q ? `R ${q.R | 0} O ${q.O | 0} H ${q.H | 0}` : 'no road'); } }
for (let i = 0; i < 5; i++) play('random 6 stops, 2 lines, 3 buses', s => { randomStops(6)(s); const id = s.stops.map(o => o.id); s.addLine(id.slice(0, 3)); s.addLine(id.slice(3)); s.addBus(s.lines[0]); s.addBus(s.lines[1]); s.addBus(s.lines[0]); }, null, 8);
const MAIN = ['dodam', 'gov', 'govS', 'naseong', 'saerom'];
play('BRT spine dodam-gov-naseong-saerom, 2', s => line(s, MAIN, 2), null, 6);
play('same, 3 buses', s => line(s, MAIN, 3), null, 6);
play('south: term-daepyeong-boram-city-sodam, 2', s => line(s, ['term', 'daepyeong', 'boram', 'city', 'sodam'], 2), null, 6);
play('green feeder goun-areum-dodam, 2', s => line(s, ['goun', 'areum', 'dodam'], 2, 'green'), null, 6);
play('spine + reinvest', s => line(s, MAIN, 2), reinvest(300000), 10);
// the game opens only blue and green lines in Sejong
const plan = [[['first', 'dajeong', 'jongchon', 'areum'], 'blue', 'saerom'], [['term', 'daepyeong', 'boram', 'city'], 'blue', 'naseong'], [['goun'], 'green', 'areum'], [['lab', 'sodam', 'city', 'lake'], 'blue', 'govS'], [['hosp'], 'green', 'dodam']];
play('good player: spine, then expand', s => { s.plan = plan.map(p => p.slice()); line(s, MAIN, 2); }, s => {
  if (s.plan.length && s.money > 4 * C.STOP_COST + 2 * 900000 + 300000) { const [keys, type, anchor] = s.plan.shift(); line(s, [...keys, anchor], 2, type); }
  else if (s.plan.length) reinvest(Math.max(1500000, s.buses.length * 70000))(s); else LATE(s); }, 14);
