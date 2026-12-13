// Headless playthroughs to check the balance:  node tools/balance.js
const fs = require('fs'), { Sim, C } = require('../game/sim.js');
const J = f => JSON.parse(fs.readFileSync(__dirname + '/../game/data/' + f));
const DATA = [J('roads.json'), J('demand.json'), J('projection.json')];
let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;

const P = {  // lon, lat
  seoulStn: [126.9722, 37.5557], namdaemun: [126.9774, 37.5597], hoehyeon: [126.9822, 37.5609], myeongdong: [126.9858, 37.5650],
  euljiro1: [126.9826, 37.5660], cityhall: [126.9772, 37.5657], euljiro3: [126.9915, 37.5663], euljiro4: [126.9979, 37.5667],
  ddp: [127.0079, 37.5665], sindang: [127.0175, 37.5657], cheonggu: [127.0138, 37.5602], yaksu: [127.0106, 37.5543],
  dongguk: [127.0052, 37.5590], chungmuro: [126.9944, 37.5613], jongno3: [126.9917, 37.5704], jonggak: [126.9830, 37.5702],
  gwanghwamun: [126.9769, 37.5708], seodaemun: [126.9667, 37.5657], chungjeongno: [126.9637, 37.5598],
  huam: [126.9772, 37.5497], haebang: [126.9853, 37.5450], sookmyung: [126.9722, 37.5452], oksu: [127.0165, 37.5430], geumho: [127.0158, 37.5482],
};
function mk() { return new Sim(...DATA); }
function stopAt(s, key) { const p = s.project(...P[key]); const e = s.addStop(p.x, p.y, 300); return e ? null : s.stops.length - 1; }
function line(s, keys) { const ids = keys.map(k => stopAt(s, k)).filter(v => v !== null); return ids.length >= 2 && !s.addLine(ids) ? s.lines[s.lines.length - 1] : null; }

/** run until win / lose / maxDays; `think` is called every 2 s of game time to act like a player */
function play(name, setup, think, maxDays = 14) {
  const s = mk(); setup(s);
  while (s.state === 'play' && s.day <= maxDays) { s.update(2); if (think) think(s); }
  const h = s.history.map(r => `${r.pax}${r.grade || '-'}`).join(' ');
  console.log(`${name.padEnd(34)} ${s.state.padEnd(5)} day ${String(s.day).padStart(2)}  money ${(s.money / 1e4 | 0)}만  stops ${s.stops.length} lines ${s.lines.length} buses ${s.buses.length}  pax/day: ${h}`);
  return s;
}
// a sensible player: adds a bus to the line with the longest queues whenever there is spare cash
const reinvest = reserve => s => {
  if (s.money < C.BUS_COST + reserve) return;
  let best = null, bq = 25;
  for (const l of s.lines) { const q = l.stops.reduce((a, id) => a + s.stops[id].waiting, 0) / (l.buses + 1); if (q > bq) { bq = q; best = l; } }
  if (best) s.addBus(best);
};
const randomStops = n => s => { let k = 0; while (k < n) { const e = s.edges[rnd() * s.edges.length | 0]; if (e.tun) continue; if (!s.addStop(e.x[0], e.y[0], 50)) k++; } };

console.log(`C: fare ${C.FARE} stop ${C.STOP_COST} bus ${C.BUS_COST} run ${C.BUS_RUN}/day start ${C.START_MONEY} KC ${C.KC} KH ${C.KH}`);
for (let i = 0; i < 4; i++) play('random: 6 stops, 2 lines, 3 buses', s => { randomStops(6)(s); s.addLine([0, 1, 2]); s.addLine([3, 4, 5]); s.addBus(s.lines[0]); s.addBus(s.lines[1]); s.addBus(s.lines[0]); }, null, 10);
for (let i = 0; i < 3; i++) play('random + keeps buying buses', s => { randomStops(8)(s); s.addLine([0, 1, 2, 3]); s.addLine([4, 5, 6, 7]); s.addBus(s.lines[0]); s.addBus(s.lines[1]); }, s => { if (s.money > C.BUS_COST) s.addBus(s.lines[s.buses.length % 2]); }, 10);
play('outskirts residential only', s => { const l = line(s, ['oksu', 'geumho', 'yaksu', 'cheonggu']); s.addBus(l); s.addBus(l); s.addBus(l); }, null, 10);
play('CBD line, 3 buses, no growth', s => { const l = line(s, ['seoulStn', 'namdaemun', 'hoehyeon', 'myeongdong', 'euljiro1', 'euljiro3']); for (let i = 0; i < 3; i++) s.addBus(l); }, null, 6);
play('CBD line + reinvest in buses', s => { const l = line(s, ['seoulStn', 'namdaemun', 'hoehyeon', 'myeongdong', 'euljiro1', 'euljiro3']); for (let i = 0; i < 3; i++) s.addBus(l); }, reinvest(300000), 14);
// a good player: CBD first, then new lines as money allows
const plan = [['sindang', 'cheonggu', 'yaksu', 'dongguk', 'chungmuro'], ['cityhall', 'gwanghwamun', 'jonggak', 'jongno3', 'euljiro4', 'ddp'], ['haebang', 'huam', 'sookmyung'], ['chungjeongno', 'seodaemun']];
play('good player: CBD, then expand', s => { s.plan = plan.map(p => p.slice()); const l = line(s, ['seoulStn', 'namdaemun', 'hoehyeon', 'myeongdong', 'euljiro1', 'euljiro3']); for (let i = 0; i < 3; i++) s.addBus(l); },
  s => {
    if (s.plan.length && s.money > s.plan[0].length * C.STOP_COST + 2 * C.BUS_COST + 400000) {
      // extend from an existing stop so riders can reach the busy centre on one line
      const keys = s.plan.shift(), anchor = s.lines.length % 2 ? 5 : 3;
      const ids = keys.map(k => stopAt(s, k)).filter(v => v !== null);
      if (!s.addLine([...ids, anchor])) { const l = s.lines[s.lines.length - 1]; s.addBus(l); s.addBus(l); }
    } else reinvest(s.plan.length ? 1500000 : 300000)(s);
  }, 20);

// levers: same CBD line with 5 buses for 6 days, one lever moved at a time
const cbd = f => s => { const l = line(s, ['seoulStn', 'namdaemun', 'hoehyeon', 'myeongdong', 'euljiro1', 'euljiro3']); s.money = 6e6; for (let i = 0; i < 5; i++) s.addBus(l); f(s); };
for (const [n, f, th] of [['base', s => {}], ['wage 10만 (strike)', s => s.setWage(1e5)], ['wage 12만', s => s.setWage(12e4)], ['wage 17만', s => s.setWage(17e4)], ['wage 20만', s => s.setWage(2e5)],
  ['maint 1만', s => s.setMaint(1e4)], ['maint 5만', s => s.setMaint(5e4)], ['promo 20만', s => s.setPromo(2e5)], ['promo 40만', s => s.setPromo(4e5)],
  ['fare down to 1900', s => {}, s => s.requestFare(s.fare - 300 < 1900 ? 1900 : s.fare - 300)], ['fare up when allowed', s => {}, s => s.requestFare(s.fare + 300)]])
  play('levers: ' + n, cbd(f), th, 6);
