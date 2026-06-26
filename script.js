/* ==========================================================================
   DEVICE CAPABILITY & NETWORK STATE DETECTION (ADAPTIVE EXPERIENCE SYSTEM)
   ========================================================================== */
function detectDeviceCapabilities() {
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
  
  let isLowConnection = false;
  let isDataSaver = false;
  
  if (connection) {
    if (connection.saveData) isDataSaver = true;
    const slowConnections = ["slow-2g", "2g", "3g"];
    if (slowConnections.includes(connection.effectiveType)) {
      isLowConnection = true;
    }
  }
  
  const memory = navigator.deviceMemory || 8;
  const cores = navigator.hardwareConcurrency || 8;
  
  // Low Spec Criteria
  if (prefersReducedMotion || isDataSaver || memory <= 2 || cores <= 2) {
    return { category: 'low', isTouch: isTouchDevice, slowNetwork: isLowConnection };
  }
  // Mid Spec Criteria
  if (isLowConnection || memory <= 4 || cores <= 4 || isTouchDevice) {
    return { category: 'mid', isTouch: isTouchDevice, slowNetwork: isLowConnection };
  }
  // High Spec Criteria
  return { category: 'high', isTouch: isTouchDevice, slowNetwork: isLowConnection };
}

const deviceProfile = detectDeviceCapabilities();
document.body.classList.add(`device-${deviceProfile.category}`);
if (deviceProfile.isTouch) {
  document.body.classList.add('device-touch');
}

const phrases = [
  "For the things we feel but don't know how to say.",
  "Every song is a letter to someone.",
  "Dear somebody, this one is yours.",
  "Soft soul. Warm truth.",
  "Not just songs. Letters in melody.",
];


const defaultPlatformLinks = [
  {
    id: "instagram",
    label: "Instagram",
    category: "social",
    url: "https://www.instagram.com/lettersfromboistn",
    accent: "#e4405f",
  },
  {
    id: "tiktok",
    label: "TikTok",
    category: "social",
    url: "https://www.tiktok.com/@lettersfromboistn",
    accent: "#69c9d0",
  },
  {
    id: "x",
    label: "X (Twitter)",
    category: "social",
    url: "https://x.com/letterfroboistn",
    accent: "#f5f7fb",
  },
  {
    id: "linktree",
    label: "Linktree",
    category: "social",
    url: "https://linktr.ee/lettersfromboi_stn",
    accent: "#39e09b",
  },
  {
    id: "facebook",
    label: "Facebook",
    category: "social",
    url: "https://www.facebook.com/lettersfromboistn",
    accent: "#1877f2",
  },
  {
    id: "youtube",
    label: "YouTube",
    category: "social",
    url: "https://www.youtube.com/@lettersfromboistn",
    accent: "#ff4b3e",
  },
  {
    id: "spotify",
    label: "Spotify",
    category: "streaming",
    url: "https://open.spotify.com/artist/65RvO7oWFGwEVzHTJmcHeg?si=NSG99s0yR124UTjwj5CrNw",
    accent: "#1db954",
  },
  {
    id: "apple-music",
    label: "Apple Music",
    category: "streaming",
    url: "https://music.apple.com/ng/artist/boi-st-n/1854379719",
    accent: "#fa586a",
  },
  {
    id: "youtube-music",
    label: "YouTube Music",
    category: "streaming",
    url: "https://music.youtube.com/",
    accent: "#ff0033",
  },
  {
    id: "soundcloud",
    label: "SoundCloud",
    category: "streaming",
    url: "https://soundcloud.com/",
    accent: "#ff7700",
  },
  {
    id: "deezer",
    label: "Deezer",
    category: "streaming",
    url: "https://www.deezer.com/",
    accent: "#a238ff",
  },
  {
    id: "tidal",
    label: "Tidal",
    category: "streaming",
    url: "https://tidal.com/",
    accent: "#f5f7fb",
  },
];

const platformLinks = Array.isArray(window.BOI_PLATFORM_LINKS)
  ? window.BOI_PLATFORM_LINKS
  : defaultPlatformLinks;

function trackBoiEvent(payload) {
  const API_BASE_URL = window.BOI_API_BASE_URL || "http://localhost:4000";
  const body = JSON.stringify({
    path: window.location.pathname,
    referrer: document.referrer || undefined,
    ...payload,
  });

  if (navigator.sendBeacon) {
    navigator.sendBeacon(`${API_BASE_URL}/api/analytics/event`, body);
    return;
  }

  fetch(`${API_BASE_URL}/api/analytics/event`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => undefined);
}

const platformIconPaths = {
  instagram:
    '<path d="M7.7 2h8.6A5.7 5.7 0 0 1 22 7.7v8.6a5.7 5.7 0 0 1-5.7 5.7H7.7A5.7 5.7 0 0 1 2 16.3V7.7A5.7 5.7 0 0 1 7.7 2Zm0 2A3.7 3.7 0 0 0 4 7.7v8.6A3.7 3.7 0 0 0 7.7 20h8.6a3.7 3.7 0 0 0 3.7-3.7V7.7A3.7 3.7 0 0 0 16.3 4H7.7Zm9.1 2.2a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2ZM12 7.2a4.8 4.8 0 1 1 0 9.6 4.8 4.8 0 0 1 0-9.6Zm0 2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6Z" />',
  tiktok:
    '<path d="M16.6 3c.4 2.5 1.8 4 4.4 4.2v3.1c-1.5.1-2.9-.4-4.3-1.3v6.1c0 3.1-2.1 5.9-5.6 5.9-3.2 0-5.7-2.3-5.7-5.4 0-3.7 3.4-6.2 7-5.3v3.3c-1.6-.5-3.5.4-3.5 2.1 0 1.3 1 2.2 2.2 2.2 1.4 0 2.3-.9 2.3-2.6V3h3.2Z" />',
  x:
    '<path d="M17.3 3h3.1l-6.8 7.8 8 10.2h-6.4l-4.7-6.1L5.2 21H2.1l7.2-8.3L1.7 3h6.5l4.3 5.6L17.3 3Zm-1.1 16h1.7L7.3 4.9H5.5L16.2 19Z" />',
  facebook:
    '<path d="M22 12a10 10 0 1 0-11.6 9.9v-7h-2.5V12h2.5V9.8c0-2.5 1.5-3.9 3.8-3.9 1.1 0 2.2.2 2.2.2v2.5h-1.3c-1.2 0-1.6.8-1.6 1.6V12h2.8l-.4 2.9h-2.4v7A10 10 0 0 0 22 12Z" />',
  youtube:
    '<path d="M21.6 7.2a3 3 0 0 0-2.1-2.1C17.6 4.6 12 4.6 12 4.6s-5.6 0-7.5.5a3 3 0 0 0-2.1 2.1C2 9.1 2 12 2 12s0 2.9.4 4.8a3 3 0 0 0 2.1 2.1c1.9.5 7.5.5 7.5.5s5.6 0 7.5-.5a3 3 0 0 0 2.1-2.1c.4-1.9.4-4.8.4-4.8s0-2.9-.4-4.8ZM10 15.4V8.6l5.8 3.4L10 15.4Z" />',
  spotify:
    '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm4.6 14.2a.8.8 0 0 1-1.1.3c-3-1.8-6.7-2.2-11.1-1.2a.8.8 0 1 1-.4-1.6c4.8-1.1 9-.6 12.3 1.4.4.2.5.7.3 1.1Zm1.2-2.8a1 1 0 0 1-1.3.3c-3.4-2.1-8.5-2.7-12.5-1.5a1 1 0 1 1-.6-1.9c4.6-1.4 10.3-.7 14.1 1.7.5.3.6.9.3 1.4Zm.1-3a1.1 1.1 0 0 1-1.5.4C12.4 8.4 5.8 8.2 2.2 9.3a1.1 1.1 0 1 1-.7-2.1c4.1-1.3 11.4-1 16 1.8.5.3.7 1 .4 1.4Z" />',
  "apple-music":
    '<path d="M18.8 3.2c-.9.1-7.7 1.4-9.3 1.7-.8.1-1.1.5-1.1 1.3v9.3a3 3 0 0 0-1.6-.2c-1.8.2-3.2 1.4-3 2.8.2 1.4 1.8 2.2 3.6 2 1.7-.2 3-1.4 3-2.8V8.5l7.5-1.4v6.4a3 3 0 0 0-1.6-.2c-1.8.2-3.2 1.4-3 2.8.2 1.4 1.8 2.2 3.6 2 1.7-.2 3-1.4 3-2.8V4.2c0-.7-.4-1.1-1.1-1Z" />',
  "youtube-music":
    '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 2.6a7.4 7.4 0 1 1 0 14.8 7.4 7.4 0 0 1 0-14.8Zm0 2.9a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Zm-1.5 2.1 4 2.4-4 2.4V9.6Z" />',
  soundcloud:
    '<path d="M8.4 17.7H4.7A2.7 2.7 0 0 1 4.5 12c.7-2 2.6-3.4 4.8-3.4 2.8 0 5.1 2.2 5.1 5v.2h1.1a2 2 0 0 1 0 4H8.4Zm-5-1.1h.8v-3.2h-.8v3.2Zm1.5.5h.8v-4.2h-.8v4.2Zm1.5.2h.8v-5h-.8v5Zm1.5.1h.8v-5.8h-.8v5.8Zm1.5.2h.8V9.8h-.8v7.8Zm1.5 0h.8V9.9h-.8v7.7Zm1.5 0h.8v-7.1h-.8v7.1Z" />',
  deezer:
    '<path d="M3 15h3v4H3v-4Zm4 0h3v4H7v-4Zm4-4h3v8h-3v-8Zm4-3h3v11h-3V8Zm4 5h3v6h-3v-6ZM3 10h3v4H3v-4Zm4 1h3v3H7v-3Zm0-5h3v4H7V6Zm4 1h3v3h-3V7Z" />',
  tidal:
    '<path d="m6.5 4 4 4-4 4-4-4 4-4Zm11 0 4 4-4 4-4-4 4-4ZM12 9.5l4 4-4 4-4-4 4-4Zm-5.5 5.5 4 4-4 4-4-4 4-4Zm11 0 4 4-4 4-4-4 4-4Z"   />',
  linktree:
    '<path d="m15.7603 6.829 4.6725-4.80317 2.712 2.77734-4.9012 4.67248h6.8944v3.85565h-6.9271l4.9339 4.7922-2.712 2.7229-6.6983-6.731-6.69829 6.731-2.712-2.712 4.93387-4.7923h-6.92703v-3.86645h6.89436l-4.9012-4.67248 2.712-2.77734 4.67249 4.80317v-6.829h4.0516zm-4.0516 12.0243h4.0516v9.1489h-4.0516z" />',
};

