// Background: stars in depth. Far shells, a faint band of the galaxy across the sky, stars all round the
// system close enough to slide past as the camera moves, each its own colour (blue-white to deep orange),
// and a few bright ones that catch the lens with a cross-shaped glint.
import * as THREE from 'three';

const vert = /* glsl */ `
uniform float uTime, uReveal, uSize, uPR;
attribute vec3 aRnd;      // reveal order, size, twinkle
attribute vec4 aCol;      // colour, hero (a bright one with spikes)
varying float vA;
varying vec3 vCol;
varying float vHero;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.);
  gl_Position = projectionMatrix * mv;
  float s = uSize * (.35 + aRnd.y * aRnd.y * 1.6) * uPR / -mv.z;
  vHero = aCol.a;
  gl_PointSize = aCol.a > .5 ? (22. + aRnd.y * 26.) * uPR : clamp(s, 1., 26. * uPR);
  vec2 ndc = gl_Position.xy / gl_Position.w;
  // they light up as the big bang's wave sweeps out past them (uReveal: how far out it has got, on screen)
  float on = smoothstep(0., .3, uReveal * 2.4 - length(ndc * vec2(.8, 1.)) - aRnd.x * .5);
  // most stars breathe gently; one in ten scintillates, sharper and quicker
  float tw = aRnd.z > .9
    ? .3 + .7 * pow(.5 + .5 * sin(uTime * (1.1 + aRnd.x * 2.2) + aRnd.y * 40.), 3.)
    : .6 + .4 * sin(uTime * (.4 + aRnd.z * 1.6) + aRnd.x * 50.);
  // dimmer toward the edges of the screen, so the eye stays in the middle
  float edge = mix(.28, 1., smoothstep(1.3, .35, length(ndc * vec2(.8, 1.))));
  float small = clamp(2.2 * uPR / gl_PointSize, .06, 1.) * (.35 + .65 * aRnd.y);
  vA = on * tw * edge * (aCol.a > .5 ? .75 : small);
  vCol = aCol.rgb;
}`;

const frag = /* glsl */ `
varying float vA;
varying vec3 vCol;
varying float vHero;
void main(){
  vec2 c = gl_PointCoord - .5;
  float d = length(c);
  if (d > .5) discard;
  float a;
  if (vHero > .5) {
    // a bright star: a tight core, a soft halo, and four thin spikes where the lens catches it
    float core = exp(-d * d * 900.), halo = exp(-d * 11.) * .22;
    float spikes = (exp(-abs(c.y) * 160.) + exp(-abs(c.x) * 160.)) * pow(max(0., 1. - d * 2.), 2.) * .6;
    a = core + halo + spikes;
  } else {
    a = 1. - smoothstep(0., .5, d); a *= a;
  }
  gl_FragColor = vec4(mix(vCol, vec3(1.), vHero * exp(-d * 40.)), a * vA * .9);
}`;

// a star's colour from its temperature: mostly white and blue-white, some pale yellow, a few orange and red
function starColour() {
  const r = Math.random();
  if (r < 0.34) return [0.72, 0.8, 1.0];
  if (r < 0.7) return [0.95, 0.95, 1.0];
  if (r < 0.86) return [1.0, 0.92, 0.78];
  if (r < 0.96) return [1.0, 0.76, 0.52];
  return [1.0, 0.56, 0.42];
}

