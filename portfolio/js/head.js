// The sun: a point-cloud head.
// Uses a real scan (site.headModel) when present, otherwise a sculpted stand-in.
import * as THREE from 'three';

const vert = /* glsl */ `
uniform float uTime, uForm, uSize, uPR, uDisperse, uFade, uNeck, uBang, uHeat;
attribute vec3 aNormal;
attribute vec3 aBurst;
attribute vec4 aRand;
attribute vec3 aColor;
varying float vA;
varying float vRim;
varying vec3 vCol;
float easeIO(float t){ return t < .5 ? 4.*t*t*t : 1. - pow(-2.*t + 2., 3.) / 2.; }
void main(){
  // formation: the bang flings every point out of the centre (uBang), white hot; then, one by one, they
  // swirl back in and settle into the face (uForm), cooling into the photo's colours as they land: it develops
  float f = clamp((uForm - aRand.x * .55) / .45, 0., 1.);
  float e = easeIO(f);
  vec3 blast = aBurst * (.5 + aRand.y * .55) * uBang;              // a hot cloud round the centre, not lost in the debris
  float sw = (1. - e) * (1.4 + aRand.z * 1.2);                      // still swirling round the centre
  blast.xz = mat2(cos(sw), -sin(sw), sin(sw), cos(sw)) * blast.xz;
  vec3 p = mix(blast, position, e);
  p += aNormal * sin(uTime * .7 + aRand.z * 6.2831) * .006;
  p += (normalize(aBurst) * .6 + aNormal * .4) * uDisperse * (.3 + aRand.y * 1.4);

  vec4 mv = modelViewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * mv;

  vec3 n = normalize(normalMatrix * aNormal);
  float facing = dot(n, normalize(-mv.xyz));
  float front = smoothstep(-.2, .35, facing);
  float rim = pow(1. - clamp(abs(facing), 0., 1.), 3.);
  float tw = .78 + .22 * sin(uTime * (1. + aRand.w * 2.5) + aRand.z * 40.);
  float neck = mix(1., smoothstep(-1.62, -.85, position.y), uNeck);
  // in flight: no face to light yet, just hot embers; landed: the head as it was
  float lit = (.1 + .9 * front) * tw * neck * (1. + rim * front * .8);
  // packed tight and hot at the bang they'd white the screen out; spread out and cooling they need to be brighter to read
  float ember = (.35 + .65 * aRand.w) * (1. - e * .6) * (1.5 - uHeat);
  vA = mix(ember, lit, smoothstep(.55, 1., e)) * smoothstep(0., .02, uBang) * uFade;
  vRim = rim * front * e;
  vec3 hot = mix(vec3(1., .38, .12), vec3(1., .9, .75), uHeat * (.5 + .5 * aRand.w));
  vCol = mix(hot, aColor, smoothstep(.35, 1., e));
  gl_PointSize = uSize * (.55 + aRand.y * .9) * uPR / -mv.z * (1. + (1. - f) * (.9 - .5 * uHeat));
}`;

const frag = /* glsl */ `
uniform vec3 uRim;
uniform float uBright, uRimMix, uGain;
varying float vA;
varying float vRim;
varying vec3 vCol;
void main(){
  vec2 c = gl_PointCoord - .5;
  float d = length(c);
  if (d > .5) discard;
  float a = 1. - smoothstep(0., .5, d);
  a *= a;
  vec3 col = mix(vCol, uRim, clamp(vRim, 0., 1.) * uRimMix);
  gl_FragColor = vec4(col * uBright, a * vA * uGain);
}`;

export async function createHead(cfg = {}) {
  let data = null;
  if (cfg.headImage) {
    try { data = await sampleImage(cfg.headImage); }
    catch (e) { console.warn('Head photo failed to load — using stand-in.', e); }
  }
  if (!data && cfg.headModel) {
    try { data = await sampleModel(cfg.headModel, cfg.headModelRotation || [0, 0, 0], 60000); }
    catch (e) { console.warn('Head scan failed to load — using stand-in.', e); }
  }
  if (!data) data = sampleProcedural(24000);
  return build(data);
}

