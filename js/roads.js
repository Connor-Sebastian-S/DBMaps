// Viewer build: v22 automatic event surface placement + v21 warm window lighting.
import * as THREE from 'three';
import { areaBounds, padBounds, padBoundsM, buildBankLines, dateConfidence, confidenceProps, dateRangeText, CONF_LABEL, inBounds, centroid, generateTrees, localiseTrees, packTreeChunk,
         buildTreeMeshes, buildWater, makeWaterTest, makeCorridors, makeBuildingClearance, combineClearances, transportClass,
         planMist, riverPaths, planBoats, boatState, buildBirdMesh, planBirds, tolerantHeight,
         makeFrame, Heightfield, terrariumM, mercX, mercY,
         geomBBox, bboxesOverlap, clipGeometryToBox, mulberry32 } from './viewer_utils.js';
import * as FR from './farm-rules.js';
import { buildRigLines } from './rig.js';
import { FIELD_CROPS, FIELD_SEASONS, FIELD_DIRECTIONS, FIELD_ERA_CUT, fieldEraAt, fieldCropAt, fieldLooksOf, fieldRuleCropsOf, pickFieldLook, fieldKeysOf, fieldBaseColour, createFieldTextureManager } from './fields.js';

import { $, tick } from './settings.js';
// ---- Road centrelines derived from roads_areas.geojson ---------------------------------------------------------------
// roads_areas.geojson is the only road file that needs editing: every road polygon is traced into a centreline here
// (the chordal axis of a Delaunay triangulation of its outline), and those lines drive road markings, ruts, wear,
// tree clearance and traffic. Set ROAD_LINES_FROM_AREAS = false to go back to the lines in roads.geojson.
const ROAD_LINES_FROM_AREAS = true;
const CENTRELINE_CACHE_VERSION = 'v1';
// ---- centreline extraction from thin road polygons (chordal axis of a Delaunay triangulation of the outline)
function centrelinesFromPolygon(rings, opts = {}) {
  // rings: [[ [x,y], ... ] ...] in local metres; first = outer ring, others = holes (closed or open)
  const clean = rings.map(r => { const o = r.slice(); if (o.length > 1 && o[0][0] === o[o.length - 1][0] && o[0][1] === o[o.length - 1][1]) o.pop(); return o; })
    .filter(r => r.length >= 3);
  if (!clean.length) return [];
  let A = 0, P = 0;
  clean.forEach((r, ri) => {
    let a = 0;
    for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; P += Math.hypot(q[0] - p[0], q[1] - p[1]); }
    A += ri === 0 ? Math.abs(a) / 2 : -Math.abs(a) / 2;
  });
  const width = Math.max(0.3, 2 * A / Math.max(P, 1e-6));
  const step = Math.min(1.5, Math.max(0.5, width / 3));
  // densify the outline; remember each ring's point order so boundary edges are known
  const xs = [], ys = [], next = [], prev = [];
  for (const r of clean) {
    const first = xs.length;
    for (let i = 0; i < r.length; i++) {
      const p = r[i], q = r[(i + 1) % r.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / step));
      for (let k = 0; k < n; k++) { xs.push(p[0] + (q[0] - p[0]) * k / n); ys.push(p[1] + (q[1] - p[1]) * k / n); }
    }
    const last = xs.length;
    for (let i = first; i < last; i++) { next[i] = i + 1 < last ? i + 1 : first; prev[i] = i > first ? i - 1 : last - 1; }
  }
  const N = xs.length;
  if (N < 4) return [];
  const coords = new Float64Array(N * 2);
  for (let i = 0; i < N; i++) { coords[2 * i] = xs[i]; coords[2 * i + 1] = ys[i]; }
  let del;
  try { del = new Delaunator(coords); } catch (e) { return []; }
  const tri = del.triangles, half = del.halfedges, T = tri.length / 3;
  // point-in-polygon with y-buckets
  const edges = []; let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < N; i++) { edges.push([xs[i], ys[i], xs[next[i]], ys[next[i]]]); minY = Math.min(minY, ys[i]); maxY = Math.max(maxY, ys[i]); }
  const B = Math.max(1, Math.min(64, Math.floor(Math.sqrt(N)))), bh = (maxY - minY) / B || 1, buckets = Array.from({ length: B }, () => []);
  for (const e of edges) {
    const b0 = Math.max(0, Math.min(B - 1, Math.floor((Math.min(e[1], e[3]) - minY) / bh))), b1 = Math.max(0, Math.min(B - 1, Math.floor((Math.max(e[1], e[3]) - minY) / bh)));
    for (let b = b0; b <= b1; b++) buckets[b].push(e);
  }
  const inside = (px, py) => {
    const b = Math.max(0, Math.min(B - 1, Math.floor((py - minY) / bh)));
    let c = false;
    for (const e of buckets[b]) if ((e[1] > py) !== (e[3] > py) && px < (e[2] - e[0]) * (py - e[1]) / (e[3] - e[1]) + e[0]) c = !c;
    return c;
  };
  const triIn = new Uint8Array(T);
  for (let t = 0; t < T; t++) {
    const a = tri[3 * t], b = tri[3 * t + 1], c = tri[3 * t + 2];
    triIn[t] = inside((xs[a] + xs[b] + xs[c]) / 3, (ys[a] + ys[b] + ys[c]) / 3) ? 1 : 0;
  }
  const isBoundary = (a, b) => next[a] === b || next[b] === a;
  // nodes: internal edges (midpoints) + triangle centroids for terminals/junctions
  const nodeX = [], nodeY = [], adj = [], edgeNode = new Int32Array(tri.length).fill(-1);
  const addNode = (x, y) => { nodeX.push(x); nodeY.push(y); adj.push([]); return nodeX.length - 1; };
  const link = (i, j) => { const d = Math.hypot(nodeX[i] - nodeX[j], nodeY[i] - nodeY[j]); adj[i].push([j, d]); adj[j].push([i, d]); };
  const midNode = e => {
    const o = half[e], key = o >= 0 && o < e ? o : e;
    let id = edgeNode[key];
    if (id < 0) {
      const a = tri[e], b = tri[e % 3 === 2 ? e - 2 : e + 1];
      id = addNode((xs[a] + xs[b]) / 2, (ys[a] + ys[b]) / 2); edgeNode[key] = id;
    }
    return id;
  };
  for (let t = 0; t < T; t++) {
    if (!triIn[t]) continue;
    const internal = [];
    for (let k = 0; k < 3; k++) {
      const e = 3 * t + k, a = tri[e], b = tri[k === 2 ? 3 * t : e + 1], o = half[e];
      if (o >= 0 && triIn[(o / 3) | 0] && !isBoundary(a, b)) internal.push(e);
    }
    const cx = (xs[tri[3 * t]] + xs[tri[3 * t + 1]] + xs[tri[3 * t + 2]]) / 3, cy = (ys[tri[3 * t]] + ys[tri[3 * t + 1]] + ys[tri[3 * t + 2]]) / 3;
    if (internal.length === 2) link(midNode(internal[0]), midNode(internal[1]));
    else if (internal.length === 1) link(midNode(internal[0]), addNode(cx, cy));
    else if (internal.length === 3) { const c = addNode(cx, cy); for (const e of internal) link(midNode(e), c); }
  }
  if (!nodeX.length) return [];
  // longest path (and, optionally, long side branches) through the skeleton graph
  const dijkstra = (sources) => {
    const dist = new Float64Array(nodeX.length).fill(Infinity), from = new Int32Array(nodeX.length).fill(-1), heap = [];
    const push = (d, n) => { heap.push([d, n]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    for (const s of sources) { dist[s] = 0; push(0, s); }
    while (heap.length) { const [d, n] = pop(); if (d > dist[n]) continue; for (const [m, w] of adj[n]) if (d + w < dist[m]) { dist[m] = d + w; from[m] = n; push(d + w, m); } }
    return { dist, from };
  };
  const farthest = (dist) => { let best = -1, bd = -1; for (let i = 0; i < dist.length; i++) if (dist[i] < Infinity && dist[i] > bd) { bd = dist[i]; best = i; } return best; };
  const used = new Uint8Array(nodeX.length), out = [];
  const trace = (end, from) => { const path = []; for (let n = end; n >= 0 && (!used[n] || path.length === 0 || true); n = from[n]) { path.push(n); if (from[n] < 0 || used[from[n]]) { if (from[n] >= 0) path.push(from[n]); break; } } return path.reverse(); };
  // component handling: start from node 0's component
  const seen = new Uint8Array(nodeX.length);
  for (let s0 = 0; s0 < nodeX.length; s0++) {
    if (seen[s0]) continue;
    const d0 = dijkstra([s0]);
    for (let i = 0; i < d0.dist.length; i++) if (d0.dist[i] < Infinity) seen[i] = 1;
    const a = farthest(d0.dist), da = dijkstra([a]), b = farthest(da.dist);
    const main = []; for (let n = b; n >= 0; n = da.from[n]) main.push(n);
    if (main.length < 2 || da.dist[b] < Math.max(opts.minLength ?? 6, width * 2.5)) continue;   // drop tiny fragments from sliver triangles
    main.forEach(n => used[n] = 1); out.push(main);
    const minBranch = Math.max(opts.minBranch ?? 10, width * 4);
    for (let guard = 0; guard < 6; guard++) {                       // long side branches (junction-shaped polygons)
      const srcs = []; for (let i = 0; i < used.length; i++) if (used[i]) srcs.push(i);
      const db = dijkstra(srcs); let bn = -1, bd = minBranch;
      for (let i = 0; i < db.dist.length; i++) if (!used[i] && db.dist[i] < Infinity && db.dist[i] > bd) { bd = db.dist[i]; bn = i; }
      if (bn < 0) break;
      const br = []; for (let n = bn; n >= 0 && !used[n]; n = db.from[n]) { br.push(n); used[n] = 1; }
      const join = db.from[br[br.length - 1]]; if (join >= 0) br.push(join);
      out.push(br.reverse());
    }
  }
  // smooth lightly, then simplify
  const tol = opts.tolerance ?? 0.2;
  const simplified = out.map(ids => {
    let pts = ids.map(n => [nodeX[n], nodeY[n]]);
    for (let it = 0; it < 2; it++) pts = pts.map((p, i) => (i === 0 || i === pts.length - 1) ? p : [(pts[i - 1][0] + 2 * p[0] + pts[i + 1][0]) / 4, (pts[i - 1][1] + 2 * p[1] + pts[i + 1][1]) / 4]);
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const rdp = (lo, hi) => {
      let md = 0, mi = -1; const [ax, ay] = pts[lo], [bx, by] = pts[hi], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
      for (let i = lo + 1; i < hi; i++) { const t = Math.max(0, Math.min(1, ((pts[i][0] - ax) * dx + (pts[i][1] - ay) * dy) / l2)); const d = Math.hypot(pts[i][0] - ax - dx * t, pts[i][1] - ay - dy * t); if (d > md) { md = d; mi = i; } }
      if (md > tol && mi > 0) { keep[mi] = 1; rdp(lo, mi); rdp(mi, hi); }
    };
    rdp(0, pts.length - 1);
    return pts.filter((_, i) => keep[i]);
  }).filter(l => l.length >= 2);
  // drop side lines that just run alongside the longer ones (sliver artefacts); keep genuine branches
  const len = l => { let s = 0; for (let i = 1; i < l.length; i++) s += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); return s; };
  const near = (p, line, r) => {
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, ay] = line[i], [bx, by] = line[i + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / l2));
      if (Math.hypot(p[0] - ax - dx * t, p[1] - ay - dy * t) <= r) return true;
    }
    return false;
  };
  simplified.sort((p, q) => len(q) - len(p));
  const kept = [];
  for (const line of simplified) {
    if (kept.length) {
      const far = line.filter(p => !kept.some(k => near(p, k, Math.max(3, width * 2.5))));
      if (far.length < 2 || len(line) < Math.max(12, width * 5)) continue;
    }
    kept.push(line);
  }
  if (kept.length) return kept;
  // very short stubs: fall back to the polygon's principal axis
  let mx = 0, my = 0; for (let i = 0; i < N; i++) { mx += xs[i]; my += ys[i]; } mx /= N; my /= N;
  let sxx = 0, sxy = 0, syy = 0; for (let i = 0; i < N; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy), ux = Math.cos(ang), uy = Math.sin(ang);
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < N; i++) { const t = (xs[i] - mx) * ux + (ys[i] - my) * uy; lo = Math.min(lo, t); hi = Math.max(hi, t); }
  return hi - lo > width * 0.8 ? [[[mx + ux * lo, my + uy * lo], [mx + ux * hi, my + uy * hi]]] : [];
}