/* ── shooting stars: a rare thin streak far behind the system ── */
const streakVert = /* glsl */ `
attribute float aT;
varying float vT;
void main(){ vT = aT; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const streakFrag = /* glsl */ `
uniform float uAlpha;
varying float vT;
void main(){ float a = pow(1. - vT, 2.2) * uAlpha; gl_FragColor = vec4(vec3(1., .93, .84) * (1. + (1. - vT) * 1.5), a); }`;

export function createShootingStars() {
  const group = new THREE.Group();
  const N = 32, pool = [];
  for (let k = 0; k < 2; k++) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 3), t = new Float32Array(N);
    for (let i = 0; i < N; i++) t[i] = i / (N - 1);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aT', new THREE.BufferAttribute(t, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uAlpha: { value: 0 } }, vertexShader: streakVert, fragmentShader: streakFrag,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    line.visible = false;
    group.add(line);
    pool.push({ line, mat, pos, age: 0, life: 0, head: new THREE.Vector3(), dir: new THREE.Vector3(), speed: 0, len: 0 });
  }
  let timer = 4 + Math.random() * 5;

  function spawn(onSpawn) {
    const s = pool.find((p) => !p.line.visible);
    if (!s) return;
    const side = Math.random() < 0.5 ? -1 : 1;
    s.head.set(-side * (8 + Math.random() * 22), 6 + Math.random() * 12, -30 - Math.random() * 15);
    s.dir.set(side * (0.8 + Math.random() * 0.2), -(0.22 + Math.random() * 0.3), 0).normalize();
    s.speed = 38 + Math.random() * 22;
    s.len = 5 + Math.random() * 6;
    s.life = 0.7 + Math.random() * 0.6;
    s.age = 0;
    s.line.visible = true;
    if (onSpawn) onSpawn(Math.max(-1, Math.min(1, s.head.x / 25)));
  }

  function update(dt, enabled, onSpawn) {
    if (enabled) {
      timer -= dt;
      if (timer <= 0) { spawn(onSpawn); timer = 6 + Math.random() * 10; }
    }
    for (const s of pool) {
      if (!s.line.visible) continue;
      s.age += dt;
      if (s.age >= s.life) { s.line.visible = false; continue; }
      const k = s.age / s.life;
      s.head.addScaledVector(s.dir, s.speed * dt);
      const len = s.len * Math.min(1, k * 3); // tail grows in
      for (let i = 0; i < N; i++) {
        const t = i / (N - 1);
        s.pos[i * 3] = s.head.x - s.dir.x * len * t;
        s.pos[i * 3 + 1] = s.head.y - s.dir.y * len * t;
        s.pos[i * 3 + 2] = s.head.z;
      }
      s.line.geometry.attributes.position.needsUpdate = true;
      s.mat.uniforms.uAlpha.value = Math.sin(Math.PI * k) * 0.9;
    }
  }
  return { group, update, spawn };
}

export function createStars(pr = 1) {
  const N = 4200, HEROES = 26, BAND = 1300;
  const pos = new Float32Array(N * 3), rnd = new Float32Array(N * 3), col = new Float32Array(N * 4);
  // the band of the galaxy runs along the same lane as the nebula's gas (atmosphere.js)
  const bandN = new THREE.Vector3(0.18, 1, 0.1).normalize().applyEuler(new THREE.Euler(0.3, 0.8, 0.15));
  const u = new THREE.Vector3(1, 0, 0).cross(bandN).normalize(), w = bandN.clone().cross(u);
  const dir = () => { let x, y, z, l; do { x = Math.random() * 2 - 1; y = Math.random() * 2 - 1; z = Math.random() * 2 - 1; l = x * x + y * y + z * z; } while (l > 1 || l < 0.01); l = Math.sqrt(l); return [x / l, y / l, z / l]; };
  for (let i = 0; i < N; i++) {
    let x, y, z;
    if (i < BAND) {
      // the band: far off, crowded along a great circle, thinning either side of it
      const a = Math.random() * Math.PI * 2, lat = (Math.random() + Math.random() + Math.random() - 1.5) * 0.16;
      const v = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a)).addScaledVector(bandN, lat).normalize();
      const r = 95 + Math.random() * 50;
      [x, y, z] = [v.x * r, v.y * r, v.z * r];
    } else if (i < 3300) {
      // three shells at very different distances, so they slide past each other as the camera moves
      const [r0, r1] = i < 2000 ? [22, 34] : i < 2600 ? [44, 66] : [90, 145];
      const d = dir(), r = r0 + Math.random() * (r1 - r0);
      [x, y, z] = [d[0] * r, d[1] * r, d[2] * r];
    } else {
      // close in, all round the system (above and below it too): these move most against the rest
      const d = dir(), r = 9 + Math.pow(Math.random(), 0.7) * 14;
      [x, y, z] = [d[0] * r, d[1] * r * 0.8, d[2] * r];
    }
    pos.set([x, y, z], i * 3);
    rnd.set([Math.random(), Math.random(), Math.random()], i * 3);
    const hero = i >= BAND && i < BAND + HEROES;              // a few bright ones, in the nearer shells
    col.set([...starColour(), hero ? 1 : 0], i * 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 3));
  geo.setAttribute('aCol', new THREE.BufferAttribute(col, 4));
  const uniforms = { uTime: { value: 0 }, uReveal: { value: 0 }, uSize: { value: 60 }, uPR: { value: pr } };
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms, vertexShader: vert, fragmentShader: frag,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  points.frustumCulled = false;
  return { points, uniforms };
}

/* ── rare things far off: a satellite crossing, blinking; a star that swells and fades ── */
function dotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.12, 'rgba(255,245,230,.9)'); r.addColorStop(0.4, 'rgba(200,215,255,.18)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
export function createSkyEvents() {
  const group = new THREE.Group(), tex = dotTexture();
  const mk = () => new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  const sat = mk(), flare = mk();
  sat.scale.setScalar(0.9); group.add(sat, flare);
  const S = { t: 0, from: new THREE.Vector3(), to: new THREE.Vector3(), dur: 0, next: 14 };
  const F = { t: 0, dur: 0, next: 9 };
  function update(dt, time, enabled) {
    // satellite: every 40–70s, ~24s to cross the upper sky, blinking once a second
    if (S.dur) {
      S.t += dt; const k = S.t / S.dur;
      sat.position.lerpVectors(S.from, S.to, k);
      sat.material.opacity = Math.sin(Math.PI * k) * (time % 1 < 0.1 ? 0.95 : 0.22);
      if (k >= 1) { S.dur = 0; sat.material.opacity = 0; }
    } else if (enabled && (S.next -= dt) <= 0) {
      const side = Math.random() < 0.5 ? -1 : 1;
      S.from.set(-side * 70, 14 + Math.random() * 16, -80 - Math.random() * 30);
      S.to.set(side * 70, 20 + Math.random() * 18, -70 - Math.random() * 30);
      S.t = 0; S.dur = 22 + Math.random() * 8; S.next = 40 + Math.random() * 30;
    }
    // a far star that brightens and fades: every 18–35s, over ~4s
    if (F.dur) {
      F.t += dt; const k = F.t / F.dur;
      flare.material.opacity = Math.pow(Math.sin(Math.PI * k), 2) * 0.9;
      flare.scale.setScalar(2 + 2.5 * Math.sin(Math.PI * k));
      if (k >= 1) { F.dur = 0; flare.material.opacity = 0; }
    } else if (enabled && (F.next -= dt) <= 0) {
      flare.position.set((Math.random() * 2 - 1) * 55, 6 + Math.random() * 26, -75 - Math.random() * 30);
      F.t = 0; F.dur = 3.5 + Math.random() * 1.5; F.next = 18 + Math.random() * 17;
    }
  }
  return { group, update };
}
