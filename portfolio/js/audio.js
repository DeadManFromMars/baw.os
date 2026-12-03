// Sound, with Web Audio.
// The background: a bass drone that breathes, under a very quiet Ambient 5 drum loop.
// Inside a film: the film's own drums and Splice layers take over on the next bar, the drone following their bass.
// Effects (the bang, hovering, going into a film, the door...): recorded files set in site.sounds (projects.js).
// A cue with no file keeps a synthesized stand-in for now; the orbits and pictures appearing have none (silent).
// Recorded: the revolver from the Bawsome Godot project (tools/make_sounds.py).

const SCALE = [220.0, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33];
const DRONE = 0.19;   // the bass drone
const MASTER = 0.9;
const BED = 0.3;      // the Ambient 5 drum bed, very quiet
const BED_URL = 'media/sfx/ambient5-bed.wav';
const SAMPLES = { shot: 'media/sfx/revolver-shot.mp3', cock: 'media/sfx/revolver-cock.mp3' };
// inside a film (see `sound` in projects.js): its drums and layers, all on the bed's 72 bpm bar grid
const BEAT = 60 / 72, BAR = BEAT * 4;
const FILM = {
  drums: 0.2,          // the film's drum loop
  layer: 0.8,          // each layer
  reverb: 0.7,         // layers into the reverb (drums stay dry)
  lowCut: 90,          // Hz, on the layers
  topCut: 4200,        // Hz, on the layers
  stab: { url: 'media/sfx/splice/deep-tech.wav', at: 3.48 * BEAT - 0.01 },   // the stab cut from the Deep Tech loop
};
const drumUrl = (name) => `media/sfx/drums/${name}.wav`;
const layerUrl = (name) => `media/sfx/splice/${name === 'stabs' ? 'deep-tech' : name}.wav`;

export class Sound {
  constructor() { this.ctx = null; this.ready = false; this.muted = false; this.lastHover = 0; this.samples = {}; this.formed = false; }

  // must be called synchronously from a user gesture
  start() {
    if (this.ctx) return Promise.resolve();
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return Promise.resolve();
    const ctx = (this.ctx = new AC());
    const now = ctx.currentTime;

    this.master = ctx.createGain();
    this.master.gain.setValueAtTime(0, now);
    this.master.gain.linearRampToValueAtTime(this.muted ? 0 : MASTER, now + 1.5);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.4;
    // a hard ceiling after everything: nothing gets out above about -6 dB
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -8; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.002; limit.release.value = 0.12;
    const ceiling = ctx.createGain(); ceiling.gain.value = 0.9;
    this.master.connect(comp); comp.connect(limit); limit.connect(ceiling); ceiling.connect(ctx.destination);

    this.verb = ctx.createConvolver();
    this.verb.buffer = this.impulse(5, 2.6);
    const wet = ctx.createGain(); wet.gain.value = 0.85;
    this.verb.connect(wet); wet.connect(this.master);
    this.noise = this.makeNoise(3);

    // drone
    this.droneLP = ctx.createBiquadFilter();
    this.droneLP.type = 'lowpass'; this.droneLP.frequency.value = 420; this.droneLP.Q.value = 0.4;
    this.droneGain = ctx.createGain(); this.droneGain.gain.value = 0;
    this.droneSwell = ctx.createGain(); this.droneSwell.gain.value = 1;   // a slow swell, following the camera's drift
    this.droneLP.connect(this.droneGain); this.droneGain.connect(this.droneSwell); this.droneSwell.connect(this.master);
    const dsend = ctx.createGain(); dsend.gain.value = 0.4;
    this.droneSwell.connect(dsend); dsend.connect(this.verb);
    this.droneParts = [];
    [[55, 'sine', 0.5], [82.41, 'sine', 0.3], [110.3, 'triangle', 0.1], [164.4, 'sine', 0.05], [220.6, 'sine', 0.025]]
      .forEach(([f, type, g], i) => {
        const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
        const lfo = ctx.createOscillator(); lfo.frequency.value = 0.03 + i * 0.017;
        const lg = ctx.createGain(); lg.gain.value = 1.5 + i;
        lfo.connect(lg); lg.connect(o.detune); lfo.start();
        const og = ctx.createGain(); og.gain.value = g;
        o.connect(og); og.connect(this.droneLP); o.start();
        this.droneParts.push({ o, og, f, g, fifth: i === 1 || i === 3 });   // kept so the drone can move to another note
      });
    const flfo = ctx.createOscillator(); flfo.frequency.value = 0.04;
    const flg = ctx.createGain(); flg.gain.value = 140;
    flfo.connect(flg); flg.connect(this.droneLP.frequency); flfo.start();

    // the drum bed (loads in the background; starts silent)
    this.bedGain = ctx.createGain(); this.bedGain.gain.value = 0;
    this.bedLP = ctx.createBiquadFilter(); this.bedLP.type = 'lowpass'; this.bedLP.frequency.value = 16000; this.bedLP.Q.value = 0.5;
    this.bedGain.connect(this.bedLP); this.bedLP.connect(this.master);
    this.loadBuffer(BED_URL).then((b) => {
      if (!b) return;
      const src = ctx.createBufferSource(); src.buffer = b; src.loop = true; src.connect(this.bedGain); src.start();
      this.bedStart = ctx.currentTime;    // so anything played over it can land on its beats
    });
    for (const [k, url] of Object.entries(SAMPLES)) this.loadBuffer(url).then((b) => { if (b) this.samples[k] = b; });
    // the designed effects were fetched at page load; decoding them is quick, and the intro waits for it
    const fxDecoded = Promise.all(Object.entries(this.fxBytes || {}).map(async ([name, bytes]) => {
      const buf = await bytes;
      if (!buf) { console.warn('Sound effect not found:', name, this.fxSpec[name].src); return; }
      try { this.samples['fx:' + name] = await ctx.decodeAudioData(buf.slice(0)); } catch { console.warn('Could not decode sound effect', name); }
    }));

    this.ready = true;
    return Promise.all([ctx.state === 'suspended' ? ctx.resume() : null, fxDecoded]);
  }

