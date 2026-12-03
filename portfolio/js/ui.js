// Everything HTML: gate, hover label, project pages, about, index, theater.

const $ = (s, r = document) => r.querySelector(s);
const body = document.body;
const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const chars = (s) => {
  let i = 0;
  return s.split(' ').map((w) => `<span class="w">${[...w].map((c) => `<span class="c" style="--i:${i++}">${esc(c)}</span>`).join('')}</span>`).join(' ');
};

/* ── global ── */
export function setMode(m) {
  for (const c of [...body.classList]) if (c.startsWith('mode-')) body.classList.remove(c);
  if (m) body.classList.add('mode-' + m);
}
let lbFastTimer = 0;
export function letterbox(on, fast = false) {
  if (fast) {
    body.classList.add('lb-fast');
    clearTimeout(lbFastTimer);
    lbFastTimer = setTimeout(() => body.classList.remove('lb-fast'), 600);
  }
  body.classList.toggle('lb', !!on);
}
// a white muzzle flash over everything ('bang': the big bang's, longer and warmer)
export function flash(kind = '') {
  const f = $('#flash');
  f.classList.remove('go', 'bang');
  void f.offsetWidth;
  f.classList.add('go');
  if (kind) f.classList.add(kind);
}
// someone walks right past the lens: a dark out-of-focus shape crosses the frame
export function wipe() {
  const w = $('#wipe');
  w.classList.remove('go');
  void w.offsetWidth;
  w.classList.add('go');
}
export function updateLetterbox() {
  const W = innerWidth, H = innerHeight;
  const h = W / H < 2.39 ? (H - W / 2.39) / 2 : 0;
  document.documentElement.style.setProperty('--lb', Math.min(h, H * 0.13).toFixed(1) + 'px');
}
export function initGrain() {
  const c = document.createElement('canvas'); c.width = c.height = 180;
  const ctx = c.getContext('2d'), img = ctx.createImageData(180, 180);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random(), white = v > 0.5;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = white ? 255 : 0;
    img.data[i + 3] = Math.abs(v - 0.5) * 2 * 26;
  }
  ctx.putImageData(img, 0, 0);
  $('.grain').style.backgroundImage = `url(${c.toDataURL()})`;
}

/* ── gate ── */
export function gateReady(onEnter) {
  const gate = $('#gate');
  gate.classList.add('ready');
  $('.gate-point', gate).addEventListener('click', onEnter, { once: true });
}
// put the point (and its hint) at a spot on screen, in px: where the big bang will happen
let gx = -1, gy = -1;
export function placeGate(x, y) {
  if (Math.abs(x - gx) < 0.5 && Math.abs(y - gy) < 0.5) return;
  gx = x; gy = y;
  const g = $('#gate');
  if (g) { g.style.setProperty('--gx', `${x}px`); g.style.setProperty('--gy', `${y}px`); }
}
export function hideGate() {
  const g = $('#gate');
  g.classList.add('gone');
  setTimeout(() => g.remove(), 2400);
}

/* ── chrome ── */
export function initChrome({ onSound, onIndex, onBack }) {
  $('#sound-toggle').addEventListener('click', onSound);
  $('#index-toggle').addEventListener('click', onIndex);
  $('#back').addEventListener('click', onBack);
}
export function showChrome() { $('#chrome').classList.add('on'); }
export function setSoundLabel(on) { $('#sound-toggle span').textContent = on ? 'on' : 'off'; }

/* ── hover label ── */
const label = $('#label'), lTitle = $('.label-title', label), lMeta = $('.label-meta', label);
let labelKey = null;
export function setLabel(info) {
  if (!info) { label.classList.remove('on'); labelKey = null; return; }
  if (info.key === labelKey) return;
  labelKey = info.key;
  lTitle.innerHTML = chars(info.title);
  lMeta.textContent = info.meta || '';
  label.classList.remove('on');
  void label.offsetWidth;
  label.classList.add('on');
}
export function placeLabel(x, y, flip) {
  label.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
  label.classList.toggle('flip', flip);
}

/* ── project page ──
   Opens on the silent clip filling the screen with the title over it; one short scroll
   down are the logline, the basics and Watch, then the stills. */
const proj = $('#project');
let ph = null, io = null;
proj.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (b && ph && ph[b.dataset.act]) ph[b.dataset.act]();
});
proj.addEventListener('scroll', () => {
  if (ph && ph.onScroll) ph.onScroll(proj.scrollTop);
  // the bar's Watch / Scroll leave the moment you start scrolling (before the bar itself does)
  lbBottom.classList.toggle('ctl-off', proj.scrollTop > 24);
}, { passive: true });