/* ── a photo, cut out and pushed into relief ── */

async function sampleImage(url) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('missing ' + url)); i.src = url; });
  const w = img.naturalWidth, h = img.naturalHeight;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, w, h).data;

  // background = transparent, or near-white and connected to the edge (so pale hair survives)
  const bg = new Uint8Array(w * h);
  const white = (i) => px[i * 4 + 3] < 20 || (px[i * 4] > 232 && px[i * 4 + 1] > 232 && px[i * 4 + 2] > 232);
  const stack = [];
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  while (stack.length) {
    const i = stack.pop();
    if (bg[i] || !white(i)) continue;
    bg[i] = 1;
    const x = i % w;
    if (x > 0) stack.push(i - 1);
    if (x < w - 1) stack.push(i + 1);
    if (i >= w) stack.push(i - w);
    if (i < w * (h - 1)) stack.push(i + w);
  }
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h && !bg[y * w + x] && px[(y * w + x) * 4 + 3] > 20;
  // trim the light fringe left by the cut-out
  const keep = (x, y) => inside(x, y) && inside(x - 2, y) && inside(x + 2, y) && inside(x, y - 2) && inside(x, y + 2);

  let x0 = w, x1 = 0, y0 = h, y1 = 0;
  const left = new Int32Array(h).fill(-1), right = new Int32Array(h).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!keep(x, y)) continue;
    if (left[y] < 0) left[y] = x;
    right[y] = x;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 <= x0) throw new Error('nothing left after removing the background');

  // average hair colour from the top band, for the back of the head
  let hr = 0, hg = 0, hb = 0, hn = 0;
  for (let y = y0; y < y0 + (y1 - y0) * 0.18; y++) for (let x = left[y]; x >= 0 && x <= right[y]; x++) {
    const i = (y * w + x) * 4; hr += px[i]; hg += px[i + 1]; hb += px[i + 2]; hn++;
  }
  const hair = [hr / hn / 255, hg / hn / 255, hb / hn / 255];

  const H = 2.75, s = H / (y1 - y0), cxImg = (x0 + x1) / 2, top = 1.2;
  const step = Math.max(1, (y1 - y0) / 380);
  const P = [], N = [], C = [];
  const lin = (v) => Math.pow(v / 255, 1.15);
  for (let fy = y0; fy <= y1; fy += step) {
    const y = Math.round(fy), L = left[y], R = right[y];
    if (L < 0) continue;
    const half = Math.max(1, (R - L) / 2), mid = (L + R) / 2;
    const vy = (fy - y0) / (y1 - y0);
    for (let fx = L; fx <= R; fx += step) {
      const x = Math.round(fx);
      if (!keep(x, y)) continue;
      const i = (y * w + x) * 4;
      const ox = (Math.random() - 0.5) * step, oy = (Math.random() - 0.5) * step;
      const X = (fx + ox - cxImg) * s, Y = top - (fy + oy - y0) * s;
      const nx = Math.max(-1, Math.min(1, (fx - mid) / half));
      const bulge = Math.sqrt(Math.max(0, 1 - nx * nx));
      const round = 0.65 + 0.35 * Math.sin(Math.PI * Math.min(1, vy * 1.15));
      const lum = (px[i] + px[i + 1] + px[i + 2]) / 765;
      const Z = bulge * half * s * 0.78 * round + (lum - 0.5) * 0.05;
      const nn = Math.hypot(nx, 0.25, bulge) || 1;
      P.push(X, Y, Z); N.push(nx / nn, 0.25 / nn, bulge / nn);
      C.push(lin(px[i]), lin(px[i + 1]), lin(px[i + 2]));
      // a sparser shell for the back of the head: hair, then dark below the ears
      if (Math.random() < 0.3) {
        const k = vy < 0.62 ? 0.5 : 0.12;
        P.push(X * 0.96, Y, -Z * 0.85 - 0.06); N.push(nx / nn, 0.25 / nn, -bulge / nn);
        C.push(hair[0] * k, hair[1] * k, hair[2] * k);
      }
    }
  }
  return { pos: new Float32Array(P), nor: new Float32Array(N), col: new Float32Array(C), count: P.length / 3, photo: true };
}

