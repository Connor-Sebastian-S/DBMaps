// Rig-and-furrow: the broad ridges of pre-Improvement ploughland. A team of oxen could not turn sharply, so each ridge was ploughed
// in a long, gentle reverse-S (the same curve for every ridge in a field), which is why the old ridges show up as sweeping curves
// in the landscape, not straight stripes. This builds those lines for one field polygon.
// Pure geometry in metres (no map or scene), so it can be tested on its own.
//
//   rings : [[x, y], ...] outer ring first, then holes
//   dir   : [ux, uy] unit vector the ridges run along
//   returns { furrows, crests }: arrays of polylines ([[x, y], ...]) lying inside the polygon
export function buildRigLines(rings, dir, { rng = Math.random, width = null, step = 3, inset = 1.2, ampScale = 1 } = {}) {
  const [ux, uy] = dir, vx = -uy, vy = ux;
  const outer = rings[0] || [];
  if (outer.length < 4) return { furrows: [], crests: [] };
  let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
  for (const [x, y] of outer) { const a = x * ux + y * uy, b = x * vx + y * vy; if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b; }
  const L = a1 - a0;
  if (L < 20 || b1 - b0 < 8) return { furrows: [], crests: [] };
  const w = width ?? 5.5 + rng() * 1.8;                                        // a rig was roughly 15-24 feet wide
  const amp = Math.min(9, Math.max(1.5, 0.045 * L)) * (rng() < 0.5 ? -1 : 1) * ampScale;
  const phase = (rng() - 0.5) * 0.5, second = 0.18 * amp * (rng() - 0.5);       // no two fields curve exactly alike
  const offset = a => amp * Math.sin(2 * Math.PI * (a - a0) / L + phase) + second * Math.sin(4 * Math.PI * (a - a0) / L);
  const inside = (x, y) => {
    let n = 0;
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) n++;
    }
    return (n & 1) === 1;
  };
  const deep = (x, y) => inside(x, y) && inside(x + inset, y) && inside(x - inset, y) && inside(x, y + inset) && inside(x, y - inset);
  const trace = b => {                                                          // one curved line at cross position b, cut to the polygon
    const out = []; let cur = [];
    for (let a = a0 - 6; a <= a1 + 6; a += step) {
      const bb = b + offset(Math.min(a1, Math.max(a0, a))), x = ux * a + vx * bb, y = uy * a + vy * bb;
      if (deep(x, y)) cur.push([+x.toFixed(2), +y.toFixed(2)]);
      else { if (cur.length >= 3) out.push(cur); cur = []; }
    }
    if (cur.length >= 3) out.push(cur);
    return out;
  };
  const margin = Math.abs(amp) * 1.3 + w;                                       // the curve sweeps sideways, so start further out
  const furrows = [], crests = [];
  for (let b = b0 - margin; b <= b1 + margin; b += w) { furrows.push(...trace(b)); crests.push(...trace(b + w / 2)); }
  return { furrows, crests };
}
