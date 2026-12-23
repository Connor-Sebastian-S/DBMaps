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

import { DEFAULT_YEAR, WATER_TEXTURE_METRES, $, rgb, TRUNK_COLOUR } from './settings.js';
// ============================================================ GPU shaders (Three.js)
// Shared uniforms: changing the year, season or time updates every material with no CPU rebuild.
  const Uni = {
    uYear: { value: DEFAULT_YEAR },
    uTime: { value: 0 },
    uLift: { value: 0.3 },
    uSeasonMix: { value: 1 },
    uNightMix: { value: 0 },
    uSnow: { value: 0 },                 // 0 = bare roofs, 1 = fully snow-covered (winter)
  };
  const vec3Array = n => Array.from({ length: n }, () => new THREE.Vector3());
  // The from/to palettes are mixed in the vertex/fragment shaders. Ground patterns stay in four
  // discrete states; these uniforms make the 3D foliage and water fade smoothly between them.
  const leafBroad = vec3Array(4), leafBroadTarget = vec3Array(4);
  const leafConif = vec3Array(4), leafConifTarget = vec3Array(4);
  const trunkRGB = new THREE.Vector3(...rgb(TRUNK_COLOUR));
  const waterColour = new THREE.Vector3(), waterColourTarget = new THREE.Vector3();
  const waterHi = new THREE.Vector3(), waterHiTarget = new THREE.Vector3();
  const waterLo = new THREE.Vector3(), waterLoTarget = new THREE.Vector3();
  const waterStrength = { value: 0.8 }, waterStrengthTarget = { value: 0.8 };

// One instance = one tree. The shared low-poly mesh is shaped by per-instance parameters (see
// packTreeChunk in viewer_utils.js). Trees outside their date range are collapsed off-screen.
const TREE_VERT = /* glsl */`
attribute float aPart;
attribute vec4 aA, aB, aC, aD;
uniform float uYear;
uniform vec3 uLeafFrom[4], uLeafTo[4];
uniform float uSeasonMix, uNightMix;
uniform vec3 uTrunk;
varying vec3 vCol;
void main() {
  if (uYear < aD.x || uYear > aD.y) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec3(0.0); return; }
  float H = aA.w;
  vec3 p, n = normal;
  if (aPart < 0.5) {                                  // trunk
    p = vec3(position.xy * max(aC.y * H, 0.16), position.z * aB.y * H);
  } else {                                            // crown
    vec3 q = position * (aPart > 1.5 ? aD.z : 1.0);   // side clumps shrink towards the crown centre
    float R = aB.w * H;
    #ifdef CONIFER
      float Z = (1.0 - aB.z) * H;
      p = vec3(q.xy * R, aB.z * H + q.z * Z);
    #else
      float Z = aC.x * H;
      p = vec3(q.xy * R, aB.z * H + q.z * Z);
    #endif
    n = normalize(vec3(n.xy / R, n.z / max(Z, 0.001)));
  }
  float c = cos(aB.x), s = sin(aB.x);
  p.xy = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  n.xy = vec2(c * n.x - s * n.y, s * n.x + c * n.y);
  float light = 0.5 + 0.5 * max(dot(n, normalize(vec3(0.0, -0.65, 0.76))), 0.0);
  float ao = aPart < 0.5 ? 0.8 : 0.82 + 0.18 * clamp(p.z / H, 0.0, 1.0);
  int leafIndex = int(clamp(aC.w, 0.0, 3.0) + 0.5);
  vec3 leaf = mix(uLeafFrom[leafIndex], uLeafTo[leafIndex], uSeasonMix);
  vec3 base = aPart < 0.5 ? uTrunk : leaf;
  vec3 nightTint = mix(vec3(1.0), vec3(0.42, 0.50, 0.68), uNightMix);
  vCol = base * aC.z * light * ao * nightTint;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p + aA.xyz, 1.0);
}`;
const TREE_FRAG = /* glsl */`
varying vec3 vCol;
void main() { gl_FragColor = vec4(vCol, 1.0); }`;

