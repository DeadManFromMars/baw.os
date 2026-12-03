import * as THREE from 'three';
import { projects, site } from './projects.js';
import { createHead } from './head.js';
import { createStars, createShootingStars, createSkyEvents } from './stars.js';
import { Memento, ICONS } from './mementos.js';
import { createIconFX } from './iconfx.js';
import { createPost } from './post.js';
import { createOrbits, GALAXY_LOOKS, LINE_STYLES } from './orbits.js';
import { createAtmosphere, DUST_MODES } from './atmosphere.js';
import { createBigBang } from './bigbang.js';
import { LOOKS } from './filmlook.js';
import { Sound } from './audio.js';
import { FONTS, applyFonts } from './fonts.js';
import { tween, updateTweens, Ease, wait, damp, killTweensOf } from './tween.js';
import * as UI from './ui.js';

// choices tried out with A / T on localhost are remembered there; the live site uses projects.js
const dev = location.hostname === 'localhost';
const recall = (k) => { if (!dev) return null; try { return localStorage.getItem('dev-' + k); } catch { return null; } };
const store = (k, v) => { if (!dev) return; try { localStorage.setItem('dev-' + k, v); } catch {} };
let fonts = FONTS[recall('fonts')] ? recall('fonts') : FONTS[site.fonts] ? site.fonts : Object.keys(FONTS)[0];
applyFonts(fonts);
// localhost: drums picked on mockups/film-drums.html stand in for the ones in projects.js
try {
  const pick = JSON.parse(recall('film-drums') || '{}');
  for (const p of projects) if (pick[p.id] && p.sound) p.sound.drums = pick[p.id];
  if (pick.head) site.about.sound.drums = pick.head;
} catch {}

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
// global choreography speed. On localhost ?slow=10 plays everything ten times slower, to look at the intro
const slow = location.hostname === 'localhost' ? +new URLSearchParams(location.search).get('slow') || 1 : 1;
const T = (reduce ? 0.35 : 1) * slow;

/* ── renderer ── */
const canvas = document.getElementById('scene');
const PR = Math.min(window.devicePixelRatio || 1, 2);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(PR);
renderer.setSize(innerWidth, innerHeight, false);
renderer.setClearColor(0x060608, 1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 400);
const post = createPost(renderer, scene, camera, PR);

/* ── camera rig (plain numbers so they tween) ── */
const TAN = Math.tan(THREE.MathUtils.degToRad(35 / 2));
const HEAD_SCALE = 1.15;
// the lens effects (depth of field, rack focus, rays, halation, drift, pools of light, comets). E toggles on localhost.
let effects = recall('fx') ? recall('fx') === 'on' : site.effects !== false;
post.setEffects(effects);
// a film look over everything (js/filmlook.js). F cycles on localhost
let filmLook = LOOKS[recall('look')] ? recall('look') : LOOKS[site.look] ? site.look : 'none';
post.film.set(filmLook);
let galaxy = GALAXY_LOOKS[recall('galaxy')] ? recall('galaxy') : GALAXY_LOOKS[site.galaxy] ? site.galaxy : 'disk';
let lineStyle = LINE_STYLES[recall('lines')] ? recall('lines') : LINE_STYLES[site.lines] ? site.lines : 'engraved';
function home() {
  // back off until the outermost orbit (almost) fits the width; height and lens come from the galaxy look
  const L = GALAXY_LOOKS[galaxy], a = innerWidth / innerHeight;
  const tan = Math.tan(THREE.MathUtils.degToRad(L.fov / 2));
  const z = Math.max(16 * TAN / tan, Math.min(38, (L.fit ?? 10.4) / (tan * a)));
  return { px: 0, py: z * L.elev, pz: z, lx: 0, ly: -0.3, lz: 0, fov: L.fov };
}
// About view: frame the head in the space left of the text panel
function aboutView() {
  const W = innerWidth, H = innerHeight, a = W / H;
  if (W <= 760) return { px: 0, py: 0.6, pz: 8.5, lx: 0, ly: -0.6, lz: 0, parallax: 0.3, fov: 35 };
  const panel = Math.min(540, W);
  const z = Math.max(7.6, (1.95 * W) / (1.5 * (W - panel)) / (TAN * a));
  const halfW = TAN * z * a;
  const frac = ((W - panel) / 2 - W / 2) / (W / 2); // where the head should sit, -1..1
  const lx = -frac * halfW;
  return { px: lx * 0.7, py: 0.35, pz: z, lx, ly: 0.05, lz: 0, parallax: 0.35, fov: 35 };
}
const rig = { ...home(), parallax: 1 };

/* ── world ── */
const stars = createStars(PR);
const sky = createSkyEvents();
scene.add(sky.group);
scene.add(stars.points);
const shooting = createShootingStars();
scene.add(shooting.group);
const headGroup = new THREE.Group();
headGroup.scale.setScalar(HEAD_SCALE);
scene.add(headGroup);
let head = null;

// one orbit per project, all in one plane so they never cross; outer ones slower (roughly Kepler)
const orbits = createOrbits(projects.length, { headY: 0.1 * HEAD_SCALE, headScale: HEAD_SCALE, pr: PR, look: galaxy, lines: lineStyle });
scene.add(orbits.group);
const RINGS = orbits.rings;
orbits.comets = effects;
const atmo = createAtmosphere({ plane: orbits.group, ringCount: projects.length, pr: PR });
scene.add(atmo.group);
// the dust in the orbital plane: 'gas' clouds, 'points' (specks), 'both'. D cycles on localhost
let dust = DUST_MODES[recall('dust')] ? recall('dust') : DUST_MODES[site.dust] ? site.dust : 'gas';
atmo.setDust(dust);
// the opening explosion (js/bigbang.js)
const bang = createBigBang({ plane: orbits.group, centre: new THREE.Vector3(0, 0.1 * HEAD_SCALE, 0), pr: PR, speed: T });
scene.add(bang.group);

