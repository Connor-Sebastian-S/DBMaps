import { makeWorld, syntheticFields, THREE } from './farm_harness.mjs';
const w = await makeWorld({ fields: syntheticFields() }); await w.buildFarmLife(); w.setYS(1930, 'summer');
const walkers = w.farmLifeActors.filter(a => a.root.visible && a.walkMeshes.length);
console.log('visible actors with walk meshes:', walkers.length, 'of', w.farmLifeActors.filter(a => a.root.visible).length, '| kinds:', [...new Set(walkers.map(a => a.modelKey))].join(' '));
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };
// run 20 s; record each actor's influences and distance moved; check cadence matches speed, and standing animals settle to rest
w.updateFarmLife(9.9); w.updateFarmLife(10);          // settle: the first update moves each machine from its spawn point to its start on the path
const rec = new Map(); for (const a of walkers) rec.set(a, { prev: a.root.position.clone(), dist: 0, maxW: 0, crossings: 0, last: 0 });
for (let f = 1; f <= 600; f++) { w.updateFarmLife(10 + f / 30);
  for (const a of walkers) { const r = rec.get(a); const p = a.root.position; r.dist += Math.hypot(p.x - r.prev.x, p.y - r.prev.y); r.prev.copy(p);
    const m = a.walkMeshes[0].morphTargetInfluences, s = m[0] - m[1]; r.maxW = Math.max(r.maxW, m[0], m[1]); if (r.last <= 0 && s > 0) r.crossings++; r.last = s; ok(m[0] >= 0 && m[1] >= 0 && m[0] <= 1 && m[1] <= 1, 'weights out of range'); ok(!(m[0] > 0.001 && m[1] > 0.001), 'both poses blended at once'); } }
const machines = walkers.filter(a => a.kind === 'machine'), animals = walkers.filter(a => a.kind !== 'machine' && a.kind !== 'worker');
let good = 0, checked = 0;
for (const a of machines) { const r = rec.get(a), stride = a.modelKey === 'oxPlough' ? 1.5 : 2.0; const expected = r.dist / stride; checked++; if (Math.abs(r.crossings - expected) <= Math.max(2, expected * 0.15)) good++; }
console.log(`machines: cadence matches distance/stride for ${good} of ${checked} (distance ~${(machines.reduce((s, a) => s + rec.get(a).dist, 0) / Math.max(1, machines.length)).toFixed(1)} m each)`);
ok(good === checked, 'machine gait cadence');
const stillAnimals = animals.filter(a => rec.get(a).dist < 0.05), movingAnimals = animals.filter(a => rec.get(a).dist > 3);
console.log(`animals: ${movingAnimals.length} walked more than 3 m (max weight ${Math.max(...movingAnimals.map(a => rec.get(a).maxW)).toFixed(2)}), ${stillAnimals.length} stood still`);
ok(movingAnimals.every(a => rec.get(a).maxW > 0.5), 'moving animals should visibly walk'); ok(stillAnimals.every(a => rec.get(a).maxW < 0.05), 'standing animals should not walk');
console.log(fail ? `${fail} FAILED` : 'WALK CYCLE OK'); process.exit(fail ? 1 : 0);
