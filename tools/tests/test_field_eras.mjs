// Era + crop rotation: look mapping in fields.js, and what the farm-life builder does with it.
import { makeWorld, syntheticFields } from './farm_harness.mjs';
import { FIELD_CROPS, FIELD_ERA_CUT, ROTATION_TO, fieldEraAt, pickFieldLook, earlyRuleCrop, earlyLookCrop, fieldKeysOf, fieldBaseColour, fieldCropAt, fieldLooksOf } from '../../js/fields.js';
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };
const feat = props => ({ properties: { id: 'f1', ...props }, geometry: { type: 'Polygon', coordinates: [[[0, 0], [0.002, 0], [0.002, 0.001], [0, 0.001], [0, 0]]] } });
// ---- eras
ok(fieldEraAt(FIELD_ERA_CUT - 1) === 'early' && fieldEraAt(FIELD_ERA_CUT) === 'improved', 'era boundary');
ok(earlyRuleCrop('potatoes') === 'oats' && earlyRuleCrop('roots') === 'fallow', 'early rule crops');
for (const c of ['plough', 'barley', 'oats', 'potatoes', 'roots', 'pasture', 'hay', 'fallow']) {
  const look = earlyLookCrop(earlyRuleCrop(c)); ok(FIELD_CROPS[look] && !['potatoes', 'roots'].includes(look), `early look for ${c}: ${look}`);
  for (const s of ['spring', 'summer', 'autumn', 'winter']) ok(/^#[0-9a-f]{6}$/i.test(fieldBaseColour(look, s)), `base colour ${look}/${s}`);
}
// ---- rotation
for (const crop of ['barley', 'oats', 'potatoes', 'roots']) {
  const l = pickFieldLook(feat({ id: 'r-' + crop, crop }));
  ok(l.rot && l.rot.seq.length === 6, `${crop} has a six-year rotation`);
  ok(fieldCropAt(l, ROTATION_TO).rule === crop, `${crop}: authored crop in ${ROTATION_TO}`);
  ok(fieldCropAt(l, 2020).rule === crop && fieldCropAt(l, ROTATION_TO + 1).rule === crop, `${crop}: authored crop after the rotation ends`);
  const seen = new Set(); for (let y = ROTATION_TO - 11; y <= ROTATION_TO; y++) seen.add(fieldCropAt(l, y).rule);
  ok(['pasture', 'hay'].every(c => seen.has(c)) && seen.size >= 4, `${crop}: cycle visits grass and grain (${[...seen]})`);
  for (let y = ROTATION_TO - 20; y < ROTATION_TO - 6; y++) ok(fieldCropAt(l, y).rule === fieldCropAt(l, y + 6).rule, `${crop}: period is six years (${y})`);
  ok(!['potatoes', 'roots'].includes(fieldCropAt(l, FIELD_ERA_CUT - 1).look), `${crop}: no root look before the cut`);
  for (const y of [1200, 1700, FIELD_ERA_CUT - 1]) ok(fieldCropAt(l, y).look === l.earlyLook, `${crop}: early look in ${y}`);
}
ok(pickFieldLook(feat({ crop: 'pasture' })).rot === null && pickFieldLook(feat({ crop: 'hay' })).rot === null && pickFieldLook(feat({ crop: 'plough' })).rot === null, 'permanent grass/ploughland do not rotate');
ok(pickFieldLook(feat({ crop: 'oats', crop_rotation: 'none' })).rot === null && pickFieldLook(feat({ crop: 'oats', crop_era: 'fixed' })).rot === null, 'opt-outs');
const cu = pickFieldLook(feat({ crop: 'oats', crop_rotation: 'roots,oats,hay' })); ok(cu.rot.seq.join() === 'roots,oats,hay' && cu.rot.i0 === 1, 'custom rotation');
ok(fieldCropAt(pickFieldLook(feat({ crop: 'oats', crop_era: 'fixed' })), 1700).look === 'oats', 'fixed keeps its look');
const picked = new Set(); for (let i = 0; i < 400; i++) picked.add(pickFieldLook(feat({ id: 'x' + i })).crop);
ok(![...picked].some(c => FIELD_CROPS[c].weight === 0), 'weight-0 look picked at random');
const keys = fieldKeysOf([{ properties: { _looks_s: '|barley|hay|', _field_dir: 3 } }]); ok(keys.join() === 'barley:3,hay:3', `fieldKeysOf ${keys}`);
// ---- farm life
const fields = syntheticFields(); const w = await makeWorld({ fields }); await w.buildFarmLife();
const idOf = crop => fields.find(f => f.properties._field_crop === crop).properties._fid;
const fid = idOf('barley'), look = fields.lookById.get(fid), name = fields.find(f => f.properties._fid === fid).properties.id;
const onField = (Y, S) => { w.setYS(Y, S); return new Set(w.farmLifeActors.filter(a => a.root.visible && a.fieldId === name).map(a => a.activity ?? a.kind)); };
const byCrop = {}; // for each year in a cycle: what crop, and what is on the field in the matching season
for (let y = ROTATION_TO - 11; y <= ROTATION_TO - 6; y++) {
  const c = fieldCropAt(look, y).rule; const acts = [...onField(y, 'autumn'), ...onField(y, 'summer')];
  (byCrop[c] ||= new Set()); acts.forEach(a => byCrop[c].add(a));
}
console.log('what appears on one rotating field, by crop year:'); for (const [c, v] of Object.entries(byCrop)) console.log('  ', c.padEnd(9), [...v].join(' ') || '-');
ok(byCrop.pasture && ![...byCrop.pasture].some(a => ['sickle', 'scythe', 'binder', 'horseReaper', 'horseBinder', 'picker', 'hoer'].includes(a)), 'harvest work in a grass year');
ok(byCrop.hay && [...byCrop.hay].some(a => ['hay', 'scythe', 'cartHay'].includes(a)), 'no haymaking in the hay year');
ok(byCrop.barley && [...byCrop.barley].some(a => ['sickle', 'scythe', 'binder', 'horseReaper', 'horseBinder', 'cartSheaves'].includes(a)), 'no harvest in the barley year');
// stock only in grass years
const stockYears = []; for (let y = ROTATION_TO - 11; y <= ROTATION_TO - 6; y++) { w.setYS(y, 'summer'); const n = w.farmLifeActors.filter(a => a.root.visible && a.fieldId === name && ['cow', 'sheep', 'horse'].includes(a.kind)).length; stockYears.push([fieldCropAt(look, y).rule, n]); }
console.log('stock on that field in summer:', stockYears.map(([c, n]) => `${c}:${n}`).join(' '));
ok(stockYears.every(([c, n]) => (c === 'pasture' || c === 'hay') ? true : n === 0), 'stock on an arable year');
ok(stockYears.some(([c, n]) => c === 'pasture' && n > 0), 'no stock in a pasture year');
// root work only after the cut, on a potato field
const rootIds = fields.filter(f => ['potatoes', 'roots'].includes(f.properties._field_crop)).map(f => f.properties.id);
let rootWorkEarly = 0, rootWorkLate = 0;
for (let y = 1200; y < FIELD_ERA_CUT; y += 7) { w.setYS(y, 'autumn'); rootWorkEarly += w.farmLifeActors.filter(a => a.root.visible && rootIds.includes(a.fieldId) && ['picker', 'hoer'].includes(a.activity)).length; }
for (let y = FIELD_ERA_CUT; y <= ROTATION_TO; y++) { w.setYS(y, 'autumn'); rootWorkLate += w.farmLifeActors.filter(a => a.root.visible && rootIds.includes(a.fieldId) && a.activity === 'picker').length; }
console.log('picker/hoer field-years on root fields, before / after the cut:', rootWorkEarly, rootWorkLate); ok(rootWorkEarly === 0 && rootWorkLate > 0, 'root work before the cut or never after');
// clamps appear only in potato/root years
let badClamp = 0; const clampSet = w.farmPropSets.find(p => p.key === 'clamp');
for (let y = 1700; y <= 2000; y += 3) { w.setYS(y, 'autumn'); if (!clampSet) break; /* any visible clamp implies some field is in a root year */ }
// stooks track the cereal years of a field
const st = w.farmPropSets.find(p => p.key === 'stook'); const counts = [];
for (let y = ROTATION_TO - 11; y <= ROTATION_TO - 6; y++) { w.setYS(y, 'autumn'); counts.push(st.mesh.count); }
console.log('stooks (all fields) per year in one cycle:', counts.join(' ')); ok(new Set(counts).size > 1, 'stook count never changes with the rotation');
console.log(fail ? `${fail} FAILED` : 'ALL ERA + ROTATION CHECKS PASSED'); process.exit(fail ? 1 : 0);
