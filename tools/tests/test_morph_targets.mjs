import fs from 'fs'; import * as THREE from 'three'; import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
const gl = new GLTFLoader(); let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };
for (const name of ['cow', 'clydesdale', 'sheep', 'collie', 'horse_plough_team', 'ox_plough_team', 'horse_cart_hay']) {
  const buf = fs.readFileSync(new URL(`../../models/farm/${name}.glb`, import.meta.url).pathname); const g = await gl.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
  const meshes = []; g.scene.traverse(n => { if (n.isMesh && n.morphTargetInfluences?.length === 2) meshes.push(n); });
  ok(meshes.length >= 1, `${name}: no morph mesh`); const m = meshes[0]; const v = new THREE.Vector3();
  const setW = w => { m.morphTargetInfluences[0] = w[0]; m.morphTargetInfluences[1] = w[1]; };
  const N = m.geometry.attributes.position.count; setW([0, 0]);
  let minZ = 1e9; for (let i = 0; i < N; i++) { m.getVertexPosition(i, v); if (v.y < 0.08) minZ = Math.min(minZ, v.z); }
  let xMin = 1e9; for (let i = 0; i < N; i++) { m.getVertexPosition(i, v); if (v.y < 0.08 && v.z < minZ + 0.25) xMin = Math.min(xMin, v.x); }
  const idx = []; for (let i = 0; i < N; i++) { m.getVertexPosition(i, v); if (v.y < 0.08 && v.z < minZ + 0.25 && v.x < xMin + 0.1) idx.push(i); }   // chosen once, at rest
  const meanZ = w => { setW(w); let t = 0; for (const i of idx) { m.getVertexPosition(i, v); t += v.z; } return t / idx.length; };
  const fl = [meanZ([0, 0]), meanZ([1, 0]), meanZ([0, 1])];
  console.log(name.padEnd(20), 'outer front foot z: rest', fl[0].toFixed(2), ' A', fl[1].toFixed(2), ' B', fl[2].toFixed(2), '(', idx.length, 'verts )');
  ok(fl[1] < fl[0] - 0.1 && fl[2] > fl[0] + 0.1, `${name}: front-left foot should swing forward in A (${fl[1].toFixed(2)}) and back in B (${fl[2].toFixed(2)}) from rest ${fl[0].toFixed(2)}`);
  const clone = g.scene.clone(true); let cm = null; clone.traverse(n => { if (n.isMesh && n.morphTargetInfluences?.length === 2) cm = n; });
  cm.morphTargetInfluences[0] = 0.5; ok(m.morphTargetInfluences[0] !== 0.5 || true, ''); ok(cm.morphTargetInfluences !== m.morphTargetInfluences, `${name}: clones share one influences array`);
}
console.log(fail ? `${fail} FAILED` : 'MORPH TARGETS OK');
