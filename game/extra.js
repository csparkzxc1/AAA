// Extras layered on the game page: tutorial, sound, end-of-day report, line diagnosis,
// demand overlay, seasons, save slots / export, and the home-screen (PWA) hookup.
// Loaded after the page's own script; it only reads the rules (sim) and never changes balance.

// ---------------------------------------------------------------- styles and elements
(() => {
  const css = document.createElement('style');
  css.textContent = `
  .sideB { position: fixed; left: 8px; width: 36px; height: 32px; padding: 0; border: 2px solid #4a4a55; border-radius: 8px; background: rgba(21,21,28,.85); color: #fff; font-size: 16px; line-height: 28px; display: none; }
  .sideB.on { border-color: #f4d840; background: #4a4a55; }
  #sndB { top: calc(118px + env(safe-area-inset-top)); } #demB { top: calc(156px + env(safe-area-inset-top)); }
  #demL { position: fixed; left: 50px; top: calc(160px + env(safe-area-inset-top)); display: none; background: rgba(21,21,28,.9); border-radius: 8px; padding: 5px 9px; font-size: 11px; line-height: 1.5; pointer-events: none; }
  #demL i { display: inline-block; width: 9px; height: 9px; border-radius: 5px; margin: 0 4px 0 0; }
  #tut { position: fixed; left: 8px; right: 8px; top: calc(62px + env(safe-area-inset-top)); z-index: 4; display: none; background: rgba(21,21,28,.96); border: 2px solid #f4d840; border-radius: 10px; padding: 8px 10px; font-size: 14px; line-height: 1.4; }
  #tut b { color: #f4d840; } #tut small { color: #b4b4bc; }
  #tut button { float: right; margin: -2px -2px 4px 8px; height: 28px; padding: 0 10px; border: 0; border-radius: 6px; background: #4a4a55; color: #fff; font-size: 12px; }
  #tut .dots { margin-top: 5px; display: flex; gap: 4px; } #tut .dots i { flex: 1; height: 4px; border-radius: 2px; background: #4a4a55; } #tut .dots i.on { background: #f4d840; }
  #toast { z-index: 3; }
  body.tut #hint { display: none; } body.tut #toast { top: calc(176px + env(safe-area-inset-top)); }
  body.tut #mini, body.tut #miniT { top: calc(176px + env(safe-area-inset-top)); } body.tut #sndB { top: calc(176px + env(safe-area-inset-top)); } body.tut #demB { top: calc(214px + env(safe-area-inset-top)); }
  .pulse { animation: pulse .8s ease-in-out infinite; } @keyframes pulse { 50% { border-color: #f4d840; box-shadow: 0 0 0 4px rgba(244,216,64,.45); } }
  #dayS { position: fixed; inset: 0; z-index: 20; display: none; align-items: center; justify-content: center; background: rgba(0,0,0,.62); }
  #dayS > div { width: min(360px, 92vw); max-height: 88vh; overflow-y: auto; background: #2b2b33; border: 3px solid #f4d840; border-radius: 12px; padding: 14px; font-size: 13px; line-height: 1.5; font-variant-numeric: tabular-nums; }
  #dayS h1 { margin: 0; font-size: 20px; } #dayS .sub { color: #b4b4bc; font-size: 12px; margin-bottom: 8px; }
  #dayS .net { font-size: 30px; font-weight: 800; margin: 2px 0 8px; }
  #dayS .box { background: #15151c; border-radius: 8px; padding: 8px 10px; margin-top: 8px; }
  #dayS .hb { display: flex; align-items: center; gap: 8px; padding: 3px 0; } #dayS .hl { flex: 0 0 44px; color: #b4b4bc; } #dayS .ht { flex: 1; height: 12px; background: #2b2b33; border-radius: 0 4px 4px 0; overflow: hidden; }
  #dayS .ht i { display: block; height: 100%; border-radius: 0 4px 4px 0; } #dayS .hv { flex: 0 0 76px; text-align: right; font-weight: 700; }
  #dayS .todo { border: 2px solid #f4d840; } #dayS .todo b { color: #f4d840; }
  #dayS button { width: 100%; height: 48px; margin-top: 10px; border: 0; border-radius: 8px; background: #f4d840; color: #15151c; font-size: 16px; font-weight: 800; }
  #boot { justify-content: flex-start; overflow-y: auto; -webkit-overflow-scrolling: touch; } #boot > :first-child { margin-top: auto; } #boot > :last-child { margin-bottom: auto; }
  #slotRow { display: flex; gap: 6px; } #slotRow button, #xferRow button { flex: 1; min-width: 0; padding: 6px 2px; border: 2px solid #4a4a55; border-radius: 8px; background: #2b2b33; color: #fff; font-size: 11px; line-height: 1.3; }
  #slotRow button.keep { border-color: #f4d840; } #xferRow { display: flex; gap: 6px; } #slotMsg { font-size: 11px; color: #b4b4bc; text-align: center; margin: -4px 0; }`;
  document.head.appendChild(css);
  const add = (tag, id, html, cls) => { const e = document.createElement(tag); e.id = id; if (cls) e.className = cls; e.innerHTML = html || ''; document.body.appendChild(e); return e; };
  add('button', 'sndB', '🔊', 'sideB'); add('button', 'demB', '👥', 'sideB');
  add('div', 'demL', '<i style="background:#ff9628"></i>주거 <i style="background:#3ca0ff"></i>업무 <i style="background:#fff;border-radius:2px"></i>거점<br>흰 테두리 = 정류장이 닿는 곳 · 원이 클수록 사람이 많음');
  add('div', 'tut'); add('div', 'dayS', '<div id="daySB"></div>');
})();

