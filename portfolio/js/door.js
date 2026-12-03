// Frenchman's door: no frame, just the door hanging in space, hinged on its right (the knob is on the left),
// shut flat at rest. Black and white, low-key.
//   aim  0..1  hover: it rattles open a crack, a flickering light behind it
//   fire 0..1  click: it swings right open on its hinges, out toward you, the light behind it
// The door is a photo (media/frenchman/door-slab.webp, Sierra Bell on Unsplash). drawDoor() paints a moment
// of it into a square canvas.

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOut = (t) => 1 - Math.pow(1 - clamp01(t), 3);
const easeIn = (t) => Math.pow(clamp01(t), 2.2);
const C = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };

// black and white, low-key: luminance, a harder curve, pulled down
function grade(canvas) {
  const g = canvas.getContext('2d'), id = g.getImageData(0, 0, canvas.width, canvas.height), d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const l = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
    const s = l * l * (3 - 2 * l), v = 255 * Math.pow(0.35 * l + 0.65 * s, 1.25) * 0.8;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  g.putImageData(id, 0, 0);
  return canvas;
}

function plate(g, cx, y, scale) {   // a small metal 247, like the film's door
  g.save();
  g.font = `600 ${Math.round(34 * scale)}px Georgia, 'Times New Roman', serif`; g.textAlign = 'center'; g.textBaseline = 'top';
  g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillText('247', cx + 1.5, y + 2);
  const l = g.createLinearGradient(0, y, 0, y + 34 * scale);
  l.addColorStop(0, '#f0f0f0'); l.addColorStop(0.45, '#8a8a8a'); l.addColorStop(1, '#3a3a3a');
  g.fillStyle = l; g.fillText('247', cx, y);
  g.restore();
}

/* ── the photo door ── */
export function loadDoor(base = '') {
  return new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = base + 'media/frenchman/door-slab.webp'; }).then((img) => {
    const slab = C(img.width, img.height), g = slab.getContext('2d');
    g.drawImage(img, 0, 0); plate(g, slab.width / 2, slab.height * 0.205, 0.9);
    return { slab: grade(slab) };
  });
}

/* ── one moment of it ── */
export function drawDoor(ctx, S, door, { aim = 0, fire = 0, t = 0 }) {
  const { slab } = door;
  const dh = S * 0.74, dw = dh * (slab.width / slab.height);   // a little room for it to come toward you
  const shake = fire > 0 ? 0 : aim * (Math.sin(t * 61) * 0.6 + Math.sin(t * 37) * 0.4) * S * 0.0045;
  const dx = (S - dw) / 2 + shake, dy = (S - dh) / 2;

  // shut flat at rest; on hover it rattles open a crack; on click it swings right open, out toward you
  const crack = aim * (0.16 + 0.08 * Math.max(0, Math.sin(t * 9)));
  const swing = easeOut(fire / 0.4) * 1.55;   // all the way round, side-on to you
  const ang = Math.max(crack, fire > 0 ? swing : 0);
  // the light behind it: a low, uneasy flicker, only seen through the gap; it floods once it's open
  const flick = 0.82 + 0.18 * Math.sin(t * 2.3) * Math.sin(t * 7.1 + 1);
  const flood = easeIn((fire - 0.35) / 0.65);
  const light = fire > 0 ? Math.min(1, 0.6 + 0.4 * clamp01(fire / 0.3)) : (0.5 + 0.3 * aim) * flick;

  ctx.clearRect(0, 0, S, S);
  // the doorway, behind the door: light, brightest on the open (knob) side
  if (ang > 0.001) {
    const lg = ctx.createLinearGradient(dx, 0, dx + dw, 0);
    lg.addColorStop(0, `rgba(235,235,235,${light})`); lg.addColorStop(1, `rgba(150,150,150,${light * (0.6 + 0.4 * flood)})`);
    ctx.fillStyle = lg; ctx.fillRect(dx, dy, dw, dh);
  }

  // the door, turning on its right-hand hinges out toward you, in perspective (thin strips); seen from straight
  // in front, so its free edge swings round toward the hinge side and grows as it comes at you
  const hinge = dx + dw, focal = dw * 4, strips = 64, T = dw * 0.05, eye = dx + dw / 2;
  const sinA = Math.sin(ang), cosA = Math.cos(ang);
  const proj = (x, p) => eye + (x - eye) * p;
  let nearX = 0, nearH = 0;
  for (let i = 0; i < strips; i++) {
    const u0 = i / strips, u1 = (i + 1) / strips;
    const d0 = (1 - u0) * dw, d1 = (1 - u1) * dw;
    const p0 = focal / (focal - d0 * sinA), p1 = focal / (focal - d1 * sinA);
    const X0 = proj(hinge - d0 * cosA, p0), X1 = proj(hinge - d1 * cosA, p1), w = X1 - X0;
    if (i === 0) { nearX = X0; nearH = dh * p0; }
    if (w <= 0.05) continue;
    const h = dh * (p0 + p1) / 2, y = dy + dh / 2 - h / 2;
    ctx.drawImage(slab, u0 * slab.width, 0, slab.width / strips + 0.6, slab.height, X0, y, w + 0.6, h);
    // moody: the face goes into shadow as it turns, away from the light
    ctx.fillStyle = `rgba(0,0,0,${Math.min(0.85, 0.2 + sinA * 0.6)})`;
    ctx.fillRect(X0, y, w + 0.6, h);
  }
  // its free edge: the door's thickness, turned toward the light as it opens
  const ew = T * sinA * (nearH / dh);
  if (ew > 0.3) {
    const ey = dy + dh / 2 - nearH / 2;
    const eg = ctx.createLinearGradient(nearX - ew, 0, nearX, 0);
    eg.addColorStop(0, `rgba(245,245,245,${0.3 + 0.5 * light})`); eg.addColorStop(1, `rgba(110,110,110,${0.4 + 0.3 * light})`);
    ctx.fillStyle = eg; ctx.fillRect(nearX - ew, ey, ew, nearH);
  }
  // a top and bottom vignette on everything
  const vg = ctx.createLinearGradient(0, dy, 0, dy + dh);
  vg.addColorStop(0, 'rgba(0,0,0,0.55)'); vg.addColorStop(0.18, 'rgba(0,0,0,0)'); vg.addColorStop(0.8, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.save(); ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = vg; ctx.fillRect(0, 0, S, S); ctx.restore();
}