// Water surface: a small seamless noise texture slid along each point's flow vector (metres per second,
// in world space). Two copies half a cycle apart are cross-faded so the pattern never visibly resets.
// The texture is looked up in plain world coordinates and only OFFSET along the flow, so every ripple
// travels the way the water does. (Rotating the lookup into a flow-aligned frame swirled the ripples in all
// directions, because the rotation changes from place to place and gets multiplied by the distance from the
// origin.) The elongated streaks come from averaging two samples along the current instead.
const WATER_VERT = /* glsl */`
attribute vec2 aFlow;
attribute vec2 aYears;
uniform float uLift;
varying vec2 vXY, vFlow, vYears;
void main() {
  vXY = position.xy; vFlow = aFlow; vYears = aYears;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position + vec3(0.0, 0.0, uLift), 1.0);
}`;
const WATER_FRAG = /* glsl */`
uniform sampler2D uNoise;
uniform float uTime, uYear, uStrengthFrom, uStrengthTo, uScale, uContrast, uSeasonMix, uNightMix;
uniform vec3 uColorFrom, uColorTo, uHiFrom, uHiTo, uLoFrom, uLoTo;
varying vec2 vXY, vFlow, vYears;
void main() {
  if (uYear < vYears.x || uYear > vYears.y) discard;
  float sp = length(vFlow);
  float moving = smoothstep(0.02, 0.12, sp);                       // 0 = still water (pond), 1 = a current
  vec2 dir = sp > 1e-4 ? vFlow / sp : vec2(1.0, 0.0);
  // everywhere in a current moves at a clearly visible pace, so the whole river reads as flowing one way
  float speed = mix(0.05, max(sp, 0.45), moving);
  float SCALE = uScale;                                             // metres per texture repeat (WATER_TEXTURE_METRES)
  const float CYCLE = 3.0;                                          // seconds per cross-fade cycle
  vec2 uv = vXY / SCALE;
  vec2 v = dir * speed / SCALE;                                     // texture units per second, along the current
  vec2 along = dir * (1.3 / SCALE) * moving;                        // half-length of the streak
  float t = uTime / CYCLE;
  float p0 = fract(t), p1 = fract(t + 0.5);
  float w0 = 1.0 - abs(2.0 * p0 - 1.0);
  vec2 c0 = uv - v * CYCLE * p0;
  vec2 c1 = uv - v * CYCLE * p1 + vec2(0.37, 0.61);
#ifdef WATER_CHEAP
  float n0 = texture2D(uNoise, c0).r;                               // one sample per copy: half the texture reads
  float n1 = texture2D(uNoise, c1).r;
#else
  float n0 = 0.5 * (texture2D(uNoise, c0 - along).r + texture2D(uNoise, c0 + along).r);
  float n1 = 0.5 * (texture2D(uNoise, c1 - along).r + texture2D(uNoise, c1 + along).r);
#endif
  float n = mix(n1, n0, w0);
  n = clamp((n - 0.5) * (1.0 + 0.8 * (1.0 - abs(2.0 * w0 - 1.0))) * (1.0 + 0.5 * moving) * uContrast + 0.5, 0.0, 1.0);
  float crest = smoothstep(0.56, 0.78, n);
  float trough = 1.0 - smoothstep(0.22, 0.44, n);
  float strength = mix(uStrengthFrom, uStrengthTo, uSeasonMix);
  vec3 baseColor = mix(uColorFrom, uColorTo, uSeasonMix);
  vec3 highColor = mix(uHiFrom, uHiTo, uSeasonMix);
  vec3 lowColor = mix(uLoFrom, uLoTo, uSeasonMix);
  float k = strength * (0.6 + 0.4 * clamp(sp, 0.0, 1.0));
  vec3 col = mix(baseColor, highColor, crest * k);
  col = mix(col, lowColor, trough * k * 0.55);
  col *= mix(vec3(1.0), vec3(0.25, 0.34, 0.52), uNightMix);
  gl_FragColor = vec4(col, 1.0);
}`;