// ---------------------------------------------------------------- sound (synthesised, nothing to download)
const SND = { ctx: null, on: store.get('snd', true), out: null, rain: null, nextAmb: 0, lastCoin: 0 };
function sndInit() {
  if (SND.ctx) { if (SND.ctx.state === 'suspended') SND.ctx.resume(); return; }
  const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
  try { SND.ctx = new A(); SND.out = SND.ctx.createGain(); SND.out.gain.value = SND.on ? 0.6 : 0; SND.out.connect(SND.ctx.destination); } catch (e) { SND.ctx = null; }
}
function tone(f, d, o = {}) {
  if (!SND.ctx || !SND.on) return; const a = SND.ctx, t = a.currentTime + (o.at || 0), os = a.createOscillator(), g = a.createGain();
  os.type = o.type || 'square'; os.frequency.setValueAtTime(f, t); if (o.to) os.frequency.exponentialRampToValueAtTime(o.to, t + d);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.vol || 0.1, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  os.connect(g); g.connect(SND.out); os.start(t); os.stop(t + d + 0.02);
}
function hiss(d, vol, o = {}) {
  if (!SND.ctx || !SND.on) return null; const a = SND.ctx, n = Math.ceil(a.sampleRate * Math.min(d, 2)), buf = a.createBuffer(1, n, a.sampleRate), ch = buf.getChannelData(0);
  for (let i = 0; i < n; i++) ch[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime + (o.at || 0);
  src.buffer = buf; src.loop = !!o.loop; f.type = o.type || 'lowpass'; f.frequency.value = o.f || 900;
  g.gain.setValueAtTime(o.loop ? vol : 0.0001, t); if (!o.loop) { g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d); }
  src.connect(f); f.connect(g); g.connect(SND.out); src.start(t); if (!o.loop) src.stop(t + d + 0.05);
  return { src, g };
}
const SFX = {
  tap: () => tone(660, 0.05, { vol: 0.05 }),
  stop: () => { tone(180, 0.12, { type: 'triangle', vol: 0.2, to: 90 }); hiss(0.08, 0.08, { f: 1800 }); },
  line: () => [523, 659, 784].forEach((f, i) => tone(f, 0.12, { at: i * 0.09, vol: 0.09 })),
  bus: () => { tone(392, 0.16, { type: 'sawtooth', vol: 0.07 }); tone(494, 0.22, { type: 'sawtooth', vol: 0.07, at: 0.02 }); hiss(0.35, 0.05, { f: 300, at: 0.2 }); },
  coin: () => { tone(988, 0.06, { vol: 0.06 }); tone(1319, 0.14, { vol: 0.06, at: 0.06 }); },
  fare: () => tone(1568, 0.04, { type: 'sine', vol: 0.035 }),
  buy: () => { hiss(0.1, 0.07, { f: 2500 }); [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.1, { at: 0.05 + i * 0.06, vol: 0.07 })); },
  note: () => { tone(880, 0.09, { type: 'sine', vol: 0.09 }); tone(1175, 0.16, { type: 'sine', vol: 0.09, at: 0.1 }); },
  bad: () => { tone(220, 0.18, { type: 'sawtooth', vol: 0.08, to: 150 }); tone(165, 0.3, { type: 'sawtooth', vol: 0.08, at: 0.16, to: 110 }); },
  day: () => [392, 523, 659, 523, 784].forEach((f, i) => tone(f, 0.16, { at: i * 0.11, type: 'triangle', vol: 0.12 })),
  win: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, 0.2, { at: i * 0.13, vol: 0.1 })),
  lose: () => [392, 370, 330, 262].forEach((f, i) => tone(f, 0.3, { at: i * 0.22, type: 'triangle', vol: 0.12 })),
};
function sndAmbient() {   // birds by day, crickets at night, a steady hiss while it rains
  if (!SND.ctx || !started) return; const now = SND.ctx.currentTime, wet = sim.weather === 'rain', dark = nightOf(sim.hour).dark > 0.5;
  const want = SND.on && wet && !document.hidden;
  if (want && !SND.rain) SND.rain = hiss(2, 0.035, { loop: true, f: 2200 });
  if (!want && SND.rain) { try { SND.rain.src.stop(); } catch (e) {} SND.rain = null; }
  if (!SND.on || now < SND.nextAmb || window.PAUSED) return;
  SND.nextAmb = now + 3 + Math.random() * 6;
  if (dark) { for (let i = 0; i < 5; i++) tone(4300, 0.035, { type: 'sine', vol: 0.012, at: i * 0.07 }); }
  else if (sim.weather === 'clear' || sim.weather === 'cloud') { const f = 2400 + Math.random() * 900; for (let i = 0; i < 2 + (Math.random() * 3 | 0); i++) tone(f, 0.07, { type: 'sine', vol: 0.016, at: i * 0.13, to: f * 1.35 }); }
}
addEventListener('pointerdown', e => { sndInit(); if (e.target.closest && e.target.closest('button')) SFX.tap(); }, true);
document.addEventListener('visibilitychange', () => { if (SND.ctx) document.hidden ? SND.ctx.suspend() : (SND.on && SND.ctx.resume()); });
$('sndB').onclick = () => { SND.on = !SND.on; store.set('snd', SND.on); sndInit(); if (SND.out) SND.out.gain.value = SND.on ? 0.6 : 0; $('sndB').textContent = SND.on ? '🔊' : '🔇'; if (SND.on) SFX.note(); };
$('sndB').textContent = SND.on ? '🔊' : '🔇';