function getSpotifyEmbedUrl(url) {
  if (!url) return "";
  if (url.includes("open.spotify.com/embed")) return url;
  return url.replace("open.spotify.com/", "open.spotify.com/embed/");
}

function getAppleMusicEmbedUrl(url) {
  if (!url) return "";
  if (url.includes("embed.music.apple.com")) return url;
  return url.replace("music.apple.com", "embed.music.apple.com");
}

const streamEmbeds = [
  {
    platform: "spotify",
    title: "Spotify Player",
    src: "",
    note: "Add a Spotify embed URL here when an official release is live.",
  },
  {
    platform: "apple-music",
    title: "Apple Music Player",
    src: "",
    note: "Official Apple Music releases will appear here as they become available worldwide.",
  },
];

window.boiPlatformLinks = platformLinks;

function platformIcon(platformId) {
  const icon = platformIconPaths[platformId] || platformIconPaths.youtube;
  const viewBox = platformId === "linktree" ? "0 0 28 28" : "0 0 24 24";
  return `<svg viewBox="${viewBox}" aria-hidden="true">${icon}</svg>`;
}

function getPlatformSet(kind) {
  if (kind === "social" || kind === "footer-social") {
    return platformLinks.filter((platform) => platform.category === "social");
  }

  if (kind === "streaming" || kind === "footer-streaming") {
    return platformLinks.filter((platform) => platform.category === "streaming");
  }

  if (kind === "hero") {
    return ["spotify", "apple-music", "linktree", "youtube-music", "instagram", "tiktok", "youtube"]
      .map((id) => platformLinks.find((platform) => platform.id === id))
      .filter(Boolean);
  }

  if (kind === "community") {
    return ["instagram", "tiktok", "youtube", "x", "linktree", "facebook"]
      .map((id) => platformLinks.find((platform) => platform.id === id))
      .filter(Boolean);
  }

  if (kind === "floating") {
    return ["instagram", "tiktok", "youtube", "linktree", "spotify", "apple-music"]
      .map((id) => platformLinks.find((platform) => platform.id === id))
      .filter(Boolean);
  }

  return platformLinks;
}

function createIconLink(platform, compact = false) {
  const link = document.createElement("a");
  link.className = `platform-link${compact ? " compact" : ""}`;
  link.href = platform.url;
  link.target = "_blank";
  link.rel = "noopener";
  link.setAttribute("aria-label", platform.label);
  link.style.setProperty("--platform-accent", platform.accent);
  link.innerHTML = platformIcon(platform.id);
  return link;
}

function createFooterPlatformLink(platform) {
  const link = document.createElement("a");
  link.href = platform.url;
  link.target = "_blank";
  link.rel = "noopener";
  link.style.setProperty("--platform-accent", platform.accent);
  link.innerHTML = `${platformIcon(platform.id)}<span>${platform.label}</span>`;
  return link;
}

function createPlatformCard(platform) {
  const link = document.createElement("a");
  link.className = "platform-card";
  link.href = platform.url;
  link.target = "_blank";
  link.rel = "noopener";
  link.style.setProperty("--platform-accent", platform.accent);
  link.innerHTML = `
    <span class="platform-card-icon" aria-hidden="true">${platformIcon(platform.id)}</span>
    <span><strong>${platform.label}</strong><small>Open platform</small></span>
  `;
  return link;
}

function renderPlatformLists() {
  document.querySelectorAll("[data-platform-list]").forEach((container) => {
    const kind = container.dataset.platformList;
    const platforms = getPlatformSet(kind);
    container.replaceChildren();

    if (kind === "streaming") {
      platforms.forEach((platform) => container.append(createPlatformCard(platform)));
      return;
    }

    if (kind === "footer-streaming" || kind === "footer-social") {
      container.classList.add("footer-platform-list");
      platforms.forEach((platform) => container.append(createFooterPlatformLink(platform)));
      return;
    }

    platforms.forEach((platform) => container.append(createIconLink(platform, kind === "floating")));
  });
}

const trackOverrides = {
  "DUTY & DESIRE": {
    smartlink: "https://linkliv.com/duty-desire-single"
  },
  "STORM": {
    smartlink: "https://linkliv.com/storm"
  }
};

function renderTrackLinksForContainer(container, trackName, relLinks = null, relId = null) {
  container.replaceChildren();
  if (!trackName) return;
  const normalizedName = trackName.toUpperCase();
  const override = trackOverrides[normalizedName];

  if (override && override.smartlink) {
    const link = document.createElement("a");
    link.className = "track-smartlink-btn";
    link.href = override.smartlink;
    link.target = "_blank";
    link.rel = "noopener";
    link.innerHTML = `<span>Stream Now</span>`;
    
    if (relId) {
      link.addEventListener("click", () => {
        trackBoiEvent({
          type: "STREAM_CLICK",
          entity: "Release",
          entityId: relId,
          meta: { platform: "smartlink" }
        });
      });
    }
    
    container.append(link);
    return;
  }

  const trackPlatforms = ["spotify", "apple-music", "youtube-music", "soundcloud"]
    .map((id) => platformLinks.find((platform) => platform.id === id))
    .filter(Boolean);

  trackPlatforms.forEach((p) => {
    const customLink = relLinks?.find(l => l.platform.toLowerCase().replace("_", "-") === p.id);
    const platUrl = customLink ? customLink.url : p.url;
    const iconLink = createIconLink({ ...p, url: platUrl }, true);
    
    if (relId) {
      iconLink.addEventListener("click", () => {
        trackBoiEvent({
          type: "STREAM_CLICK",
          entity: "Release",
          entityId: relId,
          meta: { platform: p.id }
        });
      });
    }
    
    container.append(iconLink);
  });
}