// Mist: soft, flat puffs lying over the high ground. Drift is computed on the GPU from the time uniform.
const MIST_VERT = /* glsl */`
attribute vec4 aP, aS, aV;
uniform float uTime;
varying vec2 vUv, vWorld;
varying float vPhase;
void main() {
  float ph = aP.w;
  vec3 off = vec3(sin(uTime * 0.045 + ph) * aV.x, cos(uTime * 0.035 + ph) * aV.y, sin(uTime * 0.04 + ph) * aV.z);
  float rot = aS.z + sin(uTime * 0.02 + ph) * 0.035;
  float c = cos(rot), s = sin(rot);
  vec2 q = position.xy * aS.xy;
  vec3 w = aP.xyz + off + vec3(c * q.x - s * q.y, s * q.x + c * q.y, 0.0);
  vUv = position.xy; vWorld = w.xy; vPhase = ph;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.0);
}`;
const MIST_FRAG = /* glsl */`
uniform vec3 uColor;
uniform float uOpacity, uNightMix;
uniform vec4 uBounds;
varying vec2 vUv, vWorld;
varying float vPhase;
void main() {
  float wob = 1.0 + 0.16 * sin(vUv.x * 3.3 + vPhase * 2.0) * cos(vUv.y * 2.9 + vPhase);
  float a = 1.0 - smoothstep(0.0, 1.0, length(vUv) * wob);
  a *= a;
  // fade out towards the edge of the mapped area so no haze ever shows outside it
  float d = min(min(vWorld.x - uBounds.x, uBounds.z - vWorld.x), min(vWorld.y - uBounds.y, uBounds.w - vWorld.y));
  a *= smoothstep(0.0, 140.0, d);
  if (a < 0.004) discard;
  vec3 mistColor = uColor * mix(vec3(1.0), vec3(0.60, 0.68, 0.82), uNightMix);
  gl_FragColor = vec4(mistColor, a * uOpacity * mix(1.0, 0.68, uNightMix));
}`;

// Chimney smoke: one shared point system. The soft texture is generated once in the browser;
// particle rise, expansion, drift and fading are evaluated per-vertex on the GPU.
const SMOKE_VERT = /* glsl */`
attribute float aPhase, aSeed, aSize, aRise, aActive;
attribute float aBurst, aPeriod, aDuration, aOffset;
uniform float uTime, uSizeScale;
varying float vSmokeAlpha;
void main() {
  // Normal chimney/fire plumes recycle continuously. Burst emitters (muskets) only
  // create particles for a short duration, then wait for their individual interval.
  float continuousAge = fract(uTime * 0.22 + aPhase);
  float safePeriod = max(aPeriod, 0.1);
  float burstElapsed = mod(uTime + aOffset + aPhase * 0.12, safePeriod);
  float burstAge = clamp(burstElapsed / max(aDuration, 0.08), 0.0, 1.0);
  float age = mix(continuousAge, burstAge, aBurst);
  float burstActive = mix(1.0, 1.0 - step(aDuration, burstElapsed), aBurst);
  float fadeIn = smoothstep(0.0, 0.10, age);
  float fadeOut = 1.0 - smoothstep(0.76, 1.0, age);
  vSmokeAlpha = fadeIn * fadeOut * aActive * burstActive;
  vec3 p = position;
  float sway = sin(uTime * 0.72 + aSeed) * 0.22 * age
             + sin(uTime * 0.29 + aSeed * 1.71) * 0.14 * age;
  p.xy += vec2(0.40, 0.24) * age * age + vec2(sway, 0.0);                          // a gentle fixed drift, about 0.47 m over a puff's life
  p.y += 0.10 * age * age + cos(uTime * 0.43 + aSeed * 1.13) * 0.16 * age;
  p.z += aRise * age;
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  float diameter = aSize * mix(0.72, 2.25, smoothstep(0.0, 0.92, age));
  gl_PointSize = clamp(diameter * uSizeScale, 1.0, 64.0);
}`;
const SMOKE_FRAG = /* glsl */`
uniform sampler2D uSmoke;
uniform vec3 uSmokeColor;
uniform float uNightMix;
varying float vSmokeAlpha;
void main() {
  vec4 cloud = texture2D(uSmoke, gl_PointCoord);
  float alpha = cloud.a * vSmokeAlpha * 0.42;
  if (alpha < 0.006) discard;
  vec3 nightTint = mix(vec3(1.0), vec3(0.78, 0.82, 0.92), uNightMix);
  vec3 colour = uSmokeColor * nightTint * mix(0.90, 1.06, cloud.r);
  gl_FragColor = vec4(colour, alpha);
}`;

