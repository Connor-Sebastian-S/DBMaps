# Checks

Run from the project root (`node tools/tests/<name>.mjs`). Those marked * need `npm i three gltf-validator` (dev only; nothing here ships to the browser).

| script | what it checks |
|---|---|
| `test_farm_rules.mjs` | era tables: every model exists, no anachronisms, prints a timeline |
| `test_field_textures.mjs` | texture manager: each look drawn once, prewarm fills every season, fallback is counted |
| `test_field_eras.mjs` * | era mapping and crop rotation, and what the farm-life builder does with them |
| `test_farm_life.mjs` * | real farm block of `viewer.js` under Three.js with the real GLBs: eras, grounding, pivots, wheels |
| `test_walk.mjs` * | gait weights stay in range, cadence matches distance/stride, standing animals do not walk |
| `test_morph_targets.mjs` * | morph targets load in Three.js and swing the legs both ways |
| `test_wind.mjs` * | wind model (bounded, smooth, seasonal, switch-off) and the crop-ripple mask and grid |
| `test_banks.mjs [base.geojson]` | water banks: duplicates, adjacent/overlapping/timed polygons, near-misses; times your data if given |
| `test_rig.mjs` | curved ridge geometry: inside the field, S-shaped, evenly spaced, avoids holes |
| `test_date_confidence.mjs` | confidence flags: numbers/words/aliases, wording ("c. 1809"), and that the viewer carries them onto roads/buildings without per-year reloads |
| `test_edges.mjs` | drawn strip beyond the area edge, camera box, heightfield gap fill |
| `validate_glb.mjs` * | Khronos glTF validator over `models/farm/` |

Models are generated: `python3 tools/farm_models/build.py` (numpy + scipy). `preview.py` renders GLBs to PNG.