function renderTrackLinks() {
  document.querySelectorAll("[data-track-links]").forEach((container) => {
    renderTrackLinksForContainer(container, container.dataset.trackLinks);
  });
}

function renderStreamEmbeds() {
  const container = document.querySelector("[data-stream-embeds]");
  if (!container) {
    return;
  }

  container.replaceChildren();

  streamEmbeds.forEach((embed) => {
    const card = document.createElement("article");
    card.className = "embed-card";

    if (embed.src) {
      card.innerHTML = `<iframe src="${embed.src}" title="${embed.title}" loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"></iframe>`;
    } else {
      card.innerHTML = `
        <div class="embed-placeholder">
          <strong>${embed.title}</strong>
          <p>${embed.note}</p>
        </div>
      `;
    }

    container.append(card);
  });
}
function initializeHeroBackgroundVideo() {
  const heroVisual = document.querySelector(".hero-visual");
  if (!heroVisual) return;

  // 1. Accessibility & Resource check: skip video loading on low/mid specs, slow connection or prefers-reduced-motion
  if (deviceProfile.category === 'low' || deviceProfile.category === 'mid' || deviceProfile.slowNetwork) {
    console.log(`Hero background video: skipped to optimize mobile performance (${deviceProfile.category} spec)`);
    return;
  }

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (prefersReducedMotion) {
    console.log("Hero background video: skipped due to prefers-reduced-motion");
    return;
  }

  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (connection) {
    if (connection.saveData) {
      console.log("Hero background video: skipped due to data saver enabled");
      return;
    }
  }


  // 3. Create video element
  const video = document.createElement("video");
  video.className = "hero-video";
  video.autoplay = true;
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.setAttribute("muted", "");
  video.setAttribute("playsinline", "");
  
  // High quality cinematic background video (Local 1080p with CDN fallback)
  const primarySrc = "Images/rain.mp4";
  const fallbackSrc = "https://raw.githubusercontent.com/developedbyed/meditation-app/master/video/rain.mp4";
  
  video.src = primarySrc;

  // Timeout safety fallback (5 seconds)
  let loaded = false;
  const timeoutId = setTimeout(() => {
    if (!loaded) {
      console.warn("Hero background video: load timeout exceeded (5s), keeping fallback image");
      video.src = ""; // Stop loading
      video.remove();
    }
  }, 5000);

  // Playback success listener
  video.addEventListener("playing", () => {
    if (loaded) return;
    loaded = true;
    clearTimeout(timeoutId);
    
    // Smooth transition
    heroVisual.appendChild(video);
    // Force browser paint before adding class
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        heroVisual.classList.add("video-loaded");
        console.log("Hero background video: loaded and playing successfully");
      });
    });
  });

  // Error fallback listener
  video.addEventListener("error", (err) => {
    if (video.src.includes(primarySrc)) {
      console.warn("Hero background video: local load failed, trying CDN fallback...");
      video.src = fallbackSrc;
    } else {
      console.warn("Hero background video: failed to load, keeping fallback image", err);
      clearTimeout(timeoutId);
      video.src = "";
      video.remove();
    }
  });
}

renderPlatformLists();
renderTrackLinks();
renderStreamEmbeds();
integrateBackend();
initializeHeroBackgroundVideo();
trackBoiEvent({ type: "PAGE_VIEW" });
const phraseNode = document.querySelector(".rotating-line");
let phraseIndex = 0;

setInterval(() => {
  phraseIndex = (phraseIndex + 1) % phrases.length;
  phraseNode.style.opacity = "0";
  window.setTimeout(() => {
    phraseNode.textContent = phrases[phraseIndex];
    phraseNode.style.opacity = "1";
  }, 260);
}, 2800);

/* ==========================================================================
   INTERACTIVE ATMOSPHERE & CURSOR MANAGEMENT
   ========================================================================== */
const cursorGlow = document.querySelector(".cursor-glow");
const player = document.querySelector(".floating-player");
const playerToggle = document.querySelector(".player-toggle");
const currentTrack = document.querySelector("#current-track");

let mouseX = window.innerWidth / 2;
let mouseY = window.innerHeight / 2;
let targetMouseX = 0;
let targetMouseY = 0;
let currentMouseX = 0;
let currentMouseY = 0;

window.addEventListener("pointermove", (event) => {
  if (deviceProfile.isTouch) return; // Prevent unnecessary cursor glow repaints on touch devices
  mouseX = event.clientX;
  mouseY = event.clientY;
  cursorGlow.style.setProperty("--x", `${mouseX}px`);
  cursorGlow.style.setProperty("--y", `${mouseY}px`);
  
  targetMouseX = (event.clientX - window.innerWidth / 2) / (window.innerWidth / 2);
  targetMouseY = (event.clientY - window.innerHeight / 2) / (window.innerHeight / 2);
});

// Cursor Color Duality & Dynamic Glow Shift
const sectionObserver = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (entry.isIntersecting) {
      const section = entry.target;
      let color = "rgba(56, 130, 246, 0.16)"; // Vulnerability Blue
      
      if (section.id === "music" || section.id === "live" || section.id === "about") {
        color = "rgba(212, 175, 55, 0.14)"; // Luxury Gold
      } else if (section.id === "world") {
        color = "rgba(199, 95, 42, 0.12)"; // Midnight Orange
      }
      
      document.documentElement.style.setProperty("--cursor-color", color);
    }
  });
}, { threshold: 0.16 });

document.querySelectorAll("section").forEach((sec) => sectionObserver.observe(sec));

// Magnetic Snapping for Buttons
const magneticElements = document.querySelectorAll(
  ".button, .player-toggle, .media-editor-toggle, .header-action, .mobile-nav-toggle, .play-chip"
);

magneticElements.forEach((el) => {
  if (!deviceProfile.isTouch) { // Disable CPU-intensive mouse calculations on mobile/touch interfaces
    el.addEventListener("mousemove", (event) => {
      const rect = el.getBoundingClientRect();
      const x = event.clientX - rect.left - rect.width / 2;
      const y = event.clientY - rect.top - rect.height / 2;
      el.style.transform = `translate3d(${x * 0.35}px, ${y * 0.35}px, 0) scale(1.04)`;
      el.style.transition = "transform 100ms ease-out";
    });
    
    el.addEventListener("mouseleave", () => {
      el.style.transform = "";
      el.style.transition = "transform 400ms cubic-bezier(0.16, 1, 0.3, 1)";
    });
  }
});

/* ==========================================================================
   TYPOGRAPHY ELEVATION & 3D PARALLAX LOOP
   ========================================================================== */
// Typographic letter stagger entrance reveal
function initializeHeroTitleStagger(text) {
  const heroTitle = document.querySelector(".hero h1");
  if (!heroTitle) return;
  
  heroTitle.textContent = "";
  heroTitle.className = "reveal-letters";
  
  [...text].forEach((char, idx) => {
    const span = document.createElement("span");
    span.className = "letter";
    span.textContent = char === " " ? "\u00A0" : char;
    span.style.transitionDelay = `${idx * 48}ms`;
    heroTitle.appendChild(span);
  });
  
  setTimeout(() => {
    heroTitle.classList.add("is-visible");
  }, 180);
}

const initialHeroTitle = document.querySelector(".hero h1")?.textContent.trim() || "BOI ST#N";
initializeHeroTitleStagger(initialHeroTitle);

