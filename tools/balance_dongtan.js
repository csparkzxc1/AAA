// Headless playthroughs on the Dongtan map:  node tools/balance_dongtan.js   (GOAL=n to test a goal)
const fs = require('fs'), { Sim, C } = require('../game/sim.js');
const J = f => JSON.parse(fs.readFileSync(__dirname + '/../game/cities/dongtan/data/' + f));
C.GATES = [['기흥IC · 서울 강남 방면', 127.1025, 37.2225, 2], ['동탄원천로 · 수원 영통 방면', 127.0502, 37.2288, 0, 15], ['효행로 · 병점역 방면', 127.0415, 37.2128, 0, 19], ['동부대로 · 오산 방면', 127.0812, 37.1566, 0, 15], ['용구대로 · 용인 기흥 방면', 127.1180, 37.2287, 0, 20]];
const DATA = [J('roads.json'), J('demand.json'), J('projection.json')], BLD = process.env.NOBLD ? null : J('buildings.json');
const withB = s => { if (BLD) s.setBuildings(BLD); if (process.env.DIFF) s.setDiff(process.env.DIFF, true); s.miniOff = !process.env.MINI;   /* MINI=1 turns the mini events on */ return s; };   // DIFF=easy|hard
let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const P = { stn: [127.0957, 37.2003], samsung: [127.0620, 37.2200], samsungS: [127.0650, 37.2120], meta: [127.0720, 37.2010], hallym: [127.0760, 37.2165], techno: [127.1030, 37.2120],
  north: [127.0990, 37.2070], lake: [127.1080, 37.1690], central: [127.0640, 37.2030], cheonggye: [127.1180, 37.2000], neung: [127.0580, 37.1950], bansong: [127.0700, 37.2080],
  yeongcheon: [127.1050, 37.2150], osan: [127.1120, 37.1900], mokdong: [127.1250, 37.1850], sancheok: [127.1150, 37.1720], jangji: [127.1300, 37.1650], seokwoo: [127.0780, 37.2100],
  gSeoul: [127.0880, 37.2290], gSuwon: [127.0502, 37.2288], gByeongjeom: [127.0415, 37.2128] };
const stop = (s, k) => { const i = s.stops.findIndex(o => o.key === k); if (i >= 0) return s.stops[i].id; const p = (k === 'gSeoul' && s.demand.find(d => d.t === 'g' && d.hw)) || s.project(...P[k]);  if (s.addStop(p.x, p.y, 300)) return null; s.stops[s.stops.length - 1].key = k; return s.stops[s.stops.length - 1].id; };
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
C.GOAL = +process.env.GOAL || 1e9; C.BUS_SPEED = +process.env.SPEED || 188; C.START_MONEY = +process.env.MONEY || 6000000;   // same overrides as the game's Dongtan entry
{ const s = withB(new Sim(...DATA)); console.log('gateways snapped:', s.demand.filter(d => d.t === 'g').map(d => d.name).join(', '));
  for (const k in P) { const p = s.project(...P[k]), q = s.previewStop(p.x, p.y, 300); console.log(k.padEnd(10), q ? `R ${q.R | 0} O ${q.O | 0} H ${q.H | 0}` : 'no road'); } }
for (let i = 0; i < 5; i++) play('random 6 stops, 2 lines, 3 buses', s => { randomStops(6)(s); const id = s.stops.map(o => o.id); s.addLine(id.slice(0, 3)); s.addLine(id.slice(3)); s.addBus(s.lines[0]); s.addBus(s.lines[1]); s.addBus(s.lines[0]); }, null, 8);
const MAIN = ['stn', 'seokwoo', 'meta', 'samsungS', 'samsung'];
play('station-meta-samsung, 2', s => line(s, MAIN, 2), null, 6);
play('same, 3 buses', s => line(s, MAIN, 3), null, 6);
play('dongtan2: lake-osan-stn-north-techno, 2', s => line(s, ['lake', 'osan', 'stn', 'north', 'techno'], 2), null, 6);
play('green feeder neung-central-meta, 2', s => line(s, ['neung', 'central', 'meta'], 2, 'green'), null, 6);
play('red: seoul gate-techno-stn, 2', s => line(s, ['gSeoul', 'techno', 'stn'], 2, 'red'), null, 6);
play('red: suwon gate-samsung-meta, 2', s => line(s, ['gSuwon', 'samsung', 'meta'], 2, 'red'), null, 6);
play('red: byeongjeom gate-neung-meta-stn, 2', s => line(s, ['gByeongjeom', 'neung', 'meta', 'stn'], 2, 'red'), null, 6);
play('main + reinvest', s => line(s, MAIN, 2), reinvest(300000), 10);
const plan = [[['lake', 'sancheok', 'osan'], 'blue', 'stn'], [['gSeoul', 'techno'], 'red', 'stn'], [['neung', 'central'], 'green', 'meta'], [['yeongcheon', 'techno', 'north'], 'blue', 'stn'], [['gSuwon'], 'red', 'samsung'], [['mokdong', 'cheonggye'], 'green', 'stn'], [['hallym', 'bansong'], 'green', 'meta']];
play('good player: main, then expand', s => { s.plan = plan.map(p => p.slice()); line(s, MAIN, 2); }, s => {
  if (s.plan.length && s.money > 4 * C.STOP_COST + 2 * 900000 + 300000) { const [keys, type, anchor] = s.plan.shift(); line(s, [...keys, anchor], 2, type); }
  else if (s.plan.length) reinvest(Math.max(1500000, s.buses.length * 70000))(s); else LATE(s); }, 14);