// each line icon runs through its own GPU feedback shader (see iconfx.js)
const iconFX = createIconFX(renderer);
iconFX.setMode(site.iconShader || 'none');
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
let SPREAD = Math.max(1, Math.round(projects.length * 0.43));
while (projects.length > 1 && gcd(SPREAD, projects.length) !== 1) SPREAD++;
ICONS.filter = site.iconFilter || 'signal';
const mementos = projects.map((p, i) => {
  const m = new Memento(p, i, site.mementoStyle);
  if (!m.signal) iconFX.attach(m);
  m.ring = RINGS[i];
  // spread evenly round the circle, each one far from its neighbours' (about 3/7 of a turn apart).
  // The step has to share no factor with the count, or several land on the same spot (3 of 6 would)
  m.angle0 = 0.5 + (((i * SPREAD) % projects.length) / projects.length) * Math.PI * 2;
  m.ring.group.add(m.sprite);
  return m;
});

/* ── state ── */
const look = { head: 1, rings: 1, disperse: 0 };
// zoom: a lens zoom from fov0 to fov1 (0..1), even-paced to the eye (the fov shrinks by the same ratio each moment)
const fx = { shake: 0, run: 0, swirl: 0, zoom: 0, fov0: 45, fov1: 45 };
let state = 'gate';  // gate → forming → idle ⇄ (entering → project ⇄ theater → leaving) | about | index
let hovered = null;   // Memento | 'head' | null
let selected = null;
let touchHover = null;
let indexHover = null;
let orbitTime = 0, timeScale = 1, targetTimeScale = 1;
let yaw = 0, pitch = 0, headHover = 0, hoverAny = 0;
const pointer = { x: -9999, y: -9999, nx: 0, ny: 0, sx: 0, sy: 0, active: false, last: -99, touch: false };
const clock = new THREE.Clock();
let frameN = 0;
const sound = new Sound();
sound.setFx(site.sounds);   // starts fetching the sound effect files now, so they're ready when sound starts
let soundOn = true;

/* ── boot ── */
UI.updateLetterbox();
UI.initGrain();
UI.initChrome({ onSound: toggleSound, onIndex: openIndex, onBack: back });
createHead(site).then((h) => {
  head = h;
  headGroup.add(h.points);
  UI.gateReady(enter);
});

async function enter() {
  if (state !== 'gate' || !head) return;
  state = 'forming';
  UI.hideGate();
  // the first time someone comes, the universe takes its time; after that, a little quicker
  // (localhost: ?first=1 always plays it as a first visit)
  let first = true;
  try { first = !localStorage.getItem('seen-intro') || new URLSearchParams(location.search).has('first'); localStorage.setItem('seen-intro', '1'); } catch {}
  const I = T * (first ? 1.3 : 1);
  // the timeline, in seconds after the bang (times I for real time). First me, then my projects:
  const HEAD_FROM = 1.0, HEAD_FOR = 4.6;               // the head pulls itself together out of the blast, slowly
  const HEAD_DONE = HEAD_FROM + HEAD_FOR;
  const PULL = [HEAD_FROM + 0.2, HEAD_DONE - 0.4];     // drawing the debris back in with it
  const RINGS_AT = HEAD_DONE - 0.8;                    // as it finishes, the orbits are carved round it (formRings)
  const PICS = RINGS_AT + RINGS_FOR + RING_GAP * (RINGS.length - 1) * 0.6;   // then the pictures, one after another
  const BANG = 0.75 * I, at = (s) => BANG + s * I, u = head.uniforms;
  sound.start().then(() => sound.form({ bang: BANG, k: I, rings: RINGS.map((r, i) => at(RINGS_AT + 0.4 + i * 0.5)), pics: at(PICS),
    picsEach: mementos.map((m, i) => at(PICS) + i * 0.2 * I) }));   // the moment each picture pops in (below)
  bang.play(BANG, I, { pull: PULL, end: PICS });
  // the spark goes off
  setTimeout(() => {
    UI.flash('bang');
    fx.shake = 0.9;
    tween(fx, { shake: 0 }, { duration: 1.4 * I, ease: Ease.outCubic });
  }, BANG * 1000);
  // the head: blown out of the centre white hot, then slowly it pulls itself (and the debris) back in, cooling into the face
  u.uHeat.value = 1;
  tween(u.uBang, { value: 1 }, { delay: BANG, duration: 1.1 * I, ease: Ease.outExpo });
  tween(u.uHeat, { value: 0 }, { delay: BANG, duration: 3.2 * I, ease: Ease.outCubic });
  tween(u.uForm, { value: 1 }, { delay: at(HEAD_FROM), duration: HEAD_FOR * I, ease: Ease.linear });  // the stars light up behind the blast; the head's glow and the nebula come up as it forms
  tween(stars.uniforms.uReveal, { value: 1 }, { delay: BANG, duration: 2.6 * I, ease: Ease.outCubic });
  tween(atmo.reveal, { value: 1 }, { delay: at(HEAD_FROM + 1), duration: (HEAD_FOR - 0.5) * I, ease: Ease.linear });
  look.rings = 0;
  atmo.shock.value = 0;
  formRings(at(RINGS_AT), I);
  formPictures(at(PICS), I);
  await wait(at(PICS) + mementos.length * 0.2 * I + 0.3 * T);
  state = 'idle';
  UI.showChrome();
}
// the orbits: each one is carved where it is, already its own size, inner ones a little ahead (orbits.js `carve`);
// the dust spreads out with them. `delay` in seconds from now, I how stretched the time is
const RINGS_FOR = 5.5, RING_GAP = 0.45;
function formRings(delay, I) {
  tween(look, { rings: 1 }, { delay, duration: RINGS_FOR * 0.5 * I, ease: Ease.linear });
  tween(atmo.shock, { value: 16 }, { delay, duration: (RINGS_FOR + 1.5) * I, ease: Ease.outCubic });
  RINGS.forEach((r, i) => {
    r.pivot.scale.setScalar(1);
    tween(r, { draw: 1 }, { delay: delay + i * RING_GAP * I, duration: RINGS_FOR * I, ease: Ease.inOutSine });
  });
}
// then the pictures pop in on them, one after another
function formPictures(delay, I) {
  mementos.forEach((m, i) => {
    tween(m, { reveal: 1 }, { delay: delay + i * 0.2 * I, duration: 0.25 * T, ease: Ease.linear });
    tween(m, { pop: 1 }, { delay: delay + i * 0.2 * I, duration: 0.7 * T, ease: Ease.outBack });
  });
}

