// Period people on pavements, tracks and paths: low-poly, instanced, walking, pausing, sometimes in pairs.
import * as THREE from 'three';

const PERIODS = [ // until year, how busy, headwear, skirt hem (m), men's coat hem (m), colours
  { to: 1500, busy: .45, hat: 'hood', hem: .12, coat: .55, col: [0x6b5a3a, 0x55503c, 0x7d4f38] },
  { to: 1750, busy: .55, hat: 'bonnet', hem: .12, coat: .5, col: [0x5f6b45, 0x7a3f32, 0x4d5566], sash: 0x8a3b30 },
  { to: 1837, busy: .7, hat: 'brim', hem: .1, coat: .6, col: [0x34445e, 0x6d4c33, 0x7c6f64] },
  { to: 1914, busy: 1, hat: 'top', hem: .06, coat: .55, col: [0x262626, 0x3b3350, 0x4a3529] },
  { to: 1965, busy: .9, hat: 'brim', hem: .45, coat: .7, col: [0x4b4f57, 0x6a5844, 0x2f4a48] },
  { to: Infinity, busy: .9, hat: 'hair', hem: .55, coat: .85, col: [0xb83b36, 0x2e6aa8, 0x3f7d4f] }
];
const SIDE = { major: 4.4, minor: 3.3, track: .7, path: .3 }; // metres from the centreline
const HIP = .85, CAP = 120, MIN_ZOOM = 15.5;
const material = new THREE.MeshLambertMaterial({ vertexColors: true });