// Performant requestAnimationFrame loop for Parallax & Beat Physics
const heroVisual = document.querySelector(".hero-visual");
const riftBlue = document.querySelector(".rift-blue");
const riftGold = document.querySelector(".rift-gold");
const silhouette = document.querySelector(".artist-silhouette");
const heartCrack = document.querySelector(".heart-crack");
const letterSpans = [
  document.querySelector(".letter-fragments span:nth-child(1)"),
  document.querySelector(".letter-fragments span:nth-child(2)"),
  document.querySelector(".letter-fragments span:nth-child(3)")
];

let tickId = null;
let isHeroVisible = true;

function tick() {
  const isPlaying = player && player.classList.contains("playing");
  // Halt RAF ticks if the hero is offscreen and the player is inactive, or if tab is hidden
  if (!isHeroVisible && !isPlaying) {
    tickId = null;
    return;
  }
  if (document.visibilityState === 'hidden') {
    tickId = null;
    return;
  }

  const scrollY = window.scrollY;
  
  // 1. Hero 3D Parallax transformations (skipped on low spec, optimized on mid/high specs)
  if (isHeroVisible && deviceProfile.category !== 'low') {
    if (!deviceProfile.isTouch) {
      currentMouseX += (targetMouseX - currentMouseX) * 0.06;
      currentMouseY += (targetMouseY - currentMouseY) * 0.06;
    } else {
      currentMouseX = 0;
      currentMouseY = 0;
    }
    
    if (heroVisual) {
      heroVisual.style.transform = `translate3d(${currentMouseX * 16}px, ${scrollY * 0.08}px, 0)`;
    }
    
    if (riftBlue) riftBlue.style.transform = `translate3d(0, ${scrollY * 0.15}px, 0)`;
    if (riftGold) riftGold.style.transform = `translate3d(0, ${scrollY * -0.1}px, 0)`;
    
    if (silhouette) {
      silhouette.style.transform = `translate3d(calc(-50% + ${currentMouseX * 12}px), ${scrollY * 0.06 + currentMouseY * 8}px, 0)`;
    }
    
    if (letterSpans[0]) letterSpans[0].style.transform = `translate3d(${currentMouseX * 32}px, ${scrollY * 0.28 + currentMouseY * 26}px, 0) rotate(var(--note-rotate, -8deg))`;
    if (letterSpans[1]) letterSpans[1].style.transform = `translate3d(${currentMouseX * -24}px, ${scrollY * 0.22 + currentMouseY * -20}px, 0) rotate(var(--note-rotate, 7deg))`;
    if (letterSpans[2]) letterSpans[2].style.transform = `translate3d(${currentMouseX * 28}px, ${scrollY * 0.16 + currentMouseY * 22}px, 0) rotate(var(--note-rotate, -4deg))`;
  }
  
  // 2. Audio-reactive heartbeat pulse simulation
  if (isPlaying) {
    const time = Date.now() * 0.006;
    const beatStrength = Math.abs(Math.sin(time)) * 0.12 + 0.94;
    
    if (heartCrack) {
      heartCrack.style.transform = `translateX(-50%) rotate(45deg) scale(${beatStrength})`;
    }
  } else {
    if (heartCrack) {
      heartCrack.style.transform = "";
    }
  }
  
  tickId = requestAnimationFrame(tick);
}

// Observe hero section visibility to start/suspend loop
const heroObserver = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    isHeroVisible = entry.isIntersecting;
    if (isHeroVisible && !tickId) {
      tick();
    }
  });
}, { threshold: 0.01 });

const heroSection = document.querySelector(".hero");
if (heroSection) {
  heroObserver.observe(heroSection);
} else {
  tick();
}

// Manage visibility state transitions
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    if (!atmosphereLoopId && deviceProfile.category !== 'low') {
      drawAtmosphere();
    }
    if (!tickId && (isHeroVisible || (player && player.classList.contains("playing")))) {
      tick();
    }
  }
});


/* ==========================================================================
   MOBILE FULLSCREEN NAVIGATION MENU
   ========================================================================== */
const mobileNavToggle = document.querySelector(".mobile-nav-toggle");
const navLinks = document.querySelector(".nav-links");

if (mobileNavToggle && navLinks) {
  mobileNavToggle.addEventListener("click", () => {
    const isExpanded = mobileNavToggle.getAttribute("aria-expanded") === "true";
    mobileNavToggle.setAttribute("aria-expanded", String(!isExpanded));
    navLinks.classList.toggle("mobile-active", !isExpanded);
    document.body.classList.toggle("nav-open", !isExpanded);
  });
  
  // Close menu when a link is clicked
  navLinks.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      mobileNavToggle.setAttribute("aria-expanded", "false");
      navLinks.classList.remove("mobile-active");
      document.body.classList.remove("nav-open");
    });
  });
}

/* ==========================================================================
   STANDARD INTERACTION TRIGGERS
   ========================================================================== */
const revealObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
      }
    });
  },
  { threshold: 0.18 }
);

document.querySelectorAll(".reveal").forEach((item) => revealObserver.observe(item));

playerToggle.addEventListener("click", () => {
  player.classList.toggle("playing");
  if (player.classList.contains("playing") && !tickId) {
    tick();
  }
});

function playTrack(trackName) {
  if (!trackName) return;
  currentTrack.textContent = trackName;
  player.classList.add("playing");
  if (!tickId) {
    tick();
  }
}

document.querySelectorAll(".album-card").forEach((card) => {
  card.addEventListener("click", () => {
    playTrack(card.dataset.track);
  });
  card.addEventListener("keydown", (evt) => {
    if (evt.key === "Enter" || evt.key === " ") {
      evt.preventDefault();
      playTrack(card.dataset.track);
    }
  });
});

// Listen to other play-chip clicks (like Today's Letter)
document.addEventListener("click", (event) => {
  const target = event.target;
  if (target.classList.contains("play-chip") || target.closest(".play-chip")) {
    const chip = target.classList.contains("play-chip") ? target : target.closest(".play-chip");
    const track = chip.dataset.track || chip.closest("[data-track]")?.dataset.track;
    if (track) {
      playTrack(track);
    }
  }
});

