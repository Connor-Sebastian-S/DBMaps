// Procedural textures for base.geojson features with kind "fields".
//
// Every field gets a crop (ploughed, barley, oats, potatoes, turnips, pasture, hay, fallow) and a row direction.
// Both are chosen at random but stably (the same field always looks the same), unless the feature says otherwise:
//   crop:         one of the names in FIELD_CROPS, or a synonym ("wheat", "grass", "plough", "root" ...). "arable" picks
//                 a random arable crop. Anything else, or nothing, picks a random crop.
//   row_bearing:  compass bearing the rows run along, in degrees (0 = north-south, 90 = east-west).
// With no row_bearing the rows follow the long side of the polygon, as real furrows and drills do (one field in six
// runs across instead, for variety).
//
// The textures are tiny 128 px seamless tiles that MapLibre repeats and drapes over the terrain. Rows have to tile
// exactly, so they can only run along eight directions whose slope is a simple fraction (0, 26.6, 45, 63.4, 90 ...
// degrees); a field is given whichever is nearest. Each look changes with the season: green shoots in spring, ripe
// crop in summer, stubble in autumn, bare ploughed ground and frost in winter.
//
// Nothing here touches the DOM, so it can be tested on its own (see fieldPatternPixels).
//
// Loading the textures (createFieldTextureManager, at the bottom): MapLibre asks for a pattern image while it is building
// a tile, and a pattern that is late or missing at that moment either draws as flat colour or makes the tile rebuild
// when the image arrives. So the viewer hands the manager the set of looks that actually occur in the data and has it
// (1) add the opening season's images before the first tile is built, (2) add the other seasons in idle slices, and
// (3) guarantee a season's images exist before the layer is switched to it. Generating on demand from
// `styleimagemissing` is kept only as a last-resort fallback, and is counted so it is visible in diagnostics.

export const FIELD_SIZE = 128;
export const FIELD_SEASONS = ['spring', 'summer', 'autumn', 'winter'];

// Row directions that tile in a 128 px square. deg is the angle counter-clockwise from east on the map; dx, dy is the
// same direction in image pixels (y points down), as small integers.
export const FIELD_DIRECTIONS = [
  { deg: 0, dx: 1, dy: 0 }, { deg: 26.565, dx: 2, dy: -1 }, { deg: 45, dx: 1, dy: -1 }, { deg: 63.435, dx: 1, dy: -2 },
  { deg: 90, dx: 0, dy: -1 }, { deg: 116.565, dx: -1, dy: -2 }, { deg: 135, dx: -1, dy: -1 }, { deg: 153.435, dx: -2, dy: -1 },
];