// Birds: one instanced mesh. The whole flight (a circle round a centre, with each bird's place in its flock) and
// the wing flapping are worked out here from the time uniform, so a flock costs one draw call and no CPU time.
const BIRD_VERT = /* glsl */`
attribute float aWing;                       // 0 at the body .. 1 at the wing tip
attribute vec4 aA, aB, aC, aD, aE;           // see planBirds in viewer_utils.js
uniform float uTime, uBirdScale, uNightMix;
varying vec3 vCol;
void main() {
  float th = aB.z + aB.y * uTime;                                   // angle round the loop
  float dirSign = aB.y >= 0.0 ? 1.0 : -1.0;
  float heading = th + dirSign * 1.5707963;                         // along the loop
  float flap = sin(uTime * aC.x * 6.2831853 + aC.z) * aC.y;
  vec3 p = position;
  p.z += flap * aWing * 0.45;                                       // wing tips lift and drop
  p.x -= abs(flap) * aWing * 0.05;                                  // and sweep back a touch
  p *= aA.w * uBirdScale;
  p += aE.xyz * uBirdScale;                                         // its place in the flock
  float bank = -dirSign * aC.w;                                     // lean into the turn
  float cb = cos(bank), sb = sin(bank);
  p.yz = vec2(p.y * cb - p.z * sb, p.y * sb + p.z * cb);
  float ch = cos(heading), sh = sin(heading);
  vec2 xy = vec2(ch * p.x - sh * p.y, sh * p.x + ch * p.y);
  vec3 w = vec3(aA.xy + aB.x * vec2(cos(th), sin(th)) + xy, aA.z + p.z + sin(uTime * 0.7 + aE.w) * 1.5);
  vec3 birdTint = mix(vec3(1.0), vec3(0.46, 0.54, 0.70), uNightMix);
  vCol = aD.rgb * mix(1.0, 1.0 - aD.a, aWing) * birdTint;            // darker wing tips on gulls and kites
  gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.0);
}`;
const BIRD_FRAG = /* glsl */`
varying vec3 vCol;
void main() { gl_FragColor = vec4(vCol, 1.0); }`;

