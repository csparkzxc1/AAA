/* One settings sheet behind a single side button, an undo button for the last purchase, and a tidier start screen.
 * Loaded last; shares the page's globals and the buttons that extra.js and mini.js made. */
'use strict';
{ const css = document.createElement('style');
  css.textContent = `
  #sndB, #demB, #stampB, #seaB, #miniTg { display: none !important; }
  #setB { top: calc(118px + env(safe-area-inset-top)); } body.tut #setB { top: calc(176px + env(safe-area-inset-top)); } body.boot #setB, body.boot #undoB { visibility: hidden; }
  #setS { position: fixed; inset: 0; z-index: 25; display: none; align-items: center; justify-content: center; background: rgba(0,0,0,.62); }
  #setS > div { width: min(340px, 90vw); max-height: 88vh; overflow-y: auto; background: #2b2b33; border: 3px solid #f4d840; border-radius: 12px; padding: 14px; }
  #setS h1 { margin: 0 0 10px; font-size: 20px; text-align: center; }
  #setS button { display: flex; justify-content: space-between; align-items: center; width: 100%; min-height: 46px; margin: 0 0 11px; padding: 0 14px; border: 0; border-radius: 9px; background: #4a4a55; color: #fff; font-size: 15px; text-align: left; }
  #setS button b { font-weight: inherit; opacity: .95; } #setS button.on { background: #f4d840; color: #15151c; } #setS button.go { justify-content: center; background: #f4d840; color: #15151c; margin-bottom: 4px; }
  #undoB { position: fixed; left: 10px; top: 42%; z-index: 3; display: none; height: 40px; padding: 0 14px; border: 0; border-radius: 20px; background: #f4d840; color: #15151c; font-size: 14px; font-weight: 800; }
  #moreB { height: 38px; border: 2px solid #4a4a55; border-radius: 9px; background: #2b2b33; color: #fff; font-size: 13px; }
  #nameForm.fold #slotRow, #nameForm.fold #slotMsg, #nameForm.fold #xferRow { display: none; }`;
  document.head.appendChild(css);
  const mk = (tag, id, cls, html) => { const e = document.createElement(tag); e.id = id; if (cls) e.className = cls; e.innerHTML = html || ''; document.body.appendChild(e); return e; };
  mk('button', 'setB', 'sideB', '⚙️'); mk('div', 'setS', '', '<div><h1>설정</h1><div id="setL"></div></div>'); mk('button', 'undoB'); }

// ---------------------------------------------------------------- settings
const dayWin = () => store.get('dayWin', true);
function setOpen() {
  const L = $('setL'); L.innerHTML = ''; window.PAUSED = true; $('setS').style.display = 'flex';
  const row = (label, val, on, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = on ? 'on' : ''; b.innerHTML = `<span>${label}</span><b>${val}</b>`; b.onclick = fn; L.appendChild(b); };
  const lm = sim.landmarks();
  row('🔊 소리', SND.on ? '켜짐' : '꺼짐', SND.on, () => { $('sndB').onclick(); setOpen(); });
  row('👥 수요 지도', DEM.on ? '보는 중' : '보기', DEM.on, () => { $('demB').onclick(); setClose(); });
  if (miniOn() && lm.length) row('🏅 명소 스탬프', `${sim.stamps.length}/${lm.length}`, false, () => { setClose(); stampList(); });
  row('🎒 미니 이벤트', miniOn() ? '켜짐' : '꺼짐', miniOn(), () => { store.set('mini', !miniOn()); setOpen(); });
  row('🍂 계절 변화', seasonOn() ? '켜짐' : '꺼짐', seasonOn(), () => { store.set('season', !seasonOn()); setOpen(); });
  row('📋 하루 결산', dayWin() ? '창으로 보기' : '알림만', dayWin(), () => { store.set('dayWin', !dayWin()); setOpen(); });
  row('🎓 튜토리얼', '다시 보기', false, () => { store.set('tutDone', false); store.set('tips', []); setClose(); toast('다음에 새 판을 시작하면 튜토리얼이 다시 나옵니다', 3000); });
  const x = document.createElement('button'); x.type = 'button'; x.className = 'go'; x.textContent = '닫기'; x.onclick = setClose; L.appendChild(x);
}
function setClose() { $('setS').style.display = 'none'; window.PAUSED = false; }
$('setB').onclick = setOpen;
$('setS').onclick = e => { if (e.target === $('setS')) setClose(); };

// ---------------------------------------------------------------- undo the last stop, line or bus (full refund, a few seconds only)
const UNDO = { ref: null, t: 0, MS: 6000 };
$('undoB').onclick = () => { const u = sim.undoable; if (!u) return; const name = { stop: '정류장', line: '노선', bus: '버스' }[u.kind], e = sim.undo();
  UNDO.ref = null; $('undoB').style.display = 'none'; select(null); toast(e || `${name}을(를) 되돌렸습니다${u.cost ? ` · ₩${won(u.cost)} 환불` : ''}`); };
{ const hud2 = hud;
  hud = function () {
    if (sim && started) { const now = performance.now(), u = sim.undoable || null;
      if (u !== UNDO.ref) { UNDO.ref = u; UNDO.t = now; }
      const left = u ? UNDO.MS - (now - UNDO.t) : 0, b = $('undoB');
      if (u && left <= 0) { sim.undoable = null; UNDO.ref = null; }
      const show = left > 0 && sim.state === 'play';
      b.style.display = show ? 'block' : 'none'; if (show) b.textContent = `↩ 되돌리기 ${Math.ceil(left / 1000)}`;
      $('setB').style.display = 'block'; }
    hud2();
  }; }

// ---------------------------------------------------------------- start screen: slots and export tucked behind one button
{ const boot1 = window.bootExtra;
  window.bootExtra = function () { if (boot1) boot1();
    const f = $('nameForm'), row = $('slotRow'); if (!row || $('moreB')) return;
    const b = document.createElement('button'); b.type = 'button'; b.id = 'moreB'; f.insertBefore(b, row); f.classList.add('fold');
    const show = () => { b.textContent = f.classList.contains('fold') ? '💾 보관함 · 저장 내보내기 ▾' : '💾 보관함 · 저장 내보내기 ▴'; };
    b.onclick = () => { f.classList.toggle('fold'); show(); }; show(); }; }