const tube = (top, bottom, z0, z1) => new THREE.CylinderGeometry(top, bottom, z1 - z0, 7).rotateX(Math.PI / 2).translate(0, 0, (z0 + z1) / 2);
const ball = (r, z, x = 0) => new THREE.SphereGeometry(r, 7, 5).translate(x, 0, z);
function merge(parts) {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [g, hex] of parts) {
    const n = g.toNonIndexed(); c.set(hex);
    pos.push(...n.attributes.position.array); nor.push(...n.attributes.normal.array);
    for (let i = 0; i < n.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  for (const [k, v] of [['position', pos], ['normal', nor], ['color', col]]) out.setAttribute(k, new THREE.Float32BufferAttribute(v, 3));
  return out;
}
function figure(p, woman, colour) {
  const parts = [[tube(.16, .19, HIP, 1.47), colour], [ball(.12, 1.6), 0xd3a582]];
  parts.push([tube(.17, woman ? .34 : .23, woman ? p.hem : p.coat, HIP + .1), colour]);
  if (p.sash && !woman) parts.push([tube(.2, .2, 1.08, 1.2), p.sash]);
  if (p.hat === 'hood') parts.push([tube(.02, .16, 1.63, 1.84), colour]);
  if (p.hat === 'bonnet') parts.push([tube(.15, .18, 1.69, 1.76), woman ? 0xd9d2c0 : 0x2b3350]);
  if (p.hat === 'top' || p.hat === 'brim') parts.push([tube(.18, .18, 1.69, 1.72), 0x222222], [tube(.1, .11, 1.71, p.hat === 'top' && !woman ? 1.94 : 1.81), 0x222222]);
  if (p.hat === 'hair') parts.push([ball(.125, 1.65, -.03), 0x4a3020]);
  return merge(parts);
}

export function createPeople({ scene, getGraph, getPaths, sample, live, ground, toLocal, map, mPerPx, enabled, onShown }) {
  const group = new THREE.Group(); scene.add(group);
  let cfg = {}; window.CONFIG_READY?.then(c => cfg = c);
  const mesh = (geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, CAP * 2); m.frustumCulled = false; m.count = 0; group.add(m); return m; };
  const legGeo = merge([[new THREE.BoxGeometry(.11, .11, HIP).translate(0, 0, -HIP / 2), 0x35302a]]);
  const legs = mesh(legGeo, material);
  const cache = new Map();
  const bodies = i => cache.get(i) || cache.set(i, [0, 1, 2, 3, 4, 5].map(k => mesh(figure(PERIODS[i], k > 2, PERIODS[i].col[k % 3]), material))).get(i);
  let walkers = [], last = 0, period = -1, graph = null, edges = [], year = 0, count = 0;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler();
  const rand = n => Math.floor(Math.random() * n);

  function pathEdges() {
    const out = [];
    for (const f of getPaths()) {
      const p = f.properties || {}, g = f.geometry;
      for (const line of g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []) {
        const pts = line.map(c => toLocal(c[0], c[1])), cum = [0];
        for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
        if (cum[cum.length - 1] > 6) out.push({ pts, cum, len: cum[cum.length - 1], cls: 'path', from: p._road_from, to: p._road_to });
      }
    }
    return out;
  }
  function spawn(ce, cn, R) {
    const edge = edges[rand(edges.length)];
    if (!edge || ((edge.cls === 'path' || edge.cls === 'track') && Math.random() < .4)) return;
    const s = Math.random() * edge.len, q = sample(edge, s);
    if (Math.hypot(q.e - ce, q.n - cn) > R) return;
    walkers.push({ edge, s, dir: Math.random() < .5 ? 1 : -1, side: Math.random() < .5 ? 1 : -1, v: .9 + Math.random() * .6,
      wait: 0, style: rand(6), friend: Math.random() < .25 ? rand(6) : null, size: Math.random() < .12 ? .65 : .92 + Math.random() * .13, step: Math.random() * 6 });
  }
  function turnAtEnd(w) {
    const over = w.s < 0 ? -w.s : w.s - w.edge.len, node = graph.nodes[w.dir > 0 ? w.edge.b : w.edge.a];
    const links = node ? node.links.filter(l => l.edge !== w.edge && live(l.edge, year)) : [];
    const l = links[rand(links.length)];
    if (l) { w.edge = l.edge; w.dir = l.dir; } else { w.dir = -w.dir; w.side = -w.side; }
    w.s = w.dir > 0 ? Math.min(over, w.edge.len) : Math.max(0, w.edge.len - over);
  }
  function draw(m, w, x, y, z, heading, swing) {
    S.setScalar(w.size * (cfg.PEOPLE_SCALE ?? 1.6));
    E.set(0, 0, heading); Q.setFromEuler(E); P.set(x, y, z); M.compose(P, Q, S); m.setMatrixAt(m.count++, M);
    for (const k of [-1, 1]) {
      E.set(0, swing * k, heading, 'ZYX'); Q.setFromEuler(E);
      P.set(x - Math.sin(heading) * .09 * k * S.x, y + Math.cos(heading) * .09 * k * S.x, z + HIP * S.z);
      M.compose(P, Q, S); legs.setMatrixAt(legs.count++, M);
    }
  }

  function update(t, zoom, y) {
    const dt = Math.min(.1, Math.max(0, t - last)); last = t; year = y;
    group.visible = !!enabled() && zoom >= MIN_ZOOM;
    if (!group.visible) { count = 0; return; }
    const g = getGraph(); if (!g) return;
    const i = PERIODS.findIndex(p => y < p.to);
    if (g !== graph || i !== period) { graph = g; period = i; walkers = []; edges = [...g.edges, ...pathEdges()]; for (const set of cache.values()) for (const m of set) m.visible = false; }
    const meshes = bodies(i); for (const m of meshes) { m.visible = true; m.count = 0; } legs.count = 0;
    const centre = map.getCenter(), [ce, cn] = toLocal(centre.lng, centre.lat), cv = map.getCanvas();
    const R = mPerPx(zoom) * Math.max(cv.clientWidth, cv.clientHeight) * .6;
    const winter = document.getElementById('season')?.value === 'winter' ? .7 : 1;
    const target = Math.min(CAP, Math.round(Math.min(60, Math.max(6, R / 8)) * PERIODS[i].busy * winter * (cfg.PEOPLE_DENSITY ?? 1)));
    walkers = walkers.filter(w => live(w.edge, y) && (w.x === undefined || Math.hypot(w.x - ce, w.y - cn) < R * 1.8)).slice(0, target);
    const liveEdges = edges; edges = liveEdges.filter(e => live(e, y));
    for (let tries = 0; tries < 60 && walkers.length < target; tries++) spawn(ce, cn, R);
    edges = liveEdges;
    for (const w of walkers) {
      if (w.wait > 0) w.wait -= dt;
      else if (Math.random() < dt / 25) w.wait = 3 + Math.random() * 8;
      else {
        w.s += w.v * w.dir * dt; w.step += w.v * dt * 4.5;
        if (w.s < 0 || w.s > w.edge.len) turnAtEnd(w);
      }
      const q = sample(w.edge, w.s), len = Math.hypot(q.de, q.dn) || 1, fe = q.de / len * w.dir, fn = q.dn / len * w.dir;
      const off = (w.edge.bridge || w.edge.deck ? Math.min(2.2, SIDE[w.edge.cls]) : SIDE[w.edge.cls]) * w.side;
      const tx = q.e - fn * off, ty = q.n + fe * off, ease = w.x === undefined ? 1 : Math.min(1, dt * 4);
      w.x = w.x === undefined ? tx : w.x + (tx - w.x) * ease; w.y = w.y === undefined ? ty : w.y + (ty - w.y) * ease;
      const z = ground(w.x, w.y, y, w.edge, w.s), stopped = w.wait > 0;
      const along = Math.atan2(fn, fe), pair = w.friend !== null;
      const swing = stopped ? 0 : Math.sin(w.step) * .45;
      // a pair stands face to face when they stop
      draw(meshes[w.style], w, w.x, w.y, z, stopped && pair ? along + Math.PI / 2 : along, swing);
      if (pair) draw(meshes[w.friend], w, w.x - fn * .9, w.y + fe * .9, z, stopped ? along - Math.PI / 2 : along, -swing);
    }
    for (const m of [...meshes, legs]) m.instanceMatrix.needsUpdate = true;
    if (!count && walkers.length) setTimeout(onShown, 0);
    count = walkers.length;
  }
  return { update, shown: () => !!enabled() && count > 0 && map.getZoom() >= MIN_ZOOM };
}
