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

import { AREA_HALF_M, TEXTURE_DIR, SEASONAL_TEXTURE_NAMES, GROUND_FILES, TEXTURE_PIXEL_RATIO, AREA, $, mixHex } from './settings.js';
import { drawRoadPattern } from './shaders.js';
// ============================================================ seasonal palettes
const TREE_PALETTES = {
  spring: { broadleaf: ['#8fbd5e', '#a5c96a', '#b5d47a', '#7eaa55'], conifer: ['#4f8b5e', '#5b9563', '#467b55'] },
  summer: { broadleaf: ['#477d43', '#568c49', '#679957', '#3f713d'], conifer: ['#2f6848', '#397450', '#285d42'] },
  autumn: { broadleaf: ['#d99537', '#c96832', '#e1b84d', '#a94b30'], conifer: ['#3d704d', '#4b7850', '#597b53'] },
  winter: { broadleaf: ['#88735f', '#9b8065', '#756b60', '#a18c75'], conifer: ['#526b58', '#46634f', '#5b705d'] },
};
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

export { TREE_PALETTES, WATER_SEASONS, resolveSeason, FOREST_FLOOR, forestFloorColour, FOG_DAY, FOG_NIGHT_BASE, FOG_NIGHT_MIX, FOG_WIDTH_M, VIEW_PAD_M, DRAW_AREA, DRAW_RATIO, CAMERA_PAD_M, CAMERA_BOX, SUN_AZIMUTH_DEG, fogColour, GREEN_TINT, GREEN_CLASSES, GREEN_KEEP_OWN, NO_GRASS_TEXTURE, greenColourFromTint, greenColour, fadeInFrom14, drawPattern, bitmapCache, textureLog, loadBitmap, groundImage, ROAD_TEXTURE_KINDS, ensureGroundTextures, prewarmSeasonalTextures, textureSummary };