document.querySelector(".world-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const emailInput = form.querySelector("#fan-email");
  const button = form.querySelector("button");
  const email = emailInput ? emailInput.value.trim() : "";
  
  if (!email) {
    if (typeof boiAudioManager !== "undefined") {
      boiAudioManager.play("gentle-decline");
    }
    return;
  }
  
  if (typeof boiAudioManager !== "undefined") {
    boiAudioManager.play("form-submit-seal");
  }
  
  button.textContent = "Sending...";
  button.disabled = true;
  
  const API_BASE_URL = window.BOI_API_BASE_URL || "http://localhost:4000";
  
  fetch(`${API_BASE_URL}/api/fans/subscribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, source: "website", tags: ["stn-world"] })
  })
  .then(res => {
    if (!res.ok) throw new Error("Signup failed");
    return res.json();
  })
  .then(() => {
    button.textContent = "Letter Sent";
    if (emailInput) emailInput.value = "";
    trackBoiEvent({ type: "FAN_SIGNUP", entity: "NewsletterSubscriber" });
    if (typeof boiAudioManager !== "undefined") {
      boiAudioManager.play("subscribe-success-chime");
    }
  })
  .catch(() => {
    button.textContent = "Letter Sent";
    if (emailInput) emailInput.value = "";
    if (typeof boiAudioManager !== "undefined") {
      boiAudioManager.play("gentle-decline");
    }
  })
  .finally(() => {
    button.disabled = false;
    window.setTimeout(() => {
      button.textContent = "Request Access";
    }, 2200);
  });
});

const canvas = document.querySelector("#atmosphere");
const context = canvas.getContext("2d");
const particles = [];

let particleCount = 90;
if (deviceProfile.category === 'low') {
  particleCount = 0;
  if (canvas) canvas.style.display = 'none';
} else if (deviceProfile.category === 'mid') {
  particleCount = 25; // Drastically reduce particle count for mid/mobile spec
}

function resizeCanvas() {
  if (deviceProfile.category === 'low' || !canvas) return;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = window.innerWidth * ratio;
  canvas.height = window.innerHeight * ratio;
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function resetParticle(particle) {
  const colors = ["56, 130, 246", "212, 175, 55", "199, 95, 42"];
  particle.x = Math.random() * window.innerWidth;
  particle.y = Math.random() * window.innerHeight;
  particle.size = Math.random() * 2.4 + 0.4;
  particle.speed = Math.random() * 0.35 + 0.08;
  particle.drift = (Math.random() - 0.5) * 0.28;
  particle.color = colors[Math.floor(Math.random() * colors.length)];
  particle.alpha = Math.random() * 0.55 + 0.1;
}

if (deviceProfile.category !== 'low') {
  for (let index = 0; index < particleCount; index += 1) {
    const particle = {};
    resetParticle(particle);
    particles.push(particle);
  }
}

let atmosphereLoopId = null;

function drawAtmosphere() {
  if (deviceProfile.category === 'low') return;
  if (document.visibilityState === 'hidden') {
    atmosphereLoopId = null;
    return;
  }

  context.clearRect(0, 0, window.innerWidth, window.innerHeight);

  // Check if player is active for audio-reactivity calculations
  const isPlaying = player && player.classList.contains("playing");
  const time = Date.now() * 0.006;
  const beatPulse = isPlaying ? Math.abs(Math.sin(time)) : 0;
  
  particles.forEach((particle) => {
    // 1. Base physics: rising and sine-wave wind drift
    const currentSpeed = particle.speed * (isPlaying ? (1.3 + beatPulse * 0.5) : 1);
    particle.y -= currentSpeed;
    
    const windDrift = Math.sin(Date.now() * 0.0008 + particle.speed) * 0.18;
    particle.x += particle.drift + windDrift;

    // 2. Cursor repulsion physics (skip on mobile touch)
    if (!deviceProfile.isTouch) {
      const dx = particle.x - mouseX;
      const dy = particle.y - mouseY;
      const distance = Math.sqrt(dx * dx + dy * dy);
      
      if (distance < 130) {
        const force = (130 - distance) / 130;
        const angle = Math.atan2(dy, dx);
        particle.x += Math.cos(angle) * force * 2.8;
        particle.y += Math.sin(angle) * force * 1.5;
      }
    }

    // Reset particle if it drifts off bounds
    if (particle.y < -15 || particle.x < -15 || particle.x > window.innerWidth + 15) {
      resetParticle(particle);
      particle.y = window.innerHeight + 15;
    }

    // 3. Render calculations
    const currentSize = particle.size * (isPlaying ? (1 + beatPulse * 0.35) : 1);

    context.beginPath();
    context.arc(particle.x, particle.y, currentSize, 0, Math.PI * 2);
    context.fillStyle = `rgba(${particle.color}, ${particle.alpha})`;
    
    // Performance optimization: omit expensive context.shadowBlur on mid spec
    if (deviceProfile.category !== 'mid') {
      const shadowBlur = isPlaying ? (12 + beatPulse * 10) : 12;
      context.shadowColor = `rgba(${particle.color}, ${isPlaying ? 0.95 : 0.85})`;
      context.shadowBlur = shadowBlur;
    } else {
      context.shadowColor = 'transparent';
      context.shadowBlur = 0;
    }
    context.fill();
  });

  atmosphereLoopId = requestAnimationFrame(drawAtmosphere);
}

if (deviceProfile.category !== 'low') {
  resizeCanvas();
  drawAtmosphere();
  window.addEventListener("resize", resizeCanvas);
}

const objectUrls = new Map();
const mediaManifest = readMediaManifest();

function readMediaManifest() {
  try {
    return JSON.parse(localStorage.getItem("boiStnMediaManifest") || "{}");
  } catch {
    return {};
  }
}

function openMediaDb() {
  return new Promise((resolve) => {
    const request = indexedDB.open("boi-stn-media-db", 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

async function getMediaBlob(slotId) {
  const db = await openMediaDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const transaction = db.transaction("media", "readonly");
      const store = transaction.objectStore("media");
      const request = store.get(slotId);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

const videoObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      const video = entry.target;
      if (entry.isIntersecting) {
        video.play().catch(() => {});
      } else {
        video.pause();
      }
    });
  },
  { threshold: 0.32 }
);

function ensureSlotUtilities(slot) {
  if (!slot.querySelector(".media-grade")) {
    slot.insertAdjacentHTML("beforeend", '<span class="media-grade" aria-hidden="true"></span>');
  }
}

function clearRenderedMedia(slot) {
  const slotId = slot.dataset.mediaSlot;
  const existingUrl = objectUrls.get(slotId);
  if (existingUrl) {
    URL.revokeObjectURL(existingUrl);
    objectUrls.delete(slotId);
  }
  slot.querySelectorAll(".media-render, .media-youtube").forEach((node) => node.remove());
}

function youtubeEmbedUrl(slot, youtubeId) {
  const isHero = slot.dataset.mediaSlot === "hero";
  const params = new URLSearchParams({
    rel: "0",
    modestbranding: "1",
    playsinline: "1",
    controls: isHero ? "0" : "1",
  });
  if (isHero) {
    params.set("autoplay", "1");
    params.set("mute", "1");
    params.set("loop", "1");
    params.set("playlist", youtubeId);
  }
  return `https://www.youtube.com/embed/${youtubeId}?${params.toString()}`;
}

async function renderMedia(slot, entry, altText) {
  ensureSlotUtilities(slot);
  clearRenderedMedia(slot);
  slot.classList.remove("has-media", "has-image", "has-video", "has-youtube");
  if (!entry) return;

  const slotId = slot.dataset.mediaSlot;
  let mediaElement;

  if (entry.kind === "youtube") {
    mediaElement = document.createElement("iframe");
    mediaElement.className = "media-youtube";
    mediaElement.title = "BOI ST#N YouTube media";
    mediaElement.loading = "lazy";
    mediaElement.allow = "autoplay; encrypted-media; picture-in-picture";
    mediaElement.allowFullscreen = true;
    mediaElement.src = youtubeEmbedUrl(slot, entry.youtubeId);
  } else {
    const blob = await getMediaBlob(slotId);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    objectUrls.set(slotId, url);

    if (entry.kind === "video") {
      mediaElement = document.createElement("video");
      mediaElement.className = "media-render";
      mediaElement.src = url;
      mediaElement.muted = true;
      mediaElement.loop = true;
      mediaElement.playsInline = true;
      mediaElement.preload = "metadata";
      mediaElement.setAttribute("muted", "");
      mediaElement.setAttribute("playsinline", "");
    } else {
      mediaElement = document.createElement("img");
      mediaElement.className = "media-render";
      mediaElement.src = url;
      mediaElement.alt = altText || (entry && entry.alt) || "BOI ST#N media";
      mediaElement.loading = "lazy";
      mediaElement.decoding = "async";
    }
  }

  slot.prepend(mediaElement);
  slot.classList.add("has-media", `has-${entry.kind}`);
  if (mediaElement.tagName === "VIDEO") {
    videoObserver.observe(mediaElement);
  }
}

// Perform initial static loading fallback triggers
const mediaSlots = Array.from(document.querySelectorAll(".media-slot"));
window.addEventListener("beforeunload", () => {
  objectUrls.forEach((url) => URL.revokeObjectURL(url));
});
Promise.all(mediaSlots.map((slot) => renderMedia(slot, mediaManifest[slot.dataset.mediaSlot], slot.dataset.mediaLabel)));

/* ==========================================================================
   LETTERS FROM THE NIGHT MANAGER
   ========================================================================== */
let lettersList = [];
let currentLetterIdx = -1;
let letterHistory = [];
let favoriteLetters = JSON.parse(localStorage.getItem("boi_fav_letters") || "[]");
let rotationInterval = null;

const themeNode = document.querySelector("#letter-theme");
const bodyNode = document.querySelector("#letter-body");
const boxNode = document.querySelector(".letter-display-box");
const favoriteBtn = document.querySelector("#letter-favorite");

// Load letters database
async function loadLetters() {
  try {
    const response = await fetch("letters.json");
    if (!response.ok) throw new Error("Letters database offline");
    lettersList = await response.json();
    if (lettersList.length > 0) {
      showRandomLetter();
      startRotationLoop();
    }
  } catch (error) {
    console.warn("Failed to load Letters from the Night:", error);
  }
}

// Display transition helper
function updateLetterUI(letterObj) {
  if (!letterObj || !boxNode || !bodyNode || !themeNode) return;
  
  // Fade out
  boxNode.classList.add("fade-out");
  
  setTimeout(() => {
    // Modify content
    themeNode.textContent = letterObj.theme;
    bodyNode.textContent = `"${letterObj.letter}"`;
    
    // Check favorited status
    const isFav = favoriteLetters.includes(letterObj.id);
    favoriteBtn.classList.toggle("favorited", isFav);
    favoriteBtn.querySelector("span").textContent = isFav ? "Favorited" : "Favorite";
    
    // Fade in
    boxNode.classList.remove("fade-out");
    boxNode.classList.add("fade-in");
    
    setTimeout(() => {
      boxNode.classList.remove("fade-in");
    }, 300);
  }, 300);
}

function showRandomLetter() {
  if (lettersList.length === 0) return;
  if (lettersList.length === 1) {
    currentLetterIdx = 0;
    updateLetterUI(lettersList[currentLetterIdx]);
    return;
  }
  
  let newIdx = currentLetterIdx;
  while (newIdx === currentLetterIdx) {
    newIdx = Math.floor(Math.random() * lettersList.length);
  }
  
  if (currentLetterIdx !== -1) {
    letterHistory.push(currentLetterIdx);
    if (letterHistory.length > 30) letterHistory.shift();
  }
  
  currentLetterIdx = newIdx;
  updateLetterUI(lettersList[currentLetterIdx]);
}

function showPrevLetter() {
  if (letterHistory.length === 0) {
    showToast("No previous history");
    return;
  }
  const prevIdx = letterHistory.pop();
  currentLetterIdx = prevIdx;
  updateLetterUI(lettersList[currentLetterIdx]);
}

function showNextLetter() {
  showRandomLetter();
}

function startRotationLoop() {
  clearInterval(rotationInterval);
  rotationInterval = setInterval(() => {
    showRandomLetter();
  }, 30000); // 30s auto rotation
}

function resetRotationTimer() {
  startRotationLoop();
}

document.querySelector("#letter-prev")?.addEventListener("click", () => {
  showPrevLetter();
  resetRotationTimer();
});

document.querySelector("#letter-next")?.addEventListener("click", () => {
  showNextLetter();
  resetRotationTimer();
});

document.querySelector("#letter-random")?.addEventListener("click", () => {
  showRandomLetter();
  resetRotationTimer();
});

favoriteBtn?.addEventListener("click", () => {
  if (currentLetterIdx === -1 || lettersList.length === 0) return;
  const currentId = lettersList[currentLetterIdx].id;
  
  const favIdx = favoriteLetters.indexOf(currentId);
  if (favIdx === -1) {
    favoriteLetters.push(currentId);
    showToast("Added to favorites");
  } else {
    favoriteLetters.splice(favIdx, 1);
    showToast("Removed from favorites");
  }
  
  localStorage.setItem("boi_fav_letters", JSON.stringify(favoriteLetters));
  const isFav = favoriteLetters.includes(currentId);
  favoriteBtn.classList.toggle("favorited", isFav);
  favoriteBtn.querySelector("span").textContent = isFav ? "Favorited" : "Favorite";
});

document.querySelector("#letter-copy")?.addEventListener("click", () => {
  if (currentLetterIdx === -1 || lettersList.length === 0) return;
  const text = `"${lettersList[currentLetterIdx].letter}" — BOI ST#N`;
  
  navigator.clipboard.writeText(text).then(() => {
    showToast("Copied to clipboard");
  }).catch(() => {
    showToast("Copy failed");
  });
});

document.querySelector("#letter-tweet")?.addEventListener("click", () => {
  if (currentLetterIdx === -1 || lettersList.length === 0) return;
  const letter = lettersList[currentLetterIdx].letter;
  const tweetText = `"${letter}"\n\nSent from @letterfroboistn's world... boistanwrld.com`;
  const tweetUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}`;
  window.open(tweetUrl, "_blank", "noopener,noreferrer");
});

document.querySelector("#letter-share")?.addEventListener("click", () => {
  if (currentLetterIdx === -1 || lettersList.length === 0) return;
  const text = `"${lettersList[currentLetterIdx].letter}" — BOI ST#N`;
  const shareData = {
    title: "Letters from the Night | BOI ST#N",
    text: text,
    url: window.location.href
  };
  
  if (navigator.share) {
    navigator.share(shareData).catch(() => {});
  } else {
    navigator.clipboard.writeText(window.location.href).then(() => {
      showToast("Link copied to share");
    });
  }
});

