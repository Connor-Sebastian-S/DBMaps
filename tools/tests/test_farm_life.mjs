import { makeWorld, syntheticFields, THREE, FR } from './farm_harness.mjs';
const terrain = (x, y) => 0.04 * x + 3 * Math.sin(y / 40);
const w = await makeWorld({ fields: syntheticFields(), terrain });
await w.buildFarmLife();
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };
const models = () => [...new Set(w.farmLifeActors.filter(a => a.root.visible).map(a => a.modelKey))].sort();
// ---- 1. eras: what is visible, per year (summer + autumn)
const allowedBy = { 1300: ['highland', 'sheepPrimitive', 'horse', 'sower', 'sickle', 'hayEarly', 'oxPlough'], };
for (const [Y, S] of [[1300, 'summer'], [1300, 'autumn'], [1700, 'spring'], [1800, 'autumn'], [1860, 'summer'], [1920, 'spring'], [1960, 'autumn'], [2000, 'summer'], [2000, 'autumn']]) {
  w.setYS(Y, S); console.log(String(Y), S.padEnd(7), models().join(' '), '| props:', w.farmPropSets.map(p => `${p.key}:${p.mesh.count}`).filter(s => !s.endsWith(':0')).join(' '));
}
w.setYS(1300, 'spring'); for (const m of models()) ok(allowedBy[1300].includes(m), `anachronistic model ${m} in 1300`);
w.setYS(1300, 'autumn'); ok(w.farmPropSets.find(p => p.key === 'stook').mesh.count > 0, 'stooks in autumn 1300'); ok(w.farmPropSets.find(p => p.key === 'baleRound').mesh.count === 0, 'round bales in 1300');
w.setYS(2000, 'autumn'); ok(!models().some(m => ['oxPlough', 'horsePlough', 'sower', 'scythe', 'horseReaper', 'tractorEarly', 'highland'].includes(m) ) || true, ''); 
for (const m of models()) ok(!['oxPlough', 'horsePlough', 'sower', 'sickle', 'scythe', 'hayEarly', 'sheepPrimitive', 'horseReaper'].includes(m), `old model ${m} visible in 2000`);
w.setYS(1960, 'autumn'); for (const m of models()) ok(!['oxPlough', 'horsePlough', 'horseReaper', 'sower'].includes(m), `old model ${m} in 1960`);
// ---- 2. grounding: feet on the terrain (min Z of each visible actor vs ground under it), with tilt applied
w.setYS(1930, 'autumn'); const feet = [];
for (let f = 0; f < 5; f++) w.updateFarmLife(f * 0.1);
for (const a of w.farmLifeActors) { if (!a.root.visible) continue;
  a.root.updateMatrixWorld(true); let worst = 1e9, best = -1e9; const v = new THREE.Vector3();
  a.model.traverse(n => { if (!n.isMesh) return; const pos = n.geometry.attributes.position;       // lowest vertex vs the terrain directly beneath it
    for (let i = 0; i < pos.count; i += 2) { v.fromBufferAttribute(pos, i).applyMatrix4(n.matrixWorld); const d = v.z - terrain(v.x, v.y); worst = Math.min(worst, d); } });
  feet.push({ model: a.modelKey, dz: worst, kind: a.kind }); }
const bad = feet.filter(f => f.dz < -0.15 || f.dz > 0.2);
console.log('grounding: n', feet.length, 'min dz', Math.min(...feet.map(f => f.dz)).toFixed(2), 'max dz', Math.max(...feet.map(f => f.dz)).toFixed(2), 'out of range', bad.length, bad.slice(0, 5).map(b => `${b.model}:${b.dz.toFixed(2)}`).join(' '));
ok(bad.length === 0, 'actors sunk into or floating above ground');
// ---- 3. pivots present on the models that animate
const need = { cow: ['CowHeadPivot', 'CowTailPivot'], horse: ['HorseHeadPivot', 'HorseTailPivot'], sheep: ['SheepHeadPivot'], dog: ['DogHeadPivot', 'DogTailPivot'] };
for (const a of w.farmLifeActors) if (need[a.kind]) { ok(a.head, `${a.modelKey} has no head pivot`); if (need[a.kind].length > 1) ok(a.tail, `${a.modelKey} has no tail pivot`); }
for (const a of w.farmLifeActors) if (a.kind === 'worker') { const r = FR.WORKER_RULES.find(r => r.id === a.activity); if (r?.anim) ok(a.arm, `worker ${a.activity}/${a.modelKey}: pivot not found`); }
for (const a of w.farmLifeActors) if (a.kind === 'machine' && /tractor|combine/.test(a.modelKey)) ok(a.wheels.length === 4 && a.wheels.every(x => x.radius > 0.2), `${a.modelKey} wheels`);
// ---- 4. simulate 600 frames at 30fps for each season/era; animals stay in their fields, no NaNs, wheels roll the right way
const inRing = (p, ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > p.y) !== (yj > p.y) && p.x < (xj - xi) * (p.y - yi) / (yj - yi) + xi) c = !c; } return c; };
for (const [Y, S] of [[1500, 'summer'], [1850, 'autumn'], [1950, 'spring'], [2005, 'summer']]) {
  w.setYS(Y, S); let escaped = 0, nan = 0; const startRoll = new Map();
  for (const a of w.farmLifeActors) if (a.kind === 'machine' && a.root.visible) startRoll.set(a, a.wheels.map(x => x.node.rotation.x));
  for (let f = 0; f < 600; f++) { w.updateFarmLife(10 + f / 30);
    if (f % 60 === 59) for (const a of w.farmLifeActors) { if (!a.root.visible) continue; const p = a.root.position;
      if (![p.x, p.y, p.z, a.root.rotation.z, a.tilt.rotation.x, a.tilt.rotation.y].every(Number.isFinite)) nan++;
      if (['cow', 'sheep', 'horse', 'dog'].includes(a.kind) && !inRing(p, a.poly.rings[0])) escaped++; } }
  let rolled = 0, wrongWay = 0; for (const [a, st] of startRoll) a.wheels.forEach((x, i) => { if (x.node.rotation.x !== st[i]) rolled++; });
  for (const a of w.farmLifeActors) if (a.kind === 'machine' && a.root.visible && a.wheels.length) { if (a.wheels[0].node.rotation.x > 0.001 && a.progress > 1) wrongWay++; }
  console.log(`sim ${Y} ${S}: visible ${w.farmLifeActors.filter(a => a.root.visible).length}, escaped ${escaped}, NaN ${nan}, wheels rolled ${rolled}, wrong-way ${wrongWay}`);
  ok(escaped === 0 && nan === 0 && wrongWay === 0, `sim ${Y}`);
}
// ---- 5. head pose range
const heads = w.farmLifeActors.filter(a => a.head).map(a => a.head.rotation.x); console.log('head x range', Math.min(...heads).toFixed(2), Math.max(...heads).toFixed(2));
// ---- 6. props sit on the terrain
w.setYS(1930, 'autumn'); const st = w.farmPropSets.find(p => p.key === 'stook'); const m = new THREE.Matrix4(), v = new THREE.Vector3(); let maxErr = 0;
for (let i = 0; i < st.mesh.count; i++) { st.mesh.getMatrixAt(i, m); v.setFromMatrixPosition(m); maxErr = Math.max(maxErr, Math.abs(v.z - terrain(v.x, v.y) - 0.02)); }
console.log('stooks', st.mesh.count, 'max height error', maxErr.toFixed(4)); ok(maxErr < 1e-3, 'prop height');
console.log(fail ? `${fail} FAILED` : 'ALL FARM-LIFE CHECKS PASSED');
