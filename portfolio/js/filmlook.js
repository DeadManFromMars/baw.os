// Film looks: one last pass over everything (after the lens), each a different stock, process or format.
// Pick one in projects.js (site.look); on localhost F cycles them.
import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export const LOOKS = {
  none: 'No film look',
  print: 'Print film: teal shadows, warm skin and highlights, a soft S-curve (a Kodak 2383 kind of print)',
  sixteen: '16mm: grain, the gate weaving, a little soft, warm, the light breathing',
  super8: 'Super 8: heavy grain, saturated and warm, flicker, light leaks, the rounded gate',
  bleach: 'Bleach bypass: the silver left in, colour drained, hard contrast',
  trix: 'Tri-X: black and white through a red filter, deep blacks, grain',
  xpro: 'Cross-processed: green shadows, yellow highs, magenta in between, punchy',
  aerochrome: 'Aerochrome: infrared colour film, warm things go pink and red',
  night: 'Day for night: underexposed and blue, like moonlight shot in daylight',
  vhs: 'VHS: colour bleeding sideways, soft, tape noise, a tracking line now and then',
  riso: 'Risograph: two inks, pink and blue, printed in a halftone screen',
  scope: 'Anamorphic: blue streaks across the bright lights, a cool sheen',
  scopevhs: 'Anamorphic on VHS: shot with the anamorphic lens, then dubbed to tape',
};
const KEYS = Object.keys(LOOKS);