/* ── projects ── */
function openPage(...args) { UI.openProject(...args); }
const projectHandlers = {
  back: () => closeProject(),
  watch: () => openTheater(),
  onScroll: (y) => { if (state === 'project') UI.letterbox(y < innerHeight * 0.35); },
};

function frontOf(m, dist) {
  const h = home();
  const wp = m.world.clone();
  const dir = new THREE.Vector3(h.px, h.py, h.pz).sub(wp).normalize();
  return { wp, dest: wp.clone().add(dir.multiplyScalar(dist)) };
}

async function openProject(m) {
  if (state !== 'idle') return;
  state = 'entering';
  selected = m;
  setHover(null);
  touchHover = null;
  UI.setMode('project');
  targetTimeScale = 0;
  const i = mementos.indexOf(m);
  const next = projects[(i + 1) % projects.length];
  const { wp, dest } = frontOf(m, 1.6);

  if (m.project.fx === 'shoot') {
    // the shot: reticle locks, bang, flash, the camera is thrown in, hard cut
    sound.gunshot();
    m.fire = 0;
    tween(m, { fire: 1 }, { duration: 1.5, ease: Ease.linear });   // lasts past the cut, so the blood stays
    fx.shake = 1;
    tween(fx, { shake: 0 }, { duration: 0.8, ease: Ease.outCubic });
    UI.flash();
    UI.letterbox(true, true);
    for (const o of mementos) if (o !== m) tween(o, { focus: 0 }, { duration: 0.4 });
    tween(look, { head: 0.08, rings: 0 }, { duration: 0.6 });
    await wait(0.6);             // hold on it a moment: the aftermath, before we're thrown in
    tween(rig, { lx: wp.x, ly: wp.y, lz: wp.z }, { duration: 0.6, ease: Ease.outExpo });
    tween(rig, { px: dest.x, py: dest.y, pz: dest.z, parallax: 0 }, { duration: 0.95, ease: Ease.outExpo });
    tween(m, { pop: 1.7 }, { duration: 0.95, ease: Ease.outExpo });
    await wait(0.6);
    openPage(m.project, i, projects.length, next, projectHandlers, { cut: true });
    sound.enterFilm(m.project.sound);
    await wait(0.6);
    state = 'project';
    return;
  }

  if (m.project.fx === 'door') {
    // Frenchman's opening: the door slams open, light floods in, you run in,
    // it slams shut behind you — black.
    sound.doorBurst();
    m.fire = 0;
    tween(m, { fire: 1 }, { duration: 1.35, ease: Ease.linear });
    fx.shake = 0.7;
    tween(fx, { shake: 0 }, { duration: 0.5, ease: Ease.outCubic });
    for (const o of mementos) if (o !== m) tween(o, { focus: 0 }, { duration: 0.5 });
    tween(look, { head: 0.06, rings: 0 }, { duration: 0.7 });
    // 1 — snap to the doorway while it bursts open and he comes out of the light
    const near = frontOf(m, 3.4);
    tween(rig, { lx: near.wp.x, ly: near.wp.y, lz: near.wp.z }, { duration: 0.45, ease: Ease.outCubic });
    tween(rig, { px: near.dest.x, py: near.dest.y, pz: near.dest.z, parallax: 0 }, { duration: 0.55, ease: Ease.outCubic });
    tween(m, { pop: 1.5 }, { duration: 0.55, ease: Ease.outCubic });
    await wait(0.2);
    UI.letterbox(true, true);
    await wait(0.35);
    // 2 — run in through the light
    const run = frontOf(m, 0.35);
    fx.run = 0;
    tween(fx, { run: 1 }, { duration: 0.25 });
    tween(rig, { px: run.dest.x, py: run.dest.y, pz: run.dest.z }, { duration: 0.8, ease: Ease.inCubic });
    tween(m, { pop: 2.4 }, { duration: 0.8, ease: Ease.inCubic });
    sound.footsteps(0);
    await wait(0.76);
    sound.doorShut();
    openPage(m.project, i, projects.length, next, projectHandlers, { cut: true });
    fx.run = 0;
    sound.enterFilm(m.project.sound);
    await wait(0.6);
    state = 'project';
    return;
  }

  if (m.project.fx === 'swirl') {
    // In Pursuit of Violence: like its 解 turning into 死, the whole screen swirls as we zoom into the icon, and we're in
    // the galaxy stays as it is (the rings, the head, the other films), so there's all of it to bend round the icon
    UI.letterbox(true, true);
    m.settleMorph(1);            // 死 from the moment it's clicked (its own spin doesn't run under the swirl)
    // the camera turns to it while the screen twirls round it, and the lens zooms in at a steady rate the whole way,
    // right into the icon
    const d = camera.position.distanceTo(wp);
    const fit = 2 * Math.atan((m.sprite.scale.x * 1.05) / (2 * d)) * THREE.MathUtils.RAD2DEG;   // the icon filling the frame
    tween(rig, { lx: wp.x, ly: wp.y, lz: wp.z, parallax: 0 }, { duration: 0.6, ease: Ease.inOutCubic });
    fx.fov0 = rig.fov; fx.fov1 = fit * 0.5; fx.zoom = 0;
    tween(fx, { zoom: 1 }, { duration: 1.9, ease: Ease.linear });
    fx.swirl = 0;
    tween(fx, { swirl: 1 }, { duration: 1.9, ease: Ease.linear });
    await wait(0.55);
    sound.swell(0.8);           // rises through the rest of it and lands on the cut
    await wait(1.35);
    openPage(m.project, i, projects.length, next, projectHandlers, { cut: true });
    sound.enterFilm(m.project.sound);
    await wait(0.6);
    state = 'project';
    return;
  }

  if (m.project.fx === 'pop') {
    // Bill Dunn: he bursts out of the hedge — a documentary crash zoom onto him
    m.fire = 0;
    tween(m, { fire: 1 }, { duration: 1.4, ease: Ease.linear });
    for (const o of mementos) if (o !== m) tween(o, { focus: 0 }, { duration: 0.4 });
    tween(look, { head: 0.06, rings: 0.15 }, { duration: 0.6 });
    tween(rig, { lx: wp.x, ly: wp.y + 0.25, lz: wp.z, parallax: 0 }, { duration: 0.22, ease: Ease.outCubic });
    await wait(0.16);
    // the zoom: lens punches in, overshoots, the operator corrects
    const d = camera.position.distanceTo(wp);
    const want = 2 * Math.atan((m.sprite.scale.x * 1.05) / (2 * d)) * THREE.MathUtils.RAD2DEG;
    tween(rig, { fov: want * 0.86 }, { duration: 0.26, ease: Ease.outExpo });
    fx.shake = 0.5;
    tween(fx, { shake: 0 }, { duration: 0.6, ease: Ease.outCubic });
    UI.letterbox(true, true);
    await wait(0.26);
    tween(rig, { fov: want }, { duration: 0.35, ease: Ease.outCubic });
    await wait(0.55);
    openPage(m.project, i, projects.length, next, projectHandlers, { cut: true });
    sound.enterFilm(m.project.sound);
    await wait(0.6);
    state = 'project';
    return;
  }

  if (m.project.fx === 'violin') {
    // Pax 2026: the crowd walks across the lens and takes us with them
    m.fire = 0;
    tween(m, { fire: 1 }, { duration: 2.0, ease: Ease.linear });
    for (const o of mementos) if (o !== m) tween(o, { focus: 0 }, { duration: 1.0 });
    tween(look, { head: 0.08, rings: 0 }, { duration: 1.4 });
    const close = frontOf(m, 3.4);
    tween(rig, { lx: wp.x, ly: wp.y, lz: wp.z }, { duration: 1.2, ease: Ease.inOutCubic });
    tween(rig, { px: close.dest.x, py: close.dest.y, pz: close.dest.z, parallax: 0 }, { duration: 2.0, ease: Ease.inOutQuint });
    tween(m, { pop: 1.45 }, { duration: 2.0 });
    await wait(0.9);
    UI.letterbox(true);
    await wait(0.35);
    UI.wipe();
    await wait(0.55);
    openPage(m.project, i, projects.length, next, projectHandlers, { cut: true });
    sound.enterFilm(m.project.sound);
    await wait(0.6);
    state = 'project';
    return;
  }

  sound.swell();
  for (const o of mementos) if (o !== m) tween(o, { focus: 0 }, { duration: 0.9 * T });
  tween(look, { head: 0.08, rings: 0 }, { duration: 1.3 * T });
  tween(rig, { lx: wp.x, ly: wp.y, lz: wp.z }, { duration: 1.1 * T, ease: Ease.inOutCubic });
  tween(rig, { px: dest.x, py: dest.y, pz: dest.z, parallax: 0 }, { duration: 1.9 * T, ease: Ease.inOutQuint });
  tween(m, { pop: 1.7 }, { duration: 1.9 * T });
  await wait(0.9 * T);
  UI.letterbox(true);
  await wait(0.75 * T);
  openPage(m.project, i, projects.length, next, projectHandlers);
  sound.enterFilm(m.project.sound);
  await wait(0.6 * T);
  state = 'project';
}