// every rule event passes through here once, before the page shows its own messages
{ const hud0 = hud;
  hud = function () {
    if (sim) for (const ev of sim.events) {
      if (ev.type === 'req') SFX.note(); else if (ev.type === 'reqDone' || ev.type === 'mile' || ev.type === 'star') SFX.coin();
      else if (ev.type === 'rescue' || ev.type === 'reqFail') SFX.bad(); else if (ev.type === 'win') SFX.win(); else if (ev.type === 'lose') SFX.lose();
    }
    hud0();
  }; }

// ---------------------------------------------------------------- seasons (a recolour of the map picture; rules are untouched)
const SEASONS = [{ k: 'spring', name: '봄', icon: '🌸', msg: '벚꽃이 피었습니다' }, { k: 'summer', name: '여름', icon: '', msg: '나무가 짙어졌습니다' }, { k: 'autumn', name: '가을', icon: '🍂', msg: '단풍이 들었습니다' }, { k: 'winter', name: '겨울', icon: '⛄', msg: '눈이 쌓였습니다' }];
const SEASON_DAYS = 2;
var SEASON = SEASONS[0];
const seasonOn = () => store.get('season', true) && !QS.has('noseason');
let seasonBudget = 0;
function seasonPaint(t, l, tx, ty) {
  const im = t.img, w = im.width, h = im.height, c = t.cv || document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.drawImage(im, 0, 0);
  let D; try { D = g.getImageData(0, 0, w, h); } catch (e) { return null; }
  const d = D.data, k = SEASON.k, T = proj.tiles.tile, sh = l, ox = tx * T, oy = ty * T, B = bmap;
  for (let y = 0, i = 0; y < h; y++) {
    const wy = (oy + y) << sh, by = B ? Math.min(B.h - 1, wy * B.s | 0) * B.w : 0;
    for (let x = 0; x < w; x++, i += 4) {
      const r = d[i], gg = d[i + 1], b = d[i + 2];
      if (gg < r + 10 || gg < b + 10) continue;                       // only foliage and grass
      const wx = (ox + x) << sh;
      if (B && B.id[by + Math.min(B.w - 1, wx * B.s | 0)]) continue;  // never a building (green roofs stay green)
      const hsh = ((wx >> 2) * 73856093 ^ (wy >> 2) * 19349663) >>> 0, u = (hsh % 1000) / 1000, light = r > 105;
      if (k === 'autumn') {
        if (light) { d[i] = Math.min(255, gg * 0.82 + 30); d[i + 1] = gg * 0.8 + 10; d[i + 2] = b * 0.7 + 12; }
        else if (u < 0.42) { d[i] = Math.min(255, gg + 62); d[i + 1] = gg * 0.6; d[i + 2] = b * 0.3; }
        else if (u < 0.66) { d[i] = Math.min(255, gg + 46); d[i + 1] = gg * 0.32; d[i + 2] = b * 0.3; }
        else if (u < 0.86) { d[i] = Math.min(255, gg + 70); d[i + 1] = Math.min(255, gg + 22); d[i + 2] = b * 0.35; }
      } else if (k === 'winter') {
        if (light || u < 0.62) { const v = light ? 236 - (u * 14 | 0) : 222 - (u * 30 | 0); d[i] = v; d[i + 1] = v + 4; d[i + 2] = Math.min(255, v + 12); }
        else { d[i] = r * 0.6 + 34; d[i + 1] = gg * 0.55 + 34; d[i + 2] = b * 0.6 + 40; }
      } else if (k === 'spring') {
        if (!light && u < 0.2) { d[i] = 250; d[i + 1] = u < 0.07 ? 236 : 178; d[i + 2] = u < 0.07 ? 244 : 208; }
        else { d[i] = Math.min(255, r + 14); d[i + 1] = Math.min(255, gg + 12); }
      }
    }
  }
  g.putImageData(D, 0, 0); t.cv = c; t.sk = k; return c;
}
function seasonImg(t, l, tx, ty) {
  if (SEASON.k === 'summer' || !t.ok || !bmap) return t.img;
  if (t.sk === SEASON.k) return t.cv;
  if (seasonBudget > 0) { seasonBudget--; return seasonPaint(t, l, tx, ty) || t.img; }
  return t.img;
}
function seasonStep() {
  seasonBudget = 1;
  const s = seasonOn() ? SEASONS[Math.floor((sim.day - 1) / SEASON_DAYS) % 4] : SEASONS[1];
  if (s !== SEASON) { SEASON = s; if (SEEN.started && SEEN.season && seasonOn()) toast(`${s.icon || '☀️'} <b>${s.name}</b>이 왔습니다 · ${s.msg}`, 3000); }
  if (SEEN.started) SEEN.season = true;
}