  async loadBuffer(url) {
    try { return await this.ctx.decodeAudioData(await (await fetch(url)).arrayBuffer()); }
    catch (e) { console.warn('Could not load sound', url, e); return null; }
  }
  // the designed sound effects (site.sounds in projects.js): fetched as soon as the page loads, so they're ready the
  // moment sound starts. Each is a path, or { src, gain }; null = that cue keeps its synthesized stand-in (or is silent)
  setFx(map = {}) {
    this.fxSpec = {};
    this.fxBytes = {};
    for (const [name, v] of Object.entries(map)) {
      if (!v) continue;
      const spec = typeof v === 'string' ? { src: v } : v;
      this.fxSpec[name] = spec;
      this.fxBytes[name] = fetch(spec.src).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    }
  }
  // play one of them; false if there's none for that cue. `note` (Hz): play it at that pitch, if the spec says what
  // pitch the recording is (`root`, Hz): it's sped up or slowed down to get there, so one note can play a whole scale
  fx(name, { at = 0, gain = 1, pan = 0, note = 0 } = {}) {
    const spec = this.fxSpec?.[name];
    if (!spec || !this.samples['fx:' + name]) return false;
    const rate = note && spec.root ? note / spec.root : 1;
    return this.sample('fx:' + name, { at, gain: (spec.gain ?? 0.5) * gain, wet: spec.wet ?? 0.15, pan, rate });
  }
  // play a recorded sound; false if it isn't loaded yet
  sample(name, { gain = 0.5, at = 0, wet = 0.3, pan = 0, rate = 1 } = {}) {
    const b = this.samples[name];
    if (!this.ready || !b) return false;
    const src = this.ctx.createBufferSource(); src.buffer = b; src.playbackRate.value = rate;
    const g = this.ctx.createGain(); g.gain.value = gain;
    let node = g;
    if (pan && this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); node = p; }
    src.connect(g); this.out(node, 1, wet); src.start(this.ctx.currentTime + at);
    return true;
  }
  // the background (drone + drum bed, and a film's music when inside one) up to its level, or all the way down
  setLayers(on, tc = 1) {
    if (!this.ready) return;
    this.glide(this.droneGain.gain, on ? DRONE : 0, tc);
    this.glide(this.bedGain.gain, on ? (this.film && this.film.spec.drums !== 'bed' ? 0 : BED) : 0, tc);
    if (this.filmBus) { this.glide(this.filmBus.gain, on ? 1 : 0, tc); this.glide(this.filmVerb.gain, on ? FILM.reverb : 0, tc); }
  }

  /* ── inside a film: its own drums swap in for the bed on the next bar, its layers come in over them,
        and the drone follows the bass of its first loop ── */
  buffer(url) { return ((this.buffers ??= {})[url] ??= this.loadBuffer(url)); }
  // fetch a film's sounds ahead of time (on hover), so going in is instant
  preloadFilm(spec) {
    if (!this.ready || !spec) return;
    if (spec.drums !== 'bed') this.buffer(drumUrl(spec.drums));
    for (const l of spec.layers || []) this.buffer(layerUrl(l));
  }
  barTime(k) { return (this.bedStart ?? 0) + k * BAR; }
  filmChain() {
    if (this.filmBus) return;
    const ctx = this.ctx;
    this.filmBus = ctx.createGain(); this.filmBus.connect(this.master);
    this.filmVerb = ctx.createGain(); this.filmVerb.gain.value = FILM.reverb; this.filmVerb.connect(this.verb);
    this.drumLP = ctx.createBiquadFilter(); this.drumLP.type = 'lowpass'; this.drumLP.frequency.value = 16000; this.drumLP.Q.value = 0.6;
    this.drumLP.connect(this.filmBus);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = FILM.lowCut; hp.Q.value = 0.6;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = FILM.topCut; lp.Q.value = 0.6;
    this.layerIn = ctx.createGain(); this.layerIn.connect(hp); hp.connect(lp); lp.connect(this.filmBus); lp.connect(this.filmVerb);
    fetch('media/sfx/splice/bass.json', { cache: 'no-cache' }).then((r) => r.json()).then((d) => { this.bass = d; }).catch(() => {});
  }
  // the next 16th note on the grid: never more than a fifth of a second away
  nextStep(after = 0.03) { const q = BEAT / 4, t0 = this.bedStart; return t0 + Math.ceil((this.ctx.currentTime + after - t0) / q) * q; }
  // a loop locked to the grid, joined at time `at` at the point it would be at if it had been playing all along
  // (every loop is a whole number of bars, counted from the bed's start). Loads late: joins later, still in time.
  async loopAt(url, dest, at, f) {
    const b = await this.buffer(url);
    if (!b || f.dead) return;
    const s = this.ctx.createBufferSource(); s.buffer = b; s.loop = true; s.connect(dest);
    const when = Math.max(at, this.ctx.currentTime + 0.03), d = b.duration;
    s.start(when, (((when - this.bedStart) % d) + d) % d);
    f.stops.push(s);
  }
  enterFilm(spec) {
    if (!this.ready || !spec || this.bedStart == null) return;
    this.exitFilm(true);
    this.filmChain();
    // the switch happens on the very next 16th note: the bed out, the film's drums in mid-loop, in step
    const ctx = this.ctx, t = this.nextStep(), k0 = Math.floor((t - this.bedStart) / BAR);
    const f = (this.film = { spec, t, nextK: k0, nodes: [], stops: [], pc: 9, dead: false });
    const gain = (dest) => { const g = ctx.createGain(); g.gain.value = 0; g.connect(dest); f.nodes.push(g); return g; };
    // a cue that silenced the room (the gunshot, the door) doesn't hold the film's music back
    for (const [p, v] of [[this.filmBus.gain, 1], [this.filmVerb.gain, FILM.reverb]]) { p.cancelScheduledValues(t); p.setTargetAtTime(v, t, 0.01); }
    // spec.fade (seconds): ease over instead of cutting (the head); spec.drumLevel / layerLevel scale them
    const fade = spec.fade || 0;
    if (spec.drums !== 'bed') {
      this.bedGain.gain.cancelScheduledValues(t); this.bedGain.gain.setTargetAtTime(0, t, fade ? fade / 3 : 0.012);
      const g = gain(this.drumLP); g.gain.setTargetAtTime(FILM.drums * (spec.drumLevel ?? 1), t, fade ? fade / 3 : 0.006);
      this.loopAt(drumUrl(spec.drums), g, t, f);
    }
    for (const name of spec.layers || []) {
      const g = gain(this.layerIn); g.gain.setTargetAtTime(FILM.layer * (spec.layerLevel ?? 1), t, fade ? fade / 2 : 0.15);
      if (name === 'stabs') { f.stabGain = g; this.buffer(layerUrl(name)).then((b) => { f.stabBuf = b; }); }
      else { this.loopAt(layerUrl(name), g, t, f); f.bassOf ??= name; }
    }
    f.timer = setInterval(() => this.filmTick(), 200);
    this.filmTick();
  }
  filmTick() {
    const f = this.film, ctx = this.ctx;
    if (!f) return;
    while (this.barTime(f.nextK) < ctx.currentTime + 1.5) {
      const k = f.nextK++, t = this.barTime(k);
      if (t + BAR < ctx.currentTime) continue;
      // three stabs up: on the offbeats of 1, 2 and 3, an octave higher each time; back down next bar
      if (f.stabBuf) [1, 0.8, 0.65].forEach((g, i) => {
        const tt = t + (0.5 + i) * BEAT, rate = 2 ** i, len = 0.55 / rate;
        if (tt < Math.max(f.t, ctx.currentTime)) return;          // already gone (we came in mid-bar)
        const s = ctx.createBufferSource(); s.buffer = f.stabBuf; s.playbackRate.value = rate;
        const e = ctx.createGain(); e.gain.setValueAtTime(0, tt); e.gain.linearRampToValueAtTime(g, tt + 0.004);
        e.gain.setValueAtTime(g, tt + len * 0.5); e.gain.exponentialRampToValueAtTime(0.001, tt + len);
        s.connect(e); e.connect(f.stabGain); s.start(tt, FILM.stab.at, 0.6); s.stop(tt + len + 0.02);
      });
      // the drone follows the bass line, every half bar (A, the drone's own note, where there's nothing to follow)
      const roots = f.bassOf && this.bass?.[f.bassOf];
      for (const h of [0, 1]) {
        if (roots) { const n = roots.length; f.pc = roots[((k * 2 + h) % n + n) % n] ?? f.pc; }   // loops count from the bed's start
        // the octave nearest where the drone already is (between about D1 and E2), so it moves by small steps
        // instead of leaping (D up high, then E way down, sounded wrong)
        // (a bass line written with octaves, like the head's, comes as midi numbers: played exactly as written)
        let hz;
        if (f.pc >= 12) hz = 440 * 2 ** ((f.pc - 69) / 12);
        else {
          const base = 55 * 2 ** ((f.pc - 9) / 12), prev = f.hz ?? 55;
          hz = base;
          for (const c of [base / 2, base, base * 2]) if (c >= 36 && c <= 84 && Math.abs(Math.log2(c / prev)) < Math.abs(Math.log2(hz / prev))) hz = c;
        }
        f.hz = hz;
        const pc = f.pc % 12;
        // on B (fifth F♯, outside A minor) and B♭ (a passing note) the drone plays just the root
        this.droneTo(hz, { at: Math.max(f.t, t + h * 2 * BEAT), glide: 0.15, fifth: pc !== 11 && pc !== 10 });
      }
    }
  }
  // back to the galaxy, on the next 16th note: the film's drums out, the bed back in (it never stopped, so it's in step);
  // layers let go a little slower
  exitFilm(quick = false) {
    const f = this.film;
    if (!f) return;
    this.film = null; f.dead = true; clearInterval(f.timer);
    const now = this.ctx.currentTime, t = quick ? now : this.nextStep(), fade = f.spec.fade || 0;
    for (const n of f.nodes) {
      const drum = n === f.nodes[0] && f.spec.drums !== 'bed';
      n.gain.cancelScheduledValues(t); n.gain.setValueAtTime(n.gain.value, t);
      n.gain.setTargetAtTime(0, t, quick ? 0.01 : fade ? fade / 3 : drum ? 0.012 : 0.4);
    }
    setTimeout(() => { for (const s of f.stops) { try { s.stop(); } catch {} } for (const n of f.nodes) n.disconnect(); }, 3500 + fade * 1500);
    if (!quick) {
      this.bedGain.gain.cancelScheduledValues(now); this.bedGain.gain.setValueAtTime(this.bedGain.gain.value, now); this.bedGain.gain.setTargetAtTime(BED, t, fade ? fade / 3 : 0.012);
      for (const p of this.droneParts) { p.o.frequency.cancelScheduledValues(now); p.o.frequency.setTargetAtTime(p.f, t, 0.3); }
    }
  }

  impulse(dur, decay) {
    const ctx = this.ctx, rate = ctx.sampleRate, len = Math.floor(rate * dur);
    const b = ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return b;
  }
  makeNoise(sec) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * sec);
    const b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  glide(param, v, tc) {
    const t = this.ctx.currentTime;
    param.cancelScheduledValues(t);
    param.setValueAtTime(param.value, t);
    param.setTargetAtTime(v, t, tc);
  }
  out(node, dry = 0.6, wet = 0.8) {
    const d = this.ctx.createGain(); d.gain.value = dry;
    const w = this.ctx.createGain(); w.gain.value = wet;
    node.connect(d); d.connect(this.master);
    node.connect(w); w.connect(this.verb);
  }

  sweep({ from, to, dur, peak, q = 1.2, at = 0 }) {
    const ctx = this.ctx, t = ctx.currentTime + at;
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = q;
    bp.frequency.setValueAtTime(from, t);
    bp.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + dur * 0.85);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.5);
    src.connect(bp); bp.connect(g); this.out(g, 0.7, 0.6);
    src.start(t); src.stop(t + dur + 0.7);
  }
  tone(freq, { at = 0, gain = 0.06, dur = 3, type = 'sine', attack = 0.012, wet = 0.9, pan = 0 } = {}) {
    const ctx = this.ctx, t = ctx.currentTime + at;
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const o2 = ctx.createOscillator(); o2.frequency.value = freq * 2.003;
    const g2 = ctx.createGain(); g2.gain.value = 0.18;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(env); o2.connect(g2); g2.connect(env);
    let node = env;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); env.connect(p); node = p; }
    this.out(node, 0.5, wet);
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }
  boom(at, gain) {
    const ctx = this.ctx, t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(62, t); o.frequency.exponentialRampToValueAtTime(34, t + 2.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    o.connect(g); this.out(g, 0.9, 0.3);
    o.start(t); o.stop(t + 2.7);
  }

  /* cues */
  // the big bang: a low rumble gathering for `bang` seconds, then it goes off (a deep boom, a rush of air
  // that falls away) and the drone comes up out of it while the head forms. Then a soft low note as each orbit
  // develops, rising; and with the pictures, a chord and the drums. Loud for this site, still well under the limiter.
  // All times in seconds from now. k: how stretched this time is (the first visit plays slower)
  form({ bang = 0.75, k = 1, rings = [], pics = 8, picsEach = [] } = {}) {
    this.picsEach = picsEach;
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime, b = t + bang;
    this.formed = true;
    // the world comes up out of it
    this.droneGain.gain.setValueAtTime(0, t);
    this.droneGain.gain.setValueAtTime(0, b + 0.6 * k);
    this.droneGain.gain.linearRampToValueAtTime(DRONE, b + 4 * k);
    // a recorded explosion if one's set, landing on the flash; otherwise the synthesized one below
    if (this.fx('bang', { at: bang })) return this.formRest(t, rings, pics);
    // gathering: filtered noise and a sub rising together
    const n = ctx.createBufferSource(); n.buffer = this.noise; n.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2;
    lp.frequency.setValueAtTime(60, t); lp.frequency.exponentialRampToValueAtTime(420, b);
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.0001, t); ng.gain.exponentialRampToValueAtTime(0.12, b - 0.02); ng.gain.linearRampToValueAtTime(0, b);
    n.connect(lp); lp.connect(ng); this.out(ng, 0.8, 0.3); n.start(t); n.stop(b + 0.05);
    const sub = ctx.createOscillator(); sub.frequency.setValueAtTime(28, t); sub.frequency.exponentialRampToValueAtTime(52, b);
    const sg = ctx.createGain(); sg.gain.setValueAtTime(0.0001, t); sg.gain.exponentialRampToValueAtTime(0.14, b - 0.02); sg.gain.linearRampToValueAtTime(0, b);
    sub.connect(sg); this.out(sg, 0.9, 0.1); sub.start(t); sub.stop(b + 0.05);
    // it goes off
    this.boom(bang, 0.32);
    this.thud(bang, 0.3, 70);
    this.sweep({ at: bang, from: 4200, to: 160, dur: 2.6 * k, peak: 0.075, q: 0.5 });   // the rush of air, falling away
    this.tone(55, { at: bang, gain: 0.16, dur: 4.5 * k, attack: 0.01, wet: 0.9 });
    this.tone(110, { at: bang + 0.02, gain: 0.07, dur: 4 * k, attack: 0.01, wet: 1.1 });
    this.formRest(t, rings, pics);
  }
  formRest(t, rings, pics) {
    this.formSounds(rings[0], this.picsEach?.length ? this.picsEach : [pics]);
    // and the drums come in under the pictures
    this.bedGain.gain.setValueAtTime(0, t);
    this.bedGain.gain.setValueAtTime(0, t + pics);
    this.bedGain.gain.linearRampToValueAtTime(BED, t + pics + 3);
  }
  // the orbits being carved and the pictures landing: only recorded sounds, if they're set (site.sounds); nothing
  // synthesized. Each picture gets its own note, up the scale. Times in seconds from now
  formSounds(ringsAt, picsAt = []) {
    if (!this.ready) return;
    if (ringsAt != null) this.fx('rings', { at: ringsAt });
    picsAt.forEach((at, i) => this.fx('pictures', { at, note: SCALE[i % SCALE.length], gain: 0.85 + 0.15 * (i / Math.max(1, picsAt.length - 1)) }));
  }
  // pan: -1 (left) .. 1 (right), where the film sits on screen
  hover(i, pan = 0) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    if (now - this.lastHover < 0.05) return;
    this.lastHover = now;
    if (this.fx('hover', { pan, note: SCALE[i % SCALE.length] })) return;   // each film its own note
    this.tone(SCALE[i % SCALE.length], { gain: 0.05, dur: 3.2, attack: 0.008, pan });
  }
  setSwell(v) { if (this.ready) this.droneSwell.gain.setTargetAtTime(v, this.ctx.currentTime, 0.8); }
  // move the drone onto another root (in Hz, A = 55), from time `at`, sliding over `glide` seconds; fifth: keep its fifth
  droneTo(root, { at = this.ctx.currentTime, glide = 0.12, fifth = true } = {}) {
    if (!this.droneParts) return;
    for (const p of this.droneParts) {
      p.o.frequency.setTargetAtTime(p.f * root / 55, at, glide / 3);
      if (p.fifth) p.og.gain.setTargetAtTime(fifth ? p.g : 0, at, 0.2);
    }
  }
  head() {
    if (!this.ready || this.fx('head')) return;
    this.tone(110, { gain: 0.07, dur: 4, attack: 0.05 });
    this.tone(164.81, { at: 0.06, gain: 0.04, dur: 4, attack: 0.05 });
  }
  swell(scale = 1) {
    if (!this.ready || this.fx('enter', { gain: scale })) return;
    this.sweep({ from: 160, to: 3400, dur: 1.4, peak: 0.06 * scale, q: 1.1 });
    this.boom(1.25, 0.22 * scale);
  }
  release(scale = 1) {
    if (!this.ready || this.fx('leave', { gain: scale })) return;
    this.sweep({ from: 3000, to: 200, dur: 1.2, peak: 0.04 * scale, q: 1.1 });
  }
  // a short filtered noise "click" — building block for mechanical sounds
  click(at, freq, gain, len = 0.03) {
    const ctx = this.ctx, t = ctx.currentTime + at;
    const src = ctx.createBufferSource(); src.buffer = this.noise;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = 3;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(bp); bp.connect(g); this.out(g, 0.9, 0.25);
    src.start(t, Math.random() * 2); src.stop(t + len + 0.02);
  }
  // hammer back: the real revolver (from the Bawsome Godot project); synth clicks until it loads
  cock() {
    if (!this.ready) return;
    if (this.sample('cock', { gain: 0.32, wet: 0.12 })) return;
    this.click(0.04, 3200, 0.09);
    this.click(0.13, 2100, 0.12, 0.045);
  }
  gunshot() {
    if (!this.ready) return;
    this.sample('shot', { gain: 0.3, wet: 0.12 });
    // the world goes quiet for a beat, then the room tone creeps back
    this.setLayers(false, 0.05);
    setTimeout(() => { if (this.ready) this.setLayers(true, 2.5); }, 1400);
  }
  // a dull wooden impact: low thump + knock body
  thud(at, gain, pitch = 90) {
    const ctx = this.ctx, t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(pitch, t); o.frequency.exponentialRampToValueAtTime(pitch * 0.55, t + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    o.connect(g); this.out(g, 1, 0.35);
    o.start(t); o.stop(t + 0.3);
    const src = ctx.createBufferSource(); src.buffer = this.noise;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = pitch * 4; bp.Q.value = 1.4;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(gain * 0.6, t + 0.003);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    src.connect(bp); bp.connect(ng); this.out(ng, 1, 0.4);
    src.start(t, Math.random() * 2); src.stop(t + 0.15);
  }
  // someone trying the handle on the other side
  rattle() {
    if (!this.ready || this.fx('doorRattle')) return;
    [0, 0.07, 0.12, 0.21, 0.27].forEach((at, i) => this.click(0.05 + at, 2400 + (i % 2) * 900, 0.06 + Math.random() * 0.03, 0.035));
    this.thud(0.1, 0.06, 110);
    this.thud(0.24, 0.05, 105);
  }
  doorBurst() {
    if (!this.ready) return;
    if (this.fx('doorOpen')) { this.glide(this.droneGain.gain, 0.05, 0.08); return; }
    this.click(0, 2800, 0.14, 0.04);                 // latch
    this.thud(0.03, 0.5, 80);                        // door hits the wall
    this.boom(0.03, 0.3);
    this.click(0.09, 1900, 0.07, 0.05);              // it rattles on its hinges
    this.click(0.16, 2300, 0.05, 0.04);
    // the outside rushes in: a gust of air
    this.sweep({ from: 600, to: 3600, dur: 0.5, peak: 0.07, q: 0.6 });
    this.glide(this.droneGain.gain, 0.05, 0.08);
  }
  footsteps(at = 0) {
    if (!this.ready || this.fx('footsteps', { at })) return;
    let t = at;
    [0.28, 0.25, 0.22, 0.2, 0.19].forEach((gap, i) => {
      this.thud(t, 0.16 + i * 0.04, 70 + Math.random() * 12);
      this.click(t + 0.01, 900 + Math.random() * 300, 0.04, 0.05);
      t += gap;
    });
  }
  doorShut() {
    if (!this.ready) return;
    if (!this.fx('doorShut')) {
      this.thud(0, 0.55, 70);
      this.boom(0, 0.38);
      this.click(0.02, 2600, 0.12, 0.04);
    }
    // then nothing — the room tone creeps back
    this.glide(this.droneGain.gain, 0.0, 0.03);
    setTimeout(() => { if (this.ready) this.setLayers(true, 2.5); }, 1500);
  }
  shimmer(pan = 0) {
    if (!this.ready || this.fx('star', { pan })) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(2637, t); o.frequency.exponentialRampToValueAtTime(1760, t + 1.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.006, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
    o.connect(g);
    if (p) { p.pan.setValueAtTime(pan, t); p.pan.linearRampToValueAtTime(-pan * 0.3, t + 1.2); g.connect(p); this.out(p, 0.4, 1); }
    else this.out(g, 0.4, 1);
    o.start(t); o.stop(t + 1.4);
  }
  // hammer back, the cylinder indexes a chamber
  cylinder() {
    if (!this.ready) return;
    this.cock();
    this.click(0.27, 4200, 0.05, 0.02);
    this.click(0.31, 3600, 0.07, 0.025);
  }


  tick() {
    if (!this.ready || this.fx('index')) return;
    this.tone(1318.5, { gain: 0.012, dur: 0.5, attack: 0.004, wet: 0.5 });
  }
  houseDown(on) {
    if (!this.ready) return;
    this.setLayers(!on, on ? 0.8 : 1.5);
  }
  setMuted(m) { this.muted = m; if (this.ready) this.glide(this.master.gain, m ? 0 : MASTER, 0.25); }
  suspend(hidden) { if (this.ctx) (hidden ? this.ctx.suspend() : this.ctx.resume()); }
}
