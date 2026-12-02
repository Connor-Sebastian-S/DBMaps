// Loading screen. While it is up, the map, timeline and side panels are `inert` (no pointer, keyboard or focus
// input) and the overlay itself swallows every event. It always releases: on completion, on any startup error,
// or after a safety timeout, so a failed download can never lock the page.
window.Loader = (() => {
  const $ = id => document.getElementById(id);
  const root = $('loader'), bar = root.querySelector('.ld-bar'), label = root.querySelector('.ld-label'), pctEl = root.querySelector('.ld-pct');
  const LOCKED = ['map', 'timelineBar', 'side'];
  const WEIGHT = { data: 0.15, tex: 0.06, roads: 0.14, map: 0.13, scene: 0.22, models: 0.30 };   // share of the bar per stage
  const got = {}; let shown = 0, released = false;
  const lock = on => LOCKED.forEach(id => { const e = $(id); if (e) e.inert = on; });
  lock(true);
  function render() {
    let p = 0; for (const k in WEIGHT) p += WEIGHT[k] * (got[k] || 0);
    shown = Math.max(shown, Math.min(1, p));                       // never moves backwards
    bar.style.transform = `scaleX(${shown})`;
    const pct = Math.round(shown * 100);
    pctEl.textContent = pct + '%'; root.setAttribute('aria-valuenow', pct);
  }
  function release(text) {
    if (released) return; released = true;
    clearTimeout(safety);
    if (text) label.textContent = text;
    for (const k in WEIGHT) got[k] = 1; render();
    setTimeout(() => { root.classList.add('hide'); lock(false); setTimeout(() => root.remove(), 600); }, 300);
  }
  const safety = setTimeout(() => release('Taking longer than expected, continuing…'), 90000);
  return {
    set(stage, f, text) { if (released) return; got[stage] = Math.max(got[stage] || 0, Math.min(1, f)); if (text) label.textContent = text; render(); },
    track(stage) { let n = 0, d = 0; return p => { n++; return Promise.resolve(p).finally(() => Loader.set(stage, ++d / n)); }; },
    done: () => release('Ready'),
    fail: msg => release(msg),
  };
})();
window.addEventListener('error', event => {
  const el = document.getElementById('status');
  if (el && event.message) el.textContent = `JavaScript error: ${event.message}`;
  if (event.message && !/^ResizeObserver/.test(event.message)) Loader.fail('Something went wrong, see the status panel');
});
window.addEventListener('unhandledrejection', event => {
  const el = document.getElementById('status');
  const reason = event.reason && (event.reason.message || String(event.reason));
  if (el) el.textContent = `Startup error: ${reason || 'unknown promise rejection'}`;
  Loader.fail('Something went wrong, see the status panel');
});
