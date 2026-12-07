// What appears on farm fields, and when. Pure data + small helpers: no Three.js, no MapLibre, so it can be tested in Node
// (tools/test_farm_rules.mjs). viewer.js reads these tables and builds the actors; nothing here touches the scene.
//
// Dates are visual approximations for a Highland-fringe Perthshire landscape, chosen so that a model is not shown
// before the thing it depicts plausibly existed there; they are not claims about a particular farm. Where two eras
// overlap on purpose (e.g. ox and horse ploughing) it is because adoption was gradual.

export const FARM_MODEL_FILES = {
  // cattle
  highland: 'highland_cow.glb', ayrshire: 'ayrshire.glb', angus: 'angus.glb', friesian: 'cow.glb',
  // sheep, horses, dog
  sheepPrimitive: 'sheep_primitive.glb', blackface: 'sheep.glb', cheviot: 'sheep_cheviot.glb',
  horse: 'horse.glb', clydesdale: 'clydesdale.glb', collie: 'collie.glb',
  // people
  sower: 'farm_worker_sower.glb', sower19: 'farm_worker_sower_19c.glb', sickle: 'farm_worker_sickle.glb', sickle19: 'farm_worker_sickle_19c.glb',
  scythe: 'farm_worker_scythe.glb', scythe20: 'farm_worker_scythe_20c.glb', hayEarly: 'farm_worker_hay_early.glb', hay: 'farm_worker_hay.glb',
  picker: 'farm_worker_picker.glb', binder: 'farm_worker_binder.glb', hoer: 'farm_worker_hoer.glb',
  shepherd: 'shepherd.glb', shepherdModern: 'shepherd_modern.glb',
  // machines and carts
  oxPlough: 'ox_plough_team.glb', horsePlough: 'horse_plough_team.glb', horseHarrow: 'horse_harrow.glb', horseDrill: 'horse_drill.glb',
  cartHay: 'horse_cart_hay.glb', cartSheaves: 'horse_cart_sheaves.glb', horseReaper: 'horse_reaper.glb', horseBinder: 'horse_binder.glb',
  tractorEarly: 'tractor_early.glb', tractorGrey: 'tractor.glb', tractorModern: 'tractor_modern.glb', combine: 'combine.glb',
  // static props (drawn instanced)
  stook: 'prop_stook.glb', haycock: 'prop_haycock.glb', baleSquare: 'prop_bale_square.glb', baleRound: 'prop_bale_round.glb',
  baleWrapped: 'prop_bale_wrapped.glb', clamp: 'prop_clamp.glb',
};

export const FOREVER = 99999;
export const ARABLE = ['plough', 'barley', 'oats', 'potatoes', 'roots'];
export const CEREALS = ['barley', 'oats'];
export const ROOTS = ['potatoes', 'roots'];

// Segments are [{from, to, model}]: the same animal/person changes appearance as the centuries pass.
export function clipSegments(segments, from = -FOREVER, to = FOREVER) {
  return segments.map(s => ({ ...s, from: Math.max(s.from, from), to: Math.min(s.to, to) })).filter(s => s.from <= s.to);
}
// Cattle: native Highland type -> Ayrshire (breed formalised early 1800s) / Aberdeen-Angus (from the 1840s) ->
// British Friesian type (from c.1910). r1/r2 are random numbers in [0,1) so neighbouring fields differ.
export function cattleSegments(r1, r2) {
  const seg = [{ from: 1200, to: 1799, model: 'highland' }];
  if (r1 < 0.15) seg.push({ from: 1800, to: 1909, model: 'highland' });
  else if (r1 < 0.55) seg.push({ from: 1800, to: 1909, model: 'ayrshire' });
  else seg.push({ from: 1800, to: 1839, model: 'ayrshire' }, { from: 1840, to: 1909, model: 'angus' });
  seg.push({ from: 1910, to: FOREVER, model: r2 < 0.55 ? 'friesian' : r2 < 0.8 ? 'angus' : 'ayrshire' });
  return seg;
}
// Sheep: small dun primitive type -> Blackface (late 1700s) -> Cheviot joins it with the Improvement-era sheep farms.
export function sheepSegments(r) {
  return [{ from: 1200, to: 1749, model: 'sheepPrimitive' }, { from: 1750, to: 1799, model: 'blackface' },
          { from: 1800, to: FOREVER, model: r < 0.5 ? 'cheviot' : 'blackface' }];
}
export function horseSegments(r) {
  return [{ from: 1200, to: 1829, model: 'horse' }, { from: 1830, to: 1958, model: r < 0.6 ? 'clydesdale' : 'horse' }];
}
export const SHEPHERD_SEGMENTS = [{ from: 1750, to: 1919, model: 'shepherd' }, { from: 1920, to: FOREVER, model: 'shepherdModern' }];
export const COLLIE_FROM = 1780;