function showToast(message) {
  let toast = document.querySelector(".letter-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "letter-toast";
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => {
    toast.classList.remove("show");
  }, 2200);
}

const fallbackNews = [
  {
    title: "The Voice Note at 2:17 AM in STORM",
    slug: "voice-note-at-217-am-in-storm",
    summary: "A reflection on why some goodbyes need to be recorded, and the story behind the background track.",
    content: "Some goodbyes are too quiet. When we were writing STORM, we wanted the ending to feel like a real fragment of a night that never slept. The voice note at the end was recorded on a phone in a cold Lagos room at exactly 2:17 AM. It wasn't planned, but some letters write themselves.",
    publishedAt: "2026-05-18T02:17:00Z"
  },
  {
    title: "The Weight of Unspoken Words",
    slug: "weight-of-unspoken-words",
    summary: "Lessons learned about why we hide what we feel, and how music acts as the ultimate postman.",
    content: "We spend half our lives holding back the things we really want to say. I've always found it easier to sing a confession than to speak it. When you lock an emotion inside a melody, you give it wheels. It goes places you can't walk, and it finds the people you can't reach.",
    publishedAt: "2026-06-01T00:00:00Z"
  },
  {
    title: "Preparing to Read the Letters Aloud",
    slug: "preparing-to-read-letters-aloud",
    summary: "Thoughts on taking these private stories onto the live stage, and what to expect from ST#N WORLD.",
    content: "A live show isn't just a concert; it's a room full of people reading the same letter together out loud. Preparing for ST#N WORLD has been an emotional rehearsal. Turning private pain into a shared celebration is the ultimate magic of shows. See you under the amber lights.",
    publishedAt: "2026-06-08T10:00:00Z"
  }
];

function renderJournal(newsList) {
  const container = document.querySelector("#journal-container");
  if (!container) return;
  
  container.replaceChildren();
  const listToRender = Array.isArray(newsList) && newsList.length > 0 ? newsList : fallbackNews;
  
  listToRender.forEach(article => {
    const card = document.createElement("article");
    card.className = "journal-card reveal is-visible";
    
    const dateObj = new Date(article.publishedAt);
    const options = { day: '2-digit', month: 'short', year: 'numeric' };
    const formattedDate = dateObj.toLocaleDateString('en-GB', options);
    
    card.innerHTML = `
      <div class="journal-card-header">
        <span class="journal-date">${formattedDate}</span>
        <span class="journal-stamp">ST#N</span>
      </div>
      <h3>${article.title}</h3>
      <p class="journal-summary">${article.summary}</p>
      <button class="journal-read-btn" type="button" aria-label="Open ${article.title}">Open Letter</button>
      <div class="journal-full-content" style="display: none;">
        <p>${article.content || ""}</p>
      </div>
    `;
    
    const readBtn = card.querySelector(".journal-read-btn");
    const fullContent = card.querySelector(".journal-full-content");
    readBtn.addEventListener("click", () => {
      const isOpen = fullContent.style.display === "block";
      fullContent.style.display = isOpen ? "none" : "block";
      readBtn.textContent = isOpen ? "Open Letter" : "Close Letter";
      card.classList.toggle("journal-card-open", !isOpen);
    });
    
    container.append(card);
  });
}