// ---- the looks. type: ridges (opaque ridge and furrow), drills (fine rows over the soil colour), patches (grassy
// speckle), mown (wide mown bands). base is the colour of the polygon underneath the texture.
export const FIELD_CROPS = {
  // A ploughed field is soil first, but can green over when left fallow.
  plough: { weight: 3, type: 'soil', spacing: 9, seasons: {
    spring: { type: 'soil', base: '#70543a', ridge: '#8b6d49', furrow: '#503a29', clods: ['#806144', '#5f472f', '#9a7953'], roughness: 0.20 },
    summer: { type: 'patches', base: '#81764e', blobs: ['#8e8954', '#6e7144', '#9d965c'], blades: ['#71804a', '#a0a05b'], blobCount: 32, bladeCount: 145, bladeLength: 1.5 },
    autumn: { type: 'soil', base: '#5f4934', ridge: '#806147', furrow: '#403022', clods: ['#71553a', '#4c3928', '#8b6a49'], roughness: 0.28 },
    winter: { type: 'mud', base: '#514333', ridge: '#6a5843', furrow: '#382d25', clods: ['#66513d', '#45372b'], puddles: 18, frost: 0.08 },
  } },
  // Cereals germinate as sparse shoots, ripen to a dense golden crop, then leave stubble.
  barley: { weight: 3, type: 'drills', spacing: 5, tram: true, seasons: {
    spring: { type: 'seedlings', rowSpacing: 8, markDensity: 3.0, base: '#765d40', plant: ['#75a947', '#8abb52', '#a0c968'], plantSpacing: 10, plantSize: 1.0, tramColour: '#71583b' },
    summer: { type: 'drills', base: '#9b8847', width: 0.72, lines: ['#c7ae50', '#d8c36a', '#b99b42', '#dfc979'], tramColour: '#8a783e' },
    autumn: { type: 'stubble', base: '#97825e', straw: ['#c7ad70', '#d6c18b', '#b89b61'], stubbleSpacing: 5.5, stubbleHeight: 2.0, soilSpeckle: 0.08 },
    winter: { type: 'mud', base: '#5d4935', ridge: '#796149', furrow: '#403126', clods: ['#6b553d', '#49382a'], puddles: 13, remnants: ['#a18b62'], remnantCount: 28 },
  } },
  oats: { weight: 2, type: 'drills', spacing: 5, tram: true, seasons: {
    spring: { type: 'seedlings', rowSpacing: 8, markDensity: 3.0, base: '#786741', plant: ['#7eae4e', '#94c15b', '#a8cf76'], plantSpacing: 10, plantSize: 1.0, tramColour: '#705d3a' },
    summer: { type: 'drills', base: '#a39650', width: 0.70, lines: ['#d0c276', '#c1b365', '#e0d18a', '#b2ad5a'], tramColour: '#918743' },
    autumn: { type: 'stubble', base: '#a09170', straw: ['#d4c394', '#e0d2a6', '#bda77a'], stubbleSpacing: 6.0, stubbleHeight: 1.8, soilSpeckle: 0.07 },
    winter: { type: 'mud', base: '#61503b', ridge: '#79664b', furrow: '#443629', clods: ['#705b43', '#4d3d2e'], puddles: 12, remnants: ['#a99a75'], remnantCount: 22 },
  } },
  // Potatoes are a leafy crop in summer; after lifting, the ridges are exposed again.
  potatoes: { weight: 1.5, type: 'ridges', spacing: 13, seasons: {
    spring: { type: 'seedlings', base: '#70573b', plant: ['#65994a', '#83ad55'], plantSpacing: 14, plantSize: 1.4 },
    summer: { type: 'leafy', base: '#526b3c', leaf: ['#477c39', '#5b9142', '#72a34e', '#3f7135'], plantSpacing: 5.5, plantSize: 2.9, foliage: 0.88 },
    autumn: { type: 'soil', base: '#70583c', ridge: '#8d704b', furrow: '#4e3c2b', clods: ['#806345', '#5c452f'], roughness: 0.25, remnants: ['#8b9851', '#aa9a58'], remnantCount: 70 },
    winter: { type: 'mud', base: '#594735', ridge: '#735c43', furrow: '#3e3026', clods: ['#69533d', '#48382b'], puddles: 17 },
  } },
  roots: { weight: 1.5, type: 'ridges', spacing: 11, seasons: {
    spring: { type: 'seedlings', base: '#6c5438', plant: ['#719c4d', '#8db65e'], plantSpacing: 12, plantSize: 1.2 },
    summer: { type: 'leafy', base: '#536e43', leaf: ['#548b55', '#6ca267', '#83b276', '#477b49'], plantSpacing: 6.0, plantSize: 2.7, foliage: 0.84 },
    autumn: { type: 'soil', base: '#69563b', ridge: '#89704e', furrow: '#493a2b', clods: ['#7a6245', '#51402d'], roughness: 0.22, remnants: ['#85965b', '#a2a05c'], remnantCount: 54 },
    winter: { type: 'mud', base: '#5b4b38', ridge: '#75654d', furrow: '#40352b', clods: ['#695840', '#493c2e'], puddles: 15 },
  } },
  // Pasture remains grass all year, but height, colour and wet/bare patches change.
  pasture: { weight: 3, type: 'patches', seasons: {
    spring: { type: 'patches', base: '#88b95d', blobs: ['#9bc96b', '#79a94e', '#acd477'], blades: ['#77a64d', '#a4d071'], blobCount: 34, bladeCount: 330, bladeLength: 1.15, flowers: ['#fff9d7'] },
    summer: { type: 'patches', base: '#76a94b', blobs: ['#8dbb5d', '#659443', '#9dc56b', '#aeb967'], blades: ['#639b45', '#91bc5f'], blobCount: 30, bladeCount: 390, bladeLength: 1.35, flowers: ['#fffdf0', '#f0d16a'] },
    autumn: { type: 'patches', base: '#96975d', blobs: ['#aaa366', '#898d52', '#b4a66a'], blades: ['#85894e', '#b1a66a'], blobCount: 28, bladeCount: 210, bladeLength: 0.85 },
    winter: { type: 'mud', base: '#82765d', furrows: false, clods: ['#76664f', '#a09479'], puddles: 25, grassTufts: ['#7f8959', '#9b9d70'], tuftCount: 125, frost: 0.12 },
  } },
  // Hay meadows grow tall, are cut in high summer, then produce short aftermath grass.
  hay: { weight: 1.5, type: 'patches', seasons: {
    spring: { type: 'patches', base: '#8bbb5c', blobs: ['#9bca69', '#76a94d', '#a8d276'], blades: ['#75a64b', '#a3cf6e'], blobCount: 38, bladeCount: 420, bladeLength: 1.5, flowers: ['#fffef0', '#f5df8b'] },
    summer: { type: 'mown', base: '#9bb66a', bands: ['#aec778', '#86a85c'], blobs: ['#b6c978', '#829f56'], stubble: ['#c1b879', '#9eaa65'], stubbleCount: 150 },
    autumn: { type: 'patches', base: '#92985f', blobs: ['#a3a567', '#828e55', '#b2aa6a'], blades: ['#7e8950', '#a6a267'], blobCount: 25, bladeCount: 170, bladeLength: 0.75 },
    winter: { type: 'mud', base: '#81765e', furrows: false, clods: ['#74664f', '#9b9078'], puddles: 22, grassTufts: ['#858d62', '#a3a27a'], tuftCount: 115, frost: 0.12 },
  } },
  // Fallow is rough vegetation, not a crop; it browns and thins towards winter.
  fallow: { weight: 1, type: 'patches', seasons: {
    spring: { type: 'patches', base: '#7d8b50', blobs: ['#8b9854', '#6f7e43', '#a0a65c'], blades: ['#718747', '#a5ad62'], blobCount: 32, bladeCount: 300, bladeLength: 1.2 },
    summer: { type: 'patches', base: '#89804b', blobs: ['#a49a58', '#778548', '#b5a65e', '#8d7045'], blades: ['#8b974b', '#b0a45e'], blobCount: 40, bladeCount: 350, bladeLength: 1.55 },
    autumn: { type: 'patches', base: '#776a46', blobs: ['#907b4b', '#6c593b', '#9d8b54'], blades: ['#8a7c49', '#a09359'], blobCount: 27, bladeCount: 150, bladeLength: 0.7 },
    winter: { type: 'mud', base: '#665743', ridge: '#817057', furrow: '#493d30', clods: ['#756247', '#524431'], puddles: 15, grassTufts: ['#78805a', '#96916d'], tuftCount: 65, frost: 0.10 },
  } },
  // ---- Before the Improvement (see FIELD_ERA_CUT): rig-and-furrow oats, bere (the old Scots barley) and plain ploughland, and rough
  // outfield grazing. weight 0 = never chosen at random, only reached through earlyLookCrop().
  // The ridges themselves are not in the texture: they are curved vector lines drawn over it (js/rig.js, rig-* layers), because a tiled
  // image can only repeat straight stripes. So these looks are worked soil in the colour of the crop, and each season's `lines` give
  // the colours of the furrow, the crest and the crop growing along the crest (crop: null = bare).
  rigOats: { weight: 0, type: 'soil', seasons: {
    spring: { type: 'soil', furrows: false, base: '#745c3f', ridge: '#7d6344', furrow: '#6a5238', clods: ['#7a5f42', '#5b4630', '#86694a'], lines: { furrow: '#3f2f21', crest: '#8a6c4a', crop: '#86b457' } },
    summer: { type: 'soil', furrows: false, base: '#8a8446', ridge: '#938a4a', furrow: '#7a7440', clods: ['#a39d58', '#7d7a45', '#b0a862'], lines: { furrow: '#4a4326', crest: '#9c944f', crop: '#c7b966' } },
    autumn: { type: 'soil', furrows: false, base: '#8a7a55', ridge: '#92825c', furrow: '#7a6a49', clods: ['#a8946a', '#7c6a49'], lines: { furrow: '#4a3b2a', crest: '#9a8660', crop: '#d8c898' } },
    winter: { type: 'mud', furrows: false, base: '#5f503b', clods: ['#6a5842', '#4a3b2d'], puddles: 14, lines: { furrow: '#2f261d', crest: '#6f5c44', crop: null }, frost: 0.08 },
  } },
  rigBere: { weight: 0, type: 'soil', seasons: {
    spring: { type: 'soil', furrows: false, base: '#775f41', ridge: '#806646', furrow: '#6c543a', clods: ['#7a5f42', '#5b4630', '#8a6d4c'], lines: { furrow: '#3f2f21', crest: '#8d6f4c', crop: '#8cbb5d' } },
    summer: { type: 'soil', furrows: false, base: '#948a47', ridge: '#9c914b', furrow: '#827a42', clods: ['#c0ae62', '#8a8244', '#cdbb72'], lines: { furrow: '#4b4427', crest: '#a39a52', crop: '#d2c070' } },
    autumn: { type: 'soil', furrows: false, base: '#8c7c58', ridge: '#948360', furrow: '#7c6c4b', clods: ['#a8946a', '#7c6a49'], lines: { furrow: '#4a3b2a', crest: '#9c8862', crop: '#d2bd8a' } },
    winter: { type: 'mud', furrows: false, base: '#5f503b', clods: ['#6a5842', '#4a3b2d'], puddles: 14, lines: { furrow: '#2f261d', crest: '#6f5c44', crop: null }, frost: 0.08 },
  } },
  rigPlough: { weight: 0, type: 'soil', seasons: {
    spring: { type: 'soil', furrows: false, base: '#6f533a', ridge: '#785a3e', furrow: '#5f4731', clods: ['#806144', '#5f472f', '#8a6b47'], lines: { furrow: '#432f20', crest: '#8c6c48', crop: null } },
    summer: { type: 'soil', furrows: false, base: '#76704a', ridge: '#7c7448', furrow: '#686240', clods: ['#7c7048', '#8a8d4a', '#6f8a46'], lines: { furrow: '#433a27', crest: '#857b4e', crop: '#8a8d4a' } },
    autumn: { type: 'soil', furrows: false, base: '#5f4934', ridge: '#684f38', furrow: '#523f2c', clods: ['#71553a', '#4c3928'], lines: { furrow: '#3d2f22', crest: '#7c6048', crop: null } },
    winter: { type: 'mud', furrows: false, base: '#514333', clods: ['#66513d', '#45372b'], puddles: 14, lines: { furrow: '#33291f', crest: '#665440', crop: null }, frost: 0.08 },
  } },
  outfield: { weight: 0, type: 'patches', seasons: {
    spring: { type: 'patches', base: '#7f9a56', blobs: ['#8aa561', '#6c8c47', '#9bb26a', '#6a7d45'], blades: ['#6f8f4a', '#98ad62'], blobCount: 36, bladeCount: 230, bladeLength: 1.1 },
    summer: { type: 'patches', base: '#718a49', blobs: ['#7f9a52', '#5d7a3e', '#8c9c55', '#9b9150', '#566f38'], blades: ['#5e7f40', '#8aa056'], blobCount: 42, bladeCount: 260, bladeLength: 1.25, flowers: ['#d8c7e0', '#f0e29a'] },
    autumn: { type: 'patches', base: '#8f8250', blobs: ['#9a8548', '#7d6a3a', '#b09450', '#858a4e'], blades: ['#7d7442', '#a89a5c'], blobCount: 34, bladeCount: 170, bladeLength: 0.8 },
    winter: { type: 'mud', base: '#7a6f58', furrows: false, clods: ['#6e5f4a', '#938771'], puddles: 28, grassTufts: ['#767d55', '#8f8d67'], tuftCount: 120, frost: 0.12 },
  } },
};
const ARABLE = ['plough', 'barley', 'oats', 'potatoes', 'roots'];
const CROP_SYNONYMS = {
  plough: 'plough', ploughed: 'plough', plowed: 'plough', plow: 'plough', bare: 'plough', tilled: 'plough',
  barley: 'barley', wheat: 'barley', cereal: 'barley', corn: 'barley', oats: 'oats', oat: 'oats',
  potatoes: 'potatoes', potato: 'potatoes', roots: 'roots', root: 'roots', turnips: 'roots', turnip: 'roots', swedes: 'roots', swede: 'roots',
  pasture: 'pasture', grass: 'pasture', grazing: 'pasture', meadow: 'pasture', hay: 'hay', hayfield: 'hay',
  fallow: 'fallow', rough: 'fallow', arable: 'arable',
};

