// The orbits. Each ring hangs on its own pivot, so a galaxy "look" can tip it, sink it or lift it
// (GALAXY_LOOKS), and the line itself has a style (LINE_STYLES). Lines have real screen-space width
// (not 1px GL lines); brightness is baked per vertex: brighter near, dim far, hidden behind the head,
// with a light trail behind each memento. On localhost: G cycles looks, O cycles line styles.
import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';

const SEG = 360;
const TAU = Math.PI * 2;
const MAX_CUTS = 10;    // how many places a ring can start being carved from (see `cuts`)
// how far the carving has got at angle `a` on ring `r`: cut 0..1 (open), tip 0..1 (the hot point where it's running)
const angDist = (x, y) => { const d = Math.abs(x - y) % TAU; return Math.min(d, TAU - d); };
function carve(r, a) {
  if (r.draw >= 1) return [1, 0];
  let cut = 0, tip = 0, deep = 0;   // deep: carved a while ago by some cut (so a tip running into it has met it)
  for (const c of r.cuts) {
    const reach = Math.max(0, r.draw - c.t0) * r.cutSpeed;
    if (reach <= 0) continue;
    const e = reach - angDist(a, c.a);
    cut = Math.max(cut, smooth(-0.015, 0.015, e));
    if (e > 0.12) deep = 1;
    else if (e > -0.03) tip = Math.max(tip, Math.exp(-((e / 0.07) ** 2)));
  }
  return [cut, deep ? 0 : tip];
}
const COL = new THREE.Color(0xf3d6b4);
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

// how each ring sits: inc = how far it's tipped (radians), node = which way, y = its height.
// elev = how high the camera sits (fraction of its distance), fov = lens.
export const GALAXY_LOOKS = {
  disk: { label: 'Flat disk (now)', elev: 0.13, fov: 35, ring: () => ({ inc: 0, node: 0, y: 0 }) },
  orrery: { label: 'Orrery: every orbit tipped a little, its own way', elev: 0.17, fov: 35,
    ring: (i) => ({ inc: 0.09 + 0.06 * ((i * 3) % 4), node: i * 2.15, y: 0 }) },
  gyroscope: { label: 'Gyroscope: orbits at steep angles, crossing round the head', elev: 0.1, fov: 38,
    ring: (i) => ({ inc: [0.15, 0.55, 1.0, 0.35, 0.8, 1.2, 0.6][i % 7], node: i * 0.95, y: 0 }) },
  well: { label: 'Gravity well: the inner orbits sink, a bowl round the head', elev: 0.24, fov: 35,
    ring: (i, n) => ({ inc: 0, node: 0, y: -1.7 * Math.pow(1 - i / (n - 1), 1.6) + 0.35 }) },
  // fit: how much of the width the camera keeps in frame (10.6 = the whole outer orbit, with a little room)
  lowangle: { label: 'Low angle: just above the disk, wide lens', elev: 0.065, fov: 46, fit: 10.6, ring: () => ({ inc: 0, node: 0, y: 0 }) },
};
export const LINE_STYLES = {
  gas: { label: 'Gas: a band of glowing gas round each orbit, drifting, a fine bright thread in it', rail: 1, gas: true },
  gasbare: { label: 'Gas only: just the drifting bands, no thread', rail: 1, gas: true, noRail: true },
  engraved: { label: 'Engraved: line, dotted hairline, ticks', rail: 1.5, dots: true, minor: true, major: true },
  clean: { label: 'Clean: one stronger line, nothing else', rail: 2.3 },
  halo: { label: 'Halo: a fine bright core in a soft wide glow', rail: 1.2, halo: 8 },
  dashed: { label: 'Dashed: a broken line, a few long ticks', rail: 1.7, dashed: true, major: true },
};

