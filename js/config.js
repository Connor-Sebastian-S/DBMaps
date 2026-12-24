// ?mode=curator shows full records in popups and turns off the kiosk idle reset / attract loop.
// ?mode=tour (or ?tour=<id>) is the phone/laptop web view: guided tours from ./tours/, no kiosk idle reset / attract loop.
// No parameter = the museum kiosk, unchanged.
{ const q = new URLSearchParams(location.search), m = q.get('mode');
  window.VIEWER_MODE = m === 'curator' ? 'curator' : 'visitor';
  window.TOUR_MODE = m === 'tour' || (m !== 'curator' && q.has('tour')); }
window.CURRENT_YEAR = new Date().getFullYear();
document.documentElement.dataset.mode = window.VIEWER_MODE;
(() => { const s = document.getElementById('yearSlider'); s.max = window.CURRENT_YEAR; s.value = window.CURRENT_YEAR;
  document.getElementById('year').textContent = window.CURRENT_YEAR;
  // century ticks under the slider, and a period name beside the year
  const lo = +s.min, hi = window.CURRENT_YEAR, ticks = document.getElementById('tlTicks');
  for (let c = Math.ceil(lo / 100) * 100; c <= hi; c += 100) {
    const t = document.createElement('i'); t.style.left = ((c - lo) / (hi - lo) * 100) + '%'; t.dataset.c = c; ticks.appendChild(t);
  }
  const eras = [[1500, 'Medieval'], [1750, 'Early modern'], [1837, 'Georgian'], [1901, 'Victorian'], [1946, 'Wars and Edwardian'], [2000, 'Postwar'], [9999, 'Today']];
  const yr = document.getElementById('year'), era = document.getElementById('era');
  const setEra = () => { const y = parseInt(yr.textContent, 10); era.textContent = isNaN(y) ? '' : (window.ERAS || eras).find(e => y < e[0])[1]; };
  new MutationObserver(setEra).observe(yr, { childList: true, characterData: true, subtree: true }); setEra(); })();
// Everyday settings live in config.json; anything missing there uses the built-in default.
window.CONFIG_READY = fetch('data/config.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : {}).catch(e => { window.CONFIG_ERROR = e.message; console.warn('config.json:', e.message); return {}; });
