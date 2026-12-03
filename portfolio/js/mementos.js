// Mementos: hand-drawn-looking line art drawn to a canvas each frame-step.
// Idle: drifts through its loop slowly, drawn at 4fps with a "line boil".
// Hovered: full speed, on twos (12fps). Glyphs get (phase, state) where
// state = { aim: 0..1 hover amount, fire: 0..1 click animation, t: seconds }.
// Each glyph returns a list of strokes: either a point array, or
// { pts, c: css colour, a: alpha, w: width, j: jitter multiplier }.
import * as THREE from 'three';
import { loadDoor, drawDoor } from './door.js';

const SIZE = 320;
const LOOP = 1.8;
const TAU = Math.PI * 2;
const RED = '255,74,54';

function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
function smoothNoise(x, seed) {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return hash(i + seed * 57.3) * (1 - u) + hash(i + 1 + seed * 57.3) * u;
}
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const easeOut = (t) => 1 - Math.pow(1 - clamp01(t), 3);
const easeInOut = (t) => { t = clamp01(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

const seg = (a, b, n = 14) => {
  const out = [];
  for (let i = 0; i <= n; i++) { const t = i / n; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  return out;
};
const ellipse = (cx, cy, rx, ry, rot = 0, n = 56) => {
  const out = [], c = Math.cos(rot), s = Math.sin(rot);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU, x = Math.cos(a) * rx, y = Math.sin(a) * ry;
    out.push([cx + x * c - y * s, cy + x * s + y * c]);
  }
  return out;
};
const poly = (pts, closed = true) => {
  const out = [], n = pts.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const s = seg(pts[i], pts[(i + 1) % n], 10);
    if (i) s.shift();
    out.push(...s);
  }
  return out;
};
// Catmull-Rom through control points — smooth, hand-like curves
const spline = (pts, n = 8) => {
  const out = [], L = pts.length, g = (i) => pts[Math.max(0, Math.min(L - 1, i))];
  for (let i = 0; i < L - 1; i++) {
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  out.push(pts[L - 1]);
  return out;
};

/* ── the shot, on a photo cut-out (Save The Cat's dog) ── */
// Drawn over and around the picture with real weight: one white frame, one red frame; the hit jerks it back and it
// drops; blood sprays out of the wound (heavy drops falling, a fine mist) and runs down from it. `sec` is seconds
// since the trigger; (X, Y) where it hits, in canvas pixels; `drawPic(tx)` paints the picture through a transform.
const BLOOD = ['92,0,3', '128,4,6', '160,12,10'];
function shotPose(sec, S) {
  const kick = sec < 0.025 ? sec / 0.025 : Math.exp(-(sec - 0.025) * 11);   // snaps back on the hit, then gives
  const drop = easeInOut((sec - 0.12) / 0.55);                               // and goes down
  return { rot: 0.11 * kick - 0.16 * drop, scale: 1 - 0.07 * kick - 0.05 * drop, dx: S * 0.02 * kick, dy: S * 0.05 * drop };
}
function shotFx(ctx, S, sec, X, Y, away, pivot, drawPic) {
  const P = shotPose(sec, S);
  const tx = (g) => { g.translate(pivot[0] + P.dx, pivot[1] + P.dy); g.rotate(P.rot); g.scale(P.scale, P.scale); g.translate(-pivot[0], -pivot[1]); };
  ctx.save(); tx(ctx); drawPic(); ctx.restore();

  // on the picture itself (kept inside it): the frames, the wound, the blood running down from it
  ctx.save(); ctx.globalCompositeOperation = 'source-atop';
  if (sec < 0.035) { ctx.fillStyle = 'rgba(255,250,240,0.96)'; ctx.fillRect(0, 0, S, S); }                     // the flash
  else if (sec < 0.14) { ctx.fillStyle = `rgba(120,0,0,${0.75 * (1 - (sec - 0.035) / 0.105)})`; ctx.fillRect(0, 0, S, S); }   // the red frame
  tx(ctx);
  const grow = easeOut(sec / 0.08);
  for (let i = 0; i < 16; i++) {                                           // the stain round the wound
    const a = hash(i * 4.1) * TAU, d = S * 0.035 * hash(i * 7.7) * grow, r = S * (0.008 + 0.02 * hash(i * 2.9)) * grow;
    ctx.fillStyle = `rgba(${BLOOD[i % 3]},${0.55 + 0.35 * hash(i)})`;
    ctx.beginPath(); ctx.arc(X + Math.cos(a) * d, Y + Math.sin(a) * d * 0.8, r, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = 'rgba(18,0,0,0.95)';                                     // the hole
  ctx.beginPath(); ctx.ellipse(X, Y, S * 0.012 * grow, S * 0.01 * grow, 0.4, 0, TAU); ctx.fill();
  for (let i = 0; i < 6; i++) {                                            // running down
    const run = S * (0.05 + 0.14 * hash(i * 5.3)) * easeOut((sec - 0.05 - 0.05 * hash(i)) / 0.7);
    if (run <= 0) continue;
    const x = X + (hash(i * 3.7) - 0.5) * S * 0.05, w = S * (0.005 + 0.006 * hash(i * 9.1));
    ctx.fillStyle = `rgba(${BLOOD[(i + 1) % 3]},0.9)`;
    ctx.fillRect(x - w / 2, Y, w, run);
    ctx.beginPath(); ctx.arc(x, Y + run, w * 0.9, 0, TAU); ctx.fill();
  }
  ctx.restore();

  // out of it, into the air: the hot burst at the wound, the mist, the spray
  if (sec < 0.06) {
    const k = 1 - sec / 0.06, R = S * 0.09 * (0.6 + sec / 0.06);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,236,200,${k})`;
    ctx.beginPath();
    for (let i = 0; i < 18; i++) {                                          // a ragged star of flame, not a circle
      const a = (i / 18) * TAU, r = i % 2 ? R * (0.25 + 0.2 * hash(i)) : R * (0.6 + 0.5 * hash(i * 3.1));
      ctx[i ? 'lineTo' : 'moveTo'](X + Math.cos(a) * r, Y + Math.sin(a) * r);
    }
    ctx.closePath(); ctx.fill(); ctx.restore();
  }
  const fade = 1 - clamp01((sec - 1.3) / 0.4);
  const g = S * 1.6;                                                       // gravity, canvas px/s²
  for (let i = 0; i < 12; i++) {                                          // the mist: soft, lopsided, thinning out
    const a = away + (hash(i * 6.3) - 0.5) * 2.4, d = S * (0.02 + 0.12 * hash(i * 8.8)) * easeOut(sec / 0.4);
    const x = X + Math.cos(a) * d, y = Y + Math.sin(a) * d + 0.25 * g * sec * sec, r = S * (0.03 + 0.07 * easeOut(sec / 0.5)) * (0.6 + 0.6 * hash(i));
    const al = 0.32 * (1 - clamp01(sec / 0.6)) * fade;
    if (al <= 0.005) continue;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, `rgba(140,8,8,${al})`); rg.addColorStop(1, 'rgba(140,8,8,0)');
    ctx.fillStyle = rg; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const t = Math.max(0, sec - 0.008);
  for (let i = 0; i < 160; i++) {                                         // the spray: heavy drops thrown out, falling
    const big = i < 16, h1 = hash(i * 1.37), h2 = hash(i * 2.71), h3 = hash(i * 5.13);
    const a = i % 5 === 0 ? h1 * TAU : away + (h1 - 0.5) * 1.6;            // most thrown out the back, some every way
    const sp = S * (big ? 0.3 + 0.6 * h2 : 0.4 + 1.6 * h2 * h2);
    const drag = 3.2, along = (sp * (1 - Math.exp(-drag * t))) / drag;
    const x = X + Math.cos(a) * along, y = Y + Math.sin(a) * along + 0.5 * g * t * t;
    const vx = Math.cos(a) * sp * Math.exp(-drag * t), vy = Math.sin(a) * sp * Math.exp(-drag * t) + g * t;
    const v = Math.hypot(vx, vy), r = S * (big ? 0.014 + 0.014 * h3 : 0.003 + 0.01 * h3 * h3);
    const stretch = 1 + Math.min(3.5, (v / S) * 0.9);                     // smeared along its flight while it's fast
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(vy, vx));
    ctx.fillStyle = `rgba(${BLOOD[i % 3]},${(big ? 0.95 : 0.85) * fade})`;
    ctx.beginPath(); ctx.ellipse(0, 0, r * stretch, r, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }
}

/* ── reticle + shot, reusable for any memento ── */
// size: radius multiplier; w: line weight; outline: a dark edge under it so it reads over a photo
// burst: the drawn muzzle lines and shockwave ring on the shot (off for photos, which get shotFx instead)
function reticle(cx0, cy0, s, { size = 1, w = 1.7, outline = false, burst = true } = {}) {
  const aim = s.aim, fire = s.fire, out = [];
  if (aim < 0.01 && fire <= 0) return out;
  const sway = (1 - Math.min(1, fire * 4)) * (1 - 0.6 * aim) * size;
  const cx = cx0 + (Math.sin(s.t * 1.3) * 0.05 + Math.sin(s.t * 3.1) * 0.012) * sway;
  const cy = cy0 + (Math.cos(s.t * 1.7) * 0.04 + Math.cos(s.t * 2.6) * 0.01) * sway;
  const k = 1 + (1 - easeOut(aim)) * 1.3;
  const r = 0.2 * size * k * (1 - 0.3 * Math.min(1, fire * 3));
  const a = Math.min(1, aim * 1.5) * (1 - clamp01((fire - 0.15) * 3));
  const rot = (1 - easeOut(aim)) * 0.9;
  const shape = [ellipse(cx, cy, r, r, 0, 64)];
  for (let q = 0; q < 4; q++) {
    const ang = rot + (q * TAU) / 4, ca = Math.cos(ang), sa = Math.sin(ang);
    shape.push(seg([cx + ca * r * 0.45, cy + sa * r * 0.45], [cx + ca * r * 1.55, cy + sa * r * 1.55], 6));
  }
  const dot = ellipse(cx, cy, 0.012 * size, 0.012 * size, 0, 10);
  if (outline) {
    for (const pts of shape) out.push({ pts, c: '0,0,0', a: a * 0.75, w: w * 2.2, j: 0.25 });
    out.push({ pts: dot, c: '0,0,0', a: a * 0.75, w: w * 3, j: 0.25 });
  }
  const st = { c: outline ? '255,40,30' : RED, a, w, j: 0.25 };
  for (const pts of shape) out.push({ pts, ...st });
  out.push({ pts: dot, ...st, w: w * 1.4 });
  // the shot: muzzle burst + shockwave
  if (burst && fire > 0 && fire < 0.5) {
    const f = fire / 0.5, fa = 1 - f;
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * TAU + 0.2, ca = Math.cos(ang), sa = Math.sin(ang), len = 0.5 + hash(i * 3.3) * 0.6;
      out.push({ pts: seg([cx + ca * (0.04 + f * 0.3), cy + sa * (0.04 + f * 0.3)], [cx + ca * (0.1 + f * len), cy + sa * (0.1 + f * len)], 4), c: '255,236,210', a: fa, w: 2.2, j: 0.3 });
    }
    out.push({ pts: ellipse(cx, cy, 0.2 + f * 1.1, 0.2 + f * 1.1, 0, 72), c: '255,200,150', a: fa * 0.8, w: 1.4, j: 0.3 });
  }
  return out;
}

const glyphs = {
  dog(p, s) {
    const aim = s.aim, fire = s.fire;
    const wag = Math.sin(p * TAU * 2) * 0.1 * (1 - aim);     // stops wagging once it's in the sights
    const breathe = Math.sin(p * TAU) * 0.012 * (1 - 0.5 * aim);
    const perk = easeOut(aim) * 0.07;                         // head lifts, alert
    const H = ([x, y]) => [x, y + (y > 0.15 ? perk * Math.min(1, (y - 0.15) / 0.3) : 0)];
    const body = [
      [0.74, 0.36], [0.6, 0.44], [0.42, 0.56], [0.3, 0.62], [0.16, 0.56], [0.06, 0.38], [-0.06, 0.2],
      [-0.26, 0.04], [-0.42, -0.12], [-0.52, -0.38], [-0.46, -0.66], [-0.36, -0.8], [-0.1, -0.8],
      [0.08, -0.64], [0.24, -0.79], [0.52, -0.8], [0.45, -0.68], [0.42, -0.3],
      [0.46 + breathe, 0.02], [0.52 + breathe, 0.22], [0.62, 0.27], [0.7, 0.3], [0.74, 0.33],
    ].map(H);
    const blink = p > 0.7 && p < 0.76 && aim < 0.3 ? 0.004 : 0.022;
    const earLift = perk * 1.6;
    const out = [
      spline(body, 7),
      spline([[0.26, 0.6], [0.16, 0.52], [0.13, 0.38 + earLift], [0.19, 0.31 + earLift], [0.25, 0.44]].map(H), 7),
      ellipse(...H([0.47, 0.49]), 0.022, blink, 0, 14),
      ellipse(...H([0.735, 0.355]), 0.02, 0.016, 0, 12),
      spline([[0.05, 0.36], [0.25, 0.27], [0.47, 0.2]].map(H), 7),
      spline([[-0.2, -0.18], [-0.1, -0.42], [-0.16, -0.66]], 7),
      spline([[-0.5, -0.52], [-0.68, -0.52 + wag * 0.5], [-0.86, -0.42 + wag]], 7),
      seg([-0.8, -0.82], [0.8, -0.82], 26),
    ].map((pts) => ({ pts, a: 1 - clamp01((fire - 0.1) * 4) * 0.85 }));
    return out.concat(reticle(0.46, 0.5 + perk, s));
  },
  orbit(p) {
    const a = p * TAU, rot = -0.35, mx = Math.cos(a) * 0.86, my = Math.sin(a) * 0.3;
    const cx = mx * Math.cos(rot) - my * Math.sin(rot), cy = mx * Math.sin(rot) + my * Math.cos(rot);
    return [ellipse(0, 0, 0.4, 0.4), ellipse(0, 0, 0.86, 0.3, rot, 72), ellipse(cx, cy, 0.08, 0.08, 0, 20)];
  },
  eye(p) {
    const o = p > 0.42 && p < 0.62 ? Math.abs(Math.cos((Math.PI * (p - 0.42)) / 0.2)) : 1;
    const lid = (s) => {
      const pts = [];
      for (let i = 0; i <= 40; i++) {
        const x = -0.86 + (1.72 * i) / 40;
        pts.push([x, s * Math.cos(((x / 0.86) * Math.PI) / 2) * Math.max(o, 0.02)]);
      }
      return pts;
    };
    const out = [lid(0.46), lid(-0.36)];
    if (o > 0.45) {
      const r = 0.24 * Math.min(1, (o - 0.45) * 3);
      out.push(ellipse(0, -0.02, 0.24, r), ellipse(0, -0.02, 0.07, Math.min(0.07, r), 0, 20));
    }
    return out;
  },
  strip(p) {
    const out = [-0.66, -0.42, 0.42, 0.66].map((x) => seg([x, -0.95], [x, 0.95], 20));
    const off = p * 0.6;
    for (let k = -2; k <= 2; k++) { const y = k * 0.6 + off; if (y > -0.92 && y < 0.92) out.push(seg([-0.42, y], [0.42, y], 10)); }
    for (let k = -5; k <= 5; k++) {
      const y = k * 0.2 + (off % 0.2);
      if (y < -0.86 || y > 0.86) continue;
      for (const x of [-0.54, 0.54]) out.push(poly([[x - 0.04, y - 0.045], [x + 0.04, y - 0.045], [x + 0.04, y + 0.045], [x - 0.04, y + 0.045]]));
    }
    return out;
  },
  spiral(p) {
    const pts = [], n = 150, rot = -p * TAU;
    for (let i = 0; i <= n; i++) { const t = i / n, a = t * 2.75 * TAU + rot, r = 0.04 + t * 0.82; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
    return [pts];
  },
  prism(p) {
    const a = (p * TAU) / 3, tilt = 0.32, V = [[0, 0.92, 0]];
    for (let k = 0; k < 3; k++) { const th = (k * TAU) / 3; V.push([0.82 * Math.cos(th), -0.42, 0.82 * Math.sin(th)]); }
    const P = V.map(([x, y, z]) => {
      const x1 = x * Math.cos(a) + z * Math.sin(a), z1 = -x * Math.sin(a) + z * Math.cos(a);
      return [x1, y * Math.cos(tilt) - z1 * Math.sin(tilt) - 0.02];
    });
    return [[0, 1], [0, 2], [0, 3], [1, 2], [2, 3], [3, 1]].map(([i, j]) => seg(P[i], P[j], 14));
  },
  wave(p) {
    const out = [];
    for (let k = 0; k < 3; k++) {
      const pts = [], yb = (1 - k) * 0.34, amp = 0.16 - k * 0.03;
      for (let i = 0; i <= 60; i++) {
        const x = -0.86 + (1.72 * i) / 60, env = 1 - Math.pow(x / 0.86, 2);
        pts.push([x, yb + Math.sin(x * 5.2 - p * TAU + k * 1.3) * amp * env]);
      }
      out.push(pts);
    }
    return out;
  },
  // Frenchman: hotel room 247, seen from inside the dark room.
  // hover — the handle rattles, light under the door, feet in the gap.
  // fire  — it slams open, light floods in, a silhouette runs at you.
  door(p, s) {
    const aim = s.aim, fire = s.fire, t = s.t;
    const x0 = -0.4, x1 = 0.4, y0 = -0.84, y1 = 0.84, W = x1 - x0;
    const LIGHT = '255,244,228';
    const out = [];
    const back = (u) => 1 + 2.9 * Math.pow(u - 1, 3) + 1.9 * Math.pow(u - 1, 2); // ease-out with overshoot
    const ang = fire > 0 ? back(clamp01(fire / 0.16)) * 1.3 : 0;
    const burst = aim > 0.2 && t % 1.5 < 0.34 ? 1 : 0;
    const rx = burst * Math.sin(t * 55) * 0.01 * aim;
    const ex = x0 + W * Math.cos(ang), grow = Math.sin(ang) * 0.24;
    const fade = 1 - clamp01((fire - 0.86) * 7);

    // doorway light + the figure cut out of it
    if (fire > 0) {
      const light = Math.min(1, fire * 7) * fade;
      out.push({ fill: true, pts: [[Math.max(ex, x0), y0], [x1, y0], [x1, y1], [Math.max(ex, x0), y1]], c: LIGHT, a: 0.85 * light });
      out.push({ fill: true, pts: [[Math.max(ex, x0), y0], [x1, y0], [x1 + 0.7, -1.25], [x0 - 0.1, -1.25]], c: LIGHT, a: 0.22 * light });
      if (fire > 0.06 && fire < 0.62) {
        const u = (fire - 0.06) / 0.56, hs = 0.8 + u * u * 2.6, cx = 0.14 - u * 0.45, base = y0 - u * 0.9;
        const P = ([px, py]) => [cx + px * hs, base + py * hs];
        out.push({ cut: true, pts: [[-0.08, 0.77], [-0.27, 0.7], [-0.31, 0.3], [-0.2, 0.25], [-0.2, 0], [0.2, 0], [0.2, 0.25], [0.31, 0.3], [0.27, 0.7], [0.08, 0.77]].map(P) });
        out.push({ cut: true, pts: ellipse(0, 0.88, 0.11, 0.12, 0, 20).map(P) });
      }
    }

    // frame + floor
    out.push({ pts: poly([[x0 - 0.05, y0], [x0 - 0.05, y1 + 0.05], [x1 + 0.05, y1 + 0.05], [x1 + 0.05, y0]], false), a: fade });
    out.push({ pts: seg([-0.95, y0], [0.95, y0], 26), a: fade * 0.8 });

    // light leaking round the closed door; feet break it when you hover
    if (fire <= 0) {
      const flick = 0.85 + 0.15 * Math.sin(t * 7.3) * Math.sin(t * 3.1);
      const ga = (0.55 + 0.45 * aim) * flick, gst = { c: LIGHT, a: ga, w: 4.5, j: 0.3 };
      const feet = aim > 0.4 ? [[-0.14, -0.03], [0.05, 0.16]] : [];
      const gy = y0 + 0.045;
      let start = x0 + 0.02;
      for (const [fa, fb] of feet) { out.push({ pts: seg([start, gy], [fa, gy], 6), ...gst }); start = fb; }
      out.push({ pts: seg([start, gy], [x1 - 0.02, gy], 8), ...gst });
      out.push({ pts: seg([x1 + 0.015, y0 + 0.04], [x1 + 0.015, y1], 18), c: LIGHT, a: ga * 0.4, w: 1.6, j: 0.4 });
    }

    // the door itself, hinged on the left, swinging toward us
    const GAP = 0.09; // the door stops short of the floor so the light can show
    const D = (u, v) => [x0 + (ex - x0) * u + rx, (y0 + GAP + y1) / 2 + v * ((y1 - y0 - GAP) / 2) * (1 + grow * u)];
    const rect = (u0, u1, v0, v1) => poly([D(u0, v0), D(u1, v0), D(u1, v1), D(u0, v1)]);
    const da = fade;
    out.push({ pts: rect(0, 1, -1, 1), a: da });
    if (Math.cos(ang) > 0.25) {
      out.push({ pts: rect(0.14, 0.46, 0.2, 0.52), a: da * 0.8 }, { pts: rect(0.54, 0.86, 0.2, 0.52), a: da * 0.8 });
      out.push({ pts: rect(0.14, 0.46, -0.88, 0.04), a: da * 0.8 }, { pts: rect(0.54, 0.86, -0.88, 0.04), a: da * 0.8 });
      out.push({ pts: rect(0.36, 0.64, 0.64, 0.82), a: da * 0.9, w: 1.8 });
      const [tx, ty] = D(0.5, 0.73);
      out.push({ text: '247', x: tx, y: ty, size: 0.1 * (1 + grow * 0.5), a: da });
      const jig = burst * Math.sin(t * 31) * 0.05;
      out.push({ pts: seg(D(0.9, -0.03), D(0.74, -0.06 - jig), 6), a: da, w: 3 });
      out.push({ pts: ellipse(...D(0.9, -0.03), 0.025, 0.025, 0, 12), a: da });
    }
    return out;
  },

  // In Pursuit of Violence: the Webley, in profile like the insert shot.
  // idle  — a thread of smoke off the muzzle, light running down the barrel.
  // hover — hammer comes back, the cylinder turns a chamber.
  // fire  — it breaks open and the brass comes out, tumbling.
  webley(p, s) {
    const aim = s.aim, fire = s.fire, t = s.t;
    const out = [];
    const fade = 1 - clamp01((fire - 0.82) * 6);
    const back = (u) => 1 + 2.4 * Math.pow(u - 1, 3) + 1.4 * Math.pow(u - 1, 2);
    const brk = fire > 0 ? back(clamp01(fire / 0.13)) * 0.62 : 0;
    const sway = Math.sin(t * 0.8) * 0.018 * (1 - 0.6 * aim) - (fire > 0 ? 0.05 * Math.min(1, fire * 8) : 0);
    const rot = (pt, a, cx, cy) => {
      const c = Math.cos(a), s2 = Math.sin(a), x = pt[0] - cx, y = pt[1] - cy;
      return [cx + x * c - y * s2, cy + x * s2 + y * c];
    };
    const G = (pt) => { const q = rot(pt, sway, 0.1, -0.1); return [q[0] + 0.05, q[1] + 0.08]; };
    const HX = -0.14, HY = -0.06;
    const B = (pt) => G(rot(pt, brk, HX, HY));               // parts on the barrel assembly
    const st = (pts, f = G, extra = {}) => ({ pts: pts.map(f), a: fade, ...extra });

    // barrel + top strap (break with the hinge)
    out.push(st(poly([[-0.95, 0.09], [-0.95, 0.2], [0.22, 0.2], [0.26, 0.24]], false), B));
    out.push(st(poly([[-0.95, 0.09], [-0.56, 0.09], [-0.53, 0.03], [-0.17, 0.03], [HX, HY]], false), B));
    out.push(st(poly([[-0.9, 0.2], [-0.885, 0.265], [-0.845, 0.265], [-0.83, 0.2]], false), B, { w: 2 }));
    out.push(st(seg([-0.92, 0.165], [-0.2, 0.165], 20), B, { a: fade * 0.4, w: 1.4 }));
    // cylinder, turning one chamber as the hammer comes back
    const cyl = easeOut(aim) * (TAU / 6) + (fire > 0.12 ? (fire - 0.12) * 4 : 0);
    out.push(st(poly([[-0.12, -0.035], [0.2, -0.035], [0.2, 0.185], [-0.12, 0.185]]), B));
    for (let k = 0; k < 6; k++) {
      const a = cyl + (k * TAU) / 6, c = Math.cos(a);
      if (c < 0.05) continue;
      const y = 0.075 + Math.sin(a) * 0.1;
      out.push(st(seg([-0.09, y], [0.17, y], 8), B, { a: fade * c * 0.7, w: 1.6 }));
    }
    // frame: standing breech, latch, trigger guard, trigger, grip
    out.push(st(poly([[HX, HY], [0.02, -0.08], [0.2, -0.08], [0.2, -0.04]], false)));
    out.push(st(poly([[0.21, -0.06], [0.22, 0.2], [0.29, 0.26], [0.33, 0.22], [0.4, 0.12]], false)));
    out.push(st(spline([[0.02, -0.08], [0.0, -0.21], [0.1, -0.31], [0.24, -0.29], [0.3, -0.12]], 7)));
    out.push(st(spline([[0.11, -0.07], [0.165, -0.15], [0.125, -0.25]], 6), G, { w: 2 })); // bows toward the grip, tip curls forward
    out.push(st(spline([[0.3, -0.12], [0.36, -0.32], [0.45, -0.58]], 7)));
    out.push(st(spline([[0.45, -0.58], [0.56, -0.645], [0.69, -0.6]], 6)));
    out.push(st(spline([[0.69, -0.6], [0.61, -0.32], [0.51, -0.03], [0.4, 0.12]], 7)));
    out.push(st(ellipse(0.665, -0.665, 0.034, 0.034, 0, 16)));
    for (let k = 0; k < 4; k++) {                               // chequered grip panel
      const u = 0.25 + k * 0.17;
      out.push(st(seg([0.37 + u * 0.12, -0.18 - u * 0.36], [0.47 + u * 0.12, -0.08 - u * 0.36], 4), G, { a: fade * 0.35, w: 1.1 }));
      out.push(st(seg([0.37 + u * 0.12, -0.08 - u * 0.36], [0.49 + u * 0.12, -0.2 - u * 0.36], 4), G, { a: fade * 0.35, w: 1.1 }));
    }
    // hammer: lies forward, comes back when you hover
    const cock = -easeOut(aim) * 0.62;
    out.push(st(spline([[0.37, 0.15], [0.35, 0.27], [0.39, 0.32], [0.43, 0.26], [0.42, 0.15]], 6).map((q) => rot(q, cock, 0.39, 0.13)), G, { w: 2.4 }));

    // light running down the barrel
    if (fire <= 0) {
      const g = ((t * 0.32) % 1.6) / 1.6, gx = -0.95 + g * 1.4;
      if (gx < 0.2) out.push(st(seg([Math.max(-0.95, gx - 0.12), 0.205], [Math.min(0.2, gx + 0.04), 0.205], 6), B, { c: '255,244,228', a: 0.9 * Math.sin(Math.PI * g) * fade, w: 3.2 }));
    }
    // smoke off the muzzle
    const smoke = (1 - clamp01(fire * 5)) * (0.45 - 0.2 * aim);
    if (smoke > 0.02) {
      for (let k = 0; k < 7; k++) {
        const a0 = k / 7, a1 = (k + 1) / 7;
        const P = (u) => [-0.98 - u * 0.12 + Math.sin(u * 5 + t * 0.9) * 0.06 * u, 0.15 + u * 0.75];
        out.push({ pts: [P(a0), P((a0 + a1) / 2), P(a1)].map(G), a: smoke * (1 - a0), w: 1.4, j: 2 });
      }
    }
    // the brass
    if (fire > 0.1) {
      const rear = rot([0.2, 0.075], brk, HX, HY);
      for (let k = 0; k < 6; k++) {
        const u = (fire - 0.1 - k * 0.012) * 1.7;
        if (u <= 0) continue;
        const vx = 0.7 + hash(k * 2.3) * 0.8, vy = 1.3 + hash(k * 5.1) * 0.9;
        const cx = rear[0] + vx * u, cy = rear[1] + (k - 2.5) * 0.02 + vy * u - 2.6 * u * u;
        const a = u * (7 + hash(k) * 6) + k;
        const c = Math.cos(a), s2 = Math.sin(a), L = 0.08, W = 0.028;
        const R = ([x, y]) => G([cx + x * c - y * s2, cy + x * s2 + y * c]);
        const ca = clamp01(1.2 - u * 0.9) * fade;
        out.push({ pts: poly([[-L, -W], [L, -W], [L, W], [-L, W]]).map(R), c: '255,212,150', a: ca, w: 2 });
        out.push({ pts: seg([-L * 0.7, -W * 1.25], [-L * 0.7, W * 1.25], 3).map(R), c: '255,212,150', a: ca, w: 2 });
      }
    }
    return out;
  },

  // Bill Dunn: a hedge on the waterfront, and Bill in it.
  // idle  — every so often, a tuft of curls and the top of his glasses.
  // hover — the hedge rustles, he's up to the eyes, looking around.
  // fire  — he bursts up out of it, arms out, leaves everywhere.
  bush(p, s) {
    const aim = s.aim, fire = s.fire, t = s.t;
    const out = [];
    const peek = p > 0.55 && p < 0.85 ? Math.sin((Math.PI * (p - 0.55)) / 0.3) : 0;
    const back = (u) => 1 + 2.7 * Math.pow(u - 1, 3) + 1.7 * Math.pow(u - 1, 2);
    const pop = fire > 0 ? back(clamp01(fire / 0.2)) : 0;
    const hx = -0.08 + Math.sin(t * 0.7) * 0.02;
    const hy = -0.16 + 0.3 * peek * (1 - aim) + 0.52 * easeOut(aim) + pop * 0.36;
    const rustle = aim * (0.4 + 0.6 * Math.max(0, Math.sin(t * 9))) + (fire > 0 ? (1 - clamp01(fire * 2)) * 3 : 0);
    const look = fire > 0 ? 0 : Math.tanh(Math.sin(t * 1.7) * 4) * 0.018 * aim;
    const fade = 1 - clamp01((fire - 0.85) * 7);

    // Bill (drawn first, the hedge is cut out over him)
    const H = ([x, y]) => [hx + x, hy + y];
    out.push({ pts: ellipse(hx, hy, 0.15, 0.18, 0, 40), a: fade });
    for (let k = 0; k <= 10; k++) {
      const a = 0.08 * Math.PI + (k * 0.84 * Math.PI) / 10;
      const r = 0.05 + hash(k * 1.7) * 0.02;
      out.push({ pts: ellipse(hx + Math.cos(a) * 0.165, hy + 0.035 + Math.sin(a) * 0.175, r, r * 0.9, k, 14), a: fade, w: 2 });
    }
    for (const sx of [-1, 1]) {
      out.push({ pts: ellipse(...H([sx * 0.066, 0.02]), 0.052, 0.046, 0, 22), a: fade, w: 2 });
      out.push({ pts: ellipse(...H([sx * 0.066 + look, 0.016]), fire > 0 ? 0.017 : 0.011, fire > 0 ? 0.017 : 0.011, 0, 8), a: fade, w: 2.4 });
      out.push({ pts: seg(H([sx * 0.118, 0.035]), H([sx * 0.15, 0.03]), 3), a: fade });
    }
    out.push({ pts: seg(H([-0.014, 0.03]), H([0.014, 0.03]), 3), a: fade });
    out.push({ pts: spline([[-0.075, -0.08], [-0.035, -0.06], [0, -0.068], [0.035, -0.06], [0.075, -0.08]].map(H), 5), a: fade, w: 3.2 });
    if (fire > 0) out.push({ pts: ellipse(...H([0, -0.125]), 0.04, 0.03 * Math.min(1, fire * 6), 0, 14), a: fade });
    // jumper and arms — only ever seen when he's up
    out.push({ pts: spline([[-0.52, -0.62], [-0.44, -0.34], [-0.13, -0.21], [0.13, -0.21], [0.44, -0.34], [0.52, -0.62]].map(H), 7), a: fade });
    if (fire > 0) {
      const wave = Math.sin(t * 16) * 0.05;
      for (const sx of [-1, 1]) {
        const sh = H([sx * 0.42, -0.32]), el = H([sx * 0.64, -0.08]), hd = H([sx * (0.64 + (sx > 0 ? wave : 0)), 0.2]);
        out.push({ pts: spline([sh, el, hd], 7), a: fade, w: 2.8 });
        out.push({ pts: ellipse(hd[0], hd[1] + 0.03, 0.04, 0.05, 0, 12), a: fade });
      }
    }

    // the hedge: a scalloped crown over a concrete planter
    const crown = [];
    const N = 9;
    for (let i = 0; i < N; i++) {
      const cx = -0.86 + (1.72 * i) / (N - 1);
      const cy = 0.2 - 0.4 * Math.pow(cx / 0.9, 2) + (hash(i * 3.7) - 0.5) * 0.05;
      const sw = Math.sin(t * 1.3 + i * 1.9) * 0.012 * (1 + rustle * 2.5);
      const r = 0.13 + hash(i * 2.9) * 0.04;
      for (let k = 0; k <= 8; k++) {
        const a = Math.PI - (k / 8) * Math.PI;
        if (i && k === 0) continue;
        crown.push([cx + Math.cos(a) * r + sw, cy + Math.sin(a) * r * 0.85]);
      }
    }
    const L0 = crown[0], L1 = crown[crown.length - 1];
    out.push({ cut: true, pts: [[L0[0], -1.3], ...crown, [L1[0], -1.3]] });
    out.push({ pts: crown, a: fade });
    out.push({ pts: seg([L0[0], L0[1]], [L0[0] + 0.02, -0.4], 6), a: fade });
    out.push({ pts: seg([L1[0], L1[1]], [L1[0] - 0.02, -0.4], 6), a: fade });
    for (let k = 0; k < 9; k++) {                            // a few leaves inside, with their midribs
      const lx = -0.68 + (k / 8) * 1.36 + (hash(k * 4.1) - 0.5) * 0.12, ly = -0.3 + hash(k * 6.7) * (0.3 - 0.45 * Math.pow(lx / 0.9, 2));
      const jx = Math.sin(t * 11 + k) * 0.014 * rustle, ra = 0.5 + hash(k * 9.3) * 2.1, ca = Math.cos(ra), sa = Math.sin(ra);
      out.push({ pts: ellipse(lx + jx, ly, 0.07, 0.026, ra, 14), a: 0.5 * fade, w: 1.5 });
      out.push({ pts: seg([lx + jx - ca * 0.06, ly - sa * 0.06], [lx + jx + ca * 0.06, ly + sa * 0.06], 3), a: 0.35 * fade, w: 1.1 });
    }
    // planter
    out.push({ pts: poly([[-0.98, -0.4], [0.98, -0.4], [0.98, -0.82], [-0.98, -0.82]]), a: fade });
    out.push({ pts: seg([-0.98, -0.46], [0.98, -0.46], 26), a: 0.5 * fade, w: 1.4 });
    // leaves thrown up when he pops
    if (fire > 0.02) {
      for (let k = 0; k < 18; k++) {
        const u = (fire - 0.02) * 1.6;
        const ang = 0.35 + hash(k * 2.2) * 2.45, sp = 0.9 + hash(k * 7.7) * 1.1;
        const x = hx + (hash(k * 3.3) - 0.5) * 0.5 + Math.cos(ang) * sp * u;
        const y = 0.18 + Math.sin(ang) * sp * u - 2.2 * u * u;
        out.push({ pts: ellipse(x, y, 0.045, 0.018, u * (6 + k) + k, 10), a: clamp01(1.3 - u) * fade, w: 1.8 });
      }
    }
    return out;
  },

  // Pax 2026: the violinist on the corner, eyes shut, hoodie up to the chin.
  // idle  — slow bows. hover — he digs in, the sound comes off the strings.
  // fire  — one long note while the crowd walks past the lens.
  violin(p, s) {
    const aim = s.aim, fire = s.fire, t = s.t;
    const out = [];
    const fade = 1 - clamp01((fire - 0.86) * 7);
    const bow = fire > 0 ? -0.9 + 1.8 * easeOut(clamp01(fire / 0.7)) : Math.sin(p * TAU * 2);
    const lean = -0.2 - 0.14 * aim - (fire > 0 ? 0.1 : 0) + Math.sin(p * TAU * 2 + 1) * 0.03 * aim;
    const rot = (pt, a, cx, cy) => {
      const c = Math.cos(a), s2 = Math.sin(a), x = pt[0] - cx, y = pt[1] - cy;
      return [cx + x * c - y * s2, cy + x * s2 + y * c];
    };
    const A = (q) => ({ ...q, a: (q.a ?? 1) * fade });

    // head, tipped into the instrument
    const HC = [-0.04, 0.4];
    const Hd = (pts) => pts.map(([x, y]) => rot([HC[0] + x, HC[1] + y], lean, HC[0], HC[1] - 0.15));
    out.push(A({ pts: Hd(ellipse(0, 0, 0.14, 0.18, 0, 40)) }));
    for (let k = 0; k < 4; k++) out.push(A({ pts: Hd(spline([[-0.13, 0.06 + k * 0.012], [-0.06, 0.16 + k * 0.006], [0.05, 0.17], [0.13, 0.08 - k * 0.01]], 6)), a: 0.55, w: 1.5 }));
    for (const sx of [-1, 1]) {
      out.push(A({ pts: Hd(spline([[sx * 0.09, 0.02], [sx * 0.06, 0.005], [sx * 0.03, 0.02]], 4)), w: 2 }));
      out.push(A({ pts: Hd(seg([sx * 0.1, 0.07 - 0.02 * aim], [sx * 0.03, 0.06 + 0.015 * aim], 3)), a: 0.4 + 0.6 * aim, w: 1.8 }));
    }
    out.push(A({ pts: Hd(ellipse(0.005, -0.1, 0.022, 0.006 + 0.016 * aim, 0, 12)), w: 1.8 }));

    // hoodie
    out.push(A({ pts: spline([[-0.78, -0.98], [-0.64, -0.36], [-0.42, 0.02], [-0.16, 0.14]], 7) }));
    out.push(A({ pts: spline([[0.16, 0.14], [0.44, 0.04], [0.66, -0.3], [0.8, -0.98]], 7) }));
    out.push(A({ pts: spline([[-0.25, 0.13], [-0.12, 0.03], [0.1, 0.03], [0.24, 0.12]], 6) }));
    out.push(A({ pts: seg([-0.06, 0.03], [-0.075, -0.26], 6), a: 0.6, w: 1.6 }));
    out.push(A({ pts: seg([0.06, 0.03], [0.08, -0.22], 6), a: 0.6, w: 1.6 }));

    // the violin, under the chin, scroll out to the right
    const O = [0.06, 0.2], ang = -0.28, du = [Math.cos(ang), Math.sin(ang)], dv = [-du[1], du[0]];
    const V = ([u, v]) => [O[0] + du[0] * u + dv[0] * v, O[1] + du[1] * u + dv[1] * v];
    const prof = [[0, 0.02], [0.012, 0.085], [0.06, 0.115], [0.13, 0.1], [0.18, 0.066], [0.23, 0.068], [0.28, 0.092], [0.35, 0.09], [0.405, 0.05], [0.42, 0.0]];
    const outline = [...spline(prof, 5), ...spline(prof.map(([u, v]) => [u, -v]).reverse(), 5)].map(V);
    const glow = fire > 0 ? Math.min(1, fire * 4) * (1 - clamp01((fire - 0.6) * 3)) : 0;
    out.push(A({ pts: outline }));
    out.push(A({ pts: poly([[0.42, 0.022], [0.73, 0.016], [0.73, -0.016], [0.42, -0.022]]).map(V), w: 1.8 }));
    out.push(A({ pts: spline([[0.73, 0], [0.77, 0.03], [0.8, 0.0], [0.77, -0.025], [0.75, 0]], 5).map(V), w: 2 }));
    out.push(A({ pts: seg([0.17, -0.04], [0.17, 0.04], 4).map(V), w: 2 }));
    for (const v of [-0.012, 0.012]) out.push(A({ pts: seg([0.05, v], [0.74, v * 0.6], 18).map(V), a: 0.55 + glow * 0.45, w: 1.2, c: glow > 0.05 ? '255,236,200' : undefined }));
    for (const sv of [-1, 1]) out.push(A({ pts: spline([[0.17, sv * 0.05], [0.2, sv * 0.04], [0.24, sv * 0.055]], 4).map(V), a: 0.6, w: 1.4 }));
    // left hand on the neck, vibrato on hover
    const vib = Math.sin(t * 34) * 0.008 * aim;
    for (let k = 0; k < 3; k++) out.push(A({ pts: spline([[0.6 + k * 0.035 + vib, 0.05], [0.61 + k * 0.035 + vib, 0.0], [0.6 + k * 0.035 + vib, -0.03]], 3).map(V), w: 2 }));
    out.push(A({ pts: spline([V([0.64, -0.05]), [0.74, -0.2], [0.68, -0.42], [0.62, -0.58]], 6) }));

    // the bow, moving across the strings, the arm moving with it
    const C = V([0.25, 0]);
    const ba = 1.02, bd = [Math.cos(ba), Math.sin(ba)], bn = [-bd[1], bd[0]], L = 1.3;
    const f = 0.5 + 0.34 * bow;
    const frog = [C[0] - bd[0] * L * f, C[1] - bd[1] * L * f];
    const BP = (k, off) => [frog[0] + bd[0] * L * k + bn[0] * off, frog[1] + bd[1] * L * k + bn[1] * off];
    out.push(A({ pts: seg(BP(0, 0), BP(1, 0), 30), a: 0.7, w: 1.4 }));
    out.push(A({ pts: Array.from({ length: 31 }, (_, i) => { const k = i / 30; return BP(k, 0.045 * (1 - k) + 0.018 * k - 0.018 * Math.sin(Math.PI * k)); }), w: 2.2 }));
    out.push(A({ pts: poly([BP(0, 0), BP(0.06, 0), BP(0.06, 0.05), BP(0, 0.05)]), w: 1.8 }));
    out.push(A({ pts: poly([BP(1, 0), BP(1, 0.035), BP(0.985, 0.02)]), w: 1.8 }));
    const hand = BP(0.04, 0.02);
    out.push(A({ pts: ellipse(hand[0], hand[1], 0.05, 0.04, ba, 12), w: 2 }));
    out.push(A({ pts: spline([[-0.46, -0.04], [hand[0] - 0.24, hand[1] - 0.22], hand], 7) }));

    // sound off the strings
    const ring = Math.max(aim, glow);
    if (ring > 0.02) {
      const BC = V([0.2, 0]);
      for (let k = 0; k < 4; k++) {
        const r = ((t * (0.35 + glow * 0.5) + k / 4) % 1) * (0.9 + glow * 0.5);
        const arc = [];
        for (let i = 0; i <= 18; i++) { const a = -0.2 + (i / 18) * 1.7; arc.push([BC[0] + Math.cos(a) * (0.12 + r), BC[1] + Math.sin(a) * (0.12 + r)]); }
        out.push({ pts: arc, c: '255,236,200', a: ring * (1 - r / (0.9 + glow * 0.5)) * 0.6 * fade, w: 1.4, j: 0.5 });
      }
    }
    // the crowd walking past the lens
    if (fire > 0.4) {
      for (let k = 0; k < 2; k++) {
        const u = (fire - 0.4 - k * 0.14) / 0.3;
        if (u <= 0 || u >= 1) continue;
        const cx = -1.9 + u * 3.8, sc = 1.6 + k * 0.5;
        const P = ([x, y]) => [cx + x * sc, -0.55 + y * sc];
        out.push({ cut: true, pts: [[-0.08, 0.77], [-0.3, 0.68], [-0.38, 0.2], [-0.4, -0.5], [0.4, -0.5], [0.38, 0.2], [0.3, 0.68], [0.08, 0.77]].map(P) });
        out.push({ cut: true, pts: ellipse(0, 0.92, 0.13, 0.16, 0, 20).map(P) });
      }
    }
    return out;
  },
};

export { glyphs };


/* ── Signal: a disc of the film's own footage, ordered-dithered in its grade ── */
const SIG = 112;                       // dither resolution — the pixels are meant to show
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const hexRGB = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

class Signal {
  constructor(project) {
    const cfg = project.signal;
    this.cfg = cfg;
    this.pal = cfg.palette.map(hexRGB);
    this.raw = document.createElement('canvas');
    this.raw.width = this.raw.height = SIG;
    this.rg = this.raw.getContext('2d', { willReadFrequently: true });
    this.ready = false;
    this.still = new Image();
    this.still.onload = () => { this.grab(this.still); this.ready = true; this.dirty = true; };
    this.still.src = cfg.idle || `media/${project.id}/idle.jpg`;
    if (project.clip) {
      const v = (this.video = document.createElement('video'));
      Object.assign(v, { muted: true, playsInline: true, preload: 'metadata', src: project.clip });
    }
  }
  // crop a square out of a frame (fractions of the frame), into the raw buffer
  grab(src) {
    const W = src.videoWidth || src.naturalWidth, H = src.videoHeight || src.naturalHeight;
    if (!W) return false;
    const [cx, cy, s] = this.cfg.crop || [0.5, 0.5, 1];
    const side = Math.min(H, s * H);
    const sx = Math.max(0, Math.min(W - side, cx * W - side / 2)), sy = Math.max(0, Math.min(H - side, cy * H - side / 2));
    this.rg.drawImage(src, sx, sy, side, side, 0, 0, SIG, SIG);
    return true;
  }
  // levels → 3-tone ordered dither → round mask, into the memento's canvas
  render(ctx) {
    const im = this.rg.getImageData(0, 0, SIG, SIG), d = im.data, n = SIG * SIG;
    const L = new Float32Array(n), hist = new Uint32Array(64);
    for (let i = 0; i < n; i++) { const l = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255; L[i] = l; hist[Math.min(63, (l * 64) | 0)]++; }
    let lo = 0, hi = 63, acc = 0;
    while (lo < 63 && (acc += hist[lo]) < n * 0.03) lo++;
    acc = 0; while (hi > 0 && (acc += hist[hi]) < n * 0.02) hi--;
    const a = lo / 64, b = Math.max(a + 0.06, (hi + 1) / 64), R = SIG / 2, R2 = (R - 0.5) * (R - 0.5);
    for (let y = 0; y < SIG; y++) for (let x = 0; x < SIG; x++) {
      const i = y * SIG + x, dx = x + 0.5 - R, dy = y + 0.5 - R;
      if (dx * dx + dy * dy > R2) { d[i * 4 + 3] = 0; continue; }
      const l = clamp01((L[i] - a) / (b - a));
      const p = this.pal[Math.min(2, Math.floor(l * 2 + BAYER[(y & 3) * 4 + (x & 3)]))];
      d[i * 4] = p[0]; d[i * 4 + 1] = p[1]; d[i * 4 + 2] = p[2]; d[i * 4 + 3] = 255;
    }
    ctx.putImageData(im, 0, 0);
  }
}

// how the picture mementos (cut-outs, the door) are treated in the galaxy: 'signal' (received from far off,
// js/iconfx.js) or 'none' (plain). Set from site.iconFilter before the mementos are made
export const ICONS = { filter: 'signal' };

export class Memento {
  constructor(project, index, style = 'line') {
    this.project = project;
    this.index = index;
    this.signal = style === 'signal' && project.signal ? new Signal(project) : null;
    // a cut-out of a character or object from the film (one still, or a few frames that play on hover)
    this.cutout = !this.signal && project.cutout?.frames?.length ? { ...project.cutout, imgs: [], at: 0, shown: -1 } : null;
    if (this.cutout) {
      this.fxMode = ICONS.filter;
      this.cutout.imgs = this.cutout.frames.map((src) => { const im = new Image(); im.onload = () => (this.cutout.shown = -1); im.src = src; return im; });
      // `reveal`: on hover the clothes lift off and what's under them shows, behind a moving censor (see updateReveal)
      if (this.cutout.reveal?.under) { const im = new Image(); im.src = this.cutout.reveal.under; this.cutout.reveal.img = im; }
      // `morph`: on hover the picture swirls round into another one (In Pursuit of Violence: 解 into 死)
      if (this.cutout.morph) { const im = new Image(); im.src = this.cutout.morph.to; this.cutout.morph.img = im; this.cutout.morph.p = 0; }
    }
    // Frenchman: a door drawn live (js/door.js)
    this.door = !this.signal && project.door ? { art: null, dirty: true, acc: 0 } : null;
    if (this.door) { this.fxMode = ICONS.filter; loadDoor().then((art) => { this.door.art = art; this.door.dirty = true; }); }
    const c = (this.canvas = document.createElement('canvas'));
    c.width = c.height = this.signal ? SIG : SIZE;
    this.ctx = c.getContext('2d', { willReadFrequently: true });
    this.texture = new THREE.CanvasTexture(c);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    if (this.signal) {
      // crisp pixels up close, no mip blur far away (which would wash the dither out)
      this.texture.magFilter = THREE.NearestFilter;
      this.texture.minFilter = THREE.LinearFilter;
      this.texture.generateMipmaps = false;
    }
    this.material = new THREE.SpriteMaterial({
      map: this.texture, transparent: true, opacity: 0,
      blending: this.signal || this.cutout || this.door ? THREE.NormalBlending : THREE.AdditiveBlending, toneMapped: !(this.signal || this.cutout || this.door),
      // pictures write depth where they're solid, so their orbit passes through them:
      // the near half of the ring draws over the picture, the far half goes behind it
      depthWrite: !!(this.signal || this.cutout || this.door), alphaTest: this.signal || this.cutout || this.door ? 0.03 : 0,
    });
    this.sprite = new THREE.Sprite(this.material);
    this.glyph = glyphs[project.glyph] || glyphs.orbit;
    this.phase = hash(index * 9.1); this.boilT = 0; this.seed = index * 31 + 1; this.t = 0;
    this.aim = 0; this.fire = 0;
    this.h = 0; this.reveal = 0; this.pop = 0.001; this.focus = 1; this.occ = 1;
    this.world = new THREE.Vector3();
    this.live = false; this.wasActive = false;
    if (!this.signal && !this.cutout && !this.door) this.draw(0.008);
  }

  // redrawn ~30 times a second while it's moving, and slowly at rest (for the light's flicker)
  updateDoor(dt) {
    const d = this.door;
    if (!d.art) return;
    const busy = this.aim > 0.01 || (this.fire > 0 && this.fire < 1);
    d.acc += dt;
    if (!d.dirty && d.acc < 1 / (busy ? 30 : 8)) return;
    d.acc = 0; d.dirty = false;
    drawDoor(this.ctx, this.canvas.width, d.art, { aim: this.aim, fire: this.fire, t: this.t });
    this.texture.needsUpdate = true;
  }

  // cut-out memento: frame 0 at rest; on hover its frames play (if it has more than one).
  // With `aim: [x, y]` (a point on the image, as fractions) it gets the crosshair and the shot.
  updateCutout(dt, active) {
    const c = this.cutout, n = c.imgs.length;
    let i;
    if (c.open) {
      // a sequence from the film: idle frame, a creak back and forth on hover, the rest on click
      if (this.fire > 0) {
        const u = Math.min(1, this.fire * 1.15);
        i = Math.round(c.open[0] + (c.open[1] - c.open[0]) * u);
      } else if (this.aim > 0.05) {
        c.at += dt * 7;
        const span = c.creak[1] - c.creak[0], ph = c.at % (span * 2);
        i = c.creak[0] + Math.round(ph < span ? ph : span * 2 - ph);
      } else { c.at = 0; i = c.idle; }
    } else if (c.reveal) {
      return this.updateReveal(dt);
    } else if (c.morph) {
      return this.updateMorph(dt, active);
    } else {
      if (active && n > 1) { c.at += dt * (c.fps || 8); } else c.at = 0;
      i = Math.floor(c.at) % n;
    }
    const scope = !!c.aim && (this.aim > 0.01 || (this.fire > 0 && this.fire < 1));
    const rattle = !!c.open && this.aim > 0.05 && !(this.fire > 0);      // the door shakes on its hinges
    if (scope || rattle) {
      this.boilT += dt;
      if (i === c.shown && this.boilT < 1 / (this.fire > 0 ? 30 : 12)) return;
      this.boilT = 0; this.seed += 1;
    } else if (i === c.shown && !c.scoped) return;
    const im = c.imgs[i];
    if (!im.complete || !im.naturalWidth) return;
    const ctx = this.ctx, S = this.canvas.width, k = (S * 0.92) / Math.max(im.naturalWidth, im.naturalHeight);
    const jit = rattle ? S * 0.012 * this.aim : 0;
    const w = im.naturalWidth * k, h = im.naturalHeight * k, x0 = (S - w) / 2 + (Math.random() - 0.5) * jit, y0 = (S - h) / 2 + (Math.random() - 0.5) * jit * 0.5;
    ctx.clearRect(0, 0, S, S);
    const X = x0 + (c.aim?.[0] ?? 0.5) * w, Y = y0 + (c.aim?.[1] ?? 0.5) * h;
    if (scope && this.fire > 0) {
      // the shot: timed in seconds from the click (the site's click runs fire over 0.9 s)
      c.shotAt ??= this.t;
      const away = c.spray ?? -0.75;   // which way it comes out the back (radians, canvas y down): the dog's, up over its back
      shotFx(ctx, S, this.t - c.shotAt, X, Y, away, [x0 + w * 0.5, y0 + h], () => ctx.drawImage(im, x0, y0, w, h));
    } else { c.shotAt = null; ctx.drawImage(im, x0, y0, w, h); }
    if (scope) {
      const u = S * 0.4;
      this.paint(reticle((X - S / 2) / u, -(Y - S / 2) / u, { aim: this.aim, fire: this.fire, t: this.t }, { size: 2.1, w: 3.4, outline: true, burst: false }), 0.014, false);
    }
    c.scoped = scope || rattle;   // one clean redraw once the crosshair / shaking has stopped
    this.texture.needsUpdate = true;
    c.shown = i;
  }

  // jump a morph straight to one of its pictures (0 the first, 1 the other), mid-spin or not
  settleMorph(state) {
    const M = this.cutout?.morph;
    if (!M) return;
    M.state = state; M.anim = null; M.shown = -1;
  }

  // a morph: on hover the picture spins round twice, winding into a spiral and out again, and is the other one when
  // it stops; off hover it spins on, the same way round, back to the first. morph: { to: picture, time: seconds (default 1) }
  updateMorph(dt, active) {
    const c = this.cutout, M = c.morph, A = c.imgs[0], B = M.img;
    if (!A.complete || !A.naturalWidth || !B.complete || !B.naturalWidth) return;
    const S = this.canvas.width;
    if (!M.a) {
      // both pictures fitted into the same square, once, as raw pixels
      const raw = (im) => {
        const cv = document.createElement('canvas'); cv.width = cv.height = S;
        const g = cv.getContext('2d', { willReadFrequently: true }), k = (S * 0.8) / Math.max(im.naturalWidth, im.naturalHeight);
        g.drawImage(im, (S - im.naturalWidth * k) / 2, (S - im.naturalHeight * k) / 2, im.naturalWidth * k, im.naturalHeight * k);
        return g.getImageData(0, 0, S, S).data;
      };
      M.a = raw(A); M.b = raw(B); M.out = this.ctx.createImageData(S, S); M.shown = -1;
    }
    // one full motion each way, always spinning the same direction: on hover 解 spins round into 死; off hover 死
    // spins on round into 解 (a change of mind mid-spin waits for the spin to finish)
    M.state ??= 0;
    const target = active ? 1 : 0;
    if (M.anim == null && M.state !== target) { M.anim = 0; M.goal = target; }
    if (M.anim == null) { if (M.shown === M.state) return; }
    else M.anim = Math.min(1, M.anim + dt / (M.time || 1));
    const p = M.anim ?? 1;
    const still = M.state === 0 ? M.a : M.b;                           // at rest: whichever it's showing
    const [a, b] = M.anim == null ? [still, still] : M.goal === 0 ? [M.b, M.a] : [M.a, M.b];
    const e = p * p * (3 - 2 * p), wave = Math.sin(Math.PI * e);
    // every ring of the picture turns two full times, the middle leading and the edge catching up: a spiral
    // forms as it goes and has wound itself out by the end, without ever turning back
    const TURNS = 2 * Math.PI * 2;
    const mix = Math.min(1, Math.max(0, (e - 0.45) / 0.12));        // the swap happens inside the spiral
    const shrink = 1 - 0.18 * wave;                                  // it pulls in a little as it spins
    const o = M.out.data, cx = S / 2, R = S * 0.48;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const dx = x - cx, dy = y - cx, r = Math.hypot(dx, dy), i = (y * S + x) * 4;
        let sx = x, sy = y;
        if (r < R && p < 1) {
          const u = Math.min(1, Math.max(0, (e - 0.4 * (r / R)) / 0.6)), ang = TURNS * u * u * (3 - 2 * u);
          const ca = Math.cos(ang), sa = Math.sin(ang);
          sx = cx + (dx * ca - dy * sa) / shrink; sy = cx + (dx * sa + dy * ca) / shrink;
        }
        const xi = sx | 0, yi = sy | 0;
        if (xi < 0 || yi < 0 || xi >= S || yi >= S) { o[i + 3] = 0; continue; }
        const j = (yi * S + xi) * 4;
        o[i] = a[j] + (b[j] - a[j]) * mix; o[i + 1] = a[j + 1] + (b[j + 1] - a[j + 1]) * mix;
        o[i + 2] = a[j + 2] + (b[j + 2] - a[j + 2]) * mix; o[i + 3] = a[j + 3] + (b[j + 3] - a[j + 3]) * mix;
      }
    }
    this.ctx.putImageData(M.out, 0, 0);
    if (M.anim === 1) { M.state = M.goal; M.anim = null; }
    M.shown = M.anim == null ? M.state : -1;
    this.texture.needsUpdate = true;
  }

  // a reveal: the cut-out (clothed) at rest. On hover the clothes lift off upward and fade, the head staying
  // where it is, and what was underneath shows (reveal.under, placed by reveal.at), behind a censor that keeps
  // moving. All placements are fractions of the clothed picture's box:
  //   at: [centre x, centre y, height] of the under picture   head: [x0, y0, x1, y1] the head, kept on top (an oval)
  //   censor: [x, y, w, h]   style: 'mosaic' (default) or 'blur'
  updateReveal(dt) {
    const c = this.cutout, R = c.reveal, top = c.imgs[0], under = R.img, u = this.aim;
    if (!top.complete || !top.naturalWidth) return;
    const resting = u < 0.003;
    if (resting && c.shown === 0) return;                     // nothing moving: leave it
    if (!resting) { this.boilT += dt; if (this.boilT < 1 / 20) return; this.boilT = 0; }
    const ctx = this.ctx, S = this.canvas.width, k = (S * 0.92) / Math.max(top.naturalWidth, top.naturalHeight);
    const w = top.naturalWidth * k, h = top.naturalHeight * k, x0 = (S - w) / 2, y0 = (S - h) / 2;
    const X = (f) => x0 + f * w, Y = (f) => y0 + f * h;
    ctx.clearRect(0, 0, S, S);
    if (resting) { ctx.drawImage(top, x0, y0, w, h); c.shown = 0; this.texture.needsUpdate = true; return; }
    const lift = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    // underneath
    if (under?.complete && under.naturalWidth) {
      const [cx, cy, hh] = R.at || [0.5, 0.62, 0.95];
      const bh = hh * h, bw = bh * under.naturalWidth / under.naturalHeight;
      ctx.drawImage(under, X(cx) - bw / 2, Y(cy) - bh / 2, bw, bh);
      // the censor, never still: the blocks change size and shift every frame
      const [rx, ry, rw, rh] = R.censor || [0.3, 0.55, 0.4, 0.4];
      const px = X(rx), py = Y(ry), pw = rw * w, ph = rh * h;
      const jx = (Math.random() - 0.5) * S * 0.01, jy = (Math.random() - 0.5) * S * 0.01;
      ctx.save();
      ctx.beginPath(); ctx.rect(px, py, pw, ph); ctx.clip();
      if (R.style === 'blur') {
        ctx.filter = `blur(${(S * (0.02 + 0.008 * Math.sin(this.t * 13))).toFixed(1)}px)`;
        ctx.drawImage(this.canvas, px - S * 0.04 + jx, py - S * 0.04 + jy, pw + S * 0.08, ph + S * 0.08, px - S * 0.04, py - S * 0.04, pw + S * 0.08, ph + S * 0.08);
        ctx.filter = 'none';
      } else {
        const block = S * (0.03 + 0.01 * (0.5 + 0.5 * Math.sin(this.t * 11)));
        const tw = Math.max(1, Math.round(pw / block)), th = Math.max(1, Math.round(ph / block));
        const tmp = (this._tmp ||= document.createElement('canvas')); tmp.width = tw; tmp.height = th;
        const tc = tmp.getContext('2d'); tc.clearRect(0, 0, tw, th);
        tc.drawImage(this.canvas, px + jx, py + jy, pw, ph, 0, 0, tw, th);
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(px, py, pw, ph);
        ctx.drawImage(tmp, 0, 0, tw, th, px, py, pw, ph);
        ctx.imageSmoothingEnabled = true;
      }
      ctx.restore();
    }
    // the clothes, lifting off over the head and fading
    if (lift < 0.995) {
      ctx.save();
      ctx.globalAlpha = 1 - lift;
      ctx.translate(S / 2, y0 + h * 0.4 - lift * h * 0.7);
      ctx.rotate(lift * 0.25);
      ctx.drawImage(top, -w / 2, -h * 0.4, w, h);
      ctx.restore();
    }
    // the head stays put, on top of it all
    const [hx0, hy0, hx1, hy1] = R.head || [0.32, 0, 0.62, 0.42];
    ctx.save();
    ctx.beginPath();
    ctx.ellipse((X(hx0) + X(hx1)) / 2, (Y(hy0) + Y(hy1)) / 2, (X(hx1) - X(hx0)) / 2, (Y(hy1) - Y(hy0)) / 2, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(top, x0, y0, w, h);
    ctx.restore();
    c.shown = -3;
    this.texture.needsUpdate = true;
  }

  // footage memento: the still until you hover, then the loop plays (on twos, ~12fps)
  updateSignal(dt, active) {
    const s = this.signal, v = s.video;
    if (active && !this.wasActive && v) { try { v.currentTime = s.cfg.range?.[0] ?? 0; } catch {} v.play().catch(() => {}); }
    if (!active && this.wasActive && v) v.pause();
    this.wasActive = active;
    const live = active && v && v.readyState >= 2;
    if (live) {
      const [r0, r1] = s.cfg.range || [0, v.duration || 1e9];
      if (v.currentTime > r1 || v.ended) { v.currentTime = r0; v.play().catch(() => {}); }
      this.boilT += dt;
      if (this.boilT >= 1 / 12) { this.boilT = 0; if (s.grab(v)) { s.render(this.ctx); this.texture.needsUpdate = true; } }
    } else if (this.live || s.dirty) {
      // back to the still
      if (s.still?.complete && s.still.naturalWidth) s.grab(s.still);
      s.render(this.ctx); this.texture.needsUpdate = true; s.dirty = false;
    } else if (s.ready && !this.drawnOnce) { s.render(this.ctx); this.texture.needsUpdate = true; this.drawnOnce = true; }
    this.live = live;
  }

  update(dt, active) {
    this.t += dt;
    if (this.door) {
      this.aim += ((active ? 1 : 0) - this.aim) * (1 - Math.exp(-(active ? 2.6 : 6) * dt));
      this.updateDoor(dt);
      return;
    }
    if (this.signal || this.cutout) {
      this.aim += ((active ? 1 : 0) - this.aim) * (1 - Math.exp(-(active ? 2.6 : 6) * dt));
      if (this.signal) this.updateSignal(dt, active); else this.updateCutout(dt, active);
      return;
    }
    this.phase = (this.phase + (dt / LOOP) * (active ? 1 : 0.35)) % 1;
    this.aim += ((active ? 1 : 0) - this.aim) * (1 - Math.exp(-(active ? 2.6 : 6) * dt));
    const busy = active || this.aim > 0.02 || this.fire > 0;
    const fps = this.fire > 0 && this.fire < 1 ? 30 : busy ? 12 : 4;
    this.boilT += dt;
    if (this.boilT >= 1 / fps) {
      this.boilT = 0;
      this.seed += 1;
      this.draw(busy ? 0.014 : 0.008);
    }
  }

  draw(amp) {
    this.paint(this.glyph(this.phase, { aim: this.aim, fire: this.fire, t: this.t }), amp, true);
  }

  paint(strokes, amp, clear) {
    const ctx = this.ctx, S = SIZE, k = S * 0.4;
    if (clear) ctx.clearRect(0, 0, S, S);
    ctx.lineCap = ctx.lineJoin = 'round';
    const path = (e, li) => {
      const j = amp * (e.j ?? 1), sd = this.seed * 3.1 + li * 17.7;
      ctx.beginPath();
      e.pts.forEach(([x, y], i) => {
        const jx = (smoothNoise(i * 0.22, sd) - 0.5) * 2 * j;
        const jy = (smoothNoise(i * 0.22, sd + 9.1) - 0.5) * 2 * j;
        const X = S / 2 + (x + jx) * k, Y = S / 2 - (y + jy) * k;
        if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
      });
    };
    // pass 1: soft glow under the strokes; pass 2: fills, cut-outs, text, strokes in order
    for (const [mul, passA, core] of [[2.9, 0.1, false], [1, 0.95, true]]) {
      strokes.forEach((st, li) => {
        const e = Array.isArray(st) ? { pts: st } : st;
        const special = e.fill || e.cut || e.text;
        if (special && !core) return;
        const alpha = (e.fill || e.cut ? 1 : passA) * (e.a ?? 1);
        if (alpha <= 0.003) return;
        const col = `rgba(${e.c ?? '255,255,255'},${alpha})`;
        if (e.text) {
          ctx.fillStyle = col;
          ctx.font = `500 ${(e.size * k).toFixed(1)}px Georgia, serif`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(e.text, S / 2 + e.x * k, S / 2 - e.y * k);
        } else if (e.cut) {
          ctx.globalCompositeOperation = 'destination-out';
          ctx.fillStyle = '#000';
          path(e, li); ctx.fill();
          ctx.globalCompositeOperation = 'source-over';
        } else if (e.fill) {
          ctx.fillStyle = col;
          path(e, li); ctx.fill();
        } else {
          ctx.lineWidth = (e.w ?? 2.6) * mul * (S / 256);
          ctx.strokeStyle = col;
          path(e, li); ctx.stroke();
        }
      });
    }
    this.texture.needsUpdate = true;
  }
}
