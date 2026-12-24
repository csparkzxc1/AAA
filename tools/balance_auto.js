// Headless playthroughs for the cities that have no hand-written script:  CITY=jeonju GOAL=1900 node tools/balance_auto.js
// The "good player" here plans by itself: it clusters the heaviest demand, strings each cluster into a line, opens the
// best one first and adds the others as money allows, then hands over to the shared late-game player.
const fs = require('fs'), { Sim, C } = require('../game/sim.js');
const CITY = process.env.CITY || 'jeonju';
const J = f => JSON.parse(fs.readFileSync(__dirname + '/../game/cities/' + CITY + '/data/' + f));
C.GATES = [];
const DATA = [J('roads.json'), J('demand.json'), J('projection.json')], BLD = process.env.NOBLD ? null : J('buildings.json');
const withB = s => { if (BLD) s.setBuildings(BLD); if (process.env.DIFF) s.setDiff(process.env.DIFF, true); s.miniOff = !process.env.MINI; return s; };
let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const LATE = require('./stageplay.js')(C); C.STAGE_K = +process.env.STAGEK || 1;
C.GOAL = +process.env.GOAL || 1e9; C.BUS_SPEED = +process.env.SPEED || 150; C.START_MONEY = +process.env.MONEY || 4000000;
function play(name, setup, think, maxDays = 10) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  const s = withB(new Sim(...DATA)); setup(s);
  while (s.state === 'play' && s.day <= (+process.env.DAYS || maxDays)) { s.update(2); if (think) think(s); }
  console.log(`${name.padEnd(34)} ${s.state.padEnd(5)} day ${String(s.day).padStart(2)} money ${(s.money / 1e4 | 0)}만 stops ${s.stops.length} lines ${s.lines.length} buses ${s.buses.length} stage ${s.stage + 1} cov ${Math.round(s.coverage() * 100)}% pax: ${s.history.map(r => r.pax + (r.grade || '-')).join(' ')}`);
  return s;
}
// candidate stop sites: the heaviest 300 m catchments for homes and for jobs/hubs, kept at least 450 m apart
function sites(s, n) {
  const c = []; for (const d of s.demand) { if (d.t === 'g') continue; const q = s.previewStop(d.x, d.y, 300); if (q) c.push({ x: q.x, y: q.y, R: q.R, J: q.O + 2 * q.H }); }
  const out = [], far = k => out.every(o => (o.x - k.x) ** 2 + (o.y - k.y) ** 2 > 450 * 450);
  for (const key of ['J', 'R']) { let m = 0; for (const k of c.slice().sort((a, b) => b[key] - a[key])) { if (far(k)) { out.push(k); m++; } if (m >= n) break; } }
  return out;
}
// lines: seed with the heaviest free job site, then keep adding the free site that most improves the balance of homes
// and jobs on the line per metre of detour (commuters need both ends on one line)
function plan(s, nLines, per) {
  const S = sites(s, Math.ceil(nLines * per * 0.7)), used = new Set(), L = [], R = +process.env.REACH || 1800 / (s.mx || 1);
  for (let k = 0; k < nLines; k++) {
    let cur = null; for (const o of S) if (!used.has(o) && (!cur || o.J > cur.J)) cur = o; if (!cur) break;
    const ln = [cur]; used.add(cur); let r = cur.R, j = cur.J;
    while (ln.length < per) { let b = null, bs = 0; for (const o of S) if (!used.has(o)) { const q = Math.hypot(o.x - cur.x, o.y - cur.y); if (q > R) continue;
        const sc = (Math.min(r + o.R, j + o.J) - Math.min(r, j) + 0.15 * (o.R + o.J)) / (q + 300); if (sc > bs) { bs = sc; b = o; } }
      if (!b) break; ln.push(b); used.add(b); cur = b; r += b.R; j += b.J; }
    if (ln.length >= 3) L.push(ln);
  }
  return L;
}
const mk = (s, ln, nb, type = 'blue') => { const ids = []; for (const o of ln) { if (o.id == null) { const n0 = s.stops.length; if (s.addStop(o.x, o.y, 300) || s.stops.length === n0) continue; o.id = s.stops[s.stops.length - 1].id; } ids.push(o.id); }
  if (ids.length < 2 || s.addLine(ids, type)) return null; const l = s.lines[s.lines.length - 1]; for (let i = 0; i < nb; i++) s.addBus(l); return l; };
const reinvest = reserve => s => { let best = null, bq = 25;
  for (const l of s.lines) { const q = l.stops.reduce((a, id) => a + s.stopOf(id).waiting, 0) / (l.buses + 1); if (q > bq) { bq = q; best = l; } }
  if (best && s.money >= C.TYPES[best.type || 'blue'].cost + reserve) s.addBus(best); };
const randomStops = n => s => { let k = 0; while (k < n) { const e = s.edges[rnd() * s.edges.length | 0]; if (e.tun) continue; if (!s.addStop(e.x[0], e.y[0], 50)) k++; } };
for (let i = 0; i < 5; i++) play('random 6 stops, 2 lines, 3 buses', s => { randomStops(6)(s); const id = s.stops.map(o => o.id); s.addLine(id.slice(0, 3)); s.addLine(id.slice(3)); s.addBus(s.lines[0]); s.addBus(s.lines[1]); s.addBus(s.lines[0]); }, null, 8);
play('best line only, 2 buses', s => mk(s, plan(s, 1, 5)[0], 2), null, 6);
play('best line + reinvest', s => mk(s, plan(s, 1, 5)[0], 2), reinvest(300000), 10);
const PER = +process.env.PER || 5, NB = +process.env.NB || 2;
play('good player: best line, expand', s => { s.plan = plan(s, 5, PER); mk(s, s.plan.shift(), NB); }, s => {
  const last = s.history[s.history.length - 1], bad = last && last.grade === 'D' && s.day > 2, keep = Math.max(300000, s.buses.length * 70000);
  if (bad && s.plan.length) return reinvest(keep + 400000)(s);                                   // fix the service before growing
  if (s.plan.length && s.money > PER * C.STOP_COST + NB * C.BUS_COST + Math.max(300000, s.buses.length * (+process.env.CUSH || 45000))) { const ln = s.plan.shift(), a = ln[ln.length - 1]; let hub = null, hd = 1e18;
    for (const o of s.stops) { const q = Math.hypot(o.x - a.x, o.y - a.y); if (q < hd) { hd = q; hub = o; } } if (hub) ln.push({ id: hub.id }); mk(s, ln, NB); }   // end each new line on an existing stop
  else if (s.plan.length) reinvest(Math.max(1200000, s.buses.length * 70000))(s); else LATE(s); }, 24);
