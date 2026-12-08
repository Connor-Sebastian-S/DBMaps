import { buildRigLines } from '../../js/rig.js';
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };
const mulberry = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const sq = [[0, 0], [160, 0], [170, 90], [10, 100], [0, 0]];
const inside = (p, ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) c = !c; } return c; };
const r = buildRigLines([sq], [1, 0], { rng: mulberry(7) });
console.log('furrows', r.furrows.length, 'crests', r.crests.length, 'points', r.furrows.concat(r.crests).reduce((s, l) => s + l.length, 0));
ok(r.furrows.length >= 12 && r.crests.length >= 12, 'about one ridge per 6 m across a 100 m field');
ok(r.furrows.concat(r.crests).every(l => l.every(p => inside(p, sq))), 'every point is inside the field');
// it curves: a single line's lateral position changes by several metres along its length (and is not a straight stripe)
const long = r.furrows.reduce((a, b) => b.length > a.length ? b : a); const ys = long.map(p => p[1]);
ok(Math.max(...ys) - Math.min(...ys) > 3, `ridge is curved (lateral range ${(Math.max(...ys) - Math.min(...ys)).toFixed(1)} m)`);
// a reverse-S changes direction of curvature at least once (second difference changes sign)
const d2 = []; for (let i = 2; i < long.length; i++) d2.push(long[i][1] - 2 * long[i - 1][1] + long[i - 2][1]);
ok(d2.some(v => v > 0.05) && d2.some(v => v < -0.05), 'curvature changes sign: an S, not a bow');
// spacing: neighbouring furrows at the field's middle are about one ridge width apart
const mid = 85, at = l => { const p = l.reduce((a, b) => Math.abs(b[0] - mid) < Math.abs(a[0] - mid) ? b : a); return Math.abs(p[0] - mid) < 4 ? p[1] : null; };
const cross = r.furrows.map(at).filter(v => v !== null).sort((a, b) => a - b); const gaps = cross.slice(1).map((v, i) => v - cross[i]).filter(g => g > 1);
const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length; ok(mean > 5 && mean < 7.6, `mean ridge spacing ${mean.toFixed(2)} m`);
// rotated direction and a hole
const hole = [[60, 40], [60, 60], [100, 60], [100, 40], [60, 40]]; const r2 = buildRigLines([sq, hole], [Math.SQRT1_2, Math.SQRT1_2], { rng: mulberry(3) });
ok(r2.furrows.length > 8 && r2.furrows.concat(r2.crests).every(l => l.every(p => inside(p, sq) && !inside(p, hole))), 'diagonal ridges avoid a hole');
ok(buildRigLines([[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]], [1, 0]).furrows.length === 0, 'tiny fields get no lines');
// deterministic for the same seed
ok(JSON.stringify(buildRigLines([sq], [1, 0], { rng: mulberry(7) })) === JSON.stringify(r), 'deterministic');
console.log(fail ? `${fail} FAILED` : 'ALL RIG CHECKS PASSED'); process.exit(fail ? 1 : 0);
