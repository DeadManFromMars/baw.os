// The opening: a point of light at the centre swells and trembles, then goes off. A flash, a shockwave
// racing out across the orbital plane, a spray of hot debris cooling from white to orange to red; the stars
// light up behind it. Then the head pulls itself together out of the blast (head.js: uBang, uHeat, uForm),
// drawing the debris back in. Only then do the orbits and the dust form round it (main.js), and then the
// pictures arrive. First me, then my projects.
import * as THREE from 'three';

// the shockwave's radius (world units) `s` seconds after the bang: fast, then slowing
const SHOCK = { max: 16, k: 0.75 };
const shockRadius = (s) => (s <= 0 ? 0 : SHOCK.max * (1 - Math.exp(-SHOCK.k * s)));

const waveVert = /* glsl */ `
varying vec2 vP;
void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const waveFrag = /* glsl */ `
uniform float uR, uI, uW;
varying vec2 vP;
void main(){
  float r = length(vP);
  float w = .25 + uR * uW;                                    // the front thickens as it travels
  float front = exp(-pow((r - uR) / w, 2.));
  float inside = smoothstep(uR, uR * .55, r) * exp(-r / max(uR, .01) * 2.2) * .15;   // the glow it leaves behind
  vec3 col = mix(vec3(1., .42, .14), vec3(1., .93, .82), front * front);
  gl_FragColor = vec4(col * (front + inside) * uI, 1.);
}`;

const debrisVert = /* glsl */ `
uniform float uT, uPR, uPull;
attribute vec3 aDir;
attribute vec2 aR;      // speed, random
varying float vA;
varying vec3 vCol;
void main(){
  float t = max(uT, 0.);
  vec3 p = aDir * aR.x * (1. - exp(-1.9 * t));            // flung out, slowing
  // then the forming head draws it all back in: slowly at first, faster as it falls, gone as it arrives
  float pull = clamp((uPull - aR.y * .35) / .65, 0., 1.);
  float fall = pull * pull * pull;
  float sw = fall * 2.4 * (aR.y - .5);                     // spiralling in
  p.xz = mat2(cos(sw), -sin(sw), sin(sw), cos(sw)) * p.xz;
  p *= 1. - fall;
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * mv;
  float heat = max(exp(-t * (.7 + aR.y * 1.1)), fall * .5);  // it heats up again as it falls in
  vCol = mix(mix(vec3(.55, .07, .03), vec3(1., .45, .12), smoothstep(.05, .45, heat)), vec3(1., .95, .85), smoothstep(.6, .95, heat));
  vA = step(0., uT) * (.12 + heat) * mix(1., .5, smoothstep(1.5, 4., t)) * (1. - smoothstep(.75, 1., pull)) * (.5 + aR.y * .5)
     * (1. + 3. * smoothstep(0., .35, pull));                // bright again as it streams in, so you see it go
  gl_PointSize = clamp((1.5 + aR.y * 3.5) * (.6 + heat * 1.6) * uPR * 26. / -mv.z, 1., 40. * uPR);
}`;
const debrisFrag = /* glsl */ `
varying float vA;
varying vec3 vCol;
void main(){
  float d = length(gl_PointCoord - .5);
  if (d > .5) discard;
  float a = 1. - smoothstep(0., .5, d);
  gl_FragColor = vec4(vCol, a * a * vA);
}`;

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, 'rgba(255,252,245,1)'); grd.addColorStop(0.12, 'rgba(255,230,190,.9)');
  grd.addColorStop(0.35, 'rgba(255,150,80,.3)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// plane: the orbits' group (so the wave and the debris lie in the same tilted plane); centre: the head's middle
// speed: the site's choreography scale (bigger is slower), so the whole thing can be slowed to look at
export function createBigBang({ plane, centre, pr = 1, speed = 1 }) {
  const group = new THREE.Group();

  // the point of light
  const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  core.position.copy(centre);
  group.add(core);

  // the shockwave, flat in the orbital plane
  const waveU = { uR: { value: 0 }, uI: { value: 0 }, uW: { value: 0.07 } };
  const wave = new THREE.Mesh(new THREE.PlaneGeometry(2 * SHOCK.max + 6, 2 * SHOCK.max + 6), new THREE.ShaderMaterial({
    uniforms: waveU, vertexShader: waveVert, fragmentShader: waveFrag,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }));
  wave.rotation.x = -Math.PI / 2;
  wave.frustumCulled = false;
  wave.visible = false;
  plane.add(wave);

  // debris: mostly flung out along the plane, a quarter in every direction
  const N = 5000, dir = new Float32Array(N * 3), rnd = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    let x, y, z, l;
    do { x = Math.random() * 2 - 1; y = Math.random() * 2 - 1; z = Math.random() * 2 - 1; l = Math.hypot(x, y, z); } while (l > 1 || l < 0.05);
    if (Math.random() < 0.75) y *= 0.12;
    l = Math.hypot(x, y, z);
    dir.set([x / l, y / l, z / l], i * 3);
    rnd.set([2 + Math.pow(Math.random(), 1.6) * 13, Math.random()], i * 2);
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  dg.setAttribute('aDir', new THREE.BufferAttribute(dir, 3));
  dg.setAttribute('aR', new THREE.BufferAttribute(rnd, 2));
  const debrisU = { uT: { value: -1 }, uPR: { value: pr }, uPull: { value: 0 } };
  const debris = new THREE.Points(dg, new THREE.ShaderMaterial({
    uniforms: debrisU, vertexShader: debrisVert, fragmentShader: debrisFrag,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  debris.frustumCulled = false;
  debris.visible = false;
  debris.position.copy(plane.worldToLocal(centre.clone()));
  plane.add(debris);

  let t0 = null, bangAt = 0, done = false;
  // the timeline after the bang, in seconds on the explosion's clock:
  //   pull: [from, to] the forming head draws the debris back in
  //   ripple: { at, r0, v } (optional) once the head is whole, a softer wave goes out from it (radius r0 + v·time)
  //   end: when it's all spent and can be hidden
  let plan = { pull: [1, 5], ripple: null, end: 10 };
  // start: the light appears now and goes off `at` (real) seconds later; sp: this time's speed (bigger is slower)
  function play(at, sp = speed, timeline = {}) {
    speed = sp; t0 = performance.now() / 1000; bangAt = at / speed; plan = { ...plan, ...timeline };
    core.material.opacity = 0; wave.visible = debris.visible = true;
  }
  // seconds since the bang, on the explosion's own clock (negative before it), or null if it hasn't started
  const since = () => (t0 == null ? null : (performance.now() / 1000 - t0) / speed - bangAt);
  // the second wave's radius (0 until it starts): the dust and the rings come up behind it
  const rippleRadius = () => { const s = since(), r = plan.ripple; return !r || s == null || s < r.at ? 0 : r.r0 + (s - r.at) * r.v; };

  function update(t) {
    const s = since();
    if (s == null || done) return;
    const [p0, p1] = plan.pull;
    debrisU.uPull.value = Math.min(1, Math.max(0, (s - p0) / (p1 - p0)));
    if (s < 0) {
      // the point of light gathers and trembles
      const p = 1 + s / bangAt;                                         // 0..1 through the build
      core.material.opacity = Math.min(1, p * 1.4);
      core.scale.setScalar((0.12 + 0.55 * p * p) * (1 + 0.12 * Math.sin(t * 47) * p));
    } else {
      // it goes off: the light balloons and fades, the wave runs out and dims, the debris cools
      core.scale.setScalar(0.67 + 10 * (1 - Math.exp(-s * 6)));
      core.material.opacity = Math.max(0, 1 - s / 0.9) ** 2;
      const R = rippleRadius();
      if (R > 0) {
        // the head's ripple: gentler, slower, gone once it's past the last orbit
        waveU.uR.value = R;
        waveU.uW.value = -0.012;                                         // a thin line, not a band
        waveU.uI.value = 0.6 * Math.min(1, (R - plan.ripple.r0) / 0.6) * (1 - Math.min(1, Math.max(0, (R - 8.5) / 2)));
      } else {
        waveU.uR.value = shockRadius(s);
        waveU.uW.value = 0.07;
        waveU.uI.value = 1.6 * Math.exp(-s * 1.5);
      }
    }
    debrisU.uT.value = s;
    if (s > plan.end && rippleRadius() < 1e-3 || rippleRadius() > 13) {   // all spent: hide it for good
      done = true; core.visible = wave.visible = debris.visible = false;
    }
  }
  return { group, play, update, since, rippleRadius, centre: centre.clone() };
}