function projectHTML(p) {
  const ar = p.aspect || '16 / 9';
  const bg = p.clip
    ? `<video src="${esc(p.clip)}" muted loop playsinline autoplay preload="metadata"></video>`
    : p.stills?.[0] ? `<img src="${esc(p.stills[0])}" alt="">` : '';
  const facts = [['Role', p.role], ['Year', p.year], ['Runtime', p.runtime], ['Format', p.format]].filter(([, v]) => v)
    .map(([k, v]) => `<div><dt class="mono">${k}</dt><dd>${esc(v)}</dd></div>`).join('');
  const list = (p.stills || []).filter(Boolean);
  const strip = (hidden) => list.map((s) => `<figure${hidden ? ' aria-hidden="true"' : ''}><img src="${esc(s)}" alt="${hidden ? '' : `Still from ${esc(p.title)}`}" decoding="async"></figure>`).join('');
  // the filmstrip runs forever: the stills twice in a row, slid by exactly one set's width
  const stills = list.length ? `<div class="p-reel-track" style="--dur:${Math.max(24, list.length * 7)}s">${strip(false)}${strip(true)}</div>` : '';
  return `
  <div class="p-scroll" style="--ar:${esc(ar)}">
    <header class="p-hero">
      <div class="p-hero-bg">${bg}</div>
      <h1 class="disp">${chars(p.title)}</h1>
    </header>
    <section class="p-info reveal">
      ${p.logline ? `<p class="p-log">${esc(p.logline)}</p>` : ''}
      ${facts ? `<dl class="p-facts">${facts}</dl>` : ''}
      ${p.watch ? `<button class="p-watch mono" data-act="watch">${PLAY}Watch the film</button>` : ''}
    </section>
    ${stills ? `<section class="p-reel reveal">${stills}</section>` : ''}
  </div>`;
}
const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';
// on the opening shot, Watch and the scroll cue live in the bottom black bar (and slide away with it)
const lbBottom = $('.lb-bottom');
lbBottom.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (b && ph && ph[b.dataset.act]) ph[b.dataset.act]();
});
function barControls(p) {
  lbBottom.innerHTML = `<div class="lb-ctl">
    ${p.watch ? `<button class="lb-watch mono" data-act="watch">${PLAY}Watch the film</button>` : ''}
    <span class="lb-scroll mono" aria-hidden="true">Scroll<i></i></span>
  </div>`;
}
function renderProject(p) {
  proj.innerHTML = projectHTML(p);
  barControls(p);
  lbBottom.classList.remove('ctl-off');
  proj.scrollTop = 0;
  if (io) io.disconnect();
  io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add('in')), { root: proj, threshold: 0.12 });
  proj.querySelectorAll('.reveal').forEach((n) => io.observe(n));
}
export function openProject(p, i, total, next, handlers, opts = {}) {
  ph = handlers;
  renderProject(p);
  proj.setAttribute('aria-hidden', 'false');
  // a hard cut instead of a dissolve
  proj.classList.toggle('cut', !!opts.cut);
  if (opts.cut) setTimeout(() => proj.classList.remove('cut'), 400);
  proj.classList.add('open');
  requestAnimationFrame(() => requestAnimationFrame(() => proj.classList.add('show')));
}
export function swapProject(p) {
  proj.classList.remove('show');
  return new Promise((res) => setTimeout(() => {
    renderProject(p);
    void proj.offsetWidth;
    proj.classList.add('show');
    res();
  }, 750));
}
export function closeProject() {
  proj.classList.remove('show', 'open');
  proj.setAttribute('aria-hidden', 'true');
  ph = null;
  lbBottom.innerHTML = '';
  setTimeout(() => { if (!proj.classList.contains('open')) proj.innerHTML = ''; }, 1200);
}

