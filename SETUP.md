# Setting up a new region

Run every command from the project folder. Add `--dry-run` to any `setup_region.py` step to see what it would run.

## Checklist

1. Install the tools
2. Copy the project and clear out the old region
3. Define the area
4. Build the terrain
5. Download the modern map data
6. Landscape: water, green space, urban ground, fields
7. Roads, rail and tracks
8. Buildings
9. Woodland
10. Borders
11. Build the 3D meshes
12. Historic maps
13. Events and other content
14. Check and view

## Where the data lives

| File in `data/` | Shapes | Comes from | Used for |
|---|---|---|---|
| `base.geojson` | mixed | OSM and OHM download | water, woods, green space, urban ground |
| `fields.geojson` | polygons | drawn by you | fields, crops, livestock |
| `roads.geojson` | **lines** | built from `base.geojson` | trains; the master copy of roads and tracks |
| `roads_areas.geojson` | **polygons** | buffered in QGIS from `roads.geojson` | road, track and rail surfaces, road centrelines, lamps, meshes |
| `buildings_master.geojson` | polygons | OSM, OHM, your tracing | buildings |
| `forests.geojson` | polygons | built from `base.geojson` | trees |
| `borders.geojson` | **lines** | drawn by you | hedges, walls, fences |
| `*_models.geojson` | points | mesh builders | where each 3D model goes (don't edit) |

## Dates (all layers)

* `from_year` is the first year shown. Empty means "always", except for buildings, which count as modern.
* `to_year` is the last year shown. Empty means it's still there.
* `date_conf` is optional: `2` shows as "c. 1809", `3` as "possibly 1809". Use `from_conf` or `to_conf` to set one end only.

**OSM rarely has dates.** Undated roads, railways, woods and green space are given 2000 as a placeholder, and undated buildings also appear as modern. Until you date them, earlier years will look nearly empty. OSM water with no date shows in every year.

## 1. Install the tools

    pip install shapely osm2geojson rasterio numpy pillow mercantile scipy trimesh

You also need QGIS.

## 2. Copy the project and clear the old region

Delete the contents of `tiles/`, `maps/`, `models/borders/`, `models/railways/`, `models/road_bridges/`, `events/`, `comparisons/`, `tours/` and `soundscapes/`. Keep copies of the JSON files to use as templates.

In `data/`, keep `config.json` and `maps.json` and delete everything else. This includes `ohm_buildings.geojson` (a download cache) and `buildings_master.geojson.seen.json` (the list of deleted buildings).

## 3. Define the area

In `data/config.json`:

* `AREA_CENTRE` is `[longitude, latitude]`.
* `AREA_HALF_M` is half the width and half the height, in metres.
* `TEXT` holds the page and loading screen titles.
* `LOCATION.fallback` is `[latitude, longitude]` (the other way round).

Check the download box with `python tools/setup_region.py info`. It extends 1,500 m beyond your area; change that with `--margin`.

## 4. Terrain

1. Put LiDAR terrain (DTM) GeoTIFFs in `lidar/dtm/` and surface (DSM) GeoTIFFs in `lidar/dsm/`. In Scotland, use the Scottish Remote Sensing Portal.
2. Optionally draw `data/map_boundary.geojson`, a polygon where the land should fade away.
3. Run `python tools/setup_region.py terrain`.

Gaps are filled from the lower-detail AWS terrain tiles.

## 5. Download the modern map data

    python tools/setup_region.py base

This creates `base.geojson`. It is skipped if the file already exists.

## 6. Landscape

Edit these in QGIS. `kind` decides what a feature is.

| `kind` in `base.geojson` | What it is | Useful extra fields |
|---|---|---|
| `water` | rivers and lochs as polygons | `bank_hard_year` (stone embankment from this year) |
| `waterway` | streams as lines | `cls` |
| `wood` | source for the woodland step | `leaf_type` |
| `green` | parks, churchyards, farmland | `cls` |
| `urban` | yards and town ground, drawn by you | `hard_surface_year` |

To show a river or park changing shape, copy the polygon, redraw it and date both versions.

**Fields** go in `fields.geojson` only (field features in `base.geojson` are ignored). All properties are optional:

* `crop`: `plough`, `barley`, `oats`, `potatoes`, `turnips`, `pasture`, `hay`, `fallow` or `arable`. Left empty, one is chosen for you.
* `row_bearing`: compass direction of the furrows, in degrees.
* `livestock`: `cattle`, `sheep`, `mixed` or `none`.

## 7. Roads, rail and tracks

**There are two road files and they must match.** `roads.geojson` holds lines, which the trains run on. `roads_areas.geojson` holds polygons, which are what you see. Treat the lines as the master: edit them, then remake the polygons.

### 7a. Make and edit the lines

    python tools/setup_region.py roads

Running it again only adds new features, so your edits are kept.

| Field | Values and effect |
|---|---|
| `kind` | `road`, `rail` or `path` |
| `cls` | `major`, `minor` or `track` |
| `from_year`, `to_year` | when it exists |
| `cobble_year` | default 1820 (major), 1870 (minor) |
| `tarmac_year` | default 1935 (major), 1955 (minor) |
| `pavement` | `no` removes pavements |
| `pavement_gravel_year`, `pavement_hard_year` | override when pavements are surfaced |
| `bridge`, `tunnel` | `yes` |

* Footpaths and bridleways arrive as `cls = track`, so carts will use them. Set `kind = path` for walkers only.
* Rail lines must join end to end, or trains can't follow them.
* Make each bridge its own feature: split the line at both ends and set `bridge = yes`. If features have an `id`, give each piece a unique one.

### 7b. Make the polygons in QGIS

1. Reproject `roads.geojson` to a CRS measured in metres (British National Grid, EPSG:27700, in Britain).
2. Run **Processing Toolbox > Buffer**.
3. For **Distance**, use a data-defined expression. This is half the finished width:

       CASE WHEN "kind" = 'rail' THEN 2
            WHEN "cls" = 'major' THEN 3.5
            WHEN "cls" = 'minor' THEN 2.5
            ELSE 1.5 END

4. Set **End cap style** to **Flat** and leave **Dissolve result** unticked.
5. Export as GeoJSON in EPSG:4326 to `data/roads_areas.geojson`.

Flat ends matter, because the mesh builder can't read rounded ones. Keeping features separate preserves their dates. Split any closed loop first, as polygons with holes are skipped.

The road widths above match the viewer's own fallback widths. The rail width is a suggestion.

### Street lamps (optional)

Add to the road lines before buffering: `lamps` (`both`, `left`, `right`, `alternate` or `yes`), `lamps_from_year`, `lamps_to_year`, `lamp_type` (`victorian`, `midcentury`, `modern`, `modern_residential`), `lamp_spacing` (metres, at least 5) and `lamp_offset`.

## 8. Buildings

    python tools/setup_region.py buildings heights

This merges OSM and, where it has any, OHM into `buildings_master.geojson`, then measures heights from the LiDAR.

* Run it once **before** deleting any buildings, so deletions are remembered.
* Re-running never changes buildings already in the file.
* Set `manual = true` on buildings you trace yourself.
* Other useful fields: `h` (height in metres), `date_src`, `notes`, and `model`, `model_rot`, `model_scale`, `model_dz` for a custom 3D model.

## 9. Woodland

    python tools/setup_region.py woods

Edit `forests.geojson`: `tree_type` (`conifer`, `broadleaf`, `mixed`), `density` (trees per hectare, default 80), `tree_h` (metres) and dates. Delete any old `forest4.geojson`, because the viewer picks it first.

## 10. Borders

Draw lines in `borders.geojson`:

* `kind`: `hedge`, `bush`, `wall` or `fence`
* `height` and `width` in metres (optional)
* `from_year`, `to_year`
* `trees`: tick to plant trees along the line

## 11. Build the 3D meshes

    python tools/setup_region.py meshes

| Input | Selected features | Models | Manifest |
|---|---|---|---|
| `borders.geojson` | every line | `models/borders/` | `border_models.geojson` |
| `roads_areas.geojson` | `kind = rail` (with bridge structure if `bridge = yes`) | `models/railways/` | `railway_models.geojson` |
| `roads_areas.geojson` | roads and tracks with `bridge = yes` | `models/road_bridges/` | `road_bridge_models.geojson` |

A bridge deck is as wide as its polygon. Rails and sleepers keep standard sizes. Ordinary roads need no mesh, as they are drawn flat on the terrain. Pier size and spacing are options on `tools/build_transport_meshes.py` (see `--help`).

## 12. Historic maps

List each layer in `data/maps.json`:

    {
      "maps": [
        {
          "name": "Six-inch, 1860s",
          "tiles": "https://example.org/tiles/{z}/{x}/{y}.png",
          "from_year": 1860,
          "to_year": 1899,
          "attribution": "Map: name of the provider"
        }
      ]
    }

`tiles`, `from_year` and `to_year` are all required. To save local copies, run `python tools/setup_region.py maps`.

**Check the licence first.** The download script notes that National Library of Scotland tile access is for personal use, so ask before using it in a public display.

## 13. Events and other content

* `data/events.json`: `title`, `from_year`, `text`, and optionally `to_year`, `lon`, `lat`, `zoom`, `image`, `image_caption`, `folder` (a reconstruction in `events/`).
* Photographs (`comparisons/images.json`), tours (`tours/`) and sounds (`soundscapes/`): adapt the copies you kept.
* In `data/config.json`, set `PERIODS`, `TIMELINE.firstYear` and the panel options.

## 14. Check and view

    python tools/setup_region.py check
    python -m http.server

`check` looks for duplicate buildings. Then open http://localhost:8000. Add `?mode=curator` to see the curator tools.

## When you change something later

| You changed | Then redo |
|---|---|
| `roads.geojson` | the QGIS buffer (7b), then `meshes` |
| `borders.geojson` | `meshes` |
| the area | `terrain`, `base`, `buildings`, `heights`, `roads`, `woods`, `maps` |
| dates on buildings, fields or woods | just refresh the page |

Before a bigger area will pick up new OSM data, rename `base.geojson` so it downloads again.

## Still written for Dunkeld or Britain

* Train types and years are listed in `js/viewer.js` (search for `models/trains`).
* Road surface years, vehicles, clothing (`js/people.js`) and crops follow British, mostly Scottish, history.
* The LiDAR height step was written for British National Grid files. Test it carefully elsewhere.
