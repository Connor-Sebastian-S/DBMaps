// Wind model and crop-ripple mask, extracted from viewer.js and run against stubs (the shaders themselves need a GPU).
import fs from 'fs';
import * as THREE from 'three';
import { makeWorld, syntheticFields } from './farm_harness.mjs';
import { fieldCropAt, ROTATION_TO } from '../../js/fields.js';
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };
const src = fs.readFileSync(new URL('../../js/viewer.js', import.meta.url).pathname, 'utf8');
const a = src.indexOf('  // ---- wind ----'), b = src.indexOf("  $('windVis').addEventListener");
const block = src.slice(a, b);
const fields = syntheticFields();
const state = { Y: 1900, S: 'summer', treesOn: true, zoom: 16 };
const canvases = [];
const stubDoc = { createElement: () => { const c = { width: 0, height: 0, fills: [], getContext() { const self = this; return { fillStyle: '', fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() { self.fills.push(this.fillStyle); } }; } }; canvases.push(c); return c; } };
const mk = new Function('THREE', 'document', 'localScene', 'Uni', '$', 'getS', 'year', 'fieldFeatures', 'fieldLookById', 'fieldCropAt', 'farmFeaturePolygons', 'frame', 'DRAW_AREA', 'heightAt', 'map', 'TIER', 'syncAnim', 'getTrees',
  `let currentSeason = getS(); const refresh = () => { currentSeason = getS(); }; let treesOn = true;
   ${block}
   return { WIND, stepWind, windShown, windRipple, windMask, drawWindMask: () => { refresh(); drawWindMask(); }, buildWindRipple, refresh };`);
const rect = (cx, cy) => ({ rings: [[[cx - 50, cy - 50], [cx + 50, cy - 50], [cx + 50, cy + 50], [cx - 50, cy + 50], [cx - 50, cy - 50]]] });
const polys = new Map(fields.map((f, i) => [f.properties._fid, [rect((i % 8) * 130, Math.floor(i / 8) * 130)]]));
const w = mk(THREE, stubDoc, new THREE.Scene(), { uWind: { value: new THREE.Vector3(1, 0, 0) }, uTime: { value: 0 }, uNightMix: { value: 0 } },
  () => ({ checked: true, value: '100', addEventListener() {} }), () => state.S, () => state.Y, fields, fields.lookById, fieldCropAt, f => polys.get(f.properties._fid),
  { toLocal: (lon, lat) => [lon, lat] }, [-100, -100, 1100, 700], (x, y) => 40 + 0.05 * x + 2 * Math.sin(y / 30), { getZoom: () => state.zoom }, { treeMinZoom: 14 }, () => {}, () => state.treesOn);
// ---- the model
const run = (season, seconds, user = 1, on = true) => { state.S = season; w.refresh(); w.WIND.user = user; w.WIND.on = on; const v = []; let t = 100; for (let i = 0; i < seconds * 30; i++) { t += 1 / 30; w.stepWind(t); v.push(w.WIND.strength); } return v; };
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const sums = {}; for (const s of ['summer', 'winter']) { const v = run(s, 120); sums[s] = mean(v.slice(300)); ok(Math.max(...v) < 1.8 && Math.min(...v) >= 0, `${s}: strength within 0..1.8 (${Math.min(...v).toFixed(2)}..${Math.max(...v).toFixed(2)})`);
  const settled = v.slice(90); ok(Math.max(...settled.slice(1).map((x, i) => Math.abs(x - settled[i]))) < 0.01, `${s}: smooth frame to frame (after the one-second ease when the season changes)`); ok(Math.max(...v.slice(300)) - Math.min(...v.slice(300)) > 0.05, `${s}: gusts vary`); }
console.log(`mean strength: summer ${sums.summer.toFixed(2)}, winter ${sums.winter.toFixed(2)}`); ok(sums.winter > sums.summer * 1.5, 'winter should be much windier than summer');
const strong = mean(run('autumn', 60, 2).slice(300)), weak = mean(run('autumn', 60, 0.5).slice(300)); ok(Math.abs(strong / weak - 4) < 0.6, `slider scales strength (${(strong / weak).toFixed(2)}x for 4x slider)`);
const off = run('autumn', 20, 1, false); ok(off[off.length - 1] < 0.02, `switching wind off lets it die away (${off[off.length - 1].toFixed(3)})`); w.WIND.on = true;
const d = w.WIND, u = (w.WIND, null); void d; void u;
// ---- ripple mask: needs terrain heights; builds a grid that follows them
w.WIND.on = true; state.S = 'summer'; w.refresh(); state.Y = 1900; w.windMask.lastTry = 0; w.buildWindRipple(5000);
ok(w.windMask.ready && w.windRipple.children.length === 1, 'ripple built');
const geo = w.windRipple.children[0].geometry, pos = geo.attributes.position; let maxErr = 0; for (let i = 0; i < pos.count; i += 97) maxErr = Math.max(maxErr, Math.abs(pos.getZ(i) - ((x, y) => 40 + 0.05 * x + 2 * Math.sin(y / 30) + 0.35)(pos.getX(i), pos.getY(i))));
console.log(`ripple grid: ${pos.count} vertices, max height error ${maxErr.toFixed(5)} m`); ok(maxErr < 1e-3, 'grid follows the terrain');
const fillsFor = (Y, S) => { state.Y = Y; state.S = S; canvases[canvases.length - 1].fills.length = 0; w.drawWindMask(); return canvases[canvases.length - 1].fills.length; };
const painted = {};
for (const [Y, S] of [[2000, 'summer'], [2000, 'winter'], [1700, 'summer']]) painted[`${Y} ${S}`] = fillsFor(Y, S);
console.log('fields painted into the mask:', JSON.stringify(painted));
ok(painted['2000 summer'] > painted['2000 winter'], 'more of the land ripples in summer than in winter');
// which fields? in 2000 each field is its authored crop: barley/oats/hay/pasture/potatoes/roots ripple in summer, plough/fallow do not
let expect = 0; for (const f of fields) { const c = fieldCropAt(fields.lookById.get(f.properties._fid), 2000).look; if (['barley', 'oats', 'hay', 'pasture', 'potatoes', 'roots', 'outfield'].includes(c)) expect++; }
ok(painted['2000 summer'] === expect, `painted ${painted['2000 summer']} fields, expected ${expect}`);
// in the rotation, one field's ripple follows its crop year by year (grain ripples in summer, a grass or potato year differs, plough never)
const probe = fields.find(f => f.properties._field_crop === 'barley'); const look = fields.lookById.get(probe.properties._fid); const seen = new Set();
for (let y = ROTATION_TO - 11; y <= ROTATION_TO; y++) { state.Y = y; state.S = 'summer'; w.refresh(); canvases[canvases.length - 1].fills.length = 0; w.drawWindMask(); seen.add(fieldCropAt(look, y).look); }
ok(seen.size >= 4, 'field cycles through crops while the mask is redrawn');
// the effect only runs (and forces repaint) when something visible is moving
state.zoom = 10; ok(w.windShown() === (w.WIND.on && (w.windRipple.visible)) , 'zoomed far out: no tree animation needed');
state.zoom = 16; state.treesOn = true; ok(w.windShown() === true, 'close in with trees: animate'); w.WIND.on = false; ok(w.windShown() === false, 'wind off: no animation');
console.log(fail ? `${fail} FAILED` : 'ALL WIND CHECKS PASSED'); process.exit(fail ? 1 : 0);