// ---- small helpers
const hexRGB = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
function mulberry(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
// Noise at whole-pixel positions: it only depends on (x, y) inside the tile, so it tiles by construction.
function hash2(x, y, seed) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ---- picking a look for a feature
function outerRing(geometry) {
  if (!geometry) return null;
  if (geometry.type === 'Polygon') return geometry.coordinates[0];
  if (geometry.type === 'MultiPolygon') {
    let best = null, bestArea = -1;
    for (const poly of geometry.coordinates) {
      const ring = poly[0]; let a = 0;
      for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
      if (Math.abs(a) > bestArea) { bestArea = Math.abs(a); best = ring; }
    }
    return best;
  }
  return null;
}
// Dominant direction of a polygon's edges (weighted by length), as an angle in [0, 180) counter-clockwise from east.
function polygonAxisDeg(ring) {
  if (!ring || ring.length < 3) return 0;
  const k = Math.cos((ring[0][1] * Math.PI) / 180);
  let s = 0, c = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const dx = (ring[i + 1][0] - ring[i][0]) * k, dy = ring[i + 1][1] - ring[i][1], len = Math.hypot(dx, dy);
    if (!len) continue;
    const th = Math.atan2(dy, dx);
    c += len * Math.cos(2 * th); s += len * Math.sin(2 * th);
  }
  const deg = (0.5 * Math.atan2(s, c) * 180) / Math.PI;
  return ((deg % 180) + 180) % 180;
}
function nearestDirection(deg) {
  let best = 0, bestD = 1e9;
  FIELD_DIRECTIONS.forEach((d, i) => {
    let diff = Math.abs(((deg - d.deg) % 180 + 180) % 180);
    diff = Math.min(diff, 180 - diff);
    if (diff < bestD) { bestD = diff; best = i; }
  });
  return best;
}

