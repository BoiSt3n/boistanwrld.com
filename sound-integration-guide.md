# Sound Design System - Integration Guide (v2.0)

This guide documents the implementation of the **3-Layer Immersive Sound Design System** for BOI ST#N's official website ([boistn.world](https://boistn.world)). 

This architecture is modeled after the continuous, multi-layered atmospheric immersion of *Kesey Signal*, adapted for a warm, soulful Afrobeat aesthetic.

---

## 📁 System Deliverables

Ensure the following files are located in your project root:
- `/audio/` - Directory containing 16 synthesized `.mp3` files.
- [boi-audio-manager.js](file:///c:/Users/HP/Documents/Codex/2026-05-22/md-boi-st-n-official-website/boi-audio-manager.js) - Standalone vanilla JS audio engine.
- [sound-config.json](file:///c:/Users/HP/Documents/Codex/2026-05-22/md-boi-st-n-official-website/sound-config.json) - Configuration file containing volume levels, spec categories, and loop metadata.
- [html-example.md](file:///c:/Users/HP/Documents/Codex/2026-05-22/md-boi-st-n-official-website/html-example.md) - Markup template examples showing data attributes.

---

## 🎛️ The 3-Layer Audio Architecture

### Layer 1: Ambient Foundation (Always-Present)
Establishes the constant auditory presence. Three loops run concurrently in sync:
1. `ambient-foundation-loop.mp3` (-22dB) - Deep pad + analog vinyl crackle.
2. `melodic-undertone-loop.mp3` (-26dB) - Dreamy piano chord sweeps.
3. `silence-breath-texture.mp3` (-30dB) - High-frequency breathing wind room-tone.

### Layer 2: Environmental Section Ambience (Scroll-Triggered)
As the visitor descends, an `IntersectionObserver` automatically tracks sections and crossfades section-specific environmental layers (1-second crossfades):
- **Hero Header (`#hero`):** Bypasses Layer 2 (foundation loops only).
- **Letters/Journal (`#letters`, `#journal`):** Fades in `letters-ambience-loop.mp3` (paper folds & write scratches).
- **Visuals (`#visuals`):** Fades in `visual-ambience-loop.mp3` (cinematic sweeps).
- **Shows (`#live`):** Fades in `live-ambience-loop.mp3` (distant crowd murmur & 60BPM thump).
- **Music (`#music`):** Fades in `music-ambience-loop.mp3` (warm sub G2 hum).
- **About/Mailing List (`#about`, `#world`):** Fades in `personal-ambience-loop.mp3` (bedroom studio tape hiss).

### Layer 3: Interactive Sounds (Action Feedback)
Real-time micro-feedback overlays triggered on user clicks and hovers:
- **Hover Button:** Plays `hover-shimmer.mp3` (-18dB).
- **Click Button:** Plays `click-confirmation.mp3` (-14dB).
- **Focus Input:** Plays `input-focus-whisper.mp3` (-19dB).
- **Mailing List Submit:** Plays `form-submit-seal.mp3` (-12dB).
- **Platform Click:** Plays `streaming-gateway.mp3` (-13dB).

---

## 🔊 Dynamic Volume Ducking

To maintain clarity and highlight major narrative events, playing signature interaction sounds automatically ducks the Layer 1 & 2 background ambient master node:
- **Triggering `letter-unfold-swell` (Letter open click)** or **mailing list success chimes** ducks ambient layers by **-2dB** over 150ms.
- Volume automatically sweeps back up to 1.0 (recovers) over 200ms after a 1.0-second delay.

---

## 🔌 DOM Integration (Data Attributes)

The Sound Manager uses document-level **Event Delegation**. Any element matching interactive rules will play default sounds, but you can explicitly map custom files using data attributes:

| HTML Attribute | Event | Default Playback |
|---|---|---|
| `data-sound-hover` | `mouseover` | `hover-shimmer` |
| `data-sound-click` | `click` | `click-confirmation` |
| `data-sound-card` | `mouseover` | `hover-shimmer` |
| `data-sound-focus` | `focus` | `input-focus-whisper` |

### Example Markup
```html
<!-- Explicit trigger mapping -->
<button 
  data-sound-click="letter-unfold-swell" 
  data-sound-hover="hover-shimmer"
>
  Open Secret Letter
</button>

<!-- Focus triggers -->
<input 
  type="email" 
  data-sound-focus="input-focus-whisper" 
  placeholder="enter address..."
/>
```

---

## 📱 Browser Autoplay & iOS Compliance

Browsers block the initialization of Web Audio `AudioContexts` until the user performs an explicit gesture on the page. 
- The `BoiAudioManager` automatically binds to pointer taps, keyboard entry, and scroll actions.
- The context is unlocked seamlessly during the user's first natural interaction.
- The 3-layer loops fade in over 2 seconds once unlocked.

---

## ⚙️ Programmatic API Hooks

You can call the Sound Manager directly inside your application scripts:

### Play a Sound
```javascript
if (window.boiAudioManager) {
  window.boiAudioManager.play("letter-unfold-swell");
}
```

### Toggle Mute State
```javascript
if (window.boiAudioManager) {
  window.boiAudioManager.toggleMute();
}
```

### Update Volume
```javascript
if (window.boiAudioManager) {
  window.boiAudioManager.setVolume(0.5); // Range 0.0 to 1.0
}
```

---

## 📊 Analytics Integration

The Sound Manager includes tracking triggers that hook directly into the global `trackBoiEvent` function, logging details about sound plays and mute toggles:

### Sound Play Log Payload
```javascript
{
  type: "SOUND_PLAY",
  soundId: "letter-unfold-swell",
  deviceCategory: "high", // 'low', 'mid', 'high'
  timestamp: 1718042400000
}
```
