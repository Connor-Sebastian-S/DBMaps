// Level of detail by distance from the camera, so the foreground is detailed and the horizon cheap.
import * as THREE from 'three';

let cfg = {}; globalThis.CONFIG_READY?.then(c => cfg = c);
// Apparent size in pixels of a 10 m object. TREE_DETAIL and BORDER_DETAIL above 1 keep detail further out.
export function viewer(map, frame, mPerPx, quality) {
  const zoom = map.getZoom(), h = map.getCanvas().clientHeight, c = map.getCenter(), [ce, cn] = frame.toLocal(c.lng, c.lat);
  const dist = 1.5 * h * mPerPx(zoom), pitch = map.getPitch() * Math.PI / 180, bearing = map.getBearing() * Math.PI / 180;
  const e = ce - Math.sin(bearing) * dist * Math.sin(pitch), n = cn - Math.cos(bearing) * dist * Math.sin(pitch), up = dist * Math.cos(pitch);
  const slow = { low: 1.6, medium: 1.3 }[quality] || 1;
  return (x, y, radius = 0) => 15 * h / Math.max(1, Math.hypot(x - e, y - n, up) - radius) / slow;
}
// 0 = finest. A boundary must be passed by 12% before switching, so nothing flickers.
function level(px, limits, now) {
  let l = 0;
  while (l < limits.length && px < limits[l] * (now === undefined ? 1 : now > l ? 1.12 : .89)) l++;
  return l;
}

export function updateTrees(groups, px, stats) {
  const count = [0, 0, 0, 0], detail = cfg.TREE_DETAIL ?? 1;
  for (let i = 0; i < groups[0].children.length; i++) {
    const s = groups[0].children[i].geometry.boundingSphere, chunk = groups[0].children[i].userData;
    chunk.level = level(px(s.center.x, s.center.y, s.radius / 2) * detail, [13, 7, 3.5], chunk.level);
    const lod = 2 - chunk.level;                       // groups: 0 far, 1 medium, 2 near, 3 flat cards
    for (let g = 0; g < 4; g++) groups[g].children[i].visible = g === (lod < 0 ? 3 : lod);
    count[chunk.level]++;
  }
  stats.treeLod = `near ${count[0]} / mid ${count[1]} / far ${count[2]} / cards ${count[3]}`;
}

// Should this model be fetched yet? Starts a little before it would be shown.
export function wantsModel(px, frame, feature) {
  const b = feature.properties?.model_bbox;
  return !b || px(...frame.toLocal((b[0] + b[2]) / 2, (b[1] + b[3]) / 2), 175) >= 10;
}