// Transparent, tileable textures for the MapLibre road polygons. The underlying fill supplies
// the seasonal/material colour; these images add surface detail without building any 3D geometry.
function drawRoadPattern(kind, season = 'summer') {
  const S = 128, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const seeds = { earth: 101, mud: 211, gravel: 307, cobble: 401, asphalt: 503, ballast: 601 };
  const seasonSeed = { spring: 17, summer: 31, autumn: 47, winter: 73 }[season] || 31;
  const rnd = mulberry32((seeds[kind] || 701) + seasonSeed);
  const pick = a => a[Math.floor(rnd() * a.length)];
  const range = (a, b) => a + (b - a) * rnd();
  const wrapped = (x, y, r, draw) => {
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
      const X = x + dx, Y = y + dy;
      if (X > -r && X < S + r && Y > -r && Y < S + r) draw(X, Y);
    }
  };
  const speck = (col, alpha, rx, ry = rx) => {
    wrapped(rnd() * S, rnd() * S, Math.max(rx, ry) + 2, (x, y) => {
      ctx.fillStyle = `rgba(${col},${alpha})`;
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rnd() * Math.PI, 0, Math.PI * 2); ctx.fill();
    });
  };
  const stroke = (col, alpha, len, width) => {
    const x = rnd() * S, y = rnd() * S, a = rnd() * Math.PI * 2;
    const dx = Math.cos(a) * len, dy = Math.sin(a) * len;
    wrapped(x, y, len + width + 2, (X, Y) => {
      ctx.strokeStyle = `rgba(${col},${alpha})`; ctx.lineWidth = width; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + dx, Y + dy); ctx.stroke();
    });
  };

  if (kind === 'earth') {
    // Old carriage roads: compacted, weathered earth in muted olive-grey and taupe tones.
    // Lower contrast lets the terrain show through instead of making the road read as a brown stripe.
    for (let i = 0; i < 105; i++) speck(pick(['78,75,64', '94,89,75', '111,103,85', '126,117,98']), range(0.13, 0.27), range(2.0, 5.8), range(1.0, 3.0));
    for (let i = 0; i < 150; i++) speck(pick(['91,87,75', '112,105,88', '129,121,101', '82,80,70']), range(0.08, 0.19), range(0.55, 1.7), range(0.45, 1.2));
    for (let i = 0; i < 30; i++) stroke(pick(['77,73,62', '103,96,79', '130,120,98']), range(0.10, 0.22), range(4, 12), range(0.55, 1.25));
    // A few softly contrasting stones retain a natural gravelly surface.
    for (let i = 0; i < 28; i++) speck(pick(['153,146,126', '135,130,113', '112,108,94']), range(0.12, 0.22), range(0.8, 1.9), range(0.6, 1.3));
  } else if (kind === 'mud') {
    // Track surface: subdued wheel-worn earth, avoiding the previous strong chocolate-brown contrast.
    for (let i = 0; i < 115; i++) speck(pick(['57,57,49', '70,67,56', '84,79,65', '101,93,75']), range(0.22, 0.40), range(2.8, 7.8), range(1.5, 4.2));
    for (let i = 0; i < 175; i++) speck(pick(['66,65,55', '86,81,67', '106,97,77', '120,110,89']), range(0.10, 0.24), range(0.65, 1.9), range(0.5, 1.3));
    for (let i = 0; i < 38; i++) stroke(pick(['58,57,49', '78,74,61', '106,97,77']), range(0.14, 0.28), range(6, 19), range(0.7, 1.6));
    for (let i = 0; i < 24; i++) speck(pick(['145,137,115', '157,149,127']), range(0.08, 0.16), range(1.1, 3.0), range(0.7, 1.8));
  } else if (kind === 'gravel' || kind === 'ballast') {
    const palette = kind === 'ballast'
      ? ['76,73,67', '100,96,87', '126,120,107', '57,57,53']
      : ['111,99,80', '143,128,104', '166,151,126', '87,78,66'];
    for (let i = 0; i < (kind === 'ballast' ? 170 : 135); i++) {
      const x = rnd() * S, y = rnd() * S, rx = range(1.1, kind === 'ballast' ? 3.8 : 3.1), ry = rx * range(0.55, 0.9);
      wrapped(x, y, rx + 2, (X, Y) => {
        ctx.fillStyle = `rgba(${pick(palette)},${range(0.30, 0.62)})`;
        ctx.beginPath(); ctx.ellipse(X, Y, rx, ry, rnd() * Math.PI, 0, Math.PI * 2); ctx.fill();
      });
    }
  } else if (kind === 'cobble') {
    const cols = 18, rows = 18, cw = S / cols, ch = S / rows;
    for (let j = -1; j <= rows; j++) for (let i = -1; i <= cols; i++) {
      const x = i * cw + (j % 2 ? cw * 0.5 : 0) + cw * 0.5;
      const y = j * ch + ch * 0.5;
      const w = cw * range(0.72, 0.88), h = ch * range(0.62, 0.78), rot = range(-0.09, 0.09);
      const tone = pick(['133,126,113', '157,149,134', '181,171,153', '111,107,99']);
      wrapped(x, y, cw, (X, Y) => {
        ctx.save(); ctx.translate(X, Y); ctx.rotate(rot);
        ctx.fillStyle = `rgba(47,43,37,0.58)`;
        ctx.beginPath(); ctx.roundRect(-w / 2 - 0.7, -h / 2 - 0.7, w + 1.4, h + 1.4, 2.3); ctx.fill();
        ctx.fillStyle = `rgba(${tone},0.78)`;
        ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 2); ctx.fill();
        ctx.strokeStyle = 'rgba(220,211,191,0.20)'; ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.moveTo(-w * 0.34, -h * 0.25); ctx.lineTo(w * 0.28, -h * 0.25); ctx.stroke();
        ctx.restore();
      });
    }
  } else if (kind === 'asphalt') {
    // Fine, low-contrast aggregate over the same neutral slate-grey as the bridge road surface.
    for (let i = 0; i < 390; i++) speck(pick(['54,57,63', '72,75,81', '94,97,103', '116,119,125']), range(0.07, 0.15), range(0.35, 1.05), range(0.35, 0.85));
    for (let i = 0; i < 28; i++) stroke('42,45,51', range(0.04, 0.09), range(2, 6), range(0.35, 0.7));
  }
  // Small, material-aware seasonal cues keep the four variants distinct without changing the road geometry.
  if (season === 'winter') {
    for (let i = 0; i < 34; i++) speck('224,232,232', range(0.12, 0.24), range(1.0, 2.8), range(0.7, 1.5));
  } else if (season === 'autumn') {
    for (let i = 0; i < 24; i++) speck(pick(['154,91,43', '177,111,48', '119,73,42']), range(0.16, 0.28), range(1.0, 2.2), range(0.6, 1.3));
  } else if (season === 'spring') {
    for (let i = 0; i < 18; i++) speck(pick(['91,112,68', '129,145,91']), range(0.10, 0.20), range(0.8, 1.8), range(0.6, 1.1));
  }
  ctx.globalAlpha = 1;
  return ctx.getImageData(0, 0, S, S);
}