// ---- the two eras of looks
// Before the Improvement, Highland-fringe arable was oats and bere on broad rig-and-furrow ridges, with rough outfield
// grazing; potatoes and turnips were not yet field crops (they become so over the 1750s-70s). FIELD_ERA_CUT is the year the
// improved looks take over. A feature can override this: `crop_early` names what it grew before the cut, and
// `crop_era: fixed` keeps its one look throughout.
export const FIELD_ERA_CUT = 1760;
export const fieldEraAt = year => (year < FIELD_ERA_CUT ? 'early' : 'improved');
const EARLY_RULE_CROP = { potatoes: 'oats', roots: 'fallow' };                       // what the field was *doing* before the cut
const EARLY_LOOK = { plough: 'rigPlough', barley: 'rigBere', oats: 'rigOats', pasture: 'outfield' };   // how that is drawn
export const earlyRuleCrop = crop => EARLY_RULE_CROP[crop] || crop;
export const earlyLookCrop = ruleCrop => EARLY_LOOK[ruleCrop] || ruleCrop;

// ---- crop rotation
// From the Improvement until the mid-20th century an arable field did not keep one crop: it went round a cycle. These are the
// classic Scottish courses: a cleaning/root crop, a grain crop sown down with grass seed, a hay cut, two years' grazing, then oats
// (the second starts with potatoes, the crop that fed the Highlands). The cycle is anchored on the LAST rotation year, so in
// ROTATION_TO every field shows exactly the crop it was authored with and the modern map is unchanged; before it, each year steps the
// field one slot back round its cycle. After ROTATION_TO fields keep their authored crop (continuous cropping).
// A feature can set `crop_rotation: none` to opt out, or `crop_rotation: roots,barley,hay,pasture` to give its own cycle.
export const ROTATION_FROM = FIELD_ERA_CUT;
export const ROTATION_TO = 1945;
const ROTATIONS = [
  ['roots', 'barley', 'hay', 'pasture', 'pasture', 'oats'],
  ['potatoes', 'oats', 'barley', 'hay', 'pasture', 'pasture'],
];
const ROTATING = new Set(['barley', 'oats', 'potatoes', 'roots']);   // permanent pasture, meadow, fallow and generic ploughland do not rotate

