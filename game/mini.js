/* Mini events on the map: lost items, packed buses, school trips and landmark stamps.
 * The rules live in sim.js (stepMini, miniTap); this file draws the markers, takes the taps and shows the messages.
 * Loaded after extra.js; shares the page's globals. */
'use strict';
{ const css = document.createElement('style');
  css.textContent = `
  #stampB { top: calc(210px + env(safe-area-inset-top)); width: auto; min-width: 36px; padding: 0 5px; font-size: 12px; font-weight: 700; }
  body.tut #stampB { top: calc(260px + env(safe-area-inset-top)); }
  #tripBar { position: fixed; left: 50%; transform: translateX(-50%); bottom: calc(142px + env(safe-area-inset-bottom)); z-index: 2; display: none; max-width: 92%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    background: rgba(21,21,28,.94); border: 2px solid #f4d840; border-radius: 16px; padding: 5px 12px; font-size: 12px; font-weight: 700; color: #fff; }
  body.boot #stampB, body.boot #tripBar { visibility: hidden; }`;
  document.head.appendChild(css);
  const b = document.createElement('button'); b.id = 'stampB'; b.className = 'sideB'; document.body.appendChild(b);
  const t = document.createElement('button'); t.id = 'tripBar'; document.body.appendChild(t); }

const miniOn = () => store.get('mini', true) && !QS.has('nomini');
const LOST_ICONS = ['👛', '☂️', '🎒', '📱'];
const miniPos = m => m.kind === 'lost' ? { x: m.stop.x, y: m.stop.y, up: 34 } : m.kind === 'full' ? { x: m.bus.x, y: m.bus.y, up: 30 } : null;
const FX = [];   // floating reward texts: { x, y, t, text, col }

function miniAt(x, y, reach) {
  if (!sim || !sim.minis) return null;
  for (const m of sim.minis) { const p = miniPos(m); if (!p || (m.bus && (m.bus.tun || m.bus.out))) continue;
    if (Math.hypot(p.x - x, (p.y - p.up / cam.z) - y) < reach * 1.25) return m; }
  return null;
}
{ const tap0 = tap;
  tap = function (sx, sy) {
    if (!mode && sim && sim.minis.length) { const m = miniAt(cam.x + sx / cam.z, cam.y + sy / cam.z, 28 / cam.z);
      if (m) { const p = miniPos(m); if (sim.miniTap(m)) { FX.push({ x: p.x, y: p.y - p.up / cam.z, t: performance.now(), text: m.kind === 'lost' ? '+₩' + won(m.reward) : '정원 +50%', col: m.kind === 'lost' ? '#f4d840' : '#7ec454' }); return; } } }
    tap0(sx, sy);
  }; }