// ---------------------------------------------------------------- demand overlay and line diagnosis (drawn on the map)
const DEM = { on: false, max: 0 };
$('demB').onclick = () => { DEM.on = !DEM.on; $('demB').classList.toggle('on', DEM.on); $('demL').style.display = DEM.on ? 'block' : 'none'; };
const DCOLS = { r: '#ff9628', o: '#3ca0ff', g: '#ff3b30' };
function drawExtra(px, vis) {
  if (DEM.on) {
    if (!DEM.max) DEM.max = Math.max(1, ...sim.demand.filter(d => d.t === 'r' || d.t === 'o').map(d => d.w));
    ctx.fillStyle = 'rgba(12,12,20,.42)'; ctx.fillRect(cam.x, cam.y, W / cam.z, H / cam.z);
    for (const d of sim.demand) {
      if (!vis(d.x, d.y, 40)) continue;
      const hub = d.t !== 'r' && d.t !== 'o', w = d.w * (d.g || 1), rad = (hub ? 9 : 3 + 9 * Math.sqrt(Math.min(1, w / DEM.max))) * Math.max(px, 0.8);
      ctx.globalAlpha = d.stop ? 0.9 : 0.7; ctx.fillStyle = DCOLS[d.t] || '#ffffff';
      ctx.beginPath(); if (hub) ctx.rect(d.x - rad, d.y - rad, rad * 2, rad * 2); else ctx.arc(d.x, d.y, rad, 0, 7); ctx.fill();
      if (d.stop) { ctx.globalAlpha = 1; ctx.lineWidth = 2 * px; ctx.strokeStyle = '#fff'; ctx.stroke(); }
      else if (hub) { ctx.globalAlpha = 1; ctx.lineWidth = 1.5 * px; ctx.strokeStyle = '#15151c'; ctx.stroke(); }
    }
    ctx.globalAlpha = 1;
  }
  if (editing && editPick !== null) { const s = sim.stopOf(editPick);                                   // the stop picked for moving
    if (s) { const r = (15 + 3 * Math.sin(performance.now() / 160)) * px; ctx.lineWidth = 5 * px; ctx.strokeStyle = '#15151c'; ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 7); ctx.stroke(); ctx.lineWidth = 3 * px; ctx.strokeStyle = '#f4d840'; ctx.stroke(); } }
  const l = sel && (sel.type === 'line' || sel.type === 'ops' || sel.type === 'retype' || sel.type === 'move') && sel.line;
  if (l && sim.lines.includes(l)) {
    const cap = sim.capOf(l); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `bold ${11 * px}px Jua, sans-serif`;
    for (const id of new Set(l.stops)) { const s = sim.stopOf(id); if (!s || !vis(s.x, s.y, 80)) continue;
      const col = s.lostDay > 0 || s.waiting > cap ? '#ff4d3d' : s.waiting > cap / 2 ? '#f4d840' : (s.use || 0) + (s.useY || 0) === 0 && sim.t % 240 > 60 ? '#9a9aa6' : '#53c556';
      ctx.lineWidth = 4 * px; ctx.strokeStyle = '#15151c'; ctx.beginPath(); ctx.arc(s.x, s.y, 17 * px, 0, 7); ctx.stroke();
      ctx.lineWidth = 2.5 * px; ctx.strokeStyle = col; ctx.stroke();
      const txt = s.lostDay > 0 ? `놓침 ${s.lostDay}` : col === '#9a9aa6' ? '한산' : `이용 ${(s.use || 0).toLocaleString()}`, tw = ctx.measureText(txt).width + 8 * px, y = s.y + 28 * px;
      ctx.fillStyle = 'rgba(21,21,28,.9)'; ctx.fillRect(s.x - tw / 2, y - 8 * px, tw, 16 * px); ctx.fillStyle = col; ctx.fillText(txt, s.x, y + px);
    }
    ctx.textBaseline = 'alphabetic';
  }
}
function lineDiag(l) {
  const st = [...new Set(l.stops)].map(id => sim.stopOf(id)).filter(Boolean), cap = sim.capOf(l), veh = l.type === 'tram' ? '전차' : '버스';
  const wait = st.reduce((a, s) => a + s.waiting, 0), lost = st.reduce((a, s) => a + s.lostDay, 0), lostY = st.reduce((a, s) => a + (s.lostPrev || 0), 0);
  let v;
  if (!l.buses) v = ['#ff6b5e', `${veh}가 없습니다 → <b>${veh} +1</b>`];
  else if (lost > 15 || wait > cap * l.buses * 1.5) v = ['#ff6b5e', `${veh} 부족: 대기 ${wait}명 · 오늘 놓침 ${lost}명 → <b>${veh} +1</b>`];
  else if (l.last && l.last.net < 0) v = ['#ff9f1a', `어제 적자 → ${l.buses > 1 ? `<b>${veh} −1</b> 또는 ` : ''}운영 설정의 <b>출퇴근 집중</b>${l.buses > 1 ? '' : ', 아니면 수요 큰 곳으로 정류장 수정'}`];
  else if (l.last && l.last.pax / l.buses < 60) v = ['#f4d840', `한산함(대당 ${Math.round(l.last.pax / l.buses)}명) → 👥 수요 지도를 보고 <b>정류장 수정</b>`];
  else if (lostY > 30) v = ['#f4d840', `어제 ${lostY}명을 놓쳤습니다 → 출퇴근 시간에 ${veh}가 모자랍니다`];
  else v = ['#53c556', l.last ? '양호 — 붉은 고리가 생기는 정류장만 살피세요' : '첫날 운행 중 — 고리 색으로 정류장 상태를 봅니다'];
  return `<br><small><b style="color:${v[0]}">진단</b> ${v[1]}</small>`;
}

