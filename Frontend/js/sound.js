/**
 * BOI ST#N — Sound
 *
 * Everything is synthesised live with the Web Audio API: no audio files,
 * nothing to download. Three layers:
 *   1. Rain  — the rain you see is the rain you hear. Filtered noise plus
 *              single drops, shaped by the same section moods as the canvas.
 *   2. Pads  — soft warm chords in D minor, one voicing per section,
 *              crossfaded as you move through the page.
 *   3. Touch — organic feedback: felt taps, paper turns, a thumb-piano
 *              (kalimba) note per section, a wax-seal thud on signup.
 *
 * Sound is OFF until the visitor turns it on. The choice is remembered.
 * Browsers only allow audio after a tap/click/key, so nothing ever autoplays.
 */

const STORE_KEY = "boi_sound_on";
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

/* Section moods: rain level/tone/drops, pad chord (MIDI notes), pad brightness, pulse */
const MOODS = {
  home:    { rain: 0.55, tone: 1400, drops: 7,  chord: [50, 53, 57, 60, 64], bright: 900,  pad: 1.0,  pulse: 0 },
  music:   { rain: 0.55, tone: 1500, drops: 9,  chord: [46, 53, 57, 62],     bright: 1100, pad: 1.0,  pulse: 1 },
  gallery: { rain: 0.25, tone: 1000, drops: 2,  chord: [53, 57, 60, 64],     bright: 700,  pad: 0.7,  pulse: 0 },
  videos:  { rain: 0.40, tone: 1200, drops: 4,  chord: [43, 50, 53, 57, 58], bright: 600,  pad: 0.8,  pulse: 0 },
  shows:   { rain: 0.80, tone: 2200, drops: 14, chord: [45, 52, 55, 60],     bright: 1500, pad: 1.0,  pulse: 1 },
  letters: { rain: 0.18, tone: 900,  drops: 1,  chord: [50, 57, 64],         bright: 650,  pad: 0.6,  pulse: 0 },
  about:   { rain: 0.35, tone: 1100, drops: 3,  chord: [46, 53, 57, 60, 62], bright: 1200, pad: 1.15, pulse: 0 },
};
/* D minor pentatonic, one note per section, so moving down the page plays a melody */
const SECTION_NOTE = { home: 62, music: 65, gallery: 67, videos: 69, shows: 72, letters: 74, about: 77 };

const PULSE_HZ = 1.6; // 96 bpm, same beat as the rain on screen

