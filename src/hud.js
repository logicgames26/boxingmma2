/* Tiny DOM HUD helpers. All ids exist in index.html. */
const $ = (id) => document.getElementById(id);

export const HUD = {
  showFightHud(on) {
    $('hud').style.display = on ? 'block' : 'none';
    $('hint').style.display = on ? 'block' : 'none';
  },
  setNames(l, r) { $('nameL').textContent = l; $('nameR').textContent = r; },
  setHealth(side, pct, hp) {
    const n = side === 'L' ? 'L' : 'R';
    $('fill' + n).style.width = Math.max(0, pct) + '%';
    $('ghost' + n).style.width = Math.max(0, pct) + '%';
    $('hpNum' + n).textContent = Math.max(0, Math.round(hp));
  },
  setTimer(t) { $('roundTimer').textContent = String(Math.max(0, Math.ceil(t))).padStart(2, '0'); },
  setPips(pL, pR) {
    const pip = (n) => n >= 2 ? '●' : (n === 1 ? '◐' : '○');
    $('roundPips').textContent = `${pip(pL)} ${pip(pL - 1)} · ${pip(pR)} ${pip(pR - 1)}`;
  },
  banner(main, sub, ms) {
    const b = $('banner');
    $('bannerMain').textContent = main || '';
    $('bannerSub').textContent = sub || '';
    b.style.display = 'flex';
    if (ms) setTimeout(() => { b.style.display = 'none'; }, ms);
  },
  hideBanner() { $('banner').style.display = 'none'; },
  flash() {
    const v = $('vignette');
    v.style.opacity = '1';
    setTimeout(() => { v.style.opacity = '0'; }, 130);
  },
  assetWarn(msg) {
    const w = $('assetWarn');
    if (!msg) { w.style.display = 'none'; return; }
    w.textContent = msg;
    w.style.display = 'block';
    setTimeout(() => { w.style.display = 'none'; }, 6000);
  },
  result(title, sub) {
    $('resultTitle').textContent = title;
    $('resultSub').textContent = sub || '';
    $('result').style.display = 'flex';
  },
  hideResult() { $('result').style.display = 'none'; }
};
