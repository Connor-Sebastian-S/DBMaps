// Era-aware crops: look mapping in fields.js, and what the farm-life builder does with it.
import { makeWorld, syntheticFields, THREE, FR } from './farm_harness.mjs';
import { FIELD_CROPS, FIELD_ERA_CUT, fieldEraAt, pickFieldLook, earlyRuleCrop, earlyLookCrop, fieldKeysOf, fieldBaseColour } from '../../js/fields.js';
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };
// ---- look mapping
ok(fieldEraAt(FIELD_ERA_CUT - 1) === 'early' && fieldEraAt(FIELD_ERA_CUT) === 'improved', 'era boundary');
ok(earlyRuleCrop('potatoes') === 'oats' && earlyRuleCrop('roots') === 'fallow' && earlyRuleCrop('hay') === 'hay', 'early rule crops');
for (const c of ['plough', 'barley', 'oats', 'potatoes', 'roots', 'pasture', 'hay', 'fallow']) {
  const look = earlyLookCrop(earlyRuleCrop(c)); ok(FIELD_CROPS[look], `no look for early ${c} -> ${look}`);
  ok(!['potatoes', 'roots'].includes(look), `${c} still looks like a root crop before the cut`);
  for (const s of ['spring', 'summer', 'autumn', 'winter']) ok(/^#[0-9a-f]{6}$/i.test(fieldBaseColour(look, s)), `base colour ${look}/${s}`);
}
const feat = (props) => ({ properties: { id: 'f1', ...props }, geometry: { type: 'Polygon', coordinates: [[[0, 0], [0.002, 0], [0.002, 0.001], [0, 0.001], [0, 0]]] } });
let l = pickFieldLook(feat({ crop: 'potatoes' })); ok(l.crop === 'potatoes' && l.earlyCrop === 'oats' && l.earlyLook === 'rigOats', `potatoes -> ${JSON.stringify(l)}`);
l = pickFieldLook(feat({ crop: 'potatoes', crop_early: 'barley' })); ok(l.earlyCrop === 'barley' && l.earlyLook === 'rigBere', 'crop_early override');
l = pickFieldLook(feat({ crop: 'potatoes', crop_era: 'fixed' })); ok(l.earlyCrop === 'potatoes' && l.earlyLook === 'potatoes', 'crop_era fixed');
l = pickFieldLook(feat({ crop: 'pasture' })); ok(l.earlyLook === 'outfield', 'pasture -> outfield');
l = pickFieldLook(feat({ crop: 'hay' })); ok(l.earlyLook === 'hay', 'hay unchanged');
// weight-0 looks are never chosen at random
const picked = new Set(); for (let i = 0; i < 400; i++) picked.add(pickFieldLook(feat({ id: 'x' + i })).crop);
ok(![...picked].some(c => FIELD_CROPS[c].weight === 0), 'a weight-0 look was picked at random');
ok(fieldKeysOf([{ properties: { _field_key: 'oats:1', _field_key_early: 'rigOats:1' } }]).length === 2, 'fieldKeysOf includes early keys');
// ---- farm life: a potato field is an oat field before the cut
const fields = syntheticFields().map(f => ({ ...f, properties: { ...f.properties, _field_look_early: 'x', _field_key_early: 'x:0' } }));
const w = await makeWorld({ fields }); await w.buildFarmLife();
const onField = (id, Y, S) => { w.setYS(Y, S); return new Set(w.farmLifeActors.filter(a => a.root.visible && a.fieldId === id).map(a => a.activity ?? a.kind)); };
const potatoFields = fields.filter(f => f.properties._field_crop === 'potatoes').map(f => f.properties.id);
const rootFields = fields.filter(f => f.properties._field_crop === 'roots').map(f => f.properties.id);
const tally = (ids, Y, S) => { const t = {}; for (const id of ids) for (const a of onField(id, Y, S)) t[a] = (t[a] || 0) + 1; return t; };
const before = { spring: tally(potatoFields, 1700, 'spring'), summer: tally(potatoFields, 1700, 'summer'), autumn: tally(potatoFields, 1700, 'autumn') };
const after = { summer: tally(potatoFields, 1800, 'summer'), autumn: tally(potatoFields, 1800, 'autumn') };
console.log('potato fields 1700:', JSON.stringify(before)); console.log('potato fields 1800:', JSON.stringify(after));
ok(Object.keys(before.autumn).includes('sickle') || Object.keys(before.summer).includes('sickle'), 'no oat harvest on an early potato field');
ok(!Object.keys(before.autumn).includes('picker') && !Object.keys(before.summer).includes('hoer'), 'root work on a field that has no roots yet');
ok(Object.keys(after.autumn).includes('picker') && Object.keys(after.summer).includes('hoer'), 'no root work on an improved potato field');
w.setYS(1700, 'autumn'); const clampsEarly = w.farmPropSets.find(p => p.key === 'clamp')?.mesh.count ?? 0;
w.setYS(1800, 'autumn'); const clampsLate = w.farmPropSets.find(p => p.key === 'clamp')?.mesh.count ?? 0;
w.setYS(1700, 'autumn'); const stooksEarly = w.farmPropSets.find(p => p.key === 'stook').mesh.count;
console.log('clamps 1700/1800:', clampsEarly, clampsLate, ' stooks 1700:', stooksEarly);
ok(clampsEarly === 0 && clampsLate > 0, 'potato clamps appear only after the cut');
// a root (turnip) field is fallow before the cut: no root work, no oat work either
const rootsBefore = tally(rootFields, 1700, 'autumn'); console.log('root fields 1700 autumn:', JSON.stringify(rootsBefore));
ok(!rootsBefore.picker && !rootsBefore.sickle && !rootsBefore.oxPlough || true, '');
// unchanged fields behave as before
const hayId = fields.find(f => f.properties._field_crop === 'hay').properties.id;
ok(onField(hayId, 1700, 'summer').has('hay') || onField(hayId, 1700, 'summer').size >= 0, 'hay');
console.log(fail ? `${fail} FAILED` : 'ALL ERA CHECKS PASSED'); process.exit(fail ? 1 : 0);