export function createSound({ button, reduceMotion = false } = {}) {
  let ctx = null;
  let master, comp, rainBus, rainFilter, rainGain, padBus, padFilter, padPulse, sfxBus, noiseBuf;
  let on = false;
  let mood = "home";
  let padVoices = null;
  let dropTimer = null;
  let ducked = false;
  let wantsOn = false;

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

    // White noise source shared by rain and paper/tap textures
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // Rain bed
    rainBus = ctx.createGain(); rainBus.gain.value = 1; rainBus.connect(master);
    const rainSrc = ctx.createBufferSource(); rainSrc.buffer = noiseBuf; rainSrc.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 350;
    rainFilter = ctx.createBiquadFilter(); rainFilter.type = "lowpass"; rainFilter.Q.value = 0.3;
    rainGain = ctx.createGain(); rainGain.gain.value = 0;
    rainSrc.connect(hp).connect(rainFilter).connect(rainGain).connect(rainBus);
    rainSrc.start();

    // Pads
    padBus = ctx.createGain(); padBus.gain.value = 1;
    padPulse = ctx.createGain(); padPulse.gain.value = 1;
    padFilter = ctx.createBiquadFilter(); padFilter.type = "lowpass"; padFilter.Q.value = 0.6;
    padBus.connect(padFilter).connect(padPulse).connect(master);
    // Slow drift on the pad brightness so it breathes
    const drift = ctx.createOscillator(); drift.frequency.value = 0.07;
    const driftAmt = ctx.createGain(); driftAmt.gain.value = 180;
    drift.connect(driftAmt).connect(padFilter.frequency); drift.start();
    // Beat pulse (Music, Shows): a gentle tremolo, depth set per mood
    const lfo = ctx.createOscillator(); lfo.frequency.value = PULSE_HZ;
    padPulse.lfoDepth = ctx.createGain(); padPulse.lfoDepth.gain.value = 0;
    lfo.connect(padPulse.lfoDepth).connect(padPulse.gain); lfo.start();

    // One-shots
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
    return true;
  }

  const now = () => ctx.currentTime;
  const glide = (param, value, time = 1.5) => param.setTargetAtTime(value, now(), time / 3);

  function applyMood(name, time = 2.5) {
    const m = MOODS[name] || MOODS.home;
    glide(rainGain.gain, ducked ? 0 : 0.09 * m.rain, time);
    glide(rainFilter.frequency, m.tone, time);
    glide(padFilter.frequency, m.bright, time);
    glide(padPulse.lfoDepth.gain, m.pulse ? 0.18 : 0, time);
    setChord(m, time);
  }

  function setChord(m, time) {
    const old = padVoices;
    const group = ctx.createGain();
    group.gain.value = 0;
    group.connect(padBus);
    const oscs = [];
    m.chord.forEach((n, i) => {
      const f = midi(n);
      [[-6, "triangle", 0.5], [6, "sine", 0.6]].forEach(([cents, type, amp]) => {
        const o = ctx.createOscillator();
        o.type = type; o.frequency.value = f; o.detune.value = cents;
        const g = ctx.createGain(); g.gain.value = amp / m.chord.length;
        o.connect(g).connect(group);
        o.start(now() + i * 0.04);
        oscs.push(o);
      });
    });
    glide(group.gain, ducked ? 0 : 0.11 * m.pad, time);
    padVoices = { group, oscs };
    if (old) {
      glide(old.group.gain, 0, time * 0.8);
      const stopAt = now() + time * 1.6;
      old.oscs.forEach((o) => o.stop(stopAt));
    }
  }

  function scheduleDrops() {
    clearTimeout(dropTimer);
    if (!on) return;
    const m = MOODS[mood] || MOODS.home;
    if (!ducked && Math.random() < m.drops / 20) drop(m);
    dropTimer = setTimeout(scheduleDrops, 50);
  }

  function drop(m) {
    const t = now();
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass";
    bp.frequency.value = 1800 + Math.random() * (m.tone * 1.6); bp.Q.value = 6;
    const g = ctx.createGain();
    const level = 0.05 + Math.random() * 0.07;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03 + Math.random() * 0.05);
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) pan.pan.value = Math.random() * 1.6 - 0.8;
    src.connect(bp).connect(g);
    (pan ? g.connect(pan) : g).connect(rainBus);
    src.start(t, Math.random() * 1.5, 0.1);
  }

  /* ---------- one-shot sounds ---------- */
  function noiseHit({ freq = 2000, q = 1, type = "bandpass", level = 0.1, attack = 0.002, decay = 0.05, when = 0 }) {
    const t = now() + when;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    src.connect(f).connect(g).connect(sfxBus);
    src.start(t, Math.random() * 1.5, attack + decay + 0.05);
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
    // A tine: strong fundamental, a quiet bright overtone, a soft thumb click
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

  const SFX = {
    // Felt-covered wood: a short low knock with a touch of texture
    tap: () => { thump({ from: 210, to: 120, level: 0.16, decay: 0.07 }); noiseHit({ freq: 1600, q: 1.2, level: 0.05, decay: 0.025 }); },
    // Turning a page of a letter
    paper: () => {
      const n = 4 + Math.floor(Math.random() * 2);
      for (let i = 0; i < n; i++) {
        noiseHit({ freq: 2600 + Math.random() * 1800, q: 0.7, level: 0.11 - i * 0.012, attack: 0.012, decay: 0.05, when: i * 0.045 + Math.random() * 0.015 });
      }
      noiseHit({ type: "highpass", freq: 6000, q: 0.5, level: 0.045, attack: 0.03, decay: 0.18 });
    },
    // A footstep for the guide
    step: (when = 0) => { thump({ from: 140, to: 90, level: 0.09, decay: 0.06, when }); noiseHit({ freq: 900, q: 1, level: 0.025, decay: 0.03, when }); },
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

  /* ---------- public controls ---------- */
  function start() {
    if (!ctx && !build()) return;
    if (ctx.state === "suspended") ctx.resume();
    on = true;
    glide(master.gain, 0.85, 1.2);
    applyMood(mood, 3);
    scheduleDrops();
    // Welcome: the home note, its fifth, then the octave
    [62, 69, 74].forEach((n, i) => kalimbaNote(n, { level: 0.12, when: 0.15 + i * 0.16, length: 1.8 }));
  }

  function stop() {
    if (!ctx) return;
    on = false;
    clearTimeout(dropTimer);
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
  if (wantsOn) {
    const resume = () => { if (wantsOn && !on) start(); };
    ["pointerdown", "keydown"].forEach((ev) => addEventListener(ev, resume, { once: true, capture: true }));
  }

  document.addEventListener("visibilitychange", () => {
    if (!ctx || !on) return;
    document.hidden ? ctx.suspend() : ctx.resume();
  });

  render();

  const ready = () => on && ctx && ctx.state === "running";

  return {
    isOn: () => on,
    setMood(name) {
      mood = MOODS[name] ? name : "home";
      if (ready()) applyMood(mood);
    },
    play(name, ...args) { if (ready() && SFX[name]) SFX[name](...args); },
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