// -> { crop, dir, earlyCrop, earlyLook } for a GeoJSON feature. Deterministic.
export function pickFieldLook(feature) {
  const props = feature.properties || {}, ring = outerRing(feature.geometry);
  const centre = ring && ring.length ? ring[0] : [0, 0];
  const rnd = mulberry(hashString(`${props.id ?? props.name ?? ''}|${centre[0].toFixed(6)}|${centre[1].toFixed(6)}`));
  let crop = CROP_SYNONYMS[String(props.crop ?? '').trim().toLowerCase()];
  if (crop === 'arable') crop = ARABLE[Math.floor(rnd() * ARABLE.length)];
  if (!crop) {
    const names = Object.keys(FIELD_CROPS).filter(n => FIELD_CROPS[n].weight > 0), total = names.reduce((s, n) => s + FIELD_CROPS[n].weight, 0);
    let r = rnd() * total;
    crop = names.find(n => (r -= FIELD_CROPS[n].weight) <= 0) || names[0];
  }
  const bearing = Number(props.row_bearing);
  let deg;
  if (props.row_bearing != null && props.row_bearing !== '' && Number.isFinite(bearing)) deg = 90 - bearing;
  else deg = polygonAxisDeg(ring) + (rnd() < 1 / 6 ? 90 : 0);
  let earlyCrop = crop;
  const fixed = String(props.crop_era ?? '').trim().toLowerCase() === 'fixed';
  if (!fixed) {
    const given = CROP_SYNONYMS[String(props.crop_early ?? '').trim().toLowerCase()];
    earlyCrop = given && given !== 'arable' ? given : earlyRuleCrop(crop);
  }
  let rot = null;
  const rotProp = String(props.crop_rotation ?? '').trim().toLowerCase();
  if (!fixed && rotProp !== 'none' && rotProp !== 'fixed') {
    let seq = null;
    if (rotProp.includes(',')) {
      const custom = rotProp.split(',').map(x => CROP_SYNONYMS[x.trim()]).filter(c => c && c !== 'arable');
      if (custom.length >= 2) seq = custom;
    }
    if (!seq && ROTATING.has(crop)) seq = crop === 'potatoes' ? ROTATIONS[1] : crop === 'roots' ? ROTATIONS[0] : ROTATIONS[Math.floor(rnd() * ROTATIONS.length)];
    if (seq) rot = { seq, i0: Math.max(0, seq.indexOf(crop)) };
  }
  return { crop, dir: nearestDirection(deg), earlyCrop, earlyLook: fixed ? crop : earlyLookCrop(earlyCrop), rot };
}
// What a field is doing in `year`: { rule } is the crop the farm-life rules see, { look } is how it is drawn.
export function fieldCropAt(look, year) {
  if (year < FIELD_ERA_CUT) return { rule: look.earlyCrop, look: look.earlyLook };
  if (look.rot && year <= ROTATION_TO) {
    const n = look.rot.seq.length, c = look.rot.seq[(((look.rot.i0 + year - ROTATION_TO) % n) + n) % n];
    return { rule: c, look: c };
  }
  return { rule: look.crop, look: look.crop };
}
// Every look this field can ever show, and every rule crop it can ever have (the farm-life builder uses the second to decide which
// workers, machines and props to prepare for it).
export function fieldLooksOf(look) {
  return [...new Set([look.earlyLook, look.crop, ...(look.rot ? look.rot.seq : [])])].sort();
}
export function fieldRuleCropsOf(look) {
  return [...new Set([look.earlyCrop, look.crop, ...(look.rot ? look.rot.seq : [])])].sort();
}
export const fieldKey = (crop, dir) => `${crop}:${dir}`;
export const fieldBaseColour = (crop, season) => {
  const seasons = (FIELD_CROPS[crop] || FIELD_CROPS.pasture).seasons;
  return (seasons[season] || seasons.summer).base;
};

// ---- drawing
// Palettes are parsed from hex once (the spec arrays are module constants, so they can be keyed by identity).
const paletteCache = new WeakMap();
const palette = arr => { let p = paletteCache.get(arr); if (!p) { p = arr.map(hexRGB); paletteCache.set(arr, p); } return p; };

function makeCanvas() {
  const n = FIELD_SIZE * FIELD_SIZE;
  return { r: new Float32Array(n), g: new Float32Array(n), b: new Float32Array(n), a: new Float32Array(n) };
}
function overRGB(c, i, r, g, b, a) {         // straight-alpha "source over", no allocation
  if (a <= 0) return;
  const da = c.a[i];
  if (da === 0) { c.r[i] = r; c.g[i] = g; c.b[i] = b; c.a[i] = a; return; }
  const oa = a + da * (1 - a), k = da * (1 - a);
  c.r[i] = (r * a + c.r[i] * k) / oa;
  c.g[i] = (g * a + c.g[i] * k) / oa;
  c.b[i] = (b * a + c.b[i] * k) / oa;
  c.a[i] = oa;
}
const over = (c, i, col, a) => overRGB(c, i, col[0], col[1], col[2], a);
// A soft ellipse, drawn again offset by one tile so it wraps over the edges (this is what makes every look tile).
function blob(c, cx, cy, rx, ry, rot, col, alpha) {
  const S = FIELD_SIZE, reach = Math.max(rx, ry) + 1, cs = Math.cos(rot), sn = Math.sin(rot), irx = 1 / rx, iry = 1 / ry;
  const cr = col[0], cg = col[1], cb = col[2];
  for (const ox of [-S, 0, S]) {
    const X = cx + ox;
    if (X < -reach || X > S + reach) continue;
    for (const oy of [-S, 0, S]) {
      const Y = cy + oy;
      if (Y < -reach || Y > S + reach) continue;
      const y0 = Math.max(0, Math.floor(Y - reach)), y1 = Math.min(S - 1, Math.ceil(Y + reach));
      const x0 = Math.max(0, Math.floor(X - reach)), x1 = Math.min(S - 1, Math.ceil(X + reach));
      for (let y = y0; y <= y1; y++) {
        const py = y + 0.5 - Y;
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5 - X, u = (px * cs + py * sn) * irx, v = (-px * sn + py * cs) * iry, d2 = u * u + v * v;
          if (d2 >= 1) continue;
          const t = Math.min(1, (1 - Math.sqrt(d2)) / 0.45);          // smooth(1, 0.55, d)
          overRGB(c, y * S + x, cr, cg, cb, alpha * t * t * (3 - 2 * t));
        }
      }
    }
  }
}
// Which stripe a pixel is in, for rows running along `dir`: M image-pixel units per stripe along the cross direction.
function rowGeometry(dir, targetSpacing) {
  const len = Math.hypot(dir.dx, dir.dy);
  let M = 8, best = 1e9;
  for (const m of [4, 8, 16, 32, 64, 128]) { const d = Math.abs(m / len - targetSpacing); if (d < best) { best = d; M = m; } }
  const S = FIELD_SIZE;
  return { M, at: (x, y) => {
    const g = (((dir.dy * x - dir.dx * y) % S) + S) % S;   // constant along the rows, periodic in the tile
    const i = Math.floor(g / M);
    return { i, u: (g - i * M) / M };
  } };
}