/* ── theater ── */
function embed(url, title) {
  if (!url) return `<div class="t-empty"><span class="mono">Film link not added yet</span></div>`;
  const yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/);
  // opened as a file (the offline copy), YouTube won't play embedded, so it opens on YouTube instead
  if (yt && location.protocol === 'file:') return `<div class="t-empty"><a class="t-link" href="https://youtu.be/${yt[1]}" target="_blank" rel="noopener">Watch on YouTube &#8599;</a></div>`;
  if (yt) return `<iframe src="https://www.youtube-nocookie.com/embed/${yt[1]}?autoplay=1&rel=0" title="${esc(title)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>`;
  const vm = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vm) return `<iframe src="https://player.vimeo.com/video/${vm[1]}?autoplay=1&dnt=1" title="${esc(title)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>`;
  return `<div class="t-empty"><a class="t-link" href="${esc(url)}" target="_blank" rel="noopener">Open film &#8599;</a></div>`;
}
export function openTheater(p, onClose) {
  const t = $('#theater');
  t.innerHTML = `<button class="t-close mono" data-act="close">Close</button><div class="t-frame">${embed(p.watch, p.title)}</div>`;
  t.setAttribute('aria-hidden', 'false');
  t.onclick = (e) => { if (e.target.closest('[data-act="close"]') || e.target === t) onClose(); };
  requestAnimationFrame(() => requestAnimationFrame(() => t.classList.add('open')));
}
export function closeTheater() {
  const t = $('#theater');
  if (!t.classList.contains('open')) return;
  t.classList.remove('open');
  t.setAttribute('aria-hidden', 'true');
  setTimeout(() => { if (!t.classList.contains('open')) t.innerHTML = ''; }, 1600);
}

/* ── about ── */
export function openAbout(a) {
  const r = $('#about');
  let k = 0;
  const s = () => `style="--i:${k++}"`;
  const links = [{ label: 'Write an email', url: 'mailto:' + a.email }, ...a.links];
  r.innerHTML = `
  <div class="a-inner">
    <span class="mono k stag" ${s()}>About</span>
    ${a.name ? `<h2 class="a-name disp stag" ${s()}>${esc(a.name)}</h2>` : ''}
    ${a.bio.map((p) => `<p class="a-bio stag" ${s()}>${esc(p)}</p>`).join('')}
    ${a.facts?.length ? `<dl class="a-facts">${a.facts.map(([k, v]) => `<div class="stag" ${s()}><dt class="mono">${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
    <span class="mono k stag a-gap" ${s()}>Contact</span>
    <button class="a-email stag" ${s()}><span class="a-addr">${esc(a.email)}</span><span class="mono a-copy">Copy</span></button>
    <ul class="a-links">
      ${links.map((l) => `<li class="stag" ${s()}><a href="${esc(l.url)}" ${/^https?:/.test(l.url) ? 'target="_blank" rel="noopener"' : ''}><span>${esc(l.label)}</span><span class="mono">&#8599;</span></a></li>`).join('')}
    </ul>
  </div>`;
  const btn = $('.a-email', r), lab = $('.a-copy', btn);
  btn.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(a.email); lab.textContent = 'Copied'; }
    catch { location.href = 'mailto:' + a.email; }
    setTimeout(() => { lab.textContent = 'Copy'; }, 1800);
  });
  r.setAttribute('aria-hidden', 'false');
  requestAnimationFrame(() => requestAnimationFrame(() => r.classList.add('open')));
}
export function closeAbout() {
  const r = $('#about');
  r.classList.remove('open');
  r.setAttribute('aria-hidden', 'true');
}

/* ── index ── */
export function openIndex(projects, h) {
  const r = $('#index');
  r.innerHTML = `
    <div class="i-head mono">Index</div>
    <ol class="i-list">
      ${projects.map((p, k) => `<li style="--i:${k}"><button data-i="${k}">
        <span class="mono i-n">${pad(k + 1)}</span><span class="i-t">${esc(p.title)}</span><span class="mono i-m">${esc(p.year || '')}</span>
      </button></li>`).join('')}
    </ol>`;
  r.onclick = (e) => {
    const b = e.target.closest('[data-i]');
    if (b) h.onSelect(+b.dataset.i); else if (!e.target.closest('.i-list')) h.onClose();
  };
  r.onmouseover = (e) => { const b = e.target.closest('[data-i]'); h.onHover(b ? +b.dataset.i : null); };
  r.onmouseleave = () => h.onHover(null);
  r.setAttribute('aria-hidden', 'false');
  requestAnimationFrame(() => requestAnimationFrame(() => r.classList.add('open')));
}
export function closeIndex() {
  const r = $('#index');
  r.classList.remove('open');
  r.setAttribute('aria-hidden', 'true');
  r.onmouseover = r.onclick = r.onmouseleave = null;
}