async function closeProject() {
  if (state !== 'project') return;
  state = 'leaving';
  UI.letterbox(true);
  UI.closeProject();
  UI.setMode(null);
  sound.release();
  sound.exitFilm();
  selected.fire = 0; // the dog is back
  fx.swirl = fx.zoom = 0;
  await wait(0.35 * T);
  tween(rig, { ...home(), parallax: 1 }, { duration: 2.0 * T, ease: Ease.inOutQuint });
  tween(selected, { pop: 1 }, { duration: 1.8 * T });
  for (const o of mementos) tween(o, { focus: 1 }, { duration: 1.4 * T, delay: 0.5 * T });
  tween(look, { head: 1, rings: 1 }, { duration: 1.6 * T, delay: 0.3 * T });
  await wait(1.3 * T);
  UI.letterbox(false);
  await wait(0.7 * T);
  targetTimeScale = 1;
  selected = null;
  state = 'idle';
}

function openTheater() {
  if (state !== 'project') return;
  state = 'theater';
  sound.houseDown(true);
  UI.openTheater(selected.project, closeTheater);
}
function closeTheater() {
  if (state !== 'theater') return;
  UI.closeTheater();
  sound.houseDown(false);
  state = 'project';
}

/* ── about (click the head) ── */
async function openAbout() {
  if (state !== 'idle') return;
  state = 'entering';
  setHover(null);
  touchHover = null;
  UI.setMode('about');
  sound.swell(0.55);
  sound.enterFilm(site.about.sound);
  targetTimeScale = 0.18;
  for (const o of mementos) tween(o, { focus: 0.2 }, { duration: 1.2 * T });
  tween(look, { rings: 0.35, disperse: 0.1 }, { duration: 1.6 * T });
  tween(rig, aboutView(), { duration: 2.0 * T, ease: Ease.inOutQuint });
  await wait(0.7 * T);
  UI.openAbout(site.about);
  await wait(0.6 * T);
  state = 'about';
}
async function closeAbout() {
  if (state !== 'about') return;
  state = 'leaving';
  UI.closeAbout();
  UI.setMode(null);
  sound.release(0.6);
  sound.exitFilm();
  tween(rig, { ...home(), parallax: 1 }, { duration: 1.9 * T, ease: Ease.inOutQuint });
  for (const o of mementos) tween(o, { focus: 1 }, { duration: 1.4 * T, delay: 0.3 * T });
  tween(look, { rings: 1, disperse: 0 }, { duration: 1.6 * T });
  await wait(1.6 * T);
  targetTimeScale = 1;
  state = 'idle';
}

