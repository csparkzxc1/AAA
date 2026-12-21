// Headless playthroughs on the Geomdan map:  node tools/balance_geomdan.js   (GOAL=n to test a goal)
const fs = require('fs'), { Sim, C } = require('../game/sim.js');
const J = f => JSON.parse(fs.readFileSync(__dirname + '/../game/cities/geomdan/data/' + f));
C.GATES = [['서울 강서 방면', 126.7440, 37.5680], ['김포 방면', 126.7000, 37.6290], ['청라·서구청 방면', 126.6700, 37.5610], ['검단산단·강화 방면', 126.6410, 37.6000], ['계양·부평 방면', 126.7300, 37.5610]];
C.GROW = (process.env.GROW || '0.6,0.1,1.3').split(',').map(Number);
const DATA = [J('roads.json'), J('demand.json'), J('projection.json')], BLD = process.env.NOBLD ? null : J('buildings.json');
const withB = s => { if (BLD) s.setBuildings(BLD); if (process.env.DIFF) s.setDiff(process.env.DIFF, true); s.miniOff = !process.env.MINI;   /* MINI=1 turns the mini events on */ return s; };   // DIFF=easy|hard
let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const P = { sageori: [126.6570, 37.6017], wanjeong: [126.6730, 37.5925], majeon: [126.6660, 37.5975], ara: [126.7130, 37.5930], jungang: [126.7090, 37.6040], hosu: [126.7200, 37.6130],
  gyeyang: [126.7365, 37.5713], wondang: [126.6900, 37.5960], dangha: [126.6730, 37.5850], bullo: [126.6880, 37.6080], araS: [126.7080, 37.5860], araE: [126.7230, 37.5980],
  wanggil: [126.6500, 37.5950], geumgok: [126.6600, 37.6120], gSeoul: [126.7440, 37.5680], gGimpo: [126.7000, 37.6290], gCheongna: [126.6700, 37.5610] };
const stop = (s, k) => { const i = s.stops.findIndex(o => o.key === k); if (i >= 0) return s.stops[i].id; const p = s.project(...P[k]); if (s.addStop(p.x, p.y, 300)) return null; s.stops[s.stops.length - 1].key = k; return s.stops[s.stops.length - 1].id; };
const line = (s, keys, nb, type = 'blue') => { const ids = keys.map(k => stop(s, k)).filter(v => v !== null); const e = s.addLine(ids, type); if (e) { console.log('  !', e); return null; } const l = s.lines[s.lines.length - 1]; for (let i = 0; i < nb; i++) s.addBus(l); return l; };
const LATE = require('./stageplay.js')(C); C.STAGE_K = +process.env.STAGEK || 1;
function play(name, setup, think, maxDays = 10) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  const s = withB(new Sim(...DATA)); setup(s);
  while (s.state === 'play' && s.day <= (+process.env.DAYS || maxDays)) { s.update(2); if (think) think(s); }
  console.log(`${name.padEnd(38)} ${s.state.padEnd(5)} day ${String(s.day).padStart(2)} money ${(s.money / 1e4 | 0)}만 stops ${s.stops.length} lines ${s.lines.length} buses ${s.buses.length} stage ${s.stage + 1} cov ${Math.round(s.coverage() * 100)}% pax: ${s.history.map(r => r.pax + (r.grade || "-") + "(" + Math.round((r.income - r.cost) / 1e4) + ")").join(" ")}`);
  return s;
}
const reinvest = reserve => s => { let best = null, bq = 25;
  for (const l of s.lines) { const q = l.stops.reduce((a, id) => a + s.stopOf(id).waiting, 0) / (l.buses + 1); if (q > bq) { bq = q; best = l; } }
  if (best && s.money >= C.TYPES[best.type || 'blue'].cost + reserve) s.addBus(best); };
const randomStops = n => s => { let k = 0; while (k < n) { const e = s.edges[rnd() * s.edges.length | 0]; if (e.tun) continue; if (!s.addStop(e.x[0], e.y[0], 50)) k++; } };
C.GOAL = +process.env.GOAL || 1e9; C.BUS_SPEED = +process.env.SPEED || 188; C.START_MONEY = +process.env.MONEY || 6000000;   // same overrides as the game's Geomdan entry
{ const s = withB(new Sim(...DATA)); console.log('gateways snapped:', s.demand.filter(d => d.t === 'g').map(d => d.name).join(', '));
  for (const k in P) { const p = s.project(...P[k]), q = s.previewStop(p.x, p.y, 300); console.log(k.padEnd(10), q ? `R ${q.R | 0} O ${q.O | 0} H ${q.H | 0}` : 'no road'); } }
for (let i = 0; i < 5; i++) play('random 6 stops, 2 lines, 3 buses', s => { randomStops(6)(s); const id = s.stops.map(o => o.id); s.addLine(id.slice(0, 3)); s.addLine(id.slice(3)); s.addBus(s.lines[0]); s.addBus(s.lines[1]); s.addBus(s.lines[0]); }, null, 8);
const MAIN = ['sageori', 'majeon', 'wanjeong', 'wondang', 'ara'];
play('old town-new town: sageori-wanjeong-ara, 2', s => line(s, MAIN, 2), null, 6);
play('same, 3 buses', s => line(s, MAIN, 3), null, 6);
play('new town: hosu-jungang-ara-gyeyang, 2', s => line(s, ['hosu', 'jungang', 'ara', 'gyeyang'], 2), null, 6);
play('green feeder dangha-wanjeong-majeon, 2', s => line(s, ['dangha', 'wanjeong', 'majeon'], 2, 'green'), null, 6);
play('red: seoul gate-gyeyang-ara-jungang, 2', s => line(s, ['gSeoul', 'gyeyang', 'ara', 'jungang'], 2, 'red'), null, 6);
play('red: cheongna gate-dangha-wanjeong, 2', s => line(s, ['gCheongna', 'dangha', 'wanjeong'], 2, 'red'), null, 6);
play('main + reinvest', s => line(s, MAIN, 2), reinvest(300000), 10);
const plan = [[['hosu', 'jungang'], 'blue', 'ara'], [['gSeoul', 'gyeyang'], 'red', 'ara'], [['dangha'], 'green', 'wanjeong'], [['bullo', 'geumgok'], 'green', 'sageori'], [['gCheongna', 'dangha'], 'red', 'wanjeong'], [['araE', 'araS'], 'green', 'ara'], [['gGimpo', 'hosu'], 'red', 'jungang']];
play('good player: main, then expand', s => { s.plan = plan.map(p => p.slice()); line(s, MAIN, 2); }, s => {
  if (s.plan.length && s.money > 4 * C.STOP_COST + 2 * 900000 + 300000) { const [keys, type, anchor] = s.plan.shift(); line(s, [...keys, anchor], 2, type); }
  else if (s.plan.length) reinvest(Math.max(1500000, s.buses.length * 70000))(s); else LATE(s); }, 14);
