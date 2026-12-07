// node tools/test_farm_rules.mjs : sanity checks on the era tables (no browser needed)
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
import * as R from '../../js/farm-rules.js';
const here = path.dirname(fileURLToPath(import.meta.url)); let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };
// 1. every referenced model exists on disk
for (const [k, f] of Object.entries(R.FARM_MODEL_FILES)) ok(fs.existsSync(path.join(here, '../../models/farm', f)), `missing model ${k} -> ${f}`);
// 2. every segment/rule model key is declared
const keys = new Set(Object.keys(R.FARM_MODEL_FILES));
for (const r of [...R.WORKER_RULES, ...R.MACHINE_RULES]) for (const s of r.segments) ok(keys.has(s.model), `unknown model ${s.model} in ${r.id}`);
for (const p of R.PROP_RULES) ok(keys.has(p.model), `unknown prop ${p.model}`);
for (const r of [0, 0.3, 0.7, 0.99]) for (const s of [...R.cattleSegments(r, r), ...R.sheepSegments(r), ...R.horseSegments(r)]) ok(keys.has(s.model), `unknown ${s.model}`);
// 3. segments are ordered and non-overlapping inside one rule that is supposed to be a succession
for (const [name, segs] of [['cattle', R.cattleSegments(0.8, 0.9)], ['cattle2', R.cattleSegments(0.3, 0.1)], ['sheep', R.sheepSegments(0.2)], ['horse', R.horseSegments(0.1)], ['shepherd', R.SHEPHERD_SEGMENTS]])
  for (let i = 1; i < segs.length; i++) ok(segs[i].from > segs[i - 1].to, `${name}: segments ${i - 1}/${i} overlap or are out of order`);
// 4. anachronism guards
const firstYear = id => Math.min(...(R.MACHINE_RULES.find(m => m.id === id)?.segments ?? R.WORKER_RULES.find(w => w.id === id).segments).map(s => s.from));
ok(firstYear('combine') >= 1950, 'combine too early'); ok(firstYear('tractor') >= 1917, 'tractor too early');
ok(firstYear('horseReaper') >= 1826, 'reaper before Bell'); ok(firstYear('horseBinder') >= 1870, 'binder too early');
ok(firstYear('picker') >= 1700 && firstYear('hoer') >= 1700, 'root work before roots in fields');
ok(R.cattleSegments(0.99, 0.99).find(s => s.model === 'angus').from >= 1840, 'angus too early');
ok(Math.min(...R.PROP_RULES.filter(p => p.id.startsWith('bale')).map(p => p.from)) >= 1940, 'baling before 1940');
ok(R.PROP_RULES.find(p => p.id === 'baleWrapped').from >= 1980, 'plastic wrap before 1980');
ok(R.activeAt({ from: 1900, to: 1950, seasons: ['summer'] }, 1920, 'summer') && !R.activeAt({ from: 1900, to: 1950, seasons: ['summer'] }, 1920, 'winter'), 'activeAt');
// 5. print an era timeline
const years = [1250, 1500, 1700, 1760, 1820, 1860, 1900, 1930, 1950, 1975, 2000, 2020];
console.log('year   workers                                     machines                         props');
for (const y of years) {
  const w = R.WORKER_RULES.filter(r => r.segments.some(s => s.from <= y && y <= s.to)).map(r => r.segments.find(s => s.from <= y && y <= s.to).model);
  const m = R.MACHINE_RULES.filter(r => r.segments.some(s => s.from <= y && y <= s.to)).map(r => r.segments.find(s => s.from <= y && y <= s.to).model);
  const p = R.PROP_RULES.filter(r => r.from <= y && y <= r.to).map(r => r.id);
  console.log(String(y).padEnd(6), w.join(',').padEnd(44), m.join(',').padEnd(60), p.join(','));
}
console.log(fail ? `${fail} FAILED` : 'all checks passed'); process.exit(fail ? 1 : 0);