/* ── stand-in head: a signed distance field sculpted from primitives ── */

function sdEll(px, py, pz, cx, cy, cz, rx, ry, rz) {
  const x = (px - cx) / rx, y = (py - cy) / ry, z = (pz - cz) / rz;
  const k0 = Math.hypot(x, y, z);
  const k1 = Math.hypot(x / rx, y / ry, z / rz);
  return k1 === 0 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
}
function sdCap(px, py, pz, ax, ay, az, bx, by, bz, r) {
  const pax = px - ax, pay = py - ay, paz = pz - az, bax = bx - ax, bay = by - ay, baz = bz - az;
  const h = Math.min(1, Math.max(0, (pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz)));
  return Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h) - r;
}
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);

function headSDF(x, y, z) {
  const ax = Math.abs(x);
  let d = sdEll(x, y, z, 0, 0.28, -0.08, 0.76, 0.88, 0.94);                 // cranium
  d = smin(d, sdEll(x, y, z, 0, -0.28, 0.16, 0.6, 0.62, 0.66), 0.3);          // face mass
  d = smin(d, sdEll(ax, y, z, 0.36, -0.5, 0.3, 0.26, 0.3, 0.34), 0.25);       // jaw
  d = smin(d, sdEll(x, y, z, 0, -0.8, 0.42, 0.22, 0.16, 0.18), 0.18);         // chin
  d = smin(d, sdEll(x, y, z, 0, 0.24, 0.62, 0.52, 0.13, 0.22), 0.14);         // brow
  d = smin(d, sdEll(ax, y, z, 0.4, -0.12, 0.5, 0.2, 0.15, 0.2), 0.18);        // cheekbones
  d = smax(d, -sdEll(ax, y, z, 0.27, 0.06, 0.86, 0.17, 0.11, 0.16), 0.08);    // eye sockets
  d = smin(d, sdEll(ax, y, z, 0.27, 0.05, 0.7, 0.13, 0.12, 0.12), 0.04);      // eyes
  d = smin(d, sdCap(x, y, z, 0, 0.12, 0.8, 0, -0.2, 1.0, 0.085), 0.1);        // nose bridge
  d = smin(d, sdEll(x, y, z, 0, -0.2, 0.94, 0.15, 0.09, 0.11), 0.08);         // nose tip
  d = smin(d, sdEll(x, y, z, 0, -0.47, 0.76, 0.23, 0.075, 0.1), 0.06);        // lips
  d = smax(d, -sdEll(x, y, z, 0, -0.475, 0.86, 0.2, 0.012, 0.08), 0.01);      // mouth line
  d = smin(d, sdEll(ax, y, z, 0.79, 0.02, -0.04, 0.08, 0.22, 0.14), 0.06);    // ears
  d = smin(d, sdCap(x, y, z, 0, -0.55, -0.12, 0, -1.7, -0.18, 0.4), 0.25);    // neck
  return d;
}

function grad(x, y, z, out) {
  const e = 0.0015;
  const a = headSDF(x + e, y - e, z - e), b = headSDF(x - e, y - e, z + e);
  const c = headSDF(x - e, y + e, z - e), d = headSDF(x + e, y + e, z + e);
  const gx = a - b - c + d, gy = -a - b + c + d, gz = -a + b - c + d;
  const l = Math.hypot(gx, gy, gz) || 1;
  out[0] = gx / l; out[1] = gy / l; out[2] = gz / l;
}

