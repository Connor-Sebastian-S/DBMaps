# Field + farm-life update

**js/fields.js** (rewritten drawing code, same looks)
- Row-planted looks (seedlings, leafy, stubble) now tile seamlessly: whole number of plants per closed row, one pass, rows staggered.
- Coverage calibrated to the previous output on axis-aligned rows; diagonal rows are no longer ~30% denser. Cereal seedling drills read as lines.
- ~2.6x faster generation. New `createFieldTextureManager` (ensure / prewarm / onMissing, with counters).

**js/viewer.js**
- Field images for the opening season exist before the first tile is built; other seasons are prewarmed in idle time; `applySeason()` guarantees them before switching. `styleimagemissing` is a counted fallback only (`__viewer.fieldTextures.stats.fallbackHits` should stay 0).
- Farm-life section rewritten around `js/farm-rules.js`: era segments, tilt to terrain, correct pivots/wheel direction/reels, instanced props, a missing model file no longer disables the whole layer.

**js/farm-rules.js** (new): what appears when. Tested by `tools/tests`.

**models/farm/** (41 GLBs, regenerated): `python3 tools/farm_models/build.py`. Pivots now sit at the joints; feet on Y=0; explicit non-metallic material.

## Period-aware crops
- **fields.js**: two eras of looks, split at `FIELD_ERA_CUT` (1760). Before it: oats and bere on rig-and-furrow ridges (`rigOats`, `rigBere`, `rigPlough`, with the crop drawn on the crests only) and rough `outfield` grazing; potatoes become oats and turnips become fallow. Per-feature overrides: `crop_early` (what it grew before the cut) and `crop_era: fixed` (one look throughout).
- **viewer.js**: field colour/pattern expressions read the early or improved property; crossing the cut swaps them (one source reload). The farm-life builder gives each field an era identity, so sowers/sickles/oxen appear on a field that is oats before 1760 and pickers/hoers/clamps only after.
- Tests: `tools/tests/test_field_eras.mjs`.

## Edges and camera
- Cause of the plain strip: the mist fades in over `FOG_WIDTH_M` (230 m) beyond the area edge, but the grass texture polygon, data filters, trees, water, buildings, heights and night overlay all stopped exactly at the edge, so base colours showed through the thin mist. The strip's width came from the mist, which is why it never changed with `AREA_HALF_M`.
- Everything now extends to `DRAW_AREA` (area + mist ramp). Tree cap scales with it so inner woods are not thinned. Height-data gaps continue the nearest terrain instead of a flat mean.
- `maxBounds` removed (it boxed in the whole view, blocking zoom/tilt/rotate near edges). The camera *centre* may go `CAMERA_PAD_M` (200 m) past the edge and eases back if released further out.
- Tests: `tools/tests/test_edges.mjs`.

## Crop rotation
- fields.js: from the Improvement (FIELD_ERA_CUT 1760) to ROTATION_TO (1945) arable fields cycle through a six-year Scottish course (roots/potatoes, grain, hay, two years' grazing, oats), anchored so each field shows its *authored* crop in 1945 and after. Opt out per feature with `crop_rotation: none`, or give a cycle: `crop_rotation: roots,barley,hay,pasture`.
- viewer.js: what a field shows is per-feature **state** (setFeatureState, `promoteId: '_fid'`), so a new year repaints instead of rebuilding tiles. One texture layer per look; the base colour reads the state too.
- Farm life: workers, machines, stock and props belong to a crop and appear only in the years (and seasons) the field is in it. Worker budget raised (hidden actors cost nothing).

## Water banks
- `buildBankLines` (viewer_utils.js) builds banks from the water polygons' outlines minus edges that have other water on the far side in the same years, written to a `banks` source. Handles added polygons, duplicate outlines, overlaps and sub-metre gaps (`probe`, 1.2 m). Verified against the union boundary for your base.geojson: no bank inside the river, no shoreline without one.

## Curved rig-and-furrow
- rig.js builds parallel reverse-S ridge lines per early-era arable field; drawn as `rig-furrow`, `rig-crest`, `rig-crop` line layers only before the era cut. Early looks (rigOats, rigBere, rigPlough) are now plain worked soil under the lines.

## Walking
- Models carry two gait poses as glTF morph targets (sparse, so +0.2 MB in total). Animals, and the horses/oxen/ploughman inside every team and cart, walk at a cadence tied to distance travelled (no foot-sliding). Regenerate with `python3 tools/farm_models/build.py`.

## Wind
- One wind (direction wanders, strength by season, gusts) in `Uni.uWind`: trees bend like cantilevers with travelling gusts, smoke and mist drift downwind, and a terrain-hugging gust overlay ripples over crops that are growing in the year shown. Settings: "Wind" checkbox and "Wind strength" slider. Repaint only runs while something visible is moving.

## Date confidence (roads, buildings and every other dated feature)
Two optional properties, `from_conf` and `to_conf`: **1 = confirmed**, **2 = approximate**, **3 = conjectural**. A single `date_conf` covers both when the specific ones are absent. Words work too (`confirmed`, `approx`, `conjectural`...). Empty means *not recorded*, which is deliberately not the same as confirmed.
- Visitors: dates read "c. 1809" (approximate) or "possibly 1823" (conjectural); confirmed and unrecorded show the bare year.
- Curators: the popup shows the confidence beside each year, warns when a date exists with no confidence recorded, and flags conjectural dates. The "Mark uncertain dates" setting tints roads and buildings on the map (amber = approximate, purple = conjectural; the least certain of a feature's real dates). Off by default.
- `tools/add_date_confidence.py in.geojson out.geojson [--default N] [--kinds road,rail]` adds the empty columns so they appear in QGIS. In your base.geojson: 1,488 roads have a start year, only 8 have an end year.
- Tests: `tools/tests/test_date_confidence.mjs`.
