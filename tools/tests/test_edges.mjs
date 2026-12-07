// Edge handling: padBoundsM, the draw/camera boxes, and the heightfield gap fill (extracted from viewer.js and run on a sample).
import fs from 'fs';
import { areaBounds, padBoundsM, inBounds } from '../../js/viewer_utils.js';
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };
const src = fs.readFileSync(new URL('../../js/viewer.js', import.meta.url).pathname, 'utf8');
const num = name => Number(new RegExp(`const ${name} = ([0-9.]+)`).exec(src)[1]);
const centre = [-3.5806115, 56.562696], half = [1900, 1000], FOG = num('FOG_WIDTH_M');
const area = areaBounds(centre, half), pad = Math.min(FOG, 240) + 15, draw = padBoundsM(area, pad);
// metres per degree at this latitude
const mLon = 111320 * Math.cos(centre[1] * Math.PI / 180), mLat = 110574;
const growE = (draw[2] - area[2]) * mLon, growN = (draw[3] - area[3]) * mLat;
ok(Math.abs(growE - pad) < 0.01 && Math.abs(growN - pad) < 0.01, `padBoundsM grows by ${growE.toFixed(2)} / ${growN.toFixed(2)} not ${pad}`);
ok(inBounds([area[0] - 100 / mLon, centre[1]], draw) && !inBounds([area[0] - 300 / mLon, centre[1]], draw), 'a point 100 m outside is drawn, 300 m is not');
ok(pad >= FOG - 1e-9 || FOG > 240, 'the draw strip is at least as wide as the mist ramp');
console.log(`mist ramp ${FOG} m, drawn strip ${pad} m, tree-cap ratio ${(((half[0] + pad) * (half[1] + pad)) / (half[0] * half[1])).toFixed(2)}x`);
// the hard camera box is gone and the soft clamp is present
ok(!/maxBounds\s*:/.test(src.replace(/\/\/.*$/gm, '')), 'maxBounds still set'); ok(/const CAMERA_BOX = padBoundsM\(AREA, CAMERA_PAD_M\)/.test(src), 'camera box'); ok(src.includes("map.easeTo({ center: [lon, lat]"), 'centre clamp');
// every data filter uses the drawn area
ok(src.includes('bboxesOverlap(geomBBox(f.geometry), DRAW_AREA)'), 'data filter'); ok(/generateTrees\(forests, DRAW_AREA/.test(src), 'trees'); ok(/buildWater\(waterFeatures, \{ frame, box: DRAW_AREA/.test(src), 'water');
ok(/clipGeometryToBox\(f\.geometry, DRAW_AREA\)/.test(src), 'buildings'); ok(/mercX\(DRAW_AREA\[0\]\)/.test(src), 'heightfield');
// heightfield gap fill: take the block out of viewer.js and run it
const a = src.indexOf('      let sum = 0; for (let i = 0; i < data.length; i++) if (data[i] !== -32768) sum += data[i];');
const b = src.indexOf('      const missingPct');
const block = src.slice(a, b);
const nx = 12, ny = 6, NO = -32768, data = new Int16Array(nx * ny).fill(NO);
for (let y = 0; y < ny; y++) for (let x = 3; x < 9; x++) data[y * nx + x] = 100 + x * 10 + y;   // data only in the middle columns
const valid = data.filter(v => v !== NO).length;
new Function('data', 'nx', 'ny', 'valid', 'NO', block.replaceAll('-32768', 'NO'))(data, nx, ny, valid, NO);
ok(![...data].includes(NO), 'gaps remain after fill');
ok(data[0] === data[3] || Math.abs(data[0] - data[3]) <= 10, `left edge ${data[0]} should continue the terrain next to it (${data[3]}), not a flat mean`);
ok(Math.abs(data[11] - data[8]) <= 10, 'right edge continues');
console.log('gap fill, row 0:', [...data.slice(0, nx)].join(' '));
console.log(fail ? `${fail} FAILED` : 'ALL EDGE CHECKS PASSED'); process.exit(fail ? 1 : 0);