function sampleProcedural(n) {
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), g = [0, 0, 0];
  let count = 0, guard = 0;
  while (count < n && guard++ < n * 25) {
    let x = (Math.random() * 2 - 1) * 0.95, y = -1.75 + Math.random() * 3.0, z = -1.1 + Math.random() * 2.25;
    for (let it = 0; it < 6; it++) {
      const d = headSDF(x, y, z); grad(x, y, z, g);
      x -= g[0] * d; y -= g[1] * d; z -= g[2] * d;
    }
    if (Math.abs(headSDF(x, y, z)) > 0.004 || y < -1.62) continue;
    // denser on the face, sparser on the back of the skull and neck
    const keep = z > 0.25 ? 1 : y < -0.9 ? 0.35 : 0.55;
    if (Math.random() > keep) continue;
    grad(x, y, z, g);
    pos[count * 3] = x; pos[count * 3 + 1] = y; pos[count * 3 + 2] = z;
    nor[count * 3] = g[0]; nor[count * 3 + 1] = g[1]; nor[count * 3 + 2] = g[2];
    count++;
  }
  return { pos: pos.slice(0, count * 3), nor: nor.slice(0, count * 3), count };
}

/* ── real scan ── */

async function sampleModel(url, rot, n) {
  const [{ GLTFLoader }, { MeshSurfaceSampler }] = await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/math/MeshSurfaceSampler.js'),
  ]);
  const gltf = await new GLTFLoader().loadAsync(url);
  gltf.scene.updateMatrixWorld(true);
  let best = null;
  gltf.scene.traverse((o) => {
    if (o.isMesh && (!best || o.geometry.attributes.position.count > best.geometry.attributes.position.count)) best = o;
  });
  if (!best) throw new Error('No mesh found in head model');

  const geo = best.geometry.clone();
  geo.applyMatrix4(best.matrixWorld);
  geo.rotateX(rot[0]); geo.rotateY(rot[1]); geo.rotateZ(rot[2]);
  geo.computeBoundingBox();
  const size = geo.boundingBox.getSize(new THREE.Vector3());
  const center = geo.boundingBox.getCenter(new THREE.Vector3());
  const s = 2.85 / size.y;
  geo.translate(-center.x, -center.y, -center.z);
  geo.scale(s, s, s);
  geo.translate(0, -0.27, 0);
  if (!geo.attributes.normal) geo.computeVertexNormals();

  const sampler = new MeshSurfaceSampler(new THREE.Mesh(geo)).build();
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  const p = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    sampler.sample(p, q);
    pos.set([p.x, p.y, p.z], i * 3);
    nor.set([q.x, q.y, q.z], i * 3);
  }
  return { pos, nor, count: n };
}

/* ── GPU object ── */

function build({ pos, nor, count, col, photo = false }) {
  if (!col) {
    col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) col.set([1.0, 0.86, 0.72], i * 3);
  }
  const burst = new Float32Array(count * 3), rand = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    let x, y, z, l;
    do { x = Math.random() * 2 - 1; y = Math.random() * 2 - 1; z = Math.random() * 2 - 1; l = x * x + y * y + z * z; } while (l > 1 || l < 0.01);
    l = Math.sqrt(l);
    const r = 2.2 + Math.pow(Math.random(), 0.6) * 5.5;
    burst[i * 3] = (x / l) * r; burst[i * 3 + 1] = (y / l) * r * 0.7; burst[i * 3 + 2] = (z / l) * r;
    rand[i * 4] = Math.random(); rand[i * 4 + 1] = Math.random(); rand[i * 4 + 2] = Math.random(); rand[i * 4 + 3] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aNormal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('aBurst', new THREE.BufferAttribute(burst, 3));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 4));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));

  const uniforms = {
    uTime: { value: 0 }, uForm: { value: 0 }, uBang: { value: 0 }, uHeat: { value: 0 }, uSize: { value: photo ? 15 : 26 }, uPR: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uDisperse: { value: 0 }, uFade: { value: 1 }, uBright: { value: 1 },
    uRim: { value: new THREE.Color(1.0, 0.55, 0.28) },
    uRimMix: { value: photo ? 0.3 : 0.7 }, uGain: { value: photo ? 0.5 : 0.85 }, uNeck: { value: photo ? 0 : 1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: vert, fragmentShader: frag,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, uniforms, count, photo };
}