/* ── index ── */
function openIndex() {
  if (state !== 'idle') return;
  state = 'index';
  setHover(null);
  UI.setMode('index');
  targetTimeScale = 0.25;
  sound.tick();
  UI.openIndex(projects, {
    onHover: (i) => {
      const m = i == null ? null : mementos[i];
      if (m && m !== indexHover) sound.hover(i);
      indexHover = m;
    },
    onSelect: (i) => { closeIndex(); openProject(mementos[i]); },
    onClose: closeIndex,
  });
}
function closeIndex() {
  if (state !== 'index') return;
  UI.closeIndex();
  UI.setMode(null);
  indexHover = null;
  targetTimeScale = 1;
  state = 'idle';
}

function back() {
  if (state === 'theater') closeTheater();
  else if (state === 'project') closeProject();
  else if (state === 'about') closeAbout();
  else if (state === 'index') closeIndex();
}
function toggleSound() {
  soundOn = !soundOn;
  sound.setMuted(!soundOn);
  UI.setSoundLabel(soundOn);
}

/* ── input ── */
function setPointer(e) {
  pointer.x = e.clientX; pointer.y = e.clientY;
  pointer.nx = (e.clientX / innerWidth) * 2 - 1;
  pointer.ny = -((e.clientY / innerHeight) * 2 - 1);
  pointer.active = true;
  pointer.last = clock.elapsedTime;
  pointer.touch = e.pointerType !== 'mouse';
}
addEventListener('pointermove', setPointer);
addEventListener('mouseout', (e) => { if (!e.relatedTarget) pointer.active = false; });
canvas.addEventListener('pointerup', (e) => {
  setPointer(e);
  if (state !== 'idle') return;
  const t = pick();
  if (!pointer.touch) { if (t) activate(t); return; }
  // touch: first tap previews, second tap enters
  if (t && t === touchHover) { touchHover = null; activate(t); }
  else touchHover = t;
});
// trying fonts out on localhost: T cycles them
function devToast(text) {
  let t = document.getElementById('fx-toast');
  if (!t) {
    t = document.createElement('div'); t.id = 'fx-toast';
    t.style.cssText = "position:fixed;left:50%;top:22px;transform:translateX(-50%);z-index:70;font:400 12px/1.4 ui-monospace,Consolas,monospace;letter-spacing:.08em;color:#e9e3d8;background:rgba(0,0,0,.55);padding:6px 10px;opacity:.9;pointer-events:none;transition:opacity .4s;white-space:nowrap";
    document.body.append(t);
  }
  t.textContent = text;
  t.style.opacity = '.9'; clearTimeout(t._h); t._h = setTimeout(() => (t.style.opacity = '0'), 2600);
}
const cycle = (keys, cur) => keys[(keys.indexOf(cur) + 1) % keys.length];
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') back();
  if (location.hostname !== 'localhost' || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key.toLowerCase() === 'e') {      // lens effects on / off, to compare
    effects = !effects;
    post.setEffects(effects); orbits.comets = effects; store('fx', effects ? 'on' : 'off');
    devToast(`Effects ${effects ? 'on' : 'off'}: depth of field, rack focus, rays, halation, drift, comets   (E)`);
  }
  if (e.key.toLowerCase() === 'g') {      // galaxy look
    const keys = Object.keys(GALAXY_LOOKS); galaxy = cycle(keys, galaxy);
    orbits.setLook(galaxy); store('galaxy', galaxy);
    if (state === 'idle') tween(rig, { ...home() }, { duration: 1.8, ease: Ease.inOutCubic });
    devToast(`Galaxy ${keys.indexOf(galaxy) + 1}/${keys.length}: ${GALAXY_LOOKS[galaxy].label}   (G to change)`);
  }
  if (e.key.toLowerCase() === 'o') {      // orbit line style
    const keys = Object.keys(LINE_STYLES); lineStyle = cycle(keys, lineStyle);
    orbits.setLineStyle(lineStyle); store('lines', lineStyle);
    devToast(`Orbit lines ${keys.indexOf(lineStyle) + 1}/${keys.length}: ${LINE_STYLES[lineStyle].label}   (O to change)`);
  }
  if (e.key.toLowerCase() === 'f') {      // film look over everything (?looks=scope,vhs: flip between just those)
    const only = (new URLSearchParams(location.search).get('looks') || '').split(',').filter((k) => LOOKS[k]);
    const keys = only.length ? only : Object.keys(LOOKS); filmLook = cycle(keys, filmLook);
    post.film.set(filmLook); store('look', filmLook);
    devToast(`Film look ${keys.indexOf(filmLook) + 1}/${keys.length}: ${LOOKS[filmLook]}   (F to change)`);
  }
  if (e.key.toLowerCase() === 'd') {      // the dust in the plane: gas clouds / specks / both
    const keys = Object.keys(DUST_MODES); dust = cycle(keys, dust);
    atmo.setDust(dust); store('dust', dust);
    devToast(`Dust ${keys.indexOf(dust) + 1}/${keys.length}: ${DUST_MODES[dust]}   (D to change)`);
  }
  if (e.key.toLowerCase() === 't') {
    const keys = Object.keys(FONTS); fonts = cycle(keys, fonts);
    applyFonts(fonts); store('fonts', fonts);
    devToast(`Fonts ${keys.indexOf(fonts) + 1}/${keys.length}: ${FONTS[fonts].label}   (T to change)`);
  }
});
document.addEventListener('visibilitychange', () => sound.suspend(document.hidden));
addEventListener('resize', () => {
  const w = innerWidth, h = innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  post.setSize(w, h);
  orbits.setSize(w, h);
  UI.updateLetterbox();
  if (state === 'idle' || state === 'gate' || state === 'forming') Object.assign(rig, home());
});