// a band of gas round an orbit: soft across its width, broken into wisps by noise that drifts along the orbit.
// uForm 0..1: it condenses, from faint scattered wisps spread wide to a tight glowing band with a thread in it
const gasVert = /* glsl */ `
varying vec2 vP;
void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const gasFrag = /* glsl */ `
uniform float uR, uForm, uTime, uOp, uGlow, uFlash, uSeed, uLit, uThread;
uniform float uCA[${MAX_CUTS}], uCT[${MAX_CUTS}], uCN, uCS;   // the cuts it's carved from (angles, start times), how many, how fast
varying vec2 vP;
float h(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a * n3(p); p = p * 2.07 + 3.1; a *= .5; } return s; }
void main(){
  float r = length(vP), a = atan(vP.y, vP.x);
  float form = clamp(uForm, 0., 1.);
  // drifting along the orbit (noise sampled round a circle, so there's no seam)
  float b = a - uTime * .35 / sqrt(uR);
  vec3 q = vec3(cos(b) * uR * .55, sin(b) * uR * .55, r * 1.6) + uSeed;
  float n = fbm(q + vec3(0., 0., uTime * .05));
  float n2 = fbm(q * 2.3 + 7.);
  // carved into space: cuts start at a few points and run both ways along the orbit with a white-hot tip until they
  // meet. How far behind the nearest front this point is (e): the light seeps out of the cut the longer it's been open
  float ra = -a, e = -1., tip = 0., deep = 0.;                      // (the mesh lies flipped, so its angle runs backwards)
  if (form >= 1.) e = 9.;
  else for (int i = 0; i < ${MAX_CUTS}; i++) {
    if (float(i) >= uCN) break;
    float reach = max(0., form - uCT[i]) * uCS;
    if (reach <= 0.) continue;
    float d = abs(mod(ra - uCA[i] + 3.14159265, 6.2831853) - 3.14159265);
    float ei = reach - d;
    e = max(e, ei);
    if (ei > .12) deep = 1.;
    else if (ei > -.03) tip = max(tip, exp(-pow(ei / .07, 2.)));
  }
  tip *= 1. - deep;
  float cut = smoothstep(-.015, .015, e);
  float seep = smoothstep(0., .9, e);                               // how long this stretch of cut has been open
  float spread = mix(.06, .18 + .4 * n2, seep);                     // the light spreading out from the cut
  float off = (n2 - .5) * .25 * seep;                               // and wandering off it as it does
  float dr = (r - uR - off) / spread;
  float band = exp(-dr * dr * 1.8);
  // broken up into wisps and gaps, so it reads as gas, not a tube
  float wisps = smoothstep(mix(.6, .46, seep), .95, n * (.7 + .5 * band));
  float gas = band * wisps * seep * (1. + .8 * (1. - seep) * cut);  // it seeps out bright, then settles
  float line = exp(-pow((r - uR) / .02, 2.));
  float thread = line * cut * (.25 + .75 * smoothstep(.35, .7, n)) * uThread + line * tip * 5.;
  vec3 warm = vec3(1., .74, .52), hot = vec3(1., .92, .82), cool = vec3(.62, .68, .9);
  vec3 col = mix(mix(cool, warm, smoothstep(.3, .7, n2)), hot, wisps * band * .6);
  col *= (gas * .32 + thread * .55) * uLit * (1. + uGlow * .8 + uFlash * .6);
  gl_FragColor = vec4(col * uOp, 1.);
}`;

export function createOrbits(count, { tiltX = 0.22, tiltZ = -0.035, headY = 0.1, headScale = 1, pr = 1, look = 'disk', lines = 'engraved' } = {}) {
  const group = new THREE.Group();
  group.rotation.set(tiltX, 0, tiltZ);
  group.updateMatrixWorld(true);
  const res = new THREE.Vector2(innerWidth * pr, innerHeight * pr);
  const mats = [];
  const mat = (width) => {
    const m = new LineMaterial({
      color: 0xffffff, linewidth: width * pr, vertexColors: true, worldUnits: false,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 1,
    });
    m.resolution.copy(res);
    mats.push(m);
    return m;
  };

  const v = new THREE.Vector3();
  // how visible a point on a ring is: near side bright, far side dim, hidden behind the head
  const weight = (pivot, x, z) => {
    v.set(x, 0, z).applyMatrix4(pivot.matrixWorld);
    const depth = 0.42 + 0.58 * smooth(-6, 5, v.z);
    let occ = 1;
    if (v.z < -0.2) occ = 0.4 + 0.6 * smooth(0.7 * headScale, 1.5 * headScale, Math.hypot(v.x, (v.y - headY) * 0.75));
    return depth * occ;
  };

  const rings = [];
  for (let i = 0; i < count; i++) {
    const radius = 2.9 + i * 1.0;
    const pivot = new THREE.Group();
    group.add(pivot);
    const ring = {
      radius, speed: 0.32 * Math.pow(radius, -1.5), size: 1.85 + i * 0.05,
      group: pivot, pivot, draw: 0, glow: 0, flash: 0, angle: 0, w: new Float32Array(SEG + 1),   // flash: lit up as it forms
      cur: { inc: 0, node: 0, y: 0 }, tgt: { inc: 0, node: 0, y: 0 },
      lit: 1.22 - i * 0.07,   // the head is the sun: inner orbits catch more of its light
      trailOn: 1,             // the light trail behind its picture (main.js keeps it off until the picture's there)
    };
    // how it's carved (as `draw` goes 0..1): a few cuts start at scattered points, at slightly different moments, and
    // each runs outward both ways along the orbit with a hot tip until they meet; light then seeps out of the cut
    {
      const rnd = (n) => { const s = Math.sin(n * 12.9898 + i * 78.233) * 43758.5453; return s - Math.floor(s); };
      const n = Math.min(MAX_CUTS, 4 + i);
      ring.cuts = Array.from({ length: n }, (_, j) => ({ a: ((j + 0.15 + 0.7 * rnd(j + 1)) / n) * TAU, t0: 0.3 * rnd(j + 31) }));
      const as = ring.cuts.map((c) => c.a).sort((x, y) => x - y);
      const gap = Math.max(...as.map((a, j) => (j ? a - as[j - 1] : a + TAU - as[as.length - 1])));
      ring.cutSpeed = (gap / 2 + 0.05) / (0.8 - 0.3);   // radians per unit of `draw`: all joined up by draw 0.8
    }

    // main rail (+ a wide soft copy of it for the halo style; they share the geometry)
    const pts = [], cols = [];
    for (let k = 0; k <= SEG; k++) { const a = (k / SEG) * TAU; pts.push(Math.cos(a) * radius, 0, Math.sin(a) * radius); cols.push(0, 0, 0); }
    const g = new LineGeometry();
    g.setPositions(pts); g.setColors(cols);
    ring.rail = new Line2(g, mat(1.5));
    ring.rail.computeLineDistances();
    ring.halo = new Line2(g, mat(8));
    ring.colBuf = g.attributes.instanceColorStart.data;

    // dotted hairline just inside, graduations just outside (minor every 5°, major every 30°)
    const seg = (list) => {
      const P = [], C = [];
      for (const [a0, r0, a1, r1, b] of list) {
        P.push(Math.cos(a0) * r0, 0, Math.sin(a0) * r0, Math.cos(a1) * r1, 0, Math.sin(a1) * r1);
        C.push(0, 0, 0, 0, 0, 0);
      }
      const geo = new LineSegmentsGeometry(); geo.setPositions(P); geo.setColors(C);
      const obj = new LineSegments2(geo, mat(1.1));
      obj.userData = { list, n: list.length };
      return obj;
    };
    const dots = [], minor = [], major = [];
    for (let k = 0; k < SEG; k += 3) { const a = (k / SEG) * TAU; dots.push([a, radius - 0.075, a + (1.1 / SEG) * TAU, radius - 0.075, 0.42]); }
    for (let d = 0; d < 360; d += 5) {
      const a = (d / 360) * TAU;
      if (d % 30 === 0) major.push([a, radius - 0.13, a, radius + 0.15, 0.6]);
      else minor.push([a, radius + 0.02, a, radius + 0.075, 0.38]);
    }
    ring.dots = seg(dots); ring.minor = seg(minor); ring.major = seg(major);
    // drawn after the pictures (renderOrder) and depth-tested against them, so each picture is threaded on its orbit
    for (const o of [ring.halo, ring.rail, ring.dots, ring.minor, ring.major]) { o.frustumCulled = false; o.renderOrder = 5; pivot.add(o); }

    // the gas band (LINE_STYLES gas): a flat annulus in the orbit's plane
    ring.gasU = { uR: { value: radius }, uForm: { value: 0 }, uTime: { value: 0 }, uOp: { value: 1 }, uGlow: { value: 0 },
      uFlash: { value: 0 }, uSeed: { value: i * 13.7 }, uLit: { value: ring.lit }, uThread: { value: 1 },
      uCA: { value: Array.from({ length: MAX_CUTS }, (_, j) => ring.cuts[j]?.a ?? 0) },
      uCT: { value: Array.from({ length: MAX_CUTS }, (_, j) => ring.cuts[j]?.t0 ?? 0) },
      uCN: { value: ring.cuts.length }, uCS: { value: ring.cutSpeed } };
    ring.gas = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.3, radius - 2.4), radius + 2.4, 256, 1), new THREE.ShaderMaterial({
      uniforms: ring.gasU, vertexShader: gasVert, fragmentShader: gasFrag,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
    ring.gas.rotation.x = -Math.PI / 2;
    ring.gas.renderOrder = 4;
    ring.gas.frustumCulled = false;
    pivot.add(ring.gas);
    rings.push(ring);
  }

  // re-bake the per-vertex brightness after the rings move
  function bake() {
    group.updateMatrixWorld(true);
    for (const r of rings) {
      for (let k = 0; k <= SEG; k++) { const a = (k / SEG) * TAU; r.w[k] = weight(r.pivot, Math.cos(a) * r.radius, Math.sin(a) * r.radius); }
      for (const o of [r.dots, r.minor, r.major]) {
        const arr = o.geometry.attributes.instanceColorStart.data.array;
        o.userData.list.forEach(([a0, r0, a1, r1, b], j) => {
          const w0 = weight(r.pivot, Math.cos(a0) * r0, Math.sin(a0) * r0) * b, w1 = weight(r.pivot, Math.cos(a1) * r1, Math.sin(a1) * r1) * b;
          arr.set([COL.r * w0, COL.g * w0, COL.b * w0, COL.r * w1, COL.g * w1, COL.b * w1], j * 6);
        });
        o.geometry.attributes.instanceColorStart.data.needsUpdate = true;
      }
    }
  }
  const place = (r) => {
    const { inc, node, y } = r.cur;
    r.pivot.rotation.set(inc * Math.cos(node), 0, inc * Math.sin(node));
    r.pivot.position.y = y;
  };
  let lookKey = GALAXY_LOOKS[look] ? look : 'disk', moving = false;
  function setLook(key, instant = false) {
    if (!GALAXY_LOOKS[key]) return;
    lookKey = key;
    rings.forEach((r, i) => {
      Object.assign(r.tgt, GALAXY_LOOKS[key].ring(i, count));
      if (instant) { Object.assign(r.cur, r.tgt); place(r); }
    });
    if (instant) bake(); else moving = true;
  }
  let style = LINE_STYLES[lines] ? lines : 'engraved';
  function setLineStyle(key) {
    if (!LINE_STYLES[key]) return;
    style = key;
    const s = LINE_STYLES[key];
    for (const r of rings) {
      r.rail.material.linewidth = s.rail * pr;
      r.rail.material.dashed = !!s.dashed;
      r.rail.material.dashSize = 0.22; r.rail.material.gapSize = 0.16; r.rail.material.needsUpdate = true;
      r.halo.visible = !!s.halo; if (s.halo) r.halo.material.linewidth = s.halo * pr;
      r.dots.visible = !!s.dots; r.minor.visible = !!s.minor; r.major.visible = !!s.major;
      r.gas.visible = !!s.gas; r.rail.visible = !s.gas;
      r.gasU.uThread.value = s.noRail ? 0 : 1;
    }
  }
  setLook(lookKey, true);
  setLineStyle(style);

  // now and then a comet: a bright spark that runs part way round one orbit and fades
  let comet = null, cometIn = 4;
  const api = { comets: true };
  function stepComet(dt) {
    if (!api.comets) { comet = null; return; }
    if (!comet && (cometIn -= dt) <= 0) {
      comet = { r: rings[(Math.random() * count) | 0], a: Math.random() * TAU, v: 1.8 + Math.random() * 1.2, life: 0, dur: 1.4 + Math.random() * 0.8 };
      cometIn = 5 + Math.random() * 7;
    }
    if (comet) { comet.life += dt; comet.a += comet.v * dt; if (comet.life > comet.dur) comet = null; }
  }

  // per frame: morph toward the look, reveal, hover glow, the trail behind each memento
  let clock = 0;
  function update(lookAmt, hoverAny, dt = 1 / 60) {
    stepComet(dt);
    clock += dt;
    if (LINE_STYLES[style].gas) for (const r of rings) {
      const u = r.gasU;
      u.uTime.value = clock; u.uForm.value = r.draw; u.uGlow.value = r.glow; u.uFlash.value = r.flash;
      u.uOp.value = lookAmt * (1 - 0.5 * hoverAny * (1 - r.glow));
    }
    if (moving) {
      const k = 1 - Math.exp(-2.4 * dt);
      let left = 0;
      for (const r of rings) {
        for (const p of ['inc', 'node', 'y']) { r.cur[p] += (r.tgt[p] - r.cur[p]) * k; left = Math.max(left, Math.abs(r.tgt[p] - r.cur[p])); }
        place(r);
      }
      bake();
      if (left < 1e-3) moving = false;
    }
    for (const r of rings) {
      // the whole ring is always there; it's how much of it has manifested (per point, below) that changes
      r.rail.geometry.instanceCount = r.draw > 0 ? SEG : 0;
      for (const o of [r.dots, r.minor, r.major]) o.geometry.instanceCount = r.draw > 0 ? o.userData.n : 0;
      const dim = 1 - 0.5 * hoverAny * (1 - r.glow);
      const op = lookAmt * dim, ticks = smooth(0.5, 1, r.draw);
      r.rail.material.opacity = op;
      // the light seeping out of the cut: the soft glow comes up behind the carving, swells wide and bright, and
      // settles back to its usual self once the ring is whole
      const seep = smooth(0.15, 0.85, r.draw), swell = Math.sin(Math.PI * smooth(0.25, 1, r.draw));
      r.halo.material.opacity = op * (0.16 * seep + 0.3 * swell + 0.2 * r.flash);
      if (LINE_STYLES[style].halo) r.halo.material.linewidth = LINE_STYLES[style].halo * pr * (1 + 0.9 * swell);
      r.dots.material.opacity = op * (0.75 + 0.5 * r.glow) * ticks;
      r.minor.material.opacity = r.major.material.opacity = op * (0.75 + 0.6 * r.glow) * ticks;

      const arr = r.colBuf.array, base = 0.36 + 0.3 * r.glow + 0.9 * r.flash;
      const head = ((r.angle % TAU) + TAU) % TAU;
      const cm = comet && comet.r === r ? comet : null;
      const ch = cm ? ((cm.a % TAU) + TAU) % TAU : 0, cf = cm ? Math.sin(Math.PI * cm.life / cm.dur) : 0;
      for (let k = 0; k <= SEG; k++) {
        const a = (k / SEG) * TAU;
        const behind = (((head - a) % TAU) + TAU) % TAU;
        const ahead = TAU - behind;
        let trail = (Math.exp(-behind / 0.55) * (1.5 + 1.2 * r.glow) + Math.exp(-ahead / 0.05) * 0.5) * r.trailOn;
        if (cm) { const cb = (((ch - a) % TAU) + TAU) % TAU; trail += (Math.exp(-cb / 0.3) * 2.2 + Math.exp(-(TAU - cb) / 0.02)) * cf; }
        const [cut, tip] = carve(r, a);
        const b = r.w[k] * (base + trail * (0.45 + 0.55 * r.w[k])) * r.lit * cut;
        const hot = tip * (0.5 + 0.5 * r.w[k]) * 2.4;            // the running tip: white hot
        const R = COL.r * b + hot, G = COL.g * b + hot, B = COL.b * b + hot * 0.9;
        if (k < SEG) { arr[k * 6] = R; arr[k * 6 + 1] = G; arr[k * 6 + 2] = B; }
        if (k > 0) { arr[(k - 1) * 6 + 3] = R; arr[(k - 1) * 6 + 4] = G; arr[(k - 1) * 6 + 5] = B; }
      }
      r.colBuf.needsUpdate = true;
    }
  }
  function setSize(w, h) { for (const m of mats) m.resolution.set(w * pr, h * pr); }
  Object.assign(api, { group, rings, update, setSize, setLook, setLineStyle });
  Object.defineProperties(api, { look: { get: () => lookKey }, lines: { get: () => style } });
  return api;
}
