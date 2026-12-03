// Gothic type sets. All free Google Fonts, drawn by type designers.
// Pick one in projects.js (site.fonts); on localhost, T cycles them; /mockups/fonts.html shows them all.
//
//   display  the big titles (hover label, project title, Watch, index)
//   mono     the small labels (Role, Year, Runtime, Format, the meta lines, corners)
//   serif    the body (logline, the facts, about)
//   d        display tweaks: weight, stretch, case, track (letter-spacing), scale (size multiplier)
//   l        label tweaks: size (px), track, case, weight
//   move     a variable-font axis that slowly moves on the titles: [axis, from, to, seconds]

const G = 'https://fonts.googleapis.com/css2?';
const FELL = "'IM Fell English', Georgia, serif";
const FELL_CSS = 'family=IM+Fell+English:ital@0;1';
const MARTIAN = "'Martian Mono', monospace";
const MARTIAN_CSS = 'family=Martian+Mono:wdth,wght@75..112.5,100..800';
const COURIER = "'Courier Prime', 'Courier New', monospace";
const COURIER_CSS = 'family=Courier+Prime:ital,wght@0,400;0,700;1,400';
const MAJOR = "'Major Mono Display', monospace";
const MAJOR_CSS = 'family=Major+Mono+Display';

export const FONTS = {
  fraktur: {
    label: 'UnifrakturMaguntia: classic blackletter (your pick)',
    display: "'UnifrakturMaguntia', serif", mono: MAJOR, serif: FELL,
    css: ['family=UnifrakturMaguntia', MAJOR_CSS, FELL_CSS],
    l: { size: 14, track: '0.06em', case: 'none' },
  },
  cook: {
    label: 'UnifrakturCook: heavier, bolder blackletter',
    display: "'UnifrakturCook', serif", mono: MARTIAN, serif: FELL,
    css: ['family=UnifrakturCook:wght@700', MARTIAN_CSS, FELL_CSS],
    d: { weight: 700, scale: 0.95 }, l: { size: 13, track: '0.08em' },
  },
  grenze: {
    label: 'Grenze Gotisch: blackletter that thickens and thins',
    display: "'Grenze Gotisch', serif", mono: "'DM Mono', monospace", serif: "'Grenze', Georgia, serif",
    css: ['family=Grenze+Gotisch:wght@100..900', 'family=DM+Mono:wght@300;400', 'family=Grenze:ital,wght@0,300;0,400;1,300;1,400'],
    d: { weight: 500, scale: 1.05 }, l: { size: 14, track: '0.1em' }, move: ['wght', 200, 900, 9],
  },
  texturina: {
    label: 'Texturina: textura, the oldest gothic, readable',
    display: "'Texturina', serif", mono: MARTIAN, serif: "'Texturina', serif",
    css: ['family=Texturina:ital,opsz,wght@0,12..72,100..900;1,12..72,100..900', MARTIAN_CSS],
    d: { weight: 600, scale: 0.95 }, l: { size: 13, track: '0.08em' }, move: ['wght', 300, 900, 10],
  },
  pirata: {
    label: 'Pirata One: sharp, condensed blackletter',
    display: "'Pirata One', serif", mono: COURIER, serif: COURIER,
    css: ['family=Pirata+One', COURIER_CSS],
    d: { scale: 1.05 }, l: { size: 14, track: '0.1em', weight: 700 },
  },
  fruktur: {
    label: 'Fruktur: slanted, rounder fraktur',
    display: "'Fruktur', serif", mono: MAJOR, serif: FELL,
    css: ['family=Fruktur:ital@0;1', MAJOR_CSS, FELL_CSS],
    d: { scale: 0.92 }, l: { size: 14, track: '0.06em', case: 'none' },
  },
  manufacturing: {
    label: 'Manufacturing Consent: blackletter poster',
    display: "'Manufacturing Consent', serif", mono: MARTIAN, serif: FELL,
    css: ['family=Manufacturing+Consent', MARTIAN_CSS, FELL_CSS],
    d: { scale: 1 }, l: { size: 13, track: '0.08em' },
  },
  germania: {
    label: 'Germania One: blunt, chunky gothic',
    display: "'Germania One', serif", mono: MAJOR, serif: FELL,
    css: ['family=Germania+One', MAJOR_CSS, FELL_CSS],
    d: { scale: 1.05 }, l: { size: 14, track: '0.06em', case: 'none' },
  },
  metal: {
    label: 'Metal Mania: band-logo gothic',
    display: "'Metal Mania', serif", mono: "'Special Elite', monospace", serif: "'Special Elite', monospace",
    css: ['family=Metal+Mania', 'family=Special+Elite'],
    d: { scale: 0.95 }, l: { size: 15, track: '0.04em' },
  },
  rocker: {
    label: 'New Rocker: gothic with a swagger',
    display: "'New Rocker', serif", mono: COURIER, serif: COURIER,
    css: ['family=New+Rocker', COURIER_CSS],
    d: { scale: 0.95 }, l: { size: 14, track: '0.1em', weight: 700 },
  },
  jacquard: {
    label: 'Jacquard 24: pixel blackletter',
    display: "'Jacquard 24', serif", mono: "'Micro 5', monospace", serif: FELL,
    css: ['family=Jacquard+24', 'family=Micro+5', FELL_CSS],
    d: { scale: 1.15 }, l: { size: 24, track: '0.06em' },
  },
  bastarda: {
    label: 'Jacquarda Bastarda 9: tiny-pixel gothic script',
    display: "'Jacquarda Bastarda 9', serif", mono: "'Silkscreen', monospace", serif: FELL,
    css: ['family=Jacquarda+Bastarda+9', 'family=Silkscreen', FELL_CSS],
    d: { scale: 1.1 }, l: { size: 13, track: '0.04em' },
  },
  blaka: {
    label: 'Blaka: gothic hooks',
    display: "'Blaka', serif", mono: MARTIAN, serif: FELL,
    css: ['family=Blaka', MARTIAN_CSS, FELL_CSS],
    d: { scale: 1.05 }, l: { size: 13, track: '0.08em' },
  },
  'blaka-hollow': {
    label: 'Blaka Hollow: gothic hooks, outlined',
    display: "'Blaka Hollow', serif", mono: MARTIAN, serif: FELL,
    css: ['family=Blaka+Hollow', MARTIAN_CSS, FELL_CSS],
    d: { scale: 1.05 }, l: { size: 13, track: '0.08em' },
  },
};

