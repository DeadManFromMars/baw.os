// Icon shaders: every memento runs through its own GPU feedback loop.
// Each frame is built from the icon *and the previous frame*, so the effect
// accumulates over time — trails, smears, melt — instead of being a flat overlay.
//
// Techniques (written fresh here, after):
//   ping-pong render-target feedback — the standard three.js FBO pattern
//   datamosh: block "motion vectors" dragging the last frame — after the Codrops
//     real-time datamosh write-up (tympanus.net/codrops, 2026)
//   domain warping: noise feeding noise — after Inigo Quilez, iquilezles.org/articles/warp
import * as THREE from 'three';

export const ICON_SHADERS = ['mosh', 'melt', 'echo', 'thermal', 'crackle', 'none'];
const MODE = { none: 0, mosh: 1, melt: 2, echo: 3, thermal: 4, crackle: 5, signal: 6 };
const SZ = 256;

const vert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

const frag = /* glsl */ `
precision highp float;
uniform sampler2D tIcon, tPrev;
uniform float uTime, uDt, uHover, uFire, uMode, uSeed;
varying vec2 vUv;

float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h22(vec2 p){ float a = h21(p); return vec2(a, h21(p + a)); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++){ s += a * vnoise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
float lum(vec3 c){ return dot(c, vec3(.299, .587, .114)); }
// only the crisp core of the line goes into the loop — feeding the soft glow back just fills shapes in
vec3 icon(vec2 uv){ vec3 c = texture2D(tIcon, uv).rgb; return c * smoothstep(.32, .7, dot(c, vec3(.299, .587, .114))); }
vec3 prev(vec2 uv){ return texture2D(tPrev, clamp(uv, 0., 1.)).rgb; }
vec4 prevA(vec2 uv){ return texture2D(tPrev, clamp(uv, 0., 1.)); }
vec3 hue(vec3 c, float a){   // rotate hue around the grey axis
  const vec3 k = vec3(.57735);
  float ca = cos(a); return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1. - ca);
}

void main(){
  vec2 uv = vUv;
  float t = uTime + uSeed * 13.7;
  float H = uHover, F = uFire;
  vec3 ic = icon(uv);
  vec3 col = ic;
  float alpha = -1.;

  if (uMode < .5) {
    col = ic;

  } else if (uMode < 1.5) {
    // ── MOSH: blocks carry motion vectors that drag the last frame; some blocks stick,
    //    some refresh (an I-frame), bright pixels smear sideways like a sort
    float n = mix(10., 22., h21(vec2(floor(t * 2.), uSeed)));
    vec2 b = floor(uv * n);
    float tick = floor(t * (5. + 10. * H));
    vec2 mv = (h22(b + tick) - .5) * (.025 + .07 * H + .12 * F);
    float roll = h21(b + tick * 1.37);
    vec2 suv = uv - mv;
    vec3 p = prev(suv);
    float l = lum(p);
    if (l > .35) p = max(p, prev(suv + vec2(.02 + .05 * H, 0.)) * .9);   // sort-like streak
    vec3 split = vec3(prev(suv + vec2(.006 + .02 * H, 0.)).r, p.g, prev(suv - vec2(.006 + .02 * H, 0.)).b);
    float keep = roll > .8 ? .995 : .93;                                 // stuck blocks hold, the rest fall away
    vec3 moshed = split * keep;
    float iframe = step(roll, .04 + .1 * (1. - H));                       // some blocks snap back to clean
    col = mix(max(moshed, ic * .55), ic, iframe);

  } else if (uMode < 2.5) {
    // ── MELT: domain-warped flow (noise feeding noise) advects the old frame;
    //    it drips and drifts and ages from cream to rust to black
    vec2 p = uv * 3.;
    vec2 q = vec2(fbm(p + vec2(0., t * .07)), fbm(p + vec2(5.2, 1.3) - t * .05));
    vec2 r = vec2(fbm(p + 4. * q + vec2(1.7, 9.2) + t * .1), fbm(p + 4. * q + vec2(8.3, 2.8)));
    vec2 flow = (r - .5) * (.012 + .02 * H + .03 * F) + vec2(0., .003 + .004 * H);    // + a slow drip
    vec3 pv = prev(uv + flow);
    pv *= vec3(.99, .94, .88) * (.965 + .015 * H);
    col = max(pv, ic);

  } else if (uMode < 3.5) {
    // ── ECHO: video feedback — the last frame, shrunk and turned, colour drifting each pass
    vec2 c = uv - .5;
    float z = 1.045 + .035 * H + .06 * F, a = (.03 + .05 * H) * sin(t * .3 + uSeed);   // >1: each echo grows outward
    c = mat2(cos(a), -sin(a), sin(a), cos(a)) * c / z;
    vec2 puv = c + .5;
    vec3 pv = vec3(prev(puv * 1. + (puv - .5) * .012).r, prev(puv).g, prev(puv - (puv - .5) * .012).b);
    pv = hue(pv, .45 + .3 * H) * (.84 + .06 * H);
    float inside = step(abs(puv.x - .5), .5) * step(abs(puv.y - .5), .5);
    col = max(ic, pv * inside);

  } else if (uMode < 4.5) {
    // ── THERMAL: the line is heat; it diffuses, cools, and reads out in false colour
    vec2 px = vec2(1.5 / ${SZ}.);
    float heat = (prevA(uv + px.xy * vec2(1, 0)).a + prevA(uv - px.xy * vec2(1, 0)).a
                + prevA(uv + px.xy * vec2(0, 1)).a + prevA(uv - px.xy * vec2(0, 1)).a) * .25;
    heat = heat * (.93 + .03 * H) + lum(ic) * (.28 + .3 * H + F);
    heat = clamp(heat, 0., 1.6);
    float x = clamp(heat, 0., 1.);
    vec3 iron = mix(vec3(.02, 0., .08), vec3(.42, 0., .55), smoothstep(0., .25, x));
    iron = mix(iron, vec3(.95, .12, .05), smoothstep(.2, .5, x));
    iron = mix(iron, vec3(1., .65, .05), smoothstep(.45, .75, x));
    iron = mix(iron, vec3(1., 1., .85), smoothstep(.75, 1., x));
    float scan = .88 + .12 * sin(uv.y * 180. + t * 9.);
    float sensor = (h21(uv * 300. + floor(t * 24.)) - .5) * .08;
    col = iron * scan * smoothstep(.0, .06, x) + sensor * smoothstep(.0, .1, x);
    alpha = clamp(heat, 0., 1.);

  } else if (uMode > 5.5) {
    // ── SIGNAL: a cut-out received from somewhere far off. At rest it's a touch soft and cool,
    //    with faint scanlines and the odd slow roll; when you look at it, it locks: clean, full colour.
    //    (Kept gentle on purpose: readable, in colour, no strobing.)
    float lock = smoothstep(0., 1., H);
    float weak = 1. - lock;
    float frame = floor(t * 12.);
    // a slow, occasional roll and the faintest line wobble
    float roll = fract(uv.y * 1.6 - t * .08 + h21(vec2(floor(t * .25), uSeed)));
    float band = smoothstep(.95, .99, roll) * weak;
    float line = floor(uv.y * 90.);
    float tear = (h21(vec2(line, frame)) - .5) * (.0025 * weak + .018 * band);
    vec2 suv = uv + vec2(tear, 0.);
    // colour channels slipping, just slightly
    float cs = .004 * weak + .006 * band;
    vec4 cr = texture2D(tIcon, suv + vec2(cs, 0.)), cg = texture2D(tIcon, suv), cb = texture2D(tIcon, suv - vec2(cs, cs * .3));
    vec3 c = vec3(cr.r, cg.g, cb.b);
    float a = max(cg.a, max(cr.a, cb.a) * .7);
    // a received picture at rest: a little lift, a touch cooler, faint scanlines and grain.
    // Hovered (locked) it's just the picture: none of that.
    c = mix(c * 1.06 + .02, c, lock);
    c = mix(vec3(dot(c, vec3(.299, .587, .114))) * vec3(.92, .98, 1.05), c, .82 + .18 * lock);
    float sl = .92 + .08 * sin(uv.y * ${SZ}. * 1.5708);
    c *= mix(sl, 1., lock);
    c += (h21(uv * ${SZ}. + frame) - .5) * .07 * weak * a;
    // no dropouts; just a slow breath in brightness while it's weak
    float strength = mix(.93, 1., lock) * (1. - .03 * weak * sin(t * 1.3 + uSeed));
    // a short phosphor ghost of the last frames (only at rest)
    vec4 pv = texture2D(tPrev, uv);
    col = max(c * strength, pv.rgb * .5 * weak);
    alpha = max(a * strength, pv.a * .5 * weak);
    col *= step(.001, alpha);

  } else {
    // ── CRACKLE: the line as unstable current — jittered, doubled, arcing
    float j = floor(t * (14. + 20. * H));
    vec2 d1 = (vec2(vnoise(uv * 38. + j), vnoise(uv * 38. - j + 7.)) - .5) * (.018 + .03 * H + .05 * F);
    vec2 d2 = (vec2(vnoise(uv * 90. + j * 1.7), vnoise(uv * 90. + 3. - j)) - .5) * (.01 + .02 * H);
    float a = lum(icon(uv + d1)), b = lum(icon(uv + d2 + d1 * .5)), core = lum(ic);
    float flick = .55 + .45 * step(.3, h21(vec2(j, uSeed)));
    col = vec3(.35, .55, 1.) * a * 1.4 * flick + vec3(.9, .4, 1.) * b * .8 + vec3(1., .97, .9) * core;
    vec3 pv = prev(uv) * .6;                                                 // a short afterglow
    col = max(col, pv * vec3(.5, .7, 1.));
  }

  // fade out well before the texture's square edge, so nothing ever shows a box
  // (cut-outs have their own transparent edges, so they only fade right at the corners and keep their whole shape)
  float edge = uMode > 5.5 ? smoothstep(.71, .64, length(uv - .5)) : smoothstep(.5, .4, length(uv - .5));
  col *= edge; if (alpha >= 0.) alpha *= edge;
  gl_FragColor = vec4(col, alpha < 0. ? clamp(max(col.r, max(col.g, col.b)), 0., 1.) : alpha);
}`;

