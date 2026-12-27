// MapLibre 6 ships only as a module; the viewer still expects the global it had before.
import * as maplibregl from '../vendor/maplibre-gl/maplibre-gl.mjs';
window.maplibregl = maplibregl;
