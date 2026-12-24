# Setting up a new area

Run every command from the project folder.

**Once per computer:** `pip install shapely osm2geojson rasterio numpy pillow mercantile scipy trimesh`

1. **Copy the project**, then empty `data/` (keep `config.json` and `maps.json`), `tiles/`, `maps/`, `models/borders`, `models/railways`, `models/road_bridges`, `events/`, `comparisons/`, `tours/` and `soundscapes/`.
2. **Define the area** in `data/config.json`: `AREA_CENTRE` is [longitude, latitude], `AREA_HALF_M` is half the width and height in metres. Also change `TEXT` and `LOCATION`. Check with `python tools/setup_region.py info`.
3. **Get LiDAR** GeoTIFFs: terrain (DTM) into `lidar/dtm`, surface (DSM) into `lidar/dsm`. In Scotland, use the Scottish Remote Sensing Portal.
4. **Terrain tiles:** `python tools/setup_region.py terrain` (optional: draw `data/map_boundary.geojson` first to shape the edge).
5. **Modern data:** `python tools/setup_region.py base buildings heights roads woods`
6. **Edit in QGIS:** dates and extra buildings, roads and woods. Draw `data/borders.geojson` (hedges, walls, fences) and `data/fields.geojson`. Create `data/roads_areas.geojson` (road and rail outlines).
7. **Historic maps:** list the layers in `data/maps.json`, check each provider's terms, then `python tools/setup_region.py maps`.
8. **Build models:** `python tools/setup_region.py meshes`
9. **Add content:** `data/events.json`, photographs, tours and sounds.
10. **Check and view:** `python tools/setup_region.py check`, then `python -m http.server` and open http://localhost:8000

Add `--dry-run` to any step to see what it would run.

## Still specific to Dunkeld

* The train types and their years are listed in `js/viewer.js` (search for `models/trains`).
* `data/forest4.geojson` is used instead of `forests.geojson` if it exists.

## tools/extras

Testing and one-off scripts that new areas don't need. They expect files in the current folder.