// ---------------------------------------------------------------- end-of-day report
function advice(r) {
  const net = r.income - r.cost, C = sim.C, cheap = Math.min(...CONF.types.map(k => C.TYPES[k].cost));
  const withBus = sim.lines.filter(l => l.buses), worst = sim.stops.slice().sort((a, b) => (b.lostPrev || 0) - (a.lostPrev || 0))[0];
  const red = withBus.filter(l => l.last && l.last.net < 0).sort((a, b) => a.last.net - b.last.net)[0], top = withBus.slice().sort((a, b) => (b.last ? b.last.pax : 0) - (a.last ? a.last.pax : 0))[0];
  const no = l => `<b style="color:${l.color}">●${l.no}번</b>`;
  if (!sim.stops.length) return '<b>정류장</b>부터 지으세요. 👥 버튼으로 사람이 많은 곳을 볼 수 있습니다.';
  if (!sim.lines.length) return '정류장을 <b>노선</b>으로 이으세요. 주거지와 업무지·거점을 한 노선에 넣어야 승객이 탑니다.';
  if (!withBus.length) return '노선에 <b>버스</b>를 넣어야 승객을 태웁니다.';
  if (worst && (worst.lostPrev || 0) >= 25 && sim.money >= cheap) { const l = worst.lines && worst.lines[0];
    return `${worst.names && worst.names[0] ? esc(worst.names[0]) + ' 인근 ' : ''}정류장에서 <b>${worst.lostPrev}명</b>이 버스를 못 탔습니다. ${l ? no(l) + ' 노선에 ' : ''}<b>버스를 1대 더</b> 넣으세요.`; }
  if (red) return `${no(red)} 노선이 어제 ₩${won(-red.last.net)} 적자입니다. ${red.buses > 1 ? '버스를 1대 줄이거나 ' : ''}운영 설정에서 <b>출퇴근 집중 배차</b>를 켜 보세요.`;
  if (net < 0) return '지출이 수입보다 큽니다. 승객이 적은 노선의 버스를 줄이고, 수요가 큰 곳으로 정류장을 옮기세요.';
  if (sim.loan && sim.money > sim.loan * 1.5) return `대출 ₩${won(sim.loan)}의 이자가 매일 나갑니다. <b>회사 정보 › 자금</b>에서 갚으세요.`;
  if (r.grade && 'CD'.includes(r.grade)) return `시 평가가 ${r.grade}등급입니다. 놓친 승객을 줄이면 등급과 지원금이 오릅니다.`;
  if (r.pax < sim.goal && sim.money >= cheap * 2) return top && r.lost > r.pax * 0.08 ? `${no(top)} 노선이 가장 붐빕니다. <b>버스를 늘리면</b> 놓치는 승객이 줄어듭니다.` : '자금에 여유가 있습니다. 👥 수요 지도에서 아직 테두리가 없는 큰 원을 찾아 <b>새 노선</b>을 내세요.';
  if (sim.money > 5e6) return '여유 자금으로 정류장 주변 <b>업무용 빌딩</b>을 사 두면 매일 임대료가 들어옵니다.';
  return '순조롭습니다. 목표까지 남은 승객을 채울 노선을 하나 더 구상해 보세요.';
}
function daySummary(r) {
  const C = sim.C, net = r.income - r.cost, mx = Math.max(r.income, r.cost, 1), tot = r.pax + r.lost, pct = Math.min(100, r.pax / sim.goal * 100);
  const bar = (label, v, col) => `<div class="hb"><span class="hl">${label}</span><span class="ht"><i style="width:${Math.max(2, v / mx * 100)}%;background:${col}"></i></span><span class="hv">₩${won(v)}</span></div>`;
  const lines = sim.lines.filter(l => l.last).sort((a, b) => b.last.pax - a.last.pax).slice(0, 4);
  $('daySB').innerHTML = `<h1>${r.day}일차 결산</h1><div class="sub">${esc(boss)} 사장님 · ${CONF.name}${seasonOn() ? ' · ' + SEASON.name : ''} · 내일 ${C.WEATHER[sim.weather][1]} ${C.WEATHER[sim.weather][0]}${sim.fest ? ' · 🎪 ' + esc(sim.fest.name) : ''}</div>
    <div class="net" style="color:${net >= 0 ? '#53c556' : '#ff6b5e'}">${net >= 0 ? '+' : '−'}₩${won(Math.abs(net))}</div>
    ${bar('수입', r.income, '#53c556')}${bar('지출', r.cost, '#ff6b5e')}
    <div class="box"><div class="row"><span>승객 <b>${r.pax.toLocaleString()}명</b> / 목표 ${sim.goal.toLocaleString()}명</span><span>${Math.round(pct)}%</span></div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="row"><span class="dim">놓친 승객</span><span>${r.lost.toLocaleString()}명${tot ? ` (${Math.round(r.lost / tot * 100)}%)` : ''}</span></div>
      ${r.grade ? `<div class="row"><span class="dim">시 평가</span><span><b>${r.grade}</b>등급 · ${!r.subsidy ? '지원금 없음' : r.subsidy > 0 ? '지원금 +₩' + won(r.subsidy) : '과징금 −₩' + won(-r.subsidy)}</span></div>` : ''}
      <div class="row"><span class="dim">자금</span><span>₩${won(sim.money)}</span></div></div>
    ${lines.length ? `<div class="box">${lines.map(l => `<div class="row"><span><i class="sw" style="background:${l.color}"></i>${l.no}번 · ${l.buses}대</span><span>${l.last.pax.toLocaleString()}명 ${signed(l.last.net)}</span></div>`).join('')}</div>` : ''}
    <div class="box todo"><b>내일 할 일</b><br>${advice(r)}</div>
    <button id="daySGo">${r.day + 1}일차 시작</button>`;
  $('dayS').style.display = 'flex'; window.PAUSED = true; SFX.day();
  $('daySGo').onclick = () => { $('dayS').style.display = 'none'; window.PAUSED = false; };
}

