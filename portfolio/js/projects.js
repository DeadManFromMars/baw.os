// ─────────────────────────────────────────────────────────────
// All site content lives here. Edit this file, refresh the page.
// Anything left empty shows a placeholder or is hidden.
// ─────────────────────────────────────────────────────────────

// Simon's age, worked out from their birthday (18 April 2000) whenever the page loads, so the bio never goes stale
const AGE = (() => {
  const now = new Date();
  return now.getFullYear() - 2000 - (now < new Date(now.getFullYear(), 3, 18) ? 1 : 0);
})();

export const site = {
  // 'signal' = each memento is a disc of the film's own footage, dithered in its grade
  //            (dim and still; plays on hover). 'line' = the hand-drawn icons.
  mementoStyle: 'line',
  // a GPU feedback shader on the line icons: 'mosh', 'melt', 'echo', 'thermal', 'crackle' or 'none'
  iconShader: 'none',
  // type set (js/fonts.js). See them all at /mockups/fonts.html; on localhost press T to cycle.
  fonts: 'pirata',     // was 'fraktur'
  // the galaxy's shape (js/orbits.js GALAXY_LOOKS): 'disk', 'orrery', 'gyroscope', 'well', 'lowangle'.
  // On localhost press G to cycle. The orbit lines (LINE_STYLES): 'engraved', 'clean', 'halo', 'dashed'; O cycles.
  galaxy: 'lowangle',
  lines: 'gas',        // was 'halo'
  // the dust in the orbital plane (js/atmosphere.js DUST_MODES): 'gas' clouds, 'points' (specks), 'both'. D cycles
  dust: 'points',
  // a film look over the whole galaxy (js/filmlook.js LOOKS): 'none', 'print', 'sixteen', 'super8', 'bleach', 'trix',
  // 'xpro', 'aerochrome', 'night', 'vhs', 'riso', 'scope'. F cycles on localhost
  look: 'scope',
  // the pictures on the orbits: 'signal' (received from far off: soft, cool, faint lines until hovered) or 'none' (plain)
  iconFilter: 'none',
  // depth of field + rack focus on hover, light rays from the head, halation, a slow camera drift,
  // comets on the orbits. On localhost E switches them on/off.
  effects: true,

  // Sound effects: a downloaded file for each moment (put them in media/sfx/fx/, .wav or .mp3), or null.
  // Either just the path, e.g. 'media/sfx/fx/bang.wav', or { src: path, gain: 0.5 } to set how loud (0.5 is the default).
  // A moment left null keeps its old synthesized sound for now, except rings and pictures, which are silent.
  sounds: {
    // (Freesound, all CC0: Bass Boom by LordHannes, Shine Sound Effect by RoccoGermani, Typewriter single key by
    // yottasounds, Locked Door Handle Rattle by jcdecha, door wood old heavy kick open by kyles, running by Topschool)
    // (gains brought down 17 Nov: they were louder than everything else)
    bang: { src: 'media/sfx/fx/bang.mp3', gain: 0.25 },   // the intro explosion (it plays right on the white flash)
    rings: { src: 'media/sfx/fx/rings.mp3', gain: 0.16 }, // the orbits manifesting (starts as the first one appears; ~6 s)
    // these two can be one note or chord played up a scale: give its pitch as `root` (Hz), e.g. { src, gain, root: 261.6 },
    // and each picture / each film gets its own note (A minor pentatonic, A3 up)
    pictures: null,     // the pictures appearing on the orbits, one note each as they land
    hover: null,        // hovering over a film (its own note, panned to where it is)
    head: null,         // hovering over the head
    enter: null,        // going into a film (the plain zoom, and In Pursuit of Violence's swirl)
    leave: null,        // back out to the galaxy
    star: null,         // a shooting star going by
    index: { src: 'media/sfx/fx/index.mp3', gain: 0.1 },            // moving through the index list
    doorRattle: { src: 'media/sfx/fx/doorRattle.mp3', gain: 0.18 }, // Frenchman: hovering, the handle tried from the other side
    doorOpen: { src: 'media/sfx/fx/doorOpen.mp3', gain: 0.22 },     // Frenchman: the door flung open
    footsteps: { src: 'media/sfx/fx/footsteps.mp3', gain: 0.18 },   // Frenchman: running in
    doorShut: null,     // Frenchman: it slams behind you
  },

  // Once you have a head scan, export it as .glb, drop it in /assets
  // and set this to 'assets/head.glb'. Until then a stand-in head is used.
  headModel: null,
  // A cut-out photo works too (white or transparent background). Used first if present.
  headImage: 'assets/head.png',
  // If the scan comes in sideways/backwards, fix it here (radians: [x, y, z]).
  headModelRotation: [0, 0, 0],

  about: {
    // what plays when you go into the head (same form as a film's `sound`, below). Subtle: it eases in over
    // `fade` seconds instead of cutting, the drums a little under a film's, the pads well under
    sound: { drums: 'rats', layers: ['dreamstate'], fade: 4, drumLevel: 0.75, layerLevel: 0.4 },
    // ── the About page: edit any of this freely ──
    // name: the big heading. bio: one paragraph per line, in order (${AGE} puts in your age, kept current).
    // facts: an optional short list under the bio, each ['label', 'text'], e.g. ['Based', 'Seattle, WA'].
    //        Leave it empty ([]) and the list doesn't show.
    name: 'Simon Donoway',
    bio: [
      `Simon Donoway is a ${AGE} year old filmmaker who currently resides in Seattle, Washington. They are set to graduate from the Seattle Film Institute with a bachelors in filmmaking quarter 1, 2027.`,
      `They most enjoy the hands on work that comes from being on set and loves the collaborative nature of filmmaking. Though they find directing, cinematography, and screenwriting the most stressful parts of the job, they are often told it's the part they excel at most.`,
    ],
    facts: [],
    email: 'simontheboyscout@gmail.com',
    links: [
      { label: 'Instagram', url: 'https://www.instagram.com/imfeelinglatinatonight/' },
      { label: 'Letterboxd', url: 'https://letterboxd.com/deadmanfrommars/' },
      { label: 'YouTube', url: 'https://www.youtube.com/@DeadWomanFromMars' },
    ],
  },
};

