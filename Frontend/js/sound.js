/**
 * BOI ST#N · Sound (Afro Unsaid, Dec 2026)
 *
 * Everything is synthesised live with the Web Audio API: no audio files,
 * nothing to download. Layers:
 *   1. Room   — the rain you see is the rain you hear, plus a faint tape
 *               hiss that matches the grain on screen.
 *   2. Keys   — warm electric-piano (Rhodes-style) chords in D minor, one
 *               voicing per section, with a slow suitcase tremolo. They
 *               re-strike softly every few bars so the bed breathes.
 *   3. Pulse  — a quiet shaker and log drum (Afrobeats) in Music and Shows only.
 *   4. Touch  — sounds tied to what you see: the record sliding out of its
 *               sleeve, the needle drop, colour coming into a photo, the
 *               departures board clacking, a breath under a letter, the dot
 *               portrait gathering, a page turn, a wax seal.
 *
 * Sound is OFF until the visitor turns it on. The choice is remembered.
 * Browsers only allow audio after a tap/click/key, so nothing ever autoplays.
 * Low-end devices and reduced motion get a lighter version.
 */

const STORE_KEY = "boi_sound_on";
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

/* Section moods: rain level/tone/drops, chord (MIDI), keys brightness/level, pulse, crackle */
const MOODS = {
  home:    { rain: 0.55, tone: 1400, drops: 7,  chord: [50, 57, 60, 64, 65], bright: 1400, keys: 1.0,  pulse: 0, crackle: 0 },
  music:   { rain: 0.40, tone: 1500, drops: 5,  chord: [46, 53, 57, 60, 62], bright: 1700, keys: 0.9,  pulse: 1, crackle: 1 },
  gallery: { rain: 0.22, tone: 1000, drops: 2,  chord: [53, 57, 60, 64],     bright: 1100, keys: 0.7,  pulse: 0, crackle: 0 },
  videos:  { rain: 0.40, tone: 1200, drops: 4,  chord: [43, 50, 53, 57, 58], bright: 1000, keys: 0.8,  pulse: 0, crackle: 0 },
  shows:   { rain: 0.65, tone: 2200, drops: 10, chord: [45, 52, 55, 60, 64], bright: 2000, keys: 0.9,  pulse: 1, crackle: 0 },
  letters: { rain: 0.18, tone: 900,  drops: 1,  chord: [50, 57, 62, 65],     bright: 950,  keys: 0.55, pulse: 0, crackle: 0 },
  about:   { rain: 0.32, tone: 1100, drops: 3,  chord: [46, 53, 57, 60, 65], bright: 1500, keys: 1.1,  pulse: 0, crackle: 0 },
};
/* D minor pentatonic, one note per section, so moving down the page plays a melody */
const SECTION_NOTE = { home: 62, music: 65, gallery: 67, videos: 69, shows: 72, letters: 74, about: 77 };
const PENTA = [62, 65, 67, 69, 72, 74, 77, 79, 81];

const BPM = 96;
const BEAT = 60 / BPM;

