// Late-game moves for the scripted "good player", shared by the balance tools: once its fixed plan is used up it
// keeps the books positive, then works on whatever the current stage still lacks (running lines, coverage, passengers).
module.exports = C => { if (process.env.NOSAT) C.SAT.LO = C.SAT.HI = 1; if (process.env.SATR) [C.SAT.LO, C.SAT.HI] = process.env.SATR.split(',').map(Number); if (process.env.NOSCALE) C.SCALE.MIN = 1; return s => {
  const last = s.history[s.history.length - 1], net = last ? last.income - last.cost : 1, I = s.stageInfo(), need = k => I.parts.find(p => p.k === k && !p.ok);
  if (s._lateT && s.t - s._lateT < 20) return; s._lateT = s.t;                      // one decision every 20 game seconds
  const prev = s.history[s.history.length - 2], net2 = prev ? prev.income - prev.cost : 1;
  if (process.env.PEAK) for (const l of s.lines) if (l.buses >= 4 && l.plan !== 'peak') s.setPlan(l, 'peak');   // half of a big fleet rests off-peak
  if (net < 0 && net2 < 0 && s._cutDay !== s.day) { s._cutDay = s.day;                // two losing days running: sell the least useful bus
    let w = null, wq = 1e9; for (const l of s.lines) if (l.buses > 1) { const q = l.stops.reduce((x, id) => x + s.stopOf(id).waiting, 0) / l.buses; if (q < wq) { wq = q; w = l; } } if (w) s.removeBus(w); return; }
  const keep = Math.max(800000, s.buses.length * 70000);                              // running costs are paid all day, fares come in waves: a big fleet needs a cushion
  if (net < 0 && s.money < 1500000 + keep) return;                                           // losing money: sit tight
  const served = d => d.stop && d.stop.lines && d.stop.lines.some(l => l.buses > 0);
  if ((need('cover') || need('lines')) && s.money > 800000 + keep) {                        // a short feeder from the heaviest unserved homes/offices to the nearest served stop
    let best = null; for (const d of s.demand) if ((d.t === 'r' || d.t === 'o') && !d._no && !served(d) && (!best || d.w > best.w)) best = d;
    const hubs = s.stops.filter(o => o.lines && o.lines.some(l => l.buses > 0)); if (!best || !hubs.length) return;
    const n0 = s.stops.length; if (s.addStop(best.x, best.y, 300) || s.stops.length === n0) { best._no = true; return; }
    const a = s.stops[s.stops.length - 1]; let hub = null, hd = 1e18; for (const h of hubs) { const q = (h.x - a.x) ** 2 + (h.y - a.y) ** 2; if (q < hd) { hd = q; hub = h; } }
    const line = hub.lines.find(l => l.buses > 0), ids = line.stops.slice(), at = ids.indexOf(hub.id);
    if (!need('lines') && ids.length < 9) { ids.splice(at === 0 ? 0 : at + 1, 0, a.id); if (!s.setLineStops(line, ids)) return; }   // stretch the line by one stop
    if (!s.addLine([a.id, hub.id])) s.addBus(s.lines[s.lines.length - 1]);
    return; }
  if (s.money < C.BUS_COST + keep) return;
  let bl = null, bq = need('pax') ? 12 : 25; for (const l of s.lines) { const q = l.stops.reduce((x, id) => x + s.stopOf(id).waiting, 0) / (l.buses + 1); if (q > bq) { bq = q; bl = l; } }
  if (bl) s.addBus(bl);
}; };
