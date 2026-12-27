// Share links, "You're here", accessibility and kiosk resilience.
(() => {
  const $ = id => document.getElementById(id), q = new URLSearchParams(location.search);
  const kiosk = () => window.VIEWER_MODE !== 'curator' && !window.TOUR_MODE && !window.SHARED_VIEW;
  const hash = () => new URLSearchParams(location.hash.slice(1));
  let cfg = {};
  window.CONFIG_READY.then(c => cfg = c);
  window.SHARED_VIEW = hash().has('year') || hash().has('view');
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));

  // ---- resilience: ?resilience=off disables; ?reload=4 sets the nightly reload hour (kiosk only)
  if (q.get('resilience') !== 'off') {
    let started = false;
    const reload = ms => setTimeout(() => location.reload(), ms);
    const done = Loader.done, fail = Loader.fail;
    Loader.done = () => { if (!started) try { sessionStorage.removeItem('retries'); } catch (_) {} started = true; done(); };
    Loader.fail = msg => {
      if (started) return fail(msg);
      started = true;
      let n = 3; try { n = +sessionStorage.getItem('retries') || 0; sessionStorage.setItem('retries', n + 1); } catch (_) {}
      fail(n < 3 ? 'Something went wrong. Restarting…' : 'Something went wrong. Please reload the page.');
      if (n < 3) reload(8000);
    };
    setTimeout(() => started = true, 90000);
    const hour = () => +(q.get('reload') ?? cfg.RELOAD_HOUR ?? 4), born = Date.now();
    setInterval(() => { if (kiosk() && new Date().getHours() === hour() && Date.now() - born > 3600e3 && navigator.onLine) location.reload(); }, 60000);
    // keep popups and photos open for two extra idle periods
    let held = 0;
    addEventListener('pointerdown', () => held = 0);
    window.kioskMayReset = () => !(document.querySelector('.maplibregl-popup') || !$('comparisonViewer').hidden) || ++held > 2;
    window.addContextRecovery = map => map.getCanvas().addEventListener('webglcontextlost', () => reload(5000));
  }

  // ---- accessibility
  const copy = rules => [...rules].map(r => {
    if (r.media && r.cssRules) return `@media ${r.media.mediaText}{${copy(r.cssRules)}}`;
    if (!r.selectorText) return '';
    const sel = r.selectorText.split(',').filter(s => /#(panel|infoContent|infoToggle)(?![\w-])/.test(s))
      .map(s => s.trim().replace(/#panel(?![\w-])/g, '#a11y').replace(/#info(Content|Toggle)(?![\w-])/g, '#a11y$1'))
      .filter(s => !(r.style.display === 'none' && /#a11y$/.test(s)));
    return sel.length ? `${sel}{${r.style.cssText}}` : '';
  }).join('');
  const like = document.createElement('style');
  for (const s of document.styleSheets) try { like.textContent += copy(s.cssRules); } catch (_) {}
  document.head.append(like);
  const style = document.createElement('style');
  style.textContent = `.a11y-large :is(#side,#timelineHeading,.maplibregl-popup-content,#comparisonViewer,.t-scroll){zoom:1.25}
.a11y-large #side{max-height:75vh;overflow:auto}
.a11y-contrast :is(#side>div,#timelineBar,.maplibregl-popup-content,#comparisonViewer){background:#000!important;color:#fff!important}
.a11y-contrast :is(#side,#timelineBar,.maplibregl-popup-content,#comparisonViewer) *{color:#fff!important;background-color:#000!important}
#captions{position:fixed;left:50%;bottom:120px;transform:translateX(-50%);max-width:80vw;padding:6px 14px;background:#000d;color:#fff;font:20px system-ui;z-index:20}
.here{width:4px;height:90px;background:#1a73e8;box-shadow:0 0 0 1px #fff;pointer-events:none}
.here::before{content:"";position:absolute;bottom:-5px;left:-3px;width:10px;height:10px;border-radius:50%;background:#1a73e8;box-shadow:0 0 0 2px #fff}
.here::after{content:attr(data-label);position:absolute;bottom:100%;left:50%;transform:translateX(-50%);white-space:nowrap;font:600 13px system-ui;background:#1a73e8;color:#fff;padding:2px 7px;border-radius:4px}`;
  document.head.append(style);
  const box = document.createElement('div'); box.id = 'a11y';
  box.innerHTML = `<button id="a11yToggle" class="panel-toggle" type="button" aria-expanded="false"><span>Accessibility</span><span class="chevron" aria-hidden="true">⌄</span></button>
<div id="a11yContent" class="panel-content" hidden><div class="opts">${[['large', 'Larger text'], ['contrast', 'High contrast'], ['motion', 'Reduce motion'], ['subs', 'Subtitles']].map(([k, t]) => `<label><input type="checkbox" data-k="${k}"> ${t}</label>`).join('')}</div>
<div class="sound-controls"><button type="button" id="findMe" hidden>Show where I am</button></div>
<div id="shareTools"><div class="opts"><label><input type="checkbox" id="shareSeason" checked> Include season in link</label></div><div class="sound-controls"><button type="button" id="shareView">Copy link to this view</button></div></div><div id="extraMsg" aria-live="polite"></div></div>`;
  $('side').append(box);
  if (window.VIEWER_MODE !== 'curator') $('shareTools').remove();
  const head = box.firstElementChild, content = box.lastElementChild, say = t => $('extraMsg').textContent = t;
  head.onclick = () => { content.hidden = !content.hidden; head.setAttribute('aria-expanded', !content.hidden); };
  const moving = ['birdVis', 'peopleVis', 'boatVis', 'trainTrafficVis', 'roadTrafficVis', 'smokeVis', 'waterVis', 'mistVis', 'seasonDrift'];
  let was = null, prefs = {};
  try { prefs = JSON.parse(localStorage.getItem('a11y')) || {}; } catch (_) {}
  prefs.motion ??= matchMedia('(prefers-reduced-motion: reduce)').matches;
  const caps = document.createElement('div'); caps.id = 'captions'; caps.hidden = true; document.body.append(caps);
  function apply() {
    for (const c of box.querySelectorAll('[data-k]')) c.checked = !!prefs[c.dataset.k];
    for (const k of ['large', 'contrast']) document.documentElement.classList.toggle('a11y-' + k, !!prefs[k]);
    const set = (id, v) => { const e = $(id); if (e && e.checked !== v) { e.checked = v; fire(e, 'change'); } };
    if (prefs.motion && !was) { was = moving.map(id => [id, $(id)?.checked]); moving.forEach(id => set(id, false)); }
    else if (!prefs.motion && was) { was.forEach(([id, v]) => set(id, !!v)); was = null; }
    if (!prefs.subs) caps.hidden = true;
    try { localStorage.setItem('a11y', JSON.stringify(prefs)); } catch (_) {}
  }
  box.addEventListener('change', e => { if (e.target.dataset.k) { prefs[e.target.dataset.k] = e.target.checked; apply(); } });
  window.onKioskReset = () => { say(''); prefs = {}; apply(); };

  // ---- subtitles: put name.vtt beside name.mp3
  const seen = new WeakSet();
  async function watch(a) {
    if (seen.has(a)) return; seen.add(a);
    let cues = [];
    const secs = t => t.split(':').reduce((s, v) => s * 60 + +v, 0);
    const load = async () => {
      const src = a.currentSrc || a.src; a._src = src; cues = [];
      try { const r = await fetch(src.replace(/\.\w+(\?.*)?$/, '.vtt')); if (r.ok) cues = (await r.text()).replace(/\r/g, '').split('\n\n').map(b => b.match(/([\d:.]+) --> ([\d:.]+).*\n([\s\S]+)/)).filter(Boolean).map(m => [secs(m[1]), secs(m[2]), m[3]]); } catch (_) {}
    };
    a.addEventListener('timeupdate', () => {
      if (a._src !== (a.currentSrc || a.src)) load();
      const c = cues.find(c => a.currentTime >= c[0] && a.currentTime < c[1]);
      if (prefs.subs && c) { caps.textContent = c[2]; caps.hidden = false; a._showing = true; } else if (a._showing) { caps.hidden = true; a._showing = false; }
    });
    for (const ev of ['pause', 'ended']) a.addEventListener(ev, () => { if (a._showing) caps.hidden = true; });
  }
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { watch(this); return play.call(this); };
  document.addEventListener('play', e => watch(e.target), true);

  // ---- share links: #year=1860&season=winter&view=lat,lng,zoom,bearing,pitch
  let map;
  function openLink() {
    const h = hash(), y = +h.get('year'), s = h.get('season'), v = (h.get('view') || '').split(',').map(Number);
    if (y) { $('yearSlider').value = y; fire($('yearSlider'), 'input'); fire($('yearSlider'), 'change'); }
    if (['spring', 'summer', 'autumn', 'winter'].includes(s)) { $('season').value = s; fire($('season'), 'change'); }
    if (v.length === 5 && v.every(Number.isFinite)) map.jumpTo({ center: [v[1], v[0]], zoom: v[2], bearing: v[3], pitch: v[4] });
  }
  $('shareView')?.addEventListener('click', async () => {
    if (!map) return say('Still loading…');
    const c = map.getCenter(), view = [c.lat.toFixed(6), c.lng.toFixed(6), map.getZoom().toFixed(2), map.getBearing().toFixed(0), map.getPitch().toFixed(0)];
    const url = `${location.origin}${location.pathname}#year=${$('yearSlider').value}${$('shareSeason').checked ? '&season=' + $('season').value : ''}&view=${view}`;
    try { await navigator.clipboard.writeText(url); say('Link copied'); } catch (_) { say(url); }
  });

  // ---- "You're here": a blue line that stays on the map in every year; the button flies to it
  let line = null, here = null, tracking = null, wanted = false, note = null;
  const canLocate = isSecureContext && !!navigator.geolocation;
  const loc = () => cfg.LOCATION || {};
  const preset = () => { const p = loc().fallback; return Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) ? p : null; };
  const inArea = (lng, lat) => {
    const [x, y] = cfg.AREA_CENTRE ?? [-3.5806115, 56.562696], [w, h] = cfg.AREA_HALF_M ?? [1900, 1000];
    return Math.abs(lat - y) < (h + 100) / 111320 && Math.abs(lng - x) < (w + 100) / (111320 * Math.cos(y * Math.PI / 180));
  };
  const draw = (lng, lat) => {
    here = [lng, lat];
    if (line) return line.setLngLat(here);
    const el = document.createElement('div'); el.className = 'here'; el.dataset.label = loc().label || "You're here";
    line = new maplibregl.Marker({ element: el, anchor: 'bottom', opacityWhenCovered: '1' }).setLngLat(here).addTo(map);
  };
  const showPreset = () => { const p = preset(); if (p) draw(p[1], p[0]); };
  const answer = msg => {
    if (!wanted) return; wanted = false;
    if (here) map.flyTo({ center: here, zoom: Math.max(map.getZoom(), 17), essential: true });
    say(msg);
  };
  const track = () => {
    if (tracking !== null || !canLocate || loc().source === 'fixed') return false;
    tracking = navigator.geolocation.watchPosition(({ coords: c }) => {
      const inside = inArea(c.longitude, c.latitude);
      if (inside) draw(c.longitude, c.latitude); else showPreset();
      note = inside ? '' : 'You are outside the mapped area.';
      answer(note);
    }, () => {
      if (note === '') return;   // keep watching after a brief drop-out
      navigator.geolocation.clearWatch(tracking); tracking = null; note = null;
      answer('Location is unavailable.');
    }, { enableHighAccuracy: true, timeout: 10000 });
    return true;
  };
  $('findMe').onclick = () => {
    if (!map) return say('Still loading…');
    wanted = true;
    if (track() || (tracking !== null && note === null)) return say('Finding you…');
    answer(note ?? (canLocate || loc().source === 'fixed' ? '' : 'Location is unavailable.'));
  };

  // ---- once the loading screen has gone
  const wait = setInterval(() => {
    if ($('loader') || !window.__viewer) return;
    clearInterval(wait); map = window.__viewer.map;
    window.addContextRecovery?.(map);
    const fly = map.flyTo.bind(map);
    map.flyTo = (o, e) => prefs.motion ? map.jumpTo(o, e) : fly(o, e);
    $('findMe').hidden = !(preset() || (canLocate && loc().source !== 'fixed'));
    showPreset();
    if (canLocate) navigator.permissions?.query({ name: 'geolocation' }).then(p => { if (p.state === 'granted') track(); }).catch(() => {});
    apply(); openLink(); addEventListener('hashchange', openLink);
  }, 250);
})();

// ---- camera buttons (touch: drag to move, pinch to zoom, twist to turn, two fingers up or down to tilt)
(() => {
  const wait = setInterval(async () => {
    if (document.getElementById('loader') || !window.__viewer) return;
    clearInterval(wait);
    if ((await window.CONFIG_READY).OPTIONS?.cameraControls === false) return;
    const map = window.__viewer.map;
    map.touchZoomRotate.enable(); map.touchZoomRotate.enableRotation(); map.touchPitch.enable();
    const home = { center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() };
    const bar = document.createElement('div');
    bar.style.cssText = 'position:fixed;left:50%;bottom:calc(58px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);display:flex;gap:6px;padding:6px;background:#202b30e6;border-radius:12px;z-index:15;touch-action:none';
    const move = o => map.easeTo({ ...o, duration: 220, easing: t => t }, { userCamera: true });
    for (const [label, name, act] of [
      ['↺', 'Turn left', () => move({ bearing: map.getBearing() - 12 })], ['↻', 'Turn right', () => move({ bearing: map.getBearing() + 12 })],
      ['⤒', 'Tilt towards the horizon', () => move({ pitch: Math.min(map.getMaxPitch(), map.getPitch() + 7) })], ['⤓', 'Look down', () => move({ pitch: Math.max(0, map.getPitch() - 7) })],
      ['−', 'Zoom out', () => move({ zoom: map.getZoom() - .35 })], ['+', 'Zoom in', () => move({ zoom: map.getZoom() + .35 })],
      ['⌂', 'Start view', () => map.easeTo({ ...home, duration: 900 })]]) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.title = name; b.setAttribute('aria-label', name);
      b.style.cssText = 'width:52px;height:52px;font-size:26px;border:1px solid #8a7a4a;border-radius:8px;background:#2f3d43;color:#fff;cursor:pointer;touch-action:none';
      let timer;
      const stop = () => clearInterval(timer);
      b.onpointerdown = () => { stop(); act(); if (label !== '⌂') timer = setInterval(act, 200); };   // hold to repeat
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, stop);
      b.onclick = e => { if (e.detail === 0) act(); };                                               // keyboard
      bar.append(b);
    }
    document.body.append(bar);
  }, 250);
})();