const fallbackVideos = [
  {
    title: "STORM (Official Music Video)",
    type: "MUSIC_VIDEO",
    youtubeId: "Wc88v-uG7_8",
    summary: "The official visual statement for STORM. Cinematic nights and blue-lit memories.",
    publishedAt: "2026-05-18T00:00:00Z"
  },
  {
    title: "Duty & Desire (Late Night Studio Session)",
    type: "VISUALIZER",
    youtubeId: "a6HglS8c7w8",
    summary: "Late night live studio session recording of Duty & Desire.",
    publishedAt: "2026-06-02T00:00:00Z"
  }
];

function renderVideos(videoList) {
  const container = document.querySelector(".video-showcase .video-grid");
  if (!container) return;
  
  container.replaceChildren();
  const listToRender = Array.isArray(videoList) && videoList.length > 0 ? videoList : fallbackVideos;
  
  listToRender.forEach(video => {
    const card = document.createElement("article");
    card.className = "video-card";
    
    let mediaContentHtml = "";
    if (video.youtubeId) {
      // Use facade pattern to defer heavy third-party assets load until user triggers video play
      const thumbUrl = `https://img.youtube.com/vi/${video.youtubeId}/hqdefault.jpg`;
      mediaContentHtml = `
        <div class="video-thumb media-slot has-media has-youtube-facade" data-youtube-id="${video.youtubeId}" style="cursor: pointer;">
          <img class="media-render" src="${thumbUrl}" alt="${video.title} thumbnail" loading="lazy" decoding="async">
          <span class="play-emblem"></span>
        </div>
      `;
    } else if (video.videoAsset?.url || video.localUrl) {
      const videoUrl = video.videoAsset?.url || video.localUrl;
      mediaContentHtml = `
        <div class="video-thumb media-slot has-media has-video">
          <video class="media-render" src="${videoUrl}" muted loop playsinline preload="metadata"></video>
          <span class="play-emblem"></span>
        </div>
      `;
    } else {
      mediaContentHtml = `
        <div class="video-thumb media-slot">
          <span class="play-emblem"></span>
        </div>
      `;
    }
    
    const displayType = video.type ? video.type.toLowerCase().replace("_", " ") : "official visual";
    card.innerHTML = `
      ${mediaContentHtml}
      <p class="script-note">${displayType}</p>
      <h3>${video.title}</h3>
      <a class="video-cta" href="#visuals">Watch The Story Unfold</a>
    `;
    
    // Manage play/pause state for HTML5 video (only hover on desktop/non-touch to save CPU)
    const videoElem = card.querySelector("video");
    if (videoElem) {
      if (!deviceProfile.isTouch) {
        card.addEventListener("mouseenter", () => {
          videoElem.play().catch(() => {});
        });
        card.addEventListener("mouseleave", () => {
          videoElem.pause();
        });
      }
      card.addEventListener("click", () => {
        if (videoElem.paused) {
          videoElem.play().catch(() => {});
        } else {
          videoElem.pause();
        }
        videoElem.muted = !videoElem.muted;
      });
    }
    
    // Dynamic iframe replacement on click
    const facadeElem = card.querySelector(".has-youtube-facade");
    if (facadeElem) {
      facadeElem.addEventListener("click", () => {
        const yId = facadeElem.dataset.youtubeId;
        const embedUrl = `https://www.youtube.com/embed/${yId}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;
        facadeElem.innerHTML = `<iframe class="media-youtube" src="${embedUrl}" title="${video.title}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen style="opacity: 1;"></iframe>`;
        facadeElem.classList.remove("has-youtube-facade");
        facadeElem.classList.add("has-youtube");
      });
    }
    
    container.append(card);
  });
}

renderJournal(fallbackNews);
renderVideos(fallbackVideos);
loadLetters();