function activate(t) { if (t === 'head') openAbout(); else openProject(t); }

const v3 = new THREE.Vector3();
const HEAD_C = new THREE.Vector3(0, 0.1 * HEAD_SCALE, 0);
function toScreen(p) {
  v3.copy(p).project(camera);
  return [(v3.x * 0.5 + 0.5) * innerWidth, (-v3.y * 0.5 + 0.5) * innerHeight];
}
function pxPerUnit(p) {
  const d = camera.position.distanceTo(p);
  return innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * d);
}
// Which picture is under the pointer. Where pictures overlap (or one is behind the head),
// the one whose middle you're closest to wins, so each stays reachable; the one already
// hovered gets a little head start so it doesn't flick back and forth. The head only
// counts when no picture is under the pointer.
function pick() {
  if (!pointer.active) return null;
  let best = null, bestS = Infinity;
  for (const m of mementos) {
    if (m.reveal < 0.6) continue;
    const [sx, sy] = toScreen(m.world);
    const r = Math.max(30, m.sprite.scale.x * 0.42 * pxPerUnit(m.world));
    let s = Math.hypot(sx - pointer.x, sy - pointer.y) / r;
    if (s >= 1) continue;
    if (m === hovered) s *= 0.8;
    if (s < bestS) { best = m; bestS = s; }
  }
  if (best) return best;
  const [hx, hy] = toScreen(HEAD_C);
  const u = pxPerUnit(HEAD_C) * HEAD_SCALE;
  return ((pointer.x - hx) / (0.82 * u)) ** 2 + ((pointer.y - hy) / (1.15 * u)) ** 2 < 1 ? 'head' : null;
}
function setHover(t) {
  if (t === hovered) return;
  hovered = t;
  canvas.style.cursor = t ? 'pointer' : '';
  if (!t) { UI.setLabel(null); return; }
  if (t === 'head') {
    sound.head();
    sound.preloadFilm(site.about.sound);
    UI.setLabel({ key: 'head', title: 'About', meta: 'Contact  ·  Links' });
  } else {
    sound.hover(t.index, (toScreen(t.world)[0] / innerWidth) * 1.6 - 0.8);   // the chime comes from where the film is
    sound.preloadFilm(t.project.sound);                                        // its music, ready for when you click
    if (t.project.fx === 'shoot') sound.cock();
    if (t.project.fx === 'door') sound.rattle();
    const p = t.project;
    UI.setLabel({ key: p.id, title: p.title });   // just the name
  }
}

