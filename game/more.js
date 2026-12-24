// Campaign map on the start screen and a record card to save or share after a clear. Loaded after ui.js; shares its globals.
'use strict';
// ---------------------------------------------------------------- campaign map: the ten cities on a sketch of the country
{ const css = document.createElement('style'); css.textContent = `
  #camp { width: 100%; margin: -2px 0 -4px; } #camp svg { width: 100%; height: auto; display: block; touch-action: manipulation; }
  #camp .land { fill: #5f8f4e; stroke: #2a2520; stroke-width: 2; stroke-linejoin: round; } #camp .sea { fill: #2f5f9e; opacity: .55; }
  #camp .way { fill: none; stroke: #fff6d8; stroke-width: 2; stroke-dasharray: 3 4; opacity: .85; }
  #camp .box { fill: #3f6f3a; stroke: #2a2520; stroke-width: 2; } #camp .lead { stroke: #2a2520; stroke-width: 1.5; stroke-dasharray: 2 3; fill: none; }
  #camp g.c { cursor: pointer; } #camp g.c circle.n { fill: #8a8478; stroke: #2a2520; stroke-width: 2; }
  #camp g.c.done circle.n { fill: #f4c430; } #camp g.c.on circle.n { fill: #fff; stroke: #f4c430; stroke-width: 3; } #camp g.c.lock { opacity: .45; }
  #camp text { font-family: Jua, sans-serif; paint-order: stroke; stroke: #2a2520; stroke-width: 3px; fill: #fff; pointer-events: none; }
  #camp text.num { stroke: none; fill: #2a2520; font-size: 11px; } #camp text.nm { font-size: 11px; } #camp text.st { font-size: 8px; fill: #f4d840; } #camp text.cap { font-size: 9px; fill: #e8e2d0; }
  #campNow { text-align: center; font-size: 13px; color: #f1f1f4; text-shadow: 0 1px 2px #000; margin-top: -6px; }
  #campT { background: none; border: 0; color: #d8d8e0; font-size: 11px; text-decoration: underline; padding: 0; align-self: center; text-shadow: 0 1px 2px #000; }
  #nameForm.camp #cityRow { display: none; } #nameForm:not(.camp) #camp, #nameForm:not(.camp) #campNow { display: none; }`;
  document.head.appendChild(css);
  // a rough outline of South Korea (lon, lat), clockwise from the north-west, and where each city sits
  const COAST = [[126.65, 37.75], [126.55, 37.45], [126.85, 37.0], [126.3, 36.75], [126.5, 36.35], [126.5, 35.95], [126.45, 35.6], [126.3, 35.1], [126.25, 34.6], [126.5, 34.3], [127.2, 34.5], [127.75, 34.7],
    [128.4, 34.85], [128.95, 35.05], [129.35, 35.3], [129.45, 35.9], [129.58, 36.05], [129.4, 36.6], [129.35, 37.1], [129.05, 37.65], [128.6, 38.2], [128.35, 38.6], [127.8, 38.3], [127.1, 38.25], [126.7, 37.95]];
  const K = 37, PX = (lon, lat) => [(lon - 125.6) * K + 4, (38.75 - lat) * K + 4];   // schematic: longitude is not squeezed
  const AT = { gyeongju: PX(129.21, 35.84), jeonju: PX(127.15, 35.82), sejong: PX(127.26, 36.50), jeju: PX(126.52, 33.42), busan: PX(129.05, 35.14),
    geomdan: [215, 36], junggu: [264, 32], gangnam: [302, 54], songdo: [214, 80], dongtan: [288, 96] };   // the capital area is drawn enlarged in a box
  const LBL = { gyeongju: [0, -17], jeonju: [-27, 5], sejong: [-2, -17], jeju: [34, 4], busan: [0, 25], geomdan: [0, -16], junggu: [0, -16], gangnam: [-2, 24], songdo: [0, 24], dongtan: [-34, 5] };
  function campDraw() {
    const el = $('camp'); if (!el) return; const order = Object.keys(CITIES), seoul = PX(126.98, 37.5);
    const pts = order.map(k => AT[k]), jj = PX(126.55, 33.38);
    let h = `<svg viewBox="0 0 340 222"><rect class="sea" x="0" y="0" width="340" height="222" rx="10"/>
      <polygon class="land" points="${COAST.map(p => PX(...p).map(v => v.toFixed(1)).join(',')).join(' ')}"/><ellipse class="land" cx="${jj[0]}" cy="${jj[1]}" rx="15" ry="6"/>
      <path class="lead" d="M${seoul[0] + 4} ${seoul[1] - 2} L192 60"/><rect class="box" x="190" y="8" width="144" height="116" rx="8"/><text class="cap" x="286" y="20">수도권 확대</text>
      <polyline class="way" points="${pts.map(p => p.join(',')).join(' ')}"/>`;
    order.forEach((k, i) => { const c = CITIES[k], [x, y] = AT[k], st = STARS[SKEY(k)], n = st ? st.filter(Boolean).length : 0, done = cleared.includes(k) || n > 0, [lx, ly] = LBL[k];
      h += `<g class="c${k === CITY ? ' on' : ''}${done ? ' done' : ''}${open_(k) ? '' : ' lock'}" data-k="${k}"><circle cx="${x}" cy="${y}" r="20" fill="transparent"/><circle class="n" cx="${x}" cy="${y}" r="${k === CITY ? 12 : 10}"/>
        <text class="num" x="${x}" y="${y + 4}" text-anchor="middle">${i + 1}</text><text class="nm" x="${x + lx}" y="${y + ly}" text-anchor="middle">${c.name}${n ? ' <tspan class="st">' + '★'.repeat(n) + '</tspan>' : ''}</text></g>`; });
    el.innerHTML = h + '</svg>';
    for (const g of el.querySelectorAll('g.c')) g.onclick = () => { const b = [...$('cityRow').children][order.indexOf(g.dataset.k)]; if (b && !b.disabled) b.click(); };
    $('campNow').innerHTML = `<b>${CONF.name}</b> · ${CONF.tag} <span style="color:${DCOL[DIFF]}">${starStr(STARS[SKEY()])}</span>`;
  }
  const f = $('nameForm'), row = $('cityRow');
  const m = document.createElement('div'); m.id = 'camp'; f.insertBefore(m, row);
  const now = document.createElement('div'); now.id = 'campNow'; f.insertBefore(now, row);
  const t = document.createElement('button'); t.type = 'button'; t.id = 'campT'; f.insertBefore(t, row.nextSibling);
  const mode = () => { const on = store.get('campMap', true); f.classList.toggle('camp', on); t.textContent = on ? '목록으로 보기' : '지도로 보기'; };
  t.onclick = () => { store.set('campMap', !store.get('campMap', true)); mode(); };
  mode(); campDraw();
  for (const b of $('diffRow').children) b.addEventListener('click', campDraw);
}