const idbOpen = () => new Promise((res, rej) => {
  const rq = indexedDB.open('ohm-viewer-cache', 1);
  rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
  rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error);
});
async function idbGet(key) {
  try { const db = await idbOpen(); return await new Promise((res, rej) => { const r = db.transaction('kv').objectStore('kv').get(key); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
  catch (_) { return undefined; }
}
async function idbSet(key, value) {
  try { const db = await idbOpen(); await new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(value, key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
  catch (_) { /* a missing cache only costs a recompute */ }
}
const fnv1a = str => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };
// polys: GeoJSON polygon features (not rail). Returns LineString features carrying each polygon's properties, or null.
async function deriveRoadCentrelines(polys, onProgress) {
  if (typeof Delaunator === 'undefined') return null;
  const key = `roadCentres:${CENTRELINE_CACHE_VERSION}:${polys.length}:${fnv1a(polys.map(f => JSON.stringify(f.geometry.coordinates)).join('|'))}`;
  let perPolygon = await idbGet(key), cached = !!perPolygon;
  if (!perPolygon) {
    perPolygon = [];
    let last = performance.now();
    for (let i = 0; i < polys.length; i++) {
      const g = polys[i].geometry, parts = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      const lines = [];
      for (const rings of parts) {
        const lon0 = rings[0][0][0], lat0 = rings[0][0][1], kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110574;
        const local = rings.map(r => r.map(([lo, la]) => [(lo - lon0) * kx, (la - lat0) * ky]));
        for (const line of centrelinesFromPolygon(local)) lines.push(line.map(([x, y]) => [+(lon0 + x / kx).toFixed(7), +(lat0 + y / ky).toFixed(7)]));
      }
      perPolygon.push(lines);
      if (performance.now() - last > 30) { last = performance.now(); if (onProgress) onProgress(i / polys.length); await tick(); }
    }
    idbSet(key, perPolygon);
  }
  const features = [];
  polys.forEach((poly, i) => {
    for (const line of perPolygon[i] || []) features.push({ type: 'Feature', properties: poly.properties, geometry: { type: 'LineString', coordinates: line } });
  });
  console.info(`Road centrelines: ${features.length} lines traced from ${polys.length} road polygons${cached ? ' (cached)' : ''}`);
  return features;
}

// ---- Street lamps along roads -----------------------------------------------------------------------------------------
// Author a road polygon in roads_areas.geojson with   "lamps": true   (or "both" | "alternate" | "left" | "right")
// and lamps of the right period are generated along it at realistic spacing, set just behind the kerb.
// Optional extra fields on the same polygon:
//   lamps_from_year / lamps_to_year   when the lamps exist (default: the road's own dates, and no earlier than LAMP_ERAS[0].from)
//   lamp_type                         force one model: victorian | midcentury | modern | modern_residential
//   lamp_spacing                      metres along the road for each lamp (default depends on the era)
//   lamp_offset                       metres from the road edge to the lamp post (default LAMP_KERB_OFFSET)
// "left"/"right" are judged looking along the road from its west end (or south end, if it runs mainly north-south).
const LAMP_MODEL_DIR = 'models/lamps/';
const LAMP_ASSET_REVISION = 'street-lamps-v1';
const LAMP_MIN_ZOOM = 15;
const LAMP_KERB_OFFSET = 0.7;        // metres from the road edge to the post
const LAMP_END_MARGIN = 6;           // keep lamps this far from the ends of a road piece (junctions, joins to other roads)
const LAMP_DEDUPE_M = 4;             // overlapping road polygons must not stack two lamps on the same spot
// Periods, in order. `from` is inclusive, `to` exclusive. These are placeholders for the curators to settle (like the
// electric-window cutoff): gas lamps, then electric columns with sodium lanterns, then modern tapered columns.
const LAMP_ERAS = [
  { type: 'victorian',  from: 1850, to: 1935 },
  { type: 'midcentury', from: 1935, to: 1975 },
  { type: 'modern',     from: 1975, to: 99999, minorType: 'modern_residential' },
];
const LAMP_SPACING_M = { victorian: 30, midcentury: 36, modern: 40, modern_residential: 28 };   // along-road distance between lamps
const LAMP_TYPES = new Set(['victorian', 'midcentury', 'modern', 'modern_residential']);
const LAMP_FALLBACK_HALFWIDTH = { major: 3.5, minor: 2.5, track: 1.5 };
// "lamps" field -> null (none) or one of auto | both | alternate | left | right
function parseLampSides(v) {
  if (v == null || v === false || v === 0) return null;
  const t = String(v).trim().toLowerCase();
  if (['', 'no', 'false', '0', 'none', 'off'].includes(t)) return null;
  if (t === 'staggered' || t === 'alternate') return 'alternate';
  if (['both', 'opposite', 'left', 'right'].includes(t)) return t === 'opposite' ? 'both' : t;
  return 'auto';                                                  // true, 1, "yes", "true", ...
}
// Half the carriageway width of a road polygon (area / perimeter, in metres), so lamps can sit beside the edge.
function polyHalfWidthM(geom) {
  const parts = geom?.type === 'Polygon' ? [geom.coordinates] : geom?.type === 'MultiPolygon' ? geom.coordinates : [];
  let A = 0, P = 0;
  for (const rings of parts) {
    if (!rings?.[0]?.length) continue;
    const lat0 = rings[0][0][1], kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110574;
    rings.forEach((r, ri) => {
      let a = 0;
      for (let i = 0; i < r.length - 1; i++) {
        const x0 = r[i][0] * kx, y0 = r[i][1] * ky, x1 = r[i + 1][0] * kx, y1 = r[i + 1][1] * ky;
        a += x0 * y1 - x1 * y0; P += Math.hypot(x1 - x0, y1 - y0);
      }
      A += (ri === 0 ? 1 : -1) * Math.abs(a) / 2;
    });
  }
  return P > 0 && A > 0 ? Math.min(15, Math.max(0.8, A / P)) : null;
}

export { ROAD_LINES_FROM_AREAS, CENTRELINE_CACHE_VERSION, centrelinesFromPolygon, idbOpen, idbGet, idbSet, fnv1a, deriveRoadCentrelines, LAMP_MODEL_DIR, LAMP_ASSET_REVISION, LAMP_MIN_ZOOM, LAMP_KERB_OFFSET, LAMP_END_MARGIN, LAMP_DEDUPE_M, LAMP_ERAS, LAMP_SPACING_M, LAMP_TYPES, LAMP_FALLBACK_HALFWIDTH, parseLampSides, polyHalfWidthM };
