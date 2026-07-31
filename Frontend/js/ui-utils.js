/**
 * BOI ST#N — UI & Device Capability Utilities
 * File: js/ui-utils.js
 */

export function detectDeviceCapabilities() {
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

export function getDeviceType() {
  const width = window.innerWidth;
  if (width <= 480) return 'mobile';
  if (width <= 1024) return 'tablet';
  return 'desktop';
}

export function initializeHeroTitleStagger(text) {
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