export function loadFontCSS(key) {
  const f = FONTS[key];
  if (!f || document.querySelector(`link[data-fonts="${key}"]`)) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.dataset.fonts = key;
  l.href = `${G}${f.css.join('&')}&display=swap`;
  document.head.append(l);
}

// the CSS variables for a set, on any element (the page root on the site, a section on the showcase)
export function fontVars(key, el) {
  const f = FONTS[key], d = f.d || {}, l = f.l || {}, s = el.style;
  s.setProperty('--serif', f.serif); s.setProperty('--mono', f.mono); s.setProperty('--display', f.display);
  s.setProperty('--d-weight', String(d.weight ?? 400)); s.setProperty('--d-stretch', d.stretch ?? '100%');
  s.setProperty('--d-case', d.case ?? 'none'); s.setProperty('--d-track', d.track ?? 'normal'); s.setProperty('--d-scale', String(d.scale ?? 1));
  s.setProperty('--l-size', `${l.size ?? 14}px`); s.setProperty('--l-track', l.track ?? '0.1em');
  s.setProperty('--l-case', l.case ?? 'uppercase'); s.setProperty('--l-weight', String(l.weight ?? 400));
}

// keyframes that slowly move a variable axis, for the given title selector
export function fontMoveCSS(key, selector) {
  const m = FONTS[key]?.move;
  if (!m) return '';
  const [axis, a, b, sec] = m, name = `move-${key}`;
  return `@keyframes ${name} { 0%, 100% { font-variation-settings: '${axis}' ${a}; } 50% { font-variation-settings: '${axis}' ${b}; } }
${selector} { animation: ${name} ${sec}s ease-in-out infinite; }`;
}

export function applyFonts(key) {
  if (!FONTS[key]) key = Object.keys(FONTS)[0];
  loadFontCSS(key);
  fontVars(key, document.documentElement);
  let st = document.getElementById('font-move');
  if (!st) { st = document.createElement('style'); st.id = 'font-move'; document.head.append(st); }
  st.textContent = fontMoveCSS(key, '.label-title, .i-t, .disp');
  return FONTS[key];
}