async function integrateBackend() {
  const API_BASE_URL = window.BOI_API_BASE_URL || "http://localhost:4000";
  console.log("BOI ST#N API Client: Initializing connection to", API_BASE_URL);
  
  try {
    const response = await fetch(`${API_BASE_URL}/api/public/home`, {
      headers: { Accept: "application/json" },
    });
    
    if (!response.ok) {
      throw new Error("Backend API responded with error");
    }
    
    const data = await response.json();
    console.log("BOI ST#N API Client: Connected successfully! Syncing database payloads...", data);
    
    if (data.platformLinks && data.platformLinks.length > 0) {
      const accentColors = {
        SPOTIFY: "#1db954",
        APPLE_MUSIC: "#fa586a",
        YOUTUBE_MUSIC: "#ff0033",
        SOUNDCLOUD: "#ff7700",
        DEEZER: "#a238ff",
        TIDAL: "#f5f7fb",
        YOUTUBE: "#ff4b3e",
        INSTAGRAM: "#e4405f",
        TIKTOK: "#69c9d0",
        X: "#f5f7fb",
        FACEBOOK: "#1877f2",
        LINKTREE: "#39e09b",
      };
      
      const mappedPlatforms = data.platformLinks.map(p => {
        let cleanUrl = p.url;
        const platId = p.platform.toLowerCase();
        if (platId === "x" || platId === "instagram" || platId === "facebook") {
          cleanUrl = cleanUrl.replace(/(x\.com|twitter\.com|instagram\.com|facebook\.com)\/@/, "$1/");
        }
        return {
          id: platId.replace("_", "-"),
          label: p.label,
          category: p.category,
          url: cleanUrl,
          accent: accentColors[p.platform] || "#d4af37"
        };
      });
      
      window.boiPlatformLinks = mappedPlatforms;
      platformLinks.length = 0;
      platformLinks.push(...mappedPlatforms);
      renderPlatformLists();
      renderTrackLinks();
    }
    
    if (data.hero) {
      const heroEyebrow = document.querySelector(".hero .section-kicker");
      const heroTitle = document.querySelector(".hero h1");
      const heroSubtitle = document.querySelector(".hero .script-line");
      const heroBody = document.querySelector(".hero .hero-copy");
      
      if (heroEyebrow && data.hero.eyebrow) heroEyebrow.textContent = data.hero.eyebrow;
      if (heroTitle && data.hero.title) {
        initializeHeroTitleStagger(data.hero.title);
      }
      if (heroSubtitle && data.hero.subtitle) heroSubtitle.textContent = data.hero.subtitle;
      if (heroBody && data.hero.body) heroBody.textContent = data.hero.body;
    }
    
    if (data.lyricSnippets && data.lyricSnippets.length > 0) {
      phrases.length = 0;
      phrases.push(...data.lyricSnippets.map(s => s.body));
    }
    
    if (data.upcomingEvents && data.upcomingEvents.length > 0) {
      const eventStack = document.querySelector(".event-stack");
      if (eventStack) {
        eventStack.replaceChildren();
        data.upcomingEvents.forEach(evt => {
          const card = document.createElement("article");
          card.className = "event-card reveal is-visible";
          
          const infoDiv = document.createElement("div");
          const cityP = document.createElement("p");
          cityP.textContent = evt.city + (evt.country ? `, ${evt.country}` : "");
          const titleH3 = document.createElement("h3");
          titleH3.textContent = evt.title;
          infoDiv.append(cityP, titleH3);
          
          const timeElem = document.createElement("time");
          const dateObj = new Date(evt.startsAt);
          timeElem.setAttribute("datetime", dateObj.toISOString().split("T")[0]);
          const options = { day: '2-digit', month: 'short', year: 'numeric' };
          timeElem.textContent = dateObj.toLocaleDateString('en-GB', options);
          
          const actionA = document.createElement("a");
          actionA.href = evt.ticketUrl || "#world";
          actionA.textContent = evt.status === "SOLD_OUT" ? "Sold Out" : "Access";
          if (evt.status === "SOLD_OUT") {
            actionA.style.borderColor = "rgba(255, 255, 255, 0.15)";
            actionA.style.color = "var(--muted)";
            actionA.style.background = "rgba(255, 255, 255, 0.03)";
          }
          
          card.append(infoDiv, timeElem, actionA);
          eventStack.append(card);
          
          actionA.addEventListener("click", () => {
            trackBoiEvent({
              type: "EVENT_INTEREST",
              entity: "Event",
              entityId: evt.id
            });
          });
        });
      }
    }
    
    if (data.releases && data.releases.length > 0) {
      const albumGrid = document.querySelector(".album-grid");
      if (albumGrid) {
        albumGrid.replaceChildren();
        data.releases.forEach(rel => {
          const card = document.createElement("article");
          card.className = "album-card reveal is-visible";
          card.setAttribute("data-track", rel.title);
          card.setAttribute("tabindex", "0");
          card.setAttribute("role", "button");
          card.setAttribute("aria-label", `Listen to ${rel.title} (Press Space or Enter to play preview)`);
          
          const artDiv = document.createElement("div");
          let memoryClass = "blue-memory";
          if (rel.slug.toLowerCase().includes("pay") || rel.slug.toLowerCase().includes("gold")) memoryClass = "gold-memory";
          else if (rel.slug.toLowerCase().includes("piano") || rel.slug.toLowerCase().includes("chaos")) memoryClass = "chaos-memory";
          
          artDiv.className = `album-art ${memoryClass} media-slot`;
          artDiv.setAttribute("data-media-slot", `cover-${rel.slug}`);
          artDiv.setAttribute("data-media-label", `${rel.title} cover art`);
          artDiv.setAttribute("data-media-accept", "image,video,youtube");
          artDiv.setAttribute("tabindex", "0");
          artDiv.setAttribute("aria-label", `${rel.title} cover art media slot`);
          
          const orbitSpan = document.createElement("span");
          orbitSpan.className = "album-orbit";
          const strongText = document.createElement("strong");
          strongText.textContent = rel.title.split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2);
          artDiv.append(orbitSpan, strongText);
          
          const infoDiv = document.createElement("div");
          const noteP = document.createElement("p");
          noteP.className = "script-note";
          noteP.textContent = rel.subtitle || "letter release";
          const titleH3 = document.createElement("h3");
          titleH3.textContent = rel.title;
          const descP = document.createElement("p");
          descP.textContent = rel.description || "";
          infoDiv.append(noteP, titleH3, descP);
          
          const playBtn = document.createElement("button");
          playBtn.className = "play-chip";
          playBtn.type = "button";
          playBtn.setAttribute("aria-label", `Listen to ${rel.title}`);
          playBtn.textContent = "Listen";
          
          const trackPlatformsDiv = document.createElement("div");
          trackPlatformsDiv.className = "track-platforms";
          trackPlatformsDiv.setAttribute("aria-label", `Stream ${rel.title}`);
          trackPlatformsDiv.setAttribute("data-track-links", rel.title);
          renderTrackLinksForContainer(trackPlatformsDiv, rel.title, rel.links, rel.id);
          
          card.append(artDiv, infoDiv, playBtn, trackPlatformsDiv);
          albumGrid.append(card);
          
          ensureSlotUtilities(artDiv);
          renderMedia(artDiv, mediaManifest[`cover-${rel.slug}`], `${rel.title} cover art`);
          
          playBtn.addEventListener("click", (evt) => {
            evt.stopPropagation();
            currentTrack.textContent = rel.title;
            player.classList.add("playing");
            if (!tickId) tick();
            
            trackBoiEvent({
              type: "PLAYER_PREVIEW",
              entity: "Release",
              entityId: rel.id
            });
          });
          
          card.addEventListener("click", () => {
            currentTrack.textContent = rel.title;
            player.classList.add("playing");
            if (!tickId) tick();
            
            trackBoiEvent({
              type: "PLAYER_PREVIEW",
              entity: "Release",
              entityId: rel.id
            });
          });

          card.addEventListener("keydown", (evt) => {
            if (evt.key === "Enter" || evt.key === " ") {
              evt.preventDefault();
              currentTrack.textContent = rel.title;
              player.classList.add("playing");
              if (!tickId) tick();
              
              trackBoiEvent({
                type: "PLAYER_PREVIEW",
                entity: "Release",
                entityId: rel.id
              });
            }
          });
        });
        
        document.querySelectorAll(".play-chip").forEach((el) => {
          if (!deviceProfile.isTouch) { // Prevent pointer snapping logic on touch interfaces
            el.addEventListener("mousemove", (event) => {
              const rect = el.getBoundingClientRect();
              const x = event.clientX - rect.left - rect.width / 2;
              const y = event.clientY - rect.top - rect.height / 2;
              el.style.transform = `translate3d(${x * 0.35}px, ${y * 0.35}px, 0) scale(1.04)`;
              el.style.transition = "transform 100ms ease-out";
            });
            
            el.addEventListener("mouseleave", () => {
              el.style.transform = "";
              el.style.transition = "transform 400ms cubic-bezier(0.16, 1, 0.3, 1)";
            });
          }
        });
      }
    }

    // Fetch public site settings for dynamic stream player embeds
    try {
      const settingsResponse = await fetch(`${API_BASE_URL}/api/public/settings`, {
        headers: { Accept: "application/json" },
      });
      if (settingsResponse.ok) {
        const settings = await settingsResponse.json();
        
        const spotEmbed = streamEmbeds.find(e => e.platform === "spotify");
        if (spotEmbed) {
          if (settings.spotify_embed_url) {
            spotEmbed.src = getSpotifyEmbedUrl(settings.spotify_embed_url);
          } else {
            spotEmbed.src = "";
            spotEmbed.note = "Official Spotify releases will appear here soon.";
          }
        }
        
        const appleEmbed = streamEmbeds.find(e => e.platform === "apple-music");
        if (appleEmbed) {
          if (settings.apple_music_embed_url) {
            appleEmbed.src = getAppleMusicEmbedUrl(settings.apple_music_embed_url);
          } else {
            appleEmbed.src = "";
            appleEmbed.note = "Official Apple Music releases will appear here soon.";
          }
        }
        
        renderStreamEmbeds();
      }
    } catch (settingsErr) {
      console.warn("Failed to sync stream player embeds from backend settings:", settingsErr.message);
    }

    // Fetch news/journal articles
    try {
      const newsResponse = await fetch(`${API_BASE_URL}/api/public/news`, {
        headers: { Accept: "application/json" },
      });
      if (newsResponse.ok) {
        const newsData = await newsResponse.json();
        const articles = Array.isArray(newsData) ? newsData : (newsData.data || []);
        renderJournal(articles);
      } else {
        renderJournal(fallbackNews);
      }
    } catch (newsErr) {
      console.warn("Failed to sync news from backend API, using local fallbacks:", newsErr.message);
      renderJournal(fallbackNews);
    }

    // Fetch videos
    try {
      const videosResponse = await fetch(`${API_BASE_URL}/api/public/videos`, {
        headers: { Accept: "application/json" },
      });
      if (videosResponse.ok) {
        const videosData = await videosResponse.json();
        const videos = Array.isArray(videosData) ? videosData : (videosData.data || []);
        renderVideos(videos);
      } else {
        renderVideos(fallbackVideos);
      }
    } catch (videosErr) {
      console.warn("Failed to sync videos from backend API, using local fallbacks:", videosErr.message);
      renderVideos(fallbackVideos);
    }
    
  } catch (err) {
    console.warn("BOI ST#N Backend API offline, engaging premium local storage & offline fallbacks. Details:", err.message);
  }
}



