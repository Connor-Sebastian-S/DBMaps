# Checks

Run from the project root. `test_farm_life`, `test_field_textures` and `validate_glb` need `npm i three gltf-validator` (dev only; nothing here ships to the browser).

| script | what it checks |
|---|---|
| `test_farm_rules.mjs` | era tables: every model exists, no anachronisms (combine < 1950, Angus < 1840, wrapped bales < 1980 …), prints a year-by-year timeline |
| `test_field_textures.mjs` | texture manager: draws each look once, prewarm fills all seasons, fallback is counted |
| `test_farm_life.mjs` | runs the real farm block of `viewer.js` under Three.js with the real GLBs: eras, feet on terrain, pivots, wheel direction, animals stay in their fields, props on terrain |
| `validate_glb.mjs` | Khronos glTF validator on every file in `models/farm/` |

Models are generated: `python3 tools/farm_models/build.py` (numpy + scipy). `preview.py` renders GLBs to PNG, optionally with test pivot rotations.