const FilmShader = {
  uniforms: { tDiffuse: { value: null }, uMode: { value: 0 }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uMode, uTime; uniform vec2 uRes;
    varying vec2 vUv;
    // (no sin(): at screen-sized coordinates it loses precision and the noise turns into stripes)
    float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
    float luma(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
    vec3 sat(vec3 c, float s){ return mix(vec3(luma(c)), c, s); }
    vec3 contrast(vec3 c, float k){ return clamp((c - .5) * k + .5, 0., 1.); }
    vec3 scurve(vec3 c){ return c * c * (3. - 2. * c); }
    float scurve(float c){ return c * c * (3. - 2. * c); }
    // film grain, new every frame at 24fps, stronger in the mids
    float grain(vec2 uv, float size){ float f = floor(uTime * 24.); return hash(floor(uv * uRes / size) + f * 17.13) - .5; }
    bool is(float m){ return abs(uMode - m) < .5; }
    void main(){
      vec2 uv = vUv;
      float frame = floor(uTime * 24.);
      bool vhs = is(9.) || is(12.), scope = is(11.) || is(12.);   // 12: shot anamorphic, then put on tape
      // the gate weaving: the whole frame drifts a pixel or two, frame to frame
      if (is(2.) || is(3.)) uv += (vec2(hash(vec2(frame, 1.)), hash(vec2(frame, 7.))) - .5) * (is(3.) ? 3.5 : 1.6) / uRes;
      // VHS: each line slips sideways a little, more near the tracking band
      if (vhs) {
        float band = 1. - smoothstep(0., .07, fract(uv.y - uTime * .07));   // a thin band rolling up the screen
        uv.x += (noise(vec2(uv.y * 240., uTime * 30.)) - .5) * (.0016 + band * .012);
      }
      vec3 c = texture2D(tDiffuse, uv).rgb;
      // a little softer: 16mm, Super 8, VHS
      if (is(2.) || is(3.) || vhs) {
        vec2 px = (vhs ? vec2(2.2, .6) : vec2(.9)) / uRes;
        c = c * .4 + (texture2D(tDiffuse, uv + px).rgb + texture2D(tDiffuse, uv - px).rgb + texture2D(tDiffuse, uv + vec2(px.x, -px.y)).rgb) * .2;
      }
      // anamorphic: blue streaks off the bright lights, a cool sheen (the lens comes before the tape)
      vec3 streakAdd = vec3(0.);
      if (scope) {
        vec3 streak = vec3(0.);
        for (int i = 1; i <= 16; i++) {
          float o = float(i) * 9. / uRes.x;
          streak += max(texture2D(tDiffuse, uv + vec2(o, 0.)).rgb - .6, 0.) + max(texture2D(tDiffuse, uv - vec2(o, 0.)).rgb - .6, 0.);
        }
        streakAdd = luma(streak) / 16. * vec3(.25, .5, 1.) * 1.6;
        c += streakAdd;
        c *= mix(vec3(.95, .98, 1.06), vec3(1.04, 1., .95), smoothstep(.1, .7, luma(c)));
      }
      float l = luma(c);
      vec2 cc = vUv - .5;

      if (is(1.)) {                                       // print film
        c = mix(c, scurve(c), .55);
        c *= mix(vec3(.86, 1.02, 1.08), vec3(1.08, 1., .88), smoothstep(.05, .65, l));
        c = c * .94 + .025;
      } else if (is(2.)) {                                // 16mm
        c = mix(c, scurve(c), .35) * vec3(1.05, 1., .9) + .015;
        c *= .96 + .04 * hash(vec2(frame, 3.));
        c += grain(vUv, 1.6) * .09 * (.3 + l);
      } else if (is(3.)) {                                // Super 8
        c = sat(mix(c, scurve(c), .5), 1.35) * vec3(1.12, .98, .78) + vec3(.03, .015, 0.);
        c *= .9 + .1 * hash(vec2(frame, 5.));
        float leak = smoothstep(.6, 0., length(vUv - vec2(1.05 + .2 * sin(uTime * .4), .2 + .5 * noise(vec2(uTime * .3, 2.))))) * (.25 + .25 * sin(uTime * .9));
        c += leak * vec3(1., .42, .12);
        c += grain(vUv, 2.4) * .16 * (.4 + l);
        vec2 g = abs(cc) * 2.; float gate = 1. - smoothstep(.86, 1., length(pow(g, vec2(6.))) );   // rounded corners
        c *= gate;
      } else if (is(4.)) {                                // bleach bypass
        c = mix(c, vec3(l), .62);
        c = contrast(c, 1.45) * vec3(1., 1.01, 1.03);
      } else if (is(5.)) {                                // Tri-X
        float m = dot(c, vec3(.55, .35, .1));             // through a red filter: skies dark, skin light
        m = scurve(clamp((m - .04) * 1.25, 0., 1.));
        m += grain(vUv, 1.8) * .12 * (.3 + m);
        c = vec3(m) * vec3(1., .985, .96);
      } else if (is(6.)) {                                // cross-processed
        c = contrast(c, 1.3);
        c = vec3(smoothstep(.1, .95, c.r), c.g * 1.05 + .03, smoothstep(-.1, 1.2, c.b) * .78);
        c = sat(c, 1.25);
      } else if (is(7.)) {                                // Aerochrome
        c = vec3(c.g * .9 + c.r * .45, c.r * .5 + c.b * .3, c.b * .9 + c.g * .25);
        c = sat(contrast(c, 1.15), 1.3);
      } else if (is(8.)) {                                // day for night
        c = sat(c, .45) * vec3(.55, .72, 1.05) * .78;
        c = contrast(c, 1.12);
      } else if (vhs) {                                   // VHS
        // the colour lags behind the brightness
        vec3 chroma = texture2D(tDiffuse, uv - vec2(.006, 0.)).rgb + streakAdd;
        c = vec3(l) + (chroma - vec3(luma(chroma))) * 1.15;
        c = sat(c, 1.1) * vec3(1., .98, 1.04) + .02;
        c *= .93 + .07 * sin(vUv.y * uRes.y * 1.5);       // the lines, faint
        c += (hash(vUv * uRes + frame) - .5) * .06;
        float band = 1. - smoothstep(0., .025, fract(vUv.y - uTime * .07));
        c += band * .12 * hash(vec2(floor(vUv.x * 120.), frame));
      } else if (is(10.)) {                               // risograph
        // two inks on dark paper: blue for the shadows and mids, fluorescent pink for the lights, each a halftone screen
        float s = 5.;
        vec2 p1 = mat2(.966, -.259, .259, .966) * vUv * uRes / s, p2 = mat2(.707, -.707, .707, .707) * vUv * uRes / s;
        float d1 = length(fract(p1) - .5), d2 = length(fract(p2) - .5);
        float blue = step(d1, sqrt(clamp(l * 1.6, 0., 1.)) * .55);
        float pink = step(d2, sqrt(clamp((l - .18) * 1.8, 0., 1.)) * .6);
        vec3 paper = vec3(.05, .045, .06);
        c = paper + blue * vec3(.08, .28, .75) * .9 + pink * vec3(1., .3, .55) * .85;
        c += (hash(vUv * uRes * .5) - .5) * .03;
      }
      gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
    }`,
};

export function createFilmPass() {
  const pass = new ShaderPass(FilmShader);
  pass.enabled = false;
  return {
    pass,
    set(key) { const i = Math.max(0, KEYS.indexOf(key)); pass.uniforms.uMode.value = i; pass.enabled = i > 0; },
    update(t, w, h, pr) { pass.uniforms.uTime.value = t; pass.uniforms.uRes.value.set(w * pr, h * pr); },
  };
}