// The looks were tuned by eye while every mark was being drawn two to four times over (see forEachRowMark), so the spacings
// in FIELD_CROPS undershoot what is on screen. These factors bring the single-pass marks back to the established coverage,
// measured against the old output on axis-aligned rows; and now every row direction gets the same density.
const MARK_DENSITY = { seedlings: 1.5, stubble: 2.6, leafy: 2.1 };

// Visits every mark of a row-planted look (seedlings, leafy plants, stubble) exactly once.
//
// Row r is the line  dy*x - dx*y = r*M + M/2  (mod 128). On the repeating tile that line is a closed loop, and its length is
// exactly 128 * |dir| pixels, so as long as a whole number of marks is spaced round it, the rows continue across the tile
// edge without a gap or a doubled mark. (The old version stepped by the raw plant spacing along a longer-than-one-period
// range, so most tiles had a pile-up of plants on one edge and a gap on the other: a visible seam on every repeat.)
function forEachRowMark(dir, row, spacing, rnd, alongJitter, crossJitter, cb, rowShift = 0.5) {
  const S = FIELD_SIZE, len = Math.hypot(dir.dx, dir.dy), l2 = len * len;
  const period = S * len, count = Math.max(2, Math.round(period / spacing)), step = period / count;
  const ux = dir.dx / len, uy = dir.dy / len;
  const rows = Math.max(1, Math.round(S / row.M));
  for (let r = 0; r < rows; r++) {
    const g = r * row.M + row.M * rowShift;
    const x0 = dir.dy * g / l2, y0 = -dir.dx * g / l2;            // a point on this row
    const phase = rnd() * step;                                    // each row starts at its own offset, so marks do not line up in columns
    for (let n = 0; n < count; n++) {
      const along = n * step + phase + (rnd() - 0.5) * alongJitter, across = (rnd() - 0.5) * crossJitter;
      let x = x0 + ux * along - uy * across, y = y0 + uy * along + ux * across;
      x = ((x % S) + S) % S; y = ((y % S) + S) % S;
      cb(x, y, r, n);
    }
  }
}

