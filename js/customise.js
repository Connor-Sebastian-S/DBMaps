// Applies the wording and on/off choices in config.json. Anything missing keeps the built-in behaviour.
(() => {
  const $ = id => document.getElementById(id), curator = window.VIEWER_MODE === 'curator';
  const one = s => document.querySelector(s), row = id => $(id)?.closest('label'), a11y = k => one(`#a11y [data-k="${k}"]`)?.closest('label');
  // The viewer toggles sit inside the "Mist above" label: move them out so each can be shown on its own.
  const outer = row('mistHeight');
  if (outer) { const box = document.createElement('div'); box.className = 'opts'; box.append(...outer.querySelectorAll('label')); outer.after(box); }
  const ids = { buildings: 'bldVis', uncertainDates: 'confVis', mistHeight: 'mistHeight', nightMode: 'nightMode', smoke: 'smokeVis', trees: 'treeVis', roadSurfaces: 'roadAreasVis', urbanGround: 'urbanGroundVis', walls: 'borderVis', streetLamps: 'lampVis', railway: 'railModelsVis', roadBridges: 'roadBridgeModelsVis', trains: 'trainTrafficVis', roadTraffic: 'roadTrafficVis', roofSnow: 'snowVis', waterBanks: 'bankVis', flowingWater: 'waterVis', mist: 'mistVis', groundTextures: 'texVis', boats: 'boatVis', birds: 'birdVis', season: 'season', seasonsTurn: 'seasonDrift', mapOpacity: 'mapOpacity', quality: 'quality' };
  const parts = {
    PANELS: { historicalPhotographs: () => $('comparisons'), viewerControls: () => $('panel'), datesOfInterest: () => $('events'), accessibility: () => $('a11y') },
    OPTIONS: { ...Object.fromEntries(Object.entries(ids).map(([k, id]) => [k, () => row(id)])), sound: () => $('soundControls'),
      largerText: () => a11y('large'), highContrast: () => a11y('contrast'), reduceMotion: () => a11y('motion'), subtitles: () => a11y('subs'), showWhereIAm: () => $('findMe') },
    TIMELINE: { show: () => $('timelineBar'), playButton: () => $('playTimeline'), speed: () => $('timelineSpeed'), seasonsEachYear: () => $('playSeasonsLabel'), periodName: () => $('era'), centuryMarks: () => $('tlTicks'), slider: () => $('yearSlider') }
  };
  const loader = window.Loader.set;
  let words = {};
  window.Loader.set = (stage, f, text) => loader(stage, f, text && Object.entries(words).reduce((t, [a, b]) => t.replace(a, b), text));

  window.CONFIG_READY.then(cfg => {
    for (const [section, items] of Object.entries(parts)) for (const [key, find] of Object.entries(items)) {
      const v = cfg[section]?.[key], el = find();
      if (!el || v === undefined) continue;
      if (v === true) { el.classList.remove('curator-only'); el.querySelectorAll('.curator-only').forEach(e => e.classList.remove('curator-only')); }
      else if (v === false || (v === 'curator' && !curator)) el.style.setProperty('display', 'none', 'important');
    }
    if (cfg.OPTIONS?.mapButtons === false) document.head.insertAdjacentHTML('beforeend', '<style>.maplibregl-ctrl-top-right,.maplibregl-ctrl-scale{display:none}</style>');

    const t = cfg.TEXT || {};
    if (t.pageTitle) document.title = t.pageTitle;
    if (t.loadingTitle) one('#loader h1')?.replaceChildren(t.loadingTitle);
    words = t.loadingMessages || {};
    for (const [key, sel] of [['historicalPhotographs', '#comparisonsToggle span'], ['viewerControls', '#infoToggle span'], ['accessibility', '#a11yToggle span']])
      if (t.panelTitles?.[key]) one(sel)?.replaceChildren(t.panelTitles[key]);
    const events = t.panelTitles?.datesOfInterest, head = $('eventsHeading'), was = 'Dates of Interest';
    if (events && events !== was) {
      const rename = () => { if (head.textContent.startsWith(was)) head.textContent = head.textContent.replace(was, events); };
      new MutationObserver(rename).observe(head, { childList: true }); rename();
    }

    // timeline range and period names
    const tl = cfg.TIMELINE || {}, slider = $('yearSlider'), now = window.CURRENT_YEAR, changed = [];
    const lo = Number.isFinite(tl.firstYear) && tl.firstYear < now ? tl.firstYear : +slider.min;
    slider.min = lo;
    $('tlTicks').replaceChildren();
    for (let c = Math.ceil(lo / 100) * 100; c <= now; c += 100) {
      const i = document.createElement('i'); i.style.left = (c - lo) / (now - lo) * 100 + '%'; i.dataset.c = c; $('tlTicks').append(i);
    }
    slider.value = tl.openingYear || now;
    if (cfg.PERIODS) window.ERAS = [...Object.entries(cfg.PERIODS).map(([name, end]) => [end, name]).sort((a, b) => a[0] - b[0]), [Infinity, '']];
    $('year').textContent = slider.value;

    // starting state
    const start = cfg.START || {};
    const put = (id, value) => {
      const e = $(id); if (!e || value === undefined) return;
      const key = e.type === 'checkbox' ? 'checked' : 'value';
      if (String(e[key]) !== String(value)) { e[key] = value; changed.push(e); }
    };
    for (const [k, v] of Object.entries(start.ticked || {})) put(ids[k], v);
    put('season', start.season); put('mapOpacity', start.mapOpacity); put('timelineSpeed', start.timelineSpeed); put('playSeasons', start.seasonsEachYear);

    const wait = setInterval(() => {
      if ($('loader')) return;
      clearInterval(wait);
      for (const e of changed) for (const type of ['input', 'change']) e.dispatchEvent(new Event(type, { bubbles: true }));
    }, 250);

    if (curator && window.CONFIG_ERROR) document.body.insertAdjacentHTML('beforeend', '<div style="position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:99;background:#b00020;color:#fff;padding:8px 16px;border-radius:6px;font:16px system-ui">config.json has a typo, so default settings are being used</div>');
  });
})();
