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
    spring: { type: 'seedlings', base: '#765d40', plant: ['#75a947', '#8abb52', '#a0c968'], plantSpacing: 10, plantSize: 1.0, tramColour: '#71583b' },
    summer: { type: 'drills', base: '#9b8847', width: 0.72, lines: ['#c7ae50', '#d8c36a', '#b99b42', '#dfc979'], tramColour: '#8a783e' },
    autumn: { type: 'stubble', base: '#97825e', straw: ['#c7ad70', '#d6c18b', '#b89b61'], stubbleSpacing: 5.5, stubbleHeight: 2.0, soilSpeckle: 0.08 },
    winter: { type: 'mud', base: '#5d4935', ridge: '#796149', furrow: '#403126', clods: ['#6b553d', '#49382a'], puddles: 13, remnants: ['#a18b62'], remnantCount: 28 },
  } },
  oats: { weight: 2, type: 'drills', spacing: 5, tram: true, seasons: {
    spring: { type: 'seedlings', base: '#786741', plant: ['#7eae4e', '#94c15b', '#a8cf76'], plantSpacing: 10, plantSize: 1.0, tramColour: '#705d3a' },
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
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const scale = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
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

// -> { crop, dir } for a GeoJSON feature. Deterministic.
export function pickFieldLook(feature) {
  const props = feature.properties || {}, ring = outerRing(feature.geometry);
  const centre = ring && ring.length ? ring[0] : [0, 0];
  const rnd = mulberry(hashString(`${props.id ?? props.name ?? ''}|${centre[0].toFixed(6)}|${centre[1].toFixed(6)}`));
  let crop = CROP_SYNONYMS[String(props.crop ?? '').trim().toLowerCase()];
  if (crop === 'arable') crop = ARABLE[Math.floor(rnd() * ARABLE.length)];
  if (!crop) {
    const names = Object.keys(FIELD_CROPS), total = names.reduce((s, n) => s + FIELD_CROPS[n].weight, 0);
    let r = rnd() * total;
    crop = names.find(n => (r -= FIELD_CROPS[n].weight) <= 0) || names[0];
  }
  const bearing = Number(props.row_bearing);
  let deg;
  if (props.row_bearing != null && props.row_bearing !== '' && Number.isFinite(bearing)) deg = 90 - bearing;
  else deg = polygonAxisDeg(ring) + (rnd() < 1 / 6 ? 90 : 0);
  return { crop, dir: nearestDirection(deg) };
}
export const fieldKey = (crop, dir) => `${crop}:${dir}`;
export const fieldBaseColour = (crop, season) => {
  const seasons = (FIELD_CROPS[crop] || FIELD_CROPS.pasture).seasons;
  return (seasons[season] || seasons.summer).base;
};

// ---- drawing
function makeCanvas() {
  const n = FIELD_SIZE * FIELD_SIZE;
  return { r: new Float32Array(n), g: new Float32Array(n), b: new Float32Array(n), a: new Float32Array(n) };
}
function over(c, i, col, a) {              // straight-alpha "source over"
  if (a <= 0) return;
  const da = c.a[i], oa = a + da * (1 - a);
  c.r[i] = (col[0] * a + c.r[i] * da * (1 - a)) / oa;
  c.g[i] = (col[1] * a + c.g[i] * da * (1 - a)) / oa;
  c.b[i] = (col[2] * a + c.b[i] * da * (1 - a)) / oa;
  c.a[i] = oa;
}
// A soft ellipse, drawn again offset by one tile so it wraps over the edges.
function blob(c, cx, cy, rx, ry, rot, col, alpha) {
  const S = FIELD_SIZE, reach = Math.max(rx, ry) + 1, cs = Math.cos(rot), sn = Math.sin(rot);
  for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
    const X = cx + ox, Y = cy + oy;
    if (X < -reach || X > S + reach || Y < -reach || Y > S + reach) continue;
    for (let y = Math.max(0, Math.floor(Y - reach)); y <= Math.min(S - 1, Math.ceil(Y + reach)); y++)
      for (let x = Math.max(0, Math.floor(X - reach)); x <= Math.min(S - 1, Math.ceil(X + reach)); x++) {
        const px = x + 0.5 - X, py = y + 0.5 - Y;
        const u = (px * cs + py * sn) / rx, v = (-px * sn + py * cs) / ry, d = Math.hypot(u, v);
        if (d < 1) over(c, y * S + x, col, alpha * smooth(1, 0.55, d));
      }
  }
}
// Which stripe a pixel is in, for rows running along `dir`: M image-pixel units per stripe along the cross direction.
function rowGeometry(dir, targetSpacing) {
  const len = Math.hypot(dir.dx, dir.dy);
  let M = 8, best = 1e9;
  for (const m of [4, 8, 16, 32, 64, 128]) { const d = Math.abs(m / len - targetSpacing); if (d < best) { best = d; M = m; } }
  return { M, at: (x, y) => {
    const g = (((dir.dy * x - dir.dx * y) % FIELD_SIZE) + FIELD_SIZE) % FIELD_SIZE;   // constant along the rows, periodic in the tile
    const i = Math.floor(g / M);
    return { i, u: (g - i * M) / M };
  } };
}

// Centre of a repeated plant/stubble mark in a row. Coordinates wrap in blob(), so marks
// crossing a tile edge remain seamless.
function rowPoint(dir, alongDot, crossDistance) {
  const l2 = dir.dx * dir.dx + dir.dy * dir.dy;
  return {
    x: (dir.dx * alongDot + dir.dy * crossDistance) / l2,
    y: (dir.dy * alongDot - dir.dx * crossDistance) / l2,
  };
}

// Straight-alpha RGBA bytes (128 x 128) for one field look in one season.
export function fieldPatternPixels(crop, dirIndex, season) {
  const S = FIELD_SIZE, def = FIELD_CROPS[crop] || FIELD_CROPS.pasture, spec = def.seasons[season] || def.seasons.summer;
  const type = spec.type || def.type, dir = FIELD_DIRECTIONS[dirIndex] || FIELD_DIRECTIONS[0];
  const seed = hashString(`${crop}|${dirIndex}|${season}`), rnd = mulberry(seed);
  const pick = a => a[Math.floor(rnd() * a.length)], range = (a, b) => a + (b - a) * rnd();
  const c = makeCanvas();

  if (type === 'soil' || type === 'mud') {
    // Fully cover the polygon with textured earth; season-specific base colours make
    // cultivated soil distinctly different from growing crops and green pasture.
    const base = hexRGB(spec.base), ridge = hexRGB(spec.ridge || spec.base), furrow = hexRGB(spec.furrow || spec.base);
    const row = rowGeometry(dir, spec.spacing || def.spacing || 10);
    const roughness = spec.roughness ?? (type === 'mud' ? 0.25 : 0.17);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const { u } = row.at(x + 0.5, y + 0.5);
      const profile = spec.furrows === false ? 0.5 : 0.5 - 0.5 * Math.cos(2 * Math.PI * u);
      let col = mix(furrow, ridge, profile * 0.42 + 0.18);
      const n = (hash2(x, y, seed + 11) - 0.5) * 2;
      col = scale(col, 1 + n * roughness + (hash2(x >> 2, y >> 2, seed + 17) - 0.5) * 0.16);
      over(c, y * S + x, col, 1);
    }
    for (let n = 0; n < (type === 'mud' ? 145 : 115); n++)
      blob(c, rnd() * S, rnd() * S, range(0.7, 2.6), range(0.6, 1.8), rnd() * Math.PI,
        hexRGB(pick(spec.clods || [spec.base])), range(0.18, 0.46));
    if (type === 'mud') {
      // Shallow puddles and wet patches, kept subtle so the field still reads as earth.
      for (let n = 0; n < (spec.puddles || 12); n++)
        blob(c, rnd() * S, rnd() * S, range(2.5, 7.5), range(1.4, 4.2), rnd() * Math.PI,
          [91, 103, 103], range(0.10, 0.24));
      if (spec.grassTufts) for (let n = 0; n < (spec.tuftCount || 50); n++)
        blob(c, rnd() * S, rnd() * S, range(1.2, 2.4), range(0.5, 0.9), rnd() * Math.PI,
          hexRGB(pick(spec.grassTufts)), range(0.42, 0.72));
    }
    // A little leftover haulm or stubble in recently harvested root fields.
    if (spec.remnants) for (let n = 0; n < (spec.remnantCount || 40); n++)
      blob(c, rnd() * S, rnd() * S, range(0.7, 1.8), range(0.5, 1.1), rnd() * Math.PI,
        hexRGB(pick(spec.remnants)), range(0.28, 0.60));
  } else if (type === 'seedlings' || type === 'leafy' || type === 'stubble') {
    // Row crops are deliberately discontinuous: seedlings, mature leaf clusters, or the
    // short cut stalks left after harvest, with earth visible between the plants.
    const spacing = spec.plantSpacing || spec.stubbleSpacing || 10;
    const row = rowGeometry(dir, spec.spacing || def.spacing || (type === 'stubble' ? 5 : 10));
    const count = Math.max(1, Math.ceil(S / row.M));
    const len = Math.hypot(dir.dx, dir.dy);
    // Project the complete tile onto the row and cross-row axes. Diagonal rows span
    // more than 128 projected units, so using only 0..128 would leave large gaps.
    const alongMin = Math.min(0, dir.dx * S) + Math.min(0, dir.dy * S) - spacing * len;
    const alongMax = Math.max(0, dir.dx * S) + Math.max(0, dir.dy * S) + spacing * len;
    const crossMin = Math.min(0, dir.dy * S) + Math.min(0, -dir.dx * S);
    const crossMax = Math.max(0, dir.dy * S) + Math.max(0, -dir.dx * S);
    const alongStep = spacing * len;
    for (let r = 0; r < count; r++) {
      const baseCross = r * row.M + row.M * 0.5;
      const kMin = Math.floor((crossMin - baseCross) / S), kMax = Math.ceil((crossMax - baseCross) / S);
      for (let k = kMin; k <= kMax; k++) {
        const cross = baseCross + k * S;
        for (let along = alongMin; along <= alongMax; along += alongStep) {
        const jitter = (rnd() - 0.5) * (type === 'stubble' ? 1.4 : 2.2) * len;
        const pt = rowPoint(dir, along + jitter, cross + (rnd() - 0.5) * 1.2);
        if (type === 'stubble') {
          const col = hexRGB(pick(spec.straw || ['#c5ad78', '#d5c28e']));
          blob(c, pt.x, pt.y, range(0.45, 0.8), spec.stubbleHeight || 1.8,
            Math.atan2(dir.dy, dir.dx) + (rnd() - 0.5) * 0.45, col, range(0.55, 0.9));
          if (rnd() < 0.18) blob(c, pt.x + range(-1.2, 1.2), pt.y + range(-1.2, 1.2), 0.7, 0.7, 0, col, 0.45);
        } else if (type === 'seedlings') {
          const col = hexRGB(pick(spec.plant || ['#83b653', '#9ac76a']));
          const size = spec.plantSize || 1;
          blob(c, pt.x, pt.y, size * 0.72, size * 0.40, Math.atan2(dir.dy, dir.dx), col, 0.82);
          blob(c, pt.x + dir.dy * 0.55, pt.y - dir.dx * 0.55, size * 0.52, size * 0.32, Math.atan2(dir.dy, dir.dx) + 0.5, col, 0.72);
          blob(c, pt.x - dir.dy * 0.45, pt.y + dir.dx * 0.45, size * 0.5, size * 0.3, Math.atan2(dir.dy, dir.dx) - 0.5, col, 0.72);
        } else {
          const col = hexRGB(pick(spec.leaf || ['#568b43', '#70a653']));
          const size = spec.plantSize || 2.5;
          const leafCount = spec.foliage > 0.85 ? 5 : 3;
          for (let k = 0; k < leafCount; k++) {
            const a = (Math.PI * 2 * k / leafCount) + rnd() * 0.35;
            blob(c, pt.x + Math.cos(a) * size * 0.42, pt.y + Math.sin(a) * size * 0.42,
              size * 0.78, size * 0.30, a, scale(col, 0.85 + rnd() * 0.3), spec.foliage || 0.82);
          }
        }
        }
      }
    }
  } else if (type === 'ridges') {
    const row = rowGeometry(dir, spec.spacing || def.spacing || 9);
    const ridge = hexRGB(spec.ridge), furrow = hexRGB(spec.furrow);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const { i, u } = row.at(x + 0.5, y + 0.5), at = y * S + x;
      const profile = 0.5 - 0.5 * Math.cos(2 * Math.PI * u);                       // 0 in the furrow, 1 on the crest
      let col = mix(furrow, ridge, profile);
      col = scale(col, (1 + (hash2(i, 1, seed) - 0.5) * 0.12) * (1 + 0.06 * Math.sin(2 * Math.PI * u)) * (1 + (hash2(x, y, seed + 3) - 0.5) * 0.12));
      over(c, at, col, 1);
      if (spec.canopy) {
        const w = spec.canopy.width * 0.5, k = Math.exp(-(((u - 0.5) / w) ** 2));
        const leaf = scale(hexRGB(spec.canopy.col), 0.82 + 0.34 * hash2(x >> 1, y >> 1, seed + 5));
        over(c, at, leaf, spec.canopy.alpha * k * (0.8 + 0.2 * hash2(x, y, seed + 7)));
      }
    }
    for (let n = 0; n < 90; n++)                                                    // clods and stones
      blob(c, rnd() * S, rnd() * S, range(0.9, 2), range(0.7, 1.5), rnd() * Math.PI, hexRGB(pick(spec.clods || [spec.ridge])), range(0.4, 0.75));
  } else if (type === 'drills') {
    const row = rowGeometry(dir, def.spacing || 5);
    const lines = spec.lines.map(hexRGB), lw = spec.width, tram = def.tram ? hexRGB(spec.tramColour || spec.lines[0]) : null;
    const stripes = S / row.M;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const { i, u } = row.at(x + 0.5, y + 0.5), at = y * S + x, d = Math.abs(u - 0.5);
      if (tram && i % Math.max(2, Math.round(stripes / 2)) === 0) over(c, at, tram, 0.5 * smooth(0.46, 0.3, d));   // tramlines
      const a = smooth(lw / 2, lw / 2 * 0.35, d);
      if (a > 0) {
        const col = scale(lines[Math.floor(hash2(i, 2, seed) * lines.length)], 0.88 + 0.24 * hash2(x, y, seed + 4));
        over(c, at, col, a * (0.78 + 0.22 * hash2(x, y, seed + 6)));
      }
    }
    for (let n = 0; n < 120; n++) blob(c, rnd() * S, rnd() * S, range(0.7, 1.4), range(0.6, 1.1), rnd() * Math.PI, hexRGB(pick(spec.lines)), 0.35);
  } else if (type === 'mown') {
    const row = rowGeometry(dir, 26), a = hexRGB(spec.bands[0]), b = hexRGB(spec.bands[1]);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const { i, u } = row.at(x + 0.5, y + 0.5);
      let col = i % 2 ? b : a;
      col = scale(col, (0.94 + 0.06 * Math.sin(2 * Math.PI * u * 6)) * (0.95 + 0.1 * hash2(x, y, seed + 2)));
      over(c, y * S + x, col, 0.8 * smooth(0, 0.06, u) * smooth(1, 0.94, u) + 0.12);
    }
    for (let n = 0; n < 40; n++) blob(c, rnd() * S, rnd() * S, range(6, 14), range(4, 9), rnd() * Math.PI, hexRGB(pick(spec.blobs)), range(0.15, 0.3));
    if (spec.stubble) for (let n = 0; n < (spec.stubbleCount || 120); n++)
      blob(c, rnd() * S, rnd() * S, range(0.5, 1.1), range(1.0, 2.0), rnd() * Math.PI, hexRGB(pick(spec.stubble)), range(0.35, 0.7));
  } else {                                                                          // patches: grass, meadow and rough ground
    const blobs = spec.blobs.map(hexRGB), blades = (spec.blades || spec.blobs).map(hexRGB);
    for (let n = 0; n < (spec.blobCount ?? 26); n++) blob(c, rnd() * S, rnd() * S, range(10, 24), range(7, 16), rnd() * Math.PI, pick(blobs), range(0.3, 0.5));
    for (let n = 0; n < (spec.smallBlobCount ?? 90); n++) blob(c, rnd() * S, rnd() * S, range(3, 7), range(2, 5), rnd() * Math.PI, pick(blobs), range(0.35, 0.55));
    const bladeCount = spec.bladeCount ?? 260, bladeLength = spec.bladeLength ?? 1;
    for (let n = 0; n < bladeCount; n++) blob(c, rnd() * S, rnd() * S, range(2.5, 5) * bladeLength, range(0.5, 0.9), -Math.PI / 2 + range(-0.8, 0.8), pick(blades), range(0.5, 0.8));
    if (spec.flowers) for (let n = 0; n < 12; n++) blob(c, rnd() * S, rnd() * S, range(1, 1.6), range(1, 1.6), 0, hexRGB(pick(spec.flowers)), 0.9);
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