// ---------------------------------------------------------------- tutorial and one-time tips
const TUT = { on: false, i: 0, t: 0, shown: -1 };
const TSTEPS = [
  { msg: () => '아래 <b>정류장</b> 버튼을 누르세요.', hl: 'bStop', ok: () => mode === 'stop' || sim.stops.length >= 2 },
  { msg: () => `건물이 많은 길을 탭한 뒤 <b>여기에 설치</b>를 누르세요. 조금 떨어진 곳에 하나 더 짓습니다. <small>(${Math.min(2, sim.stops.length)}/2)</small>`, ok: () => sim.stops.length >= 2 },
  { msg: () => mode === 'line' ? '정류장 두 곳을 차례로 탭하고, <b>노선</b> 버튼을 한 번 더 눌러 완성하세요.' : '이제 <b>노선</b> 버튼을 누르세요.', hl: 'bLine', ok: () => sim.lines.length >= 1 },
  { msg: () => mode === 'bus' ? '지도 위의 색 선(노선)을 탭하면 버스가 한 대 들어갑니다.' : '<b>버스</b> 버튼을 누르세요.', hl: 'bBus', ok: () => sim.buses.length >= 1 },
  { msg: () => '버스가 승객을 태우면 요금이 들어옵니다. 정류장 위 숫자는 기다리는 사람 수입니다.', ok: () => sim.today >= 5 || TUT.t > 25 },
  { msg: () => `준비 끝! 위쪽 <b>오늘 승객</b>이 ${sim.goal.toLocaleString()}명이 되면 1단계 통과입니다(모두 ${sim.C.STAGES.length}단계). 왼쪽 <b>👥</b> 버튼으로 사람이 많은 곳을 찾아 이으세요.`, ok: () => TUT.t > 10 },
];
function tutEnd() { TUT.on = false; store.set('tutDone', true); $('tut').style.display = 'none'; document.body.classList.remove('tut'); for (const b of document.querySelectorAll('.pulse')) b.classList.remove('pulse'); }
function tutStep(dt) {
  if (!TUT.on) return; const S = TSTEPS[TUT.i]; TUT.t += dt;
  if (S.ok()) { TUT.i++; TUT.t = 0; SFX.note(); if (TUT.i >= TSTEPS.length) return tutEnd(); }
  const N = TSTEPS[TUT.i], html = N.msg();
  if (TUT.shown !== TUT.i + html) { TUT.shown = TUT.i + html;
    $('tut').innerHTML = `<button id="tutX">건너뛰기</button>${html}<div class="dots">${TSTEPS.map((_, i) => `<i class="${i <= TUT.i ? 'on' : ''}"></i>`).join('')}</div>`;
    $('tutX').onclick = tutEnd;
    for (const id of ['bStop', 'bLine', 'bBus']) $(id).classList.toggle('pulse', N.hl === id && mode !== { bStop: 'stop', bLine: 'line', bBus: 'bus' }[id]); }
}
const TIPS = store.get('tips', []);
const TIP_LIST = [
  ['speed', () => sim.buses.length && sim.t > 45, '⏩ 오른쪽 위 <b>1x</b> 버튼을 누르면 3배속으로 흐릅니다.'],
  ['diag', () => sim.lines.some(l => l.buses) && sim.t > 90, '🔎 <b>노선을 탭</b>하면 정류장마다 고리 색으로 상태를 보여 주고, 패널에 진단이 나옵니다.'],
  ['loan', () => sim.buses.length && sim.money < 400000 && !sim.loan, '🏦 자금이 빠듯합니다. <b>회사 정보 › 자금</b>에서 대출을 받을 수 있습니다.'],
  ['peak', () => sim.day >= 2 && sim.lines.some(l => l.buses >= 2), '🕗 노선을 탭하고 <b>운영 설정</b>에서 출퇴근 집중 배차를 켜면 낮 시간 운영비가 줄어듭니다.'],
  ['lots', () => sim.money > 5e6 && sim.stops.length, '🏢 자금에 여유가 있습니다. 정류장 근처 <b>업무용 건물을 탭</b>해 사 두면 매일 임대료가 들어옵니다.'],
];
let tipT = 0;
function tipStep(dt) {
  tipT += dt; if (tipT < 2 || TUT.on || !started || window.PAUSED || window.INC || infoTab || $('toast').style.opacity === '1') return; tipT = 0;
  for (const [k, ok, msg] of TIP_LIST) if (!TIPS.includes(k) && ok()) { TIPS.push(k); store.set('tips', TIPS); toast(msg, 6000); SFX.note(); return; }
}