/* ── loop ── */
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 1 / 20);
  const t = clock.elapsedTime;
  updateTweens(performance.now());

  if (state === 'idle') setHover(pointer.touch ? touchHover : pick());

  timeScale = damp(timeScale, hovered && state === 'idle' ? 0.1 : targetTimeScale, 3.2, dt);
  orbitTime += dt * timeScale;
  // (not at the gate: the camera holds still there, so the point you're reaching for doesn't slide away)
  const follow = pointer.active && state !== 'gate';
  pointer.sx = damp(pointer.sx, follow ? pointer.nx : 0, 2.2, dt);
  pointer.sy = damp(pointer.sy, follow ? pointer.ny : 0, 2.2, dt);

  // head: drifts on its own, turns to find you when you move
  if (head) {
    const tracking = (state === 'idle' || state === 'about') && pointer.active && !pointer.touch && t - pointer.last < 3;
    if (tracking) {
      let target = pointer.sx * 0.55 + (state === 'about' ? 0.25 : 0);
      target += Math.round((yaw - target) / (Math.PI * 2)) * Math.PI * 2;
      const step = damp(yaw, target, 2.4, dt) - yaw;
      yaw += THREE.MathUtils.clamp(step, -1.4 * dt, 1.4 * dt);
      pitch = damp(pitch, -pointer.sy * 0.16, 2.4, dt);
    } else if (head.photo) {
      // a photo only has a front: turn a little each way rather than all the way round
      yaw = damp(yaw, Math.sin(t * 0.14) * 0.42, 0.8, dt);
      pitch = damp(pitch, 0, 1.2, dt);
    } else {
      yaw += dt * 0.11 * (timeScale > 0.05 || state === 'forming' ? 1 : 0.3);
      pitch = damp(pitch, 0, 1.2, dt);
    }
    headGroup.rotation.set(pitch, yaw, 0);
    headGroup.position.y = Math.sin(t * 0.35) * 0.04;
    headHover = damp(headHover, hovered === 'head' || state === 'about' ? 1 : 0, 4, dt);
    const u = head.uniforms;
    u.uTime.value = t;
    u.uFade.value = look.head;
    u.uDisperse.value = look.disperse;
    u.uBright.value = 1 + headHover * 0.35;
  }
  stars.uniforms.uTime.value = t;
  bang.update(t);
  if (bang.since() != null) atmo.shock.value = Math.max(atmo.shock.value, bang.rippleRadius());   // the dust settles behind the head's ripple
  sky.update(dt, t, state === 'idle');
  // the drone swells a little and settles back with the camera's slow drift
  if (effects && (frameN = (frameN + 1) % 15) === 0) sound.setSwell(1 + 0.22 * Math.abs(Math.sin(t * 0.021)));
  stars.points.rotation.y = t * 0.004;
  shooting.update(dt, state !== 'gate' && state !== 'forming' && state !== 'project' && state !== 'theater', (pan) => sound.shimmer(pan));

  // orbits
  const activeHover = state === 'index' ? indexHover : hovered;
  hoverAny = damp(hoverAny, activeHover && activeHover !== 'head' ? 1 : 0, 4, dt);
  for (const r of RINGS) r.glow = damp(r.glow, activeHover && activeHover.ring === r ? 1 : 0, 4, dt);
  for (const m of mementos) {
    // they all turn together (so they never bunch up), each breathing slowly ahead and behind its place
    const a = m.angle0 + orbitTime * 0.045 + Math.sin(orbitTime * 0.05 + m.index * 1.7) * 0.22;
    m.ring.angle = a;
    m.sprite.position.set(Math.cos(a) * m.ring.radius, 0, Math.sin(a) * m.ring.radius);
    m.sprite.getWorldPosition(m.world);
    const z = m.world.z;
    const depth = THREE.MathUtils.smoothstep(z, -6, 5);
    let occ = 1;
    // behind the head: dimmed, but still there, seen through the point cloud
    if (z < -0.2) occ = 0.6 + 0.4 * THREE.MathUtils.smoothstep(Math.hypot(m.world.x, (m.world.y - HEAD_C.y) * 0.75), 0.75 * HEAD_SCALE, 1.55 * HEAD_SCALE);
    const on = m === activeHover || m === selected;
    m.h = damp(m.h, on ? 1 : 0, 5, dt);
    // hovered: comes out from behind the head, drawn over everything
    occ += (1 - occ) * m.h;
    m.occ = occ;
    m.ring.trailOn = m.reveal;   // its light trail along the orbit only once the picture is there
    m.sprite.renderOrder = on ? 3 : 0;      // over the others, still under its orbit line
    m.material.depthTest = !on;
    const dim = 1 - 0.5 * hoverAny * (1 - m.h);
    // the far side is dimmer, but never so dim a picture drops out
    m.material.opacity = Math.min(1, (0.58 + 0.42 * depth) * occ * dim * m.reveal * m.focus);
    m.sprite.scale.setScalar(m.ring.size * (0.86 + 0.28 * depth) * (1 + 0.6 * m.h) * m.pop);
    // each picture faces along its orbit a little, so it narrows as it swings round the sides (flat-on when hovered)
    m.sprite.scale.x *= 1 - (1 - (0.74 + 0.26 * Math.abs(Math.sin(a)))) * (1 - m.h);
    if (m.signal) m.material.color.setScalar(0.6 + 0.4 * m.h);   // dim and still until you're on it
    else if (m.cutout || m.door) m.material.color.setScalar(1);
    else if (iconFX.mode !== 'none') m.material.color.setScalar(0.7 * (1 + 0.5 * m.h)); // shader output is already coloured; keep it under the bloom
    else m.material.color.setRGB(1, 0.93, 0.85).multiplyScalar(1 + 0.8 * m.h);
    m.update(dt, on);
    if (!m.signal) iconFX.run(m, t, dt);
  }
  orbits.update(look.rings, hoverAny, dt);
  atmo.update(t, orbitTime, look);

  // camera (with effects on, it slowly drifts round the galaxy so the depth shows)
  if (fx.zoom > 0) rig.fov = fx.fov0 * Math.pow(fx.fov1 / fx.fov0, fx.zoom);
  if (Math.abs(camera.fov - rig.fov) > 1e-4) { camera.fov = rig.fov; camera.updateProjectionMatrix(); }
  const par = rig.parallax;
  const drift = effects ? Math.sin(t * 0.021) * 0.16 * par : 0;
  const ox = rig.px + (pointer.sx * 0.5 + Math.sin(t * 0.11) * 0.12) * par - rig.lx, oz = rig.pz - rig.lz;
  camera.position.set(
    rig.lx + ox * Math.cos(drift) - oz * Math.sin(drift),
    rig.py + (pointer.sy * 0.28 + Math.sin(t * 0.07) * 0.06) * par,
    rig.lz + ox * Math.sin(drift) + oz * Math.cos(drift),
  );
  camera.lookAt(rig.lx, rig.ly, rig.lz);
  if (fx.shake > 0.001) {
    const k = fx.shake * fx.shake;
    camera.translateX((Math.sin(t * 97) * 0.6 + Math.sin(t * 61)) * 0.06 * k);
    camera.translateY((Math.cos(t * 83) * 0.6 + Math.sin(t * 47)) * 0.05 * k);
    camera.rotateZ(Math.sin(t * 71) * 0.012 * k);
  }
  if (fx.run > 0.001) {
    // handheld, running: footfall bob + side sway
    const ph = t * Math.PI * 2 * 2.6;
    camera.translateY(Math.abs(Math.sin(ph / 2)) * 0.07 * fx.run - 0.035 * fx.run);
    camera.translateX(Math.sin(ph / 2) * 0.03 * fx.run);
    camera.rotateZ(Math.sin(ph / 2) * 0.02 * fx.run);
  }
  // the point you click to enter sits exactly where the big bang will go off
  if (state === 'gate') {
    camera.updateMatrixWorld();
    const p = bang.centre.clone().project(camera);
    UI.placeGate((p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight);
  }

  // label follows its target
  if (hovered && state === 'idle') {
    if (hovered === 'head') {
      const [x, y] = toScreen(HEAD_C);
      const u = pxPerUnit(HEAD_C) * HEAD_SCALE;
      UI.placeLabel(x + u * 0.95, y - u * 0.2, false);
    } else {
      const [hx] = toScreen(HEAD_C);
      const [x, y] = toScreen(hovered.world);
      const r = hovered.sprite.scale.x * 0.36 * pxPerUnit(hovered.world);
      // label on the side away from the head, unless that runs off-screen
      let flip = x < hx;
      if (flip && x - r < 260) flip = false;
      if (!flip && x + r > innerWidth - 260) flip = true;
      UI.placeLabel(flip ? x - r : x + r, y, flip);
    }
  }

  // lens: light rays come from the head; focus rests on the middle of the galaxy and racks to a hovered film
  if (effects) {
    camera.updateMatrixWorld();
    const [hx, hy] = toScreen(HEAD_C);
    post.rays.uniforms.uCenter.value.set(hx / innerWidth, 1 - hy / innerHeight);
    const hm = hovered && hovered !== 'head' && state === 'idle' ? hovered : null;
    let want;
    if (hm) { const [x, y] = toScreen(hm.world); want = { x: x / innerWidth, y: 1 - y / innerHeight, inner: 0.07, outer: 0.4, max: 6 }; }
    else want = { x: hx / innerWidth, y: 1 - hy / innerHeight, inner: 0.26, outer: 0.85, max: 3.2 };
    for (const k in want) post.focus[k] = damp(post.focus[k], want[k], 4.5, dt);
    post.focus.apply();
  }

  // the swirl into a film (In Pursuit of Violence) stays centred on the icon as the camera moves
  post.swirl.enabled = fx.swirl > 0.001 && !!selected;
  if (post.swirl.enabled) {
    camera.updateMatrixWorld();
    const [x, y] = toScreen(selected.world);
    post.swirl.uniforms.uCenter.value.set(x / innerWidth, 1 - y / innerHeight);
    post.swirl.uniforms.uAmt.value = fx.swirl;  }

  post.film.update(t, innerWidth, innerHeight, PR);
  post.composer.render(dt);
}
frame();