// ---------------------------------------------------------------- record card: the cleared city, its numbers and the network, as one picture
{ const css = document.createElement('style'); css.textContent = `
  #cardS { position: fixed; inset: 0; z-index: 60; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 10px; background: rgba(10,10,16,.9); padding: 14px; }
  #cardS img { max-width: 100%; max-height: 72vh; border-radius: 10px; box-shadow: 0 0 0 3px #2a2520, 0 0 0 6px #f5ecd0; }
  #cardS .r { display: flex; gap: 10px; } #cardS small { color: #cfcfd8; }`;
  document.head.appendChild(css);
  const S = document.createElement('div'); S.id = 'cardS'; S.innerHTML = '<img id="cardI" alt="기록 카드"><small>그림을 길게 눌러 저장할 수도 있습니다</small><div class="r"><button id="cardSave" type="button">저장</button><button id="cardShare" type="button">공유</button><button id="cardX" type="button">닫기</button></div>';
  document.body.appendChild(S);
  const b = document.createElement('button'); b.id = 'overCard'; b.type = 'button'; b.textContent = '📸 기록 카드'; b.style.cssText = 'display:none;margin-bottom:8px';
  $('overKeep').parentNode.insertBefore(b, $('overKeep'));
  let blob = null;
  function makeCard() {
    const W0 = 1080, H0 = 1350, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = W0; c.height = H0;
    g.fillStyle = '#1b1b24'; g.fillRect(0, 0, W0, H0);
    const m = proj.minimap, im = MINI.img;
    if (im && m) {                                   // the land-use map with every line and stop on it
      const k = Math.min((W0 - 80) / m.w, 700 / m.h), ox = (W0 - m.w * k) / 2, oy = 330 + (700 - m.h * k) / 2, q = m.scale * k;
      g.imageSmoothingEnabled = false; g.drawImage(im, ox, oy, m.w * k, m.h * k); g.lineJoin = g.lineCap = 'round';
      for (const l of sim.lines) { const p = l.path.pts || l.path; if (!p || !p.length) continue;
        g.beginPath(); for (let i = 0; i < p.length; i += 2) { const a = p[i]; i ? g.lineTo(ox + a.x * q, oy + a.y * q) : g.moveTo(ox + a.x * q, oy + a.y * q); }
        g.strokeStyle = '#15151c'; g.lineWidth = 9; g.stroke(); g.strokeStyle = l.color; g.lineWidth = 5; g.stroke(); }
      for (const s of sim.stops) { g.beginPath(); g.arc(ox + s.x * q, oy + s.y * q, 6, 0, 7); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#15151c'; g.lineWidth = 2; g.stroke(); }
    }
    const T = (t, x, y, px, col = '#fff', al = 'left') => { g.font = px + 'px Jua, sans-serif'; g.textAlign = al; g.lineJoin = 'round'; g.lineWidth = px / 5; g.strokeStyle = '#15151c'; g.strokeText(t, x, y); g.fillStyle = col; g.fillText(t, x, y); };
    T('버스 타이쿤', 60, 110, 64, '#f4c430'); T(CONF.name + ' 클리어!', 60, 210, 96);
    T(`${boss} 사장님 · ${sim.D.name} 난이도`, 60, 285, 44, '#d8d8e0'); T(starStr(sim.stars), W0 - 60, 120, 72, '#f4d840', 'right');
    const cells = [[sim.day + '일차', '클리어'], [Math.max(sim.best, sim.today).toLocaleString() + '명', '하루 최고 승객'], [sim.lines.length + '개', '노선'], [sim.buses.length + '대', '버스·전차']];
    cells.forEach(([v, l], i) => { const x = 60 + i * 245; g.fillStyle = '#2b2b36'; g.strokeStyle = '#f5ecd0'; g.lineWidth = 4; g.beginPath(); g.roundRect(x, 1080, 225, 170, 18); g.fill(); g.stroke();
      T(v, x + 112, 1160, 54, '#fff', 'center'); T(l, x + 112, 1215, 32, '#cfcfd8', 'center'); });
    T('csparkzxc1.github.io/AAA', W0 / 2, 1315, 30, '#9a9aa8', 'center');
    return new Promise(r => c.toBlob(r, 'image/png'));
  }
  b.onclick = async () => { blob = await makeCard(); if (!blob) return; $('cardI').src = URL.createObjectURL(blob); S.style.display = 'flex';
    $('cardShare').style.display = navigator.canShare && navigator.canShare({ files: [new File([blob], 'a.png', { type: 'image/png' })] }) ? '' : 'none'; };
  $('cardX').onclick = () => { S.style.display = 'none'; };
  $('cardSave').onclick = () => { const a = document.createElement('a'); a.href = $('cardI').src; a.download = `bus-tycoon-${CITY}-day${sim.day}.png`; a.click(); };
  $('cardShare').onclick = () => { navigator.share({ files: [new File([blob], `bus-tycoon-${CITY}.png`, { type: 'image/png' })], title: '버스 타이쿤', text: `${CONF.name} ${sim.day}일차 클리어!` }).catch(() => {}); };
  new MutationObserver(() => { b.style.display = $('over').style.display !== 'none' && sim && sim.state === 'win' ? '' : 'none'; }).observe($('over'), { attributes: true, attributeFilter: ['style'] });
}
