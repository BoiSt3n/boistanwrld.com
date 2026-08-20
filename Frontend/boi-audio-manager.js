/**
 * BOI ST#N Immersive Sound Design System - Sound Manager v2
 * File: boi-audio-manager.js
 * Version: 2.0.0
 * Author: Antigravity Team
 * Description: Immersive 3-layer audio context manager (Foundation, Section Ambience, and Interactions)
 *              inspired by Kesey Signal, with scroll-based crossfades and dynamic gain ducking.
 */

class BoiAudioManager {
  constructor(configUrl = 'sound-config.json') {
    this.configUrl = configUrl;
    this.config = null;
    this.ctx = null;
    
    // Gain Nodes
    this.masterGain = null;        // Overall volume control
    this.ambientMasterGain = null;  // Master control for all background ambient loops (Layers 1 & 2)
    this.interactionGain = null;    // Master control for interaction triggers (Layer 3)
    this.analyser = null;           // Master Analyser Node
    
    // Buffer Caches
    this.buffers = {};
    
    // User Preference state
    this.muted = localStorage.getItem("boi_sound_muted") === "true";
    this.volume = parseFloat(localStorage.getItem("boi_sound_volume") || "0.8");
    
    // Specs / hardware profile
    this.deviceCategory = 'high';
    this.slowNetwork = false;
    this.isEnabled = true;

    // Layer 1 Nodes (Ambient Foundation)
    this.foundationSource = null;
    this.undertoneSource = null;
    this.breathSource = null;
    
    // Gain nodes for Layer 1 to allow individual sweeps
    this.foundationGain = null;
    this.undertoneGain = null;
    this.breathGain = null;

    // Layer 2 Nodes (Section Ambience)
    this.currentSectionId = 'hero';
    this.activeSectionSource = null;
    this.activeSectionGain = null;
    
    // Active sources track for pool cleaning
    this.activeSources = new Set();

    // Default configuration backup
    this.defaultConfig = {
      "settings": {
        "audioPath": "audio/",
        "lowSpecMute": true,
        "slowNetworkMute": true
      },
      "sounds": {
        "ambient-foundation-loop": { "file": "ambient-foundation-loop.mp3", "volume": 0.08, "specLimit": "low" },
        "melodic-undertone-loop": { "file": "melodic-undertone-loop.mp3", "volume": 0.05, "specLimit": "mid" },
        "silence-breath-texture": { "file": "silence-breath-texture.mp3", "volume": 0.03, "specLimit": "high" },
        "letters-ambience-loop": { "file": "letters-ambience-loop.mp3", "volume": 0.06, "specLimit": "mid" },
        "visual-ambience-loop": { "file": "visual-ambience-loop.mp3", "volume": 0.06, "specLimit": "mid" },
        "live-ambience-loop": { "file": "live-ambience-loop.mp3", "volume": 0.06, "specLimit": "mid" },
        "personal-ambience-loop": { "file": "personal-ambience-loop.mp3", "volume": 0.06, "specLimit": "high" },
        "music-ambience-loop": { "file": "music-ambience-loop.mp3", "volume": 0.06, "specLimit": "mid" },
        "hover-shimmer": { "file": "hover-shimmer.mp3", "volume": 0.12, "specLimit": "mid" },
        "click-confirmation": { "file": "click-confirmation.mp3", "volume": 0.20, "specLimit": "low" },
        "letter-unfold-swell": { "file": "letter-unfold-swell.mp3", "volume": 0.39, "specLimit": "low" },
        "transition-flow": { "file": "transition-flow.mp3", "volume": 0.16, "specLimit": "mid" },
        "input-focus-whisper": { "file": "input-focus-whisper.mp3", "volume": 0.11, "specLimit": "mid" },
        "form-submit-seal": { "file": "form-submit-seal.mp3", "volume": 0.28, "specLimit": "low" },
        "streaming-gateway": { "file": "streaming-gateway.mp3", "volume": 0.22, "specLimit": "low" },
        "gentle-decline": { "file": "gentle-decline.mp3", "volume": 0.14, "specLimit": "low" },
        "letter-focus-ambience": { "file": "letter-focus-ambience.mp3", "volume": 0.06, "specLimit": "mid" },
        "letter-open-rustle": { "file": "letter-open-rustle.mp3", "volume": 0.39, "specLimit": "low" },
        "scroll-through-pages": { "file": "scroll-through-pages.mp3", "volume": 0.08, "specLimit": "mid" },
        "recommended-listening-shimmer": { "file": "recommended-listening-shimmer.mp3", "volume": 0.12, "specLimit": "mid" },
        "emotional-response-tone": { "file": "emotional-response-tone.mp3", "volume": 0.20, "specLimit": "low" },
        "connection-seal": { "file": "connection-seal.mp3", "volume": 0.28, "specLimit": "low" },
        "letter-share": { "file": "letter-share.mp3", "volume": 0.18, "specLimit": "low" }
      }
    };
  }