function bubble(x, y, px, icon, fill, left) {
  const bob = Math.sin(performance.now() / 260 + x) * 2.5 * px, r = 14 * px, cy = y + bob;
  ctx.beginPath(); ctx.moveTo(x, cy + r + 7 * px); ctx.lineTo(x - 6 * px, cy + r - 3 * px); ctx.lineTo(x + 6 * px, cy + r - 3 * px); ctx.closePath(); ctx.fillStyle = '#15151c'; ctx.fill();
  ctx.beginPath(); ctx.arc(x, cy, r, 0, 7); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 2.5 * px; ctx.strokeStyle = '#15151c'; ctx.stroke();
  if (left != null) { ctx.beginPath(); ctx.arc(x, cy, r + 3.5 * px, -Math.PI / 2, -Math.PI / 2 + Math.max(0, Math.min(1, left)) * 2 * Math.PI); ctx.strokeStyle = left < 0.3 ? '#ff6b5e' : '#f4d840'; ctx.lineWidth = 3 * px; ctx.stroke(); }
  ctx.font = `${15 * px}px Jua, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#15151c'; ctx.fillText(icon, x, cy + 1 * px);
  ctx.textBaseline = 'alphabetic';
}
function drawMinis(px, vis) {
  if (!sim || !sim.minis) return;
  const now = performance.now();
  for (const m of sim.minis) {
    const left = (m.until - sim.t) / (m.until - m.born);
    if (m.kind === 'trip') {
      const A = m.from, B = m.to;
      ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.strokeStyle = '#63d2e8'; ctx.globalAlpha = 0.7; ctx.lineWidth = 2.5 * px; ctx.setLineDash([3 * px, 7 * px]); ctx.lineDashOffset = -now / 50 * px; ctx.stroke();
      ctx.setLineDash([]); ctx.lineDashOffset = 0; ctx.globalAlpha = 1;
      if (vis(A.x, A.y, 80)) bubble(A.x, A.y - 30 * px, px, '🎒', A.stop ? '#7ec454' : '#63d2e8', left);
      if (vis(B.x, B.y, 80)) bubble(B.x, B.y - 30 * px, px, '🏁', B.stop ? '#7ec454' : '#63d2e8', left);
      continue;
    }
    const p = miniPos(m); if (!p || !vis(p.x, p.y, 80) || (m.bus && (m.bus.tun || m.bus.out))) continue;
    if (m.kind === 'lost') bubble(p.x, p.y - p.up * px, px, LOST_ICONS[m.item] || '👛', '#fff8e6', left);
    else bubble(p.x, p.y - p.up * px, px, '🈵', '#ff9f8a', left);
  }
  // unstamped landmarks carry a small grey stamp; stamped ones a gold one
  if (miniOn() && cam.z > 0.3) sim.landmarks().forEach((d, i) => { if (!vis(d.x, d.y, 60)) return; const ok = sim.stamps.includes(i);
    ctx.font = `${13 * px}px Jua, sans-serif`; ctx.textAlign = 'center'; ctx.globalAlpha = ok ? 1 : 0.55; ctx.fillText(ok ? '🏅' : '📍', d.x + 14 * px, d.y - 8 * px); ctx.globalAlpha = 1; });
  for (let i = FX.length - 1; i >= 0; i--) { const f = FX[i], u = (now - f.t) / 1100; if (u >= 1) { FX.splice(i, 1); continue; }
    ctx.globalAlpha = 1 - u * u; ctx.font = `bold ${15 * px}px Jua, sans-serif`; ctx.textAlign = 'center'; ctx.lineWidth = 3.5 * px; ctx.strokeStyle = '#15151c';
    const y = f.y - u * 34 * px; ctx.strokeText(f.text, f.x, y); ctx.fillStyle = f.col; ctx.fillText(f.text, f.x, y); ctx.globalAlpha = 1; }
}
{ const d0 = window.drawExtra; window.drawExtra = function (px, vis) { if (d0) d0(px, vis); drawMinis(px, vis); }; }

const clockLeft = sec => { const s = Math.max(0, Math.round(sec)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function stampList() {
  const L = sim.landmarks(), M = sim.C.MINI;
  toast(`🏅 <b>명소 스탬프 ${sim.stamps.length}/${L.length}</b><br>` + L.map((d, i) => `${sim.stamps.includes(i) ? '✅' : '⬜'} ${esc(d.name)}`).join('<br>') +
    `<br><small>명소 옆에 정류장을 두고 버스를 운행하면 찍힙니다 · 하나에 ₩${won(M.STAMP)}, 다 모으면 ₩${won(M.STAMP_ALL)}과 금색 지붕 버스</small>`, 6000);
  const next = L.find((d, i) => !sim.stamps.includes(i)); if (next) lookAt(next.x, next.y);
}
$('stampB').onclick = stampList;
$('tripBar').onclick = () => { const m = sim.minis.find(q => q.kind === 'trip'); if (!m) return; const d = m.from.stop && !m.to.stop ? m.to : m.from; lookAt(d.x, d.y);
  toast(`🎒 <b>수학여행단 ${m.n}명</b><br>${esc(m.from.name)} → ${esc(m.to.name)}<br>두 곳을 버스로 이으면 성공 · 보상 ₩${won(m.reward)}<br><small>정류장을 300m 안에 두고, 버스가 다니는 노선으로 이어 주세요 (환승 가능)</small>`, 5000); };

// events from the rules -> messages and sounds; also keeps the on/off switch, the stamp button and the trip bar current
{ const hud1 = hud; let lastUi = 0;
  hud = function () {
    if (sim) {
      sim.miniOff = !miniOn();
      for (const ev of sim.events) {
        const m = ev.m;
        if (ev.type === 'miniNew') { if (window.SFX) SFX.note();
          if (m.kind === 'trip') toast(`🎒 <b>수학여행단 ${m.n}명</b><br>${esc(m.from.name)} → ${esc(m.to.name)}<br>${clockLeft((m.until - sim.t) / speed)} 안에 버스로 이어 주세요 · 보상 ₩${won(m.reward)}`, 5000);
          else if (!store.get('miniSeen_' + m.kind, false)) { store.set('miniSeen_' + m.kind, true);
            toast(m.kind === 'lost' ? `${LOST_ICONS[m.item]} <b>분실물</b>이 정류장에 있습니다<br><small>말풍선을 탭하면 주인을 찾아 주고 사례금을 받습니다</small>` : `🈵 <b>만차 버스</b>가 있습니다<br><small>말풍선을 탭하면 잠시 정원이 50% 늘어납니다</small>`, 4500); } }
        else if (ev.type === 'miniDone') { if (window.SFX) SFX.coin();
          if (m.kind === 'trip') toast(`🎒 <b>수학여행 성공!</b> ${esc(m.from.name)} → ${esc(m.to.name)}<br>승객 +${m.n}명 · 보상 ₩${won(m.reward)}`, 4000); }
        else if (ev.type === 'miniFail') { if (window.SFX) SFX.bad(); toast(`🎒 수학여행단이 다른 차편을 구했습니다<br><small>${esc(m.from.name)} → ${esc(m.to.name)} 연결 실패</small>`, 3500); }
        else if (ev.type === 'stamp') { if (window.SFX) SFX.coin(); FX.push({ x: ev.d.x, y: ev.d.y - 20 / cam.z, t: performance.now(), text: '🏅 스탬프!', col: '#f4d840' });
          toast(`🏅 <b>명소 스탬프 ${ev.n}/${ev.of}</b> · ${esc(ev.d.name)}<br>보상 ₩${won(ev.reward)}`, 3500); }
        else if (ev.type === 'stampAll') toast(`🏆 <b>명소 스탬프를 모두 모았습니다!</b><br>보상 ₩${won(ev.reward)} · 모든 버스에 금색 지붕 띠가 생깁니다`, 6000);
      }
      const now = performance.now();
      if (now - lastUi > 400) { lastUi = now; const on = miniOn() && started, L = sim.landmarks();
        $('stampB').style.display = on && L.length ? 'block' : 'none'; $('stampB').textContent = `🏅${sim.stamps.length}/${L.length}`;
        const m = on && sim.minis.find(q => q.kind === 'trip'), bar = $('tripBar');
        bar.style.display = m && !mode && !sel ? 'block' : 'none';
        if (m) bar.textContent = `🎒 ${m.from.name} → ${m.to.name} · ${clockLeft((m.until - sim.t) / speed)}`; }
    }
    hud1();
  }; }

// start screen: an on/off switch next to the season switch
{ const boot0 = window.bootExtra;
  window.bootExtra = function () { if (boot0) boot0();
    const row = $('xferRow'); if (!row || $('miniTg')) return;
    const b = document.createElement('button'); b.type = 'button'; b.id = 'miniTg'; row.appendChild(b);
    const show = () => { b.textContent = miniOn() ? '🎒 미니 이벤트 켜짐' : '🎒 미니 이벤트 꺼짐'; };
    b.onclick = () => { store.set('mini', !miniOn()); show(); }; show(); }; }
