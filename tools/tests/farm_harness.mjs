import fs from 'fs'; import path from 'path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as FR from '../../js/farm-rules.js';
import { FIELD_ERA_CUT, earlyRuleCrop } from '../../js/fields.js';
const src = fs.readFileSync(new URL('../../js/viewer.js', import.meta.url).pathname, 'utf8');
const a = src.indexOf('  const FARM_LIFE_MIN_ZOOM'), b = src.indexOf("  let treesOn = $('treeVis').checked");
let block = src.slice(a, b);
// swap the browser-only dynamic imports/loader for a Node loader
block = block.replace(/const \[\{ GLTFLoader \}, \{ DRACOLoader \}, \{ MeshoptDecoder \}\] = await Promise\.all\(\[[\s\S]*?\]\);\n\s*const loader = new GLTFLoader\(\)[^\n]*\n/, 'const loader = TEST_LOADER;\n');
if (!block.includes('TEST_LOADER')) throw new Error('loader swap failed');
const gl = new GLTFLoader();
const TEST_LOADER = { loadAsync: async url => { const buf = fs.readFileSync(url); return await gl.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), ''); } };
export async function makeWorld({ fields, terrain = (x, y) => 0.04 * x + 3 * Math.sin(y / 40) }) {
  const state = { Y: 1900, S: 'summer' };
  const farmLifeRoot = new THREE.Group();
  const factory = new Function('THREE', 'FR', 'FIELD_ERA_CUT', 'TIER', 'farmLifeRoot', 'getHeight', 'frame', 'fieldFeatures', 'mulberry32', 'tick', 'absUrl', 'statusEl', 'DRACO_PATH', 'stats', 'getState', 'syncAnim', 'map', 'TEST_LOADER',
    `let heightAt = getHeight; const year = () => getState().Y; const getSeason = () => getState().S; let currentSeason; const _sync = () => { currentSeason = getSeason(); };
     const origYear = year; ${block.replace(/const FARM_LIFE_MIN_ZOOM/, '_sync(); const FARM_LIFE_MIN_ZOOM')}
     return { buildFarmLife, updateFarmLife, updateFarmLifeVisibility: () => { _sync(); updateFarmLifeVisibility(); }, farmLifeActors, farmLifeDiagnostics, farmPropSets, farmTemplates };`);
  const mulberry32 = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const world = factory(THREE, FR, FIELD_ERA_CUT, { lifeMinZoom: 15 }, farmLifeRoot, terrain, { toLocal: (x, y) => [x, y] }, fields, mulberry32, async () => {}, u => new URL('../../' + u.replace(/^\.\//, ''), import.meta.url).pathname, { textContent: '' }, '', {}, () => state, () => {}, { triggerRepaint() {} }, TEST_LOADER);
  return { ...world, state, farmLifeRoot, THREE, setYS(Y, S) { state.Y = Y; state.S = S; world.updateFarmLifeVisibility(); } };
}
const rect = (x, y, w, h) => ({ type: 'Polygon', coordinates: [[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]] });
export function syntheticFields() {
  const crops = ['pasture', 'hay', 'barley', 'oats', 'potatoes', 'roots', 'fallow', 'plough'], out = [];
  crops.forEach((crop, ci) => { for (let k = 0; k < 4; k++) out.push({ type: 'Feature', properties: { id: `${crop}-${k}`, _field_crop: crop, _field_crop_early: earlyRuleCrop(crop), _field_dir: (ci + k) % 8, _from: -99999, _to: 99999 }, geometry: rect(ci * 260, k * 200, 200 + 30 * k, 150 + 20 * k) }); });
  return out;
}
export { THREE, FR };
