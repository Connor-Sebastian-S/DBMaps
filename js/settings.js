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
const CFG = await window.CONFIG_READY;
const AREA_CENTRE = CFG.AREA_CENTRE ?? [-3.5806115,56.562696];
const AREA_HALF_M = CFG.AREA_HALF_M ?? [1900, 1000];
const CURRENT_YEAR = window.CURRENT_YEAR, CURATOR = window.VIEWER_MODE === 'curator', TOUR_MODE = !!window.TOUR_MODE;
const DEFAULT_YEAR = CFG.TIMELINE?.openingYear || CURRENT_YEAR;   // timeline runs from the slider minimum to the current year
const DEFAULT_PITCH = CFG.DEFAULT_PITCH ?? 50, DEFAULT_BEARING = CFG.DEFAULT_BEARING ?? 0, MAX_PITCH = CFG.MAX_PITCH ?? 75;
const IDLE_MS = CFG.IDLE_MS ?? 60000;
const IDLE_RESETS_YEAR = CFG.IDLE_RESETS_YEAR ?? true;          // after IDLE_MS with no input: home view + current year (visitor mode only)
const ATTRACT_ENABLED = CFG.ATTRACT_ENABLED ?? false;          // after the idle reset, step through the Dates of Interest until someone touches the screen
const ATTRACT_DWELL_MS = CFG.ATTRACT_DWELL_MS ?? 6000;          // time spent on each date in the attract loop
const IDLE_PLAYS_TIMELINE = CFG.IDLE_PLAYS_TIMELINE ?? true;       // after the idle reset, play the timeline (years scroll by) until someone touches the screen
const IDLE_PLAY_SEASONS = CFG.IDLE_PLAY_SEASONS ?? false;         // ...showing spring, summer, autumn and winter within each year as it plays
const IDLE_PLAY_STEP_MS = CFG.IDLE_PLAY_STEP_MS ?? 2000;         // idle playback speed: time per step (per season when seasons are shown, else per year)
const SEASON_DRIFT_AFTER_MS = CFG.SEASON_DRIFT_AFTER_MS ?? 20000;    // year left unchanged this long: the seasons begin to turn on their own
const SEASON_DRIFT_DWELL_MS = CFG.SEASON_DRIFT_DWELL_MS ?? 30000;    // time spent in each season while drifting
const SEASON_DRIFT_BLEND_MS = CFG.SEASON_DRIFT_BLEND_MS ?? 8000;     // each drift change fades in over this long
const SEASON_PLAY_BLEND_MAX_MS = 2500;  // longest fade between seasons during playback (shorter at faster speeds)
const EXAGGERATION = 1.0;
const MODERN_FROM = -99999;             // no from_year = present from the start of the timeline (to_year null = still here)
const FOREST_UNDATED_FROM = MODERN_FROM; // forests/trees follow the SAME rule as buildings; set to null to keep
                                         // forests that have no from_year visible in every year
const CLEAR_TREES_FOR_BUILDINGS = true;  // trees inside a building's footprint are hidden from the year it appears (back again after its to_year).
                                         // A building with clear_trees = false (or "no") leaves the trees alone.
const BUILDING_TREE_MARGIN_M = 2;        // ...and trees within this many metres of its walls too, so crowns do not poke through
const BORDER_TREE_DENSITY = CFG.BORDER_TREE_DENSITY ?? 12;          // borders with the "trees" box ticked: average trees per 100 m of line (a border can override with tree_density)
const BORDER_TREE_HEIGHT = CFG.BORDER_TREE_HEIGHT ?? 8;            // mean tree height in metres for border trees (a border can override with tree_h)
const BORDER_TREE_SPREAD_M = 1.5;        // border trees wander up to this far either side of the line
const TERRAIN_MAXZOOM = 16;
const FLOW_REVERSE = CFG.FLOW_REVERSE ?? false;             // true if your waterway lines are digitised upstream
const FLOW_SPEED = CFG.FLOW_SPEED ?? 3.0;                 // multiplier on the flow speed (rivers ~1 m/s)
const MIST_FPS = 4;                     // mist drifts slowly, it does not need more
const MODEL_ANIM_FPS = 24;               // animated building models (windmill sails): smooth enough, and cheaper than a full frame rate
const SMOKE_FPS = 12;                    // chimney smoke is subtle; a modest frame rate is sufficient
const FOREST_FILES = ['data/forest4.geojson', 'data/forests.geojson'];   // first one that exists is used
const FIELDS_FILE = 'data/fields.geojson';                              // historic fields live here; kind "fields" features in base.geojson are ignored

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
const BOAT_MODERN_FROM = CFG.BOAT_MODERN_FROM ?? 1950;                       // fishing boats are tarred wood before this, white aluminium after
const KAYAK_FROM = CFG.KAYAK_FROM ?? 1960;                             // no kayaks on the river before this
const BIRD_SCALE = CFG.BIRD_SCALE ?? 2.5;                              // birds are drawn this many times life size (a real gull is ~3 px at street zoom); boats are true size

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

const TRUNK_COLOUR = '#6b4f35';

// Open on the "You're here" spot (LOCATION.fallback is [latitude, longitude]) unless START.atLocation is false.
const spot = CFG.LOCATION?.fallback;
const START_CENTRE = CFG.START?.atLocation !== false && Array.isArray(spot) && spot.length === 2 && spot.every(Number.isFinite) ? [spot[1], spot[0]] : null;
const START_ZOOM = CFG.START?.zoom ?? 17;

export { START_CENTRE, START_ZOOM, TRUNK_COLOUR, AREA_CENTRE, AREA_HALF_M, CURRENT_YEAR, CURATOR, TOUR_MODE, DEFAULT_YEAR, DEFAULT_PITCH, DEFAULT_BEARING, MAX_PITCH, IDLE_MS, IDLE_RESETS_YEAR, ATTRACT_ENABLED, ATTRACT_DWELL_MS, IDLE_PLAYS_TIMELINE, IDLE_PLAY_SEASONS, IDLE_PLAY_STEP_MS, SEASON_DRIFT_AFTER_MS, SEASON_DRIFT_DWELL_MS, SEASON_DRIFT_BLEND_MS, SEASON_PLAY_BLEND_MAX_MS, EXAGGERATION, MODERN_FROM, FOREST_UNDATED_FROM, CLEAR_TREES_FOR_BUILDINGS, BUILDING_TREE_MARGIN_M, BORDER_TREE_DENSITY, BORDER_TREE_HEIGHT, BORDER_TREE_SPREAD_M, TERRAIN_MAXZOOM, FLOW_REVERSE, FLOW_SPEED, MIST_FPS, MODEL_ANIM_FPS, SMOKE_FPS, FOREST_FILES, FIELDS_FILE, TEXTURE_DIR, SEASONAL_TEXTURE_NAMES, GROUND_FILES, TEXTURE_PIXEL_RATIO, TEXTURE_OPACITY, WATER_FILE, WATER_TEXTURE_METRES, WATER_RIPPLE_CONTRAST, BOAT_MODERN_FROM, KAYAK_FROM, BIRD_SCALE, TIERS, chooseQuality, QUALITY, TIER, AREA, DEM_BOUNDS, BASE, absUrl, LOCAL_DEM, GLOBAL_DEM, $, statusEl, tick, esc, treeBoxTicked, toYear, rgb, mixHex, getJson, getJsonFirst };
