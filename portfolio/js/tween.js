// Tiny tween engine — numbers on objects, driven by the main loop.

const active = new Set();

export const Ease = {
  linear: (t) => t,
  inQuad: (t) => t * t,
  inCubic: (t) => t * t * t,
  inOutSine: (t) => (1 - Math.cos(Math.PI * t)) / 2,
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  inOutQuint: (t) => (t < 0.5 ? 16 * t ** 5 : 1 - Math.pow(-2 * t + 2, 5) / 2),
  outExpo: (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  outBack: (t) => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2),   // overshoots, then settles: a pop
};

export function tween(target, to, opts = {}) {
  const { duration = 1, delay = 0, ease = Ease.inOutCubic, onUpdate = null } = opts;
  killTweensOf(target, Object.keys(to));
  return new Promise((resolve) => {
    active.add({
      target, to: { ...to }, from: null, e: ease, onUpdate, resolve,
      dur: Math.max(duration, 0.0001) * 1000,
      start: performance.now() + delay * 1000,
    });
  });
}

export function killTweensOf(target, keys = null) {
  for (const tw of active) {
    if (tw.target !== target) continue;
    if (keys) for (const k of keys) delete tw.to[k];
    if (!keys || Object.keys(tw.to).length === 0) { active.delete(tw); tw.resolve(false); }
  }
}

export function updateTweens(now = performance.now()) {
  for (const tw of active) {
    if (now < tw.start) continue;
    if (!tw.from) { tw.from = {}; for (const k in tw.to) tw.from[k] = tw.target[k]; }
    const p = Math.min(1, (now - tw.start) / tw.dur);
    const v = tw.e(p);
    for (const k in tw.to) tw.target[k] = tw.from[k] + (tw.to[k] - tw.from[k]) * v;
    if (tw.onUpdate) tw.onUpdate();
    if (p >= 1) { active.delete(tw); tw.resolve(true); }
  }
}

export const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
export const damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));
