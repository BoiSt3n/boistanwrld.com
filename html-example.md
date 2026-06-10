# HTML Integration Examples (v2.0) - Sound Design System

Below are copy-paste ready HTML markup templates showing how to integrate the 16-sound manager system using data attributes.

---

## 1. Mute Toggle Header Button

Place this inside the `.header-actions-group` in your site header:

```html
<button
  class="sound-toggle-btn"
  id="sound-toggle"
  type="button"
  aria-label="Mute sound effects"
  title="Toggle sound effects"
>
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="speaker-icon">
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
    <!-- Waves hide/fade when .muted is applied -->
    <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07" class="sound-waves"></path>
  </svg>
</button>
```

---

## 2. Interactive Navigation Links

Default delegation automatically handles nav links, but you can explicitly bind custom sweeps on navigation:

```html
<nav class="nav-links">
  <!-- Plays transition-flow on click -->
  <a href="#music" data-sound-click="transition-flow">The Letters</a>
  <a href="#visuals" data-sound-click="transition-flow">Visual Letters</a>
  <a href="#letters" data-sound-click="transition-flow">Letters</a>
</nav>
```

---

## 3. Album & Story Cards (Layer 2 & 3)

Cards play Card Hovers (`hover-shimmer`) on mouseover. Inner controls trigger Signature Swells (`letter-unfold-swell`) on click:

```html
<article class="album-card" data-sound-card="hover-shimmer">
  <div class="album-art">
    <strong>DD</strong>
  </div>
  
  <div>
    <h3>DUTY & DESIRE</h3>
    <p>Afro-soul devotion, wrapped in a late-night groove.</p>
  </div>
  
  <!-- Signature letter unveil plays on click, ducking ambient volume by -2dB -->
  <button 
    class="play-chip" 
    type="button" 
    data-sound-click="letter-unfold-swell"
    data-sound-hover="hover-shimmer"
  >
    Open Letter
  </button>
</article>
```

---

## 4. Mailing List Forms

Connect pen whispers to focuses and seal sounds to submits:

```html
<form class="world-form">
  <label for="fan-email">Signal address</label>
  <div>
    <!-- Plays pen-whisper on focus -->
    <input 
      id="fan-email" 
      type="email" 
      placeholder="you@nightmail.com" 
      data-sound-focus="input-focus-whisper"
      required
    />
    
    <!-- Plays form-submit-seal on submit trigger -->
    <button 
      class="button primary" 
      type="submit"
      data-sound-click="form-submit-seal"
    >
      Request Access
    </button>
  </div>
</form>
```

---

## 5. Streaming Links (Platform strips)

Platform click triggers play `streaming-gateway` chime gates:

```html
<div class="track-platforms" data-track-links="STORM">
  <a 
    href="https://open.spotify.com/..." 
    target="_blank" 
    data-sound-click="streaming-gateway"
    data-sound-hover="hover-shimmer"
  >
    Spotify
  </a>
  
  <a 
    href="https://music.apple.com/..." 
    target="_blank" 
    data-sound-click="streaming-gateway"
    data-sound-hover="hover-shimmer"
  >
    Apple Music
  </a>
</div>
```