// ---- hand workers. `anim` names the pivot in the model and how it moves: per axis {amp, base} radians, `hz` cycles/sec.
export const WORKER_RULES = [
  { id: 'sower', crops: CEREALS, minArea: 1800, prob: 0.72, seasons: ['spring'], scale: 0.98,
    segments: [{ from: 1200, to: 1749, model: 'sower' }, { from: 1750, to: 1900, model: 'sower19' }],
    anim: { pivot: 'SowingArmPivot', hz: 0.85, y: { amp: 0.5, base: 0 } } },
  { id: 'sickle', crops: CEREALS, minArea: 1800, prob: 0.78, seasons: ['summer', 'autumn'], scale: 0.98,
    segments: [{ from: 1200, to: 1749, model: 'sickle' }, { from: 1750, to: 1850, model: 'sickle19' }],
    anim: { pivot: 'SickleArmPivot', hz: 1.0, x: { amp: 0.3, base: 0.1 }, y: { amp: 0.18, base: 0 } } },
  { id: 'scythe', crops: ['hay', ...CEREALS], minArea: 1800, prob: 0.52, seasons: ['summer', 'autumn'], scale: 0.98,
    segments: [{ from: 1800, to: 1899, model: 'scythe' }, { from: 1900, to: 1945, model: 'scythe20' }],
    anim: { pivot: 'ScytheArmPivot', hz: 0.7, y: { amp: 0.36, base: 0 } } },
  { id: 'hay', crops: ['hay'], minArea: 1800, prob: 0.78, seasons: ['summer'], scale: 0.98,
    segments: [{ from: 1200, to: 1749, model: 'hayEarly', pivot: 'EarlyHayForkPivot' }, { from: 1750, to: 1945, model: 'hay', pivot: 'HayToolPivot' }],
    anim: { hz: 0.8, x: { amp: 0.3, base: 0.15 } } },
  { id: 'binder', crops: CEREALS, minArea: 2400, prob: 0.6, seasons: ['summer', 'autumn'], scale: 1,
    segments: [{ from: 1750, to: 1950, model: 'binder' }], anim: { pivot: 'BindingPivot', hz: 1.1, x: { amp: 0.1, base: 0 } } },
  { id: 'picker', crops: ROOTS, minArea: 1800, prob: 0.78, seasons: ['autumn'], scale: 1,
    segments: [{ from: 1750, to: 1945, model: 'picker' }], anim: { pivot: 'PickingArmPivot', hz: 0.6, x: { amp: 0.16, base: -0.1 } } },
  { id: 'hoer', crops: ROOTS, minArea: 1800, prob: 0.7, seasons: ['spring', 'summer'], scale: 1,
    segments: [{ from: 1760, to: 1945, model: 'hoer' }], anim: { pivot: 'HoeArmPivot', hz: 0.8, x: { amp: 0.2, base: 0 } } },
];

