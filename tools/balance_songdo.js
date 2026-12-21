// Headless playthroughs on the Songdo map:  node tools/balance_songdo.js   (GOAL=n to test a goal)
const fs = require('fs'), { Sim, C } = require('../game/sim.js');
const J = f => JSON.parse(fs.readFileSync(__dirname + '/../game/cities/songdo/data/' + f));
C.GATES = [['구월·인천시청 방면', 126.6990, 37.4150], ['주안·인하대 방면', 126.6700, 37.4195], ['서울 강남 방면', 126.6990, 37.3950], ['인천공항 방면', 126.6200, 37.4120, 1]];
C.GROW = (process.env.GROW || '0.7,0,0.7').split(',').map(Number);   // Songdo's estimated floor area is very large: scale demand down
const DATA = [J('roads.json'), J('demand.json'), J('projection.json')], BLD = process.env.NOBLD ? null : J('buildings.json');
const withB = s => { if (BLD) s.setBuildings(BLD); if (process.env.DIFF) s.setDiff(process.env.DIFF, true); s.miniOff = !process.env.MINI;   /* MINI=1 turns the mini events on */ return s; };   // DIFF=easy|hard
let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const P = { univStn: [126.6390, 37.3860], park: [126.6400, 37.3920], parkStn: [126.6345, 37.3930], ibd: [126.6300, 37.3995], techno: [126.6560, 37.3820], campus: [126.6615, 37.3880],
  jisik: [126.6500, 37.3780], convensia: [126.6440, 37.3890], triple: [126.6590, 37.3810], yonsei: [126.6690, 37.3820], inu: [126.6325, 37.3750], bio: [126.6650, 37.3755], moon: [126.6280, 37.4070],
  apt1: [126.6480, 37.3950], apt2: [126.6550, 37.3930], apt3: [126.6450, 37.3830], apt4: [126.6380, 37.4020], dongchun: [126.6750, 37.4050], yeonsu: [126.6850, 37.4130],
  gGuwol: [126.6990, 37.4150], gJuan: [126.6700, 37.4195], gSeoul: [126.6990, 37.3950], gAirport: [126.6200, 37.4120] };
const stop = (s, k) => { const i = s.stops.findIndex(o => o.key === k); if (i >= 0) return s.stops[i].id; const p = (k === 'gAirport' && s.demand.find(d => d.t === 'g' && d.hw)) || s.project(...P[k]);  if (s.addStop(p.x, p.y, 300)) return null; s.stops[s.stops.length - 1].key = k; return s.stops[s.stops.length - 1].id; };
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
C.GOAL = +process.env.GOAL || 1e9; C.BUS_SPEED = +process.env.SPEED || 150; C.START_MONEY = +process.env.MONEY || 5000000;   // same overrides as the game's Songdo entry
{ const s = withB(new Sim(...DATA)); console.log('gateways snapped:', s.demand.filter(d => d.t === 'g').map(d => d.name).join(', '));
  for (const k in P) { const p = s.project(...P[k]), q = s.previewStop(p.x, p.y, 300); console.log(k.padEnd(10), q ? `R ${q.R | 0} O ${q.O | 0} H ${q.H | 0}` : 'no road'); } }
for (let i = 0; i < 5; i++) play('random 6 stops, 2 lines, 3 buses', s => { randomStops(6)(s); const id = s.stops.map(o => o.id); s.addLine(id.slice(0, 3)); s.addLine(id.slice(3)); s.addBus(s.lines[0]); s.addBus(s.lines[1]); s.addBus(s.lines[0]); }, null, 8);
const MAIN = ['ibd', 'parkStn', 'convensia', 'univStn', 'techno', 'triple'];
play('ibd-park-convensia-univ-techno-triple, 2', s => line(s, MAIN, 2), null, 6);
play('same, 3 buses', s => line(s, MAIN, 3), null, 6);
play('campus: yonsei-campus-apt2-apt1-park, 2', s => line(s, ['yonsei', 'campus', 'apt2', 'apt1', 'park'], 2), null, 6);
play('green feeder apt4-apt1-convensia, 2', s => line(s, ['apt4', 'apt1', 'convensia'], 2, 'green'), null, 6);
play('red: seoul gate-campus-techno-univ, 2', s => line(s, ['gSeoul', 'campus', 'techno', 'univStn'], 2, 'red'), null, 6);
play('red: guwol gate-dongchun-park, 2', s => line(s, ['gGuwol', 'dongchun', 'park'], 2, 'red'), null, 6);
play('main + reinvest', s => line(s, MAIN, 2), reinvest(300000), 10);
const plan = [[['yonsei', 'campus', 'apt2', 'apt1'], 'blue', 'convensia'], [['gSeoul', 'campus'], 'red', 'techno'], [['apt4'], 'green', 'parkStn'], [['bio', 'jisik', 'apt3'], 'blue', 'univStn'], [['gGuwol', 'dongchun'], 'red', 'convensia'], [['inu'], 'green', 'univStn'], [['moon'], 'green', 'ibd']];
play('good player: main, then expand', s => { s.plan = plan.map(p => p.slice()); line(s, MAIN, 2); }, s => {
  if (s.plan.length && s.money > 4 * C.STOP_COST + 2 * 900000 + 300000) { const [keys, type, anchor] = s.plan.shift(); line(s, [...keys, anchor], 2, type); }
  else if (s.plan.length) reinvest(Math.max(1500000, s.buses.length * 70000))(s); else LATE(s); }, 14);
