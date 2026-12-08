// Water banks: a bank only where water meets land, even when polygons are added, duplicated, overlapped or nearly touch.
import fs from 'fs';
import { buildBankLines } from '../../js/viewer_utils.js';
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };
const LON0 = -3.58, LAT0 = 56.56, KX = 111320 * Math.cos(LAT0 * Math.PI / 180), KY = 110574;
const ll = (x, y) => [LON0 + x / KX, LAT0 + y / KY];
const rect = (x0, y0, x1, y1, props = {}) => ({ type: 'Feature', properties: { cls: 'river', _from: -99999, _to: 99999, _bank_hard_from: 99999, ...props },
  geometry: { type: 'Polygon', coordinates: [[ll(x0, y0), ll(x1, y0), ll(x1, y1), ll(x0, y1), ll(x0, y0)]] } });
const lenM = f => { let t = 0; const c = f.geometry.coordinates; for (let i = 1; i < c.length; i++) t += Math.hypot((c[i][0] - c[i - 1][0]) * KX, (c[i][1] - c[i - 1][1]) * KY); return t; };
// total length of bank that exists in `year`; identical overlapping lines are counted by sampling unique 1 m cells
const bankLen = (feats, year) => {
  const cells = new Set(); let raw = 0;
  for (const f of buildBankLines(feats)) {
    if (!(f.properties._from <= year && year <= f.properties._to)) continue;
    const c = f.geometry.coordinates;
    for (let i = 1; i < c.length; i++) { const ax = (c[i - 1][0] - LON0) * KX, ay = (c[i - 1][1] - LAT0) * KY, bx = (c[i][0] - LON0) * KX, by = (c[i][1] - LAT0) * KY, n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
      for (let k = 0; k < n; k++) cells.add(`${Math.round(ax + (bx - ax) * (k + .5) / n)},${Math.round(ay + (by - ay) * (k + .5) / n)}`); }
  }
  return cells.size;
};
const near = (a, b, tol = 0.06) => Math.abs(a - b) <= tol * b;
// 1. one polygon: its whole outline
ok(near(bankLen([rect(0, 0, 100, 50)], 2000), 300), `single polygon ${bankLen([rect(0, 0, 100, 50)], 2000)}`);
// 2. the same polygon twice (as in the real data): still has its bank
ok(near(bankLen([rect(0, 0, 100, 50), rect(0, 0, 100, 50)], 2000), 300), 'duplicate outlines must keep their bank');
// 3. two 100x50 polygons sharing a 50 m edge, always shown: the outline of the 200x50 whole (500 m), nothing down the middle
const pair = bankLen([rect(0, 0, 100, 50), rect(100, 0, 200, 50)], 2000); ok(near(pair, 500), `adjacent pair ${pair} (union outline 500, not 600)`);
// 4. the added polygon exists only 1800-1850: the shared edge has a bank outside those years only
const timed = [rect(0, 0, 100, 50), rect(100, 0, 200, 50, { _from: 1800, _to: 1850 })];
const before = bankLen(timed, 1790), during = bankLen(timed, 1820), after = bankLen(timed, 1900);
ok(near(before, 300) && near(during, 500) && near(after, 300), `timed: ${before} / ${during} / ${after} (expected 300 / 500 / 300)`);
ok(bankLen(timed, 1799) === before && bankLen(timed, 1800) === during && bankLen(timed, 1850) === during && bankLen(timed, 1851) === after, 'bank switches on the exact years');
// 5. an overlapping polygon: edges inside the other polygon have no bank (union is 150x50 = 400 m)
const over = bankLen([rect(0, 0, 100, 50), rect(50, 0, 150, 50)], 2000); ok(near(over, 400), `overlap ${over} (union outline 400)`);
// 6. a nearly-touching pair (0.97 m apart, as polygons 21 and 30 in the real data) is treated as meeting; a 6 m gap is not
const gap1 = bankLen([rect(0, 0, 100, 50), rect(100.97, 0, 200, 50)], 2000), gap6 = bankLen([rect(0, 0, 100, 50), rect(106, 0, 206, 50)], 2000);
ok(near(gap1, 500, 0.03), `0.97 m gap should be bridged (a 500 m outline, not 600): ${gap1}`); ok(near(gap6, 600, 0.05), `6 m gap keeps both banks: ${gap6}`);
// 7. holes get their bank (an island)
const island = { type: 'Feature', properties: { cls: 'lake', _from: -99999, _to: 99999, _bank_hard_from: 99999 }, geometry: { type: 'Polygon', coordinates: [
  [ll(0, 0), ll(200, 0), ll(200, 100), ll(0, 100), ll(0, 0)], [ll(80, 30), ll(80, 70), ll(120, 70), ll(120, 30), ll(80, 30)]] } };
ok(near(bankLen([island], 2000), 600 + 160), `island: ${bankLen([island], 2000)}`);
// 8. the real data, if it is in the project or given as argv[2]
const real = process.argv[2] || new URL('../../data/base.geojson', import.meta.url).pathname;
if (fs.existsSync(real)) {
  const d = JSON.parse(fs.readFileSync(real, 'utf8')); const y = v => (v == null || !Number.isFinite(Number(v))) ? null : Number(v);
  const water = d.features.filter(f => String(f.properties.kind).toLowerCase() === 'water').map(f => ({ ...f, properties: { ...f.properties, _from: y(f.properties.from_year) ?? -99999, _to: y(f.properties.to_year) ?? 99999, _bank_hard_from: 99999 } }));
  const t0 = performance.now(), n = buildBankLines(water).length; console.log(`real data: ${water.length} water polygons -> ${n} bank lines in ${(performance.now() - t0).toFixed(0)} ms`);
}
console.log(fail ? `${fail} FAILED` : 'ALL BANK CHECKS PASSED'); process.exit(fail ? 1 : 0);