// ---- machines that travel the field in lanes. `kind` selects the update routine; `speed` is m/s.
export const MACHINE_RULES = [
  { id: 'oxPlough', kind: 'machine', crops: ARABLE, minArea: 5200, prob: 0.7, seasons: ['spring', 'autumn'], speed: 0.30, laneSpacing: 10.5, cap: 14,
    segments: [{ from: 1200, to: 1779, model: 'oxPlough' }] },
  { id: 'horsePlough', kind: 'machine', crops: ARABLE, minArea: 6500, prob: 0.72, seasons: ['spring', 'autumn'], speed: 0.48, laneSpacing: 10.5, cap: 14,
    segments: [{ from: 1750, to: 1945, model: 'horsePlough' }] },
  { id: 'horseHarrow', kind: 'machine', crops: ARABLE, minArea: 5500, prob: 0.45, seasons: ['spring'], speed: 0.62, laneSpacing: 9, cap: 8,
    segments: [{ from: 1750, to: 1945, model: 'horseHarrow' }] },
  { id: 'horseDrill', kind: 'machine', crops: CEREALS.concat(ROOTS), minArea: 5500, prob: 0.5, seasons: ['spring'], speed: 0.6, laneSpacing: 9, cap: 8,
    segments: [{ from: 1780, to: 1945, model: 'horseDrill' }] },
  { id: 'horseReaper', kind: 'machine', crops: CEREALS, minArea: 7600, prob: 0.6, seasons: ['summer', 'autumn'], speed: 0.76, laneSpacing: 10.5, cap: 8,
    segments: [{ from: 1830, to: 1885, model: 'horseReaper' }] },
  { id: 'horseBinder', kind: 'machine', crops: CEREALS, minArea: 7600, prob: 0.6, seasons: ['summer', 'autumn'], speed: 0.8, laneSpacing: 10.5, cap: 8,
    segments: [{ from: 1880, to: 1945, model: 'horseBinder' }] },
  { id: 'cartSheaves', kind: 'machine', crops: CEREALS, minArea: 6000, prob: 0.35, seasons: ['autumn'], speed: 0.9, laneSpacing: 14, cap: 6,
    segments: [{ from: 1750, to: 1955, model: 'cartSheaves' }] },
  { id: 'cartHay', kind: 'machine', crops: ['hay'], minArea: 5000, prob: 0.5, seasons: ['summer'], speed: 0.9, laneSpacing: 14, cap: 6,
    segments: [{ from: 1800, to: 1955, model: 'cartHay' }] },
  // Tractors plough in spring and autumn only (not through a growing crop).
  { id: 'tractor', kind: 'machine', crops: ARABLE, minArea: 7000, prob: 0.7, seasons: ['spring', 'autumn'], speed: 1.0, laneSpacing: 8.5, cap: 16,
    segments: [{ from: 1919, to: 1945, model: 'tractorEarly', prob: 0.35, speed: 0.85 }, { from: 1946, to: 1969, model: 'tractorGrey', speed: 1.1 },
               { from: 1970, to: FOREVER, model: 'tractorModern', speed: 1.4 }] },
  { id: 'combine', kind: 'machine', crops: CEREALS, minArea: 9000, prob: 0.6, seasons: ['summer', 'autumn'], speed: 1.3, laneSpacing: 5.6, cap: 8,
    segments: [{ from: 1955, to: FOREVER, model: 'combine' }] },
];

// ---- static things lying about the fields, drawn instanced. spacing = [along rows, across rows] metres.
export const PROP_RULES = [
  { id: 'stook', model: 'stook', crops: CEREALS, seasons: ['autumn'], from: 1200, to: 1955, spacing: [6, 9], perField: 36, minArea: 1500, rowAligned: true },
  { id: 'haycock', model: 'haycock', crops: ['hay'], seasons: ['summer'], from: 1200, to: 1949, spacing: [8, 8], perField: 30, minArea: 1500 },
  { id: 'baleSquare', model: 'baleSquare', crops: ['hay'], seasons: ['summer'], from: 1950, to: 1979, spacing: [5, 7], perField: 36, minArea: 1500, rowAligned: true },
  { id: 'baleRound', model: 'baleRound', crops: ['hay'], seasons: ['summer', 'autumn'], from: 1975, to: 1999, spacing: [7, 9], perField: 20, minArea: 1500 },
  { id: 'baleWrapped', model: 'baleWrapped', crops: ['hay', 'pasture'], seasons: ['summer', 'autumn'], from: 1988, to: FOREVER, spacing: [8, 10], perField: 16, minArea: 2500 },
  { id: 'clamp', model: 'clamp', crops: ROOTS, seasons: ['autumn', 'winter'], from: 1760, to: 1965, spacing: [30, 30], perField: 2, minArea: 3000, rowAligned: true },
];

// How worker/animal pivots move. Positive rotation.x raises things that point forward (-Z in the model), so grazing is negative.
export const ANIMAL_POSE = {
  cattle: { rest: -0.05, graze: -0.95 }, horse: { rest: -0.02, graze: -0.8 }, sheep: { rest: -0.04, graze: -0.9 }, dog: { rest: 0, graze: -0.3 },
};

// ---- tiny helpers shared by the builder and the tests
export function activeAt(item, year, season) { return item.from <= year && year <= item.to && (!item.seasons || item.seasons.includes(season)); }
export function spreadSegments(rule) { return rule.segments.map(s => ({ ...s, seasons: rule.seasons })); }
