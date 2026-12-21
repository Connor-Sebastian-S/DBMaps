// Viewer build: v22 automatic event surface placement + v21 warm window lighting.
import * as THREE from 'three';
import { areaBounds, padBounds, padBoundsM, buildBankLines, dateConfidence, confidenceProps, dateRangeText, CONF_LABEL, inBounds, centroid, generateTrees, localiseTrees, packTreeChunk,
         buildTreeMeshes, buildWater, makeWaterTest, makeCorridors, makeBuildingClearance, combineClearances, transportClass,
         planMist, riverPaths, planBoats, boatState, buildBirdMesh, planBirds, tolerantHeight,
         makeFrame, Heightfield, terrariumM, mercX, mercY,
         geomBBox, bboxesOverlap, clipGeometryToBox, mulberry32 } from './viewer_utils.js';
import * as FR from './farm-rules.js';
import { buildRigLines } from './rig.js';
import { FIELD_CROPS, FIELD_SEASONS, FIELD_DIRECTIONS, FIELD_ERA_CUT, fieldEraAt, fieldCropAt, fieldLooksOf, fieldRuleCropsOf, pickFieldLook, fieldKeysOf, fieldBaseColour, createFieldTextureManager } from './fields.js';

// ============================================================ settings
const AREA_CENTRE = [-3.5806115,56.562696];
const AREA_HALF_M = [1900, 1000];
const CURRENT_YEAR = window.CURRENT_YEAR, CURATOR = window.VIEWER_MODE === 'curator', TOUR_MODE = !!window.TOUR_MODE;
const DEFAULT_YEAR = CURRENT_YEAR;   // timeline runs from the slider minimum to the current year
const DEFAULT_PITCH = 50, DEFAULT_BEARING = 0, MAX_PITCH = 75;
const IDLE_MS = 60000;
const IDLE_RESETS_YEAR = true;          // after IDLE_MS with no input: home view + current year (visitor mode only)
const ATTRACT_ENABLED = false;          // after the idle reset, step through the Dates of Interest until someone touches the screen
const ATTRACT_DWELL_MS = 6000;          // time spent on each date in the attract loop
const IDLE_PLAYS_TIMELINE = true;       // after the idle reset, play the timeline (years scroll by) until someone touches the screen
const IDLE_PLAY_SEASONS = false;         // ...showing spring, summer, autumn and winter within each year as it plays
const IDLE_PLAY_STEP_MS = 2000;         // idle playback speed: time per step (per season when seasons are shown, else per year)
const SEASON_DRIFT_AFTER_MS = 20000;    // year left unchanged this long: the seasons begin to turn on their own
const SEASON_DRIFT_DWELL_MS = 30000;    // time spent in each season while drifting
const SEASON_DRIFT_BLEND_MS = 8000;     // each drift change fades in over this long
const SEASON_PLAY_BLEND_MAX_MS = 2500;  // longest fade between seasons during playback (shorter at faster speeds)
const EXAGGERATION = 1.0;
const MODERN_FROM = -99999;             // no from_year = present from the start of the timeline (to_year null = still here)
const FOREST_UNDATED_FROM = MODERN_FROM; // forests/trees follow the SAME rule as buildings; set to null to keep
                                         // forests that have no from_year visible in every year
const CLEAR_TREES_FOR_BUILDINGS = true;  // trees inside a building's footprint are hidden from the year it appears (back again after its to_year).
                                         // A building with clear_trees = false (or "no") leaves the trees alone.
const BUILDING_TREE_MARGIN_M = 2;        // ...and trees within this many metres of its walls too, so crowns do not poke through
const BORDER_TREE_DENSITY = 12;          // borders with the "trees" box ticked: average trees per 100 m of line (a border can override with tree_density)
const BORDER_TREE_HEIGHT = 8;            // mean tree height in metres for border trees (a border can override with tree_h)
const BORDER_TREE_SPREAD_M = 1.5;        // border trees wander up to this far either side of the line
const TERRAIN_MAXZOOM = 16;
const FLOW_REVERSE = false;             // true if your waterway lines are digitised upstream
const FLOW_SPEED = 3.0;                 // multiplier on the flow speed (rivers ~1 m/s)
const MIST_FPS = 4;                     // mist drifts slowly, it does not need more
const MODEL_ANIM_FPS = 24;               // animated building models (windmill sails): smooth enough, and cheaper than a full frame rate
const SMOKE_FPS = 12;                    // chimney smoke is subtle; a modest frame rate is sufficient
const FOREST_FILES = ['forest4.geojson', 'forests.geojson'];   // first one that exists is used
const FIELDS_FILE = 'fields.geojson';                              // historic fields live here; kind "fields" features in base.geojson are ignored

// ---- textures from ./textures/ (every file is optional: anything missing falls back to the generated look)
//   ground overlays:  grass_<season>.jpg | grass.jpg        open green areas
//                     woodland_<season>.jpg | woodland.jpg  broadleaf and mixed woods (fallen leaves)
//                     conifer_<season>.jpg | conifer.jpg    conifer woods (needles)
//                     (<season> = spring, summer, autumn, winter; a file without a season is used for all four)
//   river:            water.jpg                             a seamless ripple tile; the RED channel is used (greyscale is fine)
// See textures/README.md for sizes and tips.
const TEXTURE_DIR = './textures/';
const SEASONAL_TEXTURE_NAMES = true;                 // true: <name>_<season>.jpg (falls back to <name>.jpg); false: only <name>.jpg, with no probing
const GROUND_FILES = { grass: 'grass', litter: 'woodland', needles: 'conifer' };   // overlay -> file name prefix
const TEXTURE_PIXEL_RATIO = 1;                       // 2 = the image is drawn at half size (for 2x artwork)
const TEXTURE_OPACITY = { grass: 0.8, litter: 0.9, needles: 0.9 };   // 1 = your texture fully hides the colour under it
const WATER_FILE = 'water.jpg';
const WATER_TEXTURE_METRES = 80;                      // how many metres of river one repeat of water.jpg covers
const WATER_RIPPLE_CONTRAST = 1.0;                   // raise it if your ripple texture is faint

// ---- life on the map
const BOAT_MODERN_FROM = 1950;                       // fishing boats are tarred wood before this, white aluminium after
const KAYAK_FROM = 1960;                             // no kayaks on the river before this
const BIRD_SCALE = 2.5;                              // birds are drawn this many times life size (a real gull is ~3 px at street zoom); boats are true size

// Quality tiers. "Automatic" picks one from the device; ?quality=low|medium|high or the panel overrides it.
const TIERS = {
  low:    { pixelRatio: 1,    maxTrees: 15000, mistPuffs: 160, animFps: 12, heightZoom: 14, treeMinZoom: 15.5, modelMinZoom: 15.5, waterMinZoom: 15,   waterMaxEdge: 45, boats: 3, birds: 10, lifeMinZoom: 15.5, tileCache: 16 },
  medium: { pixelRatio: 1, maxTrees: 30000, mistPuffs: 320, animFps: 15, heightZoom: 15, treeMinZoom: 15,   modelMinZoom: 15,   waterMinZoom: 14.5, waterMaxEdge: 30,   boats: 6, birds: 18, lifeMinZoom: 15, tileCache: 32 },
  high:   { pixelRatio: 1,  maxTrees: 80000, mistPuffs: 520, animFps: 18, heightZoom: 15, treeMinZoom: 12, modelMinZoom: 12, waterMinZoom: 14,   waterMaxEdge: 20, boats: 9, birds: 32, lifeMinZoom: 14.5,  tileCache: 64 },
};
function chooseQuality() {
  const q = new URLSearchParams(location.search).get('quality');
  if (TIERS[q]) return q;
  const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  const mem = navigator.deviceMemory ?? 8, cores = navigator.hardwareConcurrency || 4;
  if (mobile || mem <= 2 || cores <= 2) return 'low';
  if (mem <= 4 || cores <= 4) return 'medium';
  return mem >= 8 && cores >= 8 ? 'high' : 'medium';
}
const QUALITY = chooseQuality();
const TIER = TIERS[QUALITY];

const AREA = areaBounds(AREA_CENTRE, AREA_HALF_M);
const DEM_BOUNDS = padBounds(AREA, 0.004);     // no terrain tiles are requested outside this
const BASE = location.origin + location.pathname.replace(/[^/]*$/, '');
const absUrl = u => /^(https?:)?\/\//.test(u) ? u : BASE + u;
const LOCAL_DEM = 'tiles/{z}/{x}/{y}.png';
const GLOBAL_DEM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

const $ = id => document.getElementById(id);
const statusEl = $('status');
const tick = () => new Promise(r => setTimeout(r, 0));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const treeBoxTicked = v => v === true || v === 1 || (typeof v === 'string' && ['true', 'yes', '1', 'on', 'checked'].includes(v.trim().toLowerCase()));   // the borders "trees" checkbox
const toYear = v => (v == null || v === '' || !Number.isFinite(Number(v))) ? null : Number(v);
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const mixHex = (a, b, t) => '#' + rgb(a).map((v, i) => Math.round((v + (rgb(b)[i] - v) * t) * 255).toString(16).padStart(2, '0')).join('');
const getJson = async (url, fallback) => {
  try {
    const r = await fetch(url);
    if (r.ok) return await r.json();
  } catch (e) {}
  return fallback;
};
const getJsonFirst = async (urls, fallback) => {
  for (const u of urls) { const v = await getJson(u, undefined); if (v !== undefined) return v; }
  return fallback;
};

// ============================================================ seasonal palettes
const TREE_PALETTES = {
  spring: { broadleaf: ['#8fbd5e', '#a5c96a', '#b5d47a', '#7eaa55'], conifer: ['#4f8b5e', '#5b9563', '#467b55'] },
  summer: { broadleaf: ['#477d43', '#568c49', '#679957', '#3f713d'], conifer: ['#2f6848', '#397450', '#285d42'] },
  autumn: { broadleaf: ['#d99537', '#c96832', '#e1b84d', '#a94b30'], conifer: ['#3d704d', '#4b7850', '#597b53'] },
  winter: { broadleaf: ['#88735f', '#9b8065', '#756b60', '#a18c75'], conifer: ['#526b58', '#46634f', '#5b705d'] },
};
const TRUNK_COLOUR = '#6b4f35';
const WATER_SEASONS = {
  spring: { water: '#a9cfdb', bed: '#416f91', surface: '#a8e0ee', ripple: 0.34 },
  summer: { water: '#91c4da', bed: '#356c91', surface: '#79c8e6', ripple: 0.42 },
  autumn: { water: '#a5c1c9', bed: '#496f82', surface: '#a8d1d9', ripple: 0.32 },
  winter: { water: '#b8cbd3', bed: '#54758a', surface: '#d0e7ed', ripple: 0.25 },
};

// ============================================================ ground cover: seasonal colours + textures
const resolveSeason = v => ['spring', 'summer', 'autumn', 'winter'].includes(v) ? v : 'summer';
// Forest floor colour per season and type of wood, matched to the tree palettes: broadleaf woods follow the
// seasons (green, then orange-brown leaf litter in autumn, bare brown in winter); conifer floors stay a dark
// needle-brown green all year.
const FOREST_FLOOR = {
  spring: { broadleaf: '#93b873', mixed: '#8cae6d', conifer: '#6f8a58' },
  summer: { broadleaf: '#79a068', mixed: '#739a63', conifer: '#5f8057' },
  autumn: { broadleaf: '#b7894f', mixed: '#a68656', conifer: '#6a7a52' },
  winter: { broadleaf: '#8f8370', mixed: '#857d6c', conifer: '#6d775f' },
};
const forestFloorColour = season => ['match', ['get', 'tree_type'],
  'conifer', FOREST_FLOOR[season].conifer, 'broadleaf', FOREST_FLOOR[season].broadleaf, FOREST_FLOOR[season].mixed];
// Green areas: each class keeps its own colour but is pulled towards the season's grass tint.
// Fog of war: outside the mapped area the ground fades into mist instead of a black void.
const FOG_DAY = '#cfd5d8', FOG_NIGHT_BASE = '#071321', FOG_NIGHT_MIX = 0.7;
const FOG_WIDTH_M = 230;   // fade distance beyond the area edge. Keep it under ~245 m: the DEM stops 0.004 degrees outside the area and the terrain falls away there.
// The mist fades in over FOG_WIDTH_M beyond the area edge, so it is see-through there. Everything that makes the ground look
// like the rest of the map (data, textures, trees, water, buildings, heights) therefore has to extend that far past the edge,
// or a strip of plain base colour shows through the thin mist. DRAW_AREA is the area plus that strip (plus a small margin so
// nothing ends exactly where the mist is still faintly clear). It is capped so it never outruns the terrain tiles.
const VIEW_PAD_M = Math.min(FOG_WIDTH_M, 240) + 15;
const DRAW_AREA = padBoundsM(AREA, VIEW_PAD_M);
const DRAW_RATIO = ((AREA_HALF_M[0] + VIEW_PAD_M) * (AREA_HALF_M[1] + VIEW_PAD_M)) / (AREA_HALF_M[0] * AREA_HALF_M[1]);   // area drawn / area mapped
// The camera centre may go this far past the area edge (kept within the terrain tiles: beyond them there is no height data).
// The view itself is no longer boxed in: you can zoom, tilt and rotate freely when the centre is at the edge.
const CAMERA_PAD_M = 200;
const CAMERA_BOX = padBoundsM(AREA, CAMERA_PAD_M);
const SUN_AZIMUTH_DEG = 180;   // where the 3D sun is (sunLight sits due south of the scene); the terrain hillshade is lit from the same direction
const fogColour = night => night ? mixHex(FOG_DAY, FOG_NIGHT_BASE, FOG_NIGHT_MIX) : FOG_DAY;
const GREEN_TINT = { spring: '#9fd47c', summer: '#afd28e', autumn: '#c1bf80', winter: '#c9cdb4' };
const GREEN_CLASSES = {
  farmland: '#a5c686', farmyard: '#a5c686', meadow: '#a5c686', grass: '#a5c686', orchard: '#a5c686', allotments: '#a5c686',
  garden: '#a5c686', flowerbed: '#a5c686', recreation_ground: '#a5c686', pitch: '#a5c686', sports_centre: '#a5c686',
  playground: '#a5c686', golf_course: '#a5c686', religious: '#a5c686', cemetery: '#a5c686', grave_yard: '#a5c686',
  heath: '#a5c686', scrub: '#a5c686',
};
const GREEN_KEEP_OWN = new Set(['flowerbed', 'pitch', 'sports_centre', 'playground', 'religious', 'playground']);   // follow the season less
const NO_GRASS_TEXTURE = [];//['flowerbed', 'pitch', 'sports_centre', 'playground'];
const greenColourFromTint = tint => ['match', ['get', 'cls'],
  ...Object.entries(GREEN_CLASSES).flatMap(([cls, c]) => [cls, mixHex(c, tint, GREEN_KEEP_OWN.has(cls) ? 0.25 : 0.65)]),
  mixHex('#afd28e', tint, 0.65)];
const greenColour = season => greenColourFromTint(GREEN_TINT[season]);
const fadeInFrom14 = opacity => ['interpolate', ['linear'], ['zoom'], 14, 0, 15.2, opacity];

// Tileable ground textures, drawn once per season on demand (see styleimagemissing) as semi-transparent
// speckle over the colour layer beneath: fallen leaves, conifer needles, grass blades. MapLibre drapes
// them over the terrain, so they follow the ground exactly and the hillshade still shades them.
function drawPattern(kind, season) {
  const S = 128, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  let seed = 7; for (const ch of kind + season) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = mulberry32(seed), pick = a => a[Math.floor(rnd() * a.length)], range = (a, b) => a + (b - a) * rnd();
  // every mark is drawn again offset by +-S so the tile repeats without seams
  const wrapped = (x, y, r, draw) => {
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) { const X = x + dx, Y = y + dy; if (X > -r && X < S + r && Y > -r && Y < S + r) draw(X, Y); }
  };
  const blob = (col, a, rx, ry, rot) => {
    wrapped(rnd() * S, rnd() * S, Math.max(rx, ry) + 1, (X, Y) => {
      ctx.globalAlpha = a; ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(X, Y, rx, ry, rot, 0, Math.PI * 2); ctx.fill();
    });
  };
  const stroke = (col, a, len, ang, w) => {
    const dx = Math.cos(ang) * len, dy = Math.sin(ang) * len;
    wrapped(rnd() * S, rnd() * S, len + 2, (X, Y) => {
      ctx.globalAlpha = a; ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + dx, Y + dy); ctx.stroke();
    });
  };
  const frost = n => { for (let i = 0; i < n; i++) blob('#ffffff', range(0.2, 0.4), range(0.8, 1.8), range(0.8, 1.8), 0); };
  const dots = (n, cols) => { for (let i = 0; i < n; i++) blob(pick(cols), 0.9, range(1.1, 1.8), range(1.1, 1.8), 0); };

  if (kind === 'litter') {                                    // broadleaf and mixed woods: fallen leaves
    const pal = {
      autumn: ['#c9692b', '#d8953a', '#a4442a', '#e0b34c', '#8a5a30', '#b9803f'],
      winter: ['#7b6b55', '#8e7c64', '#6c5e4e', '#a3957a'],
      spring: ['#7ba958', '#9cc56b', '#b6d57b', '#8b7049'],
      summer: ['#3e7a3b', '#4e8a45', '#2e6a37', '#5b904b', '#6c5b3b'],
    }[season];
    const count = { autumn: 100, winter: 85, spring: 55, summer: 60 }[season];
    for (let i = 0; i < count; i++) blob(pick(pal), range(0.6, 0.9), range(3.5, 6.5), range(1.8, 3), rnd() * Math.PI);
    for (let i = 0; i < 14; i++) stroke('#4a3524', 0.5, range(7, 16), rnd() * Math.PI, 1.1);     // twigs
    if (season === 'winter') frost(26);
    if (season === 'spring') dots(10, ['#ffffff', '#f4f1c9']);                                   // wood anemones
  } else if (kind === 'needles') {                            // conifer floors: needles and a little moss
    const pal = ['#6b4a2e', '#7d5a38', '#5a3f27', '#8a6a45'];
    for (let i = 0; i < 6; i++) blob('#3b2a1a', 0.22, range(8, 14), range(5, 9), rnd() * Math.PI);
    for (let i = 0; i < 260; i++) stroke(pick(pal), range(0.55, 0.85), range(5, 11), rnd() * Math.PI, 1);
    if (season === 'spring' || season === 'summer') for (let i = 0; i < 26; i++) blob('#5d8a4a', 0.35, range(1.5, 3), range(1.5, 3), 0);
    if (season === 'winter') frost(22);
  } else {                                                    // grass blades
    const pal = {
      spring: ['#7fc05a', '#9ad66f', '#6aa84b', '#b2e083'],
      summer: ['#6aa84b', '#7fbb59', '#5a9440', '#8fc965'],
      autumn: ['#b4a85a', '#a0914c', '#c9b96a', '#8f7f45', '#bf7a3a'],
      winter: ['#c8c0a0', '#b5ad8c', '#d6d0b8', '#a39b7c'],
    }[season];
    for (let i = 0; i < 320; i++) stroke(pick(pal), range(0.5, 0.85), range(5, 11), -Math.PI / 2 + range(-0.7, 0.7), range(1, 1.4));
    if (season === 'spring') dots(14, ['#ffffff', '#fff3a8']);                                   // daisies and buttercups
    if (season === 'summer') dots(6, ['#ffffff', '#f2d26b']);
    if (season === 'winter') frost(30);
  }
  ctx.globalAlpha = 1;
  return ctx.getImageData(0, 0, S, S);
}

// ---- loading external textures (with the generated textures as the fallback)
const bitmapCache = new Map();
const textureLog = {};                                  // what each texture came from: a file name, or 'generated'
const loadBitmap = url => {
  if (!bitmapCache.has(url)) bitmapCache.set(url, (async () => {
    try { const r = await fetch(url); return r.ok ? await createImageBitmap(await r.blob()) : null; } catch (_) { return null; }
  })());
  return bitmapCache.get(url);
};
async function groundImage(kind, season) {
  const prefix = GROUND_FILES[kind];
  for (const file of SEASONAL_TEXTURE_NAMES ? [`${prefix}_${season}.jpg`, `${prefix}.jpg`] : [`${prefix}.jpg`]) {
    const bmp = await loadBitmap(TEXTURE_DIR + file);
    if (bmp) { textureLog[`${kind}:${season}`] = file; return bmp; }
  }
  textureLog[`${kind}:${season}`] = 'generated';
  return drawPattern(kind, season);
}
// Make sure a season's three ground textures are in the map BEFORE any layer asks for them (a pattern that is
// missing when a tile is built stays missing until that tile is rebuilt).
const ROAD_TEXTURE_KINDS = ['earth', 'mud', 'gravel', 'cobble', 'asphalt', 'ballast'];
async function ensureGroundTextures(map, season) {
  await Promise.all([
    ...Object.keys(GROUND_FILES).map(async kind => {
      const id = `tex:${kind}:${season}`;
      if (map.hasImage(id)) return;
      const img = await groundImage(kind, season);
      if (!map.hasImage(id)) map.addImage(id, img, { pixelRatio: TEXTURE_PIXEL_RATIO });
    }),
    ...ROAD_TEXTURE_KINDS.map(async kind => {
      const id = `road:${kind}:${season}`;
      if (!map.hasImage(id)) map.addImage(id, drawRoadPattern(kind, season), { pixelRatio: 1 });
    }),
  ]);
}
function prewarmSeasonalTextures(map) {
  const queue = [];
  for (const season of ['spring', 'summer', 'autumn', 'winter'])
    queue.push(() => ensureGroundTextures(map, season));
  const idle = callback => {
    if ('requestIdleCallback' in window) requestIdleCallback(callback, { timeout: 4000 });
    else setTimeout(() => callback({ timeRemaining: () => 8, didTimeout: true }), 0);
  };
  const run = async deadline => {
    let jobs = 0;
    while (queue.length && jobs < 1 && (deadline.didTimeout || deadline.timeRemaining() > 3)) {
      const task = queue.shift();
      try { await task(); } catch (err) { console.warn('Season texture prewarm failed:', err); }
      jobs++;
    }
    if (queue.length) idle(run);
  };
  idle(run);
}
const textureSummary = () => {
  const files = [...new Set(Object.values(textureLog).filter(v => v !== 'generated'))];
  return files.length ? `Textures from ${TEXTURE_DIR}: ${files.join(', ')}` : '';
};

// ============================================================ GPU shaders (Three.js)
// Shared uniforms: changing the year, season or time updates every material with no CPU rebuild.
  const Uni = {
    uYear: { value: DEFAULT_YEAR },
    uTime: { value: 0 },
    uLift: { value: 0.3 },
    uSeasonMix: { value: 1 },
    uNightMix: { value: 0 },
    uSnow: { value: 0 },                 // 0 = bare roofs, 1 = fully snow-covered (winter)
  };
  const vec3Array = n => Array.from({ length: n }, () => new THREE.Vector3());
  // The from/to palettes are mixed in the vertex/fragment shaders. Ground patterns stay in four
  // discrete states; these uniforms make the 3D foliage and water fade smoothly between them.
  const leafBroad = vec3Array(4), leafBroadTarget = vec3Array(4);
  const leafConif = vec3Array(4), leafConifTarget = vec3Array(4);
  const trunkRGB = new THREE.Vector3(...rgb(TRUNK_COLOUR));
  const waterColour = new THREE.Vector3(), waterColourTarget = new THREE.Vector3();
  const waterHi = new THREE.Vector3(), waterHiTarget = new THREE.Vector3();
  const waterLo = new THREE.Vector3(), waterLoTarget = new THREE.Vector3();
  const waterStrength = { value: 0.8 }, waterStrengthTarget = { value: 0.8 };

// One instance = one tree. The shared low-poly mesh is shaped by per-instance parameters (see
// packTreeChunk in viewer_utils.js). Trees outside their date range are collapsed off-screen.
const TREE_VERT = /* glsl */`
attribute float aPart;
attribute vec4 aA, aB, aC, aD;
uniform float uYear;
uniform vec3 uLeafFrom[4], uLeafTo[4];
uniform float uSeasonMix, uNightMix;
uniform vec3 uTrunk;
varying vec3 vCol;
void main() {
  if (uYear < aD.x || uYear > aD.y) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec3(0.0); return; }
  float H = aA.w;
  vec3 p, n = normal;
  if (aPart < 0.5) {                                  // trunk
    p = vec3(position.xy * max(aC.y * H, 0.16), position.z * aB.y * H);
  } else {                                            // crown
    vec3 q = position * (aPart > 1.5 ? aD.z : 1.0);   // side clumps shrink towards the crown centre
    float R = aB.w * H;
    #ifdef CONIFER
      float Z = (1.0 - aB.z) * H;
      p = vec3(q.xy * R, aB.z * H + q.z * Z);
    #else
      float Z = aC.x * H;
      p = vec3(q.xy * R, aB.z * H + q.z * Z);
    #endif
    n = normalize(vec3(n.xy / R, n.z / max(Z, 0.001)));
  }
  float c = cos(aB.x), s = sin(aB.x);
  p.xy = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  n.xy = vec2(c * n.x - s * n.y, s * n.x + c * n.y);
  float light = 0.5 + 0.5 * max(dot(n, normalize(vec3(0.0, -0.65, 0.76))), 0.0);
  float ao = aPart < 0.5 ? 0.8 : 0.82 + 0.18 * clamp(p.z / H, 0.0, 1.0);
  int leafIndex = int(clamp(aC.w, 0.0, 3.0) + 0.5);
  vec3 leaf = mix(uLeafFrom[leafIndex], uLeafTo[leafIndex], uSeasonMix);
  vec3 base = aPart < 0.5 ? uTrunk : leaf;
  vec3 nightTint = mix(vec3(1.0), vec3(0.42, 0.50, 0.68), uNightMix);
  vCol = base * aC.z * light * ao * nightTint;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p + aA.xyz, 1.0);
}`;
const TREE_FRAG = /* glsl */`
varying vec3 vCol;
void main() { gl_FragColor = vec4(vCol, 1.0); }`;

// Water surface: a small seamless noise texture slid along each point's flow vector (metres per second,
// in world space). Two copies half a cycle apart are cross-faded so the pattern never visibly resets.
// The texture is looked up in plain world coordinates and only OFFSET along the flow, so every ripple
// travels the way the water does. (Rotating the lookup into a flow-aligned frame swirled the ripples in all
// directions, because the rotation changes from place to place and gets multiplied by the distance from the
// origin.) The elongated streaks come from averaging two samples along the current instead.
const WATER_VERT = /* glsl */`
attribute vec2 aFlow;
attribute vec2 aYears;
uniform float uLift;
varying vec2 vXY, vFlow, vYears;
void main() {
  vXY = position.xy; vFlow = aFlow; vYears = aYears;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position + vec3(0.0, 0.0, uLift), 1.0);
}`;
const WATER_FRAG = /* glsl */`
uniform sampler2D uNoise;
uniform float uTime, uYear, uStrengthFrom, uStrengthTo, uScale, uContrast, uSeasonMix, uNightMix;
uniform vec3 uColorFrom, uColorTo, uHiFrom, uHiTo, uLoFrom, uLoTo;
varying vec2 vXY, vFlow, vYears;
void main() {
  if (uYear < vYears.x || uYear > vYears.y) discard;
  float sp = length(vFlow);
  float moving = smoothstep(0.02, 0.12, sp);                       // 0 = still water (pond), 1 = a current
  vec2 dir = sp > 1e-4 ? vFlow / sp : vec2(1.0, 0.0);
  // everywhere in a current moves at a clearly visible pace, so the whole river reads as flowing one way
  float speed = mix(0.05, max(sp, 0.45), moving);
  float SCALE = uScale;                                             // metres per texture repeat (WATER_TEXTURE_METRES)
  const float CYCLE = 3.0;                                          // seconds per cross-fade cycle
  vec2 uv = vXY / SCALE;
  vec2 v = dir * speed / SCALE;                                     // texture units per second, along the current
  vec2 along = dir * (1.3 / SCALE) * moving;                        // half-length of the streak
  float t = uTime / CYCLE;
  float p0 = fract(t), p1 = fract(t + 0.5);
  float w0 = 1.0 - abs(2.0 * p0 - 1.0);
  vec2 c0 = uv - v * CYCLE * p0;
  vec2 c1 = uv - v * CYCLE * p1 + vec2(0.37, 0.61);
#ifdef WATER_CHEAP
  float n0 = texture2D(uNoise, c0).r;                               // one sample per copy: half the texture reads
  float n1 = texture2D(uNoise, c1).r;
#else
  float n0 = 0.5 * (texture2D(uNoise, c0 - along).r + texture2D(uNoise, c0 + along).r);
  float n1 = 0.5 * (texture2D(uNoise, c1 - along).r + texture2D(uNoise, c1 + along).r);
#endif
  float n = mix(n1, n0, w0);
  n = clamp((n - 0.5) * (1.0 + 0.8 * (1.0 - abs(2.0 * w0 - 1.0))) * (1.0 + 0.5 * moving) * uContrast + 0.5, 0.0, 1.0);
  float crest = smoothstep(0.56, 0.78, n);
  float trough = 1.0 - smoothstep(0.22, 0.44, n);
  float strength = mix(uStrengthFrom, uStrengthTo, uSeasonMix);
  vec3 baseColor = mix(uColorFrom, uColorTo, uSeasonMix);
  vec3 highColor = mix(uHiFrom, uHiTo, uSeasonMix);
  vec3 lowColor = mix(uLoFrom, uLoTo, uSeasonMix);
  float k = strength * (0.6 + 0.4 * clamp(sp, 0.0, 1.0));
  vec3 col = mix(baseColor, highColor, crest * k);
  col = mix(col, lowColor, trough * k * 0.55);
  col *= mix(vec3(1.0), vec3(0.25, 0.34, 0.52), uNightMix);
  gl_FragColor = vec4(col, 1.0);
}`;

// Mist: soft, flat puffs lying over the high ground. Drift is computed on the GPU from the time uniform.
const MIST_VERT = /* glsl */`
attribute vec4 aP, aS, aV;
uniform float uTime;
varying vec2 vUv, vWorld;
varying float vPhase;
void main() {
  float ph = aP.w;
  vec3 off = vec3(sin(uTime * 0.045 + ph) * aV.x, cos(uTime * 0.035 + ph) * aV.y, sin(uTime * 0.04 + ph) * aV.z);
  float rot = aS.z + sin(uTime * 0.02 + ph) * 0.035;
  float c = cos(rot), s = sin(rot);
  vec2 q = position.xy * aS.xy;
  vec3 w = aP.xyz + off + vec3(c * q.x - s * q.y, s * q.x + c * q.y, 0.0);
  vUv = position.xy; vWorld = w.xy; vPhase = ph;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.0);
}`;
const MIST_FRAG = /* glsl */`
uniform vec3 uColor;
uniform float uOpacity, uNightMix;
uniform vec4 uBounds;
varying vec2 vUv, vWorld;
varying float vPhase;
void main() {
  float wob = 1.0 + 0.16 * sin(vUv.x * 3.3 + vPhase * 2.0) * cos(vUv.y * 2.9 + vPhase);
  float a = 1.0 - smoothstep(0.0, 1.0, length(vUv) * wob);
  a *= a;
  // fade out towards the edge of the mapped area so no haze ever shows outside it
  float d = min(min(vWorld.x - uBounds.x, uBounds.z - vWorld.x), min(vWorld.y - uBounds.y, uBounds.w - vWorld.y));
  a *= smoothstep(0.0, 140.0, d);
  if (a < 0.004) discard;
  vec3 mistColor = uColor * mix(vec3(1.0), vec3(0.60, 0.68, 0.82), uNightMix);
  gl_FragColor = vec4(mistColor, a * uOpacity * mix(1.0, 0.68, uNightMix));
}`;

// Chimney smoke: one shared point system. The soft texture is generated once in the browser;
// particle rise, expansion, drift and fading are evaluated per-vertex on the GPU.
const SMOKE_VERT = /* glsl */`
attribute float aPhase, aSeed, aSize, aRise, aActive;
attribute float aBurst, aPeriod, aDuration, aOffset;
uniform float uTime, uSizeScale;
varying float vSmokeAlpha;
void main() {
  // Normal chimney/fire plumes recycle continuously. Burst emitters (muskets) only
  // create particles for a short duration, then wait for their individual interval.
  float continuousAge = fract(uTime * 0.22 + aPhase);
  float safePeriod = max(aPeriod, 0.1);
  float burstElapsed = mod(uTime + aOffset + aPhase * 0.12, safePeriod);
  float burstAge = clamp(burstElapsed / max(aDuration, 0.08), 0.0, 1.0);
  float age = mix(continuousAge, burstAge, aBurst);
  float burstActive = mix(1.0, 1.0 - step(aDuration, burstElapsed), aBurst);
  float fadeIn = smoothstep(0.0, 0.10, age);
  float fadeOut = 1.0 - smoothstep(0.76, 1.0, age);
  vSmokeAlpha = fadeIn * fadeOut * aActive * burstActive;
  vec3 p = position;
  float sway = sin(uTime * 0.72 + aSeed) * 0.22 * age
             + sin(uTime * 0.29 + aSeed * 1.71) * 0.14 * age;
  p.xy += vec2(0.40, 0.24) * age * age + vec2(sway, 0.0);                          // a gentle fixed drift, about 0.47 m over a puff's life
  p.y += 0.10 * age * age + cos(uTime * 0.43 + aSeed * 1.13) * 0.16 * age;
  p.z += aRise * age;
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  float diameter = aSize * mix(0.72, 2.25, smoothstep(0.0, 0.92, age));
  gl_PointSize = clamp(diameter * uSizeScale, 1.0, 64.0);
}`;
const SMOKE_FRAG = /* glsl */`
uniform sampler2D uSmoke;
uniform vec3 uSmokeColor;
uniform float uNightMix;
varying float vSmokeAlpha;
void main() {
  vec4 cloud = texture2D(uSmoke, gl_PointCoord);
  float alpha = cloud.a * vSmokeAlpha * 0.42;
  if (alpha < 0.006) discard;
  vec3 nightTint = mix(vec3(1.0), vec3(0.78, 0.82, 0.92), uNightMix);
  vec3 colour = uSmokeColor * nightTint * mix(0.90, 1.06, cloud.r);
  gl_FragColor = vec4(colour, alpha);
}`;

// Birds: one instanced mesh. The whole flight (a circle round a centre, with each bird's place in its flock) and
// the wing flapping are worked out here from the time uniform, so a flock costs one draw call and no CPU time.
const BIRD_VERT = /* glsl */`
attribute float aWing;                       // 0 at the body .. 1 at the wing tip
attribute vec4 aA, aB, aC, aD, aE;           // see planBirds in viewer_utils.js
uniform float uTime, uBirdScale, uNightMix;
varying vec3 vCol;
void main() {
  float th = aB.z + aB.y * uTime;                                   // angle round the loop
  float dirSign = aB.y >= 0.0 ? 1.0 : -1.0;
  float heading = th + dirSign * 1.5707963;                         // along the loop
  float flap = sin(uTime * aC.x * 6.2831853 + aC.z) * aC.y;
  vec3 p = position;
  p.z += flap * aWing * 0.45;                                       // wing tips lift and drop
  p.x -= abs(flap) * aWing * 0.05;                                  // and sweep back a touch
  p *= aA.w * uBirdScale;
  p += aE.xyz * uBirdScale;                                         // its place in the flock
  float bank = -dirSign * aC.w;                                     // lean into the turn
  float cb = cos(bank), sb = sin(bank);
  p.yz = vec2(p.y * cb - p.z * sb, p.y * sb + p.z * cb);
  float ch = cos(heading), sh = sin(heading);
  vec2 xy = vec2(ch * p.x - sh * p.y, sh * p.x + ch * p.y);
  vec3 w = vec3(aA.xy + aB.x * vec2(cos(th), sin(th)) + xy, aA.z + p.z + sin(uTime * 0.7 + aE.w) * 1.5);
  vec3 birdTint = mix(vec3(1.0), vec3(0.46, 0.54, 0.70), uNightMix);
  vCol = aD.rgb * mix(1.0, 1.0 - aD.a, aWing) * birdTint;            // darker wing tips on gulls and kites
  gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.0);
}`;
const BIRD_FRAG = /* glsl */`
varying vec3 vCol;
void main() { gl_FragColor = vec4(vCol, 1.0); }`;

// Transparent, tileable textures for the MapLibre road polygons. The underlying fill supplies
// the seasonal/material colour; these images add surface detail without building any 3D geometry.
function drawRoadPattern(kind, season = 'summer') {
  const S = 128, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const seeds = { earth: 101, mud: 211, gravel: 307, cobble: 401, asphalt: 503, ballast: 601 };
  const seasonSeed = { spring: 17, summer: 31, autumn: 47, winter: 73 }[season] || 31;
  const rnd = mulberry32((seeds[kind] || 701) + seasonSeed);
  const pick = a => a[Math.floor(rnd() * a.length)];
  const range = (a, b) => a + (b - a) * rnd();
  const wrapped = (x, y, r, draw) => {
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
      const X = x + dx, Y = y + dy;
      if (X > -r && X < S + r && Y > -r && Y < S + r) draw(X, Y);
    }
  };
  const speck = (col, alpha, rx, ry = rx) => {
    wrapped(rnd() * S, rnd() * S, Math.max(rx, ry) + 2, (x, y) => {
      ctx.fillStyle = `rgba(${col},${alpha})`;
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rnd() * Math.PI, 0, Math.PI * 2); ctx.fill();
    });
  };
  const stroke = (col, alpha, len, width) => {
    const x = rnd() * S, y = rnd() * S, a = rnd() * Math.PI * 2;
    const dx = Math.cos(a) * len, dy = Math.sin(a) * len;
    wrapped(x, y, len + width + 2, (X, Y) => {
      ctx.strokeStyle = `rgba(${col},${alpha})`; ctx.lineWidth = width; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + dx, Y + dy); ctx.stroke();
    });
  };

  if (kind === 'earth') {
    // Old carriage roads: compacted, weathered earth in muted olive-grey and taupe tones.
    // Lower contrast lets the terrain show through instead of making the road read as a brown stripe.
    for (let i = 0; i < 105; i++) speck(pick(['78,75,64', '94,89,75', '111,103,85', '126,117,98']), range(0.13, 0.27), range(2.0, 5.8), range(1.0, 3.0));
    for (let i = 0; i < 150; i++) speck(pick(['91,87,75', '112,105,88', '129,121,101', '82,80,70']), range(0.08, 0.19), range(0.55, 1.7), range(0.45, 1.2));
    for (let i = 0; i < 30; i++) stroke(pick(['77,73,62', '103,96,79', '130,120,98']), range(0.10, 0.22), range(4, 12), range(0.55, 1.25));
    // A few softly contrasting stones retain a natural gravelly surface.
    for (let i = 0; i < 28; i++) speck(pick(['153,146,126', '135,130,113', '112,108,94']), range(0.12, 0.22), range(0.8, 1.9), range(0.6, 1.3));
  } else if (kind === 'mud') {
    // Track surface: subdued wheel-worn earth, avoiding the previous strong chocolate-brown contrast.
    for (let i = 0; i < 115; i++) speck(pick(['57,57,49', '70,67,56', '84,79,65', '101,93,75']), range(0.22, 0.40), range(2.8, 7.8), range(1.5, 4.2));
    for (let i = 0; i < 175; i++) speck(pick(['66,65,55', '86,81,67', '106,97,77', '120,110,89']), range(0.10, 0.24), range(0.65, 1.9), range(0.5, 1.3));
    for (let i = 0; i < 38; i++) stroke(pick(['58,57,49', '78,74,61', '106,97,77']), range(0.14, 0.28), range(6, 19), range(0.7, 1.6));
    for (let i = 0; i < 24; i++) speck(pick(['145,137,115', '157,149,127']), range(0.08, 0.16), range(1.1, 3.0), range(0.7, 1.8));
  } else if (kind === 'gravel' || kind === 'ballast') {
    const palette = kind === 'ballast'
      ? ['76,73,67', '100,96,87', '126,120,107', '57,57,53']
      : ['111,99,80', '143,128,104', '166,151,126', '87,78,66'];
    for (let i = 0; i < (kind === 'ballast' ? 170 : 135); i++) {
      const x = rnd() * S, y = rnd() * S, rx = range(1.1, kind === 'ballast' ? 3.8 : 3.1), ry = rx * range(0.55, 0.9);
      wrapped(x, y, rx + 2, (X, Y) => {
        ctx.fillStyle = `rgba(${pick(palette)},${range(0.30, 0.62)})`;
        ctx.beginPath(); ctx.ellipse(X, Y, rx, ry, rnd() * Math.PI, 0, Math.PI * 2); ctx.fill();
      });
    }
  } else if (kind === 'cobble') {
    const cols = 18, rows = 18, cw = S / cols, ch = S / rows;
    for (let j = -1; j <= rows; j++) for (let i = -1; i <= cols; i++) {
      const x = i * cw + (j % 2 ? cw * 0.5 : 0) + cw * 0.5;
      const y = j * ch + ch * 0.5;
      const w = cw * range(0.72, 0.88), h = ch * range(0.62, 0.78), rot = range(-0.09, 0.09);
      const tone = pick(['133,126,113', '157,149,134', '181,171,153', '111,107,99']);
      wrapped(x, y, cw, (X, Y) => {
        ctx.save(); ctx.translate(X, Y); ctx.rotate(rot);
        ctx.fillStyle = `rgba(47,43,37,0.58)`;
        ctx.beginPath(); ctx.roundRect(-w / 2 - 0.7, -h / 2 - 0.7, w + 1.4, h + 1.4, 2.3); ctx.fill();
        ctx.fillStyle = `rgba(${tone},0.78)`;
        ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 2); ctx.fill();
        ctx.strokeStyle = 'rgba(220,211,191,0.20)'; ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.moveTo(-w * 0.34, -h * 0.25); ctx.lineTo(w * 0.28, -h * 0.25); ctx.stroke();
        ctx.restore();
      });
    }
  } else if (kind === 'asphalt') {
    // Fine, low-contrast aggregate over the same neutral slate-grey as the bridge road surface.
    for (let i = 0; i < 390; i++) speck(pick(['54,57,63', '72,75,81', '94,97,103', '116,119,125']), range(0.07, 0.15), range(0.35, 1.05), range(0.35, 0.85));
    for (let i = 0; i < 28; i++) stroke('42,45,51', range(0.04, 0.09), range(2, 6), range(0.35, 0.7));
  }
  // Small, material-aware seasonal cues keep the four variants distinct without changing the road geometry.
  if (season === 'winter') {
    for (let i = 0; i < 34; i++) speck('224,232,232', range(0.12, 0.24), range(1.0, 2.8), range(0.7, 1.5));
  } else if (season === 'autumn') {
    for (let i = 0; i < 24; i++) speck(pick(['154,91,43', '177,111,48', '119,73,42']), range(0.16, 0.28), range(1.0, 2.2), range(0.6, 1.3));
  } else if (season === 'spring') {
    for (let i = 0; i < 18; i++) speck(pick(['91,112,68', '129,145,91']), range(0.10, 0.20), range(0.8, 1.8), range(0.6, 1.1));
  }
  ctx.globalAlpha = 1;
  return ctx.getImageData(0, 0, S, S);
}

// Seamless value-noise texture for the water ripples.
function makeNoiseTexture(size = 128) {
  const rnd = mulberry32(7);
  const octaves = [[8, 0.5], [16, 0.3], [32, 0.2]].map(([cells, w]) => ({ cells, w, g: Float32Array.from({ length: cells * cells }, rnd) }));
  const smooth = t => t * t * (3 - 2 * t);
  const v = new Float32Array(size * size);
  let lo = Infinity, hi = -Infinity;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let sum = 0;
    for (const { cells: c, w, g } of octaves) {
      const fx = x / size * c, fy = y / size * c, x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = smooth(fx - x0), ty = smooth(fy - y0);
      const a = g[(y0 % c) * c + x0 % c], b = g[(y0 % c) * c + (x0 + 1) % c];
      const d = g[((y0 + 1) % c) * c + x0 % c], e = g[((y0 + 1) % c) * c + (x0 + 1) % c];
      sum += w * ((a * (1 - tx) + b * tx) * (1 - ty) + (d * (1 - tx) + e * tx) * ty);
    }
    v[y * size + x] = sum; lo = Math.min(lo, sum); hi = Math.max(hi, sum);
  }
  const data = new Uint8Array(size * size);
  for (let i = 0; i < data.length; i++) data[i] = Math.round((v[i] - lo) / (hi - lo) * 255);
  const tex = new THREE.DataTexture(data, size, size, THREE.RedFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true; tex.unpackAlignment = 1; tex.needsUpdate = true;
  return tex;
}

// Soft, irregular cloud alpha for chimney smoke. Several overlapping Gaussian lobes give
// it a broken, billowing outline rather than the hard edge of a plain circular sprite.
function makeSmokeTexture(size = 128) {
  const rnd = mulberry32(7319);
  const lobes = [{ x: 0.50, y: 0.50, r: 0.27, a: 0.62 }];
  for (let i = 0; i < 10; i++) lobes.push({
    x: 0.23 + rnd() * 0.54, y: 0.20 + rnd() * 0.60,
    r: 0.10 + rnd() * 0.17, a: 0.20 + rnd() * 0.34,
  });
  const noiseSize = 16, noise = Float32Array.from({ length: noiseSize * noiseSize }, rnd);
  const data = new Uint8Array(size * size * 4);
  const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / (size - 1), v = y / (size - 1);
    let density = 0;
    for (const l of lobes) {
      const dx = (u - l.x) / l.r, dy = (v - l.y) / (l.r * 1.18);
      density += l.a * Math.exp(-2.2 * (dx * dx + dy * dy));
    }
    const gx = u * (noiseSize - 1), gy = v * (noiseSize - 1);
    const ix = Math.min(noiseSize - 2, Math.floor(gx)), iy = Math.min(noiseSize - 2, Math.floor(gy));
    const fx = gx - ix, fy = gy - iy;
    const n0 = noise[iy * noiseSize + ix] * (1 - fx) + noise[iy * noiseSize + ix + 1] * fx;
    const n1 = noise[(iy + 1) * noiseSize + ix] * (1 - fx) + noise[(iy + 1) * noiseSize + ix + 1] * fx;
    const n = n0 * (1 - fy) + n1 * fy;
    const edge = smooth((Math.min(u, 1 - u, v, 1 - v) + 0.025) / 0.20);
    const alpha = Math.max(0, Math.min(0.72, smooth((density * (0.78 + n * 0.42) - 0.10) / 0.54) * 0.66 * edge));
    const i = (y * size + x) * 4;
    const shade = Math.round(235 + n * 20);
    data[i] = data[i + 1] = data[i + 2] = shade;
    data[i + 3] = Math.round(alpha * 255);
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true; tex.unpackAlignment = 1; tex.needsUpdate = true;
  return tex;
}

// earcut-style adapter around Three's triangulator
function triangulate(flat, holes) {
  const pts = [];
  for (let i = 0; i < flat.length; i += 2) pts.push(new THREE.Vector2(flat[i], flat[i + 1]));
  const ends = [...holes, pts.length];
  const faces = THREE.ShapeUtils.triangulateShape(pts.slice(0, ends[0]), holes.map((h, k) => pts.slice(h, ends[k + 1])));
  const out = [];
  for (const f of faces) out.push(f[0], f[1], f[2]);
  return out;
}

// ============================================================ main
// ---- Road centrelines derived from roads_areas.geojson ---------------------------------------------------------------
// roads_areas.geojson is the only road file that needs editing: every road polygon is traced into a centreline here
// (the chordal axis of a Delaunay triangulation of its outline), and those lines drive road markings, ruts, wear,
// tree clearance and traffic. Set ROAD_LINES_FROM_AREAS = false to go back to the lines in roads.geojson.
const ROAD_LINES_FROM_AREAS = true;
const CENTRELINE_CACHE_VERSION = 'v1';
// ---- centreline extraction from thin road polygons (chordal axis of a Delaunay triangulation of the outline)
function centrelinesFromPolygon(rings, opts = {}) {
  // rings: [[ [x,y], ... ] ...] in local metres; first = outer ring, others = holes (closed or open)
  const clean = rings.map(r => { const o = r.slice(); if (o.length > 1 && o[0][0] === o[o.length - 1][0] && o[0][1] === o[o.length - 1][1]) o.pop(); return o; })
    .filter(r => r.length >= 3);
  if (!clean.length) return [];
  let A = 0, P = 0;
  clean.forEach((r, ri) => {
    let a = 0;
    for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; P += Math.hypot(q[0] - p[0], q[1] - p[1]); }
    A += ri === 0 ? Math.abs(a) / 2 : -Math.abs(a) / 2;
  });
  const width = Math.max(0.3, 2 * A / Math.max(P, 1e-6));
  const step = Math.min(1.5, Math.max(0.5, width / 3));
  // densify the outline; remember each ring's point order so boundary edges are known
  const xs = [], ys = [], next = [], prev = [];
  for (const r of clean) {
    const first = xs.length;
    for (let i = 0; i < r.length; i++) {
      const p = r[i], q = r[(i + 1) % r.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / step));
      for (let k = 0; k < n; k++) { xs.push(p[0] + (q[0] - p[0]) * k / n); ys.push(p[1] + (q[1] - p[1]) * k / n); }
    }
    const last = xs.length;
    for (let i = first; i < last; i++) { next[i] = i + 1 < last ? i + 1 : first; prev[i] = i > first ? i - 1 : last - 1; }
  }
  const N = xs.length;
  if (N < 4) return [];
  const coords = new Float64Array(N * 2);
  for (let i = 0; i < N; i++) { coords[2 * i] = xs[i]; coords[2 * i + 1] = ys[i]; }
  let del;
  try { del = new Delaunator(coords); } catch (e) { return []; }
  const tri = del.triangles, half = del.halfedges, T = tri.length / 3;
  // point-in-polygon with y-buckets
  const edges = []; let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < N; i++) { edges.push([xs[i], ys[i], xs[next[i]], ys[next[i]]]); minY = Math.min(minY, ys[i]); maxY = Math.max(maxY, ys[i]); }
  const B = Math.max(1, Math.min(64, Math.floor(Math.sqrt(N)))), bh = (maxY - minY) / B || 1, buckets = Array.from({ length: B }, () => []);
  for (const e of edges) {
    const b0 = Math.max(0, Math.min(B - 1, Math.floor((Math.min(e[1], e[3]) - minY) / bh))), b1 = Math.max(0, Math.min(B - 1, Math.floor((Math.max(e[1], e[3]) - minY) / bh)));
    for (let b = b0; b <= b1; b++) buckets[b].push(e);
  }
  const inside = (px, py) => {
    const b = Math.max(0, Math.min(B - 1, Math.floor((py - minY) / bh)));
    let c = false;
    for (const e of buckets[b]) if ((e[1] > py) !== (e[3] > py) && px < (e[2] - e[0]) * (py - e[1]) / (e[3] - e[1]) + e[0]) c = !c;
    return c;
  };
  const triIn = new Uint8Array(T);
  for (let t = 0; t < T; t++) {
    const a = tri[3 * t], b = tri[3 * t + 1], c = tri[3 * t + 2];
    triIn[t] = inside((xs[a] + xs[b] + xs[c]) / 3, (ys[a] + ys[b] + ys[c]) / 3) ? 1 : 0;
  }
  const isBoundary = (a, b) => next[a] === b || next[b] === a;
  // nodes: internal edges (midpoints) + triangle centroids for terminals/junctions
  const nodeX = [], nodeY = [], adj = [], edgeNode = new Int32Array(tri.length).fill(-1);
  const addNode = (x, y) => { nodeX.push(x); nodeY.push(y); adj.push([]); return nodeX.length - 1; };
  const link = (i, j) => { const d = Math.hypot(nodeX[i] - nodeX[j], nodeY[i] - nodeY[j]); adj[i].push([j, d]); adj[j].push([i, d]); };
  const midNode = e => {
    const o = half[e], key = o >= 0 && o < e ? o : e;
    let id = edgeNode[key];
    if (id < 0) {
      const a = tri[e], b = tri[e % 3 === 2 ? e - 2 : e + 1];
      id = addNode((xs[a] + xs[b]) / 2, (ys[a] + ys[b]) / 2); edgeNode[key] = id;
    }
    return id;
  };
  for (let t = 0; t < T; t++) {
    if (!triIn[t]) continue;
    const internal = [];
    for (let k = 0; k < 3; k++) {
      const e = 3 * t + k, a = tri[e], b = tri[k === 2 ? 3 * t : e + 1], o = half[e];
      if (o >= 0 && triIn[(o / 3) | 0] && !isBoundary(a, b)) internal.push(e);
    }
    const cx = (xs[tri[3 * t]] + xs[tri[3 * t + 1]] + xs[tri[3 * t + 2]]) / 3, cy = (ys[tri[3 * t]] + ys[tri[3 * t + 1]] + ys[tri[3 * t + 2]]) / 3;
    if (internal.length === 2) link(midNode(internal[0]), midNode(internal[1]));
    else if (internal.length === 1) link(midNode(internal[0]), addNode(cx, cy));
    else if (internal.length === 3) { const c = addNode(cx, cy); for (const e of internal) link(midNode(e), c); }
  }
  if (!nodeX.length) return [];
  // longest path (and, optionally, long side branches) through the skeleton graph
  const dijkstra = (sources) => {
    const dist = new Float64Array(nodeX.length).fill(Infinity), from = new Int32Array(nodeX.length).fill(-1), heap = [];
    const push = (d, n) => { heap.push([d, n]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    for (const s of sources) { dist[s] = 0; push(0, s); }
    while (heap.length) { const [d, n] = pop(); if (d > dist[n]) continue; for (const [m, w] of adj[n]) if (d + w < dist[m]) { dist[m] = d + w; from[m] = n; push(d + w, m); } }
    return { dist, from };
  };
  const farthest = (dist) => { let best = -1, bd = -1; for (let i = 0; i < dist.length; i++) if (dist[i] < Infinity && dist[i] > bd) { bd = dist[i]; best = i; } return best; };
  const used = new Uint8Array(nodeX.length), out = [];
  const trace = (end, from) => { const path = []; for (let n = end; n >= 0 && (!used[n] || path.length === 0 || true); n = from[n]) { path.push(n); if (from[n] < 0 || used[from[n]]) { if (from[n] >= 0) path.push(from[n]); break; } } return path.reverse(); };
  // component handling: start from node 0's component
  const seen = new Uint8Array(nodeX.length);
  for (let s0 = 0; s0 < nodeX.length; s0++) {
    if (seen[s0]) continue;
    const d0 = dijkstra([s0]);
    for (let i = 0; i < d0.dist.length; i++) if (d0.dist[i] < Infinity) seen[i] = 1;
    const a = farthest(d0.dist), da = dijkstra([a]), b = farthest(da.dist);
    const main = []; for (let n = b; n >= 0; n = da.from[n]) main.push(n);
    if (main.length < 2 || da.dist[b] < Math.max(opts.minLength ?? 6, width * 2.5)) continue;   // drop tiny fragments from sliver triangles
    main.forEach(n => used[n] = 1); out.push(main);
    const minBranch = Math.max(opts.minBranch ?? 10, width * 4);
    for (let guard = 0; guard < 6; guard++) {                       // long side branches (junction-shaped polygons)
      const srcs = []; for (let i = 0; i < used.length; i++) if (used[i]) srcs.push(i);
      const db = dijkstra(srcs); let bn = -1, bd = minBranch;
      for (let i = 0; i < db.dist.length; i++) if (!used[i] && db.dist[i] < Infinity && db.dist[i] > bd) { bd = db.dist[i]; bn = i; }
      if (bn < 0) break;
      const br = []; for (let n = bn; n >= 0 && !used[n]; n = db.from[n]) { br.push(n); used[n] = 1; }
      const join = db.from[br[br.length - 1]]; if (join >= 0) br.push(join);
      out.push(br.reverse());
    }
  }
  // smooth lightly, then simplify
  const tol = opts.tolerance ?? 0.2;
  const simplified = out.map(ids => {
    let pts = ids.map(n => [nodeX[n], nodeY[n]]);
    for (let it = 0; it < 2; it++) pts = pts.map((p, i) => (i === 0 || i === pts.length - 1) ? p : [(pts[i - 1][0] + 2 * p[0] + pts[i + 1][0]) / 4, (pts[i - 1][1] + 2 * p[1] + pts[i + 1][1]) / 4]);
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const rdp = (lo, hi) => {
      let md = 0, mi = -1; const [ax, ay] = pts[lo], [bx, by] = pts[hi], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
      for (let i = lo + 1; i < hi; i++) { const t = Math.max(0, Math.min(1, ((pts[i][0] - ax) * dx + (pts[i][1] - ay) * dy) / l2)); const d = Math.hypot(pts[i][0] - ax - dx * t, pts[i][1] - ay - dy * t); if (d > md) { md = d; mi = i; } }
      if (md > tol && mi > 0) { keep[mi] = 1; rdp(lo, mi); rdp(mi, hi); }
    };
    rdp(0, pts.length - 1);
    return pts.filter((_, i) => keep[i]);
  }).filter(l => l.length >= 2);
  // drop side lines that just run alongside the longer ones (sliver artefacts); keep genuine branches
  const len = l => { let s = 0; for (let i = 1; i < l.length; i++) s += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); return s; };
  const near = (p, line, r) => {
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, ay] = line[i], [bx, by] = line[i + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / l2));
      if (Math.hypot(p[0] - ax - dx * t, p[1] - ay - dy * t) <= r) return true;
    }
    return false;
  };
  simplified.sort((p, q) => len(q) - len(p));
  const kept = [];
  for (const line of simplified) {
    if (kept.length) {
      const far = line.filter(p => !kept.some(k => near(p, k, Math.max(3, width * 2.5))));
      if (far.length < 2 || len(line) < Math.max(12, width * 5)) continue;
    }
    kept.push(line);
  }
  if (kept.length) return kept;
  // very short stubs: fall back to the polygon's principal axis
  let mx = 0, my = 0; for (let i = 0; i < N; i++) { mx += xs[i]; my += ys[i]; } mx /= N; my /= N;
  let sxx = 0, sxy = 0, syy = 0; for (let i = 0; i < N; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy), ux = Math.cos(ang), uy = Math.sin(ang);
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < N; i++) { const t = (xs[i] - mx) * ux + (ys[i] - my) * uy; lo = Math.min(lo, t); hi = Math.max(hi, t); }
  return hi - lo > width * 0.8 ? [[[mx + ux * lo, my + uy * lo], [mx + ux * hi, my + uy * hi]]] : [];
}

const idbOpen = () => new Promise((res, rej) => {
  const rq = indexedDB.open('ohm-viewer-cache', 1);
  rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
  rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error);
});
async function idbGet(key) {
  try { const db = await idbOpen(); return await new Promise((res, rej) => { const r = db.transaction('kv').objectStore('kv').get(key); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
  catch (_) { return undefined; }
}
async function idbSet(key, value) {
  try { const db = await idbOpen(); await new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(value, key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
  catch (_) { /* a missing cache only costs a recompute */ }
}
const fnv1a = str => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };
// polys: GeoJSON polygon features (not rail). Returns LineString features carrying each polygon's properties, or null.
async function deriveRoadCentrelines(polys, onProgress) {
  if (typeof Delaunator === 'undefined') return null;
  const key = `roadCentres:${CENTRELINE_CACHE_VERSION}:${polys.length}:${fnv1a(polys.map(f => JSON.stringify(f.geometry.coordinates)).join('|'))}`;
  let perPolygon = await idbGet(key), cached = !!perPolygon;
  if (!perPolygon) {
    perPolygon = [];
    let last = performance.now();
    for (let i = 0; i < polys.length; i++) {
      const g = polys[i].geometry, parts = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      const lines = [];
      for (const rings of parts) {
        const lon0 = rings[0][0][0], lat0 = rings[0][0][1], kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110574;
        const local = rings.map(r => r.map(([lo, la]) => [(lo - lon0) * kx, (la - lat0) * ky]));
        for (const line of centrelinesFromPolygon(local)) lines.push(line.map(([x, y]) => [+(lon0 + x / kx).toFixed(7), +(lat0 + y / ky).toFixed(7)]));
      }
      perPolygon.push(lines);
      if (performance.now() - last > 30) { last = performance.now(); if (onProgress) onProgress(i / polys.length); await tick(); }
    }
    idbSet(key, perPolygon);
  }
  const features = [];
  polys.forEach((poly, i) => {
    for (const line of perPolygon[i] || []) features.push({ type: 'Feature', properties: poly.properties, geometry: { type: 'LineString', coordinates: line } });
  });
  console.info(`Road centrelines: ${features.length} lines traced from ${polys.length} road polygons${cached ? ' (cached)' : ''}`);
  return features;
}

// ---- Street lamps along roads -----------------------------------------------------------------------------------------
// Author a road polygon in roads_areas.geojson with   "lamps": true   (or "both" | "alternate" | "left" | "right")
// and lamps of the right period are generated along it at realistic spacing, set just behind the kerb.
// Optional extra fields on the same polygon:
//   lamps_from_year / lamps_to_year   when the lamps exist (default: the road's own dates, and no earlier than LAMP_ERAS[0].from)
//   lamp_type                         force one model: victorian | midcentury | modern | modern_residential
//   lamp_spacing                      metres along the road for each lamp (default depends on the era)
//   lamp_offset                       metres from the road edge to the lamp post (default LAMP_KERB_OFFSET)
// "left"/"right" are judged looking along the road from its west end (or south end, if it runs mainly north-south).
const LAMP_MODEL_DIR = 'models/lamps/';
const LAMP_ASSET_REVISION = 'street-lamps-v1';
const LAMP_MIN_ZOOM = 15;
const LAMP_KERB_OFFSET = 0.7;        // metres from the road edge to the post
const LAMP_END_MARGIN = 6;           // keep lamps this far from the ends of a road piece (junctions, joins to other roads)
const LAMP_DEDUPE_M = 4;             // overlapping road polygons must not stack two lamps on the same spot
// Periods, in order. `from` is inclusive, `to` exclusive. These are placeholders for the curators to settle (like the
// electric-window cutoff): gas lamps, then electric columns with sodium lanterns, then modern tapered columns.
const LAMP_ERAS = [
  { type: 'victorian',  from: 1850, to: 1935 },
  { type: 'midcentury', from: 1935, to: 1975 },
  { type: 'modern',     from: 1975, to: 99999, minorType: 'modern_residential' },
];
const LAMP_SPACING_M = { victorian: 30, midcentury: 36, modern: 40, modern_residential: 28 };   // along-road distance between lamps
const LAMP_TYPES = new Set(['victorian', 'midcentury', 'modern', 'modern_residential']);
const LAMP_FALLBACK_HALFWIDTH = { major: 3.5, minor: 2.5, track: 1.5 };
// "lamps" field -> null (none) or one of auto | both | alternate | left | right
function parseLampSides(v) {
  if (v == null || v === false || v === 0) return null;
  const t = String(v).trim().toLowerCase();
  if (['', 'no', 'false', '0', 'none', 'off'].includes(t)) return null;
  if (t === 'staggered' || t === 'alternate') return 'alternate';
  if (['both', 'opposite', 'left', 'right'].includes(t)) return t === 'opposite' ? 'both' : t;
  return 'auto';                                                  // true, 1, "yes", "true", ...
}
// Half the carriageway width of a road polygon (area / perimeter, in metres), so lamps can sit beside the edge.
function polyHalfWidthM(geom) {
  const parts = geom?.type === 'Polygon' ? [geom.coordinates] : geom?.type === 'MultiPolygon' ? geom.coordinates : [];
  let A = 0, P = 0;
  for (const rings of parts) {
    if (!rings?.[0]?.length) continue;
    const lat0 = rings[0][0][1], kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110574;
    rings.forEach((r, ri) => {
      let a = 0;
      for (let i = 0; i < r.length - 1; i++) {
        const x0 = r[i][0] * kx, y0 = r[i][1] * ky, x1 = r[i + 1][0] * kx, y1 = r[i + 1][1] * ky;
        a += x0 * y1 - x1 * y0; P += Math.hypot(x1 - x0, y1 - y0);
      }
      A += (ri === 0 ? 1 : -1) * Math.abs(a) / 2;
    });
  }
  return P > 0 && A > 0 ? Math.min(15, Math.max(0.8, A / P)) : null;
}

async function start() {
  // Warm the glTF loader modules now (the import map is active here), so they are cached before the first model is needed.
  for (const m of ['loaders/GLTFLoader.js', 'loaders/DRACOLoader.js', 'libs/meshopt_decoder.module.js']) import('three/addons/' + m).catch(() => {});
  // Ground textures for the starting season download alongside the data files below, not after them.
  const season0 = resolveSeason($('season').value);
  const groundImagesPromise = Promise.all(Object.keys(GROUND_FILES).map(kind => groundImage(kind, season0)));
  const dataPromise = Promise.all([
    getJson('tiles/meta.json', null),
    getJson('base.geojson', { type: 'FeatureCollection', features: [] }),
    getJson('buildings_master.geojson', null).then(m => m || getJson('buildings.geojson', null)),
    getJson('maps.json', { maps: [] }),
    getJsonFirst(FOREST_FILES, null),
    getJson('events.json', { events: [] }),
    getJson('roads.geojson', { type: 'FeatureCollection', features: [] }),
    getJson('roads_areas.geojson', { type: 'FeatureCollection', features: [] }),
    getJson('railway_models.geojson', { type: 'FeatureCollection', features: [] }),
    getJson('road_bridge_models.geojson', { type: 'FeatureCollection', features: [] }),
    getJson('borders.geojson', { type: 'FeatureCollection', features: [] }),
    getJson('border_models.geojson', { type: 'FeatureCollection', features: [] }),
    getJson(FIELDS_FILE, null),
    loadBitmap(TEXTURE_DIR + WATER_FILE),
  ].map(Loader.track('data')));
  const roadImages = ROAD_TEXTURE_KINDS.map(kind => drawRoadPattern(kind, season0));   // drawn while the downloads are in flight
  const [demMeta, baseRaw, masterRaw, mapsCfgRaw, forestsRaw, eventsCfgRaw, roadsRaw, roadAreasRaw, railwayModelsRaw, roadBridgeModelsRaw, bordersRaw, borderModelsRaw, fieldsRaw, waterBitmap] = await dataPromise;

  const demTiles = demMeta ? [BASE + LOCAL_DEM] : [GLOBAL_DEM];
  const demMax = Math.min(demMeta ? demMeta.maxzoom : 15, TERRAIN_MAXZOOM);
  Loader.set('data', 1, 'Preparing terrain and textures…');
  const [W, S, E, N] = AREA;

  // ---- local frame + terrain heights (shared by trees, water, mist). Start fetching straight away.
  const frame = makeFrame(AREA_CENTRE);
  const [lbW, lbS] = frame.toLocal(W, S), [lbE, lbN] = frame.toLocal(E, N);
  const LOCAL_BOX = [lbW, lbS, lbE, lbN];
  const heightfieldPromise = loadHeightfield().catch(err => { console.warn('Height field failed:', err); return null; });

  async function loadHeightfield() {
    const z = Math.max(demMeta ? demMeta.minzoom : 0, Math.min(demMax, TIER.heightZoom));
    const px = 256 * 2 ** z;
    const gx0 = Math.floor(mercX(DRAW_AREA[0]) * px) - 1, gx1 = Math.ceil(mercX(DRAW_AREA[2]) * px) + 1;
    const gy0 = Math.floor(mercY(DRAW_AREA[3]) * px) - 1, gy1 = Math.ceil(mercY(DRAW_AREA[1]) * px) + 1;
    const nx = gx1 - gx0 + 1, ny = gy1 - gy0 + 1;
    const data = new Int16Array(nx * ny).fill(-32768);
    const jobs = [];
    for (let ty = Math.floor(gy0 / 256); ty <= Math.floor(gy1 / 256); ty++)
      for (let tx = Math.floor(gx0 / 256); tx <= Math.floor(gx1 / 256); tx++)
        jobs.push({ tx, ty, url: demTiles[0].replace('{z}', z).replace('{x}', tx).replace('{y}', ty) });
    const blobs = await Promise.all(jobs.map(j => fetch(j.url).then(r => r.ok ? r.blob() : null).catch(() => null)));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let valid = 0;
    for (let k = 0; k < jobs.length; k++) {
      if (!blobs[k]) continue;
      const bmp = await createImageBitmap(blobs[k], { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      if (bmp.width !== 256 || bmp.height !== 256) { bmp.close(); continue; }
      ctx.clearRect(0, 0, 256, 256);
      ctx.drawImage(bmp, 0, 0);
      bmp.close();
      const px4 = ctx.getImageData(0, 0, 256, 256).data;
      const { tx, ty } = jobs[k];
      for (let y = 0; y < 256; y++) {
        const gy = ty * 256 + y;
        if (gy < gy0 || gy > gy1) continue;
        for (let x = 0; x < 256; x++) {
          const gx = tx * 256 + x;
          if (gx < gx0 || gx > gx1) continue;
          const o = (y * 256 + x) * 4;
          if (px4[o + 3] === 0) continue;                              // transparent = no data
          const h = Math.round(terrariumM(px4[o], px4[o + 1], px4[o + 2]) * 10);
          if (h > -32000 && h < 32000) { data[(gy - gy0) * nx + (gx - gx0)] = h; valid++; }
        }
      }
    }
    if (!valid) return null;
    if (valid < data.length) {
      // Gaps (no DEM data) take the height of the nearest valid sample, grown outwards a ring at a time, so ground, trees and water
      // in the strip beyond the area edge continue the terrain rather than jump to a flat average. Whatever is still empty after
      // that (a hole far from any data) gets the mean.
      let sum = 0; for (let i = 0; i < data.length; i++) if (data[i] !== -32768) sum += data[i];
      const mean = Math.round(sum / valid);
      for (let pass = 0; pass < 400; pass++) {
        let filled = 0; const next = data.slice();
        for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
          const i = y * nx + x; if (data[i] !== -32768) continue;
          let acc = 0, n = 0;
          if (x > 0 && data[i - 1] !== -32768) { acc += data[i - 1]; n++; }
          if (x < nx - 1 && data[i + 1] !== -32768) { acc += data[i + 1]; n++; }
          if (y > 0 && data[i - nx] !== -32768) { acc += data[i - nx]; n++; }
          if (y < ny - 1 && data[i + nx] !== -32768) { acc += data[i + nx]; n++; }
          if (n) { next[i] = Math.round(acc / n); filled++; }
        }
        data.set(next); if (!filled) break;
      }
      for (let i = 0; i < data.length; i++) if (data[i] === -32768) data[i] = mean;
      const missingPct = 100 * (data.length - valid) / data.length;
      if (missingPct > 8) console.warn(`Height data covers only ${(100 - missingPct).toFixed(0)}% of the drawn area (the area plus its ${VIEW_PAD_M} m mist strip); `
        + 'the rest continues the nearest terrain. If trees or ground look wrong near the edge, check that the DEM tiles reach that far.');
    }
    // MapLibre's terrain treats a DEM texel as sitting at its top-left corner (not its centre), so use the same
    // convention; surfaces on top still get a slope-aware margin (tolerantHeight) because GPUs differ by a texel or so.
    return new Heightfield({ x0: gx0 / px, y0: gy0 / px, dx: 1 / px, dy: 1 / px, nx, ny, data });
  }

  // ---- data preparation: keep only what touches the mapped area
  const asFc = (raw, keep) => ({
    type: 'FeatureCollection',
    features: (raw && Array.isArray(raw.features) ? raw.features : []).filter(f => {
      try { return f?.geometry && keep(f); } catch (_) { return false; }
    }),
  });
  const overlapsArea = f => bboxesOverlap(geomBBox(f.geometry), DRAW_AREA);      // keeps what reaches into the mist strip too

  // Numeric visibility window precomputed once per feature (like the _road_* fields below), so the date filters
  // are two cheap comparisons and the change points of each source can be listed up front.
  const datedProps = (p, undatedFrom) => ({
    _from: toYear(p.from_year) ?? undatedFrom ?? -99999,
    _to: toYear(p.to_year) ?? 99999,
  });
  // Urbanised ground is stored in base.geojson alongside green/wood/water polygons.
  // `hard_surface_year` is the year the area changes from earthy ground to a muted
  // grey hard surface; when omitted, the area stays earthy for its whole date range.
  const base = asFc(baseRaw, overlapsArea);
  // Fields come from fields.geojson only. Any kind "fields" left in base.geojson is dropped, and the field features are appended
  // before the look ids (fld0, fld1, ...) are assigned below, so everything downstream (map layers, farm life) is unchanged.
  const isFieldKind = f => String(f.properties?.kind || '').toLowerCase() === 'fields';
  if (!fieldsRaw) console.warn(`${FIELDS_FILE} was not loaded: no fields will be drawn (check the filename and project root)`);
  const fieldsFc = asFc(fieldsRaw, overlapsArea);
  base.features = [
    ...base.features.filter(f => !isFieldKind(f)),
    ...fieldsFc.features.map(f => ({ ...f, properties: { ...(f.properties || {}), kind: 'fields' } })),
  ];
  const fieldLookById = new Map();                     // _fid -> the look/rotation record from pickFieldLook (not stored on the GeoJSON)
  const fieldLookShown = new Map();                    // _fid -> look currently in the map's feature-state
  base.features = base.features.map((f, index) => {
    const p = f.properties || {};
    const isField = String(p.kind || '').toLowerCase() === 'fields';
    const look = isField ? pickFieldLook(f) : null;
    if (look) fieldLookById.set(`fld${index}`, look);
    return { ...f, properties: { ...p, ...datedProps(p, null),
      _urban_hard_from: toYear(p.hard_surface_year) ?? 99999,
      _bank_hard_from: toYear(p.bank_hard_year) ?? 99999,          // year a natural river bank becomes a stone embankment (never, by default)
      // A field's look changes with the year (era cut, then crop rotation: see fields.js), so what is on screen lives in per-feature
      // state (setFeatureState, see syncFieldLooks). `_looks_s` lists every look it can ever show, so each texture layer only draws
      // the fields that might need it; `_field_crop` is the fallback until state is set.
      ...(look ? { _fid: `fld${index}`, _field_crop: look.crop, _field_dir: look.dir, _looks_s: `|${fieldLooksOf(look).join('|')}|` } : {}),
    }};
  });
  // Water banks are built from the water polygons' outlines MINUS the edges that meet other water shown in the same years, so a river
  // reshaped by adding a polygon (or drawn twice) has banks only where water meets land. See buildBankLines in viewer_utils.js.
  const bankLines = { type: 'FeatureCollection', features: buildBankLines(base.features.filter(f => String(f.properties?.kind || '').toLowerCase() === 'water')) };
  const fieldFeatures = base.features.filter(f => String(f.properties?.kind || '').toLowerCase() === 'fields'
    && ['Polygon', 'MultiPolygon'].includes(f.geometry?.type));
  const urbanGroundFeatures = base.features.filter(f => String(f.properties?.kind || '').toLowerCase() === 'urban');
  // Borders are authored as LineString/MultiLineString features in borders.geojson.
  // The mesh builder emits terrain-conformable GLBs and a separate Point manifest.
  const borders = asFc(bordersRaw, overlapsArea);
  borders.features = borders.features.map(f => {
    const p = f.properties || {};
    return { ...f, properties: { ...p, ...datedProps(p, null) } };
  });
  const borderModels = asFc(borderModelsRaw, f => {
    const p = f.properties || {};
    const c = f.geometry?.type === 'Point' ? f.geometry.coordinates : null;
    const lon = Number(p.model_lon != null ? p.model_lon : c?.[0]);
    const lat = Number(p.model_lat != null ? p.model_lat : c?.[1]);
    return typeof p.model === 'string' && p.model.trim() !== '' && Number.isFinite(lon) && Number.isFinite(lat)
      && (inBounds([lon, lat], DRAW_AREA) || (Array.isArray(p.model_bbox) && p.model_bbox.length === 4
        && p.model_bbox[0] <= DRAW_AREA[2] && p.model_bbox[2] >= DRAW_AREA[0] && p.model_bbox[1] <= DRAW_AREA[3] && p.model_bbox[3] >= DRAW_AREA[1]));
  });
  borderModels.features = borderModels.features.map(f => {
    const p = f.properties || {};
    const c = f.geometry?.type === 'Point' ? f.geometry.coordinates : [];
    return { ...f, properties: { ...p,
      model_lon: Number(p.model_lon != null ? p.model_lon : c[0]),
      model_lat: Number(p.model_lat != null ? p.model_lat : c[1]),
      from_year: toYear(p.from_year), to_year: toYear(p.to_year),
    }};
  });
  const roads = asFc(roadsRaw, overlapsArea);
  const roadAreas = asFc(roadAreasRaw, overlapsArea);
  const railFeatureBySource = new Map();
  const railFeatureById = new Map();
  const roadFeatureBySource = new Map();
  const roadFeatureById = new Map();
  for (const feature of roads.features) {
    const p = feature.properties || {};
    if (String(p.kind || '').toLowerCase() === 'rail') {
      if (p.src != null) railFeatureBySource.set(String(p.src), feature);
      if (p.id != null) railFeatureById.set(String(p.id), feature);
    } else {
      if (p.src != null) roadFeatureBySource.set(String(p.src), feature);
      if (p.id != null) roadFeatureById.set(String(p.id), feature);
    }
  }

  // Generated railway manifest: each Point is the local origin of one per-feature GLB.
  // The GLBs use metres, +X east, +Y up and -Z north; model_lon/model_lat locate that origin.
  const railwayModels = asFc(railwayModelsRaw, f => {
    const p = f.properties || {};
    const coords = f.geometry?.type === 'Point' ? f.geometry.coordinates : null;
    const lonValue = p.model_lon != null ? p.model_lon : coords?.[0];
    const latValue = p.model_lat != null ? p.model_lat : coords?.[1];
    const lon = Number(lonValue), lat = Number(latValue);
    return typeof p.model === 'string' && p.model.trim() !== '' &&
      Number.isFinite(lon) && Number.isFinite(lat) && inBounds([lon, lat], DRAW_AREA);
  });
  railwayModels.features = railwayModels.features.map(f => {
    const p = f.properties || {};
    const coords = f.geometry?.type === 'Point' ? f.geometry.coordinates : [];
    return { ...f, properties: { ...p,
      model_lon: Number(p.model_lon != null ? p.model_lon : coords[0]),
      model_lat: Number(p.model_lat != null ? p.model_lat : coords[1]),
      from_year: toYear(p.from_year), to_year: toYear(p.to_year),
    }};
  });

  // Generated road-bridge manifest. Each Point marks the midpoint of its own GLB.
  const roadBridgeModels = asFc(roadBridgeModelsRaw, f => {
    const p = f.properties || {};
    const coords = f.geometry?.type === 'Point' ? f.geometry.coordinates : null;
    const lonValue = p.model_lon != null ? p.model_lon : coords?.[0];
    const latValue = p.model_lat != null ? p.model_lat : coords?.[1];
    const lon = Number(lonValue), lat = Number(latValue);
    return typeof p.model === 'string' && p.model.trim() !== '' &&
      Number.isFinite(lon) && Number.isFinite(lat) && inBounds([lon, lat], DRAW_AREA);
  });
  roadBridgeModels.features = roadBridgeModels.features.map(f => {
    const p = f.properties || {};
    const coords = f.geometry?.type === 'Point' ? f.geometry.coordinates : [];
    return { ...f, properties: { ...p,
      model_lon: Number(p.model_lon != null ? p.model_lon : coords[0]),
      model_lat: Number(p.model_lat != null ? p.model_lat : coords[1]),
      from_year: toYear(p.from_year), to_year: toYear(p.to_year),
    }};
  });

  // MapLibre's legacy layer-filter parser expects property names in comparison filters,
  // not nested expression arrays. Precompute the material/date fields once so the road
  // layers can use compact, reliable property filters when the annual year selection changes.
  const firstYear = (...values) => {
    for (const value of values) {
      const n = toYear(value);
      if (n !== null) return n;
    }
    return null;
  };
  const roadSurfaceProps = p => {
    const kind = String(p.kind || '').toLowerCase();
    const cls = String(p.cls || '').toLowerCase();
    const from = toYear(p.from_year), to = toYear(p.to_year);
    const surface = kind === 'rail' ? 'rail'
      : (kind === 'road' && cls === 'track') ? 'track'
      : (kind === 'path' || kind === 'trail') ? 'path'
      : (kind === 'road' && (cls === 'major' || cls === 'minor')) ? 'carriageway'
      : 'other';
    const cobbleYear = firstYear(p.cobble_year, p.cobbled_year, p.cobbles_year, p.setts_year, p.stone_year)
      ?? (cls === 'major' ? 1820 : 1870);
    const tarmacYear = firstYear(p.tarmac_year, p.asphalt_year, p.surfaced_year, p.macadam_year)
      ?? (cls === 'major' ? 1935 : 1955);
    // Pavements flank carriageways only (not tracks, paths or rail), and not on bridges or in tunnels.
    const flag = v => v === true || v === 1 || /^(yes|true|1|viaduct|aqueduct|movable|cantilever|suspension|arch)/i.test(String(v ?? ''));
    const paveOk = surface === 'carriageway' && !flag(p.bridge) && !flag(p.tunnel)
      && !(p.pavement === false || p.pavement === 'no' || p.pavement === 0);
    const paveGravel = firstYear(p.pavement_gravel_year) ?? cobbleYear;
    const paveHard = Math.max(firstYear(p.pavement_hard_year, p.pavement_tarmac_year) ?? tarmacYear, paveGravel);
    return {
      from_year: from, to_year: to,
      ...confidenceProps(p, from != null, to != null),          // _from_conf / _to_conf / _conf: how sure the dates are (see dateConfidence)
      _pave_ok: paveOk ? 1 : 0, _pave_gravel_from: paveGravel, _pave_hard_from: paveHard,
      _road_from: from == null ? -99999 : from,
      _road_to: to == null ? 99999 : to,
      _road_surface: surface,
      _road_cobble_year: cobbleYear,
      _road_tarmac_year: tarmacYear,
      _road_marking_year: Math.max(tarmacYear, 1960),
    };
  };
  // Keep the source attributes intact; the underscored fields are rendering helpers only.
  roads.features = roads.features.map(f => ({
    ...f, properties: { ...(f.properties || {}), ...roadSurfaceProps(f.properties || {}) }
  }));
  roadAreas.features = roadAreas.features.map(f => ({
    ...f, properties: { ...(f.properties || {}), ...roadSurfaceProps(f.properties || {}),
      ...(parseLampSides(f.properties?.lamps) ? { _road_halfwidth: polyHalfWidthM(f.geometry) } : {}) }     // used to set lamps beside the road edge
  }));
  // Road centrelines: traced from the road polygons (roads_areas.geojson), or taken from roads.geojson as a fallback.
  const notRail = f => { const p = f.properties || {}; return String(p.kind || '').toLowerCase() !== 'rail' && String(p.cls || '').toLowerCase() !== 'rail'; };
  let roadCentres = { type: 'FeatureCollection', features: [] };
  if (ROAD_LINES_FROM_AREAS && roadAreas.features.length) {
    statusEl.textContent = 'Tracing road centrelines…';
    const traced = await deriveRoadCentrelines(roadAreas.features.filter(notRail), p => { Loader.set('roads', p * 0.5, 'Tracing the old roads…'); statusEl.textContent = `Tracing road centrelines… ${Math.round(p * 100)}%`; });
    Loader.set('roads', 0.5);
    if (traced && traced.length) roadCentres.features = traced;
  }
  if (!roadCentres.features.length) roadCentres.features = roads.features.filter(notRail);   // fallback: the centrelines in roads.geojson
  if (!roadAreas.features.length) {
    console.warn('No buffered road polygons loaded from roads_areas.geojson');
    statusEl.textContent = 'Warning: roads_areas.geojson was not loaded (check the filename and project root)';
  }
  // Bridge polygons are drawn by their 3D bridge models, so keep them out of the draped 2D road layers
  // (otherwise a road/railway is also painted on the ground under the span). They stay in roadAreas above:
  // the centrelines traced from them are what let traffic cross the bridge.
  const isBridgePolygon = f => { const b = f.properties?.bridge; return b === true || b === 1 ||
    (typeof b === 'string' && ['true', 'yes', '1'].includes(b.trim().toLowerCase())); };
  const roadAreasDrawn = { ...roadAreas, features: roadAreas.features.filter(f => !isBridgePolygon(f)) };
  const forests = asFc(forestsRaw, overlapsArea);
  // forests use the same from_year/to_year convention as buildings; make sure they are numbers (or null)
  forests.features = forests.features.map(f => {
    const p = f.properties || {};
    return { ...f, properties: { ...p,
      from_year: p.from_year == null ? null : Number(p.from_year),
      to_year: p.to_year == null ? null : Number(p.to_year),
      ...datedProps(p, FOREST_UNDATED_FROM) } };
  });

  const mapsCfg = mapsCfgRaw && Array.isArray(mapsCfgRaw.maps) ? mapsCfgRaw : { maps: [] };
  const eventsCfg = eventsCfgRaw && Array.isArray(eventsCfgRaw.events) ? eventsCfgRaw : { events: [] };

  // ---- ground transitions: a pavement down each side of every road.
  // A draped MapLibre line layer (so it follows the terrain instead of floating on it), drawn as a wide stroke
  // centred on the road edge: the outer half is the visible pavement and the inner half is hidden under the
  // road surface drawn on top of it.
  // Material by year: trodden earth -> gravel -> tarmac/paving. Any road can override the defaults with
  //   pavement_gravel_year, pavement_hard_year, pavement: false (no pavement)
  const PAVEMENT_M = 1.8;                                       // width of each pavement, in metres
  const PAVEMENT_COLOURS = { dirt: '#857c62', gravel: '#a8a393', hard: '#9b9b97' };

  // Buildings: models are placed by centroid; everything else is clipped to the area so no footprint
  // pokes outside it.
  let master = null;
  if (masterRaw) {
    master = { type: 'FeatureCollection', features: [] };
    for (const f of Array.isArray(masterRaw.features) ? masterRaw.features : []) {
      try {
        if (!f?.geometry) continue;
        if (f.properties?.model) {
          if (inBounds(centroid(f.geometry), DRAW_AREA)) master.features.push(f);
        } else {
          const g = clipGeometryToBox(f.geometry, DRAW_AREA);
          if (g) master.features.push(g === f.geometry ? f : { ...f, geometry: g });
        }
      } catch (_) {}
    }
  }
  if (master) master.features = master.features.map(f =>
    ({ ...f, properties: { ...(f.properties || {}), ...datedProps(f.properties || {}, MODERN_FROM),
      ...confidenceProps(f.properties || {}, toYear(f.properties?.from_year) != null, toYear(f.properties?.to_year) != null) } }));
  // The GLB path is stored per feature in properties.model. Resolve it against the
  // page URL so both project-relative paths (models/id.glb) and root-relative paths work.
  const MODEL_ASSET_REVISION = 'window-materials-v21-two-types-20261120';
  const modelUrl = feature => {
    const value = feature?.properties?.model;
    if (typeof value !== 'string' || !value.trim()) return null;
    // Model paths are project-relative (for example, models/b000123.glb), just like
    // the other project assets. Use the project directory rather than document.baseURI
    // so a page-level <base> element cannot silently redirect model requests.
    // The revision query forces the browser and local static server to request the
    // current GLB rather than reuse a cached response from before a material rename.
    try {
      const url = new URL(value.trim().replace(/\\/g, '/'), BASE);
      url.searchParams.set('assetrev', MODEL_ASSET_REVISION);
      return url.href;
    } catch (_) { return null; }
  };
  // Optional companion GLBs are requested ONLY for IDs listed here. Keep these empty
  // until chimney or lamp marker files have actually been added to the project.
  // Add IDs as strings, for example: new Set(['42', '1003']).
  const CHIMNEY_MARKER_IDS = new Set([]);
  const LIGHT_MARKER_IDS = new Set([]);

  // Chimney markers live beside the building model: models/42.glb -> models/42_chimney.glb.
  const chimneyModelUrl = feature => {
    const id = feature?.properties?.id;
    const key = id == null ? '' : String(id).trim();
    const buildingUrl = modelUrl(feature);
    if (!key || !CHIMNEY_MARKER_IDS.has(key) || !buildingUrl) return null;
    try { return new URL(`${encodeURIComponent(key)}_chimney.glb`, new URL('.', buildingUrl)).href; }
    catch (_) { return null; }
  };
  // Artificial lamp positions use the same convention: models/1003.glb -> models/1003_lights.glb.
  const lightMarkerModelUrl = feature => {
    const id = feature?.properties?.id;
    const key = id == null ? '' : String(id).trim();
    const buildingUrl = modelUrl(feature);
    if (!key || !LIGHT_MARKER_IDS.has(key) || !buildingUrl) return null;
    try { return new URL(`${encodeURIComponent(key)}_lights.glb`, new URL('.', buildingUrl)).href; }
    catch (_) { return null; }
  };
  const modelCandidates = master
    ? master.features.filter(f => modelUrl(f) !== null)
    : [];
  const RAILWAY_ASSET_REVISION = 'railway-bridge-profile-v4-polygon-source-20261202';
  const railwayModelUrl = feature => {
    const value = feature?.properties?.model;
    if (typeof value !== 'string' || !value.trim()) return null;
    try {
      const url = new URL(value.trim().replace(/\\/g, '/'), BASE);
      url.searchParams.set('assetrev', RAILWAY_ASSET_REVISION);
      return url.href;
    } catch (_) { return null; }
  };
  const railwayCandidates = railwayModels.features.filter(f => railwayModelUrl(f) !== null);
  const RAILWAY_MODEL_MIN_ZOOM = 14.5;
  const ROAD_BRIDGE_ASSET_REVISION = 'low-poly-road-bridges-major-minor-track-v2-20261202';
  const roadBridgeModelUrl = feature => {
    const value = feature?.properties?.model;
    if (typeof value !== 'string' || !value.trim()) return null;
    try {
      const url = new URL(value.trim().replace(/\\/g, '/'), BASE);
      url.searchParams.set('assetrev', ROAD_BRIDGE_ASSET_REVISION);
      return url.href;
    } catch (_) { return null; }
  };
  const roadBridgeCandidates = roadBridgeModels.features.filter(f => roadBridgeModelUrl(f) !== null);
  const ROAD_BRIDGE_MODEL_MIN_ZOOM = 14.5;
  const BORDER_ASSET_REVISION = 'low-poly-borders-v1-terrain-conform-20261120';
  const borderModelUrl = feature => {
    const value = feature?.properties?.model;
    if (typeof value !== 'string' || !value.trim()) return null;
    try { const url = new URL(value.trim().replace(/\\/g, '/'), BASE); url.searchParams.set('assetrev', String(feature?.properties?.model_hash || BORDER_ASSET_REVISION)); return url.href; }
    catch (_) { return null; }
  };
  const borderCandidates = borderModels.features.filter(f => borderModelUrl(f) !== null);
  const BORDER_MODEL_MIN_ZOOM = 14.0;

  // Train routes are derived from the same roads.geojson rail centrelines used to
  // generate the 3D railway meshes. Nearby line endpoints are snapped together so
  // a train can continue across adjacent source features instead of stopping at
  // every GeoJSON way boundary. Coordinates are local east/north metres.
  const TRAIN_MIN_ZOOM = 14.5;
  const TRAIN_RAILHEAD_HEIGHT = 0.48;       // rail top above the generated ballast base
  const TRAIN_ROUTE_MAX_LENGTH = 12000;     // long enough for trains to traverse the visible area and leave naturally
  const TRAIN_MAX_ROUTE_SEGMENTS = 180;      // safety cap for dense junctions
  const TRAIN_MIN_SEGMENT_LENGTH_METRES = 0.5; // retain short OSM ways, including bridge spans/connectors
  const TRAIN_NODE_SNAP_METRES = 7;
  const trainRailNodes = [];
  const trainRailSegments = [];
  const trainRailBuckets = new Map();
  function trainNodeFor(point) {
    const cell = TRAIN_NODE_SNAP_METRES;
    const gx = Math.floor(point[0] / cell), gy = Math.floor(point[1] / cell);
    let best = -1, bestD2 = cell * cell;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const list = trainRailBuckets.get(`${gx + ox},${gy + oy}`);
      if (!list) continue;
      for (const id of list) {
        const n = trainRailNodes[id];
        const dx = n.point[0] - point[0], dy = n.point[1] - point[1], d2 = dx * dx + dy * dy;
        if (d2 <= bestD2) { best = id; bestD2 = d2; }
      }
    }
    if (best >= 0) return best;
    const id = trainRailNodes.length, key = `${gx},${gy}`;
    trainRailNodes.push({ point: point.slice(), edges: [] });
    if (!trainRailBuckets.has(key)) trainRailBuckets.set(key, []);
    trainRailBuckets.get(key).push(id);
    return id;
  }
  function trainPathCumulative(points) {
    const cumulative = [0];
    for (let i = 1; i < points.length; i++)
      cumulative.push(cumulative[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    return cumulative;
  }
  const isBridgeValue = value => value === true || value === 1 ||
    (typeof value === 'string' && ['true', 'yes', '1'].includes(value.trim().toLowerCase()));
  function buildTrainRailGraph(features) {
    for (const feature of features) {
      const props = feature.properties || {};
      if (String(props.kind || '').toLowerCase() !== 'rail') continue;
      const geometry = feature.geometry;
      const lines = geometry?.type === 'LineString' ? [geometry.coordinates]
        : geometry?.type === 'MultiLineString' ? geometry.coordinates : [];
      for (const line of lines) {
        const points = [];
        for (const coord of line || []) {
          if (!coord || !Number.isFinite(Number(coord[0])) || !Number.isFinite(Number(coord[1]))) continue;
          const local = frame.toLocal(Number(coord[0]), Number(coord[1]));
          if (!points.length || Math.hypot(local[0] - points.at(-1)[0], local[1] - points.at(-1)[1]) > 0.05) points.push(local);
        }
        if (points.length < 2) continue;
        let cumulative = trainPathCumulative(points);
        if (cumulative.at(-1) < TRAIN_MIN_SEGMENT_LENGTH_METRES) continue;
        const startNode = trainNodeFor(points[0]);
        const endNode = trainNodeFor(points.at(-1));
        points[0] = trainRailNodes[startNode].point.slice();
        points[points.length - 1] = trainRailNodes[endNode].point.slice();
        cumulative = trainPathCumulative(points);
        const length = cumulative.at(-1);
        if (length < TRAIN_MIN_SEGMENT_LENGTH_METRES || startNode === endNode) continue;
        const id = trainRailSegments.length;
        const segment = { id, points, cumulative, length, startNode, endNode,
          from: toYear(props.from_year) ?? -99999, to: toYear(props.to_year) ?? 99999,
          bridge: isBridgeValue(props.bridge),
          sourceId: props.id ?? props.src ?? null, name: props.name ?? null };
        trainRailSegments.push(segment);
        trainRailNodes[startNode].edges.push(id);
        trainRailNodes[endNode].edges.push(id);
      }
    }
  }
  buildTrainRailGraph(roads.features);

  // ---- style (static: every layer in its final order, so MapLibre never has to re-stack the terrain)
  const slider = $('yearSlider'), yearEl = $('year');
  const timelineIndex = () => Number(slider.value);
  const year = () => timelineIndex();
  const timelineLabel = () => String(year());
  const updateTimelineLabel = () => { yearEl.textContent = timelineLabel(); };
  updateTimelineLabel();
  const y0 = year();

  // ---- change points: the moments at which each source's visible set can change. During a slider drag or playback,
  // a source is only re-filtered (which makes MapLibre re-tile it) when the year crosses one of its change points.
  const EPS = 1e-6;
  const changePoints = (feats, startKeys, endKeys) => {
    const set = new Set();
    for (const f of feats) {
      const p = f.properties || {};
      for (const k of startKeys) { const v = p[k]; if (Number.isFinite(v) && Math.abs(v) < 90000) set.add(v); }
      for (const k of endKeys)   { const v = p[k]; if (Number.isFinite(v) && Math.abs(v) < 90000) set.add(v + EPS); }
    }
    return Float64Array.from(set).sort();
  };
  const slotOf = (pts, y) => { let lo = 0, hi = pts.length; while (lo < hi) { const m = (lo + hi) >> 1; if (pts[m] <= y) lo = m + 1; else hi = m; } return lo; };
  const basePts = changePoints(base.features, ['_from'], ['_to']);
  const roadPts = changePoints([...roads.features, ...roadAreas.features],
    ['_road_from', '_road_cobble_year', '_road_tarmac_year', '_road_marking_year', '_pave_gravel_from', '_pave_hard_from'], ['_road_to']);
  const forestPts = changePoints(forests.features, ['_from'], ['_to']);
  const buildingPts = master ? changePoints(master.features, ['_from'], ['_to']) : new Float64Array(0);
  // urban-ground colours only change when the year crosses a hard_surface_year, so restyle it only then
  const urbanHardPts = changePoints(base.features, ['_urban_hard_from'], []);
  let urbanSlot = -1;
  const slots = { base: slotOf(basePts, y0), roads: slotOf(roadPts, y0), forests: slotOf(forestPts, y0), buildings: slotOf(buildingPts, y0) };

  // Visible from from_year (or `undated` when there is none) up to and including to_year.
  // (undated features already got their defaults baked into _from/_to by datedProps)
  const dated = y => [['<=', ['get', '_from'], y], ['>=', ['get', '_to'], y]];
  const dateF = dated, buildingDateF = dated, forestDateF = dated;
  // Muted earth before hard surfacing; neutral weathered stone/concrete afterwards.
  // `_urban_hard_from` defaults to 99999, so an unspecified hard_surface_year stays brown.
  const urbanGroundColour = y => ['case', ['<=', ['get', '_urban_hard_from'], y], '#74777a', '#898573'];
  const urbanGroundOutline = y => ['case', ['<=', ['get', '_urban_hard_from'], y], '#606467', '#74715f'];

  const K = (kind, cls) => cls
    ? ['all', ['==', ['get', 'kind'], kind], ['==', ['get', 'cls'], cls]]
    : ['==', ['get', 'kind'], kind];
  const zoomW = (a, b) => ['interpolate', ['linear'], ['zoom'], 12, a, 17, b];
  // What a field shows depends on the year: before FIELD_ERA_CUT its early look, then its crop rotation, then its authored crop (see
  // fieldCropAt). That is held as per-feature STATE ({ look }), not in the paint expressions, so a new year costs a state update
  // and a repaint instead of a rebuild of every tile. The texture is one layer per look, each drawing only the fields in that look.
  const fieldShown = ['coalesce', ['feature-state', 'look'], ['get', '_field_crop']];
  const fieldColour = season => ['match', fieldShown,
    ...Object.keys(FIELD_CROPS).flatMap(crop => [crop, fieldBaseColour(crop, season)]),
    fieldBaseColour('pasture', season)];
  const fieldTexLooks = [...new Set(fieldFeatures.flatMap(f => String(f.properties._looks_s).split('|').filter(Boolean)))].sort();
  const fieldTexId = look => `base-fields-texture-${look}`;
  const fieldPatternOf = (look, season) => ['concat', 'field:', look, ':', ['to-string', ['get', '_field_dir']], ':', season];
  const fieldTexFilter = (look, df) => ['all', K('fields'), ['in', `|${look}|`, ['get', '_looks_s']], ...df];

  const groundImages = await groundImagesPromise;      // initial season, ready before the map exists
  Loader.set('tex', 1, 'Starting the map…');
  const texVisible = $('texVis').checked ? 'visible' : 'none';

  const baseDefs = [
    { id: 'base-fields-base', type: 'fill', kf: K('fields'), paint: {
        'fill-color': fieldColour(season0), 'fill-outline-color': '#5f684b', 'fill-opacity': 1 } },
    { id: 'base-green', type: 'fill', kf: K('green'), paint: {
        'fill-color': greenColour(season0),
        'fill-opacity': 0.9, 'fill-outline-color': '#92aa79' } },
    { id: 'base-wood', type: 'fill', kf: K('wood'), paint: { 'fill-color': '#bbd19e' } },
    { id: 'base-water', type: 'fill', kf: K('water'), paint: { 'fill-color': '#a8cfe6' } },
    { id: 'base-stream', type: 'line', kf: ['all', K('waterway'), ['!=', ['get', 'cls'], 'river']],
      paint: { 'line-color': '#8fbbdc', 'line-width': zoomW(1, 3) } },
    { id: 'base-river', type: 'line', kf: K('waterway', 'river'),
      paint: { 'line-color': '#8fbbdc', 'line-width': zoomW(3, 16) } },
  ];

  // Buffered road polygons: true ground dimensions, drawn by MapLibre and draped over the terrain.
  // The filter definitions below use MapLibre's property-name filter syntax. Material dates were
  // precomputed on each feature above, avoiding nested expressions inside layer filters.
  const ROAD_AREA_FILTER = ['in', 'kind', 'rail', 'road', 'path', 'trail'];
  const ROAD_CARRIAGEWAY_FILTER = ['==', '_road_surface', 'carriageway'];
  const ROAD_TRACK_FILTER = ['==', '_road_surface', 'track'];
  const ROAD_PATH_FILTER = ['==', '_road_surface', 'path'];
  const ROAD_RAIL_FILTER = ['==', '_road_surface', 'rail'];

  // Separate expression forms are used in paint properties, which accept full expressions.
  const ROAD_RAIL = ['==', ['get', '_road_surface'], 'rail'];
  const ROAD_TRACK = ['==', ['get', '_road_surface'], 'track'];
  const ROAD_PATH = ['==', ['get', '_road_surface'], 'path'];

  const roadAreaDateFilters = y => [
    ['<=', '_road_from', y],
    ['>=', '_road_to', y],
  ];
  const roadAreaFilters = y => ({
    all: ['all', ROAD_AREA_FILTER, ...roadAreaDateFilters(y)],
    track: ['all', ['in', '_road_surface', 'track', 'path'], ...roadAreaDateFilters(y)],
    earlyRoad: ['all', ROAD_CARRIAGEWAY_FILTER, ['>', '_road_cobble_year', y], ...roadAreaDateFilters(y)],
    cobbledRoad: ['all', ROAD_CARRIAGEWAY_FILTER, ['<=', '_road_cobble_year', y], ['>', '_road_tarmac_year', y], ...roadAreaDateFilters(y)],
    asphaltRoad: ['all', ROAD_CARRIAGEWAY_FILTER, ['<=', '_road_tarmac_year', y], ...roadAreaDateFilters(y)],
    rail: ['all', ROAD_RAIL_FILTER, ...roadAreaDateFilters(y)],
    majorMarked: ['all', ['==', 'kind', 'road'], ['==', 'cls', 'major'], ['<=', '_road_marking_year', y], ...roadAreaDateFilters(y)],
    trackLines: ['all', ['==', 'kind', 'road'], ['==', 'cls', 'track'], ...roadAreaDateFilters(y)],
    wornRoad: ['all', ROAD_CARRIAGEWAY_FILTER, ['>', '_road_tarmac_year', y], ...roadAreaDateFilters(y)],   // earth and cobbled roads
    earthRoad: ['all', ROAD_CARRIAGEWAY_FILTER, ['>', '_road_cobble_year', y], ...roadAreaDateFilters(y)],  // unsurfaced roads
  });

  const fadeIn = (a, b, o) => ['interpolate', ['linear'], ['zoom'], a, 0, b, o];
  // Line widths/offsets are in screen pixels, so convert metres -> pixels for every zoom. Base-2 interpolation of the
  // zoom 12 and 20 stops is exact, because the pixel size of a metre doubles with each zoom level.
  const PX_PER_M = z => 2 ** z / (78271.517 * Math.cos(AREA_CENTRE[1] * Math.PI / 180));
  // Soft building shadows draped on the ground. The sun is due south, so the shadow falls north: a few copies of the
  // footprint pushed progressively further north at low opacity (a stepped falloff), plus a blurred ring for contact
  // darkening on every side. Pixel offsets are zoom-scaled so they stay a fixed number of metres on the ground.
  const SHADOW_COLOUR = '#0d1218';
  const SHADOW_FILLS = [[2, 0.11], [4, 0.09], [6.5, 0.07]];   // [metres north, opacity]
  const SHADOW_LAYER_IDS = [...SHADOW_FILLS.map((_, i) => `bld-shadow-${i + 1}`), 'bld-shadow-contact'];
  const shadowShift = m => ['interpolate', ['exponential', 2], ['zoom'],
    12, ['literal', [0, -m * PX_PER_M(12)]], 20, ['literal', [0, -m * PX_PER_M(20)]]];
  const groundWidth = metres => ['interpolate', ['exponential', 2], ['zoom'], 12, metres * PX_PER_M(12), 20, metres * PX_PER_M(20)];

  // Pre-Improvement ploughland: curved ridges drawn as lines over the (plain soil) texture, only while the field is in its early look.
  const RIG_LOOKS = ['rigOats', 'rigBere', 'rigPlough'];
  const rigColour = (season, key) => ['match', ['get', 'look'], ...RIG_LOOKS.flatMap(l => [l, FIELD_CROPS[l].seasons[season].lines[key] || 'rgba(0,0,0,0)']), 'rgba(0,0,0,0)'];
  const RIG_LAYERS = [
    { id: 'rig-furrow', kind: 'furrow', colour: 'furrow', fade: [15, 16.2, 0.8], paint: { 'line-width': groundWidth(1.5), 'line-blur': groundWidth(0.8) } },
    { id: 'rig-crest', kind: 'crest', colour: 'crest', fade: [15, 16.2, 0.55], paint: { 'line-width': groundWidth(3.4), 'line-blur': groundWidth(2) } },
    { id: 'rig-crop', kind: 'crest', colour: 'crop', fade: [15.4, 16.4, 0.9], paint: { 'line-width': groundWidth(1.3), 'line-dasharray': [0.7, 1.1] } },
  ];
  let rigShown = y0 < FIELD_ERA_CUT;
  const rigOpacity = d => rigShown ? fadeIn(...d.fade) : 0;
  const rigFilter = (d, df) => ['all', ['==', ['get', 'kind'], d.kind], ...df];
  const ROAD_AREA_LAYERS = [
    { id: 'road-areas-base', source: 'roadAreas', type: 'fill', filterKey: 'all', paint: {
        'fill-color': ['case', ROAD_RAIL, '#77736b', ROAD_TRACK, '#787563', ROAD_PATH, '#928b78',
          ['==', ['get', 'cls'], 'major'], '#898371', '#97917f'],
        'fill-outline-color': ['case', ROAD_RAIL, '#504d48', ROAD_TRACK, '#625f50', ROAD_PATH, '#716c5b', '#716d5d'],
        'fill-opacity': 0.93 } },
    // Keep the solid undercoat identical to the bridge road material; the pattern adds only faint aggregate.
    { id: 'road-areas-asphalt-base', source: 'roadAreas', type: 'fill', filterKey: 'asphaltRoad', paint: {
        'fill-color': '#52555c', 'fill-outline-color': '#41454c', 'fill-opacity': 1 } },
    { id: 'road-areas-track-texture', minzoom: 13.5, source: 'roadAreas', type: 'fill', filterKey: 'track', paint: {
        'fill-pattern': `road:mud:${season0}`, 'fill-opacity': fadeIn(13.5, 14.5, 0.80) } },
    { id: 'road-areas-old-road-texture', minzoom: 13.5, source: 'roadAreas', type: 'fill', filterKey: 'earlyRoad', paint: {
        'fill-pattern': `road:earth:${season0}`, 'fill-opacity': fadeIn(13.5, 14.5, 0.72) } },
    { id: 'road-areas-cobble-texture', minzoom: 13.5, source: 'roadAreas', type: 'fill', filterKey: 'cobbledRoad', paint: {
        'fill-pattern': `road:cobble:${season0}`, 'fill-opacity': fadeIn(13.5, 14.5, 0.92) } },
    { id: 'road-areas-asphalt-texture', minzoom: 13.5, source: 'roadAreas', type: 'fill', filterKey: 'asphaltRoad', paint: {
        'fill-color': '#52555c', 'fill-pattern': `road:asphalt:${season0}`, 'fill-opacity': fadeIn(13.5, 14.5, 0.90) } },
    { id: 'road-areas-rail-texture', minzoom: 13.5, source: 'roadAreas', type: 'fill', filterKey: 'rail', paint: {
        'fill-pattern': `road:ballast:${season0}`, 'fill-opacity': fadeIn(13.5, 14.5, 0.88) } },
    // Road wear: a darker, polished strip down the middle of earth and cobbled roads, plus wheel ruts on unsurfaced ones.
    { id: 'road-wear-centre', minzoom: 15, source: 'roadCentres', type: 'line', filterKey: 'wornRoad', paint: {
        'line-color': '#6f6958', 'line-width': groundWidth(1.7), 'line-blur': groundWidth(0.9), 'line-opacity': fadeIn(15, 16, 0.34) } },
    { id: 'road-rut-left', minzoom: 15.5, source: 'roadCentres', type: 'line', filterKey: 'earthRoad', paint: {
        'line-color': '#5c5646', 'line-width': groundWidth(0.38), 'line-offset': groundWidth(-0.95), 'line-blur': groundWidth(0.18), 'line-opacity': fadeIn(15.5, 16.5, 0.42) } },
    { id: 'road-rut-right', minzoom: 15.5, source: 'roadCentres', type: 'line', filterKey: 'earthRoad', paint: {
        'line-color': '#5c5646', 'line-width': groundWidth(0.38), 'line-offset': groundWidth(0.95), 'line-blur': groundWidth(0.18), 'line-opacity': fadeIn(15.5, 16.5, 0.42) } },
    // Tracks retain subtle wheel wear, but the tones now sit much closer to the surrounding soil.
    { id: 'road-track-rut-left', minzoom: 15, source: 'roadCentres', type: 'line', filterKey: 'trackLines', paint: {
        'line-color': '#5c594b', 'line-width': zoomW(0.2, 0.65), 'line-offset': zoomW(-0.65, -1.8),
        'line-opacity': 0.36, 'line-blur': 0.25 } },
    { id: 'road-track-rut-right', minzoom: 15, source: 'roadCentres', type: 'line', filterKey: 'trackLines', paint: {
        'line-color': '#5c594b', 'line-width': zoomW(0.2, 0.65), 'line-offset': zoomW(0.65, 1.8),
        'line-opacity': 0.36, 'line-blur': 0.25 } },
    { id: 'road-track-grass-crown', minzoom: 15, source: 'roadCentres', type: 'line', filterKey: 'trackLines', paint: {
        'line-color': '#858674', 'line-width': zoomW(0.2, 0.65), 'line-opacity': 0.28 } },
    // Modern major roads use one simple dashed white centre line, with no solid edge markings.
    { id: 'road-marking-centre', minzoom: 15, source: 'roadCentres', type: 'line', filterKey: 'majorMarked', paint: {
        'line-color': '#ffffff', 'line-width': zoomW(0.3, 0.9), 'line-dasharray': [3, 3],
        'line-opacity': 0.90 } },
  ];
  const ROAD_AREA_LAYER_IDS = ROAD_AREA_LAYERS.map(d => d.id);

  // ---- ground transition layers (road pavements)
  // Line widths are in screen pixels, so convert metres -> pixels for every zoom. Base-2 interpolation of the
  // zoom 12 and 20 stops is exact, because the pixel size of a metre doubles with each zoom level.
  const GROUND_MATERIALS = ['dirt', 'gravel', 'hard'];
  const pavementFilters = y => {
    const common = [['==', '_pave_ok', 1], ...roadAreaDateFilters(y)];
    return {
      dirt:   ['all', ...common, ['>',  '_pave_gravel_from', y]],
      gravel: ['all', ...common, ['<=', '_pave_gravel_from', y], ['>', '_pave_hard_from', y]],
      hard:   ['all', ...common, ['<=', '_pave_hard_from', y]],
    };
  };
  const PAVEMENT_LAYERS = GROUND_MATERIALS.map(m => ({ id: `road-pavement-${m}`, material: m, source: 'roadAreas',
    paint: { 'line-color': PAVEMENT_COLOURS[m], 'line-width': groundWidth(2 * PAVEMENT_M), 'line-opacity': fadeIn(14, 14.8, 1) } }));
  const PAVEMENT_LAYER_IDS = PAVEMENT_LAYERS.map(d => d.id);
  const setPavementFilters = y => { const f = pavementFilters(y);
    PAVEMENT_LAYERS.forEach(d => map.getLayer(d.id) && map.setFilter(d.id, f[d.material], { validate: false })); };

  // Road verges: a soft grass fringe just outside the pavement (or outside the carriageway edge before pavements).
  const VERGE_M = 1.5;
  const vergeColour = season => mixHex(GREEN_TINT[season], '#59683a', 0.4);
  const VERGE_LAYER = { id: 'road-verge', source: 'roadAreas', paint: { 'line-color': vergeColour(season0),
    'line-width': groundWidth(2 * (PAVEMENT_M + VERGE_M)), 'line-blur': groundWidth(VERGE_M), 'line-opacity': fadeIn(14, 15, 0.85) } };
  const vergeFilter = y => ['all', ['==', '_pave_ok', 1], ...roadAreaDateFilters(y)];
  const setVergeFilter = y => map.getLayer(VERGE_LAYER.id) && map.setFilter(VERGE_LAYER.id, vergeFilter(y), { validate: false });

  // Waterside banks: a soft muddy margin with a thin shingle line at the water's edge. A water feature with
  // `bank_hard_year` gets a narrow stone embankment from that year instead.
  const BANK_LAYERS = [
    { id: 'water-bank-mud', minzoom: 13, mat: 'natural', paint: { 'line-color': '#7a6f55', 'line-width': groundWidth(2 * 3.2),
        'line-blur': groundWidth(2.4), 'line-opacity': fadeIn(13, 14, 0.8) } },
    { id: 'water-bank-shingle', minzoom: 14, mat: 'natural', paint: { 'line-color': '#a39b86', 'line-width': groundWidth(2 * 1.3),
        'line-blur': groundWidth(0.7), 'line-opacity': fadeIn(14, 15, 0.85) } },
    { id: 'water-bank-stone', minzoom: 14, mat: 'hard', paint: { 'line-color': '#7f7e79', 'line-width': groundWidth(2 * 1.2),
        'line-opacity': fadeIn(14, 15, 0.95) } },
  ];
  const bankFilters = y => {
    const common = [...dateF(y)];                       // the banks source holds nothing but bank lines
    return { natural: ['all', ...common, ['>', ['get', '_bank_hard_from'], y]], hard: ['all', ...common, ['<=', ['get', '_bank_hard_from'], y]] };
  };
  const setBankFilters = y => { const f = bankFilters(y);
    BANK_LAYERS.forEach(d => map.getLayer(d.id) && map.setFilter(d.id, f[d.mat], { validate: false })); };

  // "How sure are we?" overlay (curator tool): roads and buildings whose start or end date is approximate (amber) or conjectural (purple).
  // Off by default. Filters follow the same change-points as the layers they sit on, so they cost no extra reloads (see applyFilters).
  const CONF_COLOUR = ['match', ['get', '_conf'], 2, '#f0b429', 3, '#b04fd6', 'rgba(0,0,0,0)'];
  const confRoadFilter = y => ['all', ['<=', ['get', '_road_from'], y], ['>=', ['get', '_road_to'], y], ['>=', ['get', '_conf'], 2]];
  const confBuildingFilter = y => ['all', ...buildingDateF(y), ['>=', ['get', '_conf'], 2]];
  const CONF_LAYERS = [
    { id: 'conf-roads', type: 'fill', source: 'roadAreas', filter: confRoadFilter(y0), layout: { visibility: 'none' }, paint: { 'fill-color': CONF_COLOUR, 'fill-opacity': 0.6 } },
    ...(master ? [
      { id: 'conf-buildings', type: 'fill', source: 'master-buildings', filter: confBuildingFilter(y0), layout: { visibility: 'none' }, paint: { 'fill-color': CONF_COLOUR, 'fill-opacity': 0.5 } },
      { id: 'conf-buildings-line', type: 'line', source: 'master-buildings', filter: confBuildingFilter(y0), layout: { visibility: 'none', 'line-join': 'round' },
        paint: { 'line-color': CONF_COLOUR, 'line-width': groundWidth(2.4), 'line-opacity': 0.95 } },
    ] : []),
  ];
  const setConfFilters = (which, y) => {
    for (const d of CONF_LAYERS) {
      const roads = d.source === 'roadAreas';
      if ((which === 'roads') === roads && map.getLayer(d.id)) map.setFilter(d.id, roads ? confRoadFilter(y) : confBuildingFilter(y), { validate: false });
    }
  };

  const histMaps = (mapsCfg.maps || [])
    .filter(m => m.tiles && m.from_year != null && m.to_year != null)
    .sort((a, b) => a.from_year - b.from_year);
  histMaps.forEach((m, i) => { m.layerId = `hist-map-${i}`; });

  // Everything outside the area is covered by mist that fades in over FOG_WIDTH_M metres. MapLibre has no gradient
  // fill, so the fade is a generated image (clear inside the area, opaque at its outer edge) draped on the terrain as a
  // raster layer, and a solid polygon of the same colour covers everything beyond it. Both are recoloured for night.
  const fogSmooth = t => t * t * (3 - 2 * t);
  const FOG_M_LON = 111320 * Math.cos(AREA_CENTRE[1] * Math.PI / 180), FOG_M_LAT = 110574;
  const fogBox = [W - FOG_WIDTH_M / FOG_M_LON, S - FOG_WIDTH_M / FOG_M_LAT, E + FOG_WIDTH_M / FOG_M_LON, N + FOG_WIDTH_M / FOG_M_LAT];
  const fogCanvas = document.createElement('canvas');
  fogCanvas.width = 1024;
  fogCanvas.height = Math.max(64, Math.round(1024 * ((fogBox[3] - fogBox[1]) * FOG_M_LAT) / ((fogBox[2] - fogBox[0]) * FOG_M_LON)));
  const fogAlpha = (() => {
    const w = fogCanvas.width, h = fogCanvas.height, a = new Uint8ClampedArray(w * h);
    const spanX = (fogBox[2] - fogBox[0]) * FOG_M_LON, spanY = (fogBox[3] - fogBox[1]) * FOG_M_LAT;
    const halfX = (E - W) * FOG_M_LON / 2, halfY = (N - S) * FOG_M_LAT / 2;
    for (let y = 0; y < h; y++) {
      const dy = Math.max(0, Math.abs(((y + 0.5) / h - 0.5) * spanY) - halfY);
      for (let x = 0; x < w; x++) {
        const dx = Math.max(0, Math.abs(((x + 0.5) / w - 0.5) * spanX) - halfX);
        a[y * w + x] = Math.round(255 * fogSmooth(Math.min(1, Math.hypot(dx, dy) / FOG_WIDTH_M)));   // rounded corners
      }
    }
    return a;
  })();
  const fogImageUrl = night => {
    const [r, g, b] = rgb(fogColour(night)).map(v => Math.round(v * 255));
    const ctx = fogCanvas.getContext('2d'), img = ctx.createImageData(fogCanvas.width, fogCanvas.height);
    for (let i = 0; i < fogAlpha.length; i++) {
      img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = fogAlpha[i];
    }
    ctx.putImageData(img, 0, 0);
    return fogCanvas.toDataURL('image/png');
  };
  const fogOuter = { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [
    [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]],
    [[fogBox[0], fogBox[1]], [fogBox[0], fogBox[3]], [fogBox[2], fogBox[3]], [fogBox[2], fogBox[1]], [fogBox[0], fogBox[1]]],
  ] } };

  const OSM = '© OpenStreetMap contributors, © OpenHistoricalMap contributors';
  const sources = {
    backgroundGround: {
      type: 'geojson',
      data: {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Polygon',
          coordinates: [[
            [DRAW_AREA[0], DRAW_AREA[1]], [DRAW_AREA[2], DRAW_AREA[1]], [DRAW_AREA[2], DRAW_AREA[3]], [DRAW_AREA[0], DRAW_AREA[3]], [DRAW_AREA[0], DRAW_AREA[1]]
          ]]
        }
      }
    },
    dem: { type: 'raster-dem', encoding: 'terrarium', tileSize: 256, tiles: demTiles, maxzoom: demMax,
           bounds: DEM_BOUNDS, ...(demMeta ? { minzoom: demMeta.minzoom } : {}),
           attribution: 'Terrain: Scottish Government LiDAR (OGL) / Mapzen' },
    base:    { type: 'geojson', data: base,    maxzoom: 16, promoteId: '_fid', attribution: OSM },   // _fid: feature-state for the field looks
    banks:   { type: 'geojson', data: bankLines, maxzoom: 16, attribution: OSM },                   // see buildBankLines
    rig:     { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, maxzoom: 16 },        // curved rig-and-furrow, filled at load (buildRigFeatures)
    roads:      { type: 'geojson', data: roads,      maxzoom: 16, attribution: OSM },
    roadAreas:  { type: 'geojson', data: roadAreasDrawn,  maxzoom: 16, attribution: OSM },
    roadCentres: { type: 'geojson', data: roadCentres, maxzoom: 16, attribution: OSM },
    forests:    { type: 'geojson', data: forests,    maxzoom: 16 },
    fog:     { type: 'geojson', data: fogOuter, maxzoom: 14 },
    fogImage: { type: 'image', url: fogImageUrl(false),
      coordinates: [[fogBox[0], fogBox[3]], [fogBox[2], fogBox[3]], [fogBox[2], fogBox[1]], [fogBox[0], fogBox[1]]] },
    // A translucent area polygon lets night mode dim MapLibre's terrain/ground layers too.
    nightOverlay: { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: {
      type: 'Polygon', coordinates: [[[DRAW_AREA[0], DRAW_AREA[1]], [DRAW_AREA[2], DRAW_AREA[1]], [DRAW_AREA[2], DRAW_AREA[3]], [DRAW_AREA[0], DRAW_AREA[3]], [DRAW_AREA[0], DRAW_AREA[1]]]]
    } } },
  };
  if (master) sources['master-buildings'] = { type: 'geojson', data: master, maxzoom: 16, attribution: '© OpenStreetMap contributors, © OpenHistoricalMap' };
  const histVisible = m => m.from_year <= y0 && y0 <= m.to_year;
  histMaps.forEach(m => {
    sources[m.layerId] = { type: 'raster', tiles: [absUrl(m.tiles)], tileSize: m.tileSize || 256,
      minzoom: m.minzoom ?? 0, maxzoom: m.maxzoom ?? 17, bounds: m.bounds || DRAW_AREA,
      attribution: m.attribution || 'Map: National Library of Scotland' };
  });

  // Order matters: all draped (terrain-hugging) layers first, ending with the black mask, then the 3D
  // layers. That needs a single terrain pass; interleaving them would cost an extra pass per switch.
  const layers = [
    { id: 'bg', type: 'background', paint: { 'background-color': GREEN_TINT[season0] } },
    {
      id: 'bg-grass-texture',
      type: 'fill',
      source: 'backgroundGround',
      minzoom: 14,
      layout: { visibility: texVisible },
      paint: {
        'fill-pattern': `tex:grass:${season0}`,
        'fill-opacity': fadeInFrom14(TEXTURE_OPACITY.grass)
      }
    },
    ...baseDefs.flatMap(d => {
      const layer = { id: d.id, type: d.type, source: 'base', filter: ['all', d.kf, ...dateF(y0)], paint: d.paint,
        ...(d.type === 'line' ? { layout: { 'line-cap': 'butt', 'line-join': 'round' } } : {}) };
      if (d.id === 'base-wood' && forests.features.length) layer.layout = { visibility: 'none' };
      const grassTexture = { id: 'grass-texture', type: 'fill', source: 'base', minzoom: 14, layout: { visibility: texVisible },
        filter: ['all', K('green'), ['!', ['in', ['get', 'cls'], ['literal', NO_GRASS_TEXTURE]]], ...dateF(y0)],
        paint: { 'fill-pattern': `tex:grass:${season0}`, 'fill-opacity': fadeInFrom14(TEXTURE_OPACITY.grass) } };
      const woodTexture = (id, kind, test) => ({ id, type: 'fill', source: 'forests', minzoom: 14, layout: { visibility: texVisible },
        filter: ['all', ...forestDateF(y0), test], paint: { 'fill-pattern': `tex:${kind}:${season0}`, 'fill-opacity': fadeInFrom14(TEXTURE_OPACITY[kind]) } });
      if (d.id === 'base-green') return [layer, grassTexture];
      return d.id === 'base-wood'
        ? [layer,
           { id: 'forest-floor', type: 'fill', source: 'forests', filter: ['all', ...forestDateF(y0)],
             paint: { 'fill-color': forestFloorColour(season0), 'fill-opacity': 0.9 } },
           woodTexture('forest-litter', 'litter', ['!=', ['get', 'tree_type'], 'conifer']),
           woodTexture('forest-needles', 'needles', ['==', ['get', 'tree_type'], 'conifer'])]
        : [layer];
    }),
    ...fieldTexLooks.map(look => ({ id: fieldTexId(look), type: 'fill', source: 'base',
      filter: fieldTexFilter(look, dateF(y0)), layout: { visibility: texVisible },
      paint: { 'fill-pattern': fieldPatternOf(look, season0), 'fill-opacity': ['case', ['==', fieldShown, look], 1, 0] } })),
    ...RIG_LAYERS.map(d => ({ id: d.id, type: 'line', source: 'rig', minzoom: d.fade[0], filter: rigFilter(d, dateF(y0)),
      layout: { visibility: texVisible, 'line-join': 'round', 'line-cap': 'round' },
      paint: { ...d.paint, 'line-color': rigColour(season0, d.colour), 'line-opacity': rigOpacity(d) } })),
    { id: 'base-fields-outline', type: 'line', source: 'base',
      filter: ['all', K('fields'), ...dateF(y0)],
      paint: { 'line-color': '#596348', 'line-width': zoomW(0.25, 0.8), 'line-opacity': 0.85 } },
    ...histMaps.map(m => ({ id: m.layerId, type: 'raster', source: m.layerId,
      layout: { visibility: histVisible(m) ? 'visible' : 'none' },
      paint: { 'raster-opacity': parseFloat($('mapOpacity').value), 'raster-fade-duration': 0 } })),
    { id: 'hillshade-dem', type: 'hillshade', source: 'dem',
      paint: { 'hillshade-exaggeration': 0.35, 'hillshade-illumination-direction': SUN_AZIMUTH_DEG, 'hillshade-illumination-anchor': 'map' } },
    // Urban ground sits above the terrain/hillshade and grass textures, but below
    // road surfaces, building footprints/extrusions and the Three.js building models.
    { id: 'urban-ground', type: 'fill', source: 'base',
      filter: ['all', ['==', ['get', 'kind'], 'urban'], ...dateF(y0)],
      layout: { visibility: $('urbanGroundVis').checked ? 'visible' : 'none' },
      paint: { 'fill-color': urbanGroundColour(y0), 'fill-outline-color': urbanGroundOutline(y0), 'fill-opacity': 0.90,
        'fill-color-transition': { duration: 0 }, 'fill-outline-color-transition': { duration: 0 } } },
    // Ground transitions: road verges and waterside banks, then road pavements, all beneath the road surfaces and footprints.
    { id: VERGE_LAYER.id, type: 'line', source: VERGE_LAYER.source, minzoom: 14, filter: vergeFilter(y0),
      layout: { visibility: $('roadAreasVis').checked ? 'visible' : 'none', 'line-join': 'round', 'line-cap': 'butt' }, paint: VERGE_LAYER.paint },
    ...BANK_LAYERS.map(d => ({ id: d.id, type: 'line', source: 'banks', minzoom: d.minzoom, filter: bankFilters(y0)[d.mat],
      layout: { visibility: $('bankVis').checked ? 'visible' : 'none', 'line-join': 'round', 'line-cap': 'butt' }, paint: d.paint })),
    ...PAVEMENT_LAYERS.map(d => ({ id: d.id, type: 'line', source: d.source, minzoom: 14, filter: pavementFilters(y0)[d.material],
      layout: { visibility: $('roadAreasVis').checked ? 'visible' : 'none', 'line-join': 'round', 'line-cap': 'butt' }, paint: d.paint })),
    ...ROAD_AREA_LAYERS.map(d => ({ id: d.id, type: d.type, source: d.source, ...(d.minzoom != null ? { minzoom: d.minzoom } : {}),
      filter: roadAreaFilters(y0)[d.filterKey],
      layout: { visibility: $('roadAreasVis').checked ? 'visible' : 'none',
        ...(d.type === 'line' ? { 'line-cap': 'round', 'line-join': 'round' } : {}) }, paint: d.paint })),
    ...(master ? [
      ...SHADOW_FILLS.map(([m, opacity], i) => ({ id: SHADOW_LAYER_IDS[i], type: 'fill', source: 'master-buildings', minzoom: 14,
        filter: ['all', ...buildingDateF(y0)], layout: { visibility: $('bldVis').checked ? 'visible' : 'none' },
        paint: { 'fill-color': SHADOW_COLOUR, 'fill-opacity': opacity, 'fill-antialias': false,
          'fill-translate': shadowShift(m), 'fill-translate-anchor': 'map' } })),
      { id: 'bld-shadow-contact', type: 'line', source: 'master-buildings', minzoom: 14,
        filter: ['all', ...buildingDateF(y0)], layout: { visibility: $('bldVis').checked ? 'visible' : 'none', 'line-join': 'round' },
        paint: { 'line-color': SHADOW_COLOUR, 'line-opacity': 0.16, 'line-width': groundWidth(3), 'line-blur': groundWidth(3),
          'line-translate': shadowShift(1.5), 'line-translate-anchor': 'map' } },
    ] : []),
    ...(master ? [{ id: 'master-footprints', type: 'fill', source: 'master-buildings', filter: ['all', ...buildingDateF(y0)],
      paint: { 'fill-color': ['case', ['==', ['get', 'manual'], true], '#d98e5f', ['!=', ['get', 'from_year'], null], '#c9b8a0', '#b8b8b8'],
               'fill-outline-color': '#847868', 'fill-opacity': 1 } }] : []),   // flat footprints, draped on the terrain (also used for picking)
    ...CONF_LAYERS,
    { id: 'outside-fog-image', type: 'raster', source: 'fogImage',
      paint: { 'raster-opacity': 1, 'raster-fade-duration': 0, 'raster-resampling': 'linear' } },
    { id: 'outside-fog', type: 'fill', source: 'fog',
      paint: { 'fill-color': FOG_DAY, 'fill-antialias': false, 'fill-color-transition': { duration: 0 } } },
    // This is deliberately the final MapLibre style layer: it darkens the whole ground presentation
    // (terrain, ground cover, roads, water and historic map tiles) without dimming the Three.js scene
    // that is added afterwards as the custom 3D layer.
    { id: 'night-landscape-dimmer', type: 'fill', source: 'nightOverlay',
      paint: { 'fill-color': '#071321', 'fill-opacity': 0 } },
  ];

  // ---- map. There is no MapLibre sky: the canvas is transparent above the horizon, so the map container's own
  // background is set to the fog colour (see applyFog) and the far ground melts into it with no visible seam.
  const map = new maplibregl.Map({
    container: 'map',
    style: { version: 8, sources, layers, transition: { duration: 450, delay: 0 }, terrain: { source: 'dem', exaggeration: EXAGGERATION } },
    center: AREA_CENTRE, zoom: 13.5, pitch: DEFAULT_PITCH, bearing: DEFAULT_BEARING,
    minZoom: 12, maxZoom: 18.5, maxPitch: MAX_PITCH,
    // No maxBounds: it boxes the whole *view* in, so near an edge the map would not let you zoom, tilt or rotate. See the centre clamp below.
    fadeDuration: 0,
    renderWorldCopies: false,
    maxTileCacheSize: TIER.tileCache,
    pixelRatio: Math.min(window.devicePixelRatio || 1, TIER.pixelRatio),
    attributionControl: { compact: true },
  });
  $('map').style.backgroundColor = FOG_DAY;
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }));
  map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }));
  Object.keys(GROUND_FILES).forEach((kind, i) => map.addImage(`tex:${kind}:${season0}`, groundImages[i], { pixelRatio: TEXTURE_PIXEL_RATIO }));
  ROAD_TEXTURE_KINDS.forEach((kind, i) => map.addImage(`road:${kind}:${season0}`, roadImages[i], { pixelRatio: 1 }));
  // Field patterns: every look the data uses, for the opening season, is in the map before the first tile is built
  // (see the note at the top of fields.js). Other seasons follow in idle time, and applySeason() guarantees them.
  const fieldTextures = createFieldTextureManager({
    hasImage: id => map.hasImage(id),
    addImage: (id, img) => map.addImage(id, img, { pixelRatio: 1 }),
  });
  fieldTextures.setKeys(fieldKeysOf(fieldFeatures));
  fieldTextures.ensure(season0);

  // ============================================================ 3D content (one custom layer, one Three.js renderer)
  const localToMerc = new THREE.Matrix4().makeTranslation(frame.ox, frame.oy, 0)
    .multiply(new THREE.Matrix4().makeScale(frame.s0, -frame.s0, frame.s0));
  const localScene = new THREE.Scene();
  const waterGroup = new THREE.Group(), treeGroup = new THREE.Group(), mistGroup = new THREE.Group();
  const boatGroup = new THREE.Group(), birdGroup = new THREE.Group(), smokeGroup = new THREE.Group();
  const lampLightRoot = new THREE.Group();
  const railwayRoot = new THREE.Group();
  const roadBridgeRoot = new THREE.Group();
  const borderRoot = new THREE.Group();
  const lampRoot = new THREE.Group();               // street lamps along roads flagged "lamps" (instanced, see ensureLamps)
  const eventRoot = new THREE.Group();              // lazily loaded, phase-driven historical event objects
  const trainGroup = new THREE.Group();
  const farmLifeRoot = new THREE.Group();                 // livestock, workers and machinery on dated farm fields
  farmLifeRoot.name = 'farm-life';
  const tourPinGroup = new THREE.Group();                 // guided-tour location poles (tour mode only)
  tourPinGroup.name = 'tour-pins';
  smokeGroup.name = 'chimney-smoke';
  lampLightRoot.name = 'artificial-lamp-lights';
  railwayRoot.name = '3d-railway-models';
  roadBridgeRoot.name = '3d-road-bridges';
  borderRoot.name = '3d-border-models';
  lampRoot.name = 'street-lamps';
  lampRoot.visible = false;
  eventRoot.name = 'historical-event-objects';
  eventRoot.visible = false;
  trainGroup.name = 'historical-trains';

  // All tree LODs are built once from the same per-tree instance attributes. Only one level is
  // visible at a time, so switching detail has no tree-placement, terrain or date recomputation.
  // Thresholds are relative to the selected quality tier's original tree visibility threshold.
  const treeLodGroups = [0, 1, 2].map((lod, i) => {
    const group = new THREE.Group();
    group.name = ['trees-far-lod', 'trees-medium-lod', 'trees-near-lod'][i];
    group.visible = false;
    treeGroup.add(group);
    return group;
  });
  const TREE_LOD_MID_ZOOM = TIER.treeMinZoom + 0.75;
  const TREE_LOD_NEAR_ZOOM = TIER.treeMinZoom + 1.75;
  const TREE_LOD_HYSTERESIS = 0.12;
  let activeTreeLod = -1;

  function updateTreeLod(zoom) {
    let next;
    if (activeTreeLod === 0) {
      next = zoom >= TREE_LOD_NEAR_ZOOM + TREE_LOD_HYSTERESIS ? 2
        : zoom >= TREE_LOD_MID_ZOOM + TREE_LOD_HYSTERESIS ? 1 : 0;
    } else if (activeTreeLod === 1) {
      next = zoom < TREE_LOD_MID_ZOOM - TREE_LOD_HYSTERESIS ? 0
        : zoom >= TREE_LOD_NEAR_ZOOM + TREE_LOD_HYSTERESIS ? 2 : 1;
    } else if (activeTreeLod === 2) {
      next = zoom < TREE_LOD_MID_ZOOM - TREE_LOD_HYSTERESIS ? 0
        : zoom < TREE_LOD_NEAR_ZOOM - TREE_LOD_HYSTERESIS ? 1 : 2;
    } else {
      next = zoom >= TREE_LOD_NEAR_ZOOM ? 2 : zoom >= TREE_LOD_MID_ZOOM ? 1 : 0;
    }
    if (next === activeTreeLod) return;
    if (activeTreeLod >= 0) treeLodGroups[activeTreeLod].visible = false;
    treeLodGroups[next].visible = true;
    activeTreeLod = next;
    stats.treeLod = ['far', 'medium', 'near'][next];
  }

  const modelRoot = new THREE.Group();                // all GLB buildings: one draw pass with the rest of the 3D content
  // Standalone building models with glTF animation clips: { item, holder, mixer }.
  const animatedModels = [];
  let animatedModelsLastT = null;
  const animatedModelsShown = () => buildingModelsVisible && map.getZoom() >= TIER.modelMinZoom && animatedModels.some(a => a.item.visible);
  function updateAnimatedModels(tsec) {
    // Clamp the step so a paused or idle-throttled tab resumes smoothly instead of jumping.
    const dt = animatedModelsLastT === null ? 0 : Math.min(0.25, Math.max(0, tsec - animatedModelsLastT));
    animatedModelsLastT = tsec;
    for (const a of animatedModels) {
      if (!a.item.visible) continue;
      a.mixer.update(dt);
      // modelRoot opts out of automatic world-matrix updates (its batches are static), so refresh the
      // animated holder's subtree here or the moved nodes would never be drawn in their new pose.
      a.holder.updateMatrixWorld(true);
    }
  }
  modelRoot.matrixWorldAutoUpdate = false;            // static root; each BatchedMesh instance matrix is baked once
  localScene.add(waterGroup, treeGroup, boatGroup, birdGroup, mistGroup, smokeGroup, lampLightRoot, railwayRoot, roadBridgeRoot, borderRoot, lampRoot, eventRoot, trainGroup, farmLifeRoot, modelRoot, tourPinGroup);

  let hf = null;                                    // Heightfield (set once loaded)
  let heightAt = () => 0;                           // (east, north) in metres -> ground height
  let terrainReadyPromise = null;
  async function ensureTerrainReady() {
    if (!terrainReadyPromise) terrainReadyPromise = (async () => {
      hf = await heightfieldPromise;
      if (!hf) {
        statusEl.textContent = 'Sampling terrain…';
        await new Promise(resolve => map.once('idle', resolve));
        const cell = 25 * frame.s0;
        const x0 = mercX(W), y0m = mercY(N);
        const nx = Math.ceil((mercX(E) - x0) / cell) + 1, ny = Math.ceil((mercY(S) - y0m) / cell) + 1;
        const data = new Int16Array(nx * ny);
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
          const x = x0 + i * cell, y = y0m + j * cell;
          const z = map.queryTerrainElevation([x * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI]);
          data[j * nx + i] = Math.round((Number.isFinite(z) ? z : 0) * 10);
        }
        hf = new Heightfield({ x0, y0: y0m, dx: cell, dy: cell, nx, ny, data });
      }
      heightAt = (e, n) => hf.sampleMerc(frame.ox + e * frame.s0, frame.oy - n * frame.s0);
      return hf;
    })();
    return terrainReadyPromise;
  }
  const stats = { trees: 0, treeChunks: 0, treeCandidates: 0, thin: 1, waterTris: 0, mistPuffs: 0, boats: 0, birds: 0,
    farmAnimals: 0, farmWorkers: 0, farmTractors: 0, built: false };

  // ============================================================ historical farm life
  // Date- and season-sensitive livestock, hand labour and machinery for dated base.geojson field polygons.
  // Actors are reusable low-poly GLBs; all movement is procedural so no skeletal animation is required.
  const FARM_LIFE_MIN_ZOOM = Math.max(13.75, TIER.lifeMinZoom - 0.5);
  const FARM_LIFE_ASSET_DIR = './models/farm/';
  const FARM_GROUND_LIFT = 0.035;
  // What appears when is in farm-rules.js (data + tests); this section only builds and animates it.
  const FARM_DIRS = [
    [1, 0], [2 / Math.sqrt(5), 1 / Math.sqrt(5)], [Math.SQRT1_2, Math.SQRT1_2],
    [1 / Math.sqrt(5), 2 / Math.sqrt(5)], [0, 1], [-1 / Math.sqrt(5), 2 / Math.sqrt(5)],
    [-Math.SQRT1_2, Math.SQRT1_2], [-2 / Math.sqrt(5), 1 / Math.sqrt(5)]
  ];
  // These count actors that are *created*; one that is out of season or out of its crop year is hidden and costs nothing per frame,
  // and a rotating field qualifies for many rules at once, so the caps are generous.
  const FARM_BUDGET = { cattle: 50, sheep: 120, horses: 28, workers: 220, shepherds: 8, props: { stook: 500, haycock: 350, baleSquare: 400, baleRound: 240, baleWrapped: 240, clamp: 60 } };
  let farmLifeOn = true, farmLifeBuilt = false, farmLifeLastUpdate = 0, farmLifeActiveCount = 0, farmPropRefreshAt = -99;
  const farmLifeActors = [];
  const farmTemplates = {};
  const farmTemplateSize = {};
  const farmPropSets = [];                    // one InstancedMesh per static-prop model: { key, mesh, items }
  const farmLifeDiagnostics = { status: 'pending', fields: 0, polygons: 0, usablePolygons: 0,
    cropCounts: {}, pastureFields: 0, fallowFields: 0, hayFields: 0,
    animals: 0, cattle: 0, sheep: 0, horses: 0, workers: 0, oxTeams: 0, horsePloughs: 0,
    horseReapers: 0, tractors: 0, machines: 0, dogs: 0, props: 0, visibleProps: 0, byModel: {}, missingModels: [],
    visibleActors: 0, minimumZoom: FARM_LIFE_MIN_ZOOM, assetError: null };
  const farmHash = text => {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < String(text).length; i++) h = Math.imul(h ^ String(text).charCodeAt(i), 16777619) >>> 0;
    return h >>> 0;
  };
  const farmClamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const farmDist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function farmRingArea(ring) {
    let a = 0;
    for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    return Math.abs(a) * 0.5;
  }
  function farmPointInRing(point, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if (((yi > point.y) !== (yj > point.y)) && point.x < (xj - xi) * (point.y - yi) / ((yj - yi) || 1e-12) + xi) inside = !inside;
    }
    return inside;
  }
  function farmContains(poly, point) {
    return farmPointInRing(point, poly.rings[0]) && !poly.rings.slice(1).some(r => farmPointInRing(point, r));
  }
  function farmFeaturePolygons(feature) {
    const g = feature.geometry;
    const raw = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [];
    return raw.map(poly => {
      const rings = poly.map(r => r.map(c => frame.toLocal(Number(c[0]), Number(c[1]))));
      const outer = rings[0] || [];
      if (outer.length < 4) return null;
      const xs = outer.map(p => p[0]), ys = outer.map(p => p[1]);
      const area = farmRingArea(outer) - rings.slice(1).reduce((s, r) => s + farmRingArea(r), 0);
      const sample = outer.filter((_, i) => i % Math.max(1, Math.floor(outer.length / 8)) === 0);
      const meanZ = sample.reduce((s, p) => s + heightAt(p[0], p[1]), 0) / Math.max(1, sample.length);
      return { rings, area, meanZ, minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
    }).filter(p => p && p.area > 80);
  }
  function farmRandomPoint(poly, rng) {
    for (let i = 0; i < 120; i++) {
      const p = { x: poly.minX + rng() * (poly.maxX - poly.minX), y: poly.minY + rng() * (poly.maxY - poly.minY) };
      if (farmContains(poly, p)) return p;
    }
    const ring = poly.rings[0];
    const p = { x: ring.slice(0, -1).reduce((s, q) => s + q[0], 0) / (ring.length - 1),
      y: ring.slice(0, -1).reduce((s, q) => s + q[1], 0) / (ring.length - 1) };
    return farmContains(poly, p) ? p : null;
  }
  function farmActor(modelKey, name, position, heading = 0, scale = 1) {
    const template = farmTemplates[modelKey];
    const root = new THREE.Group();
    root.name = name;
    const tilt = new THREE.Group();            // pitch and roll to the slope under the actor
    const basis = new THREE.Group();
    basis.rotation.x = Math.PI / 2;            // GLB Y-up / -Z-forward -> map-local Z-up / +Y-north
    const clone = template.clone(true);
    clone.scale.setScalar(scale);
    clone.traverse(node => { if (node.isMesh) { node.castShadow = false; node.receiveShadow = false; } });
    basis.add(clone); tilt.add(basis); root.add(tilt);
    root.position.set(position.x, position.y, heightAt(position.x, position.y) + FARM_GROUND_LIFT);
    root.rotation.z = heading;
    farmLifeRoot.add(root);
    const size = farmTemplateSize[modelKey] || { x: 1, z: 2 };
    // Meshes that carry the two gait poses (glTF morph targets walkA / walkB): legs swing by blending their two weights.
    const walkMeshes = [];
    clone.traverse(n => { if (n.isMesh && n.morphTargetInfluences && n.morphTargetInfluences.length === 2) walkMeshes.push(n); });
    return { root, tilt, basis, model: clone, modelKey, walkMeshes, gait: Math.random() * Math.PI * 2, gaitAmp: 0, tiltLen: farmClamp(size.z * 0.5, 0.5, 4) * scale, tiltWidth: farmClamp(size.x * 0.5, 0.3, 2.2) * scale };
  }
  // Walk cycle. `dist` is how far the actor moved this frame; one full cycle (both diagonal pairs of legs) covers `strideLen` metres, so
  // the legs keep pace with the ground and nothing skates. Pose A and pose B are blended by the positive and negative halves of a sine.
  const FARM_STRIDE = { cow: 1.5, horse: 2.1, sheep: 1.0, dog: 1.1, oxPlough: 1.5, machine: 2.0 };
  function farmWalk(a, dist, dt, strideLen, moving) {
    if (!a.walkMeshes.length) return;
    a.gait += dist / strideLen * Math.PI * 2;
    a.gaitAmp += ((moving ? 1 : 0) - a.gaitAmp) * Math.min(1, dt * 6);          // ease into and out of the walk
    const s = Math.sin(a.gait) * a.gaitAmp, wa = Math.max(0, s), wb = Math.max(0, -s);
    for (const m of a.walkMeshes) { m.morphTargetInfluences[0] = wa; m.morphTargetInfluences[1] = wb; }
  }
  // Put an actor on the ground at (x, y) facing `heading`, tilted to the local slope (a 4 m tractor on a bank should not float or sink).
  function farmSettle(a, x, y, heading) {
    const L = a.tiltLen * 0.5, W = a.tiltWidth * 0.5, fx = -Math.sin(heading), fy = Math.cos(heading), rx = Math.cos(heading), ry = Math.sin(heading);
    const z0 = heightAt(x, y), zf = heightAt(x + fx * L, y + fy * L), zb = heightAt(x - fx * L, y - fy * L);
    const zr = heightAt(x + rx * W, y + ry * W), zl = heightAt(x - rx * W, y - ry * W);
    a.root.position.set(x, y, (z0 + zf + zb + zr + zl) / 5 + FARM_GROUND_LIFT);
    a.root.rotation.z = heading;
    a.tilt.rotation.x = farmClamp(Math.atan2(zf - zb, 2 * L), -0.35, 0.35);
    a.tilt.rotation.y = farmClamp(-Math.atan2(zr - zl, 2 * W), -0.3, 0.3);
  }
  const farmHeading = (dx, dy) => Math.atan2(dy, dx) - Math.PI / 2;
  function farmDateWindow(props, fromYear, toYear = 99999) {
    const from = Math.max(Number(props._from ?? -99999), fromYear ?? -99999);
    const to = Math.min(Number(props._to ?? 99999), toYear ?? 99999);
    return { from, to, valid: from <= to };
  }
  // Is this actor's field, in this year and season, in a crop the actor belongs with? (Fields rotate through crops: see fields.js.)
  // `cropSet` lists the crops it goes with; `cropSeasons` ({ crop: [seasons] }) narrows that further for stock.
  function farmCropActive(a, y, season) {
    if (!a.fieldLook) return true;
    const rule = fieldCropAt(a.fieldLook, y).rule;
    if (a.cropSet && !a.cropSet.includes(rule)) return false;
    return !a.cropSeasons || !!a.cropSeasons[rule]?.includes(season);
  }
  const FARM_ANIMAL = {
    cow:   { head: 'CowHeadPivot', tail: 'CowTailPivot', pose: FR.ANIMAL_POSE.cattle, speed: [0.26, 0.42] },
    horse: { head: 'HorseHeadPivot', tail: 'HorseTailPivot', pose: FR.ANIMAL_POSE.horse, speed: [0.42, 0.60] },
    sheep: { head: 'SheepHeadPivot', tail: null, pose: FR.ANIMAL_POSE.sheep, speed: [0.20, 0.34] },
    dog:   { head: 'DogHeadPivot', tail: 'DogTailPivot', pose: FR.ANIMAL_POSE.dog, speed: [1.3, 1.9] },
  };
  // One animal whose look follows `segments` ([{from, to, model}]): the same grazing slot is a Highland cow in 1500, an Ayrshire in 1850...
  function farmAddAnimal(segments, kind, poly, props, rng, index, seasons, scale = 1, crop = 'pasture', tether = null, extra = {}) {
    const def = FARM_ANIMAL[kind], fieldId = props.id ?? props.name ?? 'field';
    let made = 0;
    const pos = farmRandomPoint(poly, rng);
    if (!pos) return 0;
    const phase = rng() * Math.PI * 2, heading = rng() * Math.PI * 2, speed = def.speed[0] + rng() * (def.speed[1] - def.speed[0]), grazing = rng();
    for (const seg of segments) {
      if (!farmTemplates[seg.model]) continue;
      const window = farmDateWindow(props, seg.from, seg.to);
      if (!window.valid) continue;
      const a = farmActor(seg.model, `farm-${kind}-${fieldId}-${index}-${seg.model}`, pos, heading, scale);
      farmLifeActors.push({ ...a, kind, fieldId: String(fieldId), crop, poly, position: { x: pos.x, y: pos.y },
        target: null, speed, rng, phase, grazing, graze: 0, head: a.model.getObjectByName(def.head), tail: def.tail ? a.model.getObjectByName(def.tail) : null,
        pose: def.pose, seasons, from: window.from, to: window.to, wanderTimer: 0, tether, heading,
        fieldLook: extra.fieldLook || null, cropSet: extra.cropSet || null, cropSeasons: extra.cropSeasons || null });
      farmLifeDiagnostics.byModel[seg.model] = (farmLifeDiagnostics.byModel[seg.model] || 0) + 1;
      made++;
    }
    return made;
  }
  function farmBuildTractorPath(poly, dirIndex, spacing = 8.5) {
    const dirs = FARM_DIRS;
    const u = dirs[dirIndex] || dirs[0], v = [-u[1], u[0]], ring = poly.rings[0].slice(0, -1);
    const along = ring.map(p => p[0] * u[0] + p[1] * u[1]);
    const across = ring.map(p => p[0] * v[0] + p[1] * v[1]);
    const minU = Math.min(...along), maxU = Math.max(...along), minV = Math.min(...across), maxV = Math.max(...across);
    const rows = [], step = 2.2;
    for (let lane = 0, q = minV + 2.5; q < maxV - 1.5 && lane < 120; q += spacing, lane++) {
      let run = [], best = [];
      for (let d = minU + 1.5; d <= maxU - 1.5; d += step) {
        const p = { x: u[0] * d + v[0] * q, y: u[1] * d + v[1] * q };
        if (farmContains(poly, p)) run.push(p);
        else { if (run.length > best.length) best = run; run = []; }
      }
      if (run.length > best.length) best = run;
      if (best.length >= 6) rows.push(best);
    }
    if (rows.length < 2) return [];
    const path = [];
    rows.forEach((row, i) => {
      const ordered = i % 2 ? row.slice().reverse() : row.slice();
      if (path.length && ordered.length) {
        const a = path[path.length - 1], b = ordered[0], gap = farmDist(a, b), n = Math.max(1, Math.ceil(gap / 2));
        for (let k = 1; k < n; k++) path.push({ x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n });
      }
      ordered.forEach(p => path.push(p));
    });
    return path;
  }
  function farmPathLengths(path) {
    const lengths = [0];
    for (let i = 1; i < path.length; i++) lengths.push(lengths[i - 1] + farmDist(path[i - 1], path[i]));
    return lengths;
  }
  function farmAddFieldMachine(rule, segments, path, lengths, poly, props, rng, seasons, fieldLook = null) {
    const total = lengths[lengths.length - 1], fieldId = String(props.id ?? props.name ?? 'field');
    let made = 0;
    const progress = rng() * total, phase = rng() * Math.PI * 2;
    for (const seg of segments) {
      if (!farmTemplates[seg.model]) continue;
      if (seg.prob !== undefined && rng() > seg.prob) continue;
      const window = farmDateWindow(props, seg.from, seg.to);
      if (!window.valid) continue;
      const a = farmActor(seg.model, `farm-${rule.id}-${fieldId}-${seg.model}`, path[0], 0, 1);
      const wheels = [], spinners = [];
      a.model.traverse(n => {
        if (/^Wheel(Front|Rear)?(Left|Right)?$/.test(n.name)) wheels.push({ node: n, radius: Number(n.userData?.radius) || 0.5 });
        else if (n.name === 'ReelPivot') spinners.push(n);
      });
      farmLifeActors.push({ ...a, kind: 'machine', activity: rule.id, machineId: rule.id, poly, path, lengths, total, progress, speed: seg.speed ?? rule.speed,
        fieldId, crop: props._field_crop || 'arable', wheels, spinners, from: window.from, to: window.to, seasons, rng, phase,
        fieldLook, cropSet: fieldLook ? rule.crops : null });
      farmLifeDiagnostics.byModel[seg.model] = (farmLifeDiagnostics.byModel[seg.model] || 0) + 1;
      made++;
    }
    return made;
  }
  function farmAddWorker(segments, activity, poly, props, rng, index, seasons, anim, scale = 1, tetherOut = null, extra = {}) {
    const fieldId = props.id ?? props.name ?? 'field';
    const pos = farmRandomPoint(poly, rng);
    if (!pos) return 0;
    const phase = rng() * Math.PI * 2, heading = rng() * Math.PI * 2;
    let made = 0;
    for (const seg of segments) {
      if (!farmTemplates[seg.model]) continue;
      const window = farmDateWindow(props, seg.from, seg.to);
      if (!window.valid) continue;
      const a = farmActor(seg.model, `farm-worker-${activity}-${fieldId}-${index}-${seg.model}`, pos, heading, scale);
      const pivotName = seg.pivot || anim?.pivot;
      farmSettle(a, pos.x, pos.y, heading);
      farmLifeActors.push({ ...a, kind: 'worker', activity, fieldId: String(fieldId), crop: props._field_crop || 'arable', position: { x: pos.x, y: pos.y },
        arm: pivotName ? a.model.getObjectByName(pivotName) : null, anim, phase, from: window.from, to: window.to, seasons, heading,
        fieldLook: extra.fieldLook || null, cropSet: extra.cropSet || null, cropSeasons: null });
      farmLifeDiagnostics.byModel[seg.model] = (farmLifeDiagnostics.byModel[seg.model] || 0) + 1;
      made++;
    }
    if (made && tetherOut) tetherOut.position = pos;
    return made;
  }
  // Jittered grid of spots in a field, kept a little way in from its edges. Used for stooks, bales, clamps.
  function farmScatter(poly, rule, dirIndex, rng) {
    const u = rule.rowAligned ? (FARM_DIRS[dirIndex] || FARM_DIRS[0]) : [1, 0], v = [-u[1], u[0]];
    const ring = poly.rings[0].slice(0, -1);
    const along = ring.map(p => p[0] * u[0] + p[1] * u[1]), across = ring.map(p => p[0] * v[0] + p[1] * v[1]);
    const [su, sv] = rule.spacing, spots = [];
    for (let b = Math.min(...across) + sv * 0.5; b < Math.max(...across); b += sv) {
      for (let a = Math.min(...along) + su * 0.5; a < Math.max(...along); a += su) {
        const ja = (rng() - 0.5) * su * 0.4, jb = (rng() - 0.5) * sv * 0.4;
        const p = { x: u[0] * (a + ja) + v[0] * (b + jb), y: u[1] * (a + ja) + v[1] * (b + jb) };
        if (!farmContains(poly, p)) continue;
        const inset = [[2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]].every(([dx, dy]) => farmContains(poly, { x: p.x + dx, y: p.y + dy }));
        if (inset) spots.push({ ...p, yaw: rule.rowAligned ? Math.atan2(u[1], u[0]) - Math.PI / 2 + (rng() - 0.5) * 0.12 : rng() * Math.PI * 2, sc: 0.92 + rng() * 0.16 });
      }
    }
    for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
    return spots.slice(0, rule.perField);
  }
  function farmPropSet(modelKey, capacity) {
    let set = farmPropSets.find(s => s.key === modelKey);
    if (set) return set;
    const template = farmTemplates[modelKey];
    let source = null;
    template?.updateMatrixWorld(true);
    template?.traverse(n => { if (!source && n.isMesh) source = n; });
    if (!source) return null;
    const geometry = source.geometry.clone();
    geometry.applyMatrix4(source.matrixWorld);
    geometry.rotateX(Math.PI / 2);              // same Y-up -> Z-up change the actors get from their basis group
    const mesh = new THREE.InstancedMesh(geometry, source.material, capacity);
    mesh.name = `farm-prop-${modelKey}`; mesh.count = 0; mesh.frustumCulled = false;
    farmLifeRoot.add(mesh);
    set = { key: modelKey, mesh, items: [] };
    farmPropSets.push(set);
    return set;
  }
  // Rewrites the instance matrices for the current year and season. Heights are re-sampled each time, so props follow the
  // terrain even if it finished loading after they were placed.
  function farmRefreshProps() {
    const yr = year(), season = currentSeason, m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), zAxis = new THREE.Vector3(0, 0, 1);
    let total = 0;
    for (const set of farmPropSets) {
      let n = 0;
      for (const it of set.items) {
        if (!FR.activeAt(it, yr, season) || !farmCropActive(it, yr, season) || n >= set.mesh.instanceMatrix.count) continue;
        p.set(it.x, it.y, heightAt(it.x, it.y) + 0.02); q.setFromAxisAngle(zAxis, it.yaw); s.setScalar(it.sc);
        set.mesh.setMatrixAt(n++, m.compose(p, q, s));
      }
      set.mesh.count = n; set.mesh.instanceMatrix.needsUpdate = true; total += n;
    }
    farmLifeDiagnostics.visibleProps = total;
    return total;
  }
  function farmUpdateAnimal(a, dt, tsec) {
    const here = a.position;
    if (a.tether && a.tether.position) {                                   // a sheepdog works round its shepherd
      const t = a.tether.position;
      if (!a.target || farmDist(here, a.target) < 0.8 || a.wanderTimer <= 0) {
        const ang = a.rng() * Math.PI * 2, r = 6 + a.rng() * 14;
        const cand = { x: t.x + Math.cos(ang) * r, y: t.y + Math.sin(ang) * r };
        a.target = farmContains(a.poly, cand) ? cand : farmRandomPoint(a.poly, a.rng) || here;
        a.wanderTimer = 2 + a.rng() * 4;
      }
    } else if (!a.target || farmDist(here, a.target) < 1.0 || a.wanderTimer <= 0) {
      a.target = farmRandomPoint(a.poly, a.rng) || here;
      a.wanderTimer = 4 + a.rng() * 12;
    }
    a.wanderTimer -= dt;
    const wantGraze = a.kind !== 'dog' && Math.sin(tsec * 0.23 + a.phase) > 0.45 ? 1 : 0;
    a.graze += (wantGraze - a.graze) * Math.min(1, dt * 2.5);            // the head eases down and up rather than snapping
    const dx = a.target.x - here.x, dy = a.target.y - here.y, d = Math.hypot(dx, dy);
    let moving = false, movedDist = 0;
    if (d > 0.08) {
      const step = Math.min(d, a.speed * (1 - 0.65 * a.graze) * dt), nx = here.x + dx / d * step, ny = here.y + dy / d * step;
      if (farmContains(a.poly, { x: nx, y: ny })) {
        here.x = nx; here.y = ny; moving = true; movedDist = step;
        const want = farmHeading(dx, dy);                                   // turn towards the target over a moment, shortest way round
        let diff = want - a.heading; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        a.heading += diff * Math.min(1, dt * 3);
      } else a.wanderTimer = 0;
    }
    farmSettle(a, here.x, here.y, a.heading);
    farmWalk(a, movedDist, dt, FARM_STRIDE[a.kind] || 1.5, moving);
    if (moving) a.tilt.rotation.y += 0.012 * Math.sin(tsec * 5 + a.phase);   // a faint walking sway
    if (a.head) a.head.rotation.x = a.pose.rest + (a.pose.graze - a.pose.rest) * a.graze + 0.03 * Math.sin(tsec * 0.8 + a.phase);
    if (a.tail) a.tail.rotation.z = (a.kind === 'dog' ? 0.5 : 0.22) * Math.sin(tsec * (a.kind === 'dog' ? 7 : 1.4) + a.phase);
  }
  function farmUpdateMachine(a, dt) {
    if (!a.total || a.path.length < 2) return;
    a.progress = (a.progress + a.speed * dt) % a.total;
    let i = 1;
    while (i < a.lengths.length - 1 && a.lengths[i] < a.progress) i++;
    const p0 = a.path[i - 1], p1 = a.path[i], span = Math.max(1e-6, a.lengths[i] - a.lengths[i - 1]);
    const t = (a.progress - a.lengths[i - 1]) / span;
    const x = p0.x + (p1.x - p0.x) * t, y = p0.y + (p1.y - p0.y) * t;
    const want = farmHeading(p1.x - p0.x, p1.y - p0.y);
    if (a.heading === undefined) a.heading = want;
    let diff = want - a.heading; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    a.heading += diff * Math.min(1, dt * 2.5);                              // swing round the headland instead of snapping
    farmSettle(a, x, y, a.heading);
    farmWalk(a, a.speed * dt, dt, FARM_STRIDE[a.modelKey] || FARM_STRIDE.machine, true);   // horses, oxen and the ploughman in a team walk
    // A wheel that rolls forward (towards -Z in the model) turns about -X. Each wheel uses its own radius from the model.
    for (const w of a.wheels) w.node.rotation.x = -a.progress / w.radius;
    for (const s of a.spinners) s.rotation.x = -a.progress * 1.4;
  }
  function farmUpdateWorker(a, tsec) {
    const an = a.anim;
    if (!an || !a.arm) return;
    const f = tsec * an.hz * Math.PI * 2 + a.phase;
    if (an.x) a.arm.rotation.x = an.x.base + an.x.amp * Math.sin(f);
    if (an.y) a.arm.rotation.y = an.y.base + an.y.amp * Math.sin(f + (an.x ? 1.2 : 0));
  }
  function updateFarmLifeVisibility() {
    if (!farmLifeBuilt) return;
    const y = year(), season = currentSeason;
    farmLifeActiveCount = 0;
    for (const a of farmLifeActors) {
      const visible = FR.activeAt(a, y, season) && farmCropActive(a, y, season);
      a.root.visible = visible;
      if (visible) farmLifeActiveCount++;
    }
    farmLifeActiveCount += farmRefreshProps();
    farmPropRefreshAt = performance.now();
    farmLifeDiagnostics.visibleActors = farmLifeActiveCount;
    farmLifeDiagnostics.currentYear = y;
    farmLifeDiagnostics.currentSeason = season;
    syncAnim();
    map.triggerRepaint();
  }
  function updateFarmLife(tsec) {
    const dt = farmLifeLastUpdate ? Math.min(0.18, Math.max(0, tsec - farmLifeLastUpdate)) : 0;
    farmLifeLastUpdate = tsec;
    for (const a of farmLifeActors) {
      if (!a.root.visible) continue;
      if (a.kind === 'machine') farmUpdateMachine(a, dt);
      else if (a.kind === 'worker') farmUpdateWorker(a, tsec);
      else farmUpdateAnimal(a, dt, tsec);
    }
    if (farmPropSets.length && performance.now() - farmPropRefreshAt > 4000) { farmRefreshProps(); farmPropRefreshAt = performance.now(); }
  }
  async function buildFarmLife() {
    if (farmLifeBuilt) return;
    farmLifeDiagnostics.fields = fieldFeatures.length;
    if (!fieldFeatures.length) {
      farmLifeDiagnostics.status = 'no-fields'; farmLifeBuilt = true;
      console.info('Farm life: no Polygon/MultiPolygon features with kind=fields were found in fields.geojson.');
      return;
    }
    statusEl.textContent = 'Adding historical farm animals, workers and machinery…';
    try {
      const [{ GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }] = await Promise.all([
        import('three/addons/loaders/GLTFLoader.js'), import('three/addons/loaders/DRACOLoader.js'),
        import('three/addons/libs/meshopt_decoder.module.js')
      ]);
      const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO_PATH)).setMeshoptDecoder(MeshoptDecoder);
      // Only load what the data can use: a model whose every era is outside the timeline range needs no download. One file
      // failing to load costs that one model (rules skip templates that are missing) rather than the whole farm layer.
      await Promise.all(Object.entries(FR.FARM_MODEL_FILES).map(async ([key, file]) => {
        try {
          const gltf = await loader.loadAsync(absUrl(FARM_LIFE_ASSET_DIR + file));
          gltf.scene.traverse(n => {
            if (!n.isMesh) return;
            const m = n.material;                                           // a glTF without a material loads as fully metallic = near black
            if (m && m.metalness > 0.5 && m.vertexColors) { m.metalness = 0; m.roughness = 0.9; }
          });
          farmTemplates[key] = gltf.scene;
          const box = new THREE.Box3().setFromObject(gltf.scene), size = box.getSize(new THREE.Vector3());
          farmTemplateSize[key] = { x: size.x, y: size.y, z: size.z };
        } catch (err) { farmLifeDiagnostics.missingModels.push(file); console.warn(`Farm model ${file} could not be loaded:`, err); }
      }));
      if (!Object.keys(farmTemplates).length) throw new Error('none of the farm models in models/farm/ could be loaded');
      if (farmLifeDiagnostics.missingModels.length) farmLifeDiagnostics.assetError = `missing: ${farmLifeDiagnostics.missingModels.join(', ')}`;
    } catch (err) {
      farmLifeDiagnostics.status = 'asset-error'; farmLifeDiagnostics.assetError = String(err?.message || err);
      farmLifeBuilt = true;
      console.warn('Farm-life models could not be loaded; check the complete models/farm/ asset set:', err);
      return;
    }

    const count = { cattle: 0, sheep: 0, horses: 0, workers: 0, shepherds: 0, dogs: 0, machines: {}, props: {} };
    const allSeasons = ['spring', 'summer', 'autumn', 'winter'], growing = ['spring', 'summer', 'autumn'];
    // Permanent grass first: fields that rotate also have grazing years, and must not use up the stock budget before real pastures do.
    const buildOrder = [...fieldFeatures].sort((a, b) => (fieldLookById.get(a.properties._fid)?.rot ? 1 : 0) - (fieldLookById.get(b.properties._fid)?.rot ? 1 : 0));
    for (const feature of buildOrder) {
      const props = feature.properties || {}, crop = props._field_crop || 'pasture';
      farmLifeDiagnostics.cropCounts[crop] = (farmLifeDiagnostics.cropCounts[crop] || 0) + 1;
      if (crop === 'pasture') farmLifeDiagnostics.pastureFields++;
      if (crop === 'fallow') farmLifeDiagnostics.fallowFields++;
      if (crop === 'hay') farmLifeDiagnostics.hayFields++;
      const parts = farmFeaturePolygons(feature);
      farmLifeDiagnostics.polygons += parts.length;
      for (let partIndex = 0; partIndex < parts.length; partIndex++) {
        const poly = parts[partIndex], area = poly.area;
        if (area < 1400) continue;
        farmLifeDiagnostics.usablePolygons++;
        const fieldId = props.id ?? props.name ?? 'field';
        const rng = mulberry32(farmHash(`${fieldId}:${partIndex}:farm-life-v4`));
        const livestock = String(props.livestock ?? '').trim().toLowerCase();
        const livestockSpecified = livestock !== '';
        const livestockNone = ['none', 'no', 'false', '0', 'absent'].includes(livestock);
        const livestockTokens = livestock.split(/[,+/]|\band\b/).map(s => s.trim()).filter(Boolean);
        const mixed = ['mixed', 'both', 'cattle and sheep', 'sheep and cattle'].includes(livestock) || (livestockTokens.includes('cattle') && livestockTokens.includes('sheep'));
        // What this field can be in over the centuries (rotation, era): see fields.js. Stock goes only where there is grass (or fallow)
        // in the year being shown, unless the data names livestock explicitly.
        const fieldLook = fieldLookById.get(props._fid) || { crop, earlyCrop: crop, earlyLook: crop, rot: null };
        const possible = fieldRuleCropsOf(fieldLook), rotates = !!fieldLook.rot;
        const wantsCattle = !livestockNone && (mixed || livestockTokens.some(v => ['cattle', 'cow', 'cows'].includes(v))
          || (!livestockSpecified && possible.some(c => ['pasture', 'hay'].includes(c))));
        const wantsSheep = !livestockNone && (mixed || livestockTokens.includes('sheep') || livestock === 'sheep only'
          || (!livestockSpecified && possible.some(c => ['pasture', 'fallow'].includes(c))));
        const wantsHorse = !livestockNone && (livestockTokens.some(v => ['horse', 'horses'].includes(v))
          || (!livestockSpecified && possible.includes('pasture') && rng() < 0.30));
        const cattleSeasons = crop === 'hay' ? ['spring', 'autumn'] : growing;
        const byCrop = livestockSpecified ? {} : {
          cattle: { cropSet: ['pasture', 'hay'], cropSeasons: { pasture: growing, hay: ['spring', 'autumn'] } },
          sheep: { cropSet: ['pasture', 'fallow'], cropSeasons: { pasture: allSeasons, fallow: allSeasons } },
          horse: { cropSet: ['pasture'], cropSeasons: { pasture: growing } },
        };
        const stock = kind => livestockSpecified ? {} : { fieldLook, ...byCrop[kind] };
        const rowDir = Number(props._field_dir) || 0;
        let sheepHere = 0;

        // Stock changes with the centuries (see cattleSegments/sheepSegments/horseSegments in farm-rules.js).
        if (wantsCattle && count.cattle < FARM_BUDGET.cattle && area > 1800) {
          const earlyN = Math.min(2, Math.max(1, Math.floor(area / 11500)));
          for (let i = 0; i < earlyN && count.cattle < FARM_BUDGET.cattle; i++)
            if (farmAddAnimal(FR.clipSegments(FR.cattleSegments(rng(), rng()), 1200, 1799), 'cow', poly, props, rng, `early-${partIndex}-${i}`, livestockSpecified ? cattleSeasons : null, 0.92, crop, null, stock('cattle'))) count.cattle++;
          const laterN = rotates && !livestockSpecified ? 1 : Math.min(3, Math.max(1, Math.floor(area / 7000)));
          for (let i = 0; i < laterN && count.cattle < FARM_BUDGET.cattle; i++)
            if (farmAddAnimal(FR.clipSegments(FR.cattleSegments(rng(), rng()), 1800), 'cow', poly, props, rng, `later-${partIndex}-${i}`, livestockSpecified ? cattleSeasons : null, 1, crop, null, stock('cattle'))) count.cattle++;
        }
        // Sheep exist well before the Improvement period; flock density rises after c.1750.
        if (wantsSheep && count.sheep < FARM_BUDGET.sheep && area > 1800) {
          const earlyN = Math.min(2, Math.max(1, Math.floor(area / 13000)));
          for (let i = 0; i < earlyN && count.sheep < FARM_BUDGET.sheep; i++)
            if (farmAddAnimal(FR.clipSegments(FR.sheepSegments(rng()), 1200, 1749), 'sheep', poly, props, rng, `early-${partIndex}-${i}`, livestockSpecified ? allSeasons : null, 0.9, crop, null, stock('sheep'))) { count.sheep++; sheepHere++; }
          const laterN = rotates && !livestockSpecified ? 2 : Math.min(6, Math.max(2, Math.floor(area / 4200)));
          for (let i = 0; i < laterN && count.sheep < FARM_BUDGET.sheep; i++) {
            const lamb = i === 0 && rng() < 0.16;
            if (farmAddAnimal(FR.clipSegments(FR.sheepSegments(rng()), 1750), 'sheep', poly, props, rng, `later-${partIndex}-${i}`, livestockSpecified ? allSeasons : null, lamb ? 0.66 : 1, crop, null, stock('sheep'))) { count.sheep++; sheepHere++; }
          }
        }
        if (wantsHorse && count.horses < FARM_BUDGET.horses && area > 2800)
          if (farmAddAnimal(FR.horseSegments(rng()), 'horse', poly, props, rng, `pasture-${partIndex}`, livestockSpecified ? growing : null, 0.94, crop, null, stock('horse'))) count.horses++;
        // A shepherd and dog with the bigger flocks once sheep farming is a business (not before the later 1700s).
        if (sheepHere && area > 6000 && count.shepherds < FARM_BUDGET.shepherds && rng() < 0.4) {
          const tether = { position: null };
          if (farmAddWorker(FR.SHEPHERD_SEGMENTS, 'shepherd', poly, props, rng, partIndex, growing, { pivot: 'CrookArmPivot', hz: 0.12, x: { amp: 0.05, base: 0 } }, 1, tether, livestockSpecified ? {} : { fieldLook, cropSet: ['pasture', 'fallow'] })) {
            count.shepherds++;
            if (farmAddAnimal([{ from: FR.COLLIE_FROM, to: FR.FOREVER, model: 'collie' }], 'dog', poly, props, rng, `dog-${partIndex}`, growing, 1, crop, tether, livestockSpecified ? {} : { fieldLook, cropSet: ['pasture', 'fallow'] })) count.dogs++;
          }
        }

        // Hand labour. A rule applies to a field that can ever be in one of its crops; each worker is then shown only in the years (and
        // seasons) the field actually is (farmCropActive), so a field in its hay year has haymakers and in its oat year, reapers.
        for (const rule of FR.WORKER_RULES) {
          if (!rule.crops.some(c => possible.includes(c)) || area < rule.minArea || count.workers >= FARM_BUDGET.workers || rng() >= rule.prob) continue;
          count.workers += farmAddWorker(rule.segments, rule.id, poly, props, rng, `${rule.id}-${partIndex}`, rule.seasons, rule.anim, rule.scale, null, { fieldLook, cropSet: rule.crops });
        }

        // Machines that work the field in lanes (ploughs, harrows, drills, reapers, carts, tractors, combines).
        for (const rule of FR.MACHINE_RULES) {
          if (!rule.crops.some(c => possible.includes(c)) || area < rule.minArea || (count.machines[rule.id] || 0) >= rule.cap * 2 || rng() >= rule.prob) continue;
          const path = farmBuildTractorPath(poly, rowDir, rule.laneSpacing);
          if (path.length < 12) continue;
          const lengths = farmPathLengths(path);
          if (lengths[lengths.length - 1] < 35) continue;
          const made = farmAddFieldMachine(rule, rule.segments, path, lengths, poly, props, rng, rule.seasons, fieldLook);
          if (made) count.machines[rule.id] = (count.machines[rule.id] || 0) + 1;
        }

        // Stooks, haycocks, bales and potato clamps, drawn instanced.
        for (const rule of FR.PROP_RULES) {
          if (!rule.crops.some(c => possible.includes(c)) || area < rule.minArea || !farmTemplates[rule.model]) continue;
          const window = farmDateWindow(props, rule.from, rule.to);
          if (!window.valid) continue;
          const room = (FARM_BUDGET.props[rule.model] ?? 300) - (count.props[rule.model] || 0);
          if (room <= 0) continue;
          const set = farmPropSet(rule.model, FARM_BUDGET.props[rule.model] ?? 300);
          if (!set) continue;
          for (const spot of farmScatter(poly, rule, rowDir, rng).slice(0, room))
            set.items.push({ ...spot, from: window.from, to: window.to, seasons: rule.seasons, fieldLook, cropSet: rule.crops });
          count.props[rule.model] = set.items.length;
        }
      }
      if (farmLifeActors.length && farmLifeActors.length % 12 === 0) await tick();
    }
    farmLifeBuilt = true;
    farmLifeDiagnostics.status = farmLifeDiagnostics.missingModels.length ? 'partial' : 'ready';
    const m = count.machines;
    farmLifeDiagnostics.animals = count.cattle + count.sheep + count.horses + count.dogs;
    farmLifeDiagnostics.cattle = count.cattle; farmLifeDiagnostics.sheep = count.sheep; farmLifeDiagnostics.horses = count.horses; farmLifeDiagnostics.dogs = count.dogs;
    farmLifeDiagnostics.workers = count.workers + count.shepherds;
    farmLifeDiagnostics.oxTeams = m.oxPlough || 0; farmLifeDiagnostics.horsePloughs = m.horsePlough || 0;
    farmLifeDiagnostics.horseReapers = (m.horseReaper || 0) + (m.horseBinder || 0);
    farmLifeDiagnostics.tractors = (m.tractor || 0) + (m.combine || 0);
    farmLifeDiagnostics.machines = Object.values(m).reduce((s, n) => s + n, 0);
    farmLifeDiagnostics.props = farmPropSets.reduce((s, p) => s + p.items.length, 0);
    stats.farmAnimals = farmLifeDiagnostics.animals;
    stats.farmWorkers = farmLifeDiagnostics.workers;
    stats.farmTractors = farmLifeDiagnostics.machines;
    updateFarmLifeVisibility();
    console.info(`Farm life ready: ${count.cattle} cattle, ${count.sheep} sheep, ${count.horses} horses, ${count.dogs} dogs, ${farmLifeDiagnostics.workers} workers, ` +
      `${farmLifeDiagnostics.machines} machines (${JSON.stringify(m)}), ${farmLifeDiagnostics.props} props`, farmLifeDiagnostics);
    syncAnim(); map.triggerRepaint();
  }
  let treesOn = $('treeVis').checked, waterOn = $('waterVis').checked, mistOn = $('mistVis').checked,
      boatsOn = $('boatVis').checked, birdsOn = $('birdVis').checked;

  let smokeOn = $('smokeVis').checked;
  let railwayModelsOn = $('railModelsVis').checked;
  let roadBridgeModelsOn = $('roadBridgeModelsVis').checked;
  let borderModelsOn = $('borderVis').checked;
  let lampsOn = $('lampVis').checked;
  let trainTrafficOn = $('trainTrafficVis').checked;
  const activeTrains = []; // moving and parked consists remain in this list until removed intentionally
  const trainTemplateCache = new Map();
  const trainAssetFailures = new Map();
  let trainModelsPending = 0;
  let trainSpawnTimer = null, trainLastUpdate = null, trainSerial = 0;
  let boats = [];
  let buildingModelsVisible = true;
  let smokeMesh = null, smokeParticleCount = 0, activeSmokeEmitters = 0, smokeRebuildTimer = null;
  let activeEventSmokeEmitters = 0;
  let activeLampEmitters = 0;
  const SMOKE_PARTICLES_PER_CHIMNEY = QUALITY === 'low' ? 8 : QUALITY === 'medium' ? 11 : 14;

  // ---- building GLBs: all models in the project area are preloaded at startup;
  // their date ranges control visibility, not whether their files are downloaded.
  const modelItems = [], modelIds = [];
  const railwayItems = [];
  const railwayState = new Map();
  const railwayFailures = [];
  let railwayModelsShown = 0, railwayModelsPending = 0;
  const roadBridgeItems = [];
  const roadBridgeState = new Map();
  const roadBridgeFailures = [];
  let roadBridgeModelsShown = 0, roadBridgeModelsPending = 0;
  const borderItems = [];
  const borderState = new Map();
  const borderFailures = [];
  let borderModelsShown = 0, borderModelsPending = 0;
  const lampGroups = new Map();                    // type -> { items: [{ base, lo, hi }], meshes: [{ im, local }], sig }
  let lampState = 'idle', lampsShown = 0, lampTotal = 0;
  const lampFailures = [];
  const lampTmp = new THREE.Matrix4();
  const lampSpecOf = p => {
    const sides = parseLampSides(p.lamps);
    if (!sides) return null;
    const type = String(p.lamp_type || '').trim().toLowerCase();
    const sp = Number(p.lamp_spacing), off = Number(p.lamp_offset);
    return { sides, type: LAMP_TYPES.has(type) ? type : null,
      from: toYear(p.lamps_from_year), to: toYear(p.lamps_to_year),
      spacing: Number.isFinite(sp) && sp >= 5 ? sp : null, offset: Number.isFinite(off) ? off : null };
  };
  const lampCandidates = roadCentres.features.filter(f => {
    const p = f.properties || {};
    return lampSpecOf(p) && !flagYes(p.bridge) && !flagYes(p.tunnel);
  });
  const modelState = new Map();
  const modelFailureDetails = [];
  let modelOk = 0, modelFallbackCount = 0, modelFailed = 0, gltfLoaderPromise = null;
  const rotX = new THREE.Matrix4().makeRotationX(Math.PI / 2);
  const _proj = new THREE.Matrix4();
  let renderInfo = '', worldDrawn = false, modelsPending = 0, modelsShown = 0;
  const MODEL_CONCURRENCY = QUALITY === 'low' ? 3 : 6;
  let preloading = false;                             // true only during the opening load: ignore zoom gates, cover the whole area
  const modelCache = new Map();                       // url -> Promise<Object3D>: each file is parsed once, then cloned
  const DRACO_PATH = './vendor/three/examples/jsm/libs/draco/gltf/';
  const lastMatrix = new Float64Array(16);
  let haveMatrix = false;
  // MapLibre's custom-layer matrix (and queryTerrainElevation) measure height RELATIVE to the terrain
  // height at the map centre (map.transform.elevation), not above sea level. Everything here stores
  // absolute heights, so each frame we subtract the centre elevation once.
  let centreElev = 0;

  const mPerPx = zoom => 78271.517 * Math.cos(AREA_CENTRE[1] * Math.PI / 180) / 2 ** zoom;

  // ============================================================ road traffic (era-appropriate)
  // Riders, carts, wagons and coaches on the old roads; early motor cars, then cars, vans, lorries and buses. Vehicles
  // follow the road centrelines (a graph built from roads.geojson), keep to the left, queue behind one another and are
  // only spawned near the camera. Bridge roads use a straight deck between their end heights.
  const TRAFFIC_MIN_ZOOM = 15.2;
  let roadTrafficOn = $('roadTrafficVis').checked;
  let trafficVehicleCount = 0;
  const trafficGroup = new THREE.Group();
  trafficGroup.name = 'road-traffic'; trafficGroup.visible = false;
  localScene.add(trafficGroup);
  const trafficShown = () => roadTrafficOn && trafficVehicleCount > 0 && map.getZoom() >= TRAFFIC_MIN_ZOOM;

  // Vehicles are merged boxes/cylinders in a +X forward, +Y left, +Z up frame, with vertex colours; white parts take the
  // per-instance body colour.
  const vBox = (x, y, z, sx, sy, sz, col) => ({ k: 'box', x, y, z, sx, sy, sz, col });
  const vWheel = (x, y, z, r, w = 0.16, col = '#1d1d1f') => ({ k: 'cyl', x, y, z, r, w, col });
  function vehicleGeometry(parts) {
    const pos = [], nor = [], col = [], idx = [];
    for (const p of parts) {
      const g = p.k === 'cyl' ? new THREE.CylinderGeometry(p.r, p.r, p.w, 8) : new THREE.BoxGeometry(p.sx, p.sy, p.sz);
      const c = new THREE.Color(p.col), base = pos.length / 3, pa = g.attributes.position, na = g.attributes.normal;
      for (let i = 0; i < pa.count; i++) {
        pos.push(pa.getX(i) + p.x, pa.getY(i) + p.y, pa.getZ(i) + p.z);
        nor.push(na.getX(i), na.getY(i), na.getZ(i));
        col.push(c.r, c.g, c.b);
      }
      for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i));
      g.dispose();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geometry.setIndex(idx);
    return geometry;
  }
  const horseParts = (ox, oy = 0) => [
    vBox(ox, oy, 1.15, 1.5, 0.52, 0.62, '#6b4a2f'), vBox(ox + 0.95, oy, 1.55, 0.42, 0.26, 0.6, '#6b4a2f'),
    vBox(ox + 1.25, oy, 1.75, 0.5, 0.2, 0.26, '#5e4129'), vBox(ox - 0.82, oy, 1.1, 0.1, 0.1, 0.55, '#2b1d14'),
    ...[[0.55, 0.17], [0.55, -0.17], [-0.55, 0.17], [-0.55, -0.17]].map(([lx, ly]) => vBox(ox + lx, oy + ly, 0.42, 0.12, 0.12, 0.84, '#4a3322')),
  ];
  const personParts = (x, y, z, jacket) => [
    vBox(x, y, z + 0.3, 0.3, 0.34, 0.6, jacket), vBox(x, y, z + 0.78, 0.2, 0.2, 0.22, '#d9a982'), vBox(x, y, z + 0.93, 0.26, 0.26, 0.07, '#2b2b2b'),
  ];
  const GLASS = '#1a2430', WOOD = '#8a6a43';
  const CAR_COLOURS = {
    early: ['#1b1b1b', '#5a1d1d', '#1f3a2a', '#2a2f4a'],
    classic: ['#1b1b1b', '#7c1f1f', '#2b4a73', '#d9d2b6', '#4c6a4f', '#8c8c88', '#6d1b2c'],
    modern: ['#c8ccd0', '#1c1f24', '#9a1c1c', '#2a4a8c', '#e6e6e6', '#3d5d3a', '#d9a521', '#7d838a', '#f0f0f0'],
  };
  const VEHICLES = {
    rider: { speed: [3.2, 5.2], lane: 0.9, cap: 6, animal: true,
      parts: [...horseParts(0), ...personParts(0.05, 0, 1.38, '#3b4a63')] },
    cart: { speed: [2.0, 3.2], lane: 0.9, cap: 6, animal: true, parts: [
      ...horseParts(1.9), vBox(1.0, 0.4, 1.0, 1.8, 0.06, 0.06, '#5a3f25'), vBox(1.0, -0.4, 1.0, 1.8, 0.06, 0.06, '#5a3f25'),
      vBox(-0.3, 0, 0.95, 1.9, 1.15, 0.45, WOOD), vBox(-0.3, 0.6, 1.3, 1.9, 0.06, 0.35, '#7a5b38'), vBox(-0.3, -0.6, 1.3, 1.9, 0.06, 0.35, '#7a5b38'),
      vBox(0.45, 0, 1.3, 0.4, 0.9, 0.1, '#5a3f25'), vWheel(-0.4, 0.66, 0.5, 0.5, 0.1, '#3a2c20'), vWheel(-0.4, -0.66, 0.5, 0.5, 0.1, '#3a2c20'),
      ...personParts(0.45, 0, 1.3, '#6b5a3a')] },
    wagon: { speed: [1.8, 2.8], lane: 1.0, cap: 4, animal: true, parts: [
      ...horseParts(3.9), ...horseParts(2.3), vBox(1.5, 0, 0.8, 2.6, 0.1, 0.1, '#5a3f25'),
      vBox(-1.4, 0, 1.15, 3.4, 1.5, 0.7, '#7a3a2e'), vBox(-1.4, 0, 1.9, 3.2, 1.3, 0.6, '#d8cfae'),
      vWheel(-2.2, 0.86, 0.6, 0.6, 0.12, '#3a2c20'), vWheel(-2.2, -0.86, 0.6, 0.6, 0.12, '#3a2c20'),
      vWheel(-0.5, 0.86, 0.5, 0.46, 0.12, '#3a2c20'), vWheel(-0.5, -0.86, 0.5, 0.46, 0.12, '#3a2c20'),
      ...personParts(0.3, 0, 1.35, '#4a5a3a')] },
    coach: { speed: [4.0, 6.0], lane: 1.0, cap: 3, animal: true, parts: [
      ...horseParts(2.7, 0.45), ...horseParts(2.7, -0.45), vBox(1.6, 0, 0.9, 2.4, 0.1, 0.1, '#2b2024'),
      vBox(-0.2, 0, 1.5, 2.7, 1.35, 1.4, '#2f2428'), vBox(-0.2, 0, 1.78, 2.4, 1.38, 0.4, GLASS), vBox(-0.2, 0, 2.3, 2.8, 1.4, 0.1, '#1b1618'),
      vWheel(-1.0, 0.8, 0.6, 0.6, 0.12, '#1b1618'), vWheel(-1.0, -0.8, 0.6, 0.6, 0.12, '#1b1618'),
      vWheel(1.0, 0.8, 0.42, 0.42, 0.12, '#1b1618'), vWheel(1.0, -0.8, 0.42, 0.42, 0.12, '#1b1618'),
      ...personParts(1.5, 0, 1.75, '#2f3b2f')] },
    carEarly: { speed: [4.5, 7.5], lane: 1.3, cap: 6, palette: CAR_COLOURS.early, parts: [
      vBox(0, 0, 0.78, 3.3, 1.5, 0.6, '#ffffff'), vBox(1.2, 0, 0.98, 1.0, 1.2, 0.3, '#ffffff'),
      vBox(-0.4, 0, 1.45, 1.6, 1.4, 0.75, GLASS), vBox(-0.4, 0, 1.86, 1.7, 1.45, 0.08, '#2b2b2b'),
      vWheel(1.05, 0.8, 0.38, 0.38), vWheel(1.05, -0.8, 0.38, 0.38), vWheel(-1.05, 0.8, 0.38, 0.38), vWheel(-1.05, -0.8, 0.38, 0.38)] },
    carClassic: { speed: [6.5, 11], lane: 1.3, cap: 8, palette: CAR_COLOURS.classic, parts: [
      vBox(0, 0, 0.68, 4.1, 1.7, 0.62, '#ffffff'), vBox(-0.2, 0, 1.22, 2.1, 1.5, 0.5, GLASS), vBox(-0.2, 0, 1.5, 1.9, 1.5, 0.1, '#ffffff'),
      vWheel(1.3, 0.85, 0.33, 0.33), vWheel(1.3, -0.85, 0.33, 0.33), vWheel(-1.3, 0.85, 0.33, 0.33), vWheel(-1.3, -0.85, 0.33, 0.33)] },
    carModern: { speed: [7, 12], lane: 1.4, cap: 10, palette: CAR_COLOURS.modern, parts: [
      vBox(0, 0, 0.66, 4.2, 1.78, 0.6, '#ffffff'), vBox(-0.3, 0, 1.2, 2.3, 1.62, 0.5, GLASS), vBox(-0.3, 0, 1.48, 2.0, 1.6, 0.08, '#ffffff'),
      vWheel(1.3, 0.88, 0.33, 0.33), vWheel(1.3, -0.88, 0.33, 0.33), vWheel(-1.3, 0.88, 0.33, 0.33), vWheel(-1.3, -0.88, 0.33, 0.33)] },
    van: { speed: [6, 10], lane: 1.4, cap: 4, palette: ['#f2f2f2', '#d6d6d0', '#3a5f8c', '#9aa3a8'], parts: [
      vBox(0, 0, 1.2, 4.8, 1.9, 1.5, '#ffffff'), vBox(2.38, 0, 1.55, 0.06, 1.7, 0.5, GLASS),
      vWheel(1.5, 0.95, 0.36, 0.36), vWheel(1.5, -0.95, 0.36, 0.36), vWheel(-1.5, 0.95, 0.36, 0.36), vWheel(-1.5, -0.95, 0.36, 0.36)] },
    lorry: { speed: [5.5, 9], lane: 1.5, cap: 4, palette: ['#a02323', '#2f4f7f', '#d6d6d0', '#3f6b4a'], parts: [
      vBox(2.4, 0, 1.55, 1.9, 2.3, 2.0, '#ffffff'), vBox(3.36, 0, 1.95, 0.06, 2.0, 0.6, GLASS),
      vBox(-1.2, 0, 1.95, 5.2, 2.4, 2.2, '#7d8a96'), vBox(0.2, 0, 0.7, 7.2, 1.2, 0.3, '#333333'),
      vWheel(2.3, 1.05, 0.5, 0.5, 0.22), vWheel(2.3, -1.05, 0.5, 0.5, 0.22), vWheel(-1.6, 1.05, 0.5, 0.5, 0.22), vWheel(-1.6, -1.05, 0.5, 0.5, 0.22)] },
    bus: { speed: [5.5, 9], lane: 1.5, cap: 3, palette: ['#9c1f24', '#2f6a45', '#c9a227'], parts: [
      vBox(0, 0, 1.75, 9.6, 2.5, 2.6, '#ffffff'), vBox(0, 0, 2.15, 9.0, 2.54, 0.7, GLASS), vBox(0, 0, 3.1, 9.4, 2.3, 0.1, '#e8e8e8'),
      vWheel(3.0, 1.2, 0.5, 0.5, 0.24), vWheel(3.0, -1.2, 0.5, 0.5, 0.24), vWheel(-3.0, 1.2, 0.5, 0.5, 0.24), vWheel(-3.0, -1.2, 0.5, 0.5, 0.24)] },
  };
  const trafficMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  for (const [name, spec] of Object.entries(VEHICLES)) {
    spec.name = name;
    spec.mesh = new THREE.InstancedMesh(vehicleGeometry(spec.parts), trafficMaterial, spec.cap);
    spec.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(spec.cap * 3).fill(1), 3);
    spec.mesh.frustumCulled = false; spec.mesh.count = 0;
    trafficGroup.add(spec.mesh);
  }
  // [type, weight] for the year, and how busy the roads are.
  const trafficFleet = y =>
    y < 1830 ? [['rider', 3], ['cart', 2]]
    : y < 1900 ? [['rider', 2], ['cart', 3], ['wagon', 2], ['coach', 1]]
    : y < 1920 ? [['rider', 1], ['cart', 3], ['wagon', 1], ['coach', 1], ['carEarly', 1]]
    : y < 1935 ? [['cart', 1], ['wagon', 1], ['carEarly', 3], ['lorry', 1], ['bus', 1]]
    : y < 1975 ? [['carClassic', 6], ['van', 2], ['lorry', 2], ['bus', 1], ...(y < 1955 ? [['cart', 1]] : [])]
    : [['carModern', 7], ['van', 2], ['lorry', 1], ['bus', 1]];
  const trafficDensity = y => y < 1800 ? 0.45 : y < 1900 ? 0.65 : y < 1930 ? 0.7 : y < 1960 ? 0.9 : y < 1985 ? 1.1 : 1.3;
  const pickOne = a => a[Math.floor(Math.random() * a.length)];
  const pickWeighted = items => {
    let r = Math.random() * items.reduce((sum, it) => sum + it[1], 0);
    for (const it of items) { r -= it[1]; if (r <= 0) return it[0]; }
    return items[items.length - 1][0];
  };

  let trafficGraph = null, trafficLast = 0, trafficSpawnAt = 0;
  const vehicles = [];
  const edgeLive = (edge, y) => edge.from <= y && y <= edge.to;
  function buildTrafficGraph() {
    const nodes = [], edges = [], grid = new Map(), CELL = 6;
    const nodeFor = (e, n) => {
      const gx = Math.floor(e / CELL), gy = Math.floor(n / CELL);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const list = grid.get(`${gx + dx},${gy + dy}`);
        if (list) for (const id of list) if (Math.hypot(nodes[id].e - e, nodes[id].n - n) < CELL) return id;
      }
      const id = nodes.length, key = `${gx},${gy}`;
      nodes.push({ e, n, links: [] });
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(id);
      return id;
    };
    const flag = v => v === true || v === 1 || /^(yes|true|1|viaduct|aqueduct|movable|cantilever|suspension|arch)/i.test(String(v ?? ''));
    // A road piece that mostly lies on a drivable deck model counts as a bridge span: never joined mid-span.
    const onDeckMostly = (pts, cum) => {
      if (!trafficDecks.length) return false;
      const tmp = { pts, cum }, len = cum[cum.length - 1];
      let n = 0, hit = 0;
      for (let sv = 0; sv <= len; sv += 4) {
        const q = sampleEdge(tmp, sv); n++;
        if (trafficDecks.some(d => { const c = nearestDeckCell(d, q.e, q.n); return c && c.dist === 0; })) hit++;
      }
      return n > 0 && hit >= Math.max(2, n * 0.6);
    };
    for (const f of roadCentres.features) {
      const p = f.properties || {};
      if (String(p.kind || '').toLowerCase() !== 'road' || flag(p.tunnel)) continue;
      const cls = String(p.cls || '').toLowerCase();
      if (cls !== 'major' && cls !== 'minor' && cls !== 'track') continue;
      const g = f.geometry;
      const lines = g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : [];
      for (const line of lines) {
        const pts = [], cum = [0];
        for (const c of line) {
          const [e, n] = frame.toLocal(Number(c[0]), Number(c[1]));
          if (!Number.isFinite(e) || !Number.isFinite(n)) continue;
          const last = pts[pts.length - 1];
          if (last) {
            const d = Math.hypot(e - last[0], n - last[1]);
            if (d < 0.25) continue;
            cum.push(cum[cum.length - 1] + d);
          }
          pts.push([e, n]);
        }
        const len = cum[cum.length - 1];
        if (pts.length < 2 || len < 6) continue;
        const a = nodeFor(pts[0][0], pts[0][1]), b = nodeFor(pts[pts.length - 1][0], pts[pts.length - 1][1]);
        edges.push({ pts, cum, len, cls, a, b, from: p._road_from, to: p._road_to, bridge: flag(p.bridge), deck: onDeckMostly(pts, cum) });
      }
    }
    return connectTrafficGraph(nodes, edges);
  }
  // Roads are drawn as many separate features, so joining only end-to-end leaves most junctions unconnected. This
  // pass (1) splits a road wherever another road's end touches its side (a T junction), (2) splits both roads where
  // two roads cross without a shared point, and (3) rebuilds every node's list of roads that leave it. Bridge roads
  // are never joined mid-span.
  function connectTrafficGraph(nodes, edges) {
    const TOL = 5, BR = 14, GC = 25, segs = [], grid = new Map();
    edges.forEach((edge, ei) => {
      for (let i = 0; i < edge.pts.length - 1; i++) {
        const a = edge.pts[i], b = edge.pts[i + 1], id = segs.length;
        segs.push({ ei, i, a, b, len: edge.cum[i + 1] - edge.cum[i] });
        for (let gx = Math.floor((Math.min(a[0], b[0]) - BR) / GC); gx <= Math.floor((Math.max(a[0], b[0]) + BR) / GC); gx++)
          for (let gy = Math.floor((Math.min(a[1], b[1]) - BR) / GC); gy <= Math.floor((Math.max(a[1], b[1]) + BR) / GC); gy++) {
            const key = `${gx},${gy}`;
            if (!grid.has(key)) grid.set(key, []);
            grid.get(key).push(id);
          }
      }
    });
    // Bridge approaches rarely meet the mapped roads exactly: pull each bridge end to the nearest other road end within
    // BR metres (not to the bridge's own other end), and let it join the side of a road up to BR metres away.
    const bridgeEnds = new Set();
    edges.forEach(e => { if (e.bridge || e.deck) { bridgeEnds.add(e.a); bridgeEnds.add(e.b); } });
    const remap = new Map();
    for (const nid of bridgeEnds) {
      let best = -1, bd = BR;
      nodes.forEach((o, oid) => {
        if (oid === nid || bridgeEnds.has(oid)) return;
        const d = Math.hypot(o.e - nodes[nid].e, o.n - nodes[nid].n);
        if (d < bd) { bd = d; best = oid; }
      });
      if (best >= 0) remap.set(nid, best);
    }
    for (const e of edges) { if (remap.has(e.a)) e.a = remap.get(e.a); if (remap.has(e.b)) e.b = remap.get(e.b); }
    const bridgeJoin = new Set(); edges.forEach(e => { if (e.bridge || e.deck) { bridgeJoin.add(e.a); bridgeJoin.add(e.b); } });
    const splits = edges.map(() => []);
    const near = (ei, sv) => splits[ei].some(o => Math.abs(o.s - sv) < 4);
    nodes.forEach((node, nid) => {                                   // (1) T junctions
      const seen = new Set();
      for (const sid of grid.get(`${Math.floor(node.e / GC)},${Math.floor(node.n / GC)}`) || []) {
        const sg = segs[sid], edge = edges[sg.ei];
        if (edge.a === nid || edge.b === nid || edge.bridge || edge.deck || seen.has(sg.ei)) continue;
        const dx = sg.b[0] - sg.a[0], dy = sg.b[1] - sg.a[1];
        const t = Math.min(1, Math.max(0, ((node.e - sg.a[0]) * dx + (node.n - sg.a[1]) * dy) / (dx * dx + dy * dy || 1)));
        if (Math.hypot(sg.a[0] + dx * t - node.e, sg.a[1] + dy * t - node.n) > (bridgeJoin.has(nid) ? BR : TOL)) continue;
        const sv = edge.cum[sg.i] + t * sg.len;
        if (sv < 2 || sv > edge.len - 2 || near(sg.ei, sv)) continue;
        seen.add(sg.ei); splits[sg.ei].push({ s: sv, node: nid });
      }
    });
    const done = new Set();
    for (const list of grid.values()) {                              // (2) crossings
      for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) {
        const ia = Math.min(list[x], list[y]), ib = Math.max(list[x], list[y]), key = ia * 1e7 + ib;
        if (done.has(key)) continue;
        done.add(key);
        const A = segs[ia], B = segs[ib];
        if (A.ei === B.ei) continue;
        const ea = edges[A.ei], eb = edges[B.ei];
        if (ea.bridge || eb.bridge || ea.deck || eb.deck) continue;
        const rx = A.b[0] - A.a[0], ry = A.b[1] - A.a[1], qx = B.b[0] - B.a[0], qy = B.b[1] - B.a[1];
        const den = rx * qy - ry * qx;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((B.a[0] - A.a[0]) * qy - (B.a[1] - A.a[1]) * qx) / den, u = ((B.a[0] - A.a[0]) * ry - (B.a[1] - A.a[1]) * rx) / den;
        if (t <= 0 || t >= 1 || u <= 0 || u >= 1) continue;
        const sa = ea.cum[A.i] + t * A.len, sb = eb.cum[B.i] + u * B.len;
        if (sa < 2 || sa > ea.len - 2 || sb < 2 || sb > eb.len - 2 || near(A.ei, sa) || near(B.ei, sb)) continue;
        const nid = nodes.length;
        nodes.push({ e: A.a[0] + rx * t, n: A.a[1] + ry * t, links: [] });
        splits[A.ei].push({ s: sa, node: nid }); splits[B.ei].push({ s: sb, node: nid });
      }
    }
    const slice = (edge, s0, s1) => {
      const pts = [], cum = []; let prev = null;
      const push = (px, py) => {
        if (prev && Math.hypot(px - prev[0], py - prev[1]) < 0.05) return;
        cum.push(prev ? cum[cum.length - 1] + Math.hypot(px - prev[0], py - prev[1]) : 0);
        pts.push([px, py]); prev = [px, py];
      };
      const p0 = sampleEdge(edge, s0); push(p0.e, p0.n);
      for (let i = 1; i < edge.pts.length - 1; i++) if (edge.cum[i] > s0 + 0.05 && edge.cum[i] < s1 - 0.05) push(edge.pts[i][0], edge.pts[i][1]);
      const p1 = sampleEdge(edge, s1); push(p1.e, p1.n);
      return { pts, cum, len: cum[cum.length - 1] };
    };
    const out = [];
    edges.forEach((edge, ei) => {
      const sp = splits[ei].sort((p, q) => p.s - q.s);
      if (!sp.length) { out.push(edge); return; }
      const bounds = [0, ...sp.map(o => o.s), edge.len], ids = [edge.a, ...sp.map(o => o.node), edge.b];
      for (let k = 0; k < ids.length - 1; k++) {
        const sl = slice(edge, bounds[k], bounds[k + 1]);
        if (sl.pts.length >= 2 && sl.len >= 0.5) out.push({ ...edge, ...sl, a: ids[k], b: ids[k + 1] });
      }
    });
    for (const node of nodes) node.links = [];
    for (const edge of out) {
      edge.z0 = heightAt(edge.pts[0][0], edge.pts[0][1]);
      edge.z1 = heightAt(edge.pts[edge.pts.length - 1][0], edge.pts[edge.pts.length - 1][1]);
      nodes[edge.a].links.push({ edge, dir: 1 });
      nodes[edge.b].links.push({ edge, dir: -1 });
    }
    return { nodes, edges: out };
  }
  // At a junction keep going roughly straight most of the time; sharp reversals are a last resort.
  function pickNextLink(node, v, y) {
    const fe = v.fe ?? 0, fn = v.fn ?? 0, opts = [];
    for (const l of node.links) {
      if (l.edge === v.edge || !edgeLive(l.edge, y) || (l.edge.cls === 'track' && !v.spec.animal)) continue;
      const pts = l.edge.pts, m = pts.length;
      const a = l.dir > 0 ? pts[0] : pts[m - 1], b = l.dir > 0 ? pts[1] : pts[m - 2];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, cos = ((b[0] - a[0]) * fe + (b[1] - a[1]) * fn) / d;
      opts.push({ l, w: cos < -0.6 ? 0.02 : (0.15 + ((cos + 1) / 2) ** 2) * (l.edge.cls === v.edge.cls ? 1.4 : 1) });
    }
    if (!opts.length) return null;
    let r = Math.random() * opts.reduce((sum, o) => sum + o.w, 0);
    for (const o of opts) { r -= o.w; if (r <= 0) return o.l; }
    return opts[opts.length - 1].l;
  }

  // Drivable decks: a bridge (or any raised road) that is one of your building GLBs. Its upward-facing triangles are
  // rasterised once into a small height grid, so vehicles ride the model's real deck instead of the river bed below.
  // A model counts as drivable when its feature has drivable: true (or deck: true), btype "bridge", or a model path containing
  // "bridge" (set drivable: false to opt out).
  const trafficDecks = [], deckChecked = new Set();
  const isDrivableModel = item => {
    const p = item.props || {}, d = p.drivable ?? p.deck ?? p.road_deck ?? (/^bridge$/i.test(String(p.btype)) ? true : undefined);
    if (d === false || /^(no|false|0)$/i.test(String(d))) return false;
    if (d === true || /^(yes|true|1)$/i.test(String(d))) return true;
    return /bridge/i.test(String(p.model || ''));
  };
  function buildDeck(item) {
    const rootRotation = item.rootRotation.clone(); rootRotation.y = item.rotationY;
    const base = new THREE.Matrix4().makeTranslation(item.e, item.n, item.z + item.dz).multiply(rotX).multiply(
      new THREE.Matrix4().compose(item.rootPosition, new THREE.Quaternion().setFromEuler(rootRotation), new THREE.Vector3(item.scale, item.scale, item.scale)));
    const M = new THREE.Matrix4(), v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], tris = [];
    let minE = Infinity, minN = Infinity, maxE = -Infinity, maxN = -Infinity;
    for (const ref of item.instances) {
      if (!ref.geometry) continue;
      M.copy(base).multiply(ref.meshMatrix);
      const pos = ref.geometry.attributes.position, idx = ref.geometry.index, count = idx ? idx.count : pos.count;
      for (let i = 0; i + 2 < count; i += 3) {
        for (let k = 0; k < 3; k++) { const vi = idx ? idx.getX(i + k) : i + k; v[k].set(pos.getX(vi), pos.getY(vi), pos.getZ(vi)).applyMatrix4(M); }
        const ax = v[1].x - v[0].x, ay = v[1].y - v[0].y, az = v[1].z - v[0].z, bx = v[2].x - v[0].x, by = v[2].y - v[0].y, bz = v[2].z - v[0].z;
        const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx, len = Math.hypot(cx, cy, cz);
        if (len < 1e-6 || Math.abs(cz) / len < 0.5) continue;           // skip degenerate and steep (non-deck) triangles
        tris.push(v[0].x, v[0].y, v[0].z, v[1].x, v[1].y, v[1].z, v[2].x, v[2].y, v[2].z);
        for (let k = 0; k < 3; k++) { minE = Math.min(minE, v[k].x); maxE = Math.max(maxE, v[k].x); minN = Math.min(minN, v[k].y); maxN = Math.max(maxN, v[k].y); }
      }
    }
    const cell = 0.5, w = Math.ceil((maxE - minE) / cell) + 1, h = Math.ceil((maxN - minN) / cell) + 1;
    if (!tris.length || !(w > 1 && h > 1) || w * h > 2.5e6) return null;
    const z = new Float32Array(w * h).fill(NaN);
    for (let t = 0; t < tris.length; t += 9) {
      const x0 = tris[t], y0 = tris[t + 1], z0 = tris[t + 2], x1 = tris[t + 3], y1 = tris[t + 4], z1 = tris[t + 5],
        x2 = tris[t + 6], y2 = tris[t + 7], z2 = tris[t + 8];
      const den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
      if (Math.abs(den) < 1e-9) continue;
      const ix0 = Math.max(0, Math.floor((Math.min(x0, x1, x2) - minE) / cell)), ix1 = Math.min(w - 1, Math.ceil((Math.max(x0, x1, x2) - minE) / cell));
      const iy0 = Math.max(0, Math.floor((Math.min(y0, y1, y2) - minN) / cell)), iy1 = Math.min(h - 1, Math.ceil((Math.max(y0, y1, y2) - minN) / cell));
      for (let iy = iy0; iy <= iy1; iy++) for (let ix = ix0; ix <= ix1; ix++) {
        const px = minE + (ix + 0.5) * cell, py = minN + (iy + 0.5) * cell;
        const l0 = ((y1 - y2) * (px - x2) + (x2 - x1) * (py - y2)) / den, l1 = ((y2 - y0) * (px - x2) + (x0 - x2) * (py - y2)) / den, l2 = 1 - l0 - l1;
        if (l0 < -1e-3 || l1 < -1e-3 || l2 < -1e-3) continue;
        const zz = l0 * z0 + l1 * z1 + l2 * z2, at = iy * w + ix;
        if (!(zz <= z[at])) z[at] = zz;                                  // keep the highest surface in each cell
      }
    }
    const eroded = new Float32Array(z);                                  // shave off thin parapets and rails: min over 3x3
    for (let iy = 0; iy < h; iy++) for (let ix = 0; ix < w; ix++) {
      const at = iy * w + ix;
      if (z[at] !== z[at]) continue;
      let m = z[at];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const jx = ix + dx, jy = iy + dy;
        if (jx < 0 || jy < 0 || jx >= w || jy >= h) continue;
        const o = z[jy * w + jx];
        if (o === o && o < m) m = o;
      }
      eroded[at] = m;
    }
    return { item, minE, minN, cell, w, h, z: eroded };
  }
  // Cars do not need to be exactly on the deck: within DECK_RAMP_M of its edge they blend from the terrain height to the
  // deck height, so a road that dips under (or slightly beside) the model still climbs onto it as a smooth ramp.
  const DECK_RAMP_M = 8;
  function nearestDeckCell(d, px, pn) {
    const cx = Math.floor((px - d.minE) / d.cell), cy = Math.floor((pn - d.minN) / d.cell), R = Math.ceil(DECK_RAMP_M / d.cell);
    const at = (ix, iy) => (ix < 0 || iy < 0 || ix >= d.w || iy >= d.h) ? NaN : d.z[iy * d.w + ix];
    const here = at(cx, cy);
    if (here === here) return { dist: 0, z: here };
    let best = null;
    for (let r = 1; r <= R + 1; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const zz = at(cx + dx, cy + dy);
        if (zz !== zz) continue;
        const dist = Math.hypot(dx, dy) * d.cell;
        if (!best || dist < best.dist) best = { dist, z: zz };
      }
      if (best && r >= best.dist / d.cell) break;
    }
    if (!best || best.dist > DECK_RAMP_M) return null;
    const reach = Math.ceil((best.dist + 1) / d.cell);               // prefer the lowest surface just beyond the nearest cell, so a
    let low = best.z;                                                // parapet top is not mistaken for the carriageway
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      const zz = at(cx + dx, cy + dy);
      if (zz === zz && zz < low && Math.hypot(dx, dy) * d.cell <= best.dist + 1) low = zz;
    }
    return { dist: best.dist, z: low };
  }
  // -> { z: deck height, w: 0..1 weight of the deck against the terrain } or null when no drivable deck is near
  function deckBlendAt(px, pn, y) {
    let best = null;
    for (const d of trafficDecks) {
      if (y < d.item.from || y > d.item.to) continue;
      const pad = DECK_RAMP_M;
      if (px < d.minE - pad || pn < d.minN - pad || px > d.minE + d.w * d.cell + pad || pn > d.minN + d.h * d.cell + pad) continue;
      const hit = nearestDeckCell(d, px, pn);
      if (hit && (!best || hit.dist < best.dist)) best = hit;
    }
    if (!best) return null;
    const sv = 1 - best.dist / DECK_RAMP_M;
    return { z: best.z, w: best.dist === 0 ? 1 : sv * sv * (3 - 2 * sv), dist: best.dist };
  }
  // On-demand check for the console: how well does each bridge road line up with each deck?
  function deckDiagnostics() {
    const out = [];
    for (const d of trafficDecks) {
      const row = { id: d.item.id, bounds: [d.minE, d.minN, d.minE + d.w * d.cell, d.minN + d.h * d.cell].map(v => Math.round(v)), roads: [] };
      for (const edge of trafficGraph?.edges || []) {
        let samples = 0, onDeck = 0, onRamp = 0, offSum = 0;
        for (let sv = 0; sv <= edge.len; sv += 4) {
          const p = sampleEdge(edge, sv);
          if (p.e < d.minE - 20 || p.n < d.minN - 20 || p.e > row.bounds[2] + 20 || p.n > row.bounds[3] + 20) continue;
          samples++;
          const hit = nearestDeckCell(d, p.e, p.n);
          if (hit) { if (hit.dist === 0) onDeck++; else onRamp++; offSum += hit.dist; }
        }
        if (samples) row.roads.push({ cls: edge.cls, bridgeFlag: edge.bridge, lengthM: Math.round(edge.len), samples, onDeck, onRamp,
          meanOffsetM: +(offSum / Math.max(1, onDeck + onRamp)).toFixed(1) });
      }
      out.push(row);
    }
    return out;
  }
  function deckAt(px, pn, y) {
    for (const d of trafficDecks) {
      if (y < d.item.from || y > d.item.to) continue;
      const ix = Math.floor((px - d.minE) / d.cell), iy = Math.floor((pn - d.minN) / d.cell);
      if (ix < 0 || iy < 0 || ix >= d.w || iy >= d.h) continue;
      const zz = d.z[iy * d.w + ix];
      if (zz === zz) return zz;
    }
    return null;
  }
  function sampleEdge(edge, s) {
    const c = edge.cum;
    let lo = 0, hi = c.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
    const t = Math.min(1, Math.max(0, (s - c[lo]) / Math.max(1e-6, c[hi] - c[lo]))), a = edge.pts[lo], b = edge.pts[hi];
    return { e: a[0] + (b[0] - a[0]) * t, n: a[1] + (b[1] - a[1]) * t, de: b[0] - a[0], dn: b[1] - a[1] };
  }
  const edgePos = v => v.dir > 0 ? v.s : v.edge.len - v.s;
  function spawnVehicle(y, ce, cn, R) {
    const fleet = trafficFleet(y);
    if (!fleet.length) return;
    const cand = []; let total = 0;
    for (const edge of trafficGraph.edges) {
      if (!edgeLive(edge, y)) continue;
      const mid = sampleEdge(edge, edge.len / 2);
      if (Math.hypot(mid.e - ce, mid.n - cn) > R) continue;
      cand.push(edge); total += edge.len;
    }
    if (!cand.length) return;
    let r = Math.random() * total, edge = cand[cand.length - 1];
    for (const c of cand) { r -= c.len; if (r <= 0) { edge = c; break; } }
    const allowed = fleet.filter(([t]) => edge.cls !== 'track' || VEHICLES[t].animal);
    if (!allowed.length) return;
    const type = pickWeighted(allowed), spec = VEHICLES[type];
    if (vehicles.filter(v => v.type === type).length >= spec.cap) return;
    const dir = Math.random() < 0.5 ? 1 : -1, s = Math.random() * edge.len;
    const there = dir > 0 ? s : edge.len - s;
    if (vehicles.some(v => v.edge === edge && Math.abs(edgePos(v) - there) < 14)) return;
    const col = spec.palette ? new THREE.Color(pickOne(spec.palette)) : (() => { const t = 0.78 + Math.random() * 0.42; return new THREE.Color(t, t, t); })();
    const base = spec.speed[0] + Math.random() * (spec.speed[1] - spec.speed[0]) * (edge.cls === 'major' ? 1 : 0.8);
    vehicles.push({ type, spec, edge, dir, s, v: base, base, lane: edge.cls === 'track' ? 0 : spec.lane, col,
      bob: Math.random() * 6.28, retire: false, dead: false });
  }
  const _tE = new THREE.Euler(0, 0, 0, 'ZYX'), _tQ = new THREE.Quaternion(), _tP = new THREE.Vector3(), _tS = new THREE.Vector3(1, 1, 1), _tM = new THREE.Matrix4();
  // The road graph and the drivable bridge decks used to be built on the first frame at zoom 15.2, which froze the page
  // for seconds (every deck is a triangle rasterisation, and the graph was rebuilt after each one). This does the same
  // work once, up front, while the loading screen is still showing. updateTraffic still picks up anything that loads later.
  function prepareTraffic() {
    if (!hf) return;
    const t0 = performance.now();
    let newDecks = 0;
    for (const item of modelItems) {
      if (deckChecked.has(item) || !item.instances.length) continue;
      deckChecked.add(item);
      if (!isDrivableModel(item)) continue;
      const deck = buildDeck(item);
      if (deck) { trafficDecks.push(deck); newDecks++; }
      else console.warn(`Model ${item.id} is drivable but has no upward-facing deck surface to read`);
    }
    if (trafficGraph && !newDecks) return;                 // already built (e.g. by the loader's zoom pass) and nothing changed
    if (trafficGraph) vehicles.length = 0;                 // vehicles hold edges of the old graph
    trafficGraph = buildTrafficGraph();
    console.info(`Traffic ready in ${Math.round(performance.now() - t0)} ms (${trafficGraph.edges.length} road pieces, ${trafficDecks.length} drivable decks)`);
  }

  function updateTraffic(tsec) {
    const y = year(), zoom = map.getZoom();
    const dt = trafficLast ? Math.min(0.1, Math.max(0, tsec - trafficLast)) : 0;
    trafficLast = tsec;
    if (!hf) return;
    if (!trafficGraph) trafficGraph = buildTrafficGraph();
    const centre = map.getCenter(), [ce, cn] = frame.toLocal(centre.lng, centre.lat);
    const cv = map.getCanvas(), R = mPerPx(zoom) * Math.max(cv.clientWidth, cv.clientHeight) * 0.8;
    const fleetNames = new Set(trafficFleet(y).map(f => f[0]));
    const target = Math.round(Math.min(18, Math.max(2, R / 60)) * trafficDensity(y));
    if (tsec >= trafficSpawnAt) {
      trafficSpawnAt = tsec + 0.35;
      for (const item of modelItems) {                             // pick up drivable bridge models as they finish loading
        if (deckChecked.has(item) || !item.instances.length) continue;
        deckChecked.add(item);
        if (!isDrivableModel(item)) continue;
        const deck = buildDeck(item);
        if (deck) {
          trafficDecks.push(deck);
          trafficGraph = buildTrafficGraph(); vehicles.length = 0;       // rebuild so road pieces on the deck are recognised
          console.info(`Drivable deck built for model ${item.id}: ${deck.w}x${deck.h} cells of ${deck.cell} m, ${deck.z.reduce((n, v) => n + (v === v ? 1 : 0), 0)} covered`);
        } else console.warn(`Model ${item.id} is drivable but has no upward-facing deck surface to read`);
      }
      for (let tries = 0; tries < 3 && vehicles.length < target; tries++) spawnVehicle(y, ce, cn, R);
    }
    const counts = {};
    for (let i = vehicles.length - 1; i >= 0; i--) {
      const v = vehicles[i];
      if (!edgeLive(v.edge, y)) { vehicles.splice(i, 1); continue; }
      if (!fleetNames.has(v.type)) v.retire = true;               // era has moved on: finish this road, then leave
      let want = v.base;                                          // queue behind a slower vehicle ahead
      for (const u of vehicles) {
        if (u === v || u.edge !== v.edge || u.dir !== v.dir || u.s <= v.s) continue;
        const gap = u.s - v.s - 4;
        if (gap < 14) want = Math.min(want, gap < 1.5 ? 0 : u.v * Math.min(1, gap / 10));
      }
      v.v += (want - v.v) * Math.min(1, dt * 2.2);
      v.s += v.v * dt;
      for (let guard = 0; v.s >= v.edge.len && guard < 4; guard++) {   // reached the end of this road piece
        const node = trafficGraph.nodes[v.dir > 0 ? v.edge.b : v.edge.a], over = v.s - v.edge.len;
        if (v.retire) { v.dead = true; break; }
        const l = pickNextLink(node, v, y);
        if (l) { v.edge = l.edge; v.dir = l.dir; v.s = over; }
        else { v.dir = -v.dir; v.s = over; }                       // genuine dead end: turn round
      }
      if (v.dead) { vehicles.splice(i, 1); continue; }
      const ss = Math.min(v.edge.len, Math.max(0, edgePos(v))), sm = sampleEdge(v.edge, ss);
      const tl = Math.hypot(sm.de, sm.dn) || 1, fe = sm.de / tl * v.dir, fn = sm.dn / tl * v.dir;
      const px = sm.e - fn * v.lane, pn = sm.n + fe * v.lane;      // keep to the left of the direction of travel
      v.fe = fe; v.fn = fn;
      if (Math.hypot(px - ce, pn - cn) > R * 2.2) { vehicles.splice(i, 1); continue; }
      const blendHere = deckBlendAt(px, pn, y);
      let target, pitch;
      if (blendHere === null && v.edge.bridge) {                   // flagged bridge with no deck model: straight span between its ends
        target = v.edge.z0 + (v.edge.z1 - v.edge.z0) * (ss / v.edge.len); pitch = Math.atan2(v.edge.z1 - v.edge.z0, v.edge.len) * v.dir;
      } else {
        const ground = (gx, gy) => {
          const t = heightAt(gx, gy), b = deckBlendAt(gx, gy, y);
          return b ? t + (b.z - t) * b.w : t;
        };
        target = ground(px, pn);
        pitch = Math.atan2(ground(px + fe * 1.8, pn + fn * 1.8) - ground(px - fe * 1.8, pn - fn * 1.8), 3.6);
      }
      const rise = 0.06 + v.v * dt * 1.3;                          // ease on and off decks instead of stepping
      v.z = v.z === undefined ? target : v.z + Math.max(-rise, Math.min(rise, target - v.z));
      const z = v.z + 0.05 + (v.spec.animal ? 0.03 * Math.abs(Math.sin(tsec * (1 + v.v) * 2.2 + v.bob)) : 0);
      _tE.set(0, -pitch, Math.atan2(fn, fe), 'ZYX'); _tQ.setFromEuler(_tE); _tP.set(px, pn, z);
      _tM.compose(_tP, _tQ, _tS);
      const mesh = v.spec.mesh, k = counts[v.type] || 0;
      mesh.setMatrixAt(k, _tM); mesh.setColorAt(k, v.col);
      counts[v.type] = k + 1;
    }
    for (const spec of Object.values(VEHICLES)) {
      spec.mesh.count = counts[spec.name] || 0;
      spec.mesh.instanceMatrix.needsUpdate = true;
      if (spec.mesh.instanceColor) spec.mesh.instanceColor.needsUpdate = true;
    }
    const was = trafficVehicleCount;
    trafficVehicleCount = vehicles.length;
    if ((was === 0) !== (trafficVehicleCount === 0)) syncAnim();
  }

  // ---- first-draw warm-up. Below their zoom thresholds the trees, water, models, railways, trains and so on are
  // hidden, so Three.js never draws them while the loading screen is up. Their shaders then compile and their
  // geometry and textures upload on the first frame after the visitor zooms in, which freezes the page for a few
  // seconds. Once everything has loaded, warmWorld() draws the whole scene once into a 1-pixel scissor behind the
  // loading screen, so that work is done before anyone can interact.
  const WARM_NIGHT_LIGHTS = QUALITY !== 'low';   // also compile the lit-material variant used at night (extra load time on slow GPUs)
  let warmQueue = [], warmDone = null, warmExtras = [];
  function forceWorldVisible(mode) {
    const saved = [], added = [];
    const visit = o => {
      // Event objects are phase-driven. The lamp lights are skipped because a light switches on only when it and every
      // parent are visible, and the number of lights changes the shader variant: the night pass turns them on itself.
      if (o === eventRoot || o === lampLightRoot || o.isLight) return;
      saved.push([o, o.visible, o.frustumCulled]);
      o.visible = true; o.frustumCulled = false;
      for (const c of o.children) visit(c);
    };
    for (const c of localScene.children) visit(c);
    for (const t of warmExtras) { localScene.add(t); added.push(t); }   // train templates are not in the scene until a train spawns
    if (mode === 'night') {
      for (const item of modelItems) {
        const g = item.lampLightGroup;
        if (g && item.visible) { saved.push([g, g.visible, g.frustumCulled]); g.visible = true; }
      }
      saved.push([lampLightRoot, lampLightRoot.visible, lampLightRoot.frustumCulled]);
      lampLightRoot.visible = true;
    }
    return () => {
      for (const t of added) localScene.remove(t);
      for (const [o, v, f] of saved) { o.visible = v; o.frustumCulled = f; }
    };
  }
  async function warmWorld() {
    try {
      const settled = await Promise.allSettled([...trainTemplateCache.values()]);
      warmExtras = settled.filter(r => r.status === 'fulfilled' && r.value).map(r => r.value);
      const hasLamps = WARM_NIGHT_LIGHTS && modelItems.some(i => i.lampLightGroup && i.visible);
      await new Promise(resolve => {
        warmQueue = hasLamps ? ['day', 'night'] : ['day'];
        warmDone = resolve;
        map.triggerRepaint();
        setTimeout(() => { if (warmDone === resolve) { warmDone = null; warmQueue = []; } resolve(); }, 15000);   // never hold up the loader
      });
    } catch (err) { console.warn('3D warm-up:', err); }
    finally { warmExtras = []; }
  }

  // Console helper: profileScene() times the average frame with each part of the scene switched off in turn.
  const probe = { hide: new Set(), hideWorld: false };
  window.profileScene = async function profileScene(frames = 30) {
    if (warmQueue.length) return console.warn('profileScene: wait for loading to finish');
    const canvas = map.getCanvas(), gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    const measure = () => new Promise(resolve => {
      const times = []; let last = 0, n = 0;
      const onRender = () => {
        if (gl) gl.finish();                                  // include the GPU's time, not just the JS time
        const now = performance.now();
        if (last && n > 4) times.push(now - last);
        last = now;
        if (++n >= frames + 5) { map.off('render', onRender); resolve(times.reduce((a, b) => a + b, 0) / Math.max(1, times.length)); }
        else map.triggerRepaint();
      };
      map.on('render', onRender); map.triggerRepaint();
    });
    const rows = [];
    const record = async (part, setup, restore) => {
      setup && setup();
      const ms = await measure();
      restore && restore();
      rows.push({ part, 'ms/frame': +ms.toFixed(1), fps: +(1000 / ms).toFixed(1) });
    };
    console.log(`profileScene: about ${Math.round(28 * (frames + 5) * 0.07)}+ s. Leave the view as it is.`);
    await record('everything on (baseline)');
    await record('3D scene off entirely', () => { probe.hideWorld = true; }, () => { probe.hideWorld = false; });
    for (const [name, g] of [['trees', treeGroup], ['water', waterGroup], ['mist', mistGroup], ['smoke', smokeGroup],
        ['boats', boatGroup], ['birds', birdGroup], ['buildings (models)', modelRoot], ['railways', railwayRoot],
        ['road bridges', roadBridgeRoot], ['borders', borderRoot], ['trains', trainGroup], ['traffic', trafficGroup]]) {
      if (!g || !g.visible) continue;
      await record(`3D: ${name} off`, () => probe.hide.add(g), () => probe.hide.delete(g));
    }
    const layers = map.getStyle().layers.filter(l => l.source && (l.layout?.visibility ?? 'visible') !== 'none');
    for (const src of [...new Set(layers.map(l => l.source))]) {
      const ids = layers.filter(l => l.source === src).map(l => l.id);
      await record(`map layers off: ${src} (${ids.length})`,
        () => ids.forEach(id => map.setLayoutProperty(id, 'visibility', 'none')),
        () => ids.forEach(id => map.setLayoutProperty(id, 'visibility', 'visible')));
    }
    const base = rows[0]['ms/frame'];
    rows.forEach(r => { r['saved ms'] = +(base - r['ms/frame']).toFixed(1); });
    console.table(rows);
    map.triggerRepaint();
    return rows;
  };

  const sceneLayer = {
    id: 'scene-3d', type: 'custom', renderingMode: '3d',
    onAdd(m, gl) {
      this.camera = new THREE.Camera();
      this.renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl });
      this.renderer.autoClear = false;
      this.renderer.info.autoReset = false;
    },
    render(gl, matrix) {
      lastMatrix.set(matrix); haveMatrix = true;
      centreElev = map.transform.elevation || 0;
      const zoom = map.getZoom();
      treeGroup.visible = treesOn && zoom >= TIER.treeMinZoom;
      if (treeGroup.visible) updateTreeLod(zoom);
      waterGroup.visible = waterOn && zoom >= TIER.waterMinZoom;
      boatGroup.visible = boatsOn && zoom >= TIER.lifeMinZoom;
      birdGroup.visible = birdsOn && zoom >= TIER.lifeMinZoom;
      mistGroup.visible = mistOn;
      modelRoot.visible = buildingModelsVisible && modelsShown > 0 && zoom >= TIER.modelMinZoom;
      railwayRoot.visible = railwayModelsOn && railwayModelsShown > 0 && zoom >= RAILWAY_MODEL_MIN_ZOOM;
      roadBridgeRoot.visible = roadBridgeModelsOn && roadBridgeModelsShown > 0 && zoom >= ROAD_BRIDGE_MODEL_MIN_ZOOM;
      borderRoot.visible = borderModelsOn && borderModelsShown > 0 && zoom >= BORDER_MODEL_MIN_ZOOM;
      lampRoot.visible = lampsOn && lampsShown > 0 && (preloading || zoom >= LAMP_MIN_ZOOM);
      trainGroup.visible = trainTrafficOn && activeTrains.length > 0 && zoom >= TRAIN_MIN_ZOOM;
      farmLifeRoot.visible = farmLifeOn && farmLifeActiveCount > 0 && zoom >= FARM_LIFE_MIN_ZOOM;
      tourPinGroup.visible = tourPinGroup.children.length > 0;
      if (tourPinGroup.visible) updateTourPins(zoom);
      if (roadTrafficOn && zoom >= TRAFFIC_MIN_ZOOM) updateTraffic(performance.now() / 1000);
      trafficGroup.visible = roadTrafficOn && zoom >= TRAFFIC_MIN_ZOOM && trafficVehicleCount > 0;
      smokeGroup.visible = smokeOn && buildingModelsVisible && activeSmokeEmitters > 0 && zoom >= TIER.modelMinZoom;
      if (smokeGroup.visible && smokeMaterial) smokeMaterial.uniforms.uSizeScale.value = 1 / Math.max(0.05, mPerPx(zoom));
      const smokeSizeScale = 1 / Math.max(0.05, mPerPx(zoom));
      eventFireSmokeMaterial.uniforms.uSizeScale.value = smokeSizeScale;
      eventMusketSmokeMaterial.uniforms.uSizeScale.value = smokeSizeScale;
      for (const g of probe.hide) g.visible = false;
      if (probe.hideWorld) { worldDrawn = false; return; }
      const warmMode = warmQueue.length ? warmQueue[0] : null, warming = warmMode !== null;
      const treeDraw = treeGroup.visible && activeTreeLod >= 0 && treeLodGroups[activeTreeLod].children.length > 0;
      const drawWorld = warming || treeDraw || [waterGroup, boatGroup, birdGroup, mistGroup, smokeGroup, lampLightRoot, railwayRoot, roadBridgeRoot, borderRoot, lampRoot, eventRoot, trainGroup, farmLifeRoot, modelRoot, tourPinGroup, trafficGroup].some(g => g.visible && g.children.length);
      if (!drawWorld) { worldDrawn = false; return; }

      const r = this.renderer;
      _proj.fromArray(matrix);
      r.resetState();                                     // also restores the full-canvas viewport
      r.info.reset();
      const tsec = performance.now() / 1000;
      Uni.uTime.value = tsec;
      Uni.uLift.value = 0.08 + 0.3 * mPerPx(zoom);
      if (boatGroup.visible && boats.length) updateBoats(tsec);
      if (trainGroup.visible && activeTrains.length) updateTrainTraffic(tsec);
      if (farmLifeRoot.visible) updateFarmLife(tsec);
      if (modelRoot.visible && animatedModels.length) updateAnimatedModels(tsec); else animatedModelsLastT = null;
      localToMerc.elements[14] = -centreElev * frame.s0;
      this.camera.projectionMatrix.copy(_proj).multiply(localToMerc);
      let unforce = null;
      try {
        if (warming) { unforce = forceWorldVisible(warmMode); r.setScissorTest(true); r.setScissor(0, 0, 1, 1); }
        r.render(localScene, this.camera);
      } finally {
        if (warming) {
          r.setScissorTest(false); if (unforce) unforce();
          warmQueue.shift();
          if (warmQueue.length) map.triggerRepaint();
          else if (warmDone) { const done = warmDone; warmDone = null; done(); }
        }
      }
      worldDrawn = !warming;                                  // the stats string is built once a second, not every frame
    },
  };

  // ---- materials
  const noiseTexture = makeNoiseTexture();                 // fallback noise texture for animated water
  const smokeTexture = makeSmokeTexture();
  const makeSmokeMaterial = colour => new THREE.ShaderMaterial({
    vertexShader: SMOKE_VERT, fragmentShader: SMOKE_FRAG,
    transparent: true, depthWrite: false, depthTest: true,
    uniforms: { uTime: Uni.uTime, uSmoke: { value: smokeTexture },
      uSmokeColor: { value: new THREE.Color(colour) }, uSizeScale: { value: 1 }, uNightMix: Uni.uNightMix },
  });
  const smokeMaterial = makeSmokeMaterial(0xb8bdc1);
  const eventFireSmokeMaterial = makeSmokeMaterial(0x68645f);
  const eventMusketSmokeMaterial = makeSmokeMaterial(0xc8cdd0);
  let waterTexture = noiseTexture;
  if (waterBitmap) {
    waterTexture = new THREE.Texture(waterBitmap);
    waterTexture.wrapS = waterTexture.wrapT = THREE.RepeatWrapping;
    waterTexture.minFilter = THREE.LinearMipmapLinearFilter; waterTexture.magFilter = THREE.LinearFilter;
    waterTexture.generateMipmaps = true; waterTexture.flipY = false; waterTexture.needsUpdate = true;
    textureLog.water = WATER_FILE;
  } else textureLog.water = 'generated';
  const waterMaterial = new THREE.ShaderMaterial({
    vertexShader: WATER_VERT, fragmentShader: WATER_FRAG, side: THREE.DoubleSide,
    defines: QUALITY === 'high' ? {} : { WATER_CHEAP: '' },   // low/medium: no streak averaging
    uniforms: { uNoise: { value: waterTexture }, uScale: { value: WATER_TEXTURE_METRES }, uContrast: { value: WATER_RIPPLE_CONTRAST },
                uTime: Uni.uTime, uYear: Uni.uYear, uLift: Uni.uLift, uSeasonMix: Uni.uSeasonMix, uNightMix: Uni.uNightMix,
                uStrengthFrom: waterStrength, uStrengthTo: waterStrengthTarget,
                uColorFrom: { value: waterColour }, uColorTo: { value: waterColourTarget },
                uHiFrom: { value: waterHi }, uHiTo: { value: waterHiTarget },
                uLoFrom: { value: waterLo }, uLoTo: { value: waterLoTarget } },
  });
  const treeUniforms = (from, to) => ({ uYear: Uni.uYear, uLeafFrom: { value: from }, uLeafTo: { value: to },
    uSeasonMix: Uni.uSeasonMix, uNightMix: Uni.uNightMix, uTrunk: { value: trunkRGB } });
  const treeMaterials = [
    new THREE.ShaderMaterial({ vertexShader: TREE_VERT, fragmentShader: TREE_FRAG, uniforms: treeUniforms(leafBroad, leafBroadTarget) }),
    new THREE.ShaderMaterial({ vertexShader: TREE_VERT, fragmentShader: TREE_FRAG, uniforms: treeUniforms(leafConif, leafConifTarget), defines: { CONIFER: '' } }),
  ];
  const mistBounds = new THREE.Vector4(lbW, lbS, lbE, lbN);
  const mistMaterial = new THREE.ShaderMaterial({
    vertexShader: MIST_VERT, fragmentShader: MIST_FRAG, transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
    uniforms: { uTime: Uni.uTime, uColor: { value: new THREE.Vector3(...rgb('#f1f5f6')) }, uOpacity: { value: 0.42 },
      uNightMix: Uni.uNightMix, uBounds: { value: mistBounds } },
  });

  // ---- boats and birds (true-scale low-poly boats on three.js primitives; birds are one instanced mesh)
  // Day/night v1: adjust hemisphere (ambient) illumination only. The directional sun
  // remains unchanged for now, so this is a restrained night dimming rather than full darkness.
  const ambientLight = new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 1.5);
  const AMBIENT_DAY_INTENSITY = 1.5;
  const AMBIENT_NIGHT_INTENSITY = 0.28;
  // MapLibre draws the landscape independently of Three.js lights. A subtle cool overlay gives
  // its terrain/ground layers the matching night-time dimming while preserving their detail.
  const NIGHT_LANDSCAPE_OPACITY = 0.46;
  localScene.add(ambientLight);
  const sunLight = new THREE.DirectionalLight(0xffffff, 1.8);
  const SUN_DAY_INTENSITY = 1.8;
  const SUN_NIGHT_INTENSITY = 0.12; // lower the daylight key light so local lamp pools are visible at night
  sunLight.position.set(0, -100, 175);
  localScene.add(sunLight);                              // south-facing key light for GLB models and boats
  const lambert = hex => new THREE.MeshLambertMaterial({ color: hex, flatShading: true });
  const lambertCache = {}, colour = hex => (lambertCache[hex] ||= lambert(hex));
  const BM = { skin: colour('#d9a982'), wood: colour('#5e4129'), metal: colour('#dfe3e6'), inside: colour('#9a7b52'), seat: colour('#b08a5a'),
               insideMetal: colour('#8c9aa3'), seatMetal: colour('#c9ced1'),
               rod: colour('#2b2b2b'), paddle: colour('#2a2f36'), blade: colour('#c8c8c8'), helmet: colour('#f2c200') };
  const JACKETS = ['#2f6fb0', '#c0392b', '#e0a526', '#3d8b5a', '#7b4fa0', '#d9d9d9'], KAYAK_COLOURS = ['#e8501b', '#f2b705', '#1b7ae8', '#d11a2a', '#2a9d4a'];
  const part = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };
  const outline = pts => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const slab = (pts, depth) => new THREE.ExtrudeGeometry(outline(pts), { depth, bevelEnabled: false });
  const geo = {
    head: new THREE.IcosahedronGeometry(0.12, 0), seat: new THREE.BoxGeometry(0.3, 1.5, 0.05), anglerTorso: new THREE.BoxGeometry(0.3, 0.42, 0.5),
    hull: (() => { const g = slab([[2.6, 0], [1.6, 0.82], [-2.4, 0.85], [-2.4, -0.85], [1.6, -0.82]], 0.4); g.translate(0, 0, -0.12); return g; })(),
    floor: slab([[2.3, 0], [1.5, 0.68], [-2.25, 0.7], [-2.25, -0.7], [1.5, -0.68]], 0.02),
    rod: (() => { const g = new THREE.CylinderGeometry(0.01, 0.015, 2.8, 4); g.rotateZ(-Math.PI / 2); g.translate(1.4, 0, 0); return g; })(),
    kayak: (() => { const g = new THREE.CapsuleGeometry(0.28, 2.9, 2, 6); g.rotateZ(Math.PI / 2); g.scale(1, 1, 0.45); return g; })(),
    paddlerTorso: new THREE.BoxGeometry(0.26, 0.34, 0.45), helmet: (() => { const g = new THREE.IcosahedronGeometry(0.125, 0); g.scale(1, 1, 0.7); return g; })(),
    shaft: new THREE.CylinderGeometry(0.016, 0.016, 2.2, 5), blade: new THREE.BoxGeometry(0.2, 0.38, 0.012),
  };
  function makeFishingBoat(i) {                           // ~5.0 m x 1.7 m open boat with an angler and a rod
    const outer = new THREE.Group(), inner = new THREE.Group(); outer.add(inner);
    const hull = part(geo.hull, BM.metal), rod = new THREE.Group();
    rod.position.set(0.95, 0, 1.0); rod.add(part(geo.rod, BM.rod));
    const floor = part(geo.floor, BM.inside, 0, 0, 0.29), seats = [part(geo.seat, BM.seat, 0.7, 0, 0.5), part(geo.seat, BM.seat, -1.1, 0, 0.5)];
    inner.add(hull, floor, ...seats,
              part(geo.anglerTorso, colour(JACKETS[i % JACKETS.length]), 0.7, 0, 0.8), part(geo.head, BM.skin, 0.7, 0, 1.18), rod);
    return { outer, inner, hull, floor, seats, rod, kind: 'fishing' };
  }
  function makeKayak(i) {                                 // ~3.5 m x 0.56 m kayak with a paddler
    const outer = new THREE.Group(), inner = new THREE.Group(); outer.add(inner);
    const paddle = new THREE.Group();
    paddle.position.set(0.05, 0, 0.5); paddle.add(part(geo.shaft, BM.paddle), part(geo.blade, BM.blade, 0, 1.1, 0), part(geo.blade, BM.blade, 0, -1.1, 0));
    inner.add(part(geo.kayak, colour(KAYAK_COLOURS[i % KAYAK_COLOURS.length]), 0, 0, 0.12), part(geo.paddlerTorso, colour(JACKETS[(i + 2) % JACKETS.length]), -0.05, 0, 0.42),
              part(geo.head, BM.skin, -0.05, 0, 0.78), part(geo.helmet, BM.helmet, -0.05, 0, 0.84), paddle);
    return { outer, inner, paddle, kind: 'kayak' };
  }
  // positions the boats on the water surface (same height formula as the water mesh) and animates them
  function updateBoats(t) {
    const y = year();
    for (const b of boats) {
      const o = b.obj, present = y >= b.path.from && y <= b.path.to && (b.type !== 'kayak' || y >= KAYAK_FROM);
      const st = present ? boatState(b, t) : null;
      o.outer.visible = !!st;
      if (!st) continue;
      const z = tolerantHeight(heightAt, st.e, st.n, 0.7) + Uni.uLift.value + 0.03;
      o.outer.position.set(st.e, st.n, z + 0.03 * Math.sin(t * 1.7 + b.bob));
      o.outer.rotation.z = st.heading;
      o.inner.rotation.x = 0.035 * Math.sin(t * 1.1 + b.bob);                      // roll
      o.inner.rotation.y = 0.02 * Math.sin(t * 0.8 + b.bob * 2);                   // pitch
      if (o.kind === 'kayak') { o.paddle.rotation.x = 0.6 * Math.sin(t * 5 + b.bob); o.paddle.rotation.z = 0.25 * Math.cos(t * 5 + b.bob); }
      else {
        o.rod.rotation.y = -0.55 + 0.05 * Math.sin(t * 0.9 + b.bob);
        const modern = y >= BOAT_MODERN_FROM;                                       // tarred wood before, aluminium after
        o.hull.material = modern ? BM.metal : BM.wood; o.floor.material = modern ? BM.insideMetal : BM.inside;
        o.seats.forEach(m => { m.material = modern ? BM.seatMetal : BM.seat; });
      }
    }
  }
  const birdMaterial = new THREE.ShaderMaterial({ vertexShader: BIRD_VERT, fragmentShader: BIRD_FRAG, side: THREE.DoubleSide,
    uniforms: { uTime: Uni.uTime, uBirdScale: { value: BIRD_SCALE }, uNightMix: Uni.uNightMix } });

  // ---- seasons: four discrete ground states, independent of the historical year
  let currentSeason = 'summer', seasonInitialised = false, seasonTransitionTimer = null;
  const ROAD_SEASON_PALETTE = {
    spring: { track: '#777461', path: '#918b78', major: '#888372', minor: '#96907e' },
    summer: { track: '#787563', path: '#928b78', major: '#898371', minor: '#97917f' },
    autumn: { track: '#77715e', path: '#918773', major: '#88806b', minor: '#958b75' },
    winter: { track: '#747164', path: '#898473', major: '#827d70', minor: '#908a7c' },
  };
  const blendVector = (from, to, t) => from.clone().lerp(to, t);
  function startSeasonBlend(season, duration = 650) {
    const oldMix = Uni.uSeasonMix.value;
    const targetTrees = TREE_PALETTES[season];
    const targetWater = WATER_SEASONS[season];
    for (let i = 0; i < 4; i++) {
      const broad = rgb(targetTrees.broadleaf[i] || targetTrees.broadleaf[0]);
      const conif = rgb(targetTrees.conifer[i] || targetTrees.conifer[0]);
      if (!seasonInitialised) {
        leafBroad[i].set(...broad); leafConif[i].set(...conif);
      } else {
        leafBroad[i].copy(blendVector(leafBroad[i], leafBroadTarget[i], oldMix));
        leafConif[i].copy(blendVector(leafConif[i], leafConifTarget[i], oldMix));
      }
      leafBroadTarget[i].set(...broad); leafConifTarget[i].set(...conif);
    }
    const targetWaterColour = new THREE.Vector3(...rgb(targetWater.water));
    const targetWaterHi = new THREE.Vector3(...rgb(targetWater.surface));
    const targetWaterLo = new THREE.Vector3(...rgb(targetWater.bed));
    if (!seasonInitialised) {
      waterColour.copy(targetWaterColour); waterHi.copy(targetWaterHi); waterLo.copy(targetWaterLo);
      waterStrength.value = targetWater.ripple * 2;
    } else {
      waterColour.copy(blendVector(waterColour, waterColourTarget, oldMix));
      waterHi.copy(blendVector(waterHi, waterHiTarget, oldMix));
      waterLo.copy(blendVector(waterLo, waterLoTarget, oldMix));
      waterStrength.value += (waterStrengthTarget.value - waterStrength.value) * oldMix;
    }
    waterColourTarget.copy(targetWaterColour); waterHiTarget.copy(targetWaterHi); waterLoTarget.copy(targetWaterLo);
    waterStrengthTarget.value = targetWater.ripple * 2;

    clearInterval(seasonTransitionTimer);
    if (!seasonInitialised) {
      Uni.uSeasonMix.value = 1;
      seasonInitialised = true;
      return;
    }
    Uni.uSeasonMix.value = 0;
    const started = performance.now();
    seasonTransitionTimer = setInterval(() => {
      const t = Math.min(1, (performance.now() - started) / duration);
      Uni.uSeasonMix.value = t * t * (3 - 2 * t);
      map.triggerRepaint();
      if (t >= 1) { clearInterval(seasonTransitionTimer); seasonTransitionTimer = null; }
    }, 16);
    map.triggerRepaint();
  }

  // Snow on roofs: the shared building materials fade towards white on upward-facing surfaces while uSnow rises.
  let snowTimer = null;
  function setSnow(on, duration = 1800) {
    const target = on && $('snowVis').checked ? 1 : 0, from = Uni.uSnow.value, started = performance.now();
    clearInterval(snowTimer); snowTimer = null;
    if (from === target) return;
    snowTimer = setInterval(() => {
      const t = Math.min(1, (performance.now() - started) / duration);
      Uni.uSnow.value = from + (target - from) * t * t * (3 - 2 * t);
      map.triggerRepaint();
      if (t >= 1) { clearInterval(snowTimer); snowTimer = null; }
    }, 33);
  }

  // Ground colours fade with MapLibre paint transitions when a season change is meant to be gradual (blendMs > 0).
  // Fill patterns cannot cross-fade, so on a gradual change they swap half-way, when the colours are between seasons.
  let seasonPaintMs = 0, seasonPatternTimer = null, seasonTransitionReset = null;
  const seasonTransitionLayers = new Set();
  function seasonPaint(id, prop, value) {
    if (!map.getLayer(id)) return;
    if (seasonPaintMs > 0) { map.setPaintProperty(id, `${prop}-transition`, { duration: seasonPaintMs, delay: 0 }); seasonTransitionLayers.add(`${id}|${prop}`); }
    map.setPaintProperty(id, prop, value);
  }
  function seasonPatterns(fn) {
    clearTimeout(seasonPatternTimer); seasonPatternTimer = null;
    if (seasonPaintMs > 0) seasonPatternTimer = setTimeout(() => { seasonPatternTimer = null; fn(); map.triggerRepaint(); }, seasonPaintMs / 2);
    else fn();
  }
  function resetSeasonTransitions() {
    // Put the colour transitions back to normal, so later colour changes (night mode, the year, a quick season pick) stay quick.
    clearTimeout(seasonTransitionReset); seasonTransitionReset = null;
    for (const key of seasonTransitionLayers) { const [id, prop] = key.split('|'); if (map.getLayer(id)) map.setPaintProperty(id, `${prop}-transition`, { duration: 300, delay: 0 }); }
    seasonTransitionLayers.clear();
  }
  function scheduleSeasonTransitionReset(ms) {
    clearTimeout(seasonTransitionReset);
    seasonTransitionReset = setTimeout(resetSeasonTransitions, ms + 200);
  }

  function applySeason(season, blendMs = 0) {
    seasonPaintMs = map.isStyleLoaded() ? blendMs : 0;
    if (!seasonPaintMs && seasonTransitionLayers.size) resetSeasonTransitions();
    currentSeason = resolveSeason(season);
    const w = WATER_SEASONS[currentSeason];
    const greenTint = GREEN_TINT[currentSeason];
    const forestPalette = FOREST_FLOOR[currentSeason];
    const roadPalette = ROAD_SEASON_PALETTE[currentSeason];
    startSeasonBlend(currentSeason, blendMs || 650);

    seasonPaint('base-water', 'fill-color', w.water);
    const line = mixHex(w.water, w.bed, 0.25);
    for (const id of ['base-stream', 'base-river']) seasonPaint(id, 'line-color', line);
    seasonPaint('bg', 'background-color', greenTint);
    seasonPaint(VERGE_LAYER.id, 'line-color', vergeColour(currentSeason));
    setSnow(currentSeason === 'winter', blendMs || 1800);
    seasonPaint('base-green', 'fill-color', greenColourFromTint(greenTint));
    applyFieldLook();
    seasonPaint('road-areas-base', 'fill-color',
      ['case', ROAD_RAIL, '#77736b', ROAD_TRACK, roadPalette.track, ROAD_PATH, roadPalette.path,
        ['==', ['get', 'cls'], 'major'], roadPalette.major, roadPalette.minor]);
    seasonPaint('forest-floor', 'fill-color',
      ['match', ['get','tree_type'], 'conifer', forestPalette.conifer, 'broadleaf', forestPalette.broadleaf, forestPalette.mixed]);

    // Apply texture IDs whenever the style is ready, including when a season changed before map load.
    const patternSeason = currentSeason;
    seasonPatterns(() => {
      if (currentSeason !== patternSeason) return;
      for (const [id, kind] of [['grass-texture', 'grass'], ['bg-grass-texture', 'grass'], ['forest-litter', 'litter'], ['forest-needles', 'needles']])
        if (map.getLayer(id)) map.setPaintProperty(id, 'fill-pattern', `tex:${kind}:${patternSeason}`);
      const roadPatterns = [
        ['road-areas-track-texture', 'mud'], ['road-areas-old-road-texture', 'earth'],
        ['road-areas-cobble-texture', 'cobble'], ['road-areas-asphalt-texture', 'asphalt'],
        ['road-areas-rail-texture', 'ballast'],
      ];
      for (const [id, kind] of roadPatterns) if (map.getLayer(id)) map.setPaintProperty(id, 'fill-pattern', `road:${kind}:${patternSeason}`);
    });
    if (seasonPaintMs > 0) scheduleSeasonTransitionReset(seasonPaintMs);
    seasonPaintMs = 0;
    $('seasonResolved').textContent = `(${currentSeason})`;
    updateFarmLifeVisibility();
    map.triggerRepaint();
  }

  async function selectSeason(season, blendMs = 0) {
    await ensureGroundTextures(map, season);
    applySeason(season, blendMs);
    updateStatus();
  }
  $('season').addEventListener('change', e => selectSeason(e.target.value));
  const SEASON_ORDER = ['spring', 'summer', 'autumn', 'winter'];
  let lastManualSeasonAt = 0;
  $('season').addEventListener('change', () => { lastManualSeasonAt = performance.now(); });
  applySeason(season0);
  // ---- build water, trees and mist once the terrain heights are known
  const sceneParts = { mist: null };
  async function buildSceneContent() {
    await ensureTerrainReady();
    await tick();

    // water surface
    statusEl.textContent = 'Building water…';
    const waterFeatures = base.features.filter(f => f.properties?.kind === 'water' || f.properties?.kind === 'waterway');
    const w = waterFeatures.length ? buildWater(waterFeatures, { frame, box: DRAW_AREA, heightAt, triangulate,
      maxEdge: TIER.waterMaxEdge, speed: FLOW_SPEED, reverse: FLOW_REVERSE }) : null;
    if (w) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(w.position, 3));
      g.setAttribute('aFlow', new THREE.BufferAttribute(w.flow, 2));
      g.setAttribute('aYears', new THREE.BufferAttribute(w.years, 2));
      g.setIndex(new THREE.BufferAttribute(w.index, 1));
      const mesh = new THREE.Mesh(g, waterMaterial);
      mesh.frustumCulled = false;
      waterGroup.add(mesh);
      stats.waterTris = w.triangleCount;
    }
    await tick();

    // Road and track surfaces are now buffered GeoJSON polygons rendered by MapLibre.
    // Keep the original centreline features only for tree-clearance corridors.
    const transportFeatures = [...roads.features.filter(f => !notRail(f)), ...roadCentres.features].filter(f => transportClass(f.properties || {}));
    await tick();

    // trees: three prebuilt geometry LODs share exactly the same per-tree instance data.
    // The far and medium meshes use fewer triangles; the original geometry remains the close-up LOD.
    const borderTreeLines = borders.features.filter(f => ['LineString', 'MultiLineString'].includes(f.geometry?.type) && treeBoxTicked(f.properties?.trees));
    if (forests.features.length || borderTreeLines.length) {
      statusEl.textContent = 'Planting trees…'; Loader.set('scene', 0.3, 'Planting trees…');
      // The tree cap grows with the area drawn, so planting the mist strip does not thin the woods inside the area.
      const trees = generateTrees(forests, DRAW_AREA, { maxTrees: Math.round(TIER.maxTrees * DRAW_RATIO), undatedFrom: FOREST_UNDATED_FROM ?? -99999,
        clearance: combineClearances(
          transportFeatures.length ? makeCorridors(transportFeatures, DRAW_AREA) : null,
          CLEAR_TREES_FOR_BUILDINGS && master?.features.length ? makeBuildingClearance(master.features, DRAW_AREA, BUILDING_TREE_MARGIN_M) : null),
        lines: { type: 'FeatureCollection', features: borderTreeLines }, lineDensity: BORDER_TREE_DENSITY, lineHeight: BORDER_TREE_HEIGHT, lineSpreadM: BORDER_TREE_SPREAD_M,
        edgeFade: 0 });
      const loc = localiseTrees(trees, frame, heightAt);

      const meshesByLod = [buildTreeMeshes(0), buildTreeMeshes(1), buildTreeMeshes(2)];
      const sharedByLod = meshesByLod.map(meshes => [meshes.broadleaf, meshes.conifer].map(m => ({
        position: new THREE.BufferAttribute(m.position, 3),
        normal: new THREE.BufferAttribute(m.normal, 3),
        part: new THREE.BufferAttribute(m.part, 1)
      })));

      const CELL = 300, cells = new Map();
      for (let i = 0; i < trees.count; i++) {
        const key = Math.floor((loc.e[i] - lbW) / CELL) * 1000 + Math.floor((loc.n[i] - lbS) / CELL);
        let c = cells.get(key);
        if (!c) cells.set(key, c = [[], []]);
        c[trees.kind[i]].push(i);
      }

      let logicalChunks = 0;
      for (const lists of cells.values()) for (const kind of [0, 1]) {
        if (!lists[kind].length) continue;
        const pk = packTreeChunk(trees, loc, lists[kind], kind);

        // These per-instance BufferAttributes are deliberately shared by all three LOD geometries.
        // Three.js therefore uploads each tree's placement/date/colour data only once.
        const instanceAttributes = {
          aA: new THREE.InstancedBufferAttribute(pk.A, 4),
          aB: new THREE.InstancedBufferAttribute(pk.B, 4),
          aC: new THREE.InstancedBufferAttribute(pk.C, 4),
          aD: new THREE.InstancedBufferAttribute(pk.D, 4)
        };
        const [x0, y0c, z0, x1, y1, z1] = pk.bounds;
        const bounds = new THREE.Sphere(
          new THREE.Vector3((x0 + x1) / 2, (y0c + y1) / 2, (z0 + z1) / 2),
          Math.hypot(x1 - x0, y1 - y0c, z1 - z0) / 2 + 1
        );

        for (let lod = 0; lod < 3; lod++) {
          const g = new THREE.InstancedBufferGeometry();
          const shared = sharedByLod[lod][kind];
          g.setAttribute('position', shared.position);
          g.setAttribute('normal', shared.normal);
          g.setAttribute('aPart', shared.part);
          for (const [name, attr] of Object.entries(instanceAttributes)) g.setAttribute(name, attr);
          g.instanceCount = pk.count;
          g.boundingSphere = bounds;
          treeLodGroups[lod].add(new THREE.Mesh(g, treeMaterials[kind]));
        }
        logicalChunks++;
      }

      stats.treeChunks = logicalChunks;
      Object.assign(stats, { trees: trees.count, treeCandidates: trees.candidates, thin: trees.thin });
      updateTreeLod(map.getZoom());
    }
    await tick();

    // boats on the river, and birds overhead
    const waterTest = makeWaterTest(waterFeatures, frame, AREA);
    boats = planBoats({ paths: riverPaths(waterFeatures, { frame, box: AREA, reverse: FLOW_REVERSE }), count: TIER.boats, waterTest });
    boats.forEach((b, i) => { b.obj = b.type === 'kayak' ? makeKayak(i) : makeFishingBoat(i); b.obj.outer.visible = false; boatGroup.add(b.obj.outer); });
    stats.boats = boats.length;
    const bm = buildBirdMesh(), flock = planBirds({ bounds: LOCAL_BOX, heightAt, count: TIER.birds });
    if (flock.count) {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(bm.position, 3));
      g.setAttribute('aWing', new THREE.BufferAttribute(bm.wing, 1));
      for (const [k, a] of [['aA', flock.A], ['aB', flock.B], ['aC', flock.C], ['aD', flock.D], ['aE', flock.E]]) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, 4));
      g.instanceCount = flock.count;
      const mesh = new THREE.Mesh(g, birdMaterial);
      mesh.frustumCulled = false;
      birdGroup.add(mesh);
      stats.birds = flock.count;
    }
    await tick();

    Loader.set('scene', 0.9, 'Adding mist, boats, birds and farm life…');
    rebuildMist();
    await buildFarmLife();
    stats.built = true;
    updateStatus();
    syncAnim();
    map.triggerRepaint();
  }

  function rebuildMist() {
    if (sceneParts.mist) {
      mistGroup.remove(sceneParts.mist);
      sceneParts.mist.geometry.dispose();
      sceneParts.mist = null;
    }
    stats.mistPuffs = 0;
    const m = hf && planMist({ bounds: LOCAL_BOX, heightAt, minElevation: Number($('mistHeight').value), maxPuffs: TIER.mistPuffs });
    if (m) {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      for (const [name, arr] of [['aP', m.P], ['aS', m.S], ['aV', m.V]]) g.setAttribute(name, new THREE.InstancedBufferAttribute(arr, 4));
      g.instanceCount = m.count;
      const mesh = new THREE.Mesh(g, mistMaterial);
      mesh.frustumCulled = false;
      mesh.renderOrder = 10;
      mistGroup.add(mesh);
      sceneParts.mist = mesh;
      stats.mistPuffs = m.count;
    }
    syncAnim();
    map.triggerRepaint();
  }

  // ---- animation: repaint at a low fixed rate only while something animated is on screen
  let animTimer = 0, animFps = 0, animTarget = TIER.animFps;
  // After a spell with no input the water/life/train animation drops to a low rate (it snaps back on the next input).
  const IDLE_ANIM_FPS = 8, IDLE_THROTTLE_MS = 25000;
  let idleCap = Infinity, throttleTimer = null;
  const waterShown = () => waterOn && waterGroup.children.length > 0 && map.getZoom() >= TIER.waterMinZoom;
  const lifeShown = () => map.getZoom() >= TIER.lifeMinZoom && ((boatsOn && boatGroup.children.length > 0) || (birdsOn && birdGroup.children.length > 0));
  const smokeShown = () => smokeOn && map.getZoom() >= TIER.modelMinZoom
    && ((buildingModelsVisible && activeSmokeEmitters > 0) || activeEventSmokeEmitters > 0);
  const trainsShown = () => trainTrafficOn && trainAnimationNeeded() && map.getZoom() >= TRAIN_MIN_ZOOM;
  const farmLifeShown = () => farmLifeOn && farmLifeActiveCount > 0 && map.getZoom() >= FARM_LIFE_MIN_ZOOM;
  function wantedFps() {
    if (document.hidden) return 0;
    if (waterShown() || lifeShown() || trainsShown() || trafficShown() || farmLifeShown()) return Math.min(animTarget, idleCap);
    // Slow mechanical motion (windmill sails at a few rpm) reads smoothly below the full frame rate.
    if (animatedModelsShown()) return Math.min(animTarget, MODEL_ANIM_FPS, idleCap);
    if (smokeShown()) return Math.min(animTarget, SMOKE_FPS, idleCap);
    return mistOn && sceneParts.mist ? MIST_FPS : 0;
  }
  function syncAnim() {
    const fps = wantedFps();
    if (fps === animFps) return;
    animFps = fps;
    clearInterval(animTimer); animTimer = 0;
    if (fps) animTimer = setInterval(() => map.triggerRepaint(), 1000 / fps);
  }
  document.addEventListener('visibilitychange', () => {
    trainLastUpdate = null;              // pause train motion while the tab is hidden
    syncAnim();
  });
  map.on('zoomend', () => {
    syncEventSmokeVisibility();
    syncAnim();
    syncBuildingFootprints();
    ensureRailwayModels();
    ensureRoadBridgeModels();
    ensureBorderModels();
    ensureLamps();
    ensureTrainTraffic();
  });

  const TRAIN_RAILHEAD_Z = TRAIN_RAILHEAD_HEIGHT;
  const TRAIN_ASSET_REVISION = 'historical-fleet-v20-station-dwell-20261119';
  const TRAIN_MAX_MOVING = 2;
  const TRAIN_MAX_PARKED = 2;
  const TRAIN_END_CLEARANCE = 5.0;
  const TRAIN_BRAKE_DECEL = 0.48; // m/s²; gentle approach to stations and route ends
  const TRAIN_STATION_STOP_RADIUS = 115; // metres from mapped rail centreline
  const TRAIN_STATION_DWELL_MIN = 10;
  const TRAIN_STATION_DWELL_MAX = 18;
  // Dunkeld & Birnam station passenger access / platform reference point.
  // This is deliberately a proximity target, projected onto the actual rail route.
  const TRAIN_STATIONS = [{ name: 'Dunkeld & Birnam', lon: -3.578399, lat: 56.557057, from: 1856, to: 99999 }];
  const TRAIN_MIN_SPEED = 7.0, TRAIN_MAX_SPEED = 11.5;
  const TRAIN_WHEEL_RADIUS = { leading: 0.43, driving: 0.72, tender: 0.43, coach: 0.39, diesel: 0.50, bogie: 0.43 };
  const trainRandom = (a, b) => a + Math.random() * (b - a);

  // Date bands deliberately describe representative local rolling stock, not a claim that
  // one exact locomotive worked every train. The 1856 band predates the Highland Railway:
  // Dunkeld was first served by the Perth & Dunkeld Railway / Scottish Midland Junction.
  function trainFleetForYear(y) {
    if (y < 1863) return {
      id: 'early-scottish-victorian', locomotive: 'models/trains/smjr_early_2-4-0.glb',
      coaches: 'models/trains/victorian_4wheel_coach.glb', coachCount: 2,
      coachLength: 8.6, locoFrontExtent: 4.1, locoRearExtent: 6.0,
      coachGap: 0.75, speedMin: 6.5, speedMax: 9.0,
    };
    if (y < 1892) return {
      id: 'early-highland-steam', locomotive: 'models/trains/highland_steam_4-4-0.glb',
      coaches: 'models/trains/highland_chariot_6wheel_coach.glb', coachCount: 2,
      coachLength: 10.4, locoFrontExtent: 5.8, locoRearExtent: 6.9,
      coachGap: 0.9, speedMin: 7.0, speedMax: 10.0,
    };
    if (y < 1923) return {
      id: 'highland-strath', locomotive: 'models/trains/highland_strath_4-4-0.glb',
      coaches: 'models/trains/highland_chariot_6wheel_coach.glb', coachCount: 3,
      coachLength: 10.4, locoFrontExtent: 4.1, locoRearExtent: 6.4,
      coachGap: 0.9, speedMin: 8.0, speedMax: 11.0,
    };
    if (y < 1934) return {
      id: 'lms-inherited-highland', locomotive: 'models/trains/lms_ex_highland_4-4-0.glb',
      coaches: 'models/trains/lms_crimson_coach.glb', coachCount: 3,
      coachLength: 17.3, locoFrontExtent: 4.1, locoRearExtent: 6.4,
      coachGap: 1.0, speedMin: 8.0, speedMax: 11.0,
    };
    if (y < 1948) return {
      id: 'lms-black-five', locomotive: 'models/trains/lms_black_five_4-6-0.glb',
      coaches: 'models/trains/lms_crimson_coach.glb', coachCount: 3,
      coachLength: 17.3, locoFrontExtent: 4.2, locoRearExtent: 6.7,
      coachGap: 1.0, speedMin: 9.0, speedMax: 12.0,
    };
    if (y < 1951) return {
      id: 'early-br-steam', locomotive: 'models/trains/br_black_five_4-6-0.glb',
      coaches: 'models/trains/lms_crimson_coach.glb', coachCount: 3,
      coachLength: 17.3, locoFrontExtent: 4.2, locoRearExtent: 6.7,
      coachGap: 1.0, speedMin: 9.0, speedMax: 12.0,
    };
    if (y < 1956) return {
      id: 'br-steam-early-mk1', locomotive: 'models/trains/br_black_five_4-6-0.glb',
      coaches: 'models/trains/br_mk1_crimson_cream_coach.glb', coachCount: 3,
      coachLength: 17.3, locoFrontExtent: 4.2, locoRearExtent: 6.7,
      coachGap: 1.0, speedMin: 9.0, speedMax: 12.0,
    };
    if (y < 1967) return {
      id: 'br-steam-maroon', locomotive: 'models/trains/br_black_five_4-6-0.glb',
      coaches: 'models/trains/br_mk1_maroon_coach.glb', coachCount: 3,
      coachLength: 17.3, locoFrontExtent: 4.2, locoRearExtent: 6.7,
      coachGap: 1.0, speedMin: 9.0, speedMax: 12.0,
    };
    if (y < 1990) return {
      id: 'br-class-24', locomotive: 'models/trains/br_class24_blue.glb',
      coaches: 'models/trains/br_mk1_blue_grey_coach.glb', coachCount: 3,
      coachLength: 17.3, locoFrontExtent: 6.9, locoRearExtent: 6.9,
      coachGap: 1.0, speedMin: 10.0, speedMax: 13.0,
    };
    return {
      id: 'scotrail-class-158', locomotive: 'models/trains/scotrail_class158_2car.glb',
      coaches: null, coachCount: 0, coachLength: 0,
      locoFrontExtent: 22.8, locoRearExtent: 22.8,
      coachGap: 0, speedMin: 12.0, speedMax: 16.0,
    };
  }

  function trainModelUrl(modelPath) {
    const url = new URL(modelPath, BASE);
    url.searchParams.set('assetrev', TRAIN_ASSET_REVISION);
    return url.href;
  }
  async function ensureTrainTemplate(modelPath) {
    if (trainTemplateCache.has(modelPath)) return trainTemplateCache.get(modelPath);
    const promise = (async () => {
      await ensureTerrainReady();
      gltfLoaderPromise ||= (async () => {
        const [{ GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }] = await Promise.all([
          import('three/addons/loaders/GLTFLoader.js'),
          import('three/addons/loaders/DRACOLoader.js'),
          import('three/addons/libs/meshopt_decoder.module.js'),
        ]);
        return new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO_PATH)).setMeshoptDecoder(MeshoptDecoder);
      })();
      const loader = await gltfLoaderPromise;
      const gltf = await loader.loadAsync(trainModelUrl(modelPath));
      const template = gltf.scene;
      template.name = modelPath.split('/').pop().replace(/\.glb$/i, '') + '-template';
      return template;
    })().catch(err => {
      trainAssetFailures.set(modelPath, err?.message || String(err));
      trainTemplateCache.delete(modelPath);
      console.warn(`Train model failed to load (${modelPath}):`, err);
      throw err;
    });
    trainTemplateCache.set(modelPath, promise);
    return promise;
  }
  // Enumerate one representative year from every fleet era, then deduplicate the
  // locomotive and coach paths. This lets timeline changes reuse already-loaded GLBs.
  const TRAIN_MODEL_SAMPLE_YEARS = [1200, 1863, 1892, 1923, 1934, 1948, 1951, 1956, 1967, 1990];
  const TRAIN_MODEL_PATHS = [...new Set(TRAIN_MODEL_SAMPLE_YEARS.flatMap(y => {
    const fleet = trainFleetForYear(y);
    return [fleet.locomotive, fleet.coaches].filter(Boolean);
  }))];

  async function preloadTrainModels() {
    let next = 0;
    trainModelsPending = TRAIN_MODEL_PATHS.length;
    const worker = async () => {
      while (next < TRAIN_MODEL_PATHS.length) {
        const path = TRAIN_MODEL_PATHS[next++];
        try { await ensureTrainTemplate(path); }
        catch (_) { /* Individual train asset failures are recorded by ensureTrainTemplate. */ }
        finally { trainModelsPending--; }
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, TRAIN_MODEL_PATHS.length) }, worker));
  }
  function collectTrainWheels(root) {
    const wheels = [];
    root.traverse(node => {
      const match = /^wheel_(leading|driving|tender|coach|diesel|bogie)_/.exec(node.name || '');
      if (!match) return;
      wheels.push({ object: node, radius: TRAIN_WHEEL_RADIUS[match[1]] || 0.43, baseRotation: node.rotation.x });
    });
    return wheels;
  }
  function trainRearExtent(config) {
    if (!config.coachCount) return config.locoRearExtent;
    const firstOffset = config.locoRearExtent + config.coachLength / 2 + config.coachGap;
    return firstOffset + (config.coachCount - 1) * (config.coachLength + config.coachGap) + config.coachLength / 2;
  }
  function trainCoachOffsets(config) {
    const offsets = [];
    let offset = config.locoRearExtent + config.coachLength / 2 + config.coachGap;
    for (let i = 0; i < config.coachCount; i++) {
      offsets.push(offset);
      offset += config.coachLength + config.coachGap;
    }
    return offsets;
  }
  function movingTrainCount() { return activeTrains.filter(t => t.state === 'moving' || t.state === 'departing').length; }
  function dwellingTrainCount() { return activeTrains.filter(t => t.state === 'dwelling').length; }
  function trainAnimationNeeded() { return activeTrains.some(t => t.state !== 'parked'); }
  function parkedTrainCount() { return activeTrains.filter(t => t.state === 'parked').length; }
  function canSpawnTrain() { return movingTrainCount() < TRAIN_MAX_MOVING && parkedTrainCount() < TRAIN_MAX_PARKED && activeTrains.length < TRAIN_MAX_MOVING + TRAIN_MAX_PARKED; }
  function orientedTrainSegment(seg, nodeId) {
    const forward = seg.startNode === nodeId;
    const points = forward ? seg.points : seg.points.slice().reverse();
    const dx = points[1][0] - points[0][0], dy = points[1][1] - points[0][1];
    const length = Math.hypot(dx, dy) || 1;
    return { seg, points, direction: [dx / length, dy / length], nextNode: forward ? seg.endNode : seg.startNode };
  }
  function chooseStraightContinuation(options, nodeId, incomingDirection) {
    const candidates = options.map(seg => orientedTrainSegment(seg, nodeId));
    for (const item of candidates)
      item.alignment = item.direction[0] * incomingDirection[0] + item.direction[1] * incomingDirection[1];
    // A real train follows the least-curved continuation. Reject a near-reversal instead
    // of selecting a random adjacent way and sending the consist back along itself.
    const forwardish = candidates.filter(item => item.alignment > -0.75);
    if (!forwardish.length) return null;
    forwardish.sort((a, b) => b.alignment - a.alignment);
    const best = forwardish[0].alignment;
    const nearBest = forwardish.filter(item => item.alignment >= best - 0.08);
    return nearBest[Math.floor(Math.random() * nearBest.length)];
  }
  function buildRandomTrainRoute(selectedYear) {
    const active = trainRailSegments.filter(seg => seg.from <= selectedYear && selectedYear <= seg.to);
    if (!active.length) return null;
    const activeSet = new Set(active.map(seg => seg.id));
    const weightedPick = list => {
      let total = 0; for (const item of list) total += Math.max(1, item.length);
      let r = Math.random() * total;
      for (const item of list) { r -= Math.max(1, item.length); if (r <= 0) return item; }
      return list[list.length - 1];
    };
    for (let attempt = 0; attempt < 14; attempt++) {
      const seed = weightedPick(active);
      const reverseSeed = Math.random() < 0.5;
      const points = reverseSeed ? seed.points.slice().reverse().map(p => p.slice()) : seed.points.map(p => p.slice());
      const used = new Set([seed.id]);
      const bridgeRanges = [];
      if (seed.bridge) bridgeRanges.push({
        startDistance: 0, endDistance: seed.length,
        startPoint: points[0].slice(), endPoint: points.at(-1).slice(),
      });
      let routeLength = seed.length;
      let currentNode = reverseSeed ? seed.startNode : seed.endNode;
      let from = seed.from, to = seed.to, guard = 0;
      let incoming = [points.at(-1)[0] - points.at(-2)[0], points.at(-1)[1] - points.at(-2)[1]];
      const incomingLength = Math.hypot(incoming[0], incoming[1]) || 1;
      incoming = [incoming[0] / incomingLength, incoming[1] / incomingLength];
      while (routeLength < TRAIN_ROUTE_MAX_LENGTH && used.size < TRAIN_MAX_ROUTE_SEGMENTS && guard++ < TRAIN_MAX_ROUTE_SEGMENTS) {
        const options = trainRailNodes[currentNode].edges
          .filter(id => activeSet.has(id) && !used.has(id))
          .map(id => trainRailSegments[id]);
        if (!options.length) break;
        const next = chooseStraightContinuation(options, currentNode, incoming);
        if (!next) break;
        const continuation = next.points;
        if (next.seg.bridge) bridgeRanges.push({
          startDistance: routeLength, endDistance: routeLength + next.seg.length,
          startPoint: continuation[0].slice(), endPoint: continuation.at(-1).slice(),
        });
        for (let i = 1; i < continuation.length; i++) points.push(continuation[i].slice());
        routeLength += next.seg.length;
        currentNode = next.nextNode;
        used.add(next.seg.id);
        from = Math.max(from, next.seg.from); to = Math.min(to, next.seg.to);
        incoming = next.direction;
      }
      const cumulative = trainPathCumulative(points), length = cumulative.at(-1);
      if (length >= 120 && from <= selectedYear && selectedYear <= to)
        return { points, cumulative, length, from, to, segments: [...used], bridgeRanges };
    }
    // Fall back to the longest active way only if a coherent connected path cannot be built.
    const longest = active.reduce((best, seg) => !best || seg.length > best.length ? seg : best, null);
    if (longest && longest.length >= 120) {
      const reverse = Math.random() < 0.5;
      const points = reverse ? longest.points.slice().reverse().map(p => p.slice()) : longest.points.map(p => p.slice());
      const cumulative = trainPathCumulative(points);
      const bridgeRanges = longest.bridge ? [{
        startDistance: 0, endDistance: cumulative.at(-1),
        startPoint: points[0].slice(), endPoint: points.at(-1).slice(),
      }] : [];
      return { points, cumulative, length: cumulative.at(-1), from: longest.from, to: longest.to,
        segments: [longest.id], bridgeRanges };
    }
    return null;
  }
  function nearestTrainRouteDistance(route, target) {
    let best = null;
    for (let i = 0; i < route.points.length - 1; i++) {
      const a = route.points[i], b = route.points[i + 1];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const length2 = dx * dx + dy * dy;
      if (length2 < 1e-8) continue;
      const t = Math.max(0, Math.min(1, ((target[0] - a[0]) * dx + (target[1] - a[1]) * dy) / length2));
      const px = a[0] + dx * t, py = a[1] + dy * t;
      const distance = Math.hypot(target[0] - px, target[1] - py);
      if (!best || distance < best.offset) {
        const along = route.cumulative[i] + Math.sqrt(length2) * t;
        best = { offset: distance, distance: along };
      }
    }
    return best;
  }
  function findTrainStationStop(route, config, progress) {
    for (const station of TRAIN_STATIONS) {
      if (year() < station.from || year() > station.to) continue;
      const target = frame.toLocal(station.lon, station.lat);
      const nearest = nearestTrainRouteDistance(route, target);
      if (!nearest || nearest.offset > TRAIN_STATION_STOP_RADIUS) continue;
      // Stop the locomotive around the platform centre; only stop if the station
      // is genuinely ahead and there is enough route left to approach it safely.
      const stopAt = nearest.distance;
      if (stopAt > progress + 140 && stopAt < route.length - config.locoFrontExtent - 120)
        return { name: station.name, distance: stopAt };
    }
    return null;
  }
  function sampleTrainRoute(route, distance) {
    // Extrapolate a few metres beyond either endpoint so the whole locomotive
    // clears the route before disappearing instead of popping with its tender on track.
    const d = Number(distance);
    let lo = 0, hi = route.points.length - 1;
    if (d >= route.length) lo = route.points.length - 2;
    else if (d > 0) {
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (route.cumulative[mid] <= d) lo = mid; else hi = mid;
      }
    }
    const span = Math.max(1e-6, route.cumulative[lo + 1] - route.cumulative[lo]);
    const t = (d - route.cumulative[lo]) / span;
    return [
      route.points[lo][0] + (route.points[lo + 1][0] - route.points[lo][0]) * t,
      route.points[lo][1] + (route.points[lo + 1][1] - route.points[lo][1]) * t,
    ];
  }
  function trainPoint3(route, distance) {
    const [e, n] = sampleTrainRoute(route, distance);
    let ground = Number(heightAt(e, n));
    // Bridges are not draped over the LiDAR surface beneath them. Interpolate
    // their rail-base elevation between the terrain heights at the two bridge
    // ends, which keeps the locomotive on the bridge deck across rivers/valleys.
    for (const span of route.bridgeRanges || []) {
      if (distance < span.startDistance - 0.01 || distance > span.endDistance + 0.01) continue;
      const spanLength = Math.max(0.01, span.endDistance - span.startDistance);
      const t = Math.max(0, Math.min(1, (distance - span.startDistance) / spanLength));
      const startGround = Number(heightAt(span.startPoint[0], span.startPoint[1]));
      const endGround = Number(heightAt(span.endPoint[0], span.endPoint[1]));
      if (Number.isFinite(startGround) && Number.isFinite(endGround))
        ground = startGround + (endGround - startGround) * t;
      break;
    }
    return new THREE.Vector3(e, n, (Number.isFinite(ground) ? ground : 0) + TRAIN_RAILHEAD_Z);
  }
  function applyTrainVehiclePose(root, route, distance) {
    const position = trainPoint3(route, distance);
    const before = trainPoint3(route, distance - 1.5);
    const after = trainPoint3(route, distance + 1.5);
    const forward = after.sub(before).normalize();
    if (forward.lengthSq() < 1e-8) forward.set(0, 1, 0);
    const worldUp = new THREE.Vector3(0, 0, 1);
    const across = new THREE.Vector3().crossVectors(worldUp, forward).normalize();
    if (across.lengthSq() < 1e-8) across.set(1, 0, 0);
    const up = new THREE.Vector3().crossVectors(forward, across).normalize();
    const basis = new THREE.Matrix4().makeBasis(across, up, forward);
    root.position.copy(position);
    root.quaternion.setFromRotationMatrix(basis);
  }
  function removeActiveTrain(index) {
    const train = activeTrains[index];
    if (!train) return;
    trainGroup.remove(train.root);
    for (const coach of train.coaches || []) trainGroup.remove(coach.root);
    activeTrains.splice(index, 1);
  }
  function routeEndInView(route, view) {
    const end = frame.toLonLat(route.points.at(-1)[0], route.points.at(-1)[1]);
    return inBounds(end, view);
  }
  function updateTrainTraffic(timeSeconds) {
    const now = Number(timeSeconds) || 0;
    if (trainLastUpdate == null) trainLastUpdate = now;
    const dt = Math.min(0.08, Math.max(0, now - trainLastUpdate));
    trainLastUpdate = now;
    const selectedYear = year();
    for (let i = activeTrains.length - 1; i >= 0; i--) {
      const train = activeTrains[i];
      if (selectedYear < train.route.from || selectedYear > train.route.to) { removeActiveTrain(i); continue; }

      if (train.state === 'dwelling') {
        // Keep the whole consist in place at Dunkeld & Birnam while the dwell timer runs.
        train.speed = 0;
        if (now >= train.departAt) train.state = 'departing';
      }

      if (train.state === 'moving' || train.state === 'departing') {
        const terminalDistance = train.endInView ? train.stopDistance : Infinity;
        const stationDistance = Number.isFinite(train.stationStopDistance) ? train.stationStopDistance : Infinity;
        const stationIsNext = stationDistance < terminalDistance;
        const targetDistance = Math.min(terminalDistance, stationDistance);
        if (Number.isFinite(targetDistance)) {
          const remaining = Math.max(0, targetDistance - train.progress);
          if (train.state === 'departing') {
            const cruise = train.cruiseSpeed;
            train.speed = Math.min(cruise, train.speed + 0.65 * dt);
            train.progress += train.speed * dt;
            train.travelled += train.speed * dt;
            if (train.speed >= cruise - 0.01) train.state = 'moving';
          } else {
            const safeSpeed = Math.sqrt(2 * TRAIN_BRAKE_DECEL * remaining);
            train.speed = Math.min(train.speed, safeSpeed);
            train.progress += train.speed * dt;
            train.travelled += train.speed * dt;
          }
          const afterTarget = targetDistance - train.progress;
          if (afterTarget <= 0.10 || (train.speed < 0.12 && afterTarget < 0.8)) {
            train.progress = targetDistance;
            train.speed = 0;
            if (stationIsNext) {
              train.state = 'dwelling';
              train.stationStopDistance = null; // one scheduled call at this station per pass
              train.departAt = now + trainRandom(TRAIN_STATION_DWELL_MIN, TRAIN_STATION_DWELL_MAX);
              train.lastStopName = train.stationStopName || 'Dunkeld & Birnam';
            } else {
              train.state = 'parked';
              train.parkedSince = now;
            }
          }
        } else if (train.state === 'departing') {
          const cruise = train.cruiseSpeed;
          train.speed = Math.min(cruise, train.speed + 0.65 * dt);
          train.progress += train.speed * dt;
          train.travelled += train.speed * dt;
          if (train.speed >= cruise - 0.01) train.state = 'moving';
        } else {
          train.progress += train.speed * dt;
          train.travelled += train.speed * dt;
          // The route continues past the map edge. Remove only after the last coach
          // has completely cleared the end; never reverse to keep it on screen.
          if (train.progress > train.route.length + train.rearExtent + TRAIN_END_CLEARANCE) {
            removeActiveTrain(i);
            continue;
          }
        }
      }

      applyTrainVehiclePose(train.root, train.route, train.progress);
      for (const wheel of train.wheels)
        wheel.object.rotation.x = wheel.baseRotation - train.travelled / wheel.radius;
      for (const coach of train.coaches || []) {
        applyTrainVehiclePose(coach.root, train.route, train.progress - coach.offset);
        for (const wheel of coach.wheels)
          wheel.object.rotation.x = wheel.baseRotation - train.travelled / wheel.radius;
      }
    }
    if (!trainAnimationNeeded()) syncAnim();
    if (trainTrafficOn && canSpawnTrain() && !trainSpawnTimer)
      scheduleTrainSpawn(activeTrains.length ? trainRandom(18, 34) : trainRandom(5, 12));
  }
  function routeTouchesView(route, view) {
    for (const point of route.points) {
      const ll = frame.toLonLat(point[0], point[1]);
      if (inBounds(ll, view)) return true;
    }
    return false;
  }
  async function spawnRandomTrain() {
    if (!trainTrafficOn || map.getZoom() < TRAIN_MIN_ZOOM || !canSpawnTrain()) return false;
    const view = paddedView();
    let route = null;
    for (let attempt = 0; attempt < 18; attempt++) {
      const candidate = buildRandomTrainRoute(year());
      if (candidate && routeTouchesView(candidate, view)) { route = candidate; break; }
    }
    if (!route) return false;
    const config = trainFleetForYear(year());
    const rearExtent = trainRearExtent(config);
    const coachOffsets = trainCoachOffsets(config);
    const paths = [config.locomotive, ...(config.coaches ? [config.coaches] : [])];
    const templates = await Promise.all(paths.map(path => ensureTrainTemplate(path)));
    if (!trainTrafficOn || map.getZoom() < TRAIN_MIN_ZOOM || !canSpawnTrain()) return false;
    const root = templates[0].clone(true);
    root.name = `${config.id}-train-${++trainSerial}`;
    const wheels = collectTrainWheels(root);
    const coaches = [];
    for (let i = 0; i < config.coachCount; i++) {
      const coachRoot = templates[1].clone(true);
      coachRoot.name = `${config.id}-coach-${trainSerial}-${i+1}`;
      coaches.push({ root: coachRoot, offset: coachOffsets[i], wheels: collectTrainWheels(coachRoot) });
    }
    const candidates = [];
    for (let i = 0; i < route.points.length; i++) {
      const ll = frame.toLonLat(route.points[i][0], route.points[i][1]);
      if (inBounds(ll, view)) candidates.push(route.cumulative[i]);
    }
    const visibleDistance = candidates.length ? candidates[Math.floor(Math.random() * candidates.length)] : route.length * 0.5;
    const minimumProgress = Math.min(route.length * 0.45, rearExtent + 5.0);
    const progress = Math.max(minimumProgress, Math.min(route.length - config.locoFrontExtent - 5.0,
      visibleDistance + trainRandom(-35, 35)));
    const endInView = routeEndInView(route, view);
    const stopDistance = endInView ? Math.max(minimumProgress, route.length - config.locoFrontExtent) : null;
    const stationStop = findTrainStationStop(route, config, progress);
    const cruiseSpeed = trainRandom(config.speedMin || TRAIN_MIN_SPEED, config.speedMax || TRAIN_MAX_SPEED);
    const train = {
      root, coaches, route, config, progress,
      speed: cruiseSpeed, cruiseSpeed,
      travelled: 0, wheels, state: 'moving', stopDistance, endInView, rearExtent,
      stationStopDistance: stationStop?.distance ?? null,
      stationStopName: stationStop?.name ?? null,
    };
    trainGroup.add(root);
    for (const coach of coaches) trainGroup.add(coach.root);
    applyTrainVehiclePose(root, route, progress);
    for (const coach of coaches) applyTrainVehiclePose(coach.root, route, progress - coach.offset);
    activeTrains.push(train);
    trainLastUpdate = null;
    syncAnim();
    map.triggerRepaint();
    return true;
  }
  function scheduleTrainSpawn(delaySeconds = trainRandom(18, 32)) {
    if (!trainTrafficOn || !trainRailSegments.length || document.hidden || map.getZoom() < TRAIN_MIN_ZOOM || trainSpawnTimer || !canSpawnTrain()) return;
    trainSpawnTimer = setTimeout(async () => {
      trainSpawnTimer = null;
      try {
        const spawned = await spawnRandomTrain();
        if (spawned && canSpawnTrain()) scheduleTrainSpawn(trainRandom(24, 42));
        else if (!spawned && canSpawnTrain()) scheduleTrainSpawn(trainRandom(10, 18));
      } catch (_) {
        // Failures are exposed through trainAssetFailures; don't spin on a failed asset.
      }
    }, Math.max(0.5, delaySeconds) * 1000);
  }
  function ensureTrainTraffic() {
    if (!trainTrafficOn || !trainRailSegments.length || document.hidden || map.getZoom() < TRAIN_MIN_ZOOM) return;
    if (canSpawnTrain()) scheduleTrainSpawn(activeTrains.length ? trainRandom(18, 34) : trainRandom(3, 7));
  }
  function setTrainTrafficEnabled(enabled) {
    trainTrafficOn = !!enabled;
    if (!trainTrafficOn) {
      if (trainSpawnTimer) clearTimeout(trainSpawnTimer);
      trainSpawnTimer = null;
      for (let i = activeTrains.length - 1; i >= 0; i--) removeActiveTrain(i);
      trainLastUpdate = null;
    } else ensureTrainTraffic();
    syncAnim();
    map.triggerRepaint();
  }

  // ---- models: GLB geometry is baked into BatchedMesh batches. Each building remains an
  // independently visible/pickable set of batch instances, while no Object3D hierarchy is
  // retained for every building. Terrain elevation is sampled once from the loaded heightfield.
  // Per-model templates share their source GLB geometry, while each building receives its own
  // set of BatchedMesh instance IDs. modelItems/modelIds/modelState and the renderer matrices
  // are declared with the shared scene above.
  const modelTemplateCache = new Map();          // URL -> prepared geometry parts (no URL-specific batches)
  const modelBatches = new Set();                 // globally shared material/layout batches
  const modelFallbackRoots = new Set();
  const sharedMaterialCache = new Map();           // rendering signature -> canonical THREE.Material
  const sharedTextureCache = new Map();            // image/sampler signature -> canonical THREE.Texture
  const textureFingerprintCache = new WeakMap();  // source texture -> stable pixel fingerprint
  let sharedMaterialCount = 0, sharedTextureCount = 0;

  // Window materials use a simple name contract in the source GLBs (case-insensitive, ".001" suffixes ignored):
  //   window_glass        = ordinary glazing, never lit
  //   window_glow_lamp    = lit at night in every era: dim orange candle/oil-lamp glow before the electric cutoff, full glow after it
  //   window_glow_bright  = lit at night only from the electric cutoff year onward (before that it looks like plain glass)
  // Materials are updated in place, so the BatchedMesh instances do not need rebuilding.
  // The cutoff year is a placeholder for the curators to settle; override it for testing with ?electric=1950
  const windowGlowMaterials = new Map();
  const windowGlassMaterials = new Map();
  // Per-source-GLB inventory is also exposed through diagnostics so material-name mismatches
  // can be spotted immediately when a model is loaded.
  const modelMaterialDiagnostics = new Map();

  // Rich candle/lamplight amber, slightly redder than the previous pale peach-gold.
  const WINDOW_GLOW_COLOUR = 0xffa447;
  const WINDOW_GLOW_INTENSITY = 2.25;
  const WINDOW_ELECTRIC_YEAR = Number(new URLSearchParams(location.search).get('electric')) || 1930;
  const WINDOW_LAMP_COLOUR = 0xff8a33, WINDOW_LAMP_INTENSITY = 1.1;     // pre-electric lamplight: redder and dimmer
  let windowEra = null;                                                  // last era applied (true = electric), so we only touch materials when it flips
  // Unlit panes become darker and subtly cooler at night, helping the lit panes read clearly.
  const WINDOW_GLASS_NIGHT_RGB = [0.62, 0.70, 0.86];

  function normaliseWindowMaterialName(name) {
    // GLTF exporters sometimes suffix duplicate material names with .001, .002, etc.
    return String(name || '').trim().toLowerCase().replace(/\.\d{3,}$/, '');
  }
  function windowMaterialKind(material) {
    const name = normaliseWindowMaterialName(material?.name);
    if (name === 'window_glass') return 'glass';
    if (name === 'window_glow_bright') return 'glow_bright';
    if (name === 'window_glow_lamp') return 'glow_lamp';
    return null;
  }
  // Snow: patch each canonical building material once (after de-duplication, so batching is unaffected). Upward-facing
  // surfaces (roofs, ledges, flat tops) blend to snow white as uSnow rises; walls and steep slopes stay bare.
  // The scene uses an identity camera, so the shader's "view space" normal is the scene's z-up normal; abs() keeps this
  // robust to flat-shaded materials, whose facing can flip.
  const snowPatched = new WeakSet();
  function addSnowToMaterial(material) {
    if (!material || snowPatched.has(material)) return;
    if (!(material.isMeshStandardMaterial || material.isMeshLambertMaterial || material.isMeshPhongMaterial)) return;
    if (windowMaterialKind(material)) return;
    snowPatched.add(material);
    const previous = material.onBeforeCompile;
    material.onBeforeCompile = function (shader, renderer) {
      if (previous) previous.call(this, shader, renderer);
      shader.uniforms.uSnow = Uni.uSnow;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uSnow;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { float snowFacing = smoothstep(0.60, 0.80, abs(normal.z));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.90, 0.93, 0.97), uSnow * snowFacing * 0.92); }`);
    };
    material.customProgramCacheKey = () => 'snow-roofs-v1';
    material.needsUpdate = true;
  }
  // -> 'off' | 'lamp' | 'electric' for a glow material, given night mode and the timeline year
  function windowGlowState(kind, enabled) {
    if (!enabled) return 'off';
    const electric = year() >= WINDOW_ELECTRIC_YEAR;
    if (electric) return 'electric';
    return kind === 'glow_lamp' ? 'lamp' : 'off';
  }
  function setWindowGlowMaterialNight(entry, enabled) {
    const material = entry.material;
    if (!material?.emissive) return;
    const state = windowGlowState(entry.kind, enabled);
    if (state === 'electric') {
      material.emissive.setHex(WINDOW_GLOW_COLOUR);
      material.emissiveIntensity = WINDOW_GLOW_INTENSITY;
    } else if (state === 'lamp') {
      material.emissive.setHex(WINDOW_LAMP_COLOUR);
      material.emissiveIntensity = WINDOW_LAMP_INTENSITY;
    } else {
      material.emissive.setHex(0x000000);
      material.emissiveIntensity = 0;
    }
    // An unlit pane at night must match its neighbouring plain glass, which is darkened and cooled.
    if (material.color && entry.originalColour) {
      if (enabled && state === 'off') {
        material.color.setRGB(entry.originalColour.r * WINDOW_GLASS_NIGHT_RGB[0], entry.originalColour.g * WINDOW_GLASS_NIGHT_RGB[1], entry.originalColour.b * WINDOW_GLASS_NIGHT_RGB[2]);
      } else {
        material.color.copy(entry.originalColour);
      }
    }
  }
  // Called on every timeline change; does real work only when the year crosses the electric cutoff.
  function refreshWindowEra() {
    const electric = year() >= WINDOW_ELECTRIC_YEAR;
    if (electric === windowEra) return;
    windowEra = electric;
    updateWindowGlowMaterials($('nightMode').checked);
  }
  function setWindowGlassMaterialNight(entry, enabled) {
    const material = entry.material;
    if (!material?.color || !entry.originalColour) return;
    if (enabled) {
      material.color.setRGB(
        entry.originalColour.r * WINDOW_GLASS_NIGHT_RGB[0],
        entry.originalColour.g * WINDOW_GLASS_NIGHT_RGB[1],
        entry.originalColour.b * WINDOW_GLASS_NIGHT_RGB[2]
      );
    } else {
      material.color.copy(entry.originalColour);
    }
  }
  function registerWindowMaterial(material) {
    if (!material) return;
    const kind = windowMaterialKind(material);
    if ((kind === 'glow_bright' || kind === 'glow_lamp') && material.emissive) {
      if (!windowGlowMaterials.has(material.uuid)) {
        windowGlowMaterials.set(material.uuid, { material, kind, name: material.name || 'window_glow_bright', originalColour: material.color ? material.color.clone() : null });
      }
      setWindowGlowMaterialNight(windowGlowMaterials.get(material.uuid), $('nightMode').checked);
    } else if (kind === 'glass' && material.color) {
      if (!windowGlassMaterials.has(material.uuid)) {
        const entry = { material, name: material.name || 'window_glass', originalColour: material.color.clone() };
        windowGlassMaterials.set(material.uuid, entry);
      }
      setWindowGlassMaterialNight(windowGlassMaterials.get(material.uuid), $('nightMode').checked);
    }
  }
  function updateWindowGlowMaterials(enabled) {
    for (const entry of windowGlowMaterials.values())
      setWindowGlowMaterialNight(entry, enabled);
    for (const entry of windowGlassMaterials.values())
      setWindowGlassMaterialNight(entry, enabled);
  }
  function scanWindowMaterialsInScene(sourceScene, url) {
    // Keep diagnostics faithful to the source GLB: canonicalisation happens afterwards and
    // may replace a material with an equivalent one imported from another model.
    let meshCount = 0;
    const seen = new Map();
    sourceScene.traverse(node => {
      if (!node.isMesh) return;
      meshCount++;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        if (!material) continue;
        const name = String(material.name || '').trim();
        const kind = windowMaterialKind(material);
        seen.set(material.uuid, {
          name, type: material.type || material.constructor?.name || 'Unknown',
          hasEmissive: !!material.emissive, windowKind: kind, matches: kind !== null
        });
      }
    });
    modelMaterialDiagnostics.set(url, {
      url, meshCount, materialCount: seen.size,
      windowGlassCount: [...seen.values()].filter(x => x.windowKind === 'glass').length,
      windowGlowBrightCount: [...seen.values()].filter(x => x.windowKind === 'glow_bright').length,
      windowGlowLampCount: [...seen.values()].filter(x => x.windowKind === 'glow_lamp').length,
      materials: [...seen.values()].sort((a, b) => a.name.localeCompare(b.name))
    });
  }

  const stableJson = value => {
    if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
    if (value && typeof value === 'object') {
      return `{${Object.keys(value).sort().filter(k => value[k] !== undefined).map(k => `${JSON.stringify(k)}:${stableJson(value[k])}`).join(',')}}`;
    }
    return JSON.stringify(value);
  };
  function hashTexturePixels(texture) {
    if (textureFingerprintCache.has(texture)) return textureFingerprintCache.get(texture);
    const image = texture.image || texture.source?.data;
    const width = Number(image?.width || image?.naturalWidth || image?.videoWidth || 0);
    const height = Number(image?.height || image?.naturalHeight || image?.videoHeight || 0);
    let bytes = null, fingerprint = null;
    try {
      if (image?.data && ArrayBuffer.isView(image.data)) {
        bytes = new Uint8Array(image.data.buffer, image.data.byteOffset, image.data.byteLength);
      } else if (image && width > 0 && height > 0) {
        const canvas = document.createElement('canvas');
        canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(image, 0, 0, width, height);
          bytes = ctx.getImageData(0, 0, width, height).data;
        }
      }
      if (bytes && width > 0 && height > 0) {
        // Two independent 32-bit rolling hashes provide a compact content identity. Texture
        // dimensions and all sampling/UV settings are appended below to prevent false matches.
        let h1 = 2166136261, h2 = 0x9e3779b9;
        for (let i = 0; i < bytes.length; i++) {
          const b = bytes[i];
          h1 = Math.imul(h1 ^ b, 16777619) >>> 0;
          h2 = Math.imul(h2 ^ (b + i), 2246822519) >>> 0;
        }
        const v = texture;
        const sampler = [v.mapping, v.channel, v.wrapS, v.wrapT, v.magFilter, v.minFilter,
          v.anisotropy, v.format, v.type, v.colorSpace, v.flipY, v.premultiplyAlpha,
          v.generateMipmaps, v.unpackAlignment, v.offset?.x, v.offset?.y,
          v.repeat?.x, v.repeat?.y, v.center?.x, v.center?.y, v.rotation,
          v.matrixAutoUpdate, ...(v.matrix?.elements || [])];
        fingerprint = `${width}x${height}:${h1.toString(16)}:${h2.toString(16)}:${stableJson(sampler)}`;
      }
    } catch (err) {
      // An unusual or unreadable texture is deliberately not shared. It remains correct,
      // merely less optimised, rather than risking a visually incorrect material merge.
      fingerprint = null;
    }
    textureFingerprintCache.set(texture, fingerprint);
    return fingerprint;
  }
  function canonicaliseTexture(texture) {
    if (!texture?.isTexture) return texture;
    const fingerprint = hashTexturePixels(texture);
    if (!fingerprint) return texture;
    let canonical = sharedTextureCache.get(fingerprint);
    if (!canonical) {
      canonical = texture;
      sharedTextureCache.set(fingerprint, canonical);
      sharedTextureCount = sharedTextureCache.size;
    }
    return canonical;
  }
  function materialSignature(material) {
    // Custom shader hooks can change rendering without appearing in Material.toJSON(). Keep
    // those materials isolated; ordinary glTF PBR materials are safe to compare structurally.
    if (material.isShaderMaterial ||
        material.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile ||
        material.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey)
      return `unique:${material.uuid}`;
    const data = material.toJSON();
    delete data.uuid;
    delete data.metadata;
    delete data.name; // names are descriptive; the window role below is the only name-based behaviour
    for (const key of Object.keys(material)) {
      const value = material[key];
      if (value?.isTexture) data[key] = hashTexturePixels(value) || `unique-texture:${value.uuid}`;
    }
    data.windowRole = windowMaterialKind(material) || '';
    return stableJson(data);
  }
  function canonicaliseMaterial(material) {
    if (!material) return material;
    for (const key of Object.keys(material)) {
      const value = material[key];
      if (value?.isTexture) material[key] = canonicaliseTexture(value);
    }
    let signature;
    try { signature = materialSignature(material); }
    catch (_) { return material; } // Optimisation failures must never prevent a valid GLB rendering.
    let canonical = sharedMaterialCache.get(signature);
    if (!canonical) {
      canonical = material;
      sharedMaterialCache.set(signature, canonical);
      sharedMaterialCount = sharedMaterialCache.size;
    }
    return canonical;
  }
  function canonicaliseMaterialsInScene(sourceScene) {
    sourceScene.traverse(node => {
      if (!node.isMesh || !node.material) return;
      node.material = Array.isArray(node.material)
        ? node.material.map(canonicaliseMaterial)
        : canonicaliseMaterial(node.material);
    });
    // Register the actual shared materials, not discarded per-file duplicates, with the
    // window-lighting system. Each canonical window material is then updated only once.
    const registered = new Set();
    sourceScene.traverse(node => {
      if (!node.isMesh) return;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        if (!material || registered.has(material.uuid)) continue;
        registered.add(material.uuid);
        registerWindowMaterial(material);
      }
    });
  }
  const paddedView = () => {
    const b = map.getBounds(), w = b.getEast() - b.getWest(), h = b.getNorth() - b.getSouth();
    return [b.getWest() - w * 0.5, b.getSouth() - h * 0.5, b.getEast() + w * 0.5, b.getNorth() + h * 0.5];
  };
  // The camera centre may wander CAMERA_PAD_M past the area edge, no further (beyond that there is only mist and no terrain). Let go
  // outside that box and the map eases back to its edge; inside it, nothing restricts zoom, pitch or rotation.
  map.on('moveend', () => {
    const c = map.getCenter(), lon = Math.min(CAMERA_BOX[2], Math.max(CAMERA_BOX[0], c.lng)), lat = Math.min(CAMERA_BOX[3], Math.max(CAMERA_BOX[1], c.lat));
    if (Math.abs(lon - c.lng) > 1e-6 || Math.abs(lat - c.lat) > 1e-6) map.easeTo({ center: [lon, lat], duration: 350, essential: true });
  });
  map.on('moveend', () => { ensureModels(); ensureRailwayModels(); ensureRoadBridgeModels(); ensureBorderModels(); ensureLamps(); ensureTrainTraffic(); });

  // Geometry layout is part of the global batch key: BatchedMesh requires every geometry
  // in one batch to expose the same attributes. Material UUIDs are now canonical across GLBs.
  const geometryLayoutKey = geometry => Object.entries(geometry.attributes).sort(([a], [b]) => a.localeCompare(b))
    .map(([name, attr]) => `${name}:${attr.itemSize}:${attr.normalized ? 1 : 0}:${attr.array.constructor.name}`).join('|');
  function makeModelPartGeometry(source, group) {
    const g = source.clone();
    // GLTFLoader can produce valid InterleavedBufferAttributes. BatchedMesh's
    // geometry packing expects ordinary BufferAttributes, so de-interleave each
    // attribute on this private clone (never mutate the cached/source GLB geometry).
    for (const [name, attr] of Object.entries(g.attributes)) {
      if (attr?.isInterleavedBufferAttribute) g.setAttribute(name, attr.clone());
    }
    g.clearGroups();
    const sourceCount = source.index ? source.index.count : source.attributes.position.count;
    const start = Math.max(0, Number(group.start) || 0);
    const count = Math.max(0, Math.min(Number(group.count) || (sourceCount - start), sourceCount - start));
    if (source.index) {
      g.setIndex(new THREE.BufferAttribute(source.index.array.slice(start, start + count), 1));
    } else {
      g.setIndex(Array.from({ length: count }, (_, i) => start + i));
    }
    g.setDrawRange(0, count);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }

  async function getModelTemplate(url, sourceScene) {
    if (modelTemplateCache.has(url)) return modelTemplateCache.get(url);
    const pending = (async () => {
      sourceScene.updateMatrixWorld(true);
      const rootInverse = sourceScene.matrixWorld.clone().invert();
      const rootPosition = sourceScene.position.clone();
      const rootRotation = sourceScene.rotation.clone();
      const entries = [], meshMatrices = [];
      let meshIndex = 0, fallbackReason = null, meshCount = 0;
      // Three.js r160 BatchedMesh does not support skinned or morph-target geometry.
      // Keep these uncommon GLBs on the ordinary Mesh path rather than dropping them.
      sourceScene.traverse(node => {
        if (node.isSkinnedMesh) fallbackReason ||= 'skinned mesh';
        if (node.isInstancedMesh) fallbackReason ||= 'instanced mesh';
        if (node.geometry?.getAttribute?.('batchId')) fallbackReason ||= 'reserved batchId vertex attribute';
        if (node.geometry?.morphAttributes && Object.values(node.geometry.morphAttributes).some(a => a?.length))
          fallbackReason ||= 'morph-target geometry';
      });
      // BatchedMesh bakes every node transform at load time, so a GLB with animation clips keeps its node
      // hierarchy on the standalone path, where an AnimationMixer can drive it.
      if (sourceScene.userData.animations?.length) fallbackReason ||= 'animated';
      if (fallbackReason) return { entries, meshCount, rootPosition, rootRotation, fallbackReason };
      sourceScene.traverse(mesh => {
        if (!mesh.isMesh || !mesh.geometry?.attributes?.position) return;
        const thisMeshIndex = meshIndex++;
        meshMatrices[thisMeshIndex] = rootInverse.clone().multiply(mesh.matrixWorld);
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const geometry = mesh.geometry;
        const groups = geometry.groups.length ? geometry.groups : [{ start: 0, count: geometry.index ? geometry.index.count : geometry.attributes.position.count, materialIndex: 0 }];
        for (const group of groups) {
          const material = materials[group.materialIndex] || materials[0];
          if (!material) continue;
          const partGeometry = makeModelPartGeometry(geometry, group);
          if (!partGeometry.index || !partGeometry.index.count) { partGeometry.dispose(); continue; }
          const layout = geometryLayoutKey(partGeometry);
          const batchKey = `${material.uuid}|${layout}`;
          entries.push({ meshIndex: thisMeshIndex, meshMatrix: meshMatrices[thisMeshIndex], geometry: partGeometry,
            material, layout, batchKey });
        }
      });
      meshCount = meshIndex;
      return { entries, meshCount, rootPosition, rootRotation, fallbackReason: null };
    })();
    modelTemplateCache.set(url, pending);
    try { return await pending; }
    catch (err) { modelTemplateCache.delete(url); throw err; }
  }

  // Allocate one BatchedMesh for every compatible material/vertex-layout combination in
  // the current load wave. Capacities are calculated from the actual geometry being inserted,
  // so the initial global batches neither guess nor reserve large unused buffers.
  function allocateSharedModelBatches(templates, urlCounts) {
    const groups = new Map();
    for (const [url, template] of templates) {
      if (template.fallbackReason || !template.entries.length) continue;
      const copies = Math.max(1, urlCounts.get(url) || 1);
      for (const entry of template.entries) {
        let group = groups.get(entry.batchKey);
        if (!group) groups.set(entry.batchKey, group = {
          material: entry.material, geometryCount: 0, vertexCount: 0, indexCount: 0, entries: []
        });
        group.geometryCount += copies;
        group.vertexCount += entry.geometry.attributes.position.count * copies;
        group.indexCount += entry.geometry.index.count * copies;
        group.entries.push(entry);
      }
    }
    const bindings = new Map();
    for (const [key, group] of groups) {
      addSnowToMaterial(group.material);
      const batch = new THREE.BatchedMesh(
        Math.max(1, group.geometryCount), Math.max(1, group.vertexCount), Math.max(1, group.indexCount), group.material
      );
      batch.perObjectFrustumCulled = true;
      batch.sortObjects = false;
      batch.userData.itemsByBatchId = new Map();
      batch.userData.sharedKey = key;
      batch.userData.sharedGeometryCount = group.geometryCount;
      modelRoot.add(batch);
      modelBatches.add(batch);
      for (const entry of group.entries) bindings.set(entry, batch);
    }
    return bindings;
  }

  function modelBaseMatrix(item) {
    const rootRotation = item.rootRotation.clone();
    rootRotation.y = item.rotationY;
    const rootQuaternion = new THREE.Quaternion().setFromEuler(rootRotation);
    const modelTransform = new THREE.Matrix4().compose(item.rootPosition, rootQuaternion,
      new THREE.Vector3(item.scale, item.scale, item.scale));
    return new THREE.Matrix4().makeTranslation(item.e, item.n, item.z + item.dz).multiply(rotX).multiply(modelTransform);
  }

  function setModelMatrix(item) {
    if (item.instances.length) {
      const baseMatrix = modelBaseMatrix(item);
      for (const ref of item.instances)
        ref.batch.setMatrixAt(ref.batchId, baseMatrix.clone().multiply(ref.meshMatrix));
    }
    if (item.fallbackObject) {
      // Keep the same transform convention as the original, pre-batching model loader:
      // the holder places the model at the building/terrain, while the GLTF scene itself
      // retains its own root transform and receives model_scale/model_rot.
      item.fallbackObject.matrix.makeTranslation(item.e, item.n, item.z + item.dz).multiply(rotX);
      item.fallbackObject.updateMatrixWorld(true);
    }
  }

  // Marker GLBs are geometry-only companions, but their mesh object origins are the actual
  // emitter locations. Convert those origins from marker-local coordinates through the exact
  // same building transform used by the rendered GLB.
  const chimneyMarkerCache = new Map();
  function loadChimneyMarkerPoints(url, loader) {
    let pending = chimneyMarkerCache.get(url);
    if (!pending) {
      pending = loader.loadAsync(url).then(gltf => {
        const root = gltf.scene;
        root.updateMatrixWorld(true);
        const rootInverse = root.matrixWorld.clone().invert();
        const points = [];
        root.traverse(node => {
          if (!node.isMesh || !node.geometry?.attributes?.position) return;
          const localMatrix = rootInverse.clone().multiply(node.matrixWorld);
          const point = new THREE.Vector3().setFromMatrixPosition(localMatrix);
          if (Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z)) points.push(point);
        });
        return points;
      }).catch(() => {
        // Marker companions are optional. A missing file is normal for most buildings.
        return [];
      });
      chimneyMarkerCache.set(url, pending);
    }
    return pending;
  }

  // The light companion is also just a set of separate marker meshes. Each cube's object
  // origin becomes a lamp source; the actual cube geometry is never added to the visible scene.
  const lightMarkerCache = new Map();
  function loadLightMarkerPoints(url, loader) {
    let pending = lightMarkerCache.get(url);
    if (!pending) {
      pending = loader.loadAsync(url).then(gltf => {
        const root = gltf.scene;
        root.updateMatrixWorld(true);
        const rootInverse = root.matrixWorld.clone().invert();
        const points = [];
        root.traverse(node => {
          if (!node.isMesh || !node.geometry?.attributes?.position) return;
          const localMatrix = rootInverse.clone().multiply(node.matrixWorld);
          const point = new THREE.Vector3().setFromMatrixPosition(localMatrix);
          if (Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z)) points.push(point);
        });
        return points;
      }).catch(() => {
        // Light companions are optional. Most buildings do not have artificial lamp markers.
        return [];
      });
      lightMarkerCache.set(url, pending);
    }
    return pending;
  }

  function updateLampLightVisibility() {
    const night = $('nightMode').checked;
    let count = 0;
    for (const item of modelItems) {
      const group = item.lampLightGroup;
      if (!group) continue;
      const active = night && buildingModelsVisible && item.visible;
      group.visible = active;
      if (active) count += (item.lightPoints || []).length;
    }
    activeLampEmitters = count;
    lampLightRoot.visible = night && count > 0;
  }

  function createLampLights(item, markerPoints) {
    if (item.lampLightGroup) {
      lampLightRoot.remove(item.lampLightGroup);
      item.lampLightGroup.traverse(obj => {
        if (obj.isLight) obj.dispose?.();
      });
    }
    const group = new THREE.Group();
    group.name = `lamp-lights-${item.id}`;
    const buildingTransform = modelBaseMatrix(item);
    item.lightPoints = markerPoints.map(point => point.clone().applyMatrix4(buildingTransform));

    for (let i = 0; i < item.lightPoints.length; i++) {
      const position = item.lightPoints[i];

      // A short-range point light gives the lantern a warm local halo and lights nearby masonry.
      const point = new THREE.PointLight(0xffc477, 22, 16, 2);
      point.position.copy(position);
      point.castShadow = false;
      point.name = `lamp-${item.id}-${i + 1}-point`;
      group.add(point);

      // A downward spotlight creates a soft pool on the bridge deck. The local map coordinate
      // system uses +Z as up, so -Z points down towards the road/walkway.
      const spot = new THREE.SpotLight(0xffc477, 32, 23, Math.PI / 5, 0.72, 2);
      spot.position.copy(position);
      spot.castShadow = false;
      spot.name = `lamp-${item.id}-${i + 1}-spot`;
      spot.target.position.copy(position).add(new THREE.Vector3(0, 0, -5));
      group.add(spot, spot.target);
    }

    item.lampLightGroup = group;
    lampLightRoot.add(group);
    updateLampLightVisibility();
    map.triggerRepaint();
  }

  function rebuildSmokeParticles() {
    if (smokeMesh) {
      smokeGroup.remove(smokeMesh);
      smokeMesh.geometry.dispose();
      smokeMesh = null;
    }
    const positions = [], phases = [], seeds = [], sizes = [], rises = [], active = [];
    const bursts = [], periods = [], durations = [], offsets = [];
    for (const item of modelItems) {
      item.smokeParticleRanges = [];
      const points = item.chimneyPoints || [];
      for (let emitterIndex = 0; emitterIndex < points.length; emitterIndex++) {
        const start = phases.length;
        const seedText = `${item.id}:${emitterIndex}`;
        let seed = 2166136261;
        for (let i = 0; i < seedText.length; i++) seed = Math.imul(seed ^ seedText.charCodeAt(i), 16777619);
        const rnd = mulberry32(seed >>> 0);
        for (let i = 0; i < SMOKE_PARTICLES_PER_CHIMNEY; i++) {
          const point = points[emitterIndex];
          positions.push(point.x, point.y, point.z);
          phases.push((i + rnd() * 0.28) / SMOKE_PARTICLES_PER_CHIMNEY);
          seeds.push(rnd() * 100.0);
          sizes.push(1.05 + rnd() * 0.8);
          rises.push(7.0 + rnd() * 5.0);
          active.push(item.visible ? 1 : 0);
          bursts.push(0); periods.push(0); durations.push(1); offsets.push(0);
        }
        item.smokeParticleRanges.push({ start, count: SMOKE_PARTICLES_PER_CHIMNEY });
      }
    }
    smokeParticleCount = phases.length;
    if (!smokeParticleCount) {
      activeSmokeEmitters = 0;
      syncAnim();
      map.triggerRepaint();
      return;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
    geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
    geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
    geometry.setAttribute('aRise', new THREE.Float32BufferAttribute(rises, 1));
    geometry.setAttribute('aActive', new THREE.Float32BufferAttribute(active, 1));
    geometry.setAttribute('aBurst', new THREE.Float32BufferAttribute(bursts, 1));
    geometry.setAttribute('aPeriod', new THREE.Float32BufferAttribute(periods, 1));
    geometry.setAttribute('aDuration', new THREE.Float32BufferAttribute(durations, 1));
    geometry.setAttribute('aOffset', new THREE.Float32BufferAttribute(offsets, 1));
    smokeMesh = new THREE.Points(geometry, smokeMaterial);
    smokeMesh.name = 'all-chimney-smoke-particles';
    smokeMesh.frustumCulled = false;
    smokeMesh.renderOrder = 12;
    smokeGroup.add(smokeMesh);
    updateSmokeActive();
    map.triggerRepaint();
  }

  function scheduleSmokeRebuild() {
    if (smokeRebuildTimer !== null) return;
    smokeRebuildTimer = setTimeout(() => {
      smokeRebuildTimer = null;
      rebuildSmokeParticles();
      updateStatus();
    }, 120);
  }

  function updateSmokeActive() {
    let activeCount = 0;
    const attr = smokeMesh?.geometry?.getAttribute('aActive');
    for (const item of modelItems) {
      const isActive = item.visible ? 1 : 0;
      if (isActive) activeCount += (item.chimneyPoints || []).length;
      if (attr) for (const range of item.smokeParticleRanges || [])
        attr.array.fill(isActive, range.start, range.start + range.count);
    }
    if (attr) attr.needsUpdate = true;
    activeSmokeEmitters = activeCount;
    syncAnim();
  }

  // Some valid GLBs contain features that r160 BatchedMesh cannot represent (notably
  // interleaved vertex attributes). Render those with the original Object3D hierarchy so
  // their geometry, materials, and per-node transforms are preserved exactly.
  function addStandaloneModel(item, sourceScene, reason) {
    const clone = sourceScene.clone(true);
    clone.scale.setScalar(item.scale);
    clone.rotation.y = item.rotationY;
    clone.updateMatrix();
    const holder = new THREE.Group();
    holder.matrixAutoUpdate = false;
    holder.visible = false;
    holder.add(clone);
    holder.userData.item = item;
    item.fallbackObject = holder;
    modelRoot.add(holder);
    modelFallbackRoots.add(holder);
    setModelMatrix(item);
    const clips = sourceScene.userData.animations || [];
    if (clips.length) {
      // Looping glTF animation (e.g. windmill sails). Each building gets its own mixer on its own clone,
      // started at a per-building phase so identical models never turn in lockstep.
      const mixer = new THREE.AnimationMixer(clone);
      for (const clip of clips) mixer.clipAction(clip).play();
      let h = 0; for (const ch of String(item.id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
      mixer.setTime((h % 997) / 997 * Math.max(...clips.map(c => c.duration || 0)));
      animatedModels.push({ item, holder, mixer });
      console.info(`Model ${item.id} (${item.props.model}) is animated (${clips.length} clip${clips.length > 1 ? 's' : ''}).`);
      return;
    }
    modelFallbackCount++;
    console.warn(`Model ${item.id} (${item.props.model}) is using standalone rendering: ${reason}`);
  }

  function discardPartialBatchEntries(item) {
    for (const ref of item.instances) {
      ref.batch.userData.itemsByBatchId.delete(ref.batchId);
      ref.batch.setVisibleAt(ref.batchId, false);
      ref.batch.deleteGeometry(ref.batchId);
    }
    item.instances.length = 0;
  }

  function updateModelVisibility() {
    const y = year();
    modelsShown = 0;
    for (const item of modelItems) {
      const visible = item.from <= y && y <= item.to;
      if (item.visible !== visible) {
        item.visible = visible;
        for (const ref of item.instances) ref.batch.setVisibleAt(ref.batchId, visible);
        if (item.fallbackObject) item.fallbackObject.visible = visible;
      }
      if (visible) modelsShown++;
    }
    updateSmokeActive();
    updateLampLightVisibility();
    map.triggerRepaint();
  }

  // BatchedMesh ray intersections expose batchId; each batch maps that id back to its building.
  const raycaster = new THREE.Raycaster();
  const _inv = new THREE.Matrix4(), _ra = new THREE.Vector3(), _rb = new THREE.Vector3();
  function pickModel(pt) {
    const cv = map.getCanvas();
    const nx = (pt.x / cv.clientWidth) * 2 - 1, ny = 1 - (pt.y / cv.clientHeight) * 2;
    _inv.fromArray(lastMatrix).multiply(localToMerc).invert();
    _ra.set(nx, ny, -1).applyMatrix4(_inv);
    _rb.set(nx, ny, 1).applyMatrix4(_inv);
    raycaster.ray.origin.copy(_ra);
    raycaster.ray.direction.copy(_rb).sub(_ra).normalize();
    const hits = raycaster.intersectObjects([...modelBatches, ...modelFallbackRoots], true);
    for (const hit of hits) {
      if (hit.object.isBatchedMesh) {
        const item = hit.object.userData.itemsByBatchId?.get(hit.batchId);
        if (item?.visible) return item;
      } else {
        let object = hit.object;
        while (object && !object.userData.item) object = object.parent;
        if (object?.userData.item?.visible) return object.userData.item;
      }
    }
    return null;
  }

  // Railway meshes are generated one GLB per source rail feature. Their manifest anchors are
  // the midpoint of each feature, with ballast bottom at local Y=0. Convert the GLB's
  // +X east / +Y up / -Z north convention into the viewer's east / north / up coordinates.
  function updateRailwayVisibility(y = year()) {
    let shown = 0, changed = false;
    for (const item of railwayItems) {
      const visible = item.from <= y && y <= item.to;
      if (item.group.visible !== visible) {
        item.group.visible = visible;
        changed = true;
      }
      if (visible) shown++;
    }
    railwayModelsShown = shown;
    if (changed) map.triggerRepaint();
  }

  function railwayAnchor(feature) {
    const p = feature.properties || {};
    const coords = feature.geometry?.type === 'Point' ? feature.geometry.coordinates : [];
    const lon = Number(p.model_lon != null ? p.model_lon : coords[0]);
    const lat = Number(p.model_lat != null ? p.model_lat : coords[1]);
    return Number.isFinite(lon) && Number.isFinite(lat) ? [lon, lat] : null;
  }

  // Build an elevation profile along a bridge's source centreline. Unlike ordinary
  // track, bridge vertices must follow the elevations at the two banks rather than
  // the LiDAR surface underneath the span.
  // Bridge manifests written from roads_areas.geojson carry their own bank-to-bank
  // end points (bridge_line), so no matching LineString in roads.geojson is needed.
  function manifestBridgeSource(props) {
    const line = props?.bridge_line;
    return Array.isArray(line) && line.length >= 2
      ? { geometry: { type: 'LineString', coordinates: line } } : null;
  }
  function makeBridgeElevationProfile(sourceFeature, anchorE, anchorN) {
    const geometry = sourceFeature?.geometry;
    const rawLines = geometry?.type === 'LineString' ? [geometry.coordinates]
      : geometry?.type === 'MultiLineString' ? geometry.coordinates : [];
    const paths = [];
    for (const line of rawLines) {
      const points = [];
      for (const coord of line || []) {
        if (!coord || !Number.isFinite(Number(coord[0])) || !Number.isFinite(Number(coord[1]))) continue;
        const [e, n] = frame.toLocal(Number(coord[0]), Number(coord[1]));
        const h = Number(heightAt(e, n));
        if (!Number.isFinite(h)) continue;
        const point = { e: e - anchorE, n: n - anchorN, h };
        if (!points.length || Math.hypot(point.e - points.at(-1).e, point.n - points.at(-1).n) > 0.05)
          points.push(point);
      }
      if (points.length >= 2) paths.push(points);
    }
    if (!paths.length) return null;
    const profile = { paths };
    profile.anchorHeight = sampleBridgeProfileHeight(profile, 0, 0);
    return Number.isFinite(profile.anchorHeight) ? profile : null;
  }
  function sampleBridgeProfileHeight(profile, e, n) {
    let bestD2 = Infinity, bestHeight = NaN;
    for (const points of profile?.paths || []) {
      for (let i = 0; i < points.length - 1; i++) {
        const a = points[i], b = points[i + 1];
        const dx = b.e - a.e, dn = b.n - a.n;
        const length2 = dx * dx + dn * dn;
        const t = length2 > 1e-9
          ? Math.max(0, Math.min(1, ((e - a.e) * dx + (n - a.n) * dn) / length2)) : 0;
        const qx = a.e + dx * t, qn = a.n + dn * t;
        const d2 = (e - qx) ** 2 + (n - qn) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestHeight = a.h + (b.h - a.h) * t;
        }
      }
    }
    return bestHeight;
  }

  // Ordinary railway is draped onto LiDAR. Bridge geometry instead follows a
  // bank-to-bank elevation profile, leaving the span above the ground/water below.
  function conformRailwaySceneToTerrain(sourceScene, anchorE, anchorN, anchorGround, bridgeProfile = null) {
    sourceScene.updateMatrixWorld(true);
    const rootInverse = sourceScene.matrixWorld.clone().invert();
    const localPoint = new THREE.Vector3();
    sourceScene.traverse(node => {
      if (!node.isMesh || !node.geometry?.attributes?.position) return;
      const geometry = node.geometry;
      const positions = geometry.attributes.position;
      const nodeToRoot = rootInverse.clone().multiply(node.matrixWorld);
      const rootToNode = nodeToRoot.clone().invert();
      for (let i = 0; i < positions.count; i++) {
        localPoint.fromBufferAttribute(positions, i).applyMatrix4(nodeToRoot);
        const terrain = bridgeProfile
          ? sampleBridgeProfileHeight(bridgeProfile, localPoint.x, -localPoint.z)
          : heightAt(anchorE + localPoint.x, anchorN - localPoint.z);
        if (Number.isFinite(terrain)) localPoint.y += terrain - anchorGround;
        localPoint.applyMatrix4(rootToNode);
        positions.setXYZ(i, localPoint.x, localPoint.y, localPoint.z);
      }
      positions.needsUpdate = true;
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
    });
    sourceScene.updateMatrixWorld(true);
  }

  async function ensureRailwayModels() {
    if (!railwayModelsOn || !railwayCandidates.length || (!preloading && map.getZoom() < RAILWAY_MODEL_MIN_ZOOM - 0.4)) return;
    const y = year(), view = preloading ? DRAW_AREA : paddedView(), centre = map.getCenter();
    const wanted = railwayCandidates.filter(f => {
      if (railwayState.has(f)) return false;
      const p = f.properties || {}, anchor = railwayAnchor(f);
      if (!anchor || !inBounds(anchor, view)) return false;
      const from = toYear(p.from_year) ?? -99999;
      const to = toYear(p.to_year) ?? 99999;
      // During the opening preload, fetch every railway model in the project area,
      // including models from historical periods other than the opening year.
      return preloading || (from <= y && y <= to);
    });
    if (!wanted.length) return;
    wanted.sort((a, b) => {
      const aa = railwayAnchor(a), bb = railwayAnchor(b);
      return (aa[0] - centre.lng) ** 2 + (aa[1] - centre.lat) ** 2
        - ((bb[0] - centre.lng) ** 2 + (bb[1] - centre.lat) ** 2);
    });
    wanted.forEach(f => railwayState.set(f, 'loading'));
    railwayModelsPending += wanted.length;

    try {
      await ensureTerrainReady();
      if (!hf) throw new Error('Terrain heightfield is unavailable');
    } catch (err) {
      wanted.forEach(f => railwayState.set(f, 'failed'));
      railwayModelsPending -= wanted.length;
      for (const f of wanted) railwayFailures.push({ id: f.properties?.id, message: err?.message || String(err) });
      console.warn('Terrain unavailable while placing railway meshes:', err);
      updateStatus();
      return;
    }

    let loader;
    try {
      gltfLoaderPromise ||= (async () => {
        const [{ GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }] = await Promise.all([
          import('three/addons/loaders/GLTFLoader.js'),
          import('three/addons/loaders/DRACOLoader.js'),
          import('three/addons/libs/meshopt_decoder.module.js'),
        ]);
        return new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO_PATH)).setMeshoptDecoder(MeshoptDecoder);
      })();
      loader = await gltfLoaderPromise;
    } catch (err) {
      wanted.forEach(f => railwayState.set(f, 'failed'));
      railwayModelsPending -= wanted.length;
      for (const f of wanted) railwayFailures.push({ id: f.properties?.id, message: err?.message || String(err) });
      console.warn('GLTFLoader unavailable for railway meshes:', err);
      updateStatus();
      return;
    }

    let next = 0;
    const worker = async () => {
      while (next < wanted.length) {
        const f = wanted[next++], p = f.properties || {}, url = railwayModelUrl(f);
        try {
          const gltf = await loader.loadAsync(url);
          const sourceScene = gltf.scene;
          const anchor = railwayAnchor(f);
          if (!anchor) throw new Error('Railway manifest has no valid model anchor');
          const [e, n] = frame.toLocal(anchor[0], anchor[1]);
          const sampledHeight = hf.sampleMerc(mercX(anchor[0]), mercY(anchor[1]));
          const terrainGround = Number.isFinite(sampledHeight) ? sampledHeight : 0;
          const manifestProps = f.properties || {};
          const bridgeSource = isBridgeValue(manifestProps.bridge)
            ? manifestBridgeSource(manifestProps)
                || (manifestProps.src != null ? railFeatureBySource.get(String(manifestProps.src)) : null)
                || (manifestProps.id != null ? railFeatureById.get(String(manifestProps.id)) : null)
            : null;
          const bridgeProfile = bridgeSource ? makeBridgeElevationProfile(bridgeSource, e, n) : null;
          const ground = bridgeProfile ? bridgeProfile.anchorHeight : terrainGround;
          conformRailwaySceneToTerrain(sourceScene, e, n, ground, bridgeProfile);
          const dz = Number.isFinite(Number(p.model_dz)) ? Number(p.model_dz) : 0;
          const scaleValue = Number(p.model_scale);
          const scale = Number.isFinite(scaleValue) && scaleValue !== 0 ? scaleValue : 1;
          const rotationY = -(Number(p.model_rot) || 0) * Math.PI / 180;
          const modelTransform = new THREE.Matrix4().compose(
            new THREE.Vector3(0, 0, 0),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotationY, 0)),
            new THREE.Vector3(scale, scale, scale)
          );
          const placement = new THREE.Matrix4().makeTranslation(e, n, ground + dz).multiply(rotX).multiply(modelTransform);
          const holder = new THREE.Group();
          holder.name = `railway-${p.id ?? 'unknown'}`;
          holder.matrixAutoUpdate = false;
          holder.matrix.copy(placement);
          holder.add(sourceScene);
          const from = toYear(p.from_year) ?? -99999;
          const to = toYear(p.to_year) ?? 99999;
          holder.visible = from <= year() && year() <= to;
          railwayRoot.add(holder);
          railwayItems.push({ id: p.id, name: p.name, from, to, group: holder, props: p, url });
          railwayState.set(f, 'ok');
        } catch (err) {
          railwayState.set(f, 'failed');
          const detail = { id: p.id, path: p.model, url, message: err?.message || String(err) };
          railwayFailures.push(detail);
          console.warn(`Railway mesh failed for ${p.id} (${p.model}; resolved ${url}):`, err);
        }
        railwayModelsPending--;
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, wanted.length) }, worker));
    updateRailwayVisibility();
    updateStatus();
    map.triggerRepaint();
  }

  // Road bridge GLBs use the same metre-based axes and terrain-profile placement as railway bridges.
  function updateRoadBridgeVisibility(y = year()) {
    let shown = 0, changed = false;
    for (const item of roadBridgeItems) {
      const visible = item.from <= y && y <= item.to;
      if (item.group.visible !== visible) {
        item.group.visible = visible;
        changed = true;
      }
      if (visible) shown++;
    }
    roadBridgeModelsShown = shown;
    if (changed) map.triggerRepaint();
  }

  async function ensureRoadBridgeModels() {
    if (!roadBridgeModelsOn || !roadBridgeCandidates.length ||
        (!preloading && map.getZoom() < ROAD_BRIDGE_MODEL_MIN_ZOOM - 0.4)) return;
    const y = year(), view = preloading ? DRAW_AREA : paddedView(), centre = map.getCenter();
    const wanted = roadBridgeCandidates.filter(f => {
      if (roadBridgeState.has(f)) return false;
      const p = f.properties || {}, anchor = railwayAnchor(f);
      if (!anchor || !inBounds(anchor, view)) return false;
      const from = toYear(p.from_year) ?? -99999;
      const to = toYear(p.to_year) ?? 99999;
      return preloading || (from <= y && y <= to);
    });
    if (!wanted.length) return;
    wanted.sort((a, b) => {
      const aa = railwayAnchor(a), bb = railwayAnchor(b);
      return (aa[0] - centre.lng) ** 2 + (aa[1] - centre.lat) ** 2
        - ((bb[0] - centre.lng) ** 2 + (bb[1] - centre.lat) ** 2);
    });
    wanted.forEach(f => roadBridgeState.set(f, 'loading'));
    roadBridgeModelsPending += wanted.length;

    try {
      await ensureTerrainReady();
      if (!hf) throw new Error('Terrain heightfield is unavailable');
    } catch (err) {
      wanted.forEach(f => roadBridgeState.set(f, 'failed'));
      roadBridgeModelsPending -= wanted.length;
      for (const f of wanted) roadBridgeFailures.push({ id: f.properties?.id, message: err?.message || String(err) });
      console.warn('Terrain unavailable while placing road bridges:', err);
      updateStatus();
      return;
    }

    let loader;
    try {
      gltfLoaderPromise ||= (async () => {
        const [{ GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }] = await Promise.all([
          import('three/addons/loaders/GLTFLoader.js'),
          import('three/addons/loaders/DRACOLoader.js'),
          import('three/addons/libs/meshopt_decoder.module.js'),
        ]);
        return new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO_PATH)).setMeshoptDecoder(MeshoptDecoder);
      })();
      loader = await gltfLoaderPromise;
    } catch (err) {
      wanted.forEach(f => roadBridgeState.set(f, 'failed'));
      roadBridgeModelsPending -= wanted.length;
      for (const f of wanted) roadBridgeFailures.push({ id: f.properties?.id, message: err?.message || String(err) });
      console.warn('GLTFLoader unavailable for road bridges:', err);
      updateStatus();
      return;
    }

    let next = 0;
    const worker = async () => {
      while (next < wanted.length) {
        const f = wanted[next++], p = f.properties || {}, url = roadBridgeModelUrl(f);
        try {
          const gltf = await loader.loadAsync(url);
          const sourceScene = gltf.scene;
          const anchor = railwayAnchor(f);
          if (!anchor) throw new Error('Road bridge manifest has no valid model anchor');
          const [e, n] = frame.toLocal(anchor[0], anchor[1]);
          const sampledHeight = hf.sampleMerc(mercX(anchor[0]), mercY(anchor[1]));
          const terrainGround = Number.isFinite(sampledHeight) ? sampledHeight : 0;
          const bridgeSource = isBridgeValue(p.bridge)
            ? manifestBridgeSource(p)
                || (p.src != null ? roadFeatureBySource.get(String(p.src)) : null)
                || (p.id != null ? roadFeatureById.get(String(p.id)) : null)
            : null;
          const bridgeProfile = bridgeSource ? makeBridgeElevationProfile(bridgeSource, e, n) : null;
          const ground = bridgeProfile ? bridgeProfile.anchorHeight : terrainGround;
          conformRailwaySceneToTerrain(sourceScene, e, n, ground, bridgeProfile);
          const dz = Number.isFinite(Number(p.model_dz)) ? Number(p.model_dz) : 0;
          const scaleValue = Number(p.model_scale);
          const scale = Number.isFinite(scaleValue) && scaleValue !== 0 ? scaleValue : 1;
          const rotationY = -(Number(p.model_rot) || 0) * Math.PI / 180;
          const modelTransform = new THREE.Matrix4().compose(
            new THREE.Vector3(0, 0, 0),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotationY, 0)),
            new THREE.Vector3(scale, scale, scale)
          );
          const placement = new THREE.Matrix4().makeTranslation(e, n, ground + dz).multiply(rotX).multiply(modelTransform);
          const holder = new THREE.Group();
          holder.name = `road-bridge-${p.id ?? 'unknown'}`;
          holder.matrixAutoUpdate = false;
          holder.matrix.copy(placement);
          holder.add(sourceScene);
          const from = toYear(p.from_year) ?? -99999;
          const to = toYear(p.to_year) ?? 99999;
          holder.visible = from <= year() && year() <= to;
          roadBridgeRoot.add(holder);
          roadBridgeItems.push({ id: p.id, name: p.name, from, to, group: holder, props: p, url });
          roadBridgeState.set(f, 'ok');
        } catch (err) {
          roadBridgeState.set(f, 'failed');
          const detail = { id: p.id, path: p.model, url, message: err?.message || String(err) };
          roadBridgeFailures.push(detail);
          console.warn(`Road bridge mesh failed for ${p.id} (${p.model}; resolved ${url}):`, err);
        }
        roadBridgeModelsPending--;
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, wanted.length) }, worker));
    updateRoadBridgeVisibility();
    updateStatus();
    map.triggerRepaint();
  }

  // Border models are generated from borders.geojson into one GLB per line feature.
  // Each vertex is shifted to the LiDAR terrain, so hedges, walls, bushes and fences
  // follow local slopes instead of floating over hollows or cutting through ridges.
  function borderAnchor(feature) {
    const p = feature.properties || {};
    const coords = feature.geometry?.type === 'Point' ? feature.geometry.coordinates : [];
    const lon = Number(p.model_lon != null ? p.model_lon : coords[0]);
    const lat = Number(p.model_lat != null ? p.model_lat : coords[1]);
    return Number.isFinite(lon) && Number.isFinite(lat) ? [lon, lat] : null;
  }
  function conformBorderSceneToTerrain(sourceScene, anchorE, anchorN, anchorGround) {
    sourceScene.updateMatrixWorld(true);
    const rootInverse = sourceScene.matrixWorld.clone().invert();
    const localPoint = new THREE.Vector3();
    sourceScene.traverse(node => {
      if (!node.isMesh || !node.geometry?.attributes?.position) return;
      const geometry = node.geometry, positions = geometry.attributes.position;
      const nodeToRoot = rootInverse.clone().multiply(node.matrixWorld);
      const rootToNode = nodeToRoot.clone().invert();
      for (let i = 0; i < positions.count; i++) {
        localPoint.fromBufferAttribute(positions, i).applyMatrix4(nodeToRoot);
        const terrain = heightAt(anchorE + localPoint.x, anchorN - localPoint.z);
        if (Number.isFinite(terrain)) localPoint.y += terrain - anchorGround;
        localPoint.applyMatrix4(rootToNode);
        positions.setXYZ(i, localPoint.x, localPoint.y, localPoint.z);
      }
      positions.needsUpdate = true;
      geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
    });
    sourceScene.updateMatrixWorld(true);
  }
  function updateBorderVisibility(y = year()) {
    let shown = 0, changed = false;
    for (const item of borderItems) {
      const visible = item.from <= y && y <= item.to;
      if (item.group.visible !== visible) { item.group.visible = visible; changed = true; }
      if (visible) shown++;
    }
    borderModelsShown = shown;
    if (changed) map.triggerRepaint();
  }
  async function ensureBorderModels() {
    if (!borderModelsOn || !borderCandidates.length || (!preloading && map.getZoom() < BORDER_MODEL_MIN_ZOOM - 0.4)) return;
    const y = year(), view = preloading ? DRAW_AREA : paddedView(), centre = map.getCenter();
    const wanted = borderCandidates.filter(f => {
      if (borderState.has(f)) return false;
      const p = f.properties || {}, anchor = borderAnchor(f);
      const from = p.from_year == null ? -99999 : Number(p.from_year), to = p.to_year == null ? 99999 : Number(p.to_year);
      // Preload every border model in the project area, regardless of its date range.
      if ((!preloading && !(from <= y && y <= to)) || !anchor) return false;
      const b = p.model_bbox;
      const overlaps = Array.isArray(b) && b.length === 4
        ? b[0] <= view[2] && b[2] >= view[0] && b[1] <= view[3] && b[3] >= view[1]
        : anchor[0] >= view[0] && anchor[0] <= view[2] && anchor[1] >= view[1] && anchor[1] <= view[3];
      return overlaps;
    });
    if (!wanted.length) return;
    wanted.sort((a,b) => {
      const aa=borderAnchor(a), bb=borderAnchor(b);
      return (aa[0]-centre.lng)**2+(aa[1]-centre.lat)**2 - ((bb[0]-centre.lng)**2+(bb[1]-centre.lat)**2);
    });
    wanted.forEach(f => borderState.set(f,'loading'));
    borderModelsPending += wanted.length;
    try { await ensureTerrainReady(); if (!hf) throw new Error('Terrain heightfield is unavailable'); }
    catch (err) {
      wanted.forEach(f => { borderState.set(f,'failed'); borderFailures.push({id:f.properties?.id,message:err?.message||String(err)}); });
      borderModelsPending -= wanted.length; console.warn('Terrain unavailable while placing border models:',err); updateStatus(); return;
    }
    let loader;
    try {
      gltfLoaderPromise ||= (async () => {
        const [{ GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }] = await Promise.all([
          import('three/addons/loaders/GLTFLoader.js'), import('three/addons/loaders/DRACOLoader.js'),
          import('three/addons/libs/meshopt_decoder.module.js')
        ]);
        return new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO_PATH)).setMeshoptDecoder(MeshoptDecoder);
      })();
      loader = await gltfLoaderPromise;
    } catch (err) {
      wanted.forEach(f => { borderState.set(f,'failed'); borderFailures.push({id:f.properties?.id,message:err?.message||String(err)}); });
      borderModelsPending -= wanted.length; console.warn('GLTFLoader unavailable for border models:',err); updateStatus(); return;
    }
    let next = 0;
    const worker = async () => {
      while (next < wanted.length) {
        const f = wanted[next++], p = f.properties || {}, url = borderModelUrl(f);
        try {
          const gltf = await loader.loadAsync(url), sourceScene = gltf.scene;
          const anchor = borderAnchor(f); if (!anchor) throw new Error('Border manifest has no valid model anchor');
          const [e,n] = frame.toLocal(anchor[0],anchor[1]);
          const sampled = hf.sampleMerc(mercX(anchor[0]),mercY(anchor[1]));
          const ground = Number.isFinite(sampled) ? sampled : 0;
          conformBorderSceneToTerrain(sourceScene,e,n,ground);
          const scaleValue=Number(p.model_scale), scale=Number.isFinite(scaleValue)&&scaleValue!==0?scaleValue:1;
          const rotationY=-(Number(p.model_rot)||0)*Math.PI/180;
          const transform=new THREE.Matrix4().compose(new THREE.Vector3(),new THREE.Quaternion().setFromEuler(new THREE.Euler(0,rotationY,0)),new THREE.Vector3(scale,scale,scale));
          const dz=Number.isFinite(Number(p.model_dz))?Number(p.model_dz):0;
          const placement=new THREE.Matrix4().makeTranslation(e,n,ground+dz).multiply(rotX).multiply(transform);
          const holder=new THREE.Group(); holder.name=`border-${p.kind||'unknown'}-${p.id??'unknown'}`;
          holder.matrixAutoUpdate=false; holder.matrix.copy(placement); holder.add(sourceScene);
          const from=p.from_year==null?-99999:Number(p.from_year), to=p.to_year==null?99999:Number(p.to_year);
          holder.visible=from<=year()&&year()<=to; borderRoot.add(holder);
          borderItems.push({id:p.id,name:p.name,kind:p.kind,from,to,group:holder,props:p,url}); borderState.set(f,'ok');
        } catch(err) {
          borderState.set(f,'failed'); const detail={id:p.id,kind:p.kind,path:p.model,url,message:err?.message||String(err)};
          borderFailures.push(detail); console.warn(`Border model failed for ${p.id} (${p.model}; resolved ${url}):`,err);
        }
        borderModelsPending--;
      }
    };
    await Promise.all(Array.from({length:Math.min(4,wanted.length)},worker));
    updateBorderVisibility(); updateStatus(); map.triggerRepaint();
  }

  // ---- Street lamps ----------------------------------------------------------------------------------------------
  // Every centreline whose road polygon has a "lamps" field gets lamps at the spacing of each period it was lit in. All the
  // lamps of one model share one InstancedMesh per sub-mesh, and the year slider just changes which instances are drawn.
  // Lamp GLBs follow the window-material naming contract (window_glow_lamp / window_glow_bright / window_glass), so the
  // lanterns light up in night mode like the building windows: dim orange before the electric cutoff, full glow after.
  // GLB convention: Y up, origin at the foot of the post, lantern arm pointing along +X.
  function flagYes(v) { return v === true || v === 1 || /^(yes|true|1|viaduct|aqueduct|movable|cantilever|suspension|arch)/i.test(String(v ?? '')); }

  function computeLampPlacements() {
    const out = [];
    const hash = new Map();                                        // coarse grid for de-duplicating overlapping polygons
    const cellOf = (e, n) => `${Math.floor(e / LAMP_DEDUPE_M)},${Math.floor(n / LAMP_DEDUPE_M)}`;
    const dupe = (type, e, n, lo, hi) => {
      const ci = Math.floor(e / LAMP_DEDUPE_M), cj = Math.floor(n / LAMP_DEDUPE_M);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        for (const o of hash.get(`${ci + i},${cj + j}`) || [])
          if (o.type === type && o.lo <= hi && lo <= o.hi && Math.hypot(o.e - e, o.n - n) < LAMP_DEDUPE_M) return true;
      }
      return false;
    };
    for (const f of lampCandidates) {
      const p = f.properties || {}, spec = lampSpecOf(p), cls = String(p.cls || '').toLowerCase();
      const halfW = p._road_halfwidth || LAMP_FALLBACK_HALFWIDTH[cls] || 2.5;
      const off = halfW + (spec.offset ?? LAMP_KERB_OFFSET);
      const roadLo = Number.isFinite(p._road_from) ? p._road_from : -99999, roadHi = Number.isFinite(p._road_to) ? p._road_to : 99999;
      const lo0 = Math.max(roadLo, spec.from ?? -99999), hi0 = Math.min(roadHi, spec.to ?? 99999);
      // the periods this road is lit in: a forced lamp_type has one period (from lamps_from_year, else the first era's start)
      const eras = spec.type
        ? [{ type: spec.type, from: spec.from ?? LAMP_ERAS[0].from, to: 99999 }]
        : LAMP_ERAS.map(e => ({ type: (e.minorType && cls === 'minor') ? e.minorType : e.type, from: e.from, to: e.to }));
      const g = f.geometry;
      const lines = g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : [];
      for (const line of lines) {
        let pts = [], cum = [0];
        for (const c of line) {
          const [e, n] = frame.toLocal(Number(c[0]), Number(c[1]));
          if (!Number.isFinite(e) || !Number.isFinite(n)) continue;
          const last = pts[pts.length - 1];
          if (last) { const d = Math.hypot(e - last[0], n - last[1]); if (d < 0.25) continue; cum.push(cum[cum.length - 1] + d); }
          pts.push([e, n]);
        }
        if (pts.length < 2) continue;
        // canonical direction (west->east, or south->north for N-S roads) so "left"/"right" mean the same thing every time
        const dE = pts[pts.length - 1][0] - pts[0][0], dN = pts[pts.length - 1][1] - pts[0][1];
        if (Math.abs(dE) >= Math.abs(dN) ? dE < 0 : dN < 0) {
          pts = pts.slice().reverse();
          const L = cum[cum.length - 1]; cum = cum.map(v => L - v).reverse();
        }
        const len = cum[cum.length - 1];
        let seg = 0;
        const at = s => {                                          // point at distance s along the line
          s = Math.max(0, Math.min(len, s));
          while (seg > 0 && cum[seg] > s) seg--;
          while (seg < pts.length - 2 && cum[seg + 1] < s) seg++;
          const t = (s - cum[seg]) / Math.max(1e-6, cum[seg + 1] - cum[seg]);
          return [pts[seg][0] + (pts[seg + 1][0] - pts[seg][0]) * t, pts[seg][1] + (pts[seg + 1][1] - pts[seg][1]) * t];
        };
        for (const era of eras) {
          const lo = Math.max(lo0, era.from), hi = Math.min(hi0, era.to - 1);
          if (lo > hi) continue;
          const spacing = spec.spacing ?? LAMP_SPACING_M[era.type] ?? 35;
          const usable = len - 2 * LAMP_END_MARGIN;
          if (usable < 0) continue;
          const n = Math.floor(usable / spacing) + 1, step = n > 1 ? usable / (n - 1) : 0;
          let sides = spec.sides;
          if (sides === 'auto') sides = halfW * 2 >= 6 ? 'alternate' : 'left';       // wide roads staggered, narrow ones one side
          for (let k = 0; k < n; k++) {
            const s = n > 1 ? LAMP_END_MARGIN + k * step : len / 2;
            const a = at(s - 3), b = at(s + 3), c = at(s);        // tangent smoothed over 6 m, so a jagged traced line doesn't wobble the lamps
            const tl = Math.hypot(b[0] - a[0], b[1] - a[1]); if (tl < 1e-6) continue;
            const tx = (b[0] - a[0]) / tl, ty = (b[1] - a[1]) / tl;
            const pickSides = sides === 'both' ? ['left', 'right'] : sides === 'alternate' ? [k % 2 === 0 ? 'left' : 'right'] : [sides];
            for (const side of pickSides) {
              const nx = side === 'left' ? -ty : ty, ny = side === 'left' ? tx : -tx;   // outward normal on that side
              const e = c[0] + nx * off, nn = c[1] + ny * off;
              if (dupe(era.type, e, nn, lo, hi)) continue;
              const z = Number(heightAt(e, nn)); if (!Number.isFinite(z)) continue;
              const rec = { type: era.type, e, n: nn, z, yaw: Math.atan2(-ny, -nx), lo, hi };     // arm (+X) points back at the road
              out.push(rec);
              const key = cellOf(e, nn); (hash.get(key) || hash.set(key, []).get(key)).push(rec);
            }
          }
        }
      }
    }
    return out;
  }

  async function ensureLamps() {
    if (!lampsOn || !lampCandidates.length || lampState !== 'idle') return;
    if (!preloading && map.getZoom() < LAMP_MIN_ZOOM - 0.4) return;
    lampState = 'loading';
    try {
      await ensureTerrainReady(); if (!hf) throw new Error('Terrain heightfield is unavailable');
      const placements = computeLampPlacements();
      if (!placements.length) { lampState = 'ready'; updateStatus(); return; }
      gltfLoaderPromise ||= (async () => {
        const [{ GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }] = await Promise.all([
          import('three/addons/loaders/GLTFLoader.js'), import('three/addons/loaders/DRACOLoader.js'),
          import('three/addons/libs/meshopt_decoder.module.js')
        ]);
        return new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO_PATH)).setMeshoptDecoder(MeshoptDecoder);
      })();
      const loader = await gltfLoaderPromise;
      const types = [...new Set(placements.map(x => x.type))];
      await Promise.all(types.map(async type => {
        const items = placements.filter(x => x.type === type).map(x => ({
          base: new THREE.Matrix4().makeTranslation(x.e, x.n, x.z).multiply(rotX).multiply(new THREE.Matrix4().makeRotationY(x.yaw)),
          lo: x.lo, hi: x.hi,
        }));
        const url = new URL(`${LAMP_MODEL_DIR}lamp_${type}.glb`, BASE); url.searchParams.set('assetrev', LAMP_ASSET_REVISION);
        try {
          const gltf = await loader.loadAsync(url.href), root = gltf.scene;
          root.updateMatrixWorld(true);
          const inv = root.matrixWorld.clone().invert(), meshes = [], seen = new Set();
          root.traverse(node => {
            if (!node.isMesh || !node.geometry) return;
            const mat = Array.isArray(node.material) ? node.material : [node.material];
            for (const m of mat) if (m && !seen.has(m.uuid)) { seen.add(m.uuid); registerWindowMaterial(m); }   // lanterns glow at night
            const im = new THREE.InstancedMesh(node.geometry, node.material, items.length);
            im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            im.frustumCulled = false; im.count = 0; im.castShadow = false; im.receiveShadow = false;
            im.name = `lamp-${type}-${node.name || meshes.length}`;
            meshes.push({ im, local: inv.clone().multiply(node.matrixWorld) });
            lampRoot.add(im);
          });
          if (!meshes.length) throw new Error('no meshes in model');
          lampGroups.set(type, { items, meshes, sig: '' });
        } catch (err) {
          lampFailures.push({ type, url: url.href, message: err?.message || String(err) });
          console.warn(`Street lamp model failed (${type}; ${url.href}):`, err);
        }
      }));
      lampTotal = [...lampGroups.values()].reduce((a, g) => a + g.items.length, 0);
      lampState = 'ready';
    } catch (err) {
      lampState = 'failed'; lampFailures.push({ message: err?.message || String(err) });
      console.warn('Street lamps could not be placed:', err);
    }
    updateLampVisibility(); updateStatus(); map.triggerRepaint();
  }
  // Writes only the lamps whose period includes the current year into each instanced mesh (skipped if nothing changed).
  function updateLampVisibility(y = year()) {
    let shown = 0, changed = false;
    for (const g of lampGroups.values()) {
      let c = 0, sig = 0;
      for (let i = 0; i < g.items.length; i++) { const it = g.items[i]; if (it.lo <= y && y <= it.hi) { c++; sig = (Math.imul(sig, 31) + i + 1) | 0; } }
      shown += c;
      const key = c + ':' + sig;
      if (key === g.sig) continue;
      g.sig = key; changed = true;
      let k = 0;
      for (const it of g.items) {
        if (!(it.lo <= y && y <= it.hi)) continue;
        for (const m of g.meshes) m.im.setMatrixAt(k, lampTmp.multiplyMatrices(it.base, m.local));
        k++;
      }
      for (const m of g.meshes) { m.im.count = c; m.im.instanceMatrix.needsUpdate = true; }
    }
    lampsShown = shown;
    if (changed) map.triggerRepaint();
  }

  // Outside the opening preload, fetch newly needed building models lazily. During startup,
  // preloading bypasses the date filter so every historical model in the project area is loaded.
  // Models are prepared in two passes: first canonicalise materials and inspect all geometry,
  // then allocate exact-capacity global batches shared across the entire load wave.
  async function ensureModels() {
    if (!modelCandidates.length || (!preloading && map.getZoom() < TIER.modelMinZoom - 0.5)) return;
    const y = year(), view = preloading ? DRAW_AREA : paddedView(), cen = map.getCenter();
    const wanted = modelCandidates.filter(f => {
      if (modelState.has(f)) return false;
      const p = f.properties;
      const from = p.from_year == null ? MODERN_FROM : Number(p.from_year);
      const to = p.to_year == null ? 99999 : Number(p.to_year);
      return (preloading || (from <= y && y <= to)) && inBounds(centroid(f.geometry), view);
    });
    if (!wanted.length) return;
    const d2 = f => { const [x, yy] = centroid(f.geometry); return (x - cen.lng) ** 2 + (yy - cen.lat) ** 2; };
    wanted.sort((a, b) => d2(a) - d2(b));
    wanted.forEach(f => modelState.set(f, 'loading'));
    modelsPending += wanted.length;

    try {
      await ensureTerrainReady();
      if (!hf) throw new Error('Terrain heightfield is unavailable');
    } catch (err) {
      wanted.forEach(f => modelState.set(f, 'failed'));
      modelFailed += wanted.length;
      modelsPending -= wanted.length;
      console.warn('Terrain was unavailable while placing building models:', err);
      updateStatus();
      return;
    }

    let loader;
    try {
      gltfLoaderPromise ||= (async () => {
        const [{ GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }] = await Promise.all([
          import('three/addons/loaders/GLTFLoader.js'),
          import('three/addons/loaders/DRACOLoader.js'),
          import('three/addons/libs/meshopt_decoder.module.js'),
        ]);
        return new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO_PATH)).setMeshoptDecoder(MeshoptDecoder);
      })();
      loader = await gltfLoaderPromise;
    } catch (err) {
      console.warn('GLTFLoader could not be loaded; keeping the extruded boxes:', err);
      wanted.forEach(f => modelState.set(f, 'failed'));
      modelFailed += wanted.length; modelsPending -= wanted.length; updateStatus();
      return;
    }

    const loadScene = url => {
      let promise = modelCache.get(url);
      if (!promise) modelCache.set(url, promise = loader.loadAsync(url).then(g => {
        // Keep any glTF animation clips with the scene so animated GLBs can play (see addStandaloneModel).
        g.scene.userData.animations = g.animations || [];
        return g.scene;
      }));
      return promise;
    };
    const urlCounts = new Map();
    for (const feature of wanted) {
      const url = modelUrl(feature);
      urlCounts.set(url, (urlCounts.get(url) || 0) + 1);
    }
    const urls = [...urlCounts.keys()];
    const sourceScenes = new Map(), templates = new Map(), loadFailures = new Map();
    let nextUrl = 0;
    const prepareWorker = async () => {
      while (nextUrl < urls.length) {
        const url = urls[nextUrl++];
        try {
          const sourceScene = await loadScene(url);
          if (!modelMaterialDiagnostics.has(url)) scanWindowMaterialsInScene(sourceScene, url);
          canonicaliseMaterialsInScene(sourceScene);
          const template = await getModelTemplate(url, sourceScene);
          sourceScenes.set(url, sourceScene);
          templates.set(url, template);
        } catch (err) {
          loadFailures.set(url, err);
          console.warn(`Could not prepare building model ${url}:`, err);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(MODEL_CONCURRENCY, urls.length) }, prepareWorker));

    // One shared batch per canonical material + vertex layout for this complete load wave.
    // Templates stay URL-specific only for their source geometry and per-mesh transforms.
    const batchBindings = allocateSharedModelBatches(templates, urlCounts);
    const flush = () => {
      for (const batch of modelBatches) { batch.computeBoundingBox(); batch.computeBoundingSphere(); }
      updateModelVisibility(); syncBuildingFootprints(); updateStatus();
    };

    for (let i = 0; i < wanted.length; i++) {
      const feature = wanted[i], p = feature.properties, url = modelUrl(feature);
      const sourceScene = sourceScenes.get(url), template = templates.get(url);
      try {
        const failure = loadFailures.get(url);
        if (failure) throw failure;
        if (!sourceScene || !template) throw new Error('Model scene or prepared template is unavailable');
        const ll = centroid(feature.geometry), [e, n] = frame.toLocal(ll[0], ll[1]);
        const sampledHeight = hf.sampleMerc(mercX(ll[0]), mercY(ll[1]));
        const item = { id: p.id, lngLat: ll, e, n, z: Number.isFinite(sampledHeight) ? sampledHeight : 0,
          dz: Number(p.model_dz) || 0,
          scale: Number(p.model_scale) || 1,
          rotationY: -(Number(p.model_rot) || 0) * Math.PI / 180,
          rootPosition: template.rootPosition,
          rootRotation: template.rootRotation,
          from: p.from_year == null ? MODERN_FROM : Number(p.from_year),
          to: p.to_year == null ? 99999 : Number(p.to_year),
          visible: false, props: p, instances: [], fallbackObject: null, chimneyPoints: [], smokeParticleRanges: [],
          lightPoints: [], lampLightGroup: null };

        if (template.fallbackReason || !template.entries.length) {
          addStandaloneModel(item, sourceScene, template.fallbackReason || 'GLB contains no batchable mesh geometry');
        } else {
          try {
            for (const entry of template.entries) {
              const batch = batchBindings.get(entry);
              if (!batch) throw new Error(`No shared batch was allocated for material/layout ${entry.batchKey}`);
              const batchId = batch.addGeometry(entry.geometry);
              const ref = { batch, batchId, meshMatrix: entry.meshMatrix, geometry: entry.geometry };
              item.instances.push(ref);
              batch.userData.itemsByBatchId.set(batchId, item);
              batch.setVisibleAt(batchId, false);
            }
            setModelMatrix(item);
          } catch (batchError) {
            discardPartialBatchEntries(item);
            addStandaloneModel(item, sourceScene, `Shared BatchedMesh rejected this GLB: ${batchError.message || batchError}`);
          }
        }
        modelItems.push(item);
        modelIds.push(p.id);
        modelState.set(feature, 'ok'); modelOk++;
        const markerUrl = chimneyModelUrl(feature);
        if (markerUrl) loadChimneyMarkerPoints(markerUrl, loader).then(points => {
          if (!points.length) return;
          const buildingTransform = modelBaseMatrix(item);
          item.chimneyPoints = points.map(point => point.clone().applyMatrix4(buildingTransform));
          scheduleSmokeRebuild();
        });
        const lightsUrl = lightMarkerModelUrl(feature);
        if (lightsUrl) loadLightMarkerPoints(lightsUrl, loader).then(points => {
          if (!points.length) return;
          console.info(`Loaded ${points.length} lamp marker(s) for building ${item.id}`);
          createLampLights(item, points);
        });
      } catch (err) {
        modelState.set(feature, 'failed'); modelFailed++;
        const detail = { id: p.id, path: p.model, url, message: err?.message || String(err) };
        modelFailureDetails.push(detail);
        console.warn(`Model failed for ${p.id} (${p.model}; resolved ${url}); keeping the extruded box:`, err);
      }
      modelsPending--;
      if (!preloading && (i + 1) % 25 === 0) {
        for (const batch of modelBatches) { batch.computeBoundingBox(); batch.computeBoundingSphere(); }
        updateModelVisibility(); syncBuildingFootprints(); updateStatus();
      }
      if (i && i % 40 === 0) await tick();
    }
    // Bounding volumes are calculated once after the whole batch wave has been inserted.
    flush();
  }

  // ============================================================ date filtering
  let lastApplyMs = 0;

  // Flat footprints are only needed where there is no detailed GLB on screen: buildings without a model always
  // keep theirs, and a model's footprint is hidden once the camera is close enough for its GLB to be drawn
  // (and the GLB has loaded, so a missing or failed model still leaves its footprint).
  let footprintKey = '';
  function syncBuildingFootprints(y = year()) {
    if (!map.getLayer('master-footprints')) return;
    const hide = map.getZoom() >= TIER.modelMinZoom ? modelIds : [];
    const key = `${y}|${hide.length}`;
    if (key === footprintKey) return;
    footprintKey = key;
    const dateFilter = buildingDateF(y);
    map.setFilter('master-footprints', hide.length
      ? ['all', ...dateFilter, ['!', ['in', ['get', 'id'], ['literal', hide]]]]
      : ['all', ...dateFilter], { validate: false });
  }

  // Each source is re-filtered only when the year crosses one of its own change points.
  function applyFilters(force) {
    const y = year();
    const s = { base: slotOf(basePts, y), roads: slotOf(roadPts, y), forests: slotOf(forestPts, y), buildings: slotOf(buildingPts, y) };
    if (force || s.roads !== slots.roads) {
      const roadFilters = roadAreaFilters(y);
      ROAD_AREA_LAYERS.forEach(d => map.getLayer(d.id) && map.setFilter(d.id, roadFilters[d.filterKey], { validate: false }));
      setPavementFilters(y);
      setVergeFilter(y);
      setConfFilters('roads', y);
    }
    if (force || s.base !== slots.base) {
      const df = dateF(y);
      baseDefs.forEach(d => map.getLayer(d.id) && map.setFilter(d.id, ['all', d.kf, ...df], { validate: false }));
      for (const look of fieldTexLooks)
        if (map.getLayer(fieldTexId(look))) map.setFilter(fieldTexId(look), fieldTexFilter(look, df), { validate: false });
      if (map.getLayer('base-fields-outline')) map.setFilter('base-fields-outline', ['all', K('fields'), ...df], { validate: false });
      for (const d of RIG_LAYERS) if (map.getLayer(d.id)) map.setFilter(d.id, rigFilter(d, df), { validate: false });
      if (map.getLayer('urban-ground')) map.setFilter('urban-ground', ['all', ['==', ['get', 'kind'], 'urban'], ...df], { validate: false });
      setBankFilters(y);
      if (map.getLayer('grass-texture')) map.setFilter('grass-texture', ['all', K('green'), ['!', ['in', ['get', 'cls'], ['literal', NO_GRASS_TEXTURE]]], ...df], { validate: false });
    }
    if (force || s.forests !== slots.forests) {
      // forests: same rule as buildings. (The trees themselves are filtered on the GPU by Uni.uYear.)
      if (map.getLayer('forest-floor')) map.setFilter('forest-floor', ['all', ...forestDateF(y)], { validate: false });
      if (map.getLayer('forest-litter')) map.setFilter('forest-litter', ['all', ...forestDateF(y), ['!=', ['get', 'tree_type'], 'conifer']], { validate: false });
      if (map.getLayer('forest-needles')) map.setFilter('forest-needles', ['all', ...forestDateF(y), ['==', ['get', 'tree_type'], 'conifer']], { validate: false });
    }
    if (force || s.buildings !== slots.buildings) {
      syncBuildingFootprints(y);
      setConfFilters('buildings', y);
      SHADOW_LAYER_IDS.forEach(id => map.getLayer(id) && map.setFilter(id, ['all', ...buildingDateF(y)], { validate: false }));
      updateModelVisibility();
    }
    Object.assign(slots, s);
  }

  $('confVis').addEventListener('change', e => {
    CONF_LAYERS.forEach(d => map.getLayer(d.id) && map.setLayoutProperty(d.id, 'visibility', e.target.checked ? 'visible' : 'none'));
    map.triggerRepaint();
  });

  // ============================================================ historic maps
  let lastActiveMapsText = null;
  function updateHistoricMaps() {
    const y = year(), active = [];
    histMaps.forEach(m => {
      const on = m.from_year <= y && y <= m.to_year;
      if (m._visible !== on) {
        map.setLayoutProperty(m.layerId, 'visibility', on ? 'visible' : 'none');
        m._visible = on;
      }
      if (on) active.push(m.name || m.tiles);
    });
    const label = histMaps.length
      ? (active.length ? 'Map: ' + active.join('; ') : 'No historic map for this year') : '';
    if (label !== lastActiveMapsText) {
      $('activeMaps').textContent = label;
      lastActiveMapsText = label;
    }
  }
  $('mapOpacity').addEventListener('input', e =>
    histMaps.forEach(m => map.setPaintProperty(m.layerId, 'raster-opacity', parseFloat(e.target.value))));

  // ============================================================ annual year slider
  // While scrubbing, apply the current year at a capped cadence. This keeps the map visibly
  // developing beneath the slider without making every pointer event rebuild MapLibre filters.
  // applyFilters() still touches each source only when its precomputed change-point slot changes.
  // Colour and pattern of the field layers for the current season.
  function applyFieldLook() {
    // The images must exist before the layer asks for them: a pattern that is missing while a tile is built either draws
    // as flat colour or forces that tile to rebuild once the image turns up. After prewarming this costs nothing.
    fieldTextures.ensure(currentSeason);
    seasonPaint('base-fields-base', 'fill-color', fieldColour(currentSeason));
    const season = currentSeason;
    seasonPatterns(() => {
      if (currentSeason !== season) return;
      for (const look of fieldTexLooks)
        if (map.getLayer(fieldTexId(look))) map.setPaintProperty(fieldTexId(look), 'fill-pattern', fieldPatternOf(look, season));
    });
    for (const d of RIG_LAYERS) seasonPaint(d.id, 'line-color', rigColour(currentSeason, d.colour));
  }
  // Tell the map what each field is showing this year. Only fields whose look changed are touched.
  function syncFieldLooks(force = false) {
    const y = year(), early = y < FIELD_ERA_CUT;
    if (early !== rigShown) {                                   // the curved ridges exist only before the cut: opacity, so no tile rebuild
      rigShown = early;
      for (const d of RIG_LAYERS) if (map.getLayer(d.id)) map.setPaintProperty(d.id, 'line-opacity', rigOpacity(d));
    }
    for (const f of fieldFeatures) {
      const id = f.properties._fid, now = fieldCropAt(fieldLookById.get(id), y).look;
      if (!force && fieldLookShown.get(id) === now) continue;
      fieldLookShown.set(id, now);
      map.setFeatureState({ source: 'base', id }, { look: now });
    }
  }
  function onYearChange(force = false) {
    const t0 = performance.now();
    updateTimelineLabel();
    Uni.uYear.value = year();
    syncFieldLooks();
    updateFarmLifeVisibility();
    refreshWindowEra();
    const buildingsChanged = force || slotOf(buildingPts, year()) !== slots.buildings;
    if (map.getLayer('urban-ground')) {
      const us = slotOf(urbanHardPts, year());
      if (force || us !== urbanSlot) {
        urbanSlot = us;
        map.setPaintProperty('urban-ground', 'fill-color', urbanGroundColour(year()), { validate: false });
        map.setPaintProperty('urban-ground', 'fill-outline-color', urbanGroundOutline(year()), { validate: false });
      }
    }
    applyFilters(force);
    updateRailwayVisibility();
    ensureRailwayModels();
    updateRoadBridgeVisibility();
    ensureRoadBridgeModels();
    updateBorderVisibility();
    ensureBorderModels();
    updateLampVisibility();
    ensureLamps();
    for (let i = activeTrains.length - 1; i >= 0; i--) {
      const route = activeTrains[i].route;
      if (year() < route.from || year() > route.to) removeActiveTrain(i);
    }
    ensureTrainTraffic();
    updateHistoricMaps();
    renderEvents();
    scheduleSoundscapeUpdate();
    // Model candidates are scanned only when a building visibility boundary is crossed.
    // Camera movement has its own moveend hook, so ordinary years do not rescan all models.
    if (buildingsChanged) ensureModels();
    map.triggerRepaint();
    lastApplyMs = performance.now() - t0;
  }

  const SCRUB_APPLY_MS = 110;
  let lastScrubApply = 0, scrubTimer = null;
  function scrubTimeline() {
    updateTimelineLabel();                         // the numeric label remains immediate
    const now = performance.now();
    const wait = Math.min(400, Math.max(SCRUB_APPLY_MS, 2 * lastApplyMs)) - (now - lastScrubApply);   // back off if updates are slow
    if (wait <= 0) {
      clearTimeout(scrubTimer); scrubTimer = null;
      lastScrubApply = now;
      onYearChange(false);
    } else if (scrubTimer === null) {
      scrubTimer = setTimeout(() => {
        scrubTimer = null;
        lastScrubApply = performance.now();
        onYearChange(false);
      }, wait);
    }
  }
  slider.addEventListener('input', scrubTimeline);
  slider.addEventListener('change', () => {
    clearTimeout(scrubTimer); scrubTimer = null;
    lastScrubApply = performance.now();
    onYearChange(false);                           // always commit the exact final year
  });

  let timelineTimer = null;
  const playButton = $('playTimeline');
  const speedSelect = $('timelineSpeed');
  const playSeasons = $('playSeasons');
  const stepSeason = (season, blendMs) => { $('season').value = season; selectSeason(season, blendMs); };
  const advanceTimeline = () => {
    if (playSeasons.checked) {
      // Seasons within each year: spring -> summer -> autumn -> winter, then the next year starts in spring.
      const blend = Math.min(SEASON_PLAY_BLEND_MAX_MS, Number(speedSelect.value) * 0.8);
      const i = SEASON_ORDER.indexOf(currentSeason);
      if (i >= 0 && i < SEASON_ORDER.length - 1) { stepSeason(SEASON_ORDER[i + 1], blend); return; }
      stepSeason(SEASON_ORDER[0], blend);
    }
    const next = timelineIndex() >= Number(slider.max) ? Number(slider.min) : timelineIndex() + 1;
    slider.value = String(next);
    onYearChange(false);
  };
  const speedLabels = [...speedSelect.options].map(o => o.textContent);
  function syncSpeedLabels() {
    const unit = playSeasons.checked ? 'season' : 'year';
    [...speedSelect.options].forEach((o, i) => { o.textContent = speedLabels[i].replace(/year$/, unit); });
    speedSelect.title = `Time per ${unit}`;
  }
  playSeasons.addEventListener('change', syncSpeedLabels);
  const scheduleTimeline = () => {
    if (timelineTimer !== null) clearInterval(timelineTimer);
    timelineTimer = setInterval(advanceTimeline, Number(speedSelect.value));
  };
  const stopTimeline = () => {
    if (timelineTimer !== null) clearInterval(timelineTimer);
    timelineTimer = null;
    playButton.textContent = '▶ Play';
    playButton.setAttribute('aria-label', 'Play timeline');
  };
  function startTimeline() {
    playButton.textContent = 'Ⅱ Pause';
    playButton.setAttribute('aria-label', 'Pause timeline');
    scheduleTimeline();
  }
  playButton.addEventListener('click', () => {
    if (timelineTimer !== null) { stopTimeline(); return; }
    startTimeline();
  });
  speedSelect.addEventListener('change', () => {
    if (timelineTimer !== null) scheduleTimeline();
  });

  // Season drift: when the year has not changed for SEASON_DRIFT_AFTER_MS, the seasons turn slowly on their own,
  // each change fading over SEASON_DRIFT_BLEND_MS. Moving the year (or picking a season) restarts the wait.
  let driftYear = null, driftYearSince = performance.now(), lastDriftAt = -Infinity;
  setInterval(() => {
    const now = performance.now(), y = year();
    if (y !== driftYear) { driftYear = y; driftYearSince = now; return; }
    if (!$('seasonDrift').checked || TOUR_MODE || timelineTimer !== null || document.hidden) return;
    const since = Math.max(driftYearSince, lastManualSeasonAt);
    if (now - since < SEASON_DRIFT_AFTER_MS) return;                                   // first change once the wait is over,
    if (lastDriftAt > since && now - lastDriftAt < SEASON_DRIFT_DWELL_MS) return;      // then one every dwell
    lastDriftAt = now;
    const i = SEASON_ORDER.indexOf(currentSeason);
    stepSeason(SEASON_ORDER[(i + 1) % SEASON_ORDER.length], SEASON_DRIFT_BLEND_MS);
  }, 1000);
  // ============================================================ toggles
  let fogNight = false;
  function applyFog(night) {
    $('map').style.backgroundColor = fogColour(night);
    if (night === fogNight || !map.getLayer('outside-fog')) return;
    fogNight = night;
    map.setPaintProperty('outside-fog', 'fill-color', fogColour(night));
    const img = map.getSource('fogImage');
    if (img && img.updateImage) img.updateImage({ url: fogImageUrl(night) });
  }
  function applyNightMode(enabled = $('nightMode').checked) {
    applyFog(enabled);
    ambientLight.intensity = enabled ? AMBIENT_NIGHT_INTENSITY : AMBIENT_DAY_INTENSITY;
    sunLight.intensity = enabled ? SUN_NIGHT_INTENSITY : SUN_DAY_INTENSITY;
    updateWindowGlowMaterials(enabled);
    updateLampLightVisibility();
    // These custom ShaderMaterials do not receive Three.js lights, so share the mode as a uniform.
    Uni.uNightMix.value = enabled ? 1 : 0;
    // The terrain, hillshade and draped ground textures are MapLibre layers, not Three.js meshes;
    // darken them with a translucent polygon under the custom Three.js scene layer.
    if (map.isStyleLoaded() && map.getLayer('night-landscape-dimmer')) {
      map.setPaintProperty('night-landscape-dimmer', 'fill-opacity', enabled ? NIGHT_LANDSCAPE_OPACITY : 0);
    }
    map.triggerRepaint();
  }
  $('nightMode').addEventListener('change', e => applyNightMode(e.target.checked));
  $('bldVis').addEventListener('change', e => {
    buildingModelsVisible = e.target.checked;
    const v = buildingModelsVisible ? 'visible' : 'none';
    ['master-footprints', ...SHADOW_LAYER_IDS].forEach(id => map.getLayer(id) && map.setLayoutProperty(id, 'visibility', v));
    updateLampLightVisibility();
    syncAnim();
    map.triggerRepaint();
  });
  $('smokeVis').addEventListener('change', e => {
    smokeOn = e.target.checked;
    syncEventSmokeVisibility();
    syncAnim();
    map.triggerRepaint();
  });
  $('texVis').addEventListener('change', e => {
    const v = e.target.checked ? 'visible' : 'none';
    ['grass-texture', 'forest-litter', 'forest-needles', ...fieldTexLooks.map(fieldTexId), ...RIG_LAYERS.map(d => d.id)].forEach(id => map.getLayer(id) && map.setLayoutProperty(id, 'visibility', v));
  });
  // A missing image can still be generated immediately, but the complete 4-state set is
  // also prepared in idle slices after the first map frame (rather than during timeline input).
  map.on('styleimagemissing', e => {
    const m = /^tex:(grass|litter|needles):(spring|summer|autumn|winter)$/.exec(e.id);
    if (m && !map.hasImage(e.id)) map.addImage(e.id, drawPattern(m[1], m[2]), { pixelRatio: 1 });
    const r = /^road:(earth|mud|gravel|cobble|asphalt|ballast):(spring|summer|autumn|winter)$/.exec(e.id);
    if (r && !map.hasImage(e.id)) map.addImage(e.id, drawRoadPattern(r[1], r[2]), { pixelRatio: 1 });
    fieldTextures.onMissing(e.id);                   // last resort only; counted in __viewer.fieldTextures
  });
  $('treeVis').addEventListener('change', e => { treesOn = e.target.checked; map.triggerRepaint(); });
  $('waterVis').addEventListener('change', e => { waterOn = e.target.checked; syncAnim(); map.triggerRepaint(); });
  $('boatVis').addEventListener('change', e => { boatsOn = e.target.checked; syncAnim(); map.triggerRepaint(); });
  $('birdVis').addEventListener('change', e => { birdsOn = e.target.checked; syncAnim(); map.triggerRepaint(); });
  $('mistVis').addEventListener('change', e => { mistOn = e.target.checked; syncAnim(); map.triggerRepaint(); });
  $('roadAreasVis').addEventListener('change', () => {
    const v = $('roadAreasVis').checked ? 'visible' : 'none';
    ROAD_AREA_LAYERS.forEach(d => map.getLayer(d.id) && map.setLayoutProperty(d.id, 'visibility', v));
    [VERGE_LAYER.id, ...PAVEMENT_LAYER_IDS].forEach(id => map.getLayer(id) && map.setLayoutProperty(id, 'visibility', v));
  });
  $('urbanGroundVis').addEventListener('change', e => {
    if (map.getLayer('urban-ground')) map.setLayoutProperty('urban-ground', 'visibility', e.target.checked ? 'visible' : 'none');
  });
  $('bankVis').addEventListener('change', e => BANK_LAYERS.forEach(d =>
    map.getLayer(d.id) && map.setLayoutProperty(d.id, 'visibility', e.target.checked ? 'visible' : 'none')));
  $('roadTrafficVis').addEventListener('change', e => { roadTrafficOn = e.target.checked; syncAnim(); map.triggerRepaint(); });
  $('snowVis').addEventListener('change', () => setSnow(currentSeason === 'winter'));
  $('railModelsVis').addEventListener('change', e => {
    railwayModelsOn = e.target.checked;
    updateRailwayVisibility();
    ensureRailwayModels();
    map.triggerRepaint();
  });
  $('roadBridgeModelsVis').addEventListener('change', e => {
    roadBridgeModelsOn = e.target.checked;
    updateRoadBridgeVisibility();
    ensureRoadBridgeModels();
    map.triggerRepaint();
  });
  $('borderVis').addEventListener('change', e => {
    borderModelsOn = e.target.checked;
    updateBorderVisibility();
    ensureBorderModels();
    map.triggerRepaint();
  });
  $('lampVis').addEventListener('change', e => {
    lampsOn = e.target.checked;
    ensureLamps();
    map.triggerRepaint();
  });
  $('trainTrafficVis').addEventListener('change', e => setTrainTrafficEnabled(e.target.checked));
  let mistTimer = null;
  $('mistHeight').addEventListener('input', e => {
    $('mistHeightValue').textContent = `${e.target.value} m`;
    clearTimeout(mistTimer);
    mistTimer = setTimeout(() => stats.built && rebuildMist(), 120);
  });
  $('quality').value = new URLSearchParams(location.search).get('quality') in TIERS ? new URLSearchParams(location.search).get('quality') : 'auto';
  $('quality').addEventListener('change', e => {
    const p = new URLSearchParams(location.search);
    if (e.target.value === 'auto') p.delete('quality'); else p.set('quality', e.target.value);
    location.search = p.toString();                   // the quality tier is applied at startup
  });

  // ============================================================ Dates of Interest + event reconstruction entry point
  const eventList = (eventsCfg.events || [])
    .filter(e => e.title && e.from_year != null && Number.isFinite(Number(e.from_year)))
    .map((e, i) => ({ ...e, _i: i,
      fromDate: Number(e.from_year),
      toDate: Number(e.to_year ?? e.from_year),
      to: e.to_year ?? e.from_year }))
    .sort((a, b) => a.fromDate - b.fromDate || String(a.title).localeCompare(String(b.title)));

  const evPanel = $('events'), evToggle = $('eventsToggle'), evContent = $('eventsContent');
  $('eventsHeading').textContent = `Dates of Interest${eventList.length ? ` (${eventList.length})` : ''}`;
  const EVENTS_DIR = './events/';
  // Folder names are deliberately restricted to one safe path segment. This avoids accidental
  // traversal while allowing readable names such as battle_1689 or viking_raid_903.
  const eventFolderName = value => {
    if (typeof value !== 'string') return null;
    const name = value.trim();
    return name && name.length <= 80 && /^[A-Za-z0-9_-]+$/.test(name) ? name : null;
  };
  let eventUI = null, activeEvent = null, activeEventPhases = [], activeEventPhaseIndex = 0, eventLoadToken = 0;
  let activeEventScene = null;
  const eventSceneCache = new Map(); // folder -> { root, items, loadPromise, error }; GLBs themselves are shared through modelCache
  const eventDateLabel = e => {
    const month = e.from_month != null ? new Date(Date.UTC(2000, (Number(e.from_month) || 1) - 1, 1)).toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' }) : null;
    return month ? `${month} ${e.from_year}` : String(e.from_year);
  };
  function ensureEventUI() {
    if (eventUI) return eventUI;
    eventUI = document.createElement('section');
    eventUI.id = 'eventUI'; eventUI.hidden = true;
    eventUI.setAttribute('role', 'region'); eventUI.setAttribute('aria-label', 'Event reconstruction');
    eventUI.setAttribute('aria-live', 'polite');
    document.body.append(eventUI);
    return eventUI;
  }
  const eventImageHtml = (base, image, caption) => {
    if (!image) return '';
    const src = /^(https?:)?\/\//.test(image) || image.startsWith('/') ? image : base + image;
    return `<figure><img src="${esc(src)}" alt="${esc(caption || '')}" onerror="this.closest('figure').remove()">${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}</figure>`;
  };
  function renderEventPhase() {
    if (!activeEvent || !eventUI) return;
    const e = activeEvent, phases = activeEventPhases, i = activeEventPhaseIndex;
    const phase = phases[i] || null;
    const folder = eventFolderName(e.folder);
    const eventBase = EVENTS_DIR + folder + '/';
    const progress = phases.length > 1
      ? `<div class="e-progress" aria-label="Event phase ${i + 1} of ${phases.length}">${phases.map((p, k) => `<button type="button" class="${k < i ? 'done' : k === i ? 'active' : ''}" data-phase-index="${k}" aria-label="Go to phase ${k + 1}: ${esc(p.title || p.id || `Phase ${k + 1}`)}" title="${esc(p.title || p.id || `Phase ${k + 1}`)}"></button>`).join('')}</div>` : '';
    const phaseHtml = phase ? `<div class="e-phase">
      <div class="e-phase-time">${esc(phase.time_label || phase.period || `Phase ${i + 1} of ${phases.length}`)}</div>
      <h3>${esc(phase.title || phase.id || `Phase ${i + 1}`)}</h3>
      ${eventImageHtml(eventBase, phase.image, phase.image_caption)}
      <p>${esc(phase.description || phase.text || phase.summary || '')}</p>
      ${phase.location ? `<div class="e-muted"><b>Location:</b> ${esc(phase.location)}</div>` : ''}
      ${phase.notes ? `<div class="e-muted">${esc(phase.notes)}</div>` : ''}
      <div class="e-muted" id="eventSceneStatus">Preparing event scene…</div>
    </div>` : `<div class="e-phase"><h3>Event phases not added yet</h3><p class="e-muted">Add a <code>phases.json</code> file inside <code>events/${esc(folder)}/</code> to define the sequence and enable the phase controls.</p><div class="e-muted" id="eventSceneStatus">Preparing event scene…</div></div>`;
    const eventExtra = [e.location && `<div class="e-muted"><b>Location:</b> ${esc(e.location)}</div>`, e.subtitle && `<div class="e-muted">${esc(e.subtitle)}</div>`].filter(Boolean).join('');
    const sources = Array.isArray(e.sources) ? e.sources : (e.source ? [e.source] : []);
    const sourceHtml = sources.length ? `<div class="e-source"><b>Sources</b><br>${sources.map(x => esc(typeof x === 'string' ? x : (x.title || x.url || JSON.stringify(x)))).join('<br>')}</div>` : '';
    eventUI.innerHTML = `<div class="e-scroll">
      <div class="e-kicker">Historical event reconstruction</div>
      <h2>${esc(e.title)}</h2>
      <div class="e-date">${esc(eventDateLabel(e))}${e.to_year != null && Number(e.to_year) !== Number(e.from_year) ? `–${esc(e.to_year)}` : ''}</div>
      ${eventImageHtml(BASE, e.image, e.image_caption)}
      ${eventExtra}
      <div class="e-description">${esc(e.text || e.description || '')}</div>
      ${progress}${phaseHtml}${sourceHtml}
      ${!phase && e.notes ? `<div class="e-source">${esc(e.notes)}</div>` : ''}
    </div>
    <div class="e-bar">
      <button class="link" id="eventClose">← Dates of Interest</button><span class="grow"></span>
      <button id="eventPrevious" ${!phase || i <= 0 ? 'disabled' : ''}>Previous</button>
      <button class="primary" id="eventNext" ${!phase || i >= phases.length - 1 ? 'disabled' : ''}>${phase && i === phases.length - 1 ? 'Complete' : 'Next phase →'}</button>
    </div>`;
    $('eventClose').onclick = closeEventView;
    $('eventPrevious').onclick = () => setEventPhase(activeEventPhaseIndex - 1);
    $('eventNext').onclick = () => setEventPhase(activeEventPhaseIndex + 1);
    eventUI.querySelectorAll('[data-phase-index]').forEach(b => b.addEventListener('click', () => setEventPhase(Number(b.dataset.phaseIndex))));
  }
  function eventPhaseNumber(phase, index) {
    for (const value of [phase && phase.number, phase && phase.phase, phase && phase.id]) {
      if (value == null || value === '') continue;
      const n = Number(value);
      if (Number.isFinite(n)) return n;
    }
    return index + 1; // event phase numbering is one-based
  }
  function eventPhaseBound(value, fallback) {
    if (value == null || value === '') return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }
  // A phase may optionally provide coordinates: [longitude, latitude]. This follows
  // GeoJSON's coordinate order. `coordinate` and explicit lon/lat are accepted as
  // convenient aliases for hand-authored phase files.
  function eventPhaseCoordinates(phase) {
    if (!phase || typeof phase !== 'object') return null;
    const raw = phase.coordinates ?? phase.coordinate;
    let lon, lat;
    if (Array.isArray(raw) && raw.length >= 2) [lon, lat] = raw;
    else if (raw && typeof raw === 'object') {
      lon = raw.lon ?? raw.lng ?? raw.longitude;
      lat = raw.lat ?? raw.latitude;
    } else if (phase.lon != null && phase.lat != null) {
      lon = phase.lon; lat = phase.lat;
    } else return null;
    lon = Number(lon); lat = Number(lat);
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90) return null;
    return [lon, lat];
  }
  function flyToEventPhase(phase) {
    const center = eventPhaseCoordinates(phase);
    if (!center) return; // No phase coordinate: leave the camera exactly where it is.
    const option = (value, fallback) => value == null || value === '' || !Number.isFinite(Number(value))
      ? fallback : Number(value);
    map.flyTo({
      center,
      zoom: option(phase.zoom, map.getZoom()),
      pitch: option(phase.pitch, map.getPitch()),
      bearing: option(phase.bearing, map.getBearing()),
      duration: Math.max(0, option(phase.fly_ms, 2400)),
      essential: true
    });
  }
  function eventSceneState(folder) {
    let state = eventSceneCache.get(folder);
    if (!state) {
      const root = new THREE.Group();
      root.name = `event-${folder}`;
      root.visible = false;
      const fireSmokeGroup = new THREE.Group();
      fireSmokeGroup.name = `event-${folder}-building-fire-smoke`;
      fireSmokeGroup.visible = false;
      const musketSmokeGroup = new THREE.Group();
      musketSmokeGroup.name = `event-${folder}-musket-smoke`;
      musketSmokeGroup.visible = false;
      root.add(fireSmokeGroup, musketSmokeGroup);
      eventRoot.add(root);
      state = { folder, root, items: [], loadPromise: null, error: null, sourceFile: null,
        fireSmokeGroup, musketSmokeGroup, fireSmokeMesh: null, musketSmokeMesh: null,
        fireSmokeRanges: [], musketSmokeRanges: [], fireSmokeActiveEmitters: 0, musketSmokeActiveEmitters: 0,
        musketRebuildTimer: null };
      eventSceneCache.set(folder, state);
    }
    return state;
  }
  function safeEventModelUrl(folder, modelPath) {
    if (typeof modelPath !== 'string' || !modelPath.trim()) throw new Error('Missing model path');
    const clean = modelPath.trim().replace(/\\/g, '/');
    const parts = clean.split('/');
    if (clean.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(clean) || parts.some(part => !part || part === '.' || part === '..' || !/^[A-Za-z0-9_.-]+$/.test(part)))
      throw new Error(`Unsafe event model path: ${modelPath}`);
    const url = new URL(EVENTS_DIR + folder + '/' + parts.join('/'), BASE);
    url.searchParams.set('assetrev', 'event-models-v1');
    return url.href;
  }
  async function fetchEventObjects(folder) {
    const paths = ['objects.geojson', 'positions.geojson'];
    let lastStatus = 404;
    for (const file of paths) {
      const response = await fetch(EVENTS_DIR + folder + '/' + file, { cache: 'no-cache' });
      if (response.ok) return { data: await response.json(), file };
      lastStatus = response.status;
      if (response.status !== 404) throw new Error(`Could not load ${file} (${response.status})`);
    }
    throw new Error(`No objects.geojson or positions.geojson found (HTTP ${lastStatus})`);
  }
  function eventDeterministicRandom(text) {
    let seed = 2166136261;
    const str = String(text);
    for (let i = 0; i < str.length; i++) seed = Math.imul(seed ^ str.charCodeAt(i), 16777619);
    return mulberry32(seed >>> 0);
  }
  // Event objects are dropped vertically onto the first loaded 3D surface at their
  // GeoJSON Point. Building batches, standalone building GLBs, railway meshes and
  // border meshes all live in the same east/north/up local-scene coordinate system.
  // The sampled LiDAR heightfield remains the fallback where no 3D surface is present.
  const eventPlacementRaycaster = new THREE.Raycaster();
  const eventPlacementDown = new THREE.Vector3(0, 0, -1);
  function eventSurfaceAt(east, north, fallbackHeight) {
    const terrainHeight = Number.isFinite(fallbackHeight) ? fallbackHeight : 0;
    const candidates = [], acceptsHit = new Map();
    const addCandidate = (object, accepts) => {
      if (!object) return;
      candidates.push(object);
      acceptsHit.set(object, accepts);
    };

    // Use the current historical date, but do not depend on zoom-driven parent visibility:
    // event views animate the camera, and a surface should not change just because that
    // animation has not yet reached the close-up zoom threshold.
    if (buildingModelsVisible) {
      for (const batch of modelBatches) addCandidate(batch, hit => {
        const item = batch.userData.itemsByBatchId?.get(hit.batchId);
        return !!item?.visible;
      });
      for (const holder of modelFallbackRoots) addCandidate(holder, () => !!holder.userData.item?.visible);
    }
    if (railwayModelsOn) for (const item of railwayItems)
      if (item.group?.visible) addCandidate(item.group, () => !!item.group.visible);
    if (roadBridgeModelsOn) for (const item of roadBridgeItems)
      if (item.group?.visible) addCandidate(item.group, () => !!item.group.visible);
    if (borderModelsOn) for (const item of borderItems)
      if (item.group?.visible) addCandidate(item.group, () => !!item.group.visible);

    if (!candidates.length) return { height: terrainHeight, hit: false };

    // Update only the three structure roots used for collision tests, rather than
    // walking the whole scene (which also contains the large tree and water meshes).
    // The scene's Z axis is vertical (GLB +Y is rotated into +Z at import).
    if (buildingModelsVisible) modelRoot.updateMatrixWorld(true);
    if (railwayModelsOn) railwayRoot.updateMatrixWorld(true);
    if (roadBridgeModelsOn) roadBridgeRoot.updateMatrixWorld(true);
    if (borderModelsOn) borderRoot.updateMatrixWorld(true);
    const originZ = terrainHeight + 1200;
    eventPlacementRaycaster.set(new THREE.Vector3(east, north, originZ), eventPlacementDown);
    const hits = eventPlacementRaycaster.intersectObjects(candidates, true);
    for (const hit of hits) {
      let candidate = null;
      for (let node = hit.object; node; node = node.parent) {
        if (acceptsHit.has(node)) { candidate = node; break; }
      }
      if (!candidate) continue;

      // Skip hidden sub-meshes and date-inactive building instances. The containing
      // layer roots may be hidden temporarily by zoom/animation, so only inspect the
      // path between the hit mesh and the selected candidate root.
      let visible = true;
      for (let node = hit.object; node && node !== candidate; node = node.parent)
        if (!node.visible) { visible = false; break; }
      if (!visible || !acceptsHit.get(candidate)(hit)) continue;

      // A model may dip slightly below the LiDAR surface because of its foundation.
      // Such a hit is not a usable support surface; retain the terrain fallback instead.
      if (!Number.isFinite(hit.point?.z) || hit.point.z < terrainHeight - 0.25) continue;
      return { height: hit.point.z, hit: true };
    }
    return { height: terrainHeight, hit: false };
  }

  function eventSmokePosition(item) {
    const p = item.props || {};
    const targetId = p.target_building_id ?? p.building_id ?? p.target;
    const target = targetId != null ? modelItems.find(b => String(b.id) === String(targetId)) : null;
    const [east, north] = frame.toLocal(item.lon, item.lat);
    const sampled = hf?.sampleMerc(mercX(item.lon), mercY(item.lat));
    const terrain = Number.isFinite(sampled) ? sampled : 0;
    const fallbackGround = target ? target.z + target.dz : terrain;
    const surface = eventSurfaceAt(east, north, fallbackGround);
    const anchor = String(p.anchor || (target ? 'roof' : 'ground')).toLowerCase();
    const explicitHeight = Number(p.anchor_height ?? p.height ?? p.height_offset ?? p.dz);
    let height = Number.isFinite(explicitHeight) ? explicitHeight : 0;
    // If a 3D roof was actually hit, its surface is already the correct roof datum.
    // Keep the old estimated-height fallback only when no model surface exists there.
    if (!surface.hit && !Number.isFinite(explicitHeight) && anchor === 'roof') {
      const buildingHeight = Number(target && (target.props.h ?? target.props.height));
      height = Number.isFinite(buildingHeight) && buildingHeight > 0 ? buildingHeight : 5.5;
    }
    return new THREE.Vector3(east, north, surface.height + height);
  }
  function replaceEventSmokeMesh(state, group, oldMesh, records, material, mode) {
    if (oldMesh) {
      group.remove(oldMesh);
      oldMesh.geometry?.dispose();
    }
    const positions = [], phases = [], seeds = [], sizes = [], rises = [], active = [];
    const bursts = [], periods = [], durations = [], offsets = [];
    const ranges = [];
    const fireBaseCount = QUALITY === 'low' ? 16 : QUALITY === 'medium' ? 22 : 28;
    const musketBaseCount = QUALITY === 'low' ? 7 : QUALITY === 'medium' ? 9 : 11;
    for (const record of records) {
      const rnd = eventDeterministicRandom(`${record.id}:${mode}`);
      const scale = Math.max(0.25, Math.min(4, Number(record.scale) || 1));
      const intensity = Math.max(0.35, Math.min(2.5, Number(record.intensity) || 1));
      const count = Math.max(4, Math.round((mode === 'fire' ? fireBaseCount : musketBaseCount) * intensity));
      const start = phases.length;
      for (let i = 0; i < count; i++) {
        positions.push(record.position.x, record.position.y, record.position.z);
        phases.push(mode === 'fire' ? (i + rnd() * 0.3) / count : rnd());
        seeds.push(rnd() * 100);
        if (mode === 'fire') {
          sizes.push((2.1 + rnd() * 2.1) * scale);
          rises.push((8.0 + rnd() * 10.0) * scale);
          bursts.push(0); periods.push(0); durations.push(1); offsets.push(0);
        } else {
          sizes.push((1.15 + rnd() * 1.0) * scale);
          rises.push((1.0 + rnd() * 2.2) * scale);
          bursts.push(1); periods.push(record.period); durations.push(record.duration); offsets.push(record.offset);
        }
        active.push(0);
      }
      ranges.push({ id: record.id, start, count, from: record.from, to: record.to });
    }
    if (!positions.length) return { mesh: null, ranges: [] };
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
    geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
    geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
    geometry.setAttribute('aRise', new THREE.Float32BufferAttribute(rises, 1));
    geometry.setAttribute('aActive', new THREE.Float32BufferAttribute(active, 1));
    geometry.setAttribute('aBurst', new THREE.Float32BufferAttribute(bursts, 1));
    geometry.setAttribute('aPeriod', new THREE.Float32BufferAttribute(periods, 1));
    geometry.setAttribute('aDuration', new THREE.Float32BufferAttribute(durations, 1));
    geometry.setAttribute('aOffset', new THREE.Float32BufferAttribute(offsets, 1));
    const mesh = new THREE.Points(geometry, material);
    mesh.name = mode === 'fire' ? `event-${state.folder}-fire-smoke-particles` : `event-${state.folder}-musket-smoke-particles`;
    mesh.frustumCulled = false;
    mesh.renderOrder = 13;
    group.add(mesh);
    return { mesh, ranges };
  }
  function rebuildEventFireSmoke(state) {
    const records = state.items.filter(item => item.kind === 'effect' && item.effectType === 'fire_smoke')
      .map(item => ({ id: item.id, position: item.position, scale: item.props.scale, intensity: item.props.intensity,
        from: item.from, to: item.to }));
    const result = replaceEventSmokeMesh(state, state.fireSmokeGroup, state.fireSmokeMesh, records, eventFireSmokeMaterial, 'fire');
    state.fireSmokeMesh = result.mesh;
    state.fireSmokeRanges = result.ranges;
    updateEventSmokeActive(state, activeEventScene === state ? eventCurrentPhaseNumber() : -Infinity);
  }
  function normaliseMusketFire(value) {
    if (value == null || value === false) return null;
    if (value === true) return {};
    if (typeof value === 'number') return { interval: value };
    if (typeof value === 'object') return value;
    return null;
  }
  function rebuildEventMusketSmoke(state) {
    const records = [];
    for (const item of state.items) {
      if (item.kind !== 'model' || !item.holder) continue;
      const fire = normaliseMusketFire(item.props.musket_fire ?? (item.props.effects && item.props.effects.musket_fire));
      if (!fire) continue;
      const offset = Array.isArray(fire.muzzle_offset) && fire.muzzle_offset.length >= 3
        ? fire.muzzle_offset.map(Number) : [0, 1.15, -0.72];
      if (!offset.every(Number.isFinite)) continue;
      const muzzle = new THREE.Vector3(offset[0], offset[1], offset[2]).applyMatrix4(item.holder.matrix);
      const baseInterval = Number(fire.interval);
      const interval = Number.isFinite(baseInterval) ? Math.max(1, Math.min(120, baseInterval)) : 8;
      const jitterValue = Number(fire.interval_jitter ?? fire.jitter);
      const jitter = Number.isFinite(jitterValue) ? Math.max(0, Math.min(interval * 0.8, jitterValue)) : 1.25;
      const rnd = eventDeterministicRandom(`${item.id}:musket-cadence`);
      const period = Math.max(1, interval + (rnd() * 2 - 1) * jitter);
      const durationValue = Number(fire.duration);
      const duration = Number.isFinite(durationValue) ? Math.max(0.25, Math.min(period * 0.8, durationValue)) : 1.25;
      // musket_fire.phase_from (or start_phase) can delay firing independently
      // of the soldier's own visibility interval. The soldier must still be present.
      const fireFrom = eventPhaseBound(fire.phase_from ?? fire.start_phase, item.from);
      const fireTo = eventPhaseBound(fire.phase_to ?? fire.end_phase, item.to);
      const from = Math.max(item.from, fireFrom);
      const to = Math.min(item.to, fireTo);
      if (from > to) {
        console.warn(`Skipping musket fire for ${item.id}: firing phase range does not overlap the model's visible phases`);
        continue;
      }
      records.push({ id: item.id, position: muzzle, scale: fire.size, intensity: fire.intensity,
        period, duration, offset: rnd() * period, from, to });
    }
    const result = replaceEventSmokeMesh(state, state.musketSmokeGroup, state.musketSmokeMesh, records, eventMusketSmokeMaterial, 'musket');
    state.musketSmokeMesh = result.mesh;
    state.musketSmokeRanges = result.ranges;
    updateEventSmokeActive(state, activeEventScene === state ? eventCurrentPhaseNumber() : -Infinity);
  }
  function scheduleEventMusketSmokeRebuild(state) {
    if (state.musketRebuildTimer != null) return;
    state.musketRebuildTimer = setTimeout(() => {
      state.musketRebuildTimer = null;
      rebuildEventMusketSmoke(state);
    }, 90);
  }
  function eventCurrentPhaseNumber() {
    return eventPhaseNumber(activeEventPhases[activeEventPhaseIndex] || null, activeEventPhaseIndex);
  }
  function updateEventSmokeActive(state, number = eventCurrentPhaseNumber()) {
    const updateRanges = (mesh, ranges) => {
      const attr = mesh?.geometry?.getAttribute('aActive');
      let count = 0;
      for (const range of ranges) {
        const on = activeEventScene === state && range.from <= number && number <= range.to;
        if (on) count++;
        if (attr) attr.array.fill(on ? 1 : 0, range.start, range.start + range.count);
      }
      if (attr) attr.needsUpdate = true;
      return count;
    };
    state.fireSmokeActiveEmitters = updateRanges(state.fireSmokeMesh, state.fireSmokeRanges);
    state.musketSmokeActiveEmitters = updateRanges(state.musketSmokeMesh, state.musketSmokeRanges);
    activeEventSmokeEmitters = activeEventScene === state
      ? state.fireSmokeActiveEmitters + state.musketSmokeActiveEmitters : 0;
    syncEventSmokeVisibility();
    syncAnim();
  }
  function syncEventSmokeVisibility(zoom = map.getZoom()) {
    const state = activeEventScene;
    const allowed = !!state && smokeOn && zoom >= TIER.modelMinZoom;
    if (state) {
      state.fireSmokeGroup.visible = allowed && state.fireSmokeActiveEmitters > 0;
      state.musketSmokeGroup.visible = allowed && state.musketSmokeActiveEmitters > 0;
    }
  }

  async function ensureEventObjectsLoaded(state) {
    if (state.loadPromise) return state.loadPromise;
    state.error = null;
    state.loadPromise = (async () => {
      const result = await fetchEventObjects(state.folder);
      const data = result.data;
      if (!data || data.type !== 'FeatureCollection' || !Array.isArray(data.features))
        throw new Error(`${result.file} must contain a GeoJSON FeatureCollection`);
      state.sourceFile = result.file;
      state.items = data.features.map((feature, index) => {
        const p = feature && feature.properties || {};
        const kind = String(p.kind || '').toLowerCase();
        if (!['model', 'effect', 'smoke'].includes(kind) || (kind === 'model' && !p.model)) return null;
        if (!feature.geometry || feature.geometry.type !== 'Point') return null;
        const coord = feature.geometry.coordinates;
        const lon = Number(coord && coord[0]), lat = Number(coord && coord[1]);
        if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90) {
          console.warn(`Skipping event object ${p.id ?? index}: invalid Point coordinates`); return null;
        }
        const from = eventPhaseBound(p.phase_from, -Infinity);
        const to = eventPhaseBound(p.phase_to, Infinity);
        if (from > to) {
          console.warn(`Skipping event object ${p.id ?? index}: phase_from is later than phase_to`); return null;
        }
        const id = p.id != null ? String(p.id) : `event_object_${index + 1}`;
        if (kind === 'model') return { kind, feature, props: p, id, lon, lat, from, to,
          holder: null, promise: null, failed: false, url: null };
        const effectName = String(p.effect || p.effect_type || 'fire_smoke').toLowerCase();
        if (!['fire_smoke', 'building_fire_smoke', 'house_fire_smoke'].includes(effectName)) {
          console.warn(`Skipping unsupported event effect ${effectName} (${id})`); return null;
        }
        const item = { kind: 'effect', effectType: 'fire_smoke', feature, props: p, id, lon, lat, from, to };
        item.position = eventSmokePosition(item);
        return item;
      }).filter(Boolean);
      rebuildEventFireSmoke(state);
      return state;
    })().catch(err => {
      state.error = err?.message || String(err);
      state.loadPromise = null; // permit retry if the file is added/fixed during this session
      console.warn(`Could not load event objects for ${state.folder}:`, err);
      throw err;
    });
    return state.loadPromise;
  }
  function updateEventSceneStatus() {
    const el = $('eventSceneStatus');
    if (!el || !activeEventScene) return;
    const phase = activeEventPhases[activeEventPhaseIndex] || null;
    const number = eventPhaseNumber(phase, activeEventPhaseIndex);
    const relevant = activeEventScene.items.filter(item => item.from <= number && number <= item.to);
    const models = relevant.filter(item => item.kind === 'model');
    const effects = relevant.filter(item => item.kind === 'effect');
    const loaded = models.filter(item => item.holder).length;
    const pending = models.filter(item => item.promise && !item.holder && !item.failed).length;
    const failed = models.filter(item => item.failed).length;
    const total = models.length;
    const smokeCount = activeEventScene.fireSmokeActiveEmitters + activeEventScene.musketSmokeActiveEmitters;
    if (activeEventScene.error) el.textContent = `Event placements unavailable: ${activeEventScene.error}`;
    else if (!total && !effects.length) el.textContent = 'No models or effects are assigned to this phase yet.';
    else {
      const modelText = total ? `Event models: ${loaded} of ${total} placed${pending ? `; ${pending} loading` : ''}${failed ? `; ${failed} failed` : ''}` : 'No GLB models in this phase';
      const effectText = effects.length ? `${effects.length} environmental effect${effects.length === 1 ? '' : 's'}` : '';
      const firingText = activeEventScene.musketSmokeRanges.length ? `${activeEventScene.musketSmokeActiveEmitters} firing troop${activeEventScene.musketSmokeActiveEmitters === 1 ? '' : 's'}` : '';
      el.textContent = [modelText, effectText, smokeCount ? `${smokeCount} smoke emitter${smokeCount === 1 ? '' : 's'} active` : '', firingText].filter(Boolean).join('; ') + '.';
    }
  }
  async function ensureEventModelLoaded(state, item) {
    if (item.holder || item.promise || item.failed) return item.promise;
    item.promise = (async () => {
      await ensureTerrainReady();
      gltfLoaderPromise ||= (async () => {
        const [{ GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }] = await Promise.all([
          import('three/addons/loaders/GLTFLoader.js'),
          import('three/addons/loaders/DRACOLoader.js'),
          import('three/addons/libs/meshopt_decoder.module.js'),
        ]);
        return new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO_PATH)).setMeshoptDecoder(MeshoptDecoder);
      })();
      const loader = await gltfLoaderPromise;
      const url = safeEventModelUrl(state.folder, item.props.model);
      item.url = url;
      let sourcePromise = modelCache.get(url);
      if (!sourcePromise) modelCache.set(url, sourcePromise = loader.loadAsync(url).then(gltf => gltf.scene));
      const sourceScene = await sourcePromise;
      const clone = sourceScene.clone(true);
      clone.name = `${item.id}-model`;
      const [east, north] = frame.toLocal(item.lon, item.lat);
      const sampled = hf.sampleMerc(mercX(item.lon), mercY(item.lat));
      const ground = Number.isFinite(sampled) ? sampled : 0;
      const scaleValue = Number(item.props.scale ?? item.props.model_scale);
      const scale = Number.isFinite(scaleValue) && scaleValue !== 0 ? scaleValue : 1;
      const headingValue = Number(item.props.heading_deg);
      const heading = Number.isFinite(headingValue) ? headingValue : 0;
      const dzValue = Number(item.props.dz ?? item.props.height_offset ?? item.props.model_dz);
      const dz = Number.isFinite(dzValue) ? dzValue : 0;
      const surface = eventSurfaceAt(east, north, ground);
      // GeoJSON elevation/elevation_m fields are intentionally ignored. The model's
      // origin is placed at the first 3D surface hit, or at LiDAR terrain if none is hit.
      // dz remains available for a small, explicit per-object fine adjustment.
      // GLB convention: +X east, +Y up, -Z north. Positive heading is clockwise from north.
      const modelRotation = new THREE.Matrix4().makeRotationY(-heading * Math.PI / 180);
      const modelScale = new THREE.Matrix4().makeScale(scale, scale, scale);
      const holder = new THREE.Group();
      holder.name = `event-object-${item.id}`;
      holder.matrixAutoUpdate = false;
      holder.matrix.copy(new THREE.Matrix4().makeTranslation(east, north, surface.height + dz).multiply(rotX).multiply(modelRotation).multiply(modelScale));
      holder.add(clone);
      const phase = activeEventPhases[activeEventPhaseIndex] || null;
      const number = eventPhaseNumber(phase, activeEventPhaseIndex);
      holder.visible = activeEventScene === state && item.from <= number && number <= item.to;
      state.root.add(holder);
      item.holder = holder;
      if (normaliseMusketFire(item.props.musket_fire ?? (item.props.effects && item.props.effects.musket_fire)))
        scheduleEventMusketSmokeRebuild(state);
      map.triggerRepaint();
      updateEventSceneStatus();
      return holder;
    })().catch(err => {
      item.failed = true;
      console.warn(`Event model failed (${item.id}, ${item.props.model}):`, err);
      updateEventSceneStatus();
      return null;
    });
    return item.promise;
  }
  async function syncEventPhaseScene() {
    if (!activeEvent || !activeEventScene) return;
    const state = activeEventScene;
    const phase = activeEventPhases[activeEventPhaseIndex] || null;
    const number = eventPhaseNumber(phase, activeEventPhaseIndex);
    state.root.visible = true;
    eventRoot.visible = true;
    for (const item of state.items) {
      if (item.kind !== 'model') continue;
      const visible = item.from <= number && number <= item.to;
      if (item.holder) item.holder.visible = visible;
      if (visible && !item.holder && !item.failed) ensureEventModelLoaded(state, item);
    }
    updateEventSmokeActive(state, number);
    updateEventSceneStatus();
    map.triggerRepaint();
  }
  function setEventPhase(index) {
    if (!activeEventPhases.length) return;
    activeEventPhaseIndex = Math.max(0, Math.min(activeEventPhases.length - 1, Number(index) || 0));
    renderEventPhase();
    syncEventPhaseScene();
    flyToEventPhase(activeEventPhases[activeEventPhaseIndex]);
    window.dispatchEvent(new CustomEvent('dbmaps:event-phase-change', { detail: {
      event: activeEvent, phase: activeEventPhases[activeEventPhaseIndex], index: activeEventPhaseIndex,
      number: eventPhaseNumber(activeEventPhases[activeEventPhaseIndex], activeEventPhaseIndex)
    }}));
  }
  async function openEventView(e) {
    const folder = eventFolderName(e && e.folder);
    if (!folder) return;
    const token = ++eventLoadToken;
    if (typeof stopAttract === 'function') stopAttract();
    if (typeof stopTimeline === 'function') stopTimeline();
    activeEvent = e; activeEventPhases = []; activeEventPhaseIndex = 0;
    activeEventScene = eventSceneState(folder);
    activeEventSmokeEmitters = 0;
    for (const state of eventSceneCache.values()) {
      state.root.visible = state === activeEventScene;
      // Hide cached particle groups until this event's current phase is applied below.
      state.fireSmokeGroup.visible = false;
      state.musketSmokeGroup.visible = false;
    }
    eventRoot.visible = true;
    const ui = ensureEventUI(); ui.hidden = false;
    document.documentElement.dataset.event = '1';
    slider.disabled = true;
    $('playTimeline').disabled = true;
    $('timelineSpeed').disabled = true;
    ui.innerHTML = `<div class="e-scroll"><div class="e-kicker">Historical event reconstruction</div><h2>${esc(e.title)}</h2><div class="e-muted">Loading event phases and placements…</div></div><div class="e-bar"><button class="link" id="eventCloseLoading">← Dates of Interest</button></div>`;
    $('eventCloseLoading').onclick = closeEventView;

    const targetYear = Math.max(Number(slider.min), Math.min(Number(slider.max), Math.floor(e.fromDate)));
    if (Number(slider.value) !== targetYear) { slider.value = String(targetYear); onYearChange(false); }
    if (e.lon != null && e.lat != null && Number.isFinite(Number(e.lon)) && Number.isFinite(Number(e.lat))) {
      map.flyTo({ center: [Number(e.lon), Number(e.lat)], zoom: Number(e.zoom) || 16, pitch: 55, duration: 2200, essential: true });
    }
    const phaseTask = (async () => {
      const response = await fetch(EVENTS_DIR + folder + '/phases.json', { cache: 'no-cache' });
      if (!response.ok) {
        if (response.status === 404) return null;
        throw new Error(`phases.json returned HTTP ${response.status}`);
      }
      return response.json();
    })();
    const objectsTask = ensureEventObjectsLoaded(activeEventScene);
    const [phaseResult, objectResult] = await Promise.allSettled([phaseTask, objectsTask]);
    if (token !== eventLoadToken) return;
    if (phaseResult.status === 'fulfilled' && phaseResult.value) {
      const data = phaseResult.value;
      activeEventPhases = (Array.isArray(data) ? data : (Array.isArray(data && data.phases) ? data.phases : []))
        .filter(p => p && typeof p === 'object');
      const initial = !Array.isArray(data) && data ? data.initial_phase : null;
      if (initial != null) {
        let found = activeEventPhases.findIndex((p, i) => [p.id, p.number, p.phase, i + 1].some(v => v != null && String(v) === String(initial)));
        if (found < 0 && Number.isFinite(Number(initial))) found = Math.max(0, Math.min(activeEventPhases.length - 1, Number(initial) - 1));
        if (found >= 0) activeEventPhaseIndex = found;
      }
    } else if (phaseResult.status === 'rejected') {
      console.warn(`Could not load event phases for ${folder}:`, phaseResult.reason);
    }
    if (objectResult.status === 'rejected') {
      activeEventScene.error = objectResult.reason?.message || String(objectResult.reason);
      console.warn(`Could not load event placements for ${folder}:`, objectResult.reason);
    }
    if (token !== eventLoadToken) return;
    renderEventPhase();
    if (!activeEventPhases.length) {
      const message = eventUI.querySelector('.e-phase p');
      if (message && !message.textContent) message.textContent = 'This event folder has no usable phases.json yet. Add phases to enable phase navigation.';
    }
    syncEventPhaseScene();
    // Apply a camera destination on the initially selected phase as well as on
    // subsequent phase changes. A missing coordinate leaves the event-level view intact.
    flyToEventPhase(activeEventPhases[activeEventPhaseIndex]);
  }
  function closeEventView() {
    eventLoadToken++;
    activeEvent = null; activeEventPhases = []; activeEventPhaseIndex = 0; activeEventScene = null;
    activeEventSmokeEmitters = 0;
    eventRoot.visible = false;
    for (const state of eventSceneCache.values()) state.root.visible = false;
    if (eventUI) eventUI.hidden = true;
    delete document.documentElement.dataset.event;
    slider.disabled = false;
    $('playTimeline').disabled = false;
    $('timelineSpeed').disabled = false;
    syncAnim();
  }

  if (!eventList.length) {
    evContent.innerHTML = '<div class="ev-none">No dated events were found in events.json.</div>';
  } else {
    eventList.forEach(e => {
      const d = document.createElement('div');
      d.className = 'ev';
      d._dateOfInterest = e;
      const jump = document.createElement('button');
      jump.type = 'button';
      jump.className = 'ev-jump';
      jump.textContent = `${eventDateLabel(e)} — ${e.title}`;
      jump.title = `Go to ${e.from_year} on the timeline`;
      jump.addEventListener('click', () => {
        const targetYear = Math.max(Number(slider.min), Math.min(Number(slider.max), Math.floor(e.fromDate)));
        slider.value = String(targetYear);
        onYearChange(false);
      });
      d.append(jump);
      if (e.to_year != null && Number(e.to_year) !== Number(e.from_year)) {
        const range = document.createElement('small');
        range.textContent = `${e.from_year}–${e.to_year}`;
        d.append(range);
      }
      // Events with a safe folder name use the dedicated reconstruction view for their long description.
      if (eventFolderName(e.folder)) {
        const go = document.createElement('button');
        go.type = 'button'; go.className = 'ev-go'; go.textContent = 'Go to Event →';
        go.title = `Open the ${e.title} reconstruction`;
        go.addEventListener('click', () => openEventView(e));
        d.append(go);
      } else {
        if (e.text) { const t = document.createElement('div'); t.textContent = e.text; d.append(t); }
      }
      if (e.image && !eventFolderName(e.folder)) {
        const img = document.createElement('img');
        img.src = e.image; img.alt = e.image_caption || e.title; img.loading = 'lazy';
        img.onerror = () => img.remove(); d.append(img);
        if (e.image_caption) { const c = document.createElement('small'); c.textContent = e.image_caption; d.append(c); }
      }
      if (e.lon != null && e.lat != null && inBounds([e.lon, e.lat], AREA)) {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = 'Show on map';
        b.onclick = () => map.flyTo({ center: [e.lon, e.lat], zoom: e.zoom ?? 16.5, pitch: 55, duration: 2500 });
        d.append(b);
      }
      evContent.append(d);
    });
  }
  function renderEvents() {
    const y = year();
    for (const row of evContent.querySelectorAll('.ev')) {
      const e = row._dateOfInterest;
      if (e) row.classList.toggle('current', e.fromDate <= y && y <= e.toDate);
    }
  }

  function bindDisclosure(toggle, content) {
    toggle.addEventListener('click', () => {
      const expanded = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', String(!expanded));
      content.hidden = expanded;
    });
  }
  bindDisclosure($('infoToggle'), $('infoContent'));
  bindDisclosure(evToggle, evContent);

  // ============================================================ photographic comparisons
  // Content is maintained by adding entries to comparisons/images.json and placing
  // the referenced photographs in comparisons/images/. Missing files are optional.
  const COMPARISONS_DIR = './comparisons/';
  const comparisonPanel = $('comparisons');
  const comparisonList = $('comparisonList');
  const comparisonViewer = $('comparisonViewer');
  let comparisonEntries = [], activeComparisonId = null;
  // Keep the entry point visible even while loading or when the manifest needs attention.
  comparisonPanel.hidden = false;
  comparisonList.textContent = 'Loading historical photographs…';
  bindDisclosure($('comparisonsToggle'), $('comparisonsContent'));
  function contentCoordinates(record) {
    const raw = record && (record.coordinates ?? record.coordinate);
    let lon, lat;
    if (Array.isArray(raw) && raw.length >= 2) [lon, lat] = raw;
    else if (raw && typeof raw === 'object') { lon = raw.lon ?? raw.lng ?? raw.longitude; lat = raw.lat ?? raw.latitude; }
    else if (record && record.lon != null && record.lat != null) { lon = record.lon; lat = record.lat; }
    else return null;
    lon = Number(lon); lat = Number(lat);
    return Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90 ? [lon, lat] : null;
  }
  function contentAssetUrl(folder, path) {
    if (typeof path !== 'string' || !path.trim()) return null;
    const clean = path.trim().replace(/\\/g, '/');
    if (/^(https?:)?\/\//i.test(clean)) return clean;
    if (/^[a-z][a-z0-9+.-]*:/i.test(clean)) return null;
    if (clean.startsWith('/')) return new URL(clean, location.origin).href;
    const parts = clean.split('/');
    if (parts.some(part => !part || part === '.' || part === '..')) return null;
    return new URL(parts.join('/'), new URL(folder, BASE)).href;
  }
  function renderComparisonList() {
    comparisonList.replaceChildren();
    if (!comparisonEntries.length) {
      const empty = document.createElement('div'); empty.className = 'comparison-empty';
      empty.textContent = 'No historical photographs have been added yet.'; comparisonList.append(empty); return;
    }
    for (const item of comparisonEntries) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'comparison-choice' + (item.id === activeComparisonId ? ' selected' : '');
      const img = document.createElement('img'); img.src = item.url; img.alt = '';
      img.addEventListener('error', () => { img.style.visibility = 'hidden'; }, { once: true });
      const label = document.createElement('span'); label.textContent = item.title;
      const small = document.createElement('small');
      small.textContent = [item.year != null ? String(item.year) : '', item.location || ''].filter(Boolean).join(' · ');
      label.append(small); button.append(img, label);
      button.addEventListener('click', () => selectComparison(item));
      comparisonList.append(button);
    }
  }
  function closeComparisonPhoto() {
    comparisonViewer.hidden = true;
    activeComparisonId = null;
    renderComparisonList();
  }
  function selectComparison(item) {
    activeComparisonId = item.id;
    renderComparisonList();
    $('comparisonViewerTitle').textContent = item.title;
    $('comparisonViewerYear').textContent = item.year != null ? String(item.year) : (item.location || 'Historical photograph');
    $('comparisonViewerImage').src = item.url;
    $('comparisonViewerImage').alt = item.title;
    $('comparisonViewerCaption').textContent = item.caption || '';
    $('comparisonViewerSource').textContent = item.source ? `Source: ${item.source}` : '';
    comparisonViewer.hidden = false;
    // Selecting a dated photograph also sets the reconstruction to that year,
    // making the photograph and the 3D scene a genuine then-and-now comparison.
    if (Number.isFinite(item.year)) {
      const targetYear = Math.max(Number(slider.min), Math.min(Number(slider.max), Math.round(item.year)));
      if (targetYear !== timelineIndex()) { slider.value = String(targetYear); onYearChange(false); }
    }
    const option = (value, fallback) => value == null || value === '' || !Number.isFinite(Number(value)) ? fallback : Number(value);
    map.flyTo({
      center: item.coordinates,
      zoom: option(item.zoom, 16.5),
      pitch: option(item.pitch, 55),
      // Heading is a compass bearing measured clockwise from north.
      bearing: option(item.heading ?? item.bearing, 0),
      duration: Math.max(0, option(item.fly_ms, 2800)),
      essential: true
    });
  }
  $('comparisonViewerClose').addEventListener('click', closeComparisonPhoto);
  $('comparisonViewerImage').addEventListener('error', () => {
    $('comparisonViewerCaption').textContent = 'This photograph could not be loaded. Check its path in comparisons/images.json.';
  });
  async function loadComparisons() {
    comparisonPanel.hidden = false;
    comparisonList.textContent = 'Loading historical photographs…';
    const manifestUrl = new URL('images.json', new URL(COMPARISONS_DIR, BASE)).href;
    try {
      const response = await fetch(manifestUrl, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`HTTP ${response.status} loading ${manifestUrl}`);
      const data = await response.json();
      const rows = Array.isArray(data.comparisons) ? data.comparisons
        : (Array.isArray(data.images) ? data.images : null);
      if (!rows) throw new Error('Expected an array named "comparisons" in images.json.');
      comparisonEntries = rows.map((row, index) => {
        const coordinates = contentCoordinates(row);
        const url = contentAssetUrl(COMPARISONS_DIR, row && row.image);
        if (!coordinates || !url) {
          console.warn(`Skipping comparison image ${row && row.id || index + 1}: it needs a valid image path and coordinates.`);
          return null;
        }
        const yearValue = row.year == null || row.year === '' ? null : Number(row.year);
        return { id: String(row.id ?? `comparison_${index + 1}`), title: String(row.title || row.id || `Photograph ${index + 1}`),
          image: row.image, url, year: Number.isFinite(yearValue) ? yearValue : null, coordinates,
          heading: row.heading ?? row.bearing, zoom: row.zoom, pitch: row.pitch, fly_ms: row.fly_ms,
          caption: String(row.caption || ''), source: String(row.source || ''), location: String(row.location || '') };
      }).filter(Boolean);
      renderComparisonList();
      if (!comparisonEntries.length) {
        comparisonList.textContent = rows.length
          ? 'No usable photographs found. Check that each entry has an image path and valid coordinates.'
          : 'No photographs have been added to comparisons/images.json yet.';
      }
      console.info(`Historical photographs: loaded ${comparisonEntries.length} of ${rows.length} entries from ${manifestUrl}`);
    } catch (err) {
      comparisonEntries = [];
      comparisonList.replaceChildren();
      const message = document.createElement('div');
      message.className = 'comparison-empty';
      message.textContent = `Could not load comparisons/images.json: ${err && err.message ? err.message : String(err)}. Check that the file is in the project-root comparisons folder.`;
      comparisonList.append(message);
      console.warn('Could not load comparisons/images.json:', err);
    }
  }

  // ============================================================ location- and year-aware soundscapes
  // Content is maintained in soundscapes/soundscapes.json. A soundscape can be a
  // single file, a random pool of files in a folder, or be triggered by mapped forests.
  // Browsers cannot list a static folder, so pool entries include a simple `files` array.
  // Audio is opt-in because browsers require an initial visitor interaction before playback.
  const SOUNDSCAPES_DIR = './soundscapes/';
  const soundControls = $('soundControls'), soundToggle = $('soundToggle'), soundStatus = $('soundStatus');
  let soundscapeEntries = [], soundscapesEnabled = false, soundscapeUpdateQueued = false;
  const clamp01 = value => Math.max(0, Math.min(1, value));
  function distanceMetres(aLon, aLat, bLon, bLat) {
    const rad = d => d * Math.PI / 180, R = 6371000;
    const dLat = rad(bLat - aLat), dLon = rad(bLon - aLon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(Math.max(0, Math.min(1, h))));
  }

  // Cache the mapped forest polygons once. `radius` on a forest soundscape is the
  // additional distance OUTSIDE a forest edge over which its sound fades in/out.
  const forestSoundAreas = forests.features.map(feature => {
    const g = feature.geometry, p = feature.properties || {};
    if (!g || !['Polygon', 'MultiPolygon'].includes(g.type)) return null;
    const polygons = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    const validPolygons = polygons.filter(poly => Array.isArray(poly) && poly.length && Array.isArray(poly[0]) && poly[0].length >= 3);
    if (!validPolygons.length) return null;
    let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
    for (const poly of validPolygons) for (const ring of poly) for (const c of ring) {
      if (!Array.isArray(c) || !Number.isFinite(Number(c[0])) || !Number.isFinite(Number(c[1]))) continue;
      minLon = Math.min(minLon, Number(c[0])); maxLon = Math.max(maxLon, Number(c[0]));
      minLat = Math.min(minLat, Number(c[1])); maxLat = Math.max(maxLat, Number(c[1]));
    }
    if (!Number.isFinite(minLon)) return null;
    const from = Number.isFinite(Number(p._from)) ? Number(p._from) : (p.from_year == null ? -Infinity : Number(p.from_year));
    const to = Number.isFinite(Number(p._to)) ? Number(p._to) : (p.to_year == null ? Infinity : Number(p.to_year));
    return { polygons: validPolygons, minLon, minLat, maxLon, maxLat, from, to };
  }).filter(Boolean);

  function pointInForestRing(lon, lat, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = Number(ring[i][0]), yi = Number(ring[i][1]);
      const xj = Number(ring[j][0]), yj = Number(ring[j][1]);
      if (((yi > lat) !== (yj > lat)) && lon < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-15) + xi) inside = !inside;
    }
    return inside;
  }
  function distanceToForestRingMetres(lon, lat, ring) {
    const R = 6371000, rad = Math.PI / 180, cosLat = Math.max(0.05, Math.cos(lat * rad));
    const xy = c => [R * (Number(c[0]) - lon) * rad * cosLat, R * (Number(c[1]) - lat) * rad];
    let best = Infinity;
    for (let i = 0; i < ring.length; i++) {
      const a = xy(ring[i]), b = xy(ring[(i + 1) % ring.length]);
      const dx = b[0] - a[0], dy = b[1] - a[1], den = dx * dx + dy * dy;
      const t = den > 1e-9 ? Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / den)) : 0;
      best = Math.min(best, Math.hypot(a[0] + t * dx, a[1] + t * dy));
    }
    return best;
  }
  function distanceToNearestForest(lon, lat, selectedYear, searchRadius) {
    let best = Infinity;
    const latPad = searchRadius / 110900;
    const lonPad = searchRadius / (110900 * Math.max(0.1, Math.cos(lat * Math.PI / 180)));
    for (const area of forestSoundAreas) {
      if (selectedYear < area.from || selectedYear > area.to) continue;
      if (lon < area.minLon - lonPad || lon > area.maxLon + lonPad || lat < area.minLat - latPad || lat > area.maxLat + latPad) continue;
      for (const polygon of area.polygons) {
        const outer = polygon[0];
        const inOuter = pointInForestRing(lon, lat, outer);
        const inHole = inOuter && polygon.slice(1).some(ring => pointInForestRing(lon, lat, ring));
        if (inOuter && !inHole) return 0;
        for (const ring of polygon) {
          best = Math.min(best, distanceToForestRingMetres(lon, lat, ring));
          if (best <= 0.5) return 0;
        }
      }
    }
    return best;
  }

  function stopSoundscapes(reset = true) {
    for (const item of soundscapeEntries) {
      item.audio.pause(); item.audio.volume = 0;
      if (reset) {
        try { item.audio.currentTime = 0; } catch (_) {}
        item.entered = false; item.completed = false; item.blocked = false;
        if (item.isPool) item.needsRandomTrack = true;
      }
    }
  }
  function chooseRandomSound(item) {
    if (!item.files || !item.files.length) return false;
    let index = Math.floor(Math.random() * item.files.length);
    // Avoid an immediate repeat whenever the pool contains more than one recording.
    if (item.files.length > 1 && index === item.lastFileIndex)
      index = (index + 1 + Math.floor(Math.random() * (item.files.length - 1))) % item.files.length;
    item.lastFileIndex = index;
    item.audio.src = item.files[index];
    item.audio.load();
    item.needsRandomTrack = false;
    return true;
  }
  function playSoundscape(item) {
    if (item.isPool && (item.needsRandomTrack || !item.audio.src || item.audio.ended)) chooseRandomSound(item);
    const playing = item.audio.play();
    if (playing && typeof playing.catch === 'function') playing.catch(err => {
      item.blocked = true; item.entered = false;
      console.warn(`Soundscape playback failed (${item.title}):`, err);
      soundStatus.textContent = 'Audio was blocked. Tap the sound button to try again.';
    });
  }
  function updateSoundscapes() {
    if (!soundscapeEntries.length) return;
    const centre = map.getCenter(), selectedYear = year(), candidates = [];
    let nearby = 0;
    for (const item of soundscapeEntries) {
      const inDate = selectedYear >= item.from_year && selectedYear <= item.to_year;
      const distance = item.trigger === 'forests'
        ? distanceToNearestForest(centre.lng, centre.lat, selectedYear, item.radius)
        : distanceMetres(centre.lng, centre.lat, item.coordinates[0], item.coordinates[1]);
      const inside = soundscapesEnabled && inDate && distance <= item.radius;
      if (!inside) {
        if (item.entered) { item.audio.pause(); try { item.audio.currentTime = 0; } catch (_) {} }
        item.audio.volume = 0; item.entered = false; item.completed = false;
        if (item.isPool) item.needsRandomTrack = true;
        continue;
      }
      nearby++;
      const proximity = clamp01(1 - distance / item.radius);
      const attenuation = proximity * proximity * (3 - 2 * proximity);
      candidates.push({ item, gain: item.volume * attenuation });
      if (!item.entered && !item.blocked && !item.completed) {
        item.entered = true;
        playSoundscape(item); // initial play is made directly from the visitor's sound-button gesture
      }
    }
    // Keep several overlapping environmental recordings from becoming excessively loud.
    const totalGain = candidates.reduce((sum, candidate) => sum + candidate.gain, 0);
    const mixScale = totalGain > 0.85 ? 0.85 / totalGain : 1;
    for (const candidate of candidates) candidate.item.audio.volume = clamp01(candidate.gain * mixScale);
    if (soundscapesEnabled) soundStatus.textContent = nearby
      ? `${nearby} nearby soundscape${nearby === 1 ? '' : 's'}`
      : 'Enabled · move closer to hear a soundscape';
  }
  function scheduleSoundscapeUpdate() {
    if (soundscapeUpdateQueued) return;
    soundscapeUpdateQueued = true;
    requestAnimationFrame(() => { soundscapeUpdateQueued = false; updateSoundscapes(); });
  }
  async function loadSoundscapes() {
    soundToggle.disabled = true;
    try {
      const response = await fetch(BASE + SOUNDSCAPES_DIR + 'soundscapes.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const rows = Array.isArray(data.soundscapes) ? data.soundscapes : [];
      soundscapeEntries = rows.map((row, index) => {
        const trigger = String(row && (row.trigger || row.area) || '').trim().toLowerCase();
        const isForestTrigger = ['forest', 'forests'].includes(trigger);
        const coordinates = isForestTrigger ? null : contentCoordinates(row);
        const radius = Number(row && row.radius);
        const folder = typeof (row && row.folder) === 'string' ? row.folder.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') : '';
        const rawFiles = Array.isArray(row && row.files) ? row.files : null;
        const files = rawFiles ? rawFiles.map(file => {
          const path = typeof file === 'string' ? file.trim() : '';
          if (!path) return null;
          const combined = folder ? `${folder}/${path}` : path;
          return contentAssetUrl(SOUNDSCAPES_DIR, combined);
        }).filter(Boolean) : null;
        const singleUrl = !rawFiles ? contentAssetUrl(SOUNDSCAPES_DIR, row && row.file) : null;
        const urls = rawFiles ? files : (singleUrl ? [singleUrl] : []);
        if ((!isForestTrigger && !coordinates) || !Number.isFinite(radius) || radius <= 0 || !urls.length) {
          console.warn(`Skipping soundscape ${row && row.id || index + 1}: it needs a valid file (or folder and files list), coordinates or a forest trigger, and positive radius.`); return null;
        }
        const from = row.from_year == null || row.from_year === '' ? -Infinity : Number(row.from_year);
        const to = row.to_year == null || row.to_year === '' ? Infinity : Number(row.to_year);
        if (!Number.isFinite(from) && from !== -Infinity || !Number.isFinite(to) && to !== Infinity || from > to) {
          console.warn(`Skipping soundscape ${row.id || index + 1}: invalid year range.`); return null;
        }
        const audio = new Audio(); audio.preload = 'none'; audio.loop = !rawFiles && row.loop !== false; audio.volume = 0;
        if (!rawFiles && singleUrl) audio.src = singleUrl;
        const requestedVolume = row.volume == null ? 0.8 : Number(row.volume);
        const item = { id: String(row.id ?? `soundscape_${index + 1}`), title: String(row.title || row.id || `Soundscape ${index + 1}`),
          url: singleUrl, files: rawFiles ? urls : null, lastFileIndex: -1, needsRandomTrack: !!rawFiles, isPool: !!rawFiles,
          trigger: isForestTrigger ? 'forests' : 'location', coordinates, radius, from_year: from, to_year: to,
          volume: Number.isFinite(requestedVolume) ? clamp01(requestedVolume) : 0.8,
          loop: row.loop !== false, audio, entered: false, completed: false, blocked: false };
        audio.addEventListener('ended', () => {
          if (item.isPool) {
            if (item.loop && item.entered && soundscapesEnabled) { item.needsRandomTrack = true; playSoundscape(item); }
            else item.completed = true;
          } else if (!item.loop) item.completed = true;
        });
        audio.addEventListener('error', () => { console.warn(`Could not load soundscape audio: ${item.isPool ? item.files[item.lastFileIndex] : item.url}`); });
        return item;
      }).filter(Boolean);
      if (!soundscapeEntries.length) {
        soundControls.hidden = true;
        return;
      }
      soundToggle.disabled = false;
      const forestCount = forestSoundAreas.length;
      const forestPools = soundscapeEntries.filter(x => x.trigger === 'forests').length;
      soundStatus.textContent = `${soundscapeEntries.length} available · tap to enable nearby audio${forestPools && !forestCount ? ' · no forest polygons loaded' : ''}`;
    } catch (err) {
      soundControls.hidden = true;
      if (err && !String(err.message).includes('404')) console.warn('Could not load soundscapes/soundscapes.json:', err);
    }
  }
  soundToggle.addEventListener('click', () => {
    soundscapesEnabled = !soundscapesEnabled;
    soundToggle.setAttribute('aria-pressed', String(soundscapesEnabled));
    soundToggle.textContent = soundscapesEnabled ? 'Soundscapes: On' : 'Enable soundscapes';
    if (soundscapesEnabled) {
      for (const item of soundscapeEntries) { item.blocked = false; item.entered = false; item.completed = false; }
      updateSoundscapes(); // called directly in the tap gesture to satisfy browser audio policies
    } else {
      stopSoundscapes(true);
      soundStatus.textContent = 'Soundscapes are off';
    }
  });
  map.on('move', scheduleSoundscapeUpdate);
  slider.addEventListener('input', scheduleSoundscapeUpdate);
  slider.addEventListener('change', scheduleSoundscapeUpdate);

  loadComparisons();
  loadSoundscapes();

  // ============================================================ default view + idle reset
  let HOME = null, idleTimer = null, popup = null, lastIdleReset = 0;

  // ---- attract loop (visitor mode): steps through the Dates of Interest while nobody is using the screen
  let attractTimer = null, attractActive = false, attractIdx = 0;
  const attractCaption = document.createElement('div');
  attractCaption.id = 'attractCaption'; attractCaption.hidden = true;
  document.body.append(attractCaption);
  const attractYears = () => {
    const lo = Number(slider.min), hi = Number(slider.max);
    const ys = [...new Set(eventList.map(e => Math.floor(e.fromDate)).filter(y => y >= lo && y <= hi))].sort((a, b) => a - b);
    if (ys.length >= 3) return ys;
    const out = [], step = Math.ceil((hi - lo) / 40);
    for (let y = lo; y < hi; y += step) out.push(y);
    return [...out, hi];
  };
  function attractStep() {
    const ys = attractYears();
    if (attractIdx >= ys.length) attractIdx = 0;
    const y = ys[attractIdx++];
    slider.value = String(y); updateTimelineLabel(); onYearChange(false);
    const evs = eventList.filter(e => Math.floor(e.fromDate) === y);
    attractCaption.innerHTML = `<b>${y}</b>${evs.length ? ' \u2014 ' + esc(evs.map(e => e.title).join(' \u00b7 ')) : ''}<small>Touch the screen to explore</small>`;
    attractCaption.hidden = false;
    const at = evs.find(e => e.lon != null && e.lat != null && inBounds([e.lon, e.lat], AREA));
    if (at) map.flyTo({ center: [at.lon, at.lat], zoom: at.zoom ?? 16.5, pitch: 55, duration: 2500 });
  }
  function startAttract() {
    if (!ATTRACT_ENABLED || CURATOR || TOUR_MODE || attractActive) return;
    stopTimeline(); attractActive = true; attractIdx = 0;
    attractStep(); attractTimer = setInterval(attractStep, ATTRACT_DWELL_MS);
  }
  function stopAttract() {
    if (!attractActive) return;
    attractActive = false; clearInterval(attractTimer); attractTimer = null; attractCaption.hidden = true;
  }

  function goHome() {
    if (CURATOR || TOUR_MODE) return;                            // never reset under a curator who is editing, or a web visitor mid-tour
    if (popup) { popup.remove(); popup = null; }
    closeEventView();                                           // never leave an event reconstruction panel open at the default view/date
    closeComparisonPhoto();
    stopTimeline(); stopAttract();
    if (HOME) map.flyTo({ ...HOME, duration: 4000, essential: true });
    if (IDLE_RESETS_YEAR) { slider.value = String(DEFAULT_YEAR); updateTimelineLabel(); onYearChange(true); }
    if (ATTRACT_ENABLED) startAttract();
    else if (IDLE_PLAYS_TIMELINE) startIdlePlay();
  }
  // Idle playback: the timeline scrolls through the years (optionally through the seasons of each year) until someone
  // touches the screen. A touch on the play button itself just hands the running playback over to the visitor.
  let idlePlayActive = false;
  function startIdlePlay() {
    playSeasons.checked = IDLE_PLAY_SEASONS; syncSpeedLabels();
    if ([...speedSelect.options].some(o => Number(o.value) === IDLE_PLAY_STEP_MS)) speedSelect.value = String(IDLE_PLAY_STEP_MS);
    if (IDLE_PLAY_SEASONS && currentSeason !== SEASON_ORDER[0]) stepSeason(SEASON_ORDER[0], 2000);
    idlePlayActive = true;
    startTimeline();
  }
  function resetIdle(e) {
    if (attractActive) stopAttract();
    if (idlePlayActive) {
      idlePlayActive = false;
      if (!(e?.target instanceof Element && e.target.closest('#playTimeline, #timelineSpeed, #playSeasonsLabel'))) stopTimeline();
    }
    const now = performance.now();
    if (idleTimer && now - lastIdleReset < 250) return;           // pointermove fires very often
    lastIdleReset = now;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(goHome, IDLE_MS);
    if (idleCap !== Infinity) { idleCap = Infinity; syncAnim(); }
    clearTimeout(throttleTimer);
    const throttleWhenIdle = () => {
      if (timelineTimer !== null || attractActive) { throttleTimer = setTimeout(throttleWhenIdle, IDLE_THROTTLE_MS); return; }   // not while the timeline is playing
      idleCap = IDLE_ANIM_FPS; syncAnim();
    };
    throttleTimer = setTimeout(throttleWhenIdle, IDLE_THROTTLE_MS);
  }
  ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart'].forEach(ev => window.addEventListener(ev, resetIdle, { passive: true }));
  setTimeout(() => { try { resetIdle(); } catch (err) { console.warn(err); } }, 3000);   // arm the idle timer even if nobody ever touches the screen

  // ============================================================ tours (?mode=tour  or  ?tour=<id>)
  // Curator-authored guided tours, loaded from ./tours/. See tours/TOURS.md for the file format.
  //   tours/index.json            { "tours": [ { "id", "title", "description", "image", "file" } ] }
  //   tours/<id>/tour.json        the tour itself (paths inside it are relative to that folder)
  const TOURS_DIR = './tours/';
  const tourParams = new URLSearchParams(location.search);
  let tourUI = null, tour = null, tourBase = '', tourIdx = -1, tourToken = 0;
  let tourTimers = [], yearAnim = null;
  const toursReady = () => HOME ? Promise.resolve() : new Promise(r => map.once('load', () => setTimeout(r, 0)));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const tourUrl = p => /^(https?:)?\/\//.test(p) || p.startsWith('/') ? p : tourBase + p;
  const fetchTourJson = async url => { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error('HTTP ' + r.status + ' for ' + url); return r.json(); };
  const fetchTourText = async p => { try { const r = await fetch(tourUrl(p), { cache: 'no-cache' }); return r.ok ? (await r.text()).trim() : null; } catch (_) { return null; } };

  const distM = (a, b) => { const R = 6371000, rad = d => d * Math.PI / 180, dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
  const compass = (a, b) => { const rad = d => d * Math.PI / 180, y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
    const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
    const deg = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360; return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(deg / 45) % 8]; };
  const walkText = (a, b) => { const d = distM(a, b), mins = Math.max(1, Math.round(d / 80));
    return `${d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(1) + ' km'} ${compass(a, b)} \u00b7 about ${mins} min walk`; };

  // ---- timeline control
  function cancelYearAnim() { if (yearAnim) { clearInterval(yearAnim); yearAnim = null; } }
  const tourYear = y => clamp(Math.round(Number(y)), Number(slider.min), Number(slider.max));
  function setTourYear(y) {
    cancelYearAnim(); y = tourYear(y);
    if (Number(slider.value) === y) return;
    slider.value = String(y); updateTimelineLabel(); onYearChange(false);
  }
  function sweepTourYear(to, ms) {
    cancelYearAnim(); to = tourYear(to);
    const from = Number(slider.value), t0 = performance.now();
    if (from === to || !(ms > 0)) return setTourYear(to);
    yearAnim = setInterval(() => {
      const p = Math.min(1, (performance.now() - t0) / ms), e = p < .5 ? 2 * p * p : 1 - 2 * (1 - p) ** 2;
      const y = Math.round(from + (to - from) * e);
      if (y !== Number(slider.value)) { slider.value = String(y); updateTimelineLabel(); onYearChange(false); }
      if (p >= 1) cancelYearAnim();
    }, Math.max(120, 2 * lastApplyMs));
  }
  function clearTourTimers() { tourTimers.forEach(clearTimeout); tourTimers = []; cancelYearAnim(); }

  // ---- map furniture: 3D location poles, "You're here", and a dashed leg to the next stop
  // The poles are real objects in the viewer's Three.js scene, standing on the same LiDAR ground heights as the buildings,
  // so they stay put as the camera tilts (HTML markers are anchored to a flat map and drift against the 3D terrain).
  // Geometry is built in "pixel" units and scaled by metres-per-pixel each frame, so a pole is always about the same size on screen.
  const PIN_H = 120, PIN_MIN_SCALE = 0.12;                 // pole height in px-units; never shorter than ~14 m in the world
  const PIN_COL = { cur: 0xb4562b, stop: 0x44683a, past: 0x8a9a82, here: 0x2a6fdb };
  const pinGeo = {
    pole: new THREE.CylinderGeometry(1.8, 1.8, PIN_H, 8).rotateX(Math.PI / 2).translate(0, 0, PIN_H / 2),
    head: new THREE.SphereGeometry(1, 20, 14), ring: new THREE.RingGeometry(13, 19, 36),
  };
  let tourPins = [], tourLabelHost = null;
  const pinScale = zoom => Math.max(mPerPx(zoom), PIN_MIN_SCALE);
  function makePin(kind, lon, lat, label) {
    const mat = new THREE.MeshBasicMaterial({ color: PIN_COL[kind], side: THREE.DoubleSide });
    mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -2;
    const g = new THREE.Group(), pole = new THREE.Mesh(pinGeo.pole, mat), head = new THREE.Mesh(pinGeo.head, mat), ring = new THREE.Mesh(pinGeo.ring, mat);
    head.position.z = PIN_H; ring.position.z = 0.6;
    g.add(pole, head, ring); g.visible = true; tourPinGroup.add(g);
    const [e, n] = frame.toLocal(lon, lat);
    const el = document.createElement('div'); el.className = kind === 'here' ? 'tour-here-label' : 'tour-pin'; el.textContent = label; el.style.display = 'none';
    tourLabelHost.append(el);
    return { kind, g, mat, head, ring, e, n, z: 0, el, lon, lat };
  }
  function styleTourPin(p, state) {                       // state: cur | stop | past | here
    p.mat.color.setHex(PIN_COL[state]); p.state = state;
    p.head.userData.r = state === 'cur' ? 15 : state === 'here' ? 10 : 11;
    p.el.className = (p.kind === 'here' ? 'tour-here-label' : 'tour-pin') + (state === 'cur' ? ' cur' : '');
  }
  function updateTourPins(zoom) {                         // called once per frame from the scene layer
    const sc = pinScale(zoom), lift = 0.2 + 1.0 * mPerPx(zoom);
    for (const p of tourPins) {
      p.z = Number(heightAt(p.e, p.n)) || 0;
      p.g.position.set(p.e, p.n, p.z + lift); p.g.scale.setScalar(sc);
      const r = p.head.userData.r || 11; p.head.scale.setScalar(r);
    }
  }
  const _pm = new THREE.Matrix4(), _pv = new THREE.Vector4();
  function updateTourLabels() {                           // HTML number badges, pinned to the projected head of each pole
    if (!tourPins.length || !haveMatrix) return;
    const cv = map.getCanvas(), w = cv.clientWidth, h = cv.clientHeight, sc = pinScale(map.getZoom());
    _pm.fromArray(lastMatrix).multiply(localToMerc);
    for (const p of tourPins) {
      _pv.set(p.e, p.n, p.z + PIN_H * sc, 1).applyMatrix4(_pm);
      const x = (_pv.x / _pv.w * 0.5 + 0.5) * w, y = (1 - (_pv.y / _pv.w * 0.5 + 0.5)) * h, on = _pv.w > 0 && x > -60 && x < w + 60 && y > -60 && y < h + 60;
      p.el.style.display = on ? '' : 'none';
      if (on) p.el.style.transform = `translate(${x}px, ${y}px) translate(${p.kind === 'here' ? '18px, -50%' : '-50%, -50%'})`;
    }
  }
  function clearTourMap() {
    tourPins.forEach(p => { tourPinGroup.remove(p.g); p.mat.dispose(); p.el.remove(); }); tourPins = [];
    try { if (map.getLayer('tour-leg')) map.removeLayer('tour-leg'); if (map.getSource('tour-leg')) map.removeSource('tour-leg'); } catch (_) {}
    map.triggerRepaint();
  }
  function buildTourMap() {
    clearTourMap();
    if (!tourLabelHost) { tourLabelHost = document.createElement('div'); tourLabelHost.id = 'tourLabels'; map.getCanvasContainer().append(tourLabelHost); map.on('render', updateTourLabels); }
    tour.stops.forEach((s, i) => { const p = makePin('stop', s.lon, s.lat, String(i + 1)); p.title = s.title; tourPins.push(p); });
    if (tour.here) tourPins.push(makePin('here', tour.here.lon, tour.here.lat, tour.here.label || "You're here"));
    markPins(); map.triggerRepaint();
  }
  function markPins() {
    tourPins.forEach((p, i) => styleTourPin(p, p.kind === 'here' ? 'here' : i === tourIdx ? 'cur' : i < tourIdx ? 'past' : 'stop'));
    map.triggerRepaint();
  }
  function showLeg(from, to) {
    try {
      const data = { type: 'Feature', geometry: { type: 'LineString', coordinates: from && to ? [[from.lon, from.lat], [to.lon, to.lat]] : [] } };
      if (map.getSource('tour-leg')) { map.getSource('tour-leg').setData(data); return; }
      map.addSource('tour-leg', { type: 'geojson', data });
      map.addLayer({ id: 'tour-leg', type: 'line', source: 'tour-leg', paint: { 'line-color': '#b4562b', 'line-width': 4, 'line-dasharray': [1.5, 1.5], 'line-opacity': .9 } });
    } catch (err) { console.warn('Tour leg:', err); }
  }

  // ---- UI shell
  function ensureTourUI() {
    if (tourUI) return tourUI;
    tourUI = document.createElement('div'); tourUI.id = 'tourUI'; tourUI.setAttribute('role', 'region'); tourUI.setAttribute('aria-label', 'Guided tour');
    tourUI.setAttribute('aria-live', 'polite'); document.body.append(tourUI); return tourUI;
  }
  const mediaHtml = (img, cap) => img ? `<figure><img src="${esc(tourUrl(img))}" alt="${esc(cap || '')}" onerror="this.closest('figure').remove()">${cap ? `<figcaption>${esc(cap)}</figcaption>` : ''}</figure>` : '';
  const stopAudio = () => { const a = tourUI && tourUI.querySelector('audio'); if (a) { a.pause(); a.removeAttribute('src'); a.load(); } };

  // ---- picker
  async function showPicker() {
    tourToken++; clearTourTimers(); clearTourMap(); stopAudio(); tour = null; tourIdx = -1;
    const ui = ensureTourUI(); ui.hidden = false;
    ui.innerHTML = `<div class="t-scroll"><div class="t-kicker">Guided tours</div><h2>Dunkeld &amp; Birnam through time</h2><div class="t-empty">Loading tours\u2026</div></div>`;
    let list = [];
    try { list = (await fetchTourJson(TOURS_DIR + 'index.json')).tours || []; } catch (err) { console.warn('tours/index.json:', err); }
    const body = list.length ? `<div class="t-list">${list.map((t, i) => `<div class="t-card">${t.image ? `<img src="${esc(TOURS_DIR + t.image)}" alt="" onerror="this.remove()">` : ''}<h3>${esc(t.title || t.id)}</h3><small>${[t.duration_min && t.duration_min + ' min', t.stops && t.stops + ' stops'].filter(Boolean).join(' \u00b7 ')}</small>${t.description ? `<div>${esc(t.description)}</div>` : ''}<div style="margin-top:8px"><button class="primary" data-i="${i}">Start tour</button></div></div>`).join('')}</div>`
      : `<div class="t-empty">No tours are available yet.</div>`;
    ui.innerHTML = `<div class="t-scroll"><div class="t-kicker">Guided tours</div><h2>Dunkeld &amp; Birnam through time</h2>${body}</div><div class="t-bar"><span class="grow"></span><button class="link" id="tourExplore">Explore the map freely</button></div>`;
    ui.querySelectorAll('[data-i]').forEach(b => b.onclick = () => loadTour(list[Number(b.dataset.i)]));
    $('tourExplore').onclick = exitTour;
    document.documentElement.dataset.tour = '1';
  }

  async function loadTour(entry) {
    const ui = ensureTourUI(); ui.hidden = false;
    ui.innerHTML = `<div class="t-scroll"><div class="t-empty">Loading tour\u2026</div></div>`;
    try {
      const file = entry.file || (entry.id + '/tour.json');
      const url = TOURS_DIR + file; tourBase = url.slice(0, url.lastIndexOf('/') + 1);
      const t = await fetchTourJson(url);
      t.stops = (t.stops || []).filter(s => {
        const ok = Number.isFinite(Number(s.lon)) && Number.isFinite(Number(s.lat));
        if (!ok) console.warn('Tour stop skipped (no lon/lat):', s.title);
        else if (!inBounds([Number(s.lon), Number(s.lat)], AREA)) console.warn('Tour stop is outside the mapped area:', s.title);
        return ok;
      }).map(s => ({ ...s, lon: Number(s.lon), lat: Number(s.lat) }));
      if (!t.stops.length) throw new Error('This tour has no stops');
      if (t.here) t.here = { ...t.here, lon: Number(t.here.lon), lat: Number(t.here.lat) };
      tour = t; if (!tour.title) tour.title = entry.title || entry.id;
      await toursReady(); buildTourMap(); showIntro();
    } catch (err) {
      console.warn('Tour load failed', err);
      ui.innerHTML = `<div class="t-scroll"><h2>Sorry</h2><div class="t-empty">That tour could not be loaded (${esc(err.message)}).</div></div><div class="t-bar"><button id="tourBack">Back</button></div>`;
      $('tourBack').onclick = showPicker;
    }
  }

  // ---- intro ("You're here" overview), stops, and finish
  async function showIntro() {
    const token = ++tourToken; clearTourTimers(); stopAudio(); tourIdx = -1; markPins(); showLeg(null, null);
    const ov = tour.overview || tour.here || tour.stops[0];
    map.flyTo({ center: [ov.lon, ov.lat], zoom: ov.zoom ?? 16, pitch: ov.pitch ?? 50, bearing: ov.bearing ?? 0, duration: 2500, essential: true });
    if (tour.start_year != null) setTourYear(tour.start_year); else setTourYear(CURRENT_YEAR);
    const text = tour.intro_file ? await fetchTourText(tour.intro_file) : (tour.intro || tour.description || '');
    if (token !== tourToken) return;
    const first = tour.here ? `<div class="t-next">First stop: <b>${esc(tour.stops[0].title)}</b> \u2014 ${walkText(tour.here, tour.stops[0])}</div>` : '';
    tourUI.innerHTML = `<div class="t-scroll"><div class="t-kicker">Guided tour \u00b7 ${tour.stops.length} stops${tour.duration_min ? ' \u00b7 ' + esc(tour.duration_min) + ' min' : ''}</div>
      <h2>${esc(tour.title)}</h2>${mediaHtml(tour.image, tour.image_caption)}<div class="t-text">${esc(text || '')}</div>${first}</div>
      <div class="t-bar"><button class="link" id="tourExit">Exit</button><span class="grow"></span><button class="primary" id="tourBegin">Begin tour \u2192</button></div>`;
    $('tourExit').onclick = exitToPicker; $('tourBegin').onclick = () => goStop(0);
  }

  async function goStop(i) {
    if (i >= tour.stops.length) return showFinish();
    i = Math.max(0, i);
    const token = ++tourToken, s = tour.stops[i], prev = i > 0 ? tour.stops[i - 1] : tour.here, next = tour.stops[i + 1];
    clearTourTimers(); stopAudio(); tourIdx = i; markPins(); showLeg(s, next);
    try { const u = new URL(location.href); u.searchParams.set('stop', String(i + 1)); history.replaceState(null, '', u); } catch (_) {}
    if (s.season) { $('season').value = s.season; applySeason(s.season); }
    if (s.night != null && $('nightMode').checked !== !!s.night) { $('nightMode').checked = !!s.night; applyNightMode(!!s.night); }
    map.flyTo({ center: [s.lon, s.lat], zoom: s.zoom ?? 17, pitch: s.pitch ?? 55, bearing: s.bearing ?? map.getBearing(), duration: s.fly_ms ?? 3500, essential: true });
    if (s.year != null) { if (s.year_sweep_ms) sweepTourYear(s.year, s.year_sweep_ms); else setTourYear(s.year); }
    // The "flick into modern times": timed year changes after arrival. mode "sweep" animates; default is a jump.
    (s.year_steps || []).forEach(st => tourTimers.push(setTimeout(() => {
      if (token !== tourToken) return;
      st.mode === 'sweep' ? sweepTourYear(st.year, st.duration_ms ?? 3000) : setTourYear(st.year);
      const chip = tourUI.querySelector('.t-year'); if (chip) chip.textContent = tourYear(st.year);
    }, st.after_ms ?? 0)));
    const text = s.text_file ? await fetchTourText(s.text_file) : (s.text || '');
    if (token !== tourToken) return;
    const last = i === tour.stops.length - 1;
    const nextLine = next ? `<div class="t-next">Next: <b>${esc(next.title)}</b> \u2014 ${walkText(s, next)}</div>` : `<div class="t-next">That\u2019s the last stop.</div>`;
    const ys = s.year != null ? tourYear(s.year) : null;
    tourUI.innerHTML = `<div class="t-dots">${tour.stops.map((_, k) => `<span class="${k < i ? 'done' : k === i ? 'cur' : ''}"></span>`).join('')}</div>
      <div class="t-scroll"><div class="t-kicker">Stop ${i + 1} of ${tour.stops.length}${prev && i === 0 && tour.here ? ' \u00b7 ' + walkText(tour.here, s) : ''}</div>
      <h2>${esc(s.title)}</h2>${ys != null ? `<div class="t-year">${ys}</div>` : ''}${mediaHtml(s.image, s.image_caption)}
      ${s.audio ? `<audio controls preload="auto" src="${esc(tourUrl(s.audio))}" onerror="this.remove()"></audio>` : ''}
      <div class="t-text">${esc(text || '')}</div>${nextLine}</div>
      <div class="t-bar"><button id="tourBack" ${i === 0 ? 'disabled' : ''}>\u2190 Back</button><button class="link" id="tourExit">Exit</button><span class="grow"></span><button class="primary" id="tourNext">${last ? 'Finish' : 'Next \u2192'}</button></div>`;
    $('tourBack').onclick = () => goStop(i - 1); $('tourNext').onclick = () => goStop(i + 1); $('tourExit').onclick = exitToPicker;
    const a = tourUI.querySelector('audio');
    if (a) {
      a.play().catch(() => {});                                   // allowed once the visitor has tapped Begin/Next; otherwise they press play
      if (s.advance === 'auto') a.addEventListener('ended', () => { if (token === tourToken) goStop(i + 1); });
    } else if (s.advance === 'auto') tourTimers.push(setTimeout(() => { if (token === tourToken) goStop(i + 1); }, s.dwell_ms ?? 15000));
  }

  function showFinish() {
    tourToken++; clearTourTimers(); stopAudio(); markPins(); showLeg(null, null);
    tourUI.innerHTML = `<div class="t-scroll"><div class="t-kicker">Tour complete</div><h2>Thanks for walking with us</h2><div class="t-text">${esc(tour.outro || 'You can explore the map freely, or try another tour.')}</div></div>
      <div class="t-bar"><button id="tourAgain">Replay</button><span class="grow"></span><button id="tourMore">More tours</button><button class="primary" id="tourFree">Explore</button></div>`;
    $('tourAgain').onclick = showIntro; $('tourMore').onclick = exitToPicker; $('tourFree').onclick = exitTour;
    if (tour.end_year != null) setTourYear(tour.end_year);
  }
  function exitToPicker() { showPicker(); if (HOME) map.flyTo({ ...HOME, duration: 2500, essential: true }); setTourYear(CURRENT_YEAR); }
  function exitTour() {
    tourToken++; clearTourTimers(); clearTourMap(); stopAudio(); tour = null; tourIdx = -1;
    if (tourUI) tourUI.hidden = true;
    delete document.documentElement.dataset.tour;
    if (HOME) map.flyTo({ ...HOME, duration: 2500, essential: true });
    setTourYear(CURRENT_YEAR);
    // a small button to return to the tour list
    let b = $('tourReturn');
    if (!b) { b = document.createElement('button'); b.id = 'tourReturn'; b.type = 'button'; b.textContent = '\u2630 Tours';
      b.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:5;min-height:46px;padding:6px 16px;border-radius:23px;border:0;background:#44683a;color:#fff;font:600 16px system-ui,sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.4);cursor:pointer';
      b.onclick = () => { b.remove(); showPicker(); }; document.body.append(b); }
  }
  window.addEventListener('keydown', e => {
    if (!tour || tourIdx < 0 || /^(INPUT|SELECT|TEXTAREA|AUDIO)$/.test(document.activeElement && document.activeElement.tagName)) return;
    if (e.key === 'ArrowRight') goStop(tourIdx + 1); else if (e.key === 'ArrowLeft') goStop(tourIdx - 1);
  });

  async function initTours() {
    document.documentElement.dataset.tour = '1';
    const want = tourParams.get('tour');
    if (!want) return showPicker();
    ensureTourUI().innerHTML = `<div class="t-scroll"><div class="t-empty">Loading tour\u2026</div></div>`;
    let entry = { id: want };
    try { const idx = (await fetchTourJson(TOURS_DIR + 'index.json')).tours || []; entry = idx.find(t => t.id === want) || entry; } catch (_) {}
    await loadTour(entry);
    const n = Number(tourParams.get('stop'));                       // deep link: ?tour=<id>&stop=3
    if (tour && n >= 1 && n <= tour.stops.length) goStop(n - 1);
  }
  if (TOUR_MODE) initTours();

  // ============================================================ popups / picking
  const PICK = ['master-footprints'];
  const BASE_PICK = ['base-fields-outline', 'base-fields-base',
    'base-water', 'base-river', 'base-stream', 'urban-ground', 'base-green', 'base-wood'];
  const row = (k, v) => v === undefined || v === null || v === '' || v === 'null' ? '' : `<div><b>${esc(k)}</b> ${esc(v)}</div>`;

  // Notes may be inline text or a path to a text file. Loading never throws: a bad file just means no note.
  const noteCache = new Map();
  async function noteText(raw) {
    if (raw == null || raw === '' || raw === 'null') return null;
    raw = String(raw);
    if (!(/^\S+$/.test(raw) && /[\/.]/.test(raw))) return raw;           // inline text
    if (!CURATOR && noteCache.has(raw)) return noteCache.get(raw);
    try {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 4000);
      const r = await fetch(raw, { signal: ctl.signal, cache: CURATOR ? 'no-store' : 'default' });
      clearTimeout(timer);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const text = (await r.text()).trim() || null;
      noteCache.set(raw, text);
      return text;
    } catch (err) { console.warn('Could not load note', raw, err); return null; }
  }
  // Visitors see the confidence in the wording ("c. 1809", "possibly 1823"); curators see the numbers and warnings.
  const dateLabel = p => { const c = dateConfidence(p); return dateRangeText(toYear(p.from_year), toYear(p.to_year), c.from, c.to); };
  const confTag = c => c ? ` (${CONF_LABEL[c]})` : '';
  const years = p => { const c = dateConfidence(p); return row('years', `${p.from_year ?? '(none)'}${p.from_year != null ? confTag(c.from) : ''} \u2013 ${p.to_year ?? '(none)'}${p.to_year != null ? confTag(c.to) : ''}`); };

  // Visitors: name, dates, note. Curators: every stored property plus data-quality flags.
  const visitorHtml = async (fallback, p) => {
    const note = await noteText(p.notes);
    return `<div class="pu"><h3>${esc(p.name || fallback)}</h3><div class="pu-dates">${esc(dateLabel(p))}</div>${note ? `<p class="pu-note">${esc(note)}</p>` : ''}</div>`;
  };
  const curatorHtml = async (title, p) => {
    const note = await noteText(p.notes);
    const SKIP = new Set(['notes', 'from_year', 'to_year', 'from_conf', 'to_conf', 'date_conf']);
    const conf = dateConfidence(p);
    const keys = Object.keys(p).filter(k => !k.startsWith('_') && !SKIP.has(k)).sort((a, b) => ['id', 'name'].indexOf(b) - ['id', 'name'].indexOf(a));
    const fields = keys.map(k => row(k, typeof p[k] === 'object' && p[k] !== null ? JSON.stringify(p[k]) : p[k])).join('');
    const flags = [
      toYear(p.from_year) == null && 'No start year: shown from the start of the timeline',
      toYear(p.to_year) == null && 'No end year: shown up to the present',
      toYear(p.from_year) != null && conf.from === 0 && 'Start year: confidence not recorded (from_conf: 1 confirmed, 2 approximate, 3 conjectural)',
      toYear(p.to_year) != null && conf.to === 0 && 'End year: confidence not recorded (to_conf: 1 confirmed, 2 approximate, 3 conjectural)',
      toYear(p.from_year) != null && conf.from === 3 && 'Start year is conjectural',
      toYear(p.to_year) != null && conf.to === 3 && 'End year is conjectural',
      !p.name && 'No name',
      !p.src && !p.date_src && 'No source recorded',
      p.notes && note == null ? `Note could not be loaded (${p.notes})` : (!p.notes && 'No note'),
    ].filter(Boolean).map(m => `<div class="pu-flag">\u26a0 ${esc(m)}</div>`).join('');
    return `<b>${esc(title)}</b>${years(p)}${fields}${row('notes', note)}${flags}`;
  };
  const popupHtml = (title, p) => CURATOR ? curatorHtml(title, p) : visitorHtml(title, p);
  function showPopup(lngLat, html) {
    if (popup) popup.remove();
    popup = new maplibregl.Popup({ maxWidth: CURATOR ? '340px' : '420px', className: CURATOR ? 'popup-curator' : 'popup-visitor' })
      .setLngLat(lngLat).setHTML(html).addTo(map);
  }

  // Click-picking for railway and border meshes (buildings use pickModel above).
  const shownInScene = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  function pickItems(pt, items) {
    const live = items.filter(it => it.group && shownInScene(it.group));
    if (!live.length) return null;
    const cv = map.getCanvas();
    const nx = (pt.x / cv.clientWidth) * 2 - 1, ny = 1 - (pt.y / cv.clientHeight) * 2;
    _inv.fromArray(lastMatrix).multiply(localToMerc).invert();
    _ra.set(nx, ny, -1).applyMatrix4(_inv);
    _rb.set(nx, ny, 1).applyMatrix4(_inv);
    raycaster.ray.origin.copy(_ra);
    raycaster.ray.direction.copy(_rb).sub(_ra).normalize();
    const hit = raycaster.intersectObjects(live.map(it => it.group), true)[0];
    if (!hit) return null;
    for (let o = hit.object; o; o = o.parent) { const it = live.find(x => x.group === o); if (it) return it; }
    return null;
  }

  map.on('click', async e => {
    try {
      if (haveMatrix && modelsShown && modelRoot.visible) {         // 1. 3D buildings
        const hit = pickModel(e.point);
        if (hit) { showPopup(e.lngLat, await popupHtml('Building', hit.props)); return; }
      }
      if (haveMatrix) {                                             // 2. road bridge, railway + border meshes
        const roadBridge = pickItems(e.point, roadBridgeItems);
        if (roadBridge) { showPopup(e.lngLat, await popupHtml('Road bridge', roadBridge.props)); return; }
        const rail = pickItems(e.point, railwayItems);
        if (rail) { showPopup(e.lngLat, await popupHtml('Railway', rail.props)); return; }
        const border = pickItems(e.point, borderItems);
        if (border) { showPopup(e.lngLat, await popupHtml('Wall, hedge or fence', border.props)); return; }
      }
      const f = map.queryRenderedFeatures(e.point, { layers: PICK.filter(id => map.getLayer(id)) })[0];   // 3. building footprints
      if (f) { showPopup(e.lngLat, await popupHtml('Building', f.properties)); return; }
      if (map.getLayer('forest-floor')) {                           // 4. forests
        const ff = map.queryRenderedFeatures(e.point, { layers: ['forest-floor'] })[0];
        if (ff) { showPopup(e.lngLat, await popupHtml('Woodland', ff.properties)); return; }
      }
      const road = map.queryRenderedFeatures(e.point, { layers: ROAD_AREA_LAYER_IDS.filter(id => map.getLayer(id)) })[0];   // 5. roads
      if (road) { showPopup(e.lngLat, await popupHtml('Road or route', road.properties)); return; }
      const base = map.queryRenderedFeatures(e.point, { layers: BASE_PICK.filter(id => map.getLayer(id)) })[0];   // 6. water, ground, green
      if (base && (CURATOR || String(base.properties.kind || '').toLowerCase() === 'fields' || base.properties.name || base.properties.notes))
        showPopup(e.lngLat, await popupHtml('Landscape feature', base.properties));
    } catch (err) {
      console.warn('Click handler failed', err);
      showPopup(e.lngLat, '<div class="pu"><p class="pu-note">Sorry, the details for this feature could not be loaded.</p></div>');
    }
  });

  // hover cursor: at most ~10 queries per second, only when no button is held and the map is still
  let hoverPoint = null, hoverTimer = 0, lastHover = 0;
  map.on('mousemove', e => {
    if (e.originalEvent.buttons) return;
    hoverPoint = e.point;
    if (hoverTimer) return;
    hoverTimer = setTimeout(() => {
      hoverTimer = 0; lastHover = performance.now();
      if (map.isMoving()) return;
      const layers = [...PICK, ...BASE_PICK, 'forest-floor', ...ROAD_AREA_LAYER_IDS].filter(id => map.getLayer(id));
      map.getCanvas().style.cursor = layers.length && map.queryRenderedFeatures(hoverPoint, { layers }).length ? 'pointer' : '';
    }, Math.max(0, 100 - (performance.now() - lastHover)));
  });

  map.on('error', e => console.warn('Map error:', e && e.error && e.error.message));

  // ============================================================ status + performance readout
  function updateStatus() {
    statusEl.textContent = (textureSummary() ? textureSummary() + '. ' : '') +
      `Terrain: ${demMeta ? `LiDAR DTM (z${demMeta.minzoom}–${demMax})` : 'global DEM (~10–30 m)'}. ` +
      `${base.features.length} base features, ${fieldFeatures.length} field polygon(s), ${urbanGroundFeatures.length} urban ground polygon(s). ` +
      `${borders.features.length} border line(s) (${borderModels.length} generated model manifest entries, ${borderItems.length} loaded${borderModelsPending ? `, ${borderModelsPending} loading` : ''}${borderFailures.length ? `, ${borderFailures.length} failed` : ''}). ` +
      (master ? `${master.features.length} buildings` +
        (modelOk || modelFailed ? ` (${modelOk} detailed model${modelOk === 1 ? '' : 's'}${modelFallbackCount ? `, ${modelFallbackCount} standalone fallback` : ''}${modelFailed ? `, ${modelFailed} failed` : ''}). ` : '. ')
        : 'No buildings file. ') +
      (forests.features.length
        ? `${forests.features.length} forests` + (stats.built ? ` (${stats.trees.toLocaleString()} trees${stats.thin < 1 ? ', thinned' : ''}). ` : '. ')
        : 'No forest polygons loaded. ') +
      `${roadAreas.features.length} buffered road/rail polygons, ${roadCentres.features.length} road centrelines (${ROAD_LINES_FROM_AREAS ? 'traced from the polygons' : 'from roads.geojson'}). ` +
      (railwayCandidates.length ? `${railwayCandidates.length} railway mesh features (${railwayItems.length} loaded${railwayModelsPending ? `, ${railwayModelsPending} loading` : ''}${railwayFailures.length ? `, ${railwayFailures.length} failed` : ''}). ` : 'No railway mesh features in railway_models.geojson. ') +
      (lampCandidates.length ? `${lampCandidates.length} road piece(s) lined with lamps (${lampTotal} lamps placed, ${lampsShown} in this year${lampState === 'loading' ? ', loading' : ''}${lampFailures.length ? `, ${lampFailures.length} failed` : ''}). ` : '') +
      (roadBridgeCandidates.length ? `${roadBridgeCandidates.length} road bridge meshes (${roadBridgeItems.length} loaded${roadBridgeModelsPending ? `, ${roadBridgeModelsPending} loading` : ''}${roadBridgeFailures.length ? `, ${roadBridgeFailures.length} failed` : ''}). ` : 'No road bridge mesh features in road_bridge_models.geojson. ') +
      `${trainRailSegments.length} rail route segments; ${movingTrainCount()} moving, ${dwellingTrainCount()} at a station and ${parkedTrainCount()} parked train(s). ` +
      (eventList.length ? `${eventList.length} events. ` : '') +
      (histMaps.length ? `${histMaps.length} historic map(s).` : 'No maps.json.') +
      (stats.built && (stats.boats || stats.birds) ? ` ${stats.boats} boats and ${stats.birds} birds.` : '') +
      (base.features.length ? '' : ' (Run fetch_base_data.py for water, roads and woods.)');
  }

let frames = 0, goodSecs = 0;
map.on('render', () => frames++);
setInterval(() => {
  if (document.hidden) { frames = 0; return; }
  // ease the water/life frame rate down if the device can't keep up, and back up after a minute of coping fine.
  // Only judged once everything has loaded and the map is still, so start-up work can't trigger it.
  const settled = stats.built && modelsPending === 0 && !map.isMoving();
  if (settled && animFps && animFps === animTarget) {
    if (frames < animTarget * 0.7 && animTarget > 6) {
      animTarget = Math.max(6, Math.round(animTarget * 0.8)); goodSecs = 0; syncAnim();
    } else if (frames >= animTarget * 0.9 && animTarget < TIER.animFps) {
      if (++goodSecs >= 60) { goodSecs = 0; animTarget = Math.min(TIER.animFps, Math.round(animTarget * 1.25)); syncAnim(); }
    } else goodSecs = 0;
  }
  const ri = worldDrawn && sceneLayer.renderer ? sceneLayer.renderer.info : null;
  renderInfo = ri ? `${ri.render.calls} calls · ${Math.round(ri.render.triangles / 1000)}k tris · ${ri.memory.geometries} geo · ${ri.memory.textures} tex` : '';
  if (!$('infoContent').hidden) $('perf').textContent = `${frames} fps · ${QUALITY} quality · trees ${treeGroup.visible ? (stats.treeLod || '—') : 'off'} LOD · last year update ${lastApplyMs.toFixed(0)} ms` +
    (renderInfo ? ` · ${renderInfo}` : '') +
    ` · ${modelBatches.size} shared building batches · ${sharedMaterialCount} shared materials · ${sharedTextureCount} shared textures`;
  frames = 0;
}, 1000);

  // ============================================================ opening load (drives the loading bar)
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function preloadAssets() {
    preloading = true;
    try {
      const jobs = [ensureModels(), ensureRailwayModels(), ensureRoadBridgeModels(), ensureBorderModels(), ensureLamps(), preloadTrainModels()];
      const pending = () => modelsPending + railwayModelsPending + roadBridgeModelsPending + borderModelsPending + trainModelsPending;
      const total = pending();
      if (!total) return;
      const poll = setInterval(() => Loader.set('models', 1 - pending() / total, `Loading 3D models… ${total - pending()} / ${total}`), 120);
      try {
        await Promise.all(jobs);
        for (let i = 0; i < 300 && pending() > 0; i++) await sleep(100);   // models already queued by an earlier call
      } finally { clearInterval(poll); }
    } finally { preloading = false; }
  }
  // Road lines (centre marks, wear, ruts) only exist as zoom 15+ tiles, which MapLibre otherwise builds the first time
  // someone zooms in. Visit every part of the area at those zooms now, behind the loading screen, then put the camera back.
  async function prewarmRoadLines() {
    const cam = { center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() };
    const passes = [[15.3, 2], [16.2, 3]], total = passes.reduce((a, [, n]) => a + n * n, 0);
    let done = 0;
    try {
      for (const [zoom, n] of passes) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        map.jumpTo({ center: [W + (E - W) * (i + 0.5) / n, S + (N - S) * (j + 0.5) / n], zoom, pitch: 0, bearing: 0 });
        await sleep(80);
        for (let k = 0; k < 40 && !map.isSourceLoaded('roadCentres'); k++) await sleep(60);
        Loader.set('roads', 0.5 + 0.5 * ++done / total, 'Drawing the old roads…');
      }
    } catch (err) { console.warn('Road line prewarm:', err); }
    finally { map.jumpTo(cam); }
  }
  async function finishLoading(sceneBuild, modelPreload) {
    try {
      Loader.set('map', 0.5, 'Weathering terrain…');
      await Promise.race([new Promise(r => map.once('idle', r)), sleep(8000)]);
      Loader.set('map', 1, 'Flowing water, fluttering birds, and spreading trees…');
      // Scene generation and the full model preload are already running concurrently.
      await Promise.all([sceneBuild, modelPreload, prewarmRoadLines()]);
      Loader.set('scene', 1, 'Building buildings…');
      Loader.set('models', 1, 'Almost there…');
      await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));   // let the label paint before the next heavy step
      try { prepareTraffic(); } catch (err) { console.warn('Traffic preparation:', err); }
      await warmWorld();                       // draw every 3D object once so the first zoom-in doesn't stall
      map.triggerRepaint();
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));   // let the first full frame draw
    } catch (err) {
      console.warn('Opening load:', err);
    } finally {
      Loader.done();
      try {                                    // diagnostics: report any main-thread stall over 250 ms, with the zoom it happened at
        new PerformanceObserver(list => { for (const e of list.getEntries()) if (e.duration > 250)
          console.warn(`Long task: ${Math.round(e.duration)} ms at zoom ${map.getZoom().toFixed(2)}`); }).observe({ entryTypes: ['longtask'] });
      } catch (_) { /* longtask is not available in every browser */ }
      prewarmSeasonalTextures(map);            // other seasons' textures, only once the viewer is usable
      fieldTextures.prewarm([...FIELD_SEASONS].sort((a, b) => ((FIELD_SEASONS.indexOf(a) - FIELD_SEASONS.indexOf(season0) + 4) % 4) - ((FIELD_SEASONS.indexOf(b) - FIELD_SEASONS.indexOf(season0) + 4) % 4)));
    }
  }

  // ============================================================ go
  // Curved ridge lines for every field whose pre-Improvement look is rig-and-furrow.
  function buildRigFeatures() {
    const out = [];
    for (const f of fieldFeatures) {
      const look = fieldLookById.get(f.properties._fid);
      if (!look || !RIG_LOOKS.includes(look.earlyLook)) continue;
      const d = FIELD_DIRECTIONS[look.dir] || FIELD_DIRECTIONS[0], len = Math.hypot(d.dx, d.dy);
      farmFeaturePolygons(f).forEach((poly, pi) => {
        const lines = buildRigLines(poly.rings, [d.dx / len, d.dy / len], { rng: mulberry32(farmHash(`${f.properties._fid}:${pi}:rig`)) });
        for (const [kind, set] of [['furrow', lines.furrows], ['crest', lines.crests]]) for (const line of set)
          out.push({ type: 'Feature', properties: { kind, look: look.earlyLook, _from: f.properties._from, _to: f.properties._to },
            geometry: { type: 'LineString', coordinates: line.map(([x, y]) => frame.toLonLat(x, y).map(v => +v.toFixed(7))) } });
      });
    }
    return { type: 'FeatureCollection', features: out };
  }
  map.on('load', () => {
    try {
      map.getSource('rig')?.setData(buildRigFeatures());
      const cam = map.cameraForBounds([[W, S], [E, N]], { padding: 24 });
      HOME = { center: AREA_CENTRE, zoom: cam.zoom, pitch: DEFAULT_PITCH, bearing: DEFAULT_BEARING };
      map.setMinZoom(Math.max(cam.zoom - 0.4, 8));
      map.jumpTo(HOME);
      map.addLayer(sceneLayer);                       // last in the stack: after the mask and the 3D map layers
      applyNightMode($('nightMode').checked);          // apply the initial state once MapLibre's style layers exist
      updateTimelineLabel();
      applySeason($('season').value);
      onYearChange(true);
      resetIdle();
      updateStatus();
      // Heavy 3D content starts after the first frame. Build the scene and preload ALL
      // building, railway and border models at the same time; each model remains date-filtered
      // for display, but every historical period is ready before the loading screen closes.
      const sceneBuild = buildSceneContent().catch(err => { console.error('3D content error:', err); statusEl.textContent = `3D content error: ${err?.message || err}`; });
      const modelPreload = preloadAssets();
      ensureTrainTraffic();
      finishLoading(sceneBuild, modelPreload);
    } catch (err) {
      console.error('Viewer load error:', err);
      statusEl.textContent = `Viewer load error: ${err?.message || err}`;
    }
  });

  window.__viewer = { map, stats, Uni, fieldLooks: () => Object.fromEntries(fieldLookShown), fieldTextures: { get stats() { return { ...fieldTextures.stats }; }, get keys() { return fieldTextures.keys; }, missing: s => fieldTextures.missing(s) }, treeGroup, waterGroup, mistGroup, boatGroup, birdGroup, smokeGroup, lampLightRoot, railwayRoot, roadBridgeRoot, borderRoot, eventRoot, trainGroup, farmLifeRoot, ambientLight, sunLight,
    get farmLifeOn() { return farmLifeOn; }, set farmLifeOn(v) { farmLifeOn = !!v; syncAnim(); map.triggerRepaint(); },
    get farmLifeActors() { return farmLifeActors.map(a => ({ kind: a.kind, activity: a.activity ?? null, model: a.modelKey ?? null, fieldId: a.fieldId ?? null, crop: a.crop ?? null, visible: !!a.root.visible, from: a.from, to: a.to })); },
    get farmLifeRules() { return { models: FR.FARM_MODEL_FILES, workers: FR.WORKER_RULES, machines: FR.MACHINE_RULES, props: FR.PROP_RULES }; },
    get farmLifeDiagnostics() { return { ...farmLifeDiagnostics, cropCounts: { ...farmLifeDiagnostics.cropCounts } }; },
    get nightMode() { return $('nightMode').checked; },
    get ambientIntensity() { return ambientLight.intensity; },
    get landscapeNightOpacity() { return $('nightMode').checked ? NIGHT_LANDSCAPE_OPACITY : 0; },
    get smokeEmitters() { return activeSmokeEmitters; }, get smokeParticles() { return smokeParticleCount; },
    get eventSmokeEmitters() { return activeEventSmokeEmitters; },
    get lampEmitters() { return activeLampEmitters; },
    get lampLightObjects() { let n = 0; lampLightRoot.traverse(o => { if (o.isLight) n++; }); return n; },
    get windowGlowMaterials() { return [...windowGlowMaterials.values()].map(x => x.name); },
    get windowGlowMaterialCount() { return windowGlowMaterials.size; },
    get windowGlassMaterials() { return [...windowGlassMaterials.values()].map(x => x.name); },
    get windowGlassMaterialCount() { return windowGlassMaterials.size; },
    // Shows which GLB files have actually loaded and what material names Three.js sees.
    get modelMaterialDiagnostics() { return [...modelMaterialDiagnostics.values()]; },
    get sharedMaterialCount() { return sharedMaterialCount; },
    get sharedTextureCount() { return sharedTextureCount; },
    get sharedBuildingBatchCount() { return modelBatches.size; },
    get loadedModelUrls() { return [...modelCache.keys()]; },
    get modelAssetRevision() { return MODEL_ASSET_REVISION; },
    get urbanGroundFeatureCount() { return urbanGroundFeatures.length; },
    get urbanGroundFeatures() { return urbanGroundFeatures.map(f => ({ id: f.properties?.id ?? null, name: f.properties?.name ?? null, from: f.properties?._from, to: f.properties?._to, hardSurfaceYear: f.properties?._urban_hard_from >= 99999 ? null : f.properties?._urban_hard_from })); },
    get urbanGroundVisible() { return $('urbanGroundVis').checked; },
    get borderFeatureCount() { return borders.features.length; },
    get borderModelCandidates() { return borderCandidates.length; },
    get borderModelCount() { return borderItems.length; },
    lampRoot, get lampsShown() { return lampsShown; }, get lampTotal() { return lampTotal; }, get lampFailures() { return lampFailures.slice(); },
    get borderModelsShown() { return borderModelsShown; },
    get borderModelsPending() { return borderModelsPending; },
    get borderModelsVisible() { return borderRoot.visible; },
    get borderModelFailures() { return borderFailures.slice(); },
    get borderModels() { return borderItems.map(x => ({id:x.id,name:x.name,kind:x.kind,from:x.from,to:x.to,url:x.url,visible:x.group.visible})); },
    get railwayModelFiles() { return railwayItems.map(x => ({ id: x.id, name: x.name, url: x.url, from: x.from, to: x.to, visible: x.group.visible })); },
    get railwayModelCount() { return railwayItems.length; },
    get railwayModelCandidates() { return railwayCandidates.length; },
    get railwayModelFailures() { return railwayFailures.slice(); },
    get railwayModelsShown() { return railwayModelsShown; },
    get railwayModelsPending() { return railwayModelsPending; },
    get railwayModelsVisible() { return railwayRoot.visible; },
    get roadBridgeModelFiles() { return roadBridgeItems.map(x => ({ id: x.id, name: x.name, road_class: x.props?.road_class, url: x.url, from: x.from, to: x.to, visible: x.group.visible })); },
    get roadBridgeModelCount() { return roadBridgeItems.length; },
    get roadBridgeModelCandidates() { return roadBridgeCandidates.length; },
    get roadBridgeModelFailures() { return roadBridgeFailures.slice(); },
    get roadBridgeModelsShown() { return roadBridgeModelsShown; },
    get trafficInfo() {
      return { graphBuilt: !!trafficGraph, nodes: trafficGraph?.nodes.length ?? 0, edges: trafficGraph?.edges.length ?? 0,
        bridgeEdges: trafficGraph?.edges.filter(e => e.bridge || e.deck).length ?? 0, vehicles: vehicles.length, modelsChecked: deckChecked.size,
        decks: trafficDecks.map(d => ({ id: d.item.id, cells: `${d.w}x${d.h}`, from: d.item.from, to: d.item.to })),
        deckAlignment: trafficGraph ? deckDiagnostics() : [] };
    },
    get roadBridgeModelsPending() { return roadBridgeModelsPending; },
    get roadBridgeModelsVisible() { return roadBridgeRoot.visible; },
    get trainTrafficEnabled() { return trainTrafficOn; },
    get trainRouteSegmentCount() { return trainRailSegments.length; },
    get trainActiveCount() { return activeTrains.length; },
    get trainMovingCount() { return movingTrainCount(); },
    get trainDwellingCount() { return dwellingTrainCount(); },
    get trainParkedCount() { return parkedTrainCount(); },
    get trainModelLoaded() { return trainTemplateCache.size > 0; },
    get trainModelUrl() { return trainModelUrl(trainFleetForYear(year()).locomotive); },
    get trainAssetFailure() { return Object.fromEntries(trainAssetFailures); },
    get trainRoutes() { return trainRailSegments.map(s => ({ id: s.sourceId, name: s.name, length: s.length, from: s.from, to: s.to, bridge: s.bridge })); },
    get trainFleet() { return trainFleetForYear(year()); },
    get trainStates() { return activeTrains.map(t => ({ consist: t.config.id, state: t.state, station: t.stationStopName || null, stationStopPending: Number.isFinite(t.stationStopDistance), progress_m: Math.round(t.progress), speed_mps: Number(t.speed.toFixed(2)) })); },
    get trainStationStops() { return TRAIN_STATIONS.map(s => ({ name: s.name, lon: s.lon, lat: s.lat })); },
    get boats() { return boats; }, boatState, frame, waterColour, waterHi, waterLo, waterStrength,
    get hf() { return hf; }, get modelFailures() { return modelFailureDetails.slice(); }, get modelFallbackCount() { return modelFallbackCount; } };   // handy for debugging in the console
}

start().catch(err => {
  statusEl.textContent = 'Failed: ' + err.message;
  Loader.fail('Failed to start, see the status panel');
  console.error(err);
});