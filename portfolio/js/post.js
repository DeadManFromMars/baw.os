// Post-processing, in order:
//   render → light rays from the head → depth of field (two passes) → bloom → output → lens
// The lens pass does the vignette, a slight colour fringe, halation (film's warm bleed round the
// brightest highlights) and the grade. Film grain is CSS, so it also sits over the HTML pages.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { createFilmPass } from './filmlook.js';

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;

// light rays: only the light right round the head casts them, so they come out of the head as soft
// shafts through the dust (sampling back toward the head, counting only what's close to it)
const RaysShader = {
  uniforms: { tDiffuse: { value: null }, uCenter: { value: new THREE.Vector2(0.5, 0.55) }, uStrength: { value: 0.5 }, uAspect: { value: 1.6 } },
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 uCenter; uniform float uStrength, uAspect;
    varying vec2 vUv;
    void main(){
      vec3 base = texture2D(tDiffuse, vUv).rgb;
      vec2 dir = (vUv - uCenter) / 40.;
      vec2 uv = vUv; float decay = 1.; vec3 acc = vec3(0.);
      for (int i = 0; i < 40; i++) {
        uv -= dir;
        vec3 s = texture2D(tDiffuse, uv).rgb;
        vec2 d = (uv - uCenter) * vec2(uAspect, 1.);
        float src = smoothstep(.075, .015, length(d));                    // the head, and nothing else
        acc += s * max(dot(s, vec3(.3, .59, .11)) - .2, 0.) * src * decay;
        decay *= .965;
      }
      // fade the shafts out with distance so they never reach the edges
      float fall = smoothstep(.75, .1, length((vUv - uCenter) * vec2(uAspect, 1.)));
      gl_FragColor = vec4(base + acc * uStrength * .1 * fall * vec3(1., .93, .84), 1.);
    }`,
};

// depth of field: blur grows with distance from a focus point (an ellipse); separable, run twice
const DofShader = {
  uniforms: {
    tDiffuse: { value: null }, uDir: { value: new THREE.Vector2(1, 0) }, uRes: { value: new THREE.Vector2(1, 1) },
    uFocus: { value: new THREE.Vector2(0.5, 0.5) }, uZone: { value: new THREE.Vector2(0.2, 0.7) }, uMax: { value: 4 }, uAspect: { value: 1.6 },
  },
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 uDir, uRes, uFocus, uZone; uniform float uMax, uAspect;
    varying vec2 vUv;
    void main(){
      vec2 d = (vUv - uFocus) * vec2(uAspect * .55, 1.);
      float r = uMax * smoothstep(uZone.x, uZone.y, length(d));
      if (r < .25) { gl_FragColor = texture2D(tDiffuse, vUv); return; }
      vec2 st = uDir / uRes * r / 4.;
      vec4 acc = vec4(0.); float ws = 0.;
      for (int i = -4; i <= 4; i++) { float w = exp(-float(i * i) / 8.); acc += texture2D(tDiffuse, vUv + st * float(i)) * w; ws += w; }
      gl_FragColor = acc / ws;
    }`,
};

// the whole screen twirls round a point, the icon with it (In Pursuit of Violence's way in, while the lens zooms
// in on it): the middle turns most, the edges are dragged after it, building up gradually. uAmt 0..1
const SwirlShader = {
  uniforms: { tDiffuse: { value: null }, uCenter: { value: new THREE.Vector2(0.5, 0.5) }, uAmt: { value: 0 }, uAspect: { value: 1.6 } },
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 uCenter; uniform float uAmt, uAspect;
    varying vec2 vUv;
    void main(){
      vec2 d = (vUv - uCenter) * vec2(uAspect, 1.);
      float r = length(d), a = uAmt;
      float ang = a * a * (12. + 14. / (1. + 4. * r));         // the whole screen wound round, the middle hardest
      float s = sin(ang), c = cos(ang);
      float pinch = r > 0. ? pow(min(r, 1.), -.55 * a) : 1.;   // and sucked in toward it
      vec2 p = mat2(c, s, -s, c) * d * pinch;
      vec2 uv = uCenter + p / vec2(uAspect, 1.);
      uv = 1. - abs(1. - mod(uv, 2.));                         // past the edge, mirrored, so the screen stays full
      vec3 col = texture2D(tDiffuse, uv).rgb;
      gl_FragColor = vec4(col * (1. - smoothstep(.88, 1., a)), 1.);
    }`,
};

const LensShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0.6 },
    uCA: { value: 0.012 },
    uHal: { value: 0.9 },
    uHalR: { value: new THREE.Vector2(0.006, 0.0096) },
  },
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVignette, uCA, uHal;
    uniform vec2 uHalR;
    varying vec2 vUv;
    void main(){
      vec2 c = vUv - .5;
      vec2 off = c * dot(c, c) * uCA;
      vec3 col;
      col.r = texture2D(tDiffuse, vUv + off).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - off).b;
      // halation: the brightest light bleeds a warm red-orange ring into what's around it
      if (uHal > 0.) {
        vec3 h = vec3(0.);
        for (int i = 0; i < 12; i++) {
          float a = float(i) * .5236;
          vec2 o = vec2(cos(a), sin(a));
          h += max(texture2D(tDiffuse, vUv + o * uHalR).rgb - .55, 0.);
          h += max(texture2D(tDiffuse, vUv + o * uHalR * 2.2).rgb - .55, 0.) * .6;
        }
        col += dot(h, vec3(.33)) / 19. * vec3(1., .34, .13) * uHal;
      }
      float v = smoothstep(.95, .25, length(c * vec2(1., 1.15)));
      col *= mix(1., v, uVignette);
      // grade: shadows lean cold, highlights warm, a gentle filmic shoulder
      float l = dot(col, vec3(.2126, .7152, .0722));
      col *= mix(vec3(.94, 1., 1.07), vec3(1.05, 1., .93), smoothstep(.08, .7, l));
      col = col / (1. + col * .12) * 1.08;
      gl_FragColor = vec4(col, 1.);
    }`,
};

export function createPost(renderer, scene, camera, pr) {
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(pr);
  composer.setSize(innerWidth, innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  const rays = new ShaderPass(RaysShader);
  composer.addPass(rays);
  const dofH = new ShaderPass(DofShader), dofV = new ShaderPass(DofShader);
  dofV.uniforms.uDir.value.set(0, 1);
  composer.addPass(dofH); composer.addPass(dofV);
  // high threshold: only the brightest overlaps glow, the black stays black
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.5, 0.4, 0.85);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const swirl = new ShaderPass(SwirlShader);
  swirl.enabled = false;              // only while it's swirling
  composer.addPass(swirl);
  const lens = new ShaderPass(LensShader);
  composer.addPass(lens);
  // and last, a film look over everything (js/filmlook.js), off until one is picked
  const film = createFilmPass();
  composer.addPass(film.pass);

  const sizeUniforms = (w, h) => {
    for (const p of [dofH, dofV]) { p.uniforms.uRes.value.set(w * pr, h * pr); p.uniforms.uAspect.value = w / h; }
    rays.uniforms.uAspect.value = w / h;
    swirl.uniforms.uAspect.value = w / h;
    lens.uniforms.uHalR.value.set(0.006, 0.006 * (w / h));
  };
  sizeUniforms(innerWidth, innerHeight);

  // focus: where (0..1 screen uv, y up), how wide the sharp zone is, how soft it gets
  const focus = {
    x: 0.5, y: 0.55, inner: 0.24, outer: 0.8, max: 3.2,
    apply() {
      for (const p of [dofH, dofV]) {
        p.uniforms.uFocus.value.set(this.x, this.y);
        p.uniforms.uZone.value.set(this.inner, this.outer);
        p.uniforms.uMax.value = this.max * pr;
      }
    },
  };
  return {
    composer, bloom, lens, rays, focus, film, swirl,
    setEffects(on) { rays.enabled = dofH.enabled = dofV.enabled = on; lens.uniforms.uHal.value = on ? 0.9 : 0; },
    setSize(w, h) { composer.setSize(w, h); sizeUniforms(w, h); },
  };
}