  /**
   * Initializes specifications, configs, UI controls, and gesture hooks.
   */
  async init() {
    this.detectDeviceProfile();
    await this.loadConfiguration();

    // Check device specs and network capabilities for adaptive degradation
    if (this.config && this.config.settings) {
      const settings = this.config.settings;
      if (settings.lowSpecMute && this.deviceCategory === 'low') {
        console.warn("BoiAudioManager: Low-spec hardware detected. Running in adaptive degraded mode (essential interaction sounds + main ambient loop only).");
      }
      if (settings.slowNetworkMute && this.slowNetwork) {
        console.warn("BoiAudioManager: Slow connection or Data-Saver active. Running in data-saver mode (interaction sounds only, background loops skipped).");
      }
    }

    this.bindControls();

    // Browser interaction unlock gesture hooks (using click/touch/pointer/key events for compatibility)
    const unlockGestures = ['click', 'touchstart', 'touchend', 'mousedown', 'pointerdown', 'keydown'];
    const unlock = () => {
      this.unlockAudioContext();
      unlockGestures.forEach(g => window.removeEventListener(g, unlock));
    };
    unlockGestures.forEach(g => window.addEventListener(g, unlock, { passive: true }));

    // Set up section observers for scrolling ambience layers (Layer 2)
    this.initializeSectionObserver();

    // Set up standard interaction event delegation (Layer 3)
    this.attachDelegatedListeners();

    // Set up scroll listener for dynamic Layer 1 & 2 evolution
    window.addEventListener('scroll', () => {
      this.handleScrollEvolution();
    }, { passive: true });

    console.log("BoiAudioManager: Immersive 3-Layer audio architecture initialized.");
  }

  /**
   * Hardware spec capability detection.
   */
  detectDeviceProfile() {
    if (window.deviceProfile) {
      this.deviceCategory = window.deviceProfile.category || 'high';
      this.slowNetwork = window.deviceProfile.slowNetwork || false;
      return;
    }

    const memory = navigator.deviceMemory || 8;
    const cores = navigator.hardwareConcurrency || 4;
    
    if (memory <= 2 || cores <= 2) {
      this.deviceCategory = 'low';
    } else if (memory <= 4 || cores <= 4) {
      this.deviceCategory = 'mid';
    } else {
      this.deviceCategory = 'high';
    }

    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (connection) {
      if (connection.saveData) this.slowNetwork = true;
      const type = connection.effectiveType;
      if (type === 'slow-2g' || type === '2g' || type === '3g') this.slowNetwork = true;
    }
  }

  /**
   * Loads config json file.
   */
  async loadConfiguration() {
    try {
      const response = await fetch(this.configUrl);
      if (response.ok) {
        this.config = await response.json();
      } else {
        throw new Error();
      }
    } catch (e) {
      console.warn("BoiAudioManager: Configuration fetch failed, loading default local map.");
      this.config = this.defaultConfig;
    }
  }

  /**
   * Unlocks Web Audio Context and initializes gains.
   */
  unlockAudioContext() {
    if (this.ctx) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) {
        console.warn("BoiAudioManager: Browser does not support Web Audio API.");
        this.ctx = null;
        return;
      }

      this.ctx = new AudioContextClass();
      
