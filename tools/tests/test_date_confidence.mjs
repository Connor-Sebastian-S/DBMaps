import { normaliseConfidence, dateConfidence, confidenceProps, yearText, dateRangeText, CONF_LABEL } from '../../js/viewer_utils.js';
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };
// numbers, strings, words
for (const [v, e] of [[1, 1], [2, 2], [3, 3], ['1', 1], ['2', 2], ['3', 3], [' 3 ', 3], ['confirmed', 1], ['Approximate', 2], ['approx.', 2], ['circa', 2], ['c', 2], ['Conjectural', 3], ['uncertain', 3],
  [0, 0], [4, 0], ['', 0], [null, 0], [undefined, 0], ['banana', 0], [2.5, 0]]) ok(normaliseConfidence(v) === e, `normaliseConfidence(${JSON.stringify(v)}) = ${normaliseConfidence(v)}, expected ${e}`);
// separate fields, the shared field, aliases, and precedence
ok(JSON.stringify(dateConfidence({ from_conf: 1, to_conf: 3 })) === '{"from":1,"to":3}', 'separate');
ok(JSON.stringify(dateConfidence({ date_conf: 2 })) === '{"from":2,"to":2}', 'shared applies to both');
ok(JSON.stringify(dateConfidence({ date_conf: 2, to_conf: 3 })) === '{"from":2,"to":3}', 'specific beats shared');
ok(JSON.stringify(dateConfidence({ from_certainty: 'approximate' })) === '{"from":2,"to":0}', 'alias');
ok(JSON.stringify(dateConfidence({})) === '{"from":0,"to":0}', 'unrecorded is 0, not confirmed');
// the map property only counts dates the feature really has
ok(confidenceProps({ from_conf: 1, to_conf: 3 }, true, false)._conf === 1, 'a conjectural end date does not count when there is no end date');
ok(confidenceProps({ from_conf: 2, to_conf: 3 }, true, true)._conf === 3, 'worst of the two');
ok(confidenceProps({}, true, true)._conf === 0, 'nothing recorded');
// wording
ok(yearText(1809, 1) === '1809' && yearText(1809, 0) === '1809' && yearText(1809, 2) === 'c. 1809' && yearText(1809, 3) === 'possibly 1809', 'year wording');
ok(dateRangeText(1750, 1823, 1, 2) === '1750 \u2013 c. 1823', dateRangeText(1750, 1823, 1, 2));
ok(dateRangeText(null, 1805, 0, 3) === 'Until possibly 1805', dateRangeText(null, 1805, 0, 3));
ok(dateRangeText(1809, null, 2, 0) === 'c. 1809 \u2013 present', dateRangeText(1809, null, 2, 0));
ok(dateRangeText(null, null) === 'Throughout the timeline', 'undated');
ok(dateRangeText(1850, 1850, 2, 2) === 'c. 1850', 'single year'); ok(dateRangeText(1850, 1850, 1, 3) === '1850 \u2013 possibly 1850', 'same year, different confidence');
ok(Object.values(CONF_LABEL).join() === 'confirmed,approximate,conjectural', 'labels');
// ---- wiring in viewer.js (it needs a map, so check the hooks in the source) and the helper script's output
import fs from 'fs';
const src = fs.readFileSync(new URL('../../js/viewer.js', import.meta.url).pathname, 'utf8'), html = fs.readFileSync(new URL('../../index.html', import.meta.url).pathname, 'utf8');
ok(/\.\.\.confidenceProps\(p, from != null, to != null\)/.test(src), 'roads carry _conf');
ok(/\.\.\.confidenceProps\(f\.properties \|\| \{\}, toYear\(f\.properties\?\.from_year\) != null, toYear\(f\.properties\?\.to_year\) != null\)/.test(src), 'buildings carry _conf');
ok(/setConfFilters\('roads', y\)/.test(src) && /setConfFilters\('buildings', y\)/.test(src), 'overlay filters follow the roads/buildings change-points (no per-year reloads)');
ok(!/setConfFilters/.test(src.slice(src.indexOf('function onYearChange'), src.indexOf('function onYearChange') + 2500)), 'overlay filters are not set on every year change');
ok(/\.\.\.CONF_LAYERS,/.test(src) && /id="confVis"/.test(html) && /\$\('confVis'\)\.addEventListener/.test(src), 'layers, checkbox and handler exist');
ok(/'Start year is conjectural'/.test(src) && /confidence not recorded/.test(src) && /dateRangeText\(toYear\(p\.from_year\)/.test(src), 'popup wording and curator flags');
ok(!/id: 'conf-[^']*'[^}]*visibility: 'visible'/.test(src), 'overlay starts hidden');
console.log(fail ? `${fail} FAILED` : 'ALL DATE-CONFIDENCE CHECKS PASSED'); process.exit(fail ? 1 : 0);