export function createSound({ button, reduceMotion = false, lite = false } = {}) {
  let ctx = null;
  let master, comp, roomBus, rainFilter, rainGain, hissGain, keysBus, keysFilter, trem, sfxBus, pulseBus, noiseBuf;
  let on = false;
  let mood = "home";
  let chordVoices = null;
  let dropTimer = null, strikeTimer = null, pulseTimer = null;
  let nextBeat = 0, beatIndex = 0;
  let ducked = false;
  let wantsOn = false;
  const lastPlayed = {};

  try { wantsOn = localStorage.getItem(STORE_KEY) === "1"; } catch { /* private mode */ }

  /* ---------- engine ---------- */
  function build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();

    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 3;
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(comp).connect(ctx.destination);
    // ?sounddebug in the URL exposes a level meter for testing
    if (location.search.includes("sounddebug")) {
      const an = ctx.createAnalyser(); an.fftSize = 2048; comp.connect(an);
      const buf = new Float32Array(an.fftSize);
      window.__boiLevel = () => { an.getFloatTimeDomainData(buf); let pk = 0, sq = 0; for (const v of buf) { pk = Math.max(pk, Math.abs(v)); sq += v * v; } return { peak: pk, rms: Math.sqrt(sq / buf.length) }; };
    }

    // Shared white noise
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // Room: rain bed + tape hiss (the sound of the grain)
    roomBus = ctx.createGain(); roomBus.connect(master);
    const rainSrc = ctx.createBufferSource(); rainSrc.buffer = noiseBuf; rainSrc.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 350;
    rainFilter = ctx.createBiquadFilter(); rainFilter.type = "lowpass"; rainFilter.Q.value = 0.3;
    rainGain = ctx.createGain(); rainGain.gain.value = 0;
    rainSrc.connect(hp).connect(rainFilter).connect(rainGain).connect(roomBus);
    rainSrc.start();
    const hissSrc = ctx.createBufferSource(); hissSrc.buffer = noiseBuf; hissSrc.loop = true; hissSrc.playbackRate.value = 0.73;
    const hissBand = ctx.createBiquadFilter(); hissBand.type = "bandpass"; hissBand.frequency.value = 4200; hissBand.Q.value = 0.4;
    hissGain = ctx.createGain(); hissGain.gain.value = 0;
    hissSrc.connect(hissBand).connect(hissGain).connect(roomBus);
    hissSrc.start();

    // Keys: electric-piano chords through a warm filter and a suitcase tremolo
    keysBus = ctx.createGain();
    keysFilter = ctx.createBiquadFilter(); keysFilter.type = "lowpass"; keysFilter.Q.value = 0.5;
    trem = ctx.createGain(); trem.gain.value = 1;
    keysBus.connect(keysFilter).connect(trem).connect(master);
    const tremLfo = ctx.createOscillator(); tremLfo.frequency.value = 4.2;
    const tremAmt = ctx.createGain(); tremAmt.gain.value = 0.08;
    tremLfo.connect(tremAmt).connect(trem.gain); tremLfo.start();
    const drift = ctx.createOscillator(); drift.frequency.value = 0.06;
    const driftAmt = ctx.createGain(); driftAmt.gain.value = 220;
    drift.connect(driftAmt).connect(keysFilter.frequency); drift.start();

    // Pulse (shaker + log drum) and one-shots
    pulseBus = ctx.createGain(); pulseBus.gain.value = 0; pulseBus.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
    return true;
  }

  const now = () => ctx.currentTime;
  const glide = (param, value, time = 1.5) => param.setTargetAtTime(value, now(), time / 3);
  const cur = () => MOODS[mood] || MOODS.home;

  function applyMood(name, time = 2.5) {
    const m = MOODS[name] || MOODS.home;
    glide(rainGain.gain, ducked ? 0 : 0.085 * m.rain, time);
    glide(rainFilter.frequency, m.tone, time);
    glide(hissGain.gain, ducked ? 0 : 0.012, time);
    glide(keysFilter.frequency, m.bright, time);
    glide(pulseBus.gain, ducked || lite || reduceMotion ? 0 : 0.55 * m.pulse, time);
    setChord(m, time);
  }

  /* An electric-piano voice: sine carrier with a sine modulator (a little FM
     bark that fades), a quiet tine overtone, held as a soft bed. */
  function epVoice(f, level, out, { hold = true, when = 0, len = 3 } = {}) {
    const t = now() + when;
    const car = ctx.createOscillator(); car.type = "sine"; car.frequency.value = f;
    const mod = ctx.createOscillator(); mod.type = "sine"; mod.frequency.value = f;
    const modAmt = ctx.createGain();
    modAmt.gain.setValueAtTime(f * 1.4, t);
    modAmt.gain.setTargetAtTime(f * (hold ? 0.18 : 0.05), t, 0.25);
    mod.connect(modAmt).connect(car.frequency);
    const tine = ctx.createOscillator(); tine.type = "sine"; tine.frequency.value = f * 4.01;
    const tineG = ctx.createGain();
    tineG.gain.setValueAtTime(level * 0.12, t);
    tineG.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.01);
    if (hold) g.gain.setTargetAtTime(level * 0.45, t + 0.01, 0.8);
    else g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    car.connect(g).connect(out);
    tine.connect(tineG).connect(out);
    [car, mod].forEach((o) => o.start(t));
    tine.start(t); tine.stop(t + 0.7);
    if (!hold) [car, mod].forEach((o) => o.stop(t + len + 0.1));
    return { oscs: [car, mod], gain: g };
  }

  function setChord(m, time) {
    const old = chordVoices;
    const group = ctx.createGain();
    group.gain.value = 0;
    group.connect(keysBus);
    const voices = m.chord.map((n, i) => epVoice(midi(n), 0.5 / m.chord.length, group, { when: i * 0.03 }));
    glide(group.gain, ducked ? 0 : 0.16 * m.keys, Math.min(time, 1.2));
    chordVoices = { group, voices };
    if (old) {
      glide(old.group.gain, 0, time * 0.8);
      const stopAt = now() + time * 1.6;
      old.voices.forEach((v) => v.oscs.forEach((o) => o.stop(stopAt)));
    }
  }

  // Every couple of bars the keys are played again, softly, a little rolled
  function strike() {
    clearTimeout(strikeTimer);
    if (!on) return;
    if (!ducked) {
      const m = cur();
      m.chord.forEach((n, i) => epVoice(midi(n), 0.045 * m.keys, keysBus, { hold: false, when: i * 0.05 + Math.random() * 0.02, len: 2.6 }));
    }
    strikeTimer = setTimeout(strike, BEAT * 8 * 1000);
  }

  /* ---------- pulse: shaker 16ths and a log drum, scheduled ahead ---------- */
  // Log drum hits (in 16ths over two bars): a simple Afrobeats-leaning figure
  const LOG = new Set([0, 3, 6, 10, 12, 14, 19, 22, 26, 28]);
  function pulseLoop() {
    clearTimeout(pulseTimer);
    if (!on) return;
    const ahead = now() + 0.25;
    const sixteenth = BEAT / 4;
    if (nextBeat < now()) nextBeat = now() + 0.05;
    while (nextBeat < ahead) {
      if (cur().pulse && !ducked && !lite && !reduceMotion) {
        const i = beatIndex % 32;
        const accent = i % 4 === 2 ? 1 : i % 2 ? 0.45 : 0.7;
        shaker(nextBeat, accent);
        if (LOG.has(i)) logDrum(nextBeat, i % 8 === 0 ? 1 : 0.7);
      }
      nextBeat += sixteenth;
      beatIndex++;
    }
    pulseTimer = setTimeout(pulseLoop, 100);
  }
  function shaker(t, accent) {
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 6500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05 * accent, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    src.connect(f).connect(g).connect(pulseBus);
    src.start(t, Math.random() * 1.5, 0.1);
  }
  function logDrum(t, level) {
    const o = ctx.createOscillator(); o.type = "sine";
    o.frequency.setValueAtTime(118, t);
    o.frequency.exponentialRampToValueAtTime(62, t + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.32 * level, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    o.connect(g).connect(pulseBus);
    o.start(t); o.stop(t + 0.45);
  }

  /* ---------- rain drops and vinyl crackle ---------- */
  function scheduleDrops() {
    clearTimeout(dropTimer);
    if (!on) return;
    const m = cur();
    if (!ducked && Math.random() < (lite ? m.drops / 2 : m.drops) / 20) drop(m);
    if (!ducked && m.crackle && Math.random() < 0.35) crackle(0.012 + Math.random() * 0.02);
    dropTimer = setTimeout(scheduleDrops, 50);
  }
  function drop(m) {
    const t = now();
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass";
    bp.frequency.value = 1800 + Math.random() * (m.tone * 1.6); bp.Q.value = 6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.04 + Math.random() * 0.06, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03 + Math.random() * 0.05);
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) pan.pan.value = Math.random() * 1.6 - 0.8;
    src.connect(bp).connect(g);
    (pan ? g.connect(pan) : g).connect(roomBus);
    src.start(t, Math.random() * 1.5, 0.1);
  }
  // A dust pop on a record
  function crackle(level, when = 0) {
    const t = now() + when;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 2500 + Math.random() * 3000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.004 + Math.random() * 0.006);
    src.connect(f).connect(g).connect(roomBus);
    src.start(t, Math.random() * 1.5, 0.02);
  }

  /* ---------- one-shot building blocks ---------- */
  function noiseHit({ freq = 2000, q = 1, type = "bandpass", level = 0.1, attack = 0.002, decay = 0.05, when = 0, out = sfxBus }) {
    const t = now() + when;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 1.5, attack + decay + 0.05);
    return f;
  }
  function sweep({ from, to, dur, level, q = 1.4, when = 0 }) {
    const t = now() + when;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(sfxBus);
    src.start(t, Math.random() * 1.5, dur + 0.05);
  }
  function thump({ from = 180, to = 110, level = 0.22, decay = 0.09, when = 0 }) {
    const t = now() + when;
    const o = ctx.createOscillator(); o.type = "sine";
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + decay * 0.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    o.connect(g).connect(sfxBus);
    o.start(t); o.stop(t + decay + 0.05);
  }
  function kalimbaNote(note, { level = 0.16, when = 0, length = 1.4 } = {}) {
    const t = now() + when;
    const f = midi(note);
    [[1, level, length], [5.4, level * 0.12, length * 0.25], [2, level * 0.18, length * 0.5]].forEach(([mult, lv, len]) => {
      const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = f * mult;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(lv, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(sfxBus);
      o.start(t); o.stop(t + len + 0.05);
    });
    noiseHit({ freq: 3000, q: 0.8, level: 0.025, decay: 0.015, when });
  }
  // A tiny glassy note for the dots
  function glint(note, level, when) {
    const t = now() + when;
    const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = midi(note) * 2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) pan.pan.value = Math.random() * 1.4 - 0.7;
    o.connect(g);
    (pan ? g.connect(pan) : g).connect(sfxBus);
    o.start(t); o.stop(t + 0.4);
  }

  const SFX = {
    // Felt-covered wood: a short low knock with a touch of texture
    tap: () => { thump({ from: 210, to: 120, level: 0.14, decay: 0.07 }); noiseHit({ freq: 1600, q: 1.2, level: 0.045, decay: 0.025 }); },
    // Turning a page of a letter
    paper: () => {
      const n = 4 + Math.floor(Math.random() * 2);
      for (let i = 0; i < n; i++) noiseHit({ freq: 2600 + Math.random() * 1800, q: 0.7, level: 0.1 - i * 0.012, attack: 0.012, decay: 0.05, when: i * 0.045 + Math.random() * 0.015 });
      noiseHit({ type: "highpass", freq: 6000, q: 0.5, level: 0.04, attack: 0.03, decay: 0.18 });
    },
    // A footstep for the guide
    step: (when = 0) => { thump({ from: 140, to: 90, level: 0.09, decay: 0.06, when }); noiseHit({ freq: 900, q: 1, level: 0.025, decay: 0.03, when }); },
    // A record sliding out of its card sleeve
    sleeve: () => { sweep({ from: 380, to: 1400, dur: 0.42, level: 0.07 }); noiseHit({ freq: 5000, type: "highpass", level: 0.015, attack: 0.1, decay: 0.3 }); },
    // Needle drop: a soft thud, then a little run of crackle
    needle: () => {
      thump({ from: 95, to: 55, level: 0.22, decay: 0.16 });
      for (let i = 0; i < 9; i++) crackle(0.03 + Math.random() * 0.03, 0.05 + i * (0.04 + Math.random() * 0.05));
      kalimbaNote(SECTION_NOTE.music, { level: 0.09, when: 0.32, length: 1.6 });
    },
    // Colour coming into a photo: a warm two-note swell
    colour: () => {
      const t = now();
      [69, 76].forEach((n, i) => {
        const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = midi(n);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.028 - i * 0.008, t + 0.45);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
        o.connect(g).connect(sfxBus); o.start(t); o.stop(t + 1.6);
      });
    },
    // The departures board: one clack per letter, in time with the flips
    flaps: (count = 10, startDelay = 0.15, step = 0.045) => {
      const n = Math.min(count, lite ? 12 : 40);
      for (let i = 0; i < n; i++) {
        const when = startDelay + i * step;
        noiseHit({ freq: 3200 + Math.random() * 1400, q: 2.5, level: 0.07, attack: 0.001, decay: 0.012, when });
        noiseHit({ freq: 1200, q: 3, level: 0.03, attack: 0.001, decay: 0.02, when: when + 0.018 });
        if (!reduceMotion) noiseHit({ freq: 2400, q: 2, level: 0.02, attack: 0.001, decay: 0.01, when: when + 0.032 });
      }
    },
    // A breath under a letter as its words surface
    breath: () => {
      const t = now();
      const src = ctx.createBufferSource(); src.buffer = noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 0.9;
      f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(900, t + 1.1);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.035, t + 0.6);
      g.gain.linearRampToValueAtTime(0, t + 1.6);
      src.connect(f).connect(g).connect(sfxBus);
      src.start(t, Math.random() * 0.3, 1.7);
    },
    // The dot portrait: scattered glints that settle into one warm chord
    gather: (dur = 1.6) => {
      const n = reduceMotion ? 0 : lite ? 8 : 22;
      for (let i = 0; i < n; i++) glint(PENTA[Math.floor(Math.random() * PENTA.length)], 0.018 + Math.random() * 0.02, Math.random() * dur * 0.85);
      [50, 57, 62, 65, 69].forEach((note, i) => epVoice(midi(note), 0.035, sfxBus, { hold: false, when: dur * 0.9 + i * 0.04, len: 3 }));
    },
    // A video panel opening
    whoosh: () => sweep({ from: 1800, to: 260, dur: 0.5, level: 0.06, q: 0.8 }),
    // Wax seal pressed onto a letter: low thud, then the chord blooms
    seal: () => {
      thump({ from: 120, to: 55, level: 0.3, decay: 0.22 });
      noiseHit({ freq: 700, q: 0.8, level: 0.06, decay: 0.08 });
      [62, 65, 69, 74].forEach((n, i) => kalimbaNote(n, { level: 0.12, when: 0.12 + i * 0.09, length: 1.8 }));
    },
    // Something didn't go through: two soft falling notes
    decline: () => { kalimbaNote(69, { level: 0.1 }); kalimbaNote(65, { level: 0.08, when: 0.14 }); },
    // Sharing a letter: a small rising figure
    share: () => { kalimbaNote(69, { level: 0.11 }); kalimbaNote(74, { level: 0.11, when: 0.1 }); },
  };
  // Minimum gap between repeats, so scrolling never turns into noise (seconds)
  const GAP = { sleeve: 0.35, colour: 1.2, breath: 2, gather: 5, flaps: 1.5, whoosh: 0.6 };

  /* ---------- public controls ---------- */
  function start() {
    if (!ctx && !build()) return;
    if (ctx.state === "suspended") ctx.resume();
    on = true;
    glide(master.gain, 0.85, 1.2);
    applyMood(mood, 3);
    scheduleDrops();
    nextBeat = now() + 0.1; beatIndex = 0;
    pulseLoop();
    strikeTimer = setTimeout(strike, 3000);
    // Welcome: the home note, its fifth, then the octave
    [62, 69, 74].forEach((n, i) => kalimbaNote(n, { level: 0.12, when: 0.15 + i * 0.16, length: 1.8 }));
  }

  function stop() {
    if (!ctx) return;
    on = false;
    [dropTimer, strikeTimer, pulseTimer].forEach(clearTimeout);
    glide(master.gain, 0, 0.6);
    setTimeout(() => { if (!on && ctx.state === "running") ctx.suspend(); }, 900);
  }

  function setOn(value) {
    wantsOn = value;
    try { localStorage.setItem(STORE_KEY, value ? "1" : "0"); } catch { /* ignore */ }
    value ? start() : stop();
    render();
  }

  function render() {
    if (!button) return;
    button.setAttribute("aria-pressed", String(wantsOn));
    button.setAttribute("aria-label", wantsOn ? "Sound on. Turn sound off" : "Sound off. Turn sound on");
    const label = button.querySelector(".sound-label");
    if (label) label.textContent = wantsOn ? "Sound on" : "Sound off";
  }

  button?.addEventListener("click", (e) => {
    e.stopPropagation();
    setOn(!wantsOn);
  });

  // A visitor who turned sound on last time gets it back on their first tap
  // (browsers won't allow it before a gesture).
  // A phone only allows it when the finger lifts (pointerup), so keep trying until it really runs.
  if (wantsOn) {
    const events = ["pointerdown", "pointerup", "keydown"];
    const done = () => events.forEach((ev) => removeEventListener(ev, resume, true));
    const resume = () => {
      if (!wantsOn || ctx?.state === "running") return done();
      if (!on) start();
      else ctx?.resume();
    };
    events.forEach((ev) => addEventListener(ev, resume, true));
  }

  document.addEventListener("visibilitychange", () => {
    if (!ctx || !on) return;
    document.hidden ? ctx.suspend() : ctx.resume();
  });

  render();

  const ready = () => on && ctx && ctx.state === "running";

  return {
    isOn: () => on,
    /** "Pause motion" pressed after loading: the beat and footsteps follow the new choice. */
    setReduceMotion(value) {
      reduceMotion = value;
      if (ready()) applyMood(mood);
    },
    setMood(name) {
      mood = MOODS[name] ? name : "home";
      if (ready()) applyMood(mood);
    },
    play(name, ...args) {
      if (!ready() || !SFX[name]) return;
      const gap = GAP[name];
      if (gap) {
        if (lastPlayed[name] && now() - lastPlayed[name] < gap) return;
        lastPlayed[name] = now();
      }
      SFX[name](...args);
    },
    note(section) { if (ready()) kalimbaNote(SECTION_NOTE[section] ?? 62, { level: 0.14 }); },
    walk(steps = 4, gap = 0.22) {
      if (!ready() || reduceMotion) return;
      for (let i = 0; i < steps; i++) SFX.step(i * gap);
    },
    // Let a music video speak on its own: fade the bed out, bring it back later
    duck(value) {
      ducked = value;
      if (ready()) applyMood(mood, value ? 0.8 : 2.5);
    },
  };
}