// Straight-alpha RGBA bytes (128 x 128) for one field look in one season.
export function fieldPatternPixels(crop, dirIndex, season) {
  const S = FIELD_SIZE, def = FIELD_CROPS[crop] || FIELD_CROPS.pasture, spec = def.seasons[season] || def.seasons.summer;
  const type = spec.type || def.type, dir = FIELD_DIRECTIONS[dirIndex] || FIELD_DIRECTIONS[0];
  const seed = hashString(`${crop}|${dirIndex}|${season}`), rnd = mulberry(seed);
  const pick = a => a[Math.floor(rnd() * a.length)], range = (a, b) => a + (b - a) * rnd();
  const pickCol = a => pick(palette(a));
  const c = makeCanvas();
  const heading = Math.atan2(dir.dy, dir.dx);

  if (type === 'soil' || type === 'mud') {
    // Fully cover the polygon with textured earth; season-specific base colours make
    // cultivated soil distinctly different from growing crops and green pasture.
    const ridge = hexRGB(spec.ridge || spec.base), furrow = hexRGB(spec.furrow || spec.base);
    const row = rowGeometry(dir, spec.spacing || def.spacing || 10);
    const roughness = spec.roughness ?? (type === 'mud' ? 0.25 : 0.17), flat = spec.furrows === false;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const profile = flat ? 0.5 : 0.5 - 0.5 * Math.cos(2 * Math.PI * row.at(x + 0.5, y + 0.5).u);
      const k = profile * 0.42 + 0.18;
      const sc = 1 + (hash2(x, y, seed + 11) - 0.5) * 2 * roughness + (hash2(x >> 2, y >> 2, seed + 17) - 0.5) * 0.16;
      const i = y * S + x;
      c.r[i] = (furrow[0] + (ridge[0] - furrow[0]) * k) * sc; c.g[i] = (furrow[1] + (ridge[1] - furrow[1]) * k) * sc;
      c.b[i] = (furrow[2] + (ridge[2] - furrow[2]) * k) * sc; c.a[i] = 1;
    }
    const clods = palette(spec.clods || [spec.base]);
    for (let n = 0; n < (type === 'mud' ? 145 : 115); n++)
      blob(c, rnd() * S, rnd() * S, range(0.7, 2.6), range(0.6, 1.8), rnd() * Math.PI, pick(clods), range(0.18, 0.46));
    if (type === 'mud') {
      // Shallow puddles and wet patches, kept subtle so the field still reads as earth.
      for (let n = 0; n < (spec.puddles || 12); n++)
        blob(c, rnd() * S, rnd() * S, range(2.5, 7.5), range(1.4, 4.2), rnd() * Math.PI, [91, 103, 103], range(0.10, 0.24));
      if (spec.grassTufts) for (let n = 0; n < (spec.tuftCount || 50); n++)
        blob(c, rnd() * S, rnd() * S, range(1.2, 2.4), range(0.5, 0.9), rnd() * Math.PI, pickCol(spec.grassTufts), range(0.42, 0.72));
    }
    // A little leftover haulm or stubble in recently harvested root fields.
    if (spec.remnants) for (let n = 0; n < (spec.remnantCount || 40); n++)
      blob(c, rnd() * S, rnd() * S, range(0.7, 1.8), range(0.5, 1.1), rnd() * Math.PI, pickCol(spec.remnants), range(0.28, 0.60));
  } else if (type === 'seedlings' || type === 'leafy' || type === 'stubble') {
    // Row crops are deliberately discontinuous: seedlings, mature leaf clusters, or the
    // short cut stalks left after harvest, with earth visible between the plants.
    const spacing = (spec.plantSpacing || spec.stubbleSpacing || 10) / (spec.markDensity || MARK_DENSITY[type]);
    const row = rowGeometry(dir, spec.rowSpacing || spec.spacing || def.spacing || (type === 'stubble' ? 5 : 10));
    const alongJitter = type === 'stubble' ? 1.4 : 2.2;
    forEachRowMark(dir, row, spacing, rnd, alongJitter, 1.2, (x, y) => {
      if (type === 'stubble') {
        const col = pickCol(spec.straw || ['#c5ad78', '#d5c28e']);
        blob(c, x, y, range(0.45, 0.8), spec.stubbleHeight || 1.8, heading + (rnd() - 0.5) * 0.45, col, range(0.55, 0.9));
        if (rnd() < 0.18) blob(c, x + range(-1.2, 1.2), y + range(-1.2, 1.2), 0.7, 0.7, 0, col, 0.45);
      } else if (type === 'seedlings') {
        // Short dashes lying along the row (not round dots), so the drill lines read as lines.
        const col = pickCol(spec.plant || ['#83b653', '#9ac76a']), size = spec.plantSize || 1, dash = Math.min(2.2, 0.8 + size * 0.7);
        blob(c, x, y, size * dash, size * 0.40, heading, col, 0.82);
        blob(c, x + dir.dy * 0.45, y - dir.dx * 0.45, size * dash * 0.6, size * 0.30, heading + 0.35, col, 0.7);
        blob(c, x - dir.dy * 0.4, y + dir.dx * 0.4, size * dash * 0.55, size * 0.28, heading - 0.35, col, 0.7);
      } else {
        const col = pickCol(spec.leaf || ['#568b43', '#70a653']), size = spec.plantSize || 2.5;
        const leafCount = spec.foliage > 0.85 ? 5 : 3;
        for (let k = 0; k < leafCount; k++) {
          const a = (Math.PI * 2 * k / leafCount) + rnd() * 0.35, shade = 0.85 + rnd() * 0.3;
          blob(c, x + Math.cos(a) * size * 0.42, y + Math.sin(a) * size * 0.42, size * 0.78, size * 0.30, a,
            [col[0] * shade, col[1] * shade, col[2] * shade], spec.foliage || 0.82);
        }
      }
    });
  } else if (type === 'ridges') {
    const row = rowGeometry(dir, spec.spacing || def.spacing || 9);
    const ridge = hexRGB(spec.ridge), furrow = hexRGB(spec.furrow);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const { i, u } = row.at(x + 0.5, y + 0.5), at = y * S + x;
      const profile = 0.5 - 0.5 * Math.cos(2 * Math.PI * u);                       // 0 in the furrow, 1 on the crest
      const sc = (1 + (hash2(i, 1, seed) - 0.5) * 0.12) * (1 + 0.06 * Math.sin(2 * Math.PI * u)) * (1 + (hash2(x, y, seed + 3) - 0.5) * 0.12);
      c.r[at] = (furrow[0] + (ridge[0] - furrow[0]) * profile) * sc; c.g[at] = (furrow[1] + (ridge[1] - furrow[1]) * profile) * sc;
      c.b[at] = (furrow[2] + (ridge[2] - furrow[2]) * profile) * sc; c.a[at] = 1;
    }
    const clods = palette(spec.clods || [spec.ridge]);
    for (let n = 0; n < 90; n++)                                                    // clods and stones
      blob(c, rnd() * S, rnd() * S, range(0.9, 2), range(0.7, 1.5), rnd() * Math.PI, pick(clods), range(0.4, 0.75));
  } else if (type === 'drills') {
    const row = rowGeometry(dir, def.spacing || 5);
    const lines = palette(spec.lines), lw = spec.width, tram = def.tram ? hexRGB(spec.tramColour || spec.lines[0]) : null;
    const stripes = S / row.M, tramEvery = Math.max(2, Math.round(stripes / 2));
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const { i, u } = row.at(x + 0.5, y + 0.5), at = y * S + x, d = Math.abs(u - 0.5);
      if (tram && i % tramEvery === 0) over(c, at, tram, 0.5 * smooth(0.46, 0.3, d));   // tramlines
      const a = smooth(lw / 2, lw / 2 * 0.35, d);
      if (a > 0) {
        const col = lines[Math.floor(hash2(i, 2, seed) * lines.length)], sc = 0.88 + 0.24 * hash2(x, y, seed + 4);
        overRGB(c, at, col[0] * sc, col[1] * sc, col[2] * sc, a * (0.78 + 0.22 * hash2(x, y, seed + 6)));
      }
    }
    for (let n = 0; n < 120; n++) blob(c, rnd() * S, rnd() * S, range(0.7, 1.4), range(0.6, 1.1), rnd() * Math.PI, pickCol(spec.lines), 0.35);
  } else if (type === 'mown') {
    const row = rowGeometry(dir, 26), a = hexRGB(spec.bands[0]), b = hexRGB(spec.bands[1]);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const { i, u } = row.at(x + 0.5, y + 0.5), col = i % 2 ? b : a;
      const sc = (0.94 + 0.06 * Math.sin(2 * Math.PI * u * 6)) * (0.95 + 0.1 * hash2(x, y, seed + 2));
      overRGB(c, y * S + x, col[0] * sc, col[1] * sc, col[2] * sc, 0.8 * smooth(0, 0.06, u) * smooth(1, 0.94, u) + 0.12);
    }
    for (let n = 0; n < 40; n++) blob(c, rnd() * S, rnd() * S, range(6, 14), range(4, 9), rnd() * Math.PI, pickCol(spec.blobs), range(0.15, 0.3));
    if (spec.stubble) for (let n = 0; n < (spec.stubbleCount || 120); n++)
      blob(c, rnd() * S, rnd() * S, range(0.5, 1.1), range(1.0, 2.0), rnd() * Math.PI, pickCol(spec.stubble), range(0.35, 0.7));
  } else {                                                                          // patches: grass, meadow and rough ground
    const blobs = palette(spec.blobs), blades = palette(spec.blades || spec.blobs);
    for (let n = 0; n < (spec.blobCount ?? 26); n++) blob(c, rnd() * S, rnd() * S, range(10, 24), range(7, 16), rnd() * Math.PI, pick(blobs), range(0.3, 0.5));
    for (let n = 0; n < (spec.smallBlobCount ?? 90); n++) blob(c, rnd() * S, rnd() * S, range(3, 7), range(2, 5), rnd() * Math.PI, pick(blobs), range(0.35, 0.55));
    const bladeCount = spec.bladeCount ?? 260, bladeLength = spec.bladeLength ?? 1;
    for (let n = 0; n < bladeCount; n++) blob(c, rnd() * S, rnd() * S, range(2.5, 5) * bladeLength, range(0.5, 0.9), -Math.PI / 2 + range(-0.8, 0.8), pick(blades), range(0.5, 0.8));
    if (spec.flowers) for (let n = 0; n < 12; n++) blob(c, rnd() * S, rnd() * S, range(1, 1.6), range(1, 1.6), 0, pickCol(spec.flowers), 0.9);
  }
  if (spec.frost) for (let n = 0; n < 70; n++) blob(c, rnd() * S, rnd() * S, range(0.8, 2.2), range(0.8, 2.2), 0, [255, 255, 255], range(0.15, 0.4) * spec.frost * 2);

  const out = new Uint8ClampedArray(S * S * 4);
  for (let i = 0; i < S * S; i++) {
    out[i * 4] = c.r[i]; out[i * 4 + 1] = c.g[i]; out[i * 4 + 2] = c.b[i]; out[i * 4 + 3] = c.a[i] * 255;
  }
  return out;
}

