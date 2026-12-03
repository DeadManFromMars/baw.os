// Atmosphere: what makes the void read as a place.
// - a nebula far behind everything: cold blue gas with a warm dust lane through it
// - a dust disc in the orbital plane, banded between the rings, turning slowly
// - a backlight behind the head with a thin anamorphic streak, like a lens catching it
import * as THREE from 'three';

const nebVert = /* glsl */ `
varying vec3 vDir;
void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const nebFrag = /* glsl */ `
uniform float uTime, uReveal;
varying vec3 vDir;
float h(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++){ s += a * n3(p); p = p * 2.03 + 1.7; a *= .5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  vec3 q = d * 2.2 + vec3(uTime * .003, 0., uTime * .006);
  float n = fbm(q + fbm(q * 1.3 + uTime * .002) * .9);
  // a lane of gas across the sky, tilted like the orbits
  float lane = exp(-pow(dot(d, normalize(vec3(.18, 1., .1))) / .45, 2.));
  float gas = smoothstep(.48, .92, n) * (.18 + .82 * lane);
  float red = smoothstep(.6, .9, fbm(q * 2.1 + 11.)) * lane;
  float dust = smoothstep(.62, .92, fbm(q * 2.6 + 4.)) * lane;
  // still dark, but with colour in it: cold blue gas, a deep red glow, a little warm dust
  vec3 col = vec3(.02, .036, .075) * gas + vec3(.07, .01, .018) * red + vec3(.04, .022, .012) * dust;
  col *= 1. - .75 * smoothstep(.48, .8, fbm(q * 4. + 9.)) * lane;   // black filaments through it
  gl_FragColor = vec4(max(col, 0.) * uReveal, 1.);
}`;

const diskVert = /* glsl */ `
uniform float uOrbit, uPR, uShock;
attribute vec4 aD;   // radius, angle, height, random
varying float vA;
varying float vWarm;
void main(){
  float a = aD.y + uOrbit * .32 * pow(aD.x, -1.5);
  vec3 p = vec3(cos(a) * aD.x, aD.z, sin(a) * aD.x);
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1., (1.1 + aD.w * 1.6) * uPR * 22. / -mv.z);
  float depth = smoothstep(-6., 5., (modelMatrix * vec4(p, 1.)).z);
  // the dust settles in where the big bang's wave has passed (uShock: its radius)
  vA = (.35 + .65 * depth) * smoothstep(.2, 1.4 + aD.w, uShock - aD.x);
  vWarm = aD.w;
}`;
const diskFrag = /* glsl */ `
uniform float uFade;
varying float vA;
varying float vWarm;
void main(){
  float d = length(gl_PointCoord - .5);
  if (d > .5) discard;
  float a = 1. - smoothstep(0., .5, d);
  vec3 col = mix(vec3(.9, .74, .58), vec3(.62, .7, .86), step(.7, vWarm));
  gl_FragColor = vec4(col, a * vA * .28 * uFade);
}`;

// gas in the orbital plane, instead of (or as well as) the dust points: soft clouds with darker lanes, several
// thin layers a little above and below each other so it has some thickness, turning with the orbits
const cloudVert = /* glsl */ `
varying vec2 vP;
varying float vFace;
void main(){
  vP = position.xy;
  vec4 mv = modelViewMatrix * vec4(position, 1.);
  // how square-on we see the layer: seen edge-on, a thin layer would show as a hard line, so it fades out
  vFace = abs(dot(normalize(normalMatrix * vec3(0., 0., 1.)), normalize(-mv.xyz)));
  gl_Position = projectionMatrix * mv;
}`;
const cloudFrag = /* glsl */ `
uniform float uOrbit, uShock, uFade, uSeed, uAmt, uRmax;
varying vec2 vP;
varying float vFace;
float h(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++){ s += a * n3(p); p = p * 2.03 + 1.7; a *= .5; } return s; }
void main(){
  float r = length(vP), a = atan(vP.y, vP.x);
  float b = a + uOrbit * .32 * pow(max(r, 1.), -1.5);              // turning with the orbits, inner faster
  vec3 q = vec3(cos(b) * r, sin(b) * r, 0.) * .32 + vec3(0., 0., uSeed);
  float n = fbm(q + fbm(q * 1.7 + uSeed) * .8);
  float gas = smoothstep(.42, .85, n);
  float lane = smoothstep(.55, .75, fbm(q * 2.4 + 5. + uSeed));     // darker lanes through it
  float shape = smoothstep(1.8, 3.2, r) * (1. - smoothstep(uRmax * .55, uRmax, r));
  float reveal = smoothstep(.0, 1.6, uShock - r);
  vec3 col = mix(vec3(.55, .42, .34), vec3(.36, .42, .62), smoothstep(.3, .8, fbm(q * .7 + 20.)));
  gl_FragColor = vec4(col * gas * (1. - .7 * lane) * shape * reveal * uFade * uAmt * smoothstep(.04, .3, vFace), 1.);
}`;

function glowTexture(stops, w = 256, h = 256) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  for (const [o, col] of stops) grd.addColorStop(o, col);
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const DUST_MODES = { gas: 'Gas clouds in the plane', both: 'Gas clouds and the dust specks', points: 'Dust specks only (as before)' };

export function createAtmosphere({ plane, ringCount, pr = 1 }) {
  const group = new THREE.Group();
  const reveal = { value: 0 };

  // nebula
  const neb = new THREE.Mesh(
    new THREE.SphereGeometry(160, 48, 24),
    new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uReveal: reveal }, vertexShader: nebVert, fragmentShader: nebFrag,
      side: THREE.BackSide, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending,
    }),
  );
  neb.rotation.set(0.3, 0.8, 0.15);
  group.add(neb);

  // dust: not a flat sheet but a volume. Most of it a thick, soft disc round the orbits (denser midway between
  // rings, a clean gap on each rail), puffing up further out; the rest a loose haze round the whole system
  const N = 9000, d = new Float32Array(N * 4);
  const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
  for (let i = 0; i < N; i++) {
    let r, h;
    if (i < N * 0.72) {
      do {
        r = 2.3 + Math.pow(Math.random(), 0.85) * (ringCount + 1.6);
        const f = (r - 2.9) - Math.round(r - 2.9);              // distance from the nearest rail, -.5...5
        if (Math.abs(f) > 0.09 && Math.random() < 0.3 + 0.7 * Math.sin(Math.PI * Math.abs(f))) break;
      } while (true);
      h = gauss() * (0.18 + r * 0.06);
    } else {
      r = 2.5 + Math.pow(Math.random(), 0.7) * (ringCount + 5);
      h = gauss() * (1.2 + r * 0.18);
    }
    d.set([r, Math.random() * Math.PI * 2, h, Math.random()], i * 4);
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  dg.setAttribute('aD', new THREE.BufferAttribute(d, 4));
  const shock = { value: 0 };
  const diskU = { uOrbit: { value: 0 }, uPR: { value: pr }, uShock: shock, uFade: { value: 1 } };
  const disk = new THREE.Points(dg, new THREE.ShaderMaterial({
    uniforms: diskU, vertexShader: diskVert, fragmentShader: diskFrag,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  disk.frustumCulled = false;
  plane.add(disk);

  // the gas layers (see DUST_MODES)
  const Rmax = ringCount + 4.5, clouds = [];
  [[0, 0, 0.17], [0.22, 11, 0.09], [-0.2, 23, 0.09]].forEach(([y, seed, amt]) => {
    const u = { uOrbit: diskU.uOrbit, uShock: shock, uFade: diskU.uFade, uSeed: { value: seed }, uAmt: { value: amt }, uRmax: { value: Rmax } };
    const m = new THREE.Mesh(new THREE.CircleGeometry(Rmax, 128), new THREE.ShaderMaterial({
      uniforms: u, vertexShader: cloudVert, fragmentShader: cloudFrag,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
    m.rotation.x = -Math.PI / 2; m.position.y = y; m.frustumCulled = false; m.renderOrder = -1;
    plane.add(m); clouds.push(m);
  });
  // which dust: 'gas' (clouds), 'points' (the old specks), 'both'
  function setDust(mode) {
    disk.visible = mode !== 'gas';
    for (const c of clouds) c.visible = mode !== 'points';
  }

  // backlight + anamorphic streak behind the head
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture([[0, 'rgba(255,214,170,1)'], [0.18, 'rgba(255,170,120,.45)'], [0.5, 'rgba(120,90,140,.08)'], [1, 'rgba(0,0,0,0)']]),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0,
  }));
  halo.position.set(0, 0.15, -1.6);
  halo.scale.setScalar(8.5);
  const streak = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture([[0, 'rgba(210,225,255,1)'], [0.25, 'rgba(150,175,255,.35)'], [1, 'rgba(0,0,0,0)']]),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0,
  }));
  streak.position.set(0, 0.25, -1.2);
  streak.scale.set(30, 0.22, 1);
  group.add(halo, streak);

  function update(t, orbitTime, look) {
    neb.material.uniforms.uTime.value = t;
    diskU.uOrbit.value = orbitTime;
    diskU.uFade.value = 0.25 + 0.75 * look.rings;
    // the head as the sun: its glow breathes slowly, in and out
    const breathe = 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(t * 0.55)) * (0.8 + 0.2 * Math.sin(t * 0.23));
    halo.material.opacity = 0.3 * reveal.value * look.head * breathe;
    halo.scale.setScalar(8.5 * (0.94 + 0.12 * breathe));
    streak.material.opacity = 0.16 * reveal.value * look.head * breathe;
    neb.rotation.y = 0.8 + t * 0.0025;                                 // the sky turns, very slowly
  }
  return { group, reveal, shock, update, setDust };
}