const STYLE = { hedge: [0x4d6b32, 1.5], bush: [0x567436, 1], wall: [0x8b877d, 1.2], fence: [0x6f5a42, 1.1] };
const CELL = 250;
// Borders: full models nearby, a plain ribbon at mid distance, nothing far away.
export function createBorderLod({ parent, lines, items, candidates = [], frame, heightAt }) {
  const cells = new Map(), group = new THREE.Group(); parent.add(group);
  const key = (x, y) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
  const cell = k => cells.get(k) || cells.set(k, { x: (+k.split(',')[0] + .5) * CELL, y: (+k.split(',')[1] + .5) * CELL, features: [], meshes: [], level: undefined }).get(k);
  const materials = Object.fromEntries(Object.entries(STYLE).map(([k, [color]]) => [k, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide })]));
  let built = null;
  for (const f of lines) {
    const g = f.geometry || {}, parts = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    const pts = parts.map(l => l.map(c => frame.toLocal(c[0], c[1]))), all = pts.flat();
    if (!all.length) continue;
    const xs = all.map(p => p[0]), ys = all.map(p => p[1]);
    cell(key((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2)).features.push({ p: f.properties || {}, pts });
  }
  const expected = [];                                  // models each cell should end up with
  for (const f of candidates) {
    const p = f.properties || {}, b = p.model_bbox;
    if (b) expected.push({ k: key(...frame.toLocal((b[0] + b[2]) / 2, (b[1] + b[3]) / 2)), from: p.from_year ?? -99999, to: p.to_year ?? 99999 });
  }
  function ribbons(year) {
    for (const c of cells.values()) {
      for (const m of c.meshes) { group.remove(m); m.geometry.dispose(); }
      const byKind = {};
      for (const { p, pts } of c.features) {
        if ((p.from_year != null && year < Number(p.from_year)) || (p.to_year != null && year > Number(p.to_year))) continue;
        const kind = STYLE[p.kind] ? p.kind : 'hedge', h = Number(p.height) || STYLE[kind][1], out = byKind[kind] ||= [];
        for (const line of pts) for (let i = 1; i < line.length; i++) {
          const [ax, ay] = line[i - 1], [bx, by] = line[i], n = Math.ceil(Math.hypot(bx - ax, by - ay) / 15) || 1;
          for (let s = 0; s < n; s++) {
            const x0 = ax + (bx - ax) * s / n, y0 = ay + (by - ay) * s / n, x1 = ax + (bx - ax) * (s + 1) / n, y1 = ay + (by - ay) * (s + 1) / n;
            const z0 = heightAt(x0, y0), z1 = heightAt(x1, y1);
            out.push(x0, y0, z0, x1, y1, z1, x1, y1, z1 + h, x0, y0, z0, x1, y1, z1 + h, x0, y0, z0 + h);
          }
        }
      }
      c.meshes = Object.entries(byKind).map(([kind, pos]) => {
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
        const m = new THREE.Mesh(g, materials[kind]); m.visible = c.level === 1; group.add(m); return m;
      });
    }
    built = year;
  }
  let seen = '';
  return (px, year) => {
    // nothing to redo unless the camera, the year or the set of loaded models has changed
    const now = [year, items.length, cfg.BORDER_DETAIL, px(0, 0), px(1000, 0), px(0, 1000)].join();
    if (now === seen) return;
    seen = now;
    if (built !== year) ribbons(year);
    const detail = cfg.BORDER_DETAIL ?? 1;
    for (const c of cells.values()) {
      c.level = level(px(c.x, c.y, CELL * .7) * detail, [12, 4], c.level);
    }
    for (const item of items) {
      const b = item.props.model_bbox;
      if (!b) continue;                                 // no extent recorded: leave at full detail
      item.lodCell ||= key(...frame.toLocal((b[0] + b[2]) / 2, (b[1] + b[3]) / 2));
      const c = cells.get(item.lodCell);
      item.far = !!c && c.level > 0;
      item.group.visible = !item.far && item.from <= year && year <= item.to;
    }
    // keep the ribbon up until every model for a nearby cell has arrived
    const missing = new Map(), tally = (k, n) => missing.set(k, (missing.get(k) || 0) + n);
    for (const e of expected) if (e.from <= year && year <= e.to) tally(e.k, 1);
    for (const item of items) if (item.lodCell && item.from <= year && year <= item.to) tally(item.lodCell, -1);
    for (const [k, c] of cells) for (const m of c.meshes) m.visible = c.level === 1 || (c.level === 0 && missing.get(k) > 0);
  };
}

// Joins a building's parts that share a material, so there are far fewer pieces to check and draw.
export function mergeParts(entries) {
  const groups = new Map();
  for (const e of entries) groups.get(e.batchKey)?.push(e) || groups.set(e.batchKey, [e]);
  const out = [];
  for (const list of groups.values()) {
    // only plain float geometry can be moved into place safely
    if (list.length < 2 || !list.every(e => e.geometry.attributes.position.array instanceof Float32Array && !e.geometry.attributes.position.normalized)) { out.push(...list); continue; }
    const parts = list.map(e => {
      const g = e.geometry.clone().applyMatrix4(e.meshMatrix), index = Array.from(g.index.array);
      if (e.meshMatrix.determinant() < 0) for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
      return { g, index };
    });
    const merged = new THREE.BufferGeometry(), indices = [];
    let base = 0;
    for (const { g, index } of parts) { for (const i of index) indices.push(i + base); base += g.attributes.position.count; }
    for (const [name, first] of Object.entries(parts[0].g.attributes)) {
      const data = new first.array.constructor(base * first.itemSize);
      let at = 0;
      for (const { g } of parts) { data.set(g.attributes[name].array, at); at += g.attributes[name].array.length; }
      merged.setAttribute(name, new THREE.BufferAttribute(data, first.itemSize, first.normalized));
    }
    merged.setIndex(indices);
    for (const e of list) e.geometry.dispose();
    out.push({ ...list[0], geometry: merged, meshMatrix: new THREE.Matrix4() });
  }
  return out;
}