// Each project gets its own orbit, in this order from the head outward.
//
// glyph:  which memento to draw (dog, door, webley, bush, violin, orbit, eye, strip, spiral, prism, wave)
// fx:     special interaction — 'shoot' (dog), 'door', 'swirl' (the screen swirls into it), 'pop' (hedge), 'violin'
// aspect: frame shape for the clip and stills, e.g. '4 / 3' or '16 / 9' (default)
// clip:   short silent loop (mp4), stills: image paths, watch: YouTube/Vimeo/any link
// cutout: { frames: [png, ...], fps } — a character or object cut out of the film, received
//         as a signal (weak until hovered). More than one frame plays as a little animation.
// signal: how the footage memento looks — palette (shadow, mid, light), the part of the
//         loop that plays on hover (seconds), and the crop [centre x, centre y, size]
//         as fractions of the frame. Its still is media/<id>/idle.jpg.
// sound:  what plays inside the film: its drums, 'rats' / 'skeletal' (media/sfx/drums/) or 'bed' (the galaxy's own).
//         Optional layers on top: Splice loops from media/sfx/splice/ by name, or 'stabs' (three Deep Tech stabs
//         going up, each bar); the bass drone then follows the first loop's bass line (media/sfx/splice/bass.json).
//         fade: seconds to ease in/out instead of switching on the next 16th; drumLevel / layerLevel: 1 = normal.
export const projects = [
  {
    id: 'save-the-cat', title: 'Save The Cat', glyph: 'dog', fx: 'shoot', aspect: '16 / 9',
    year: '2026', runtime: '8 minutes', role: 'Director, Writer, Editor', format: 'Canon XL H1, MiniDV tape',
    logline: "Two strangers collide in a public park. It doesn't end well.",
    clip: 'media/save-the-cat/loop.mp4',
    // picked frames: 2:43, 4:43, 5:22, 7:16, 7:22, 6:01, 6:16
    stills: [1, 2, 3, 4, 5, 6, 7].map((n) => `media/save-the-cat/still-0${n}.jpg`),
    watch: 'https://youtu.be/OHd16NfET7c',
    signal: { palette: ['#071d1c', '#9a8d6a', '#ffd7a0'], range: [4.6, 9.8], crop: [0.74, 0.5, 1] },
    // the dog, with the crosshair on its head (aim = where on the picture, as fractions)
    cutout: { frames: ['media/save-the-cat/dog.png'], aim: [0.24, 0.26] },
    sound: { drums: 'rats-chop' },
  },
  {
    id: 'frenchman', title: 'Frenchman', glyph: 'door', fx: 'door', aspect: '16 / 9',
    year: '2026', runtime: '4 minutes', role: 'Director, Writer, Editor, Actor', format: 'Canon C100 & PXL2000',
    logline: "It isn't fair.",
    clip: 'media/frenchman/loop.mp4', // the 0:22 door entrance
    // picked frames: 0:45, 1:01, 2:11, 2:39, 3:45, 3:53, 2:21, 2:25
    stills: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `media/frenchman/still-0${n}.jpg`),
    watch: 'https://youtu.be/QcxsxTeBIWQ',
    signal: { palette: ['#000000', '#6c6c6c', '#ffffff'], range: [0.15, 3.6], crop: [0.36, 0.5, 1] },
    // a door, ajar, light behind it (js/door.js; photo: Sierra Bell, Unsplash)
    door: true,
    sound: { drums: 'skeletal' },
  },
  {
    id: 'bill-dunn', title: 'Bill Dunn', glyph: 'bush', fx: 'pop', aspect: '16 / 9',
    year: '2026', runtime: '7 minutes', role: 'Director, Writer, Editor', format: 'Canon XL H1, MiniDV tape',
    logline: 'An objective observation into the life of a totally real Seattle citizen',
    clip: 'media/bill-dunn/loop.mp4', // 5:07 — peeking out of the hedge
    // picked frames: 0:13, 2:55, 3:15, 5:21, 4:57, 5:15, 6:09
    stills: [1, 2, 3, 4, 5, 6, 7].map((n) => `media/bill-dunn/still-0${n}.jpg`),
    watch: 'https://youtu.be/C8NHcPj1Elo',
    signal: { palette: ['#170b05', '#8a5a33', '#f8dcaa'], range: [0.25, 9], crop: [0.47, 0.5, 0.62] },
    // 0:10.5, on the street, looking straight at you. Still to come: `reveal` (clothes lift off, a moving censor),
    // once there's a picture for under; its head oval and censor box for this framing: head [0.35, 0.02, 0.8, 0.47], censor [0.2, 0.6, 0.6, 0.4]
    cutout: { frames: ['media/bill-dunn/cut-01.png'] },
    sound: { drums: 'dunes' },
  },
  {
    id: 'in-pursuit-of-violence', title: 'In Pursuit of Violence', glyph: 'webley', fx: 'swirl', aspect: '16 / 9',
    year: '2025', runtime: '6 minutes', role: 'Director, Writer, Editor, Lead Actor', format: 'Canon C100',
    logline: 'A gangster forgets his gun during a hit job. Whoops!',
    clip: 'media/in-pursuit-of-violence/loop.mp4', // 4:52 — the Webley insert
    // picked frames: 1:09, 2:17, 4:05, 5:21, 5:33, 5:09 (from pursuitOfViolenceV2.mp4)
    stills: [1, 2, 3, 4, 5, 6].map((n) => `media/in-pursuit-of-violence/still-0${n}.jpg`),
    watch: 'https://youtu.be/HLdBsKy7NZ4',
    signal: { palette: ['#000000', '#3d3d3d', '#ececec'], range: [2.1, 6.6], crop: [0.62, 0.56, 1] },
    // 解 (jiě, from 2:53) at rest; on hover it spins twice into 死 (sǐ, from 4:14), and on into 解 again after
    cutout: { frames: ['media/in-pursuit-of-violence/jie.png'], morph: { to: 'media/in-pursuit-of-violence/si.png' } },
    sound: { drums: 'dungeon' },
  },
  {
    id: 'pax-2026', title: 'Pax 2026', glyph: 'violin', fx: 'violin', aspect: '16 / 9',
    year: '2026', runtime: '4 minutes', role: 'Director, Editor', format: 'Canon XL H1, MiniDV tape',
    logline: 'A romp through Pax West 2026',
    clip: 'media/pax-2026/loop.mp4', // 3:39 — the violinist on the corner
    // picked frames: 0:51, 2:27, 3:03, 3:55, 3:49, 3:31 (from PAX2026.mp4)
    stills: [1, 2, 3, 4, 5, 6].map((n) => `media/pax-2026/still-0${n}.jpg`),
    watch: 'https://youtu.be/lHhoT-n7rYY',
    signal: { palette: ['#020a1d', '#2c5f93', '#a6dcff'], range: [0, 6.4], crop: [0.42, 0.5, 1] },
    cutout: { frames: ['media/pax-2026/cut-01.png'] }, // 3:05 — the arcade cabinet
    sound: { drums: 'buchla-3' },
  },
  {
    id: 'i-mean-they', title: 'I Mean They', glyph: 'wave', aspect: '16 / 9', // memento still to design
    year: '2022', runtime: '9 minutes', role: 'Director', format: 'Samsung S22',
    logline: 'A manic night in Providence, Rhode Island.',
    clip: 'media/i-mean-they/loop.mp4', // from 1:30
    // picked frames: 4:16, 4:52, 6:10, 7:19, 1:49, 3:25, 4:07 (from E:\Shit I Made\20_3.mp4)
    stills: [1, 2, 3, 4, 5, 6, 7].map((n) => `media/i-mean-they/still-0${n}.jpg`),
    watch: 'https://youtu.be/eaweKi2aSmY',
    signal: { palette: ['#000000', '#4a4a4a', '#eeeeee'], range: [0, 13.8], crop: [0.47, 0.5, 1] },
    cutout: { frames: ['media/i-mean-they/cut-01.png'] }, // 7:01 — walking away
    sound: { drums: 'shangrila-slow' },
  },
];