// Seamless value-noise texture for the water ripples.
function makeNoiseTexture(size = 128) {
  const rnd = mulberry32(7);
  const octaves = [[8, 0.5], [16, 0.3], [32, 0.2]].map(([cells, w]) => ({ cells, w, g: Float32Array.from({ length: cells * cells }, rnd) }));
  const smooth = t => t * t * (3 - 2 * t);
  const v = new Float32Array(size * size);
  let lo = Infinity, hi = -Infinity;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let sum = 0;
    for (const { cells: c, w, g } of octaves) {
      const fx = x / size * c, fy = y / size * c, x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = smooth(fx - x0), ty = smooth(fy - y0);
      const a = g[(y0 % c) * c + x0 % c], b = g[(y0 % c) * c + (x0 + 1) % c];
      const d = g[((y0 + 1) % c) * c + x0 % c], e = g[((y0 + 1) % c) * c + (x0 + 1) % c];
      sum += w * ((a * (1 - tx) + b * tx) * (1 - ty) + (d * (1 - tx) + e * tx) * ty);
    }
    v[y * size + x] = sum; lo = Math.min(lo, sum); hi = Math.max(hi, sum);
  }
  const data = new Uint8Array(size * size);
  for (let i = 0; i < data.length; i++) data[i] = Math.round((v[i] - lo) / (hi - lo) * 255);
  const tex = new THREE.DataTexture(data, size, size, THREE.RedFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true; tex.unpackAlignment = 1; tex.needsUpdate = true;
  return tex;
}

// Soft, irregular cloud alpha for chimney smoke. Several overlapping Gaussian lobes give
// it a broken, billowing outline rather than the hard edge of a plain circular sprite.
function makeSmokeTexture(size = 128) {
  const rnd = mulberry32(7319);
  const lobes = [{ x: 0.50, y: 0.50, r: 0.27, a: 0.62 }];
  for (let i = 0; i < 10; i++) lobes.push({
    x: 0.23 + rnd() * 0.54, y: 0.20 + rnd() * 0.60,
    r: 0.10 + rnd() * 0.17, a: 0.20 + rnd() * 0.34,
  });
  const noiseSize = 16, noise = Float32Array.from({ length: noiseSize * noiseSize }, rnd);
  const data = new Uint8Array(size * size * 4);
  const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / (size - 1), v = y / (size - 1);
    let density = 0;
    for (const l of lobes) {
      const dx = (u - l.x) / l.r, dy = (v - l.y) / (l.r * 1.18);
      density += l.a * Math.exp(-2.2 * (dx * dx + dy * dy));
    }
    const gx = u * (noiseSize - 1), gy = v * (noiseSize - 1);
    const ix = Math.min(noiseSize - 2, Math.floor(gx)), iy = Math.min(noiseSize - 2, Math.floor(gy));
    const fx = gx - ix, fy = gy - iy;
    const n0 = noise[iy * noiseSize + ix] * (1 - fx) + noise[iy * noiseSize + ix + 1] * fx;
    const n1 = noise[(iy + 1) * noiseSize + ix] * (1 - fx) + noise[(iy + 1) * noiseSize + ix + 1] * fx;
    const n = n0 * (1 - fy) + n1 * fy;
    const edge = smooth((Math.min(u, 1 - u, v, 1 - v) + 0.025) / 0.20);
    const alpha = Math.max(0, Math.min(0.72, smooth((density * (0.78 + n * 0.42) - 0.10) / 0.54) * 0.66 * edge));
    const i = (y * size + x) * 4;
    const shade = Math.round(235 + n * 20);
    data[i] = data[i + 1] = data[i + 2] = shade;
    data[i + 3] = Math.round(alpha * 255);
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true; tex.unpackAlignment = 1; tex.needsUpdate = true;
  return tex;
}

// earcut-style adapter around Three's triangulator
function triangulate(flat, holes) {
  const pts = [];
  for (let i = 0; i < flat.length; i += 2) pts.push(new THREE.Vector2(flat[i], flat[i + 1]));
  const ends = [...holes, pts.length];
  const faces = THREE.ShapeUtils.triangulateShape(pts.slice(0, ends[0]), holes.map((h, k) => pts.slice(h, ends[k + 1])));
  const out = [];
  for (const f of faces) out.push(f[0], f[1], f[2]);
  return out;
}

// ============================================================ main
export { Uni, vec3Array, leafBroad, leafBroadTarget, leafConif, leafConifTarget, trunkRGB, waterColour, waterColourTarget, waterHi, waterHiTarget, waterLo, waterLoTarget, waterStrength, waterStrengthTarget, TREE_VERT, TREE_FRAG, WATER_VERT, WATER_FRAG, MIST_VERT, MIST_FRAG, SMOKE_VERT, SMOKE_FRAG, BIRD_VERT, BIRD_FRAG, drawRoadPattern, makeNoiseTexture, makeSmokeTexture, triangulate };