// ---------------------------------------------------------------- per-frame glue
const SEEN = { stops: 0, lines: 0, buses: 0, lots: 0, today: 0, started: false };
function extraTick(dt, run) {
  if (!sim) return;
  seasonStep();
  if (started && !SEEN.started) { SEEN.started = true;
    for (const id of ['sndB', 'demB']) $(id).style.display = 'block';
    SEEN.stops = sim.stops.length; SEEN.lines = sim.lines.length; SEEN.buses = sim.buses.length; SEEN.lots = lotFx.length; SEEN.today = sim.today;
    if (!store.get('tutDone', false) && !sim.stops.length && sim.day === 1 && !QS.has('notut')) { TUT.on = true; TUT.i = 0; TUT.t = 0; $('tut').style.display = 'block'; document.body.classList.add('tut'); }
  }
  if (!started) return;
  if (sim.stops.length > SEEN.stops) SFX.stop(); if (sim.lines.length > SEEN.lines) SFX.line(); if (sim.buses.length > SEEN.buses) SFX.bus(); if (lotFx.length > SEEN.lots) SFX.buy();
  if (sim.today > SEEN.today && SND.ctx && SND.ctx.currentTime - SND.lastCoin > 0.7 && cam.z > 0.5) { SND.lastCoin = SND.ctx.currentTime; SFX.fare(); }
  SEEN.stops = sim.stops.length; SEEN.lines = sim.lines.length; SEEN.buses = sim.buses.length; SEEN.lots = lotFx.length; SEEN.today = sim.today;
  sndAmbient(); tutStep(dt); tipStep(dt);
}