export function createIconFX(renderer) {
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const uniforms = {
    tIcon: { value: null }, tPrev: { value: null }, uTime: { value: 0 }, uDt: { value: 0 },
    uHover: { value: 0 }, uFire: { value: 0 }, uMode: { value: 0 }, uSeed: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag, depthTest: false, depthWrite: false });
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
  let mode = 'mosh';
  const list = [];
  const rt = () => new THREE.WebGLRenderTarget(SZ, SZ, {
    type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false,
  });
  const clear = (m) => {
    const prevRT = renderer.getRenderTarget();
    for (const r of [m.fxA, m.fxB]) { renderer.setRenderTarget(r); renderer.setClearColor(0x000000, 0); renderer.clear(); }
    renderer.setRenderTarget(prevRT);
    renderer.setClearColor(0x060608, 1);
  };
  return {
    get mode() { return mode; },
    setMode(m) { mode = m; for (const x of list) if (!x.fxMode) clear(x); },
    attach(m) { m.fxA = rt(); m.fxB = rt(); list.push(m); clear(m); },
    run(m, t, dt) {
      const mode = m.fxMode || this.mode;   // a memento can carry its own (cut-outs are always 'signal')
      if (mode === 'none') { m.material.map = m.texture; return; }
      uniforms.tIcon.value = m.texture;
      uniforms.tPrev.value = m.fxA.texture;
      uniforms.uTime.value = t; uniforms.uDt.value = dt;
      uniforms.uHover.value = m.aim; uniforms.uFire.value = m.fire > 0 && m.fire < 1 ? 1 - m.fire : 0;
      uniforms.uMode.value = MODE[mode] ?? 0; uniforms.uSeed.value = m.index;
      const prevRT = renderer.getRenderTarget();
      renderer.setRenderTarget(m.fxB);
      renderer.render(scene, cam);
      renderer.setRenderTarget(prevRT);
      [m.fxA, m.fxB] = [m.fxB, m.fxA];
      m.material.map = m.fxA.texture;
    },
  };
}