// ImageData in the browser, a plain { width, height, data } object elsewhere. Both are accepted by map.addImage.
export function drawFieldPattern(key, season) {
  const [crop, dir] = key.split(':'), data = fieldPatternPixels(crop, Number(dir) || 0, season);
  return typeof ImageData !== 'undefined' ? new ImageData(data, FIELD_SIZE, FIELD_SIZE) : { width: FIELD_SIZE, height: FIELD_SIZE, data };
}

// ---- getting the images into the map
export const fieldImageId = (key, season) => `field:${key}:${season}`;
const FIELD_ID = /^field:([a-z]+):(\d+):(spring|summer|autumn|winter)$/;
export function parseFieldImageId(id) { const m = FIELD_ID.exec(id); return m ? { key: `${m[1]}:${m[2]}`, season: m[3] } : null; }

// Every distinct look (crop:direction) that the given features use.
// Every (look, direction) image the given features can need: each feature carries `_looks_s` ('|barley|hay|...|') and `_field_dir`.
export function fieldKeysOf(features) {
  const keys = new Set();
  for (const f of features) {
    const p = f.properties || {};
    if (p._looks_s == null || p._field_dir == null) continue;
    for (const look of String(p._looks_s).split('|').filter(Boolean)) keys.add(fieldKey(look, p._field_dir));
  }
  return [...keys].sort();
}

// hasImage(id) / addImage(id, image) are the map's own (map.hasImage, map.addImage); nothing else here knows about MapLibre.
export function createFieldTextureManager({ hasImage, addImage, now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) }) {
  let keys = [];
  const stats = { looks: 0, generated: 0, generatedMs: 0, fallbackHits: 0, prewarmQueued: 0, prewarmDone: 0 };
  const add = (key, season) => {
    const id = fieldImageId(key, season);
    if (hasImage(id)) return false;
    const t0 = now();
    addImage(id, drawFieldPattern(key, season));
    stats.generated++; stats.generatedMs += now() - t0;
    return true;
  };
  const idle = cb => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(cb, { timeout: 3000 });
    else setTimeout(() => cb({ timeRemaining: () => 10, didTimeout: true }), 16);
  };
  return {
    stats,
    get keys() { return keys.slice(); },
    setKeys(list) { keys = [...new Set(list)].sort(); stats.looks = keys.length; },
    // Synchronously make sure every look has its image for `season`. Cheap once prewarmed. Returns how many it had to draw.
    ensure(season) { let n = 0; for (const k of keys) if (add(k, season)) n++; return n; },
    missing(season) { return keys.filter(k => !hasImage(fieldImageId(k, season))).length; },
    // `styleimagemissing` handler: last-resort, counted so it shows up in diagnostics.
    onMissing(id) {
      const p = parseFieldImageId(id);
      if (!p) return false;
      if (add(p.key, p.season)) {
        if (++stats.fallbackHits === 1) console.warn(`Field texture ${id} was requested before it was prepared; drew it on demand. ` +
          'It should be in fieldTextures.keys; check that every field feature gets a _field_key.');
      }
      return true;
    },
    // Draw the images for `seasons` (in that order) in idle time, a few at a time, so no frame is held up.
    prewarm(seasons, { sliceMs = 6 } = {}) {
      const queue = [];
      for (const s of seasons) for (const k of keys) if (!hasImage(fieldImageId(k, s))) queue.push([k, s]);
      stats.prewarmQueued += queue.length;
      return new Promise(resolve => {
        const run = deadline => {
          const t0 = now();
          while (queue.length && now() - t0 < sliceMs && (deadline.didTimeout || deadline.timeRemaining() > 2)) {
            const [k, s] = queue.shift();
            try { add(k, s); } catch (err) { console.warn('Field texture prewarm failed:', err); }
            stats.prewarmDone++;
          }
          if (queue.length) idle(run); else resolve();
        };
        if (queue.length) idle(run); else resolve();
      });
    },
  };
}