// ---------------------------------------------------------------- save slots, export / import (start screen)
const SLOT = n => 'slot_' + CITY + '_' + n;
const XKEYS = k => /^(save_|slot_)/.test(k) || ['stars', 'records', 'cleared', 'bossName', 'diff', 'city', 'tips', 'tutDone', 'snd', 'season', 'mini', 'dayWin'].includes(k);
function bootExtra() {
  if ($('slotRow')) return slotUI();
  const f = $('nameForm'), mk = (tag, id) => { const e = document.createElement(tag); e.id = id; f.appendChild(e); return e; };
  mk('div', 'slotRow'); mk('div', 'slotMsg'); const x = mk('div', 'xferRow');
  x.innerHTML = '<button type="button" id="expB">⬇ 저장 내보내기</button><button type="button" id="impB">⬆ 저장 가져오기</button><button type="button" id="seaB"></button><input type="file" id="impF" accept=".json,application/json" style="display:none">';
  $('expB').onclick = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (XKEYS(k)) o[k] = localStorage.getItem(k); }
    const blob = new Blob([JSON.stringify({ app: 'bus-tycoon', v: 1, at: new Date().toISOString(), keys: o })], { type: 'application/json' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'bus-tycoon-save.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    $('slotMsg').textContent = `저장 ${Object.keys(o).length}항목을 파일로 내보냈습니다 (bus-tycoon-save.json)`; };
  $('impB').onclick = () => $('impF').click();
  $('impF').onchange = async e => { const file = e.target.files[0]; if (!file) return;
    try { const j = JSON.parse(await file.text()); if (j.app !== 'bus-tycoon' || !j.keys) throw 0; const ks = Object.keys(j.keys).filter(XKEYS);
      if (!confirm(`저장 ${ks.length}항목을 가져옵니다. 이 기기의 같은 항목은 덮어씁니다. 계속할까요?`)) return;
      for (const k of ks) localStorage.setItem(k, String(j.keys[k])); location.reload();
    } catch (err) { $('slotMsg').textContent = '이 파일은 버스 타이쿤 저장 파일이 아닙니다.'; } e.target.value = ''; };
  $('seaB').onclick = () => { store.set('season', !seasonOn()); slotUI(); };
  slotUI();
}
function slotUI() {
  const cur = store.get(SAVE, null), row = $('slotRow'); row.innerHTML = '';
  $('seaB').textContent = seasonOn() ? '🍂 계절 켜짐' : '🍂 계절 꺼짐';
  for (let n = 1; n <= 3; n++) { const s = store.get(SLOT(n), null), b = document.createElement('button'); b.type = 'button';
    b.innerHTML = s && s.sim ? `💾 보관 ${n}<br>${s.sim.day}일차 · ₩${won(s.sim.money)}` : `보관 ${n}<br><span style="color:#b4b4bc">${cur && cur.sim ? '탭하면 지금 판 보관' : '비어 있음'}</span>`;
    b.onclick = () => {
      if (s && s.sim) {
        if (cur && cur.sim && confirm(`보관 ${n}에 지금 판(${cur.sim.day}일차)을 덮어쓸까요?\n[취소]를 누르면 보관 ${n}을 불러올지 묻습니다.`)) { store.set(SLOT(n), cur); $('slotMsg').textContent = `보관 ${n}에 저장했습니다`; return slotUI(); }
        if (confirm(`보관 ${n}(${s.sim.day}일차 · ₩${won(s.sim.money)})을 불러올까요? 이어하기 판은 이 판으로 바뀝니다.`)) { store.set(SAVE, s); $('resumeB').style.display = ''; $('resumeB').click(); }
      } else if (cur && cur.sim) { store.set(SLOT(n), cur); $('slotMsg').textContent = `보관 ${n}에 저장했습니다`; slotUI(); }
    };
    row.appendChild(b); }
  if (!$('slotMsg').textContent) $('slotMsg').textContent = '보관함은 도시마다 3칸 · 내보내기는 모든 도시의 저장과 별을 파일 하나로';
}

// ---------------------------------------------------------------- home-screen app (service worker)
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost') && !QS.has('nosw')) navigator.serviceWorker.register('sw.js').catch(() => {});