      // Setup master routing gain nodes
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime);
      
      // Setup master analyser node connected in parallel
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.masterGain.connect(this.analyser);
      this.masterGain.connect(this.ctx.destination);

      // Create filter for Layer 2 intimate focus sweep
      this.ambientFilter = this.ctx.createBiquadFilter();
      this.ambientFilter.type = 'allpass';
      this.ambientFilter.frequency.value = 10;
      this.ambientFilter.connect(this.masterGain);

      this.ambientMasterGain = this.ctx.createGain();
      this.ambientMasterGain.gain.setValueAtTime(1.0, this.ctx.currentTime);
      this.ambientMasterGain.connect(this.ambientFilter);

      this.interactionGain = this.ctx.createGain();
      this.interactionGain.gain.setValueAtTime(1.0, this.ctx.currentTime);
      this.interactionGain.connect(this.masterGain);

      // Force resume context if suspended (crucial for Chrome and Safari)
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(err => console.warn("Failed to resume AudioContext:", err));
      }

      console.log("BoiAudioManager: Web Audio Context active.");
      window.dispatchEvent(new CustomEvent('boi-audio-unlocked'));

      // Start Layer 1: Ambient Foundation
      this.startAmbientFoundation();
      
      // Start Layer 2: Load current section
      this.updateSectionAmbience(this.currentSectionId);

      // Run initial scroll evolution to align volumes with reload scroll position
      setTimeout(() => this.handleScrollEvolution(), 100);
    } catch (e) {
      console.warn("BoiAudioManager: Failed to unlock AudioContext:", e);
      this.ctx = null;
    }
  }

  /**
   * Fetches and decodes audio buffer assets.
   */
  /**
   * Decodes array buffer to AudioBuffer with backward compatibility for older Safari/iOS callbacks
   */
  decodeAudio(arrayBuffer) {
    return new Promise((resolve, reject) => {
      try {
        const promise = this.ctx.decodeAudioData(arrayBuffer, resolve, reject);
        if (promise && typeof promise.then === 'function') {
          promise.then(resolve).catch(reject);
        }
      } catch (err) {
        reject(err);
      }
    });
  }

  async loadBuffer(soundId) {
    if (this.buffers[soundId]) return this.buffers[soundId];
    if (!this.config || !this.config.sounds[soundId]) return null;

    const soundObj = this.config.sounds[soundId];
    const pathPrefix = this.config.settings ? this.config.settings.audioPath : 'audio/';
    
    let fileName = soundObj.file;
    const canPlayOgg = document.createElement('audio').canPlayType('audio/ogg; codecs="vorbis"') !== '';
    const hasOgg = ['connection-seal', 'emotional-response-tone', 'letter-focus-ambience', 'letter-open-rustle', 'letter-share', 'recommended-listening-shimmer', 'scroll-through-pages'].includes(soundId);
    if (canPlayOgg && hasOgg) {
      fileName = fileName.replace('.mp3', '.ogg');
    }
    
    const fileUrl = `${pathPrefix}${fileName}`;

    // Try local load first
    try {
      const response = await fetch(fileUrl);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const arrayBuffer = await response.arrayBuffer();

      if (!this.ctx) return null;
      const audioBuffer = await this.decodeAudio(arrayBuffer);
      this.buffers[soundId] = audioBuffer;
      return audioBuffer;
    } catch (e) {
      console.warn(`BoiAudioManager: Local load failed for ${soundId}, attempting fallback...`, e);
      
      // Fallback path attempt (handles CORS/file:// protocol issues)
      try {
        const fallbackPrefix = (this.config.settings && this.config.settings.fallbackPath) 
          || 'https://raw.githubusercontent.com/BoiSt3n/boistanwrld.com/main/audio/';
        const fallbackUrl = `${fallbackPrefix}${fileName}`;
        
        const response = await fetch(fallbackUrl);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const arrayBuffer = await response.arrayBuffer();
        
        if (!this.ctx) return null;
        const audioBuffer = await this.decodeAudio(arrayBuffer);
        this.buffers[soundId] = audioBuffer;
        return audioBuffer;
      } catch (fallbackError) {
        console.error(`BoiAudioManager: Both local and fallback loads failed for ${soundId}:`, fallbackError);
        return null;
      }
    }
  }

  shouldSkipAmbient() {
    // 1. Respect prefers-reduced-motion: Auto-off ambient loops if enabled
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) return true;

    // 2. Respect prefers-reduced-data: Skip ambient loops on data-saver mode / slow network
    if (this.slowNetwork) return true;

    return false;
  }

  isSpecAllowed(soundId) {
    if (!this.config || !this.config.sounds[soundId]) return true;
    const limit = this.config.sounds[soundId].specLimit;
    if (!limit) return true;

    // Accessibility check: Users with prefers-reduced-motion get simpler/shorter sounds (only low spec limit allowed)
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion && limit !== 'low') return false;

    if (limit === 'high' && this.deviceCategory !== 'high') return false;
    if (limit === 'mid' && this.deviceCategory === 'low') return false;
    return true;
  }

  // -----------------------------------------------------------------------------
  // Layer 1: Ambient Foundation
  // -----------------------------------------------------------------------------
  async startAmbientFoundation() {
    if (this.muted || this.shouldSkipAmbient()) return;

    // 1. Primary Foundation loop (always on mid/high specs)
    if (this.isSpecAllowed('ambient-foundation-loop')) {
      this.playFoundationLoop('ambient-foundation-loop').then(node => {
        if (node) {
          this.foundationSource = node.source;
          this.foundationGain = node.gainNode;
        }
      });
    }

    // 2. Melodic Undertone loop (slow chord progression)
    if (this.isSpecAllowed('melodic-undertone-loop')) {
      setTimeout(() => {
        this.playFoundationLoop('melodic-undertone-loop').then(node => {
          if (node) {
            this.undertoneSource = node.source;
            this.undertoneGain = node.gainNode;
          }
        });
      }, 1500); // Stagger entry for smooth transition
    }

    // 3. Subliminal Silence Breath Texture
    if (this.isSpecAllowed('silence-breath-texture')) {
      setTimeout(() => {
        this.playFoundationLoop('silence-breath-texture').then(node => {
          if (node) {
            this.breathSource = node.source;
            this.breathGain = node.gainNode;
          }
        });
      }, 3000);
    }
  }

  async playFoundationLoop(soundId) {
    const buffer = await this.loadBuffer(soundId);
    if (!buffer) {
      // Fallback: Play using HTML5 Audio element
      return this.playHtmlLoopFallback(soundId);
    }
    if (!this.ctx) return null;

    try {
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const gainNode = this.ctx.createGain();
      const targetVolume = this.config.sounds[soundId].volume;
      
      // Smooth 2-second fade-in
      gainNode.gain.setValueAtTime(0, this.ctx.currentTime);
      gainNode.gain.linearRampToValueAtTime(targetVolume, this.ctx.currentTime + 2.0);

      source.connect(gainNode);
      gainNode.connect(this.ambientMasterGain);
      source.start(0);

      return { source, gainNode };
    } catch (e) {
      console.warn(`BoiAudioManager: Loop failed to start: ${soundId}`, e);
      return null;
    }
  }

  stopAmbientFoundation() {
    const stopSource = (source) => {
      if (source) {
        try { source.stop(); source.disconnect(); } catch (err) {}
      }
    };
    stopSource(this.foundationSource);
    stopSource(this.undertoneSource);
    stopSource(this.breathSource);
    
    this.foundationSource = null;
    this.undertoneSource = null;
    this.breathSource = null;
    this.foundationGain = null;
    this.undertoneGain = null;
    this.breathGain = null;
  }

  // -----------------------------------------------------------------------------
  // Layer 2: Environmental Section-Specific Ambience
  // -----------------------------------------------------------------------------

  initializeSectionObserver() {
    const sections = document.querySelectorAll("section, header, footer");
    
    // Map of section element IDs to audio asset mappings
    this.sectionAudioMap = {
      'hero': null, // Only foundation loop plays at hero header
      'music': 'music-ambience-loop',
      'visuals': 'visual-ambience-loop',
      'about': 'personal-ambience-loop',
      'live': 'live-ambience-loop',
      'letters': 'letters-ambience-loop',
      'journal': 'letters-ambience-loop',
      'world': 'personal-ambience-loop'
    };

    const observerOptions = {
      root: null,
      rootMargin: "0px",
      threshold: 0.25 // Trigger when 25% visible
    };

    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const sectionId = entry.target.id;
          if (sectionId && this.sectionAudioMap[sectionId] !== undefined) {
            this.currentSectionId = sectionId;
            this.updateSectionAmbience(sectionId);
          }
        }
      });
    }, observerOptions);

    sections.forEach(sec => {
      if (sec.id) observer.observe(sec);
    });
  }

  async updateSectionAmbience(sectionId) {
    if (this.muted || this.shouldSkipAmbient()) return;

    const soundId = this.sectionAudioMap[sectionId];
    
    // 1. If section has no ambient sound mapping (e.g. Hero), fade out active loop
    if (!soundId || !this.isSpecAllowed(soundId)) {
      this.fadeActiveSectionSource();
      return;
    }

    // 2. If the loops match, keep it playing
    if (this.activeSectionSource && this.activeSectionSource.soundId === soundId) {
      return;
    }

    // 3. Load buffer
    const buffer = await this.loadBuffer(soundId);
    if (!buffer) {
      // Fallback: Play using HTML5 Audio element
      this.fadeActiveSectionSource();
      const node = this.playHtmlLoopFallback(soundId);
      if (node) {
        node.source.soundId = soundId;
        this.activeSectionSource = node.source;
        this.activeSectionGain = node.gainNode;
      }
      return;
    }

    if (!this.ctx || this.muted) return;

    // 4. Crossfade: fade out the previous loop
    this.fadeActiveSectionSource();

    try {
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.soundId = soundId;

      const gainNode = this.ctx.createGain();
      const targetVolume = this.config.sounds[soundId].volume;

      // Dynamic crossfade (2.0s for low-spec, 1.0s for others)
      const fadeTime = this.deviceCategory === 'low' ? 2.0 : 1.0;
      gainNode.gain.setValueAtTime(0, this.ctx.currentTime);
      gainNode.gain.linearRampToValueAtTime(targetVolume, this.ctx.currentTime + fadeTime);

      source.connect(gainNode);
      gainNode.connect(this.ambientMasterGain);
      source.start(0);

      this.activeSectionSource = source;
      this.activeSectionGain = gainNode;
    } catch (e) {
      console.warn(`BoiAudioManager: Failed to crossfade section loop: ${soundId}`, e);
    }
  }

  fadeActiveSectionSource() {
    if (!this.activeSectionSource || !this.activeSectionGain) return;
    
    try {
      // Dynamic crossfade (2.0s for low-spec, 1.0s for others)
      const fadeTime = this.deviceCategory === 'low' ? 2.0 : 1.0;
      const source = this.activeSectionSource;
      const gainNode = this.activeSectionGain;

      if (this.ctx && !source.isHtmlFallback) {
        gainNode.gain.setValueAtTime(gainNode.gain.value, this.ctx.currentTime);
        gainNode.gain.linearRampToValueAtTime(0, this.ctx.currentTime + fadeTime);
      } else {
        // HTML5 fallback: fade volume directly
        gainNode.gain.linearRampToValueAtTime(0);
      }

      this.activeSectionSource = null;
      this.activeSectionGain = null;

      setTimeout(() => {
        try { source.stop(); if (source.disconnect) source.disconnect(); } catch (err) {}
      }, fadeTime * 1000 + 50);
    } catch (e) {
      if (this.activeSectionSource) {
        try { this.activeSectionSource.stop(); } catch (err) {}
      }
      this.activeSectionSource = null;
      this.activeSectionGain = null;
    }
  }

  // -----------------------------------------------------------------------------
  // Layer 3: Interactive Trigger Sounds & Gain Ducking
  // -----------------------------------------------------------------------------

  // Dynamic wrapper matching the requested duckAmbient method name
  duckAmbient(dbAmount, durationMs) {
    this.duckAmbientLayers(dbAmount, durationMs);
  }

  async play(soundId, playbackRateOrOptions = 1.0) {
    if (!this.isEnabled || this.muted) return;

    let playbackRate = 1.0;
    if (typeof playbackRateOrOptions === 'number') {
      playbackRate = playbackRateOrOptions;
    } else if (typeof playbackRateOrOptions === 'object' && playbackRateOrOptions !== null) {
      playbackRate = playbackRateOrOptions.playbackRate || 1.0;
    }

    // Map legacy/deprecated sound IDs to new equivalents
    if (soundId === "card-hover-flutter") {
      soundId = "hover-shimmer";
    } else if (soundId === "subscribe-success-chime") {
      soundId = "connection-seal";
    }

    if (!this.isSpecAllowed(soundId)) return;

    // Accessibility check: skips atmospheric transitions under reduced motion
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion && (soundId === 'transition-flow')) {
      return;
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      try { await this.ctx.resume(); } catch (err) {}
    }

    const soundObj = this.config ? this.config.sounds[soundId] : null;
    const baseVolume = soundObj ? soundObj.volume : 0.5;

    this.logAnalyticsPlay(soundId);

    // Duck background loops during major swells
    if (soundId === 'letter-unfold-swell' || soundId === 'letter-open-rustle' || soundId === 'connection-seal' || soundId === 'form-submit-seal') {
      this.duckAmbientLayers(-3.0, 1000); // Duck ambient loops by -3dB, recovering after 1 second
    }

    if (this.ctx) {
      let buffer = this.buffers[soundId];
      if (!buffer) {
        buffer = await this.loadBuffer(soundId);
      }
      
      if (buffer) {
        try {
          const source = this.ctx.createBufferSource();
          source.buffer = buffer;
          
          if (playbackRate !== 1.0) {
            source.playbackRate.setValueAtTime(playbackRate, this.ctx.currentTime);
          }

          const gainNode = this.ctx.createGain();
          gainNode.gain.setValueAtTime(baseVolume, this.ctx.currentTime);

          source.connect(gainNode);
          gainNode.connect(this.interactionGain);

          this.activeSources.add(source);
          source.onended = () => this.activeSources.delete(source);

          source.start(0);
          return;
        } catch (err) {
          console.warn(`BoiAudioManager: Playback failed, falling back: ${soundId}`, err);
        }
      }
    }

    // HTML5 fallback for offline / CORS restrictions
    this.playHtmlFallback(soundId, baseVolume);
  }

  playHtmlFallback(soundId, baseVolume) {
    try {
      const soundObj = this.config ? this.config.sounds[soundId] : null;
      if (!soundObj) return;
      const pathPrefix = this.config.settings ? this.config.settings.audioPath : 'audio/';
      const fileUrl = `${pathPrefix}${soundObj.file}`;

      const audio = new Audio(fileUrl);
      audio.volume = baseVolume * this.volume;
      audio.play().catch(() => {});
    } catch (e) {}
  }

  playHtmlLoopFallback(soundId) {
    try {
      const soundObj = this.config ? this.config.sounds[soundId] : null;
      if (!soundObj) return null;
      const pathPrefix = this.config.settings ? this.config.settings.audioPath : 'audio/';
      const fileUrl = `${pathPrefix}${soundObj.file}`;

      const audio = new Audio(fileUrl);
      audio.loop = true;
      audio.volume = soundObj.volume * this.volume;
      audio.play().catch(() => {});

      // Return mock Web Audio nodes to let manager volume controls and stops work
      return {
        source: {
          stop: () => { try { audio.pause(); } catch (e) {} },
          disconnect: () => {},
          isHtmlFallback: true
        },
        gainNode: {
          gain: {
            setValueAtTime: (val) => { audio.volume = val * this.volume; },
            linearRampToValueAtTime: (val) => { audio.volume = val * this.volume; },
            setTargetAtTime: (val) => { audio.volume = val * this.volume; },
            value: soundObj.volume
          }
        }
      };
    } catch (e) {
      console.warn(`BoiAudioManager: HTML5 loop fallback failed for ${soundId}`, e);
      return null;
    }
  }

  /**
   * Ducking logic. Modifies ambientMasterGain smoothly.
   * @param {number} dbAmount - Ducking level in decibels (e.g., -2.0)
   * @param {number} durationMs - How long before volume recovers
   */
  duckAmbientLayers(dbAmount, durationMs) {
    if (!this.ctx || !this.ambientMasterGain || this.muted) return;
    try {
      if (this.duckTimer) {
        clearTimeout(this.duckTimer);
        this.duckTimer = null;
      }
      const linearDuckedRatio = Math.pow(10, dbAmount / 20); // convert dB to linear gain (e.g. -2dB ~ 0.79)
      const now = this.ctx.currentTime;
      
      this.ambientMasterGain.gain.cancelScheduledValues(now);
      this.ambientMasterGain.gain.setValueAtTime(this.ambientMasterGain.gain.value, now);
      this.ambientMasterGain.gain.linearRampToValueAtTime(linearDuckedRatio, now + 0.15);

      const recoveryTime = now + (durationMs / 1000);
      this.ambientMasterGain.gain.setValueAtTime(linearDuckedRatio, Math.max(now + 0.15, recoveryTime - 0.20));
      this.ambientMasterGain.gain.linearRampToValueAtTime(1.0, recoveryTime);

      this.duckTimer = setTimeout(() => {
        if (this.ctx && this.ambientMasterGain && !this.muted) {
          try {
            const currentNow = this.ctx.currentTime;
            this.ambientMasterGain.gain.cancelScheduledValues(currentNow);
            this.ambientMasterGain.gain.linearRampToValueAtTime(1.0, currentNow + 0.1);
          } catch (e) {}
        }
      }, durationMs + 100);
    } catch (e) {
      console.warn("BoiAudioManager: Gain ducking sweep failed", e);
    }
  }

  setLayerVolume(layerName, dbChange = 0, durationSec = 1.0) {
    if (!this.ctx) return;
    let gainNode = null;
    let baseVol = 1.0;
    if (layerName === 'foundation') {
      gainNode = this.foundationGain;
      baseVol = this.config.sounds['ambient-foundation-loop'].volume;
    } else if (layerName === 'undertone') {
      gainNode = this.undertoneGain;
      baseVol = this.config.sounds['melodic-undertone-loop'].volume;
    } else if (layerName === 'breath') {
      gainNode = this.breathGain;
      baseVol = this.config.sounds['silence-breath-texture'].volume;
    } else if (layerName === 'ambientMaster') {
      gainNode = this.ambientMasterGain;
      baseVol = 1.0;
    }
    
    if (!gainNode) return;
    try {
      const now = this.ctx.currentTime;
      const targetVal = baseVol * Math.pow(10, dbChange / 20);
      gainNode.gain.setValueAtTime(gainNode.gain.value, now);
      gainNode.gain.linearRampToValueAtTime(targetVal, now + durationSec);
    } catch (e) {}
  }

  handleScrollEvolution() {
    if (!this.ctx || this.muted || this.shouldSkipAmbient()) return;

    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    if (docHeight <= 0) return;

    const scrollPercent = Math.max(0, Math.min(1.0, window.scrollY / docHeight));
    const now = this.ctx.currentTime;

    // 1. Primary Foundation Loop remains at target volume.
    // 2. Melodic Undertone: fades in from 0% scroll to 25% scroll.
    if (this.undertoneGain) {
      const targetMax = this.config.sounds['melodic-undertone-loop'].volume;
      let targetVolume = 0;
      if (scrollPercent >= 0.25) {
        targetVolume = targetMax;
      } else {
        targetVolume = targetMax * (scrollPercent / 0.25);
      }
      this.undertoneGain.gain.setTargetAtTime(targetVolume, now, 0.2);
    }

    // 3. Silence Breath Texture: fades in from 50% scroll to 75% scroll.
    if (this.breathGain) {
      const targetMax = this.config.sounds['silence-breath-texture'].volume;
      let targetVolume = 0;
      if (scrollPercent >= 0.75) {
        targetVolume = targetMax;
      } else if (scrollPercent >= 0.50) {
        targetVolume = targetMax * ((scrollPercent - 0.50) / 0.25);
      }
      this.breathGain.gain.setTargetAtTime(targetVolume, now, 0.2);
    }

    // 4. Subtle master crescendo at page bottom (>= 90% scroll).
    if (this.ambientMasterGain) {
      let masterTarget = 1.0;
      if (scrollPercent >= 0.90) {
        masterTarget = 1.2; // ~ +1.5dB swell
      }
      this.ambientMasterGain.gain.setTargetAtTime(masterTarget, now, 0.3);
    }
  }

  setIntimateFilter() {
    if (!this.ctx || !this.ambientFilter) return;
    try {
      this.ambientFilter.type = 'highpass';
      this.ambientFilter.frequency.setValueAtTime(this.ambientFilter.frequency.value, this.ctx.currentTime);
      this.ambientFilter.frequency.linearRampToValueAtTime(380, this.ctx.currentTime + 0.4);
    } catch (e) {}
  }

  restoreIntimateFilter() {
    if (!this.ctx || !this.ambientFilter) return;
    try {
      this.ambientFilter.frequency.setValueAtTime(this.ambientFilter.frequency.value, this.ctx.currentTime);
      this.ambientFilter.frequency.linearRampToValueAtTime(10, this.ctx.currentTime + 0.4);
      setTimeout(() => {
        try {
          if (this.ambientFilter) this.ambientFilter.type = 'allpass';
        } catch (err) {}
      }, 450);
    } catch (e) {}
  }

  // -----------------------------------------------------------------------------
  // Mute, Volume, Controls, and Event Delegations
  // -----------------------------------------------------------------------------

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem("boi_sound_muted", String(this.muted));

    if (!this.ctx) {
      // If context is not unlocked yet, force-unlock it now (since this toggle click is a user gesture)
      this.unlockAudioContext();
    } else {
      if (this.masterGain) {
        this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.08);
      }

      if (this.muted) {
        this.stopAmbientFoundation();
        this.fadeActiveSectionSource();
      } else {
        this.startAmbientFoundation();
        this.updateSectionAmbience(this.currentSectionId);
      }
    }

    const toggleBtn = document.getElementById("sound-toggle");
    if (toggleBtn) {
      toggleBtn.classList.toggle("muted", this.muted);
      toggleBtn.setAttribute("aria-label", this.muted ? "Unmute sound effects" : "Mute sound effects");
    }

    this.logAnalyticsToggle();

    if (!this.muted) {
      setTimeout(() => this.play("click-confirmation"), 80);
    }
  }

  setVolume(value) {
    this.volume = Math.max(0.0, Math.min(1.0, value));
    localStorage.setItem("boi_sound_volume", String(this.volume));

    if (!this.muted && this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
  }

  bindControls() {
    const toggleBtn = document.getElementById("sound-toggle");
    if (toggleBtn) {
      toggleBtn.classList.toggle("muted", this.muted);
      toggleBtn.setAttribute("aria-label", this.muted ? "Unmute sound effects" : "Mute sound effects");
      toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleMute();
      });
    }

    const slider = document.getElementById("sound-volume-slider");
    if (slider) {
      slider.value = this.volume;
      slider.addEventListener('input', (e) => {
        this.setVolume(parseFloat(e.target.value));
      });
    }
  }

  attachDelegatedListeners() {
    // 1. Mouseover (Hover delegation simulating mouseenter with relatedTarget check to prevent spam)
    document.addEventListener("mouseover", (e) => {
      if (!this.isEnabled || this.muted) return;
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;

      // Card hover check
      const card = target.closest(".album-card, .visual-tile, .myth-panel, .event-card, .journal-card, .embed-card, [data-sound-card]");
      if (card) {
        const fromOutside = !e.relatedTarget || !card.contains(e.relatedTarget);
        if (fromOutside) {
          const sound = card.getAttribute("data-sound-card");
          this.play(sound || "hover-shimmer");
        }
      }

      // Explicit hover node check
      const hoverNode = target.closest("[data-sound-hover]");
      if (hoverNode) {
        const fromOutside = !e.relatedTarget || !hoverNode.contains(e.relatedTarget);
        if (fromOutside) {
          this.play(hoverNode.getAttribute("data-sound-hover"));
        }
      }

      // General interactive element check
      const isInteractive = target.closest("a, button, .play-chip, #sound-toggle, [role='button']");
      if (isInteractive) {
        if (isInteractive.closest("#sound-toggle")) return;
        const fromOutside = !e.relatedTarget || !isInteractive.contains(e.relatedTarget);
        if (fromOutside) {
          this.play("hover-shimmer");
        }
      }
    });

    // 2. Focus (Apply dynamic highpass focus filter)
    document.addEventListener("focus", (e) => {
      if (!this.isEnabled || this.muted) return;
      const target = e.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
        const sound = target.getAttribute("data-sound-focus");
        this.play(sound || "input-focus-whisper");
        this.setIntimateFilter();
      }
    }, true);

    // 2.1 Blur (Restore focus filter)
    document.addEventListener("blur", (e) => {
      if (!this.isEnabled || this.muted) return;
      const target = e.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
        this.restoreIntimateFilter();
      }
    }, true);

    // 3. Click
    document.addEventListener("click", (e) => {
      if (!this.isEnabled || this.muted) return;
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;

      const clickNode = target.closest("[data-sound-click]");
      if (clickNode) {
        this.play(clickNode.getAttribute("data-sound-click"));
        return;
      }

      if (target.closest("#sound-toggle")) return;

      const isStreaming = target.closest("[data-track-links], [data-platform-list='streaming'], [data-platform-list='hero'], [data-platform-list='footer-streaming']");
      if (isStreaming && target.closest("a")) {
        this.play("streaming-gateway");
        this.setLayerVolume('ambientMaster', -4.0, 0.5); // Duck master by -4dB
        return;
      }

      const isVideo = target.closest(".video-play-btn, .visual-tile, [data-media-slot] iframe, .play-chip");
      if (isVideo) {
        this.play("letter-unfold-swell");
        return;
      }

      if (target.classList.contains("journal-read-btn")) {
        const isOpen = target.textContent.trim().toLowerCase().includes("open");
        this.play(isOpen ? "letter-unfold-swell" : "click-confirmation");
        
        // Swell foundation loop (+2dB) when letter is opened, restore on close
        if (isOpen) {
          this.setLayerVolume('foundation', 2.0, 1.5);
        } else {
          this.setLayerVolume('foundation', 0.0, 1.0);
        }
        return;
      }

      if (target.closest(".nav-links a, .brand-mark, .scroll-signal, .site-footer a")) {
        this.play("transition-flow");
        return;
      }

      if (target.closest("#letter-prev, #letter-next, #letter-random")) {
        this.play("letter-unfold-swell");
        return;
      }

      if (target.closest("button, a, .letter-util-btn, [role='button']")) {
        this.play("click-confirmation");
      }
    }, true);
  }

  // -----------------------------------------------------------------------------
  // Analytics
  // -----------------------------------------------------------------------------

  logAnalyticsPlay(soundId) {
    if (typeof window.trackBoiEvent === 'function') {
      window.trackBoiEvent({
        type: "SOUND_PLAY",
        soundId: soundId,
        deviceCategory: this.deviceCategory,
        timestamp: Date.now()
      });
    }
  }

  logAnalyticsToggle() {
    if (typeof window.trackBoiEvent === 'function') {
      window.trackBoiEvent('audio_toggled', {
        state: this.muted ? 'off' : 'on'
      });
    }
  }

  getByteFrequencyData() {
    if (!this.ctx || !this.analyser || this.muted) return null;
    const dataArray = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(dataArray);
    return dataArray;
  }

  playOscillatorTone(pitch = 440, durationMs = 150) {
    if (!this.ctx || this.muted) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      
      osc.type = 'sine';
      osc.frequency.setValueAtTime(pitch, this.ctx.currentTime);
      
      // Make it sound warm & round (bell/stinger tone)
      gain.gain.setValueAtTime(0, this.ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.12, this.ctx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + durationMs / 1000);
      
      osc.connect(gain);
      gain.connect(this.masterGain);
      
      osc.start();
      osc.stop(this.ctx.currentTime + durationMs / 1000);
    } catch (e) {
      console.warn("BoiAudioManager: Oscillator play failed:", e);
    }
  }
}

// Instantiate and bind to global context
window.BoiAudioManager = BoiAudioManager;
window.boiAudioManager = new BoiAudioManager();

if (document.readyState === "complete" || document.readyState === "interactive") {
  window.boiAudioManager.init();
} else {
  document.addEventListener("DOMContentLoaded", () => window.boiAudioManager.init());
}