// handy for tuning from the browser console on localhost
if (location.hostname === 'localhost') window.__dbg = { camera, post, stars, mementos, RINGS, orbits, atmo, bang, rig, look, sound, get head() { return head; }, renderer, openProject, shooting };

// the test page (test.html) drives the site through this, on localhost only
if (location.hostname === 'localhost') window.__test = {
  get state() { return state; },
  lists: { lines: LINE_STYLES, galaxy: GALAXY_LOOKS, look: LOOKS, dust: DUST_MODES, fonts: FONTS },
  current: () => ({ lines: lineStyle, galaxy, look: filmLook, dust, fonts, effects }),
  films: projects.map((p) => ({ id: p.id, title: p.title })),
  // the same as the keys (O, G, F, D, T, E), and remembered the same way
  set(kind, v) {
    if (kind === 'lines' && LINE_STYLES[v]) { lineStyle = v; orbits.setLineStyle(v); store('lines', v); }
    if (kind === 'galaxy' && GALAXY_LOOKS[v]) { galaxy = v; orbits.setLook(v); store('galaxy', v); if (state === 'idle') tween(rig, { ...home() }, { duration: 1.8, ease: Ease.inOutCubic }); }
    if (kind === 'look' && LOOKS[v]) { filmLook = v; post.film.set(v); store('look', v); }
    if (kind === 'dust' && DUST_MODES[v]) { dust = v; atmo.setDust(v); store('dust', v); }
    if (kind === 'fonts' && FONTS[v]) { fonts = v; applyFonts(v); store('fonts', v); }
    if (kind === 'effects') { effects = !!v; post.setEffects(effects); orbits.comets = effects; store('fx', effects ? 'on' : 'off'); }
  },
  // the rings carved again (and the pictures popping in after), from the galaxy, with their sounds
  replayRings(speed = 1) {
    if (state !== 'idle') return false;
    const I = T * speed, pics = (RINGS_FOR + RING_GAP * (RINGS.length - 1) * 0.6) * I;
    RINGS.forEach((r) => { killTweensOf(r, ['draw']); r.draw = 0; });
    mementos.forEach((m) => { killTweensOf(m, ['reveal', 'pop']); m.reveal = 0; m.pop = 0.001; });
    formRings(0.3, I);
    formPictures(0.3 + pics, I);
    sound.formSounds(0.3, mementos.map((m, i) => 0.3 + pics + i * 0.2 * I));
    return true;
  },
  // hold the rings at one moment of being carved (0..1 across the whole formation; 1 = all done)
  scrubRings(v) {
    const total = RINGS_FOR + RING_GAP * (RINGS.length - 1);
    RINGS.forEach((r, i) => { killTweensOf(r, ['draw']); const p = Math.min(1, Math.max(0, (v * total - i * RING_GAP) / RINGS_FOR)); r.draw = (1 - Math.cos(Math.PI * p)) / 2; });
    mementos.forEach((m) => { killTweensOf(m, ['reveal', 'pop']); m.reveal = v >= 1 ? 1 : 0; m.pop = v >= 1 ? 1 : 0.001; });
  },
  open: (id) => { const m = mementos.find((x) => x.project.id === id); if (m) openProject(m); },
  about: () => openAbout(),
  index: () => openIndex(),
  back: () => back(),
};
