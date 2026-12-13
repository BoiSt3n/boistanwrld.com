/**
 * BOI ST#N — Navigation
 * Laptop: section links whose letters thicken from the middle out on hover,
 * and one gold line that slides under the section you're in.
 * Phone and tablet: a full-screen menu that opens out of the menu button.
 * No libraries. With reduced motion everything still works, just without movement.
 */


export function createNav({ reduceMotion = false } = {}) {
  const body = document.body;
  const nav = document.querySelector(".world-nav");
  const topbar = document.querySelector(".topbar");
  const menu = document.getElementById("menu");
  const menuBtn = document.getElementById("menu-btn");
  const menuLabel = menuBtn.querySelector(".sr-only");

  /* ---------- Laptop links: letters thicken from the centre out ---------- */
  for (const link of nav.querySelectorAll("a")) {
    const text = link.textContent.trim();
    const letters = [...text];
    const mid = (letters.length - 1) / 2;

    const sr = document.createElement("span");
    sr.className = "sr-only";
    sr.textContent = text;

    // The visible word, one span per letter. Each letter waits a little
    // longer the further it sits from the middle of the word.
    const word = document.createElement("span");
    word.className = "nav-word";
    word.setAttribute("aria-hidden", "true");
    letters.forEach((ch, i) => {
      const s = document.createElement("span");
      s.className = "ch";
      s.style.setProperty("--d", String(Math.round(Math.abs(i - mid))));
      s.textContent = ch;
      word.append(s);
    });

    // An invisible bold copy holds the width, so the bar never shifts on hover.
    const ghost = document.createElement("span");
    ghost.className = "nav-ghost";
    ghost.setAttribute("aria-hidden", "true");
    ghost.textContent = text;

    link.replaceChildren(sr, word, ghost);
  }

  /* ---------- The gold line under the current section ---------- */
  const line = document.createElement("span");
  line.className = "nav-indicator";
  line.setAttribute("aria-hidden", "true");
  nav.append(line);
  let currentName = null;

  function placeLine() {
    const link = currentName && nav.querySelector(`a[data-go="${currentName}"]`);
    nav.classList.toggle("has-current", Boolean(link));
    if (!link) return;
    const word = link.querySelector(".nav-ghost");
    line.style.setProperty("--x", `${word.offsetLeft + link.offsetLeft}px`);
    line.style.setProperty("--w", String(word.offsetWidth));
  }

  function setCurrent(name) {
    currentName = name;
    placeLine();
  }

  let raf = 0;
  addEventListener("resize", () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(placeLine);
  });
  document.fonts?.ready.then(placeLine);

  /* ---------- Full-screen menu ---------- */
  let open = false;
  let closeTimer = 0;
  let closing = null;      // promise for a close that's still animating
  let finishClose = null;  // settles that promise early

  // How long the close animation runs, read from the CSS so the timing lives in one place.
  // (Reduced motion shrinks it to almost nothing automatically.)
  function closeDuration() {
    const t = getComputedStyle(menu).transitionDuration.split(",")[0].trim();
    return t.endsWith("ms") ? parseFloat(t) : parseFloat(t) * 1000 || 0;
  }

  // Everything except the menu and its button goes quiet while the menu is open.
  function setBackgroundInert(on) {
    const quiet = [
      ...[...body.children].filter((el) => el !== menu && el !== topbar && el.tagName !== "SCRIPT"),
      ...[...topbar.querySelectorAll(".logo, .world-nav, .topbar-right > *")].filter((el) => el !== menuBtn),
    ];
    for (const el of quiet) el.inert = on;
  }

  function focusables() {
    return [menuBtn, ...menu.querySelectorAll("a[href], button:not([disabled])")];
  }

  function openMenu() {
    if (open) return;
    finishClose?.(); // anyone waiting on an earlier close gets released
    open = true;
    menu.hidden = false;
    void menu.offsetWidth; // let the closed state paint before animating open
    menu.classList.add("is-open");
    body.classList.add("menu-open");
    menuBtn.setAttribute("aria-expanded", "true");
    if (menuLabel) menuLabel.textContent = "Close the menu";
    setBackgroundInert(true);
    menu.querySelector(".menu-list a")?.focus({ preventScroll: true });
  }

  /** Closes the menu. Resolves once it's fully out of the way. */
  function closeMenu({ returnFocus = true, instant = false } = {}) {
    if (!open) return closing || Promise.resolve();
    open = false;
    menu.classList.remove("is-open");
    body.classList.remove("menu-open");
    menuBtn.setAttribute("aria-expanded", "false");
    if (menuLabel) menuLabel.textContent = "Open the menu";
    setBackgroundInert(false);
    if (returnFocus) menuBtn.focus({ preventScroll: true });

    const wait = instant || reduceMotion ? 0 : closeDuration();
    closing = new Promise((resolve) => {
      finishClose = () => {
        clearTimeout(closeTimer);
        if (!open) menu.hidden = true;
        closing = null;
        finishClose = null;
        resolve();
      };
      closeTimer = setTimeout(finishClose, wait);
    });
    return closing;
  }

  menuBtn.addEventListener("click", () => (open ? closeMenu() : openMenu()));

  addEventListener("keydown", (e) => {
    if (!open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      closeMenu();
      return;
    }
    if (e.key !== "Tab") return;
    // Keep keyboard focus inside the menu (the menu button counts as inside).
    const items = focusables();
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  // The menu only exists below laptop width. Close it if the window grows past that.
  const laptop = matchMedia("(min-width: 960px)");
  laptop.addEventListener("change", (e) => {
    if (e.matches && open) {
      // Focus was inside the menu (it's trapped there), and the menu has just been hidden
      // by the laptop layout, so hand focus to the matching link in the header.
      closeMenu({ returnFocus: false, instant: true });
      (nav.querySelector("a.is-current") || document.querySelector(".logo"))?.focus();
    }
    placeLine();
  });

  return {
    setCurrent,
    openMenu,
    closeMenu,
    isMenuOpen: () => open,
    /** Resolves once the menu is fully shut (straight away if it already is). */
    whenClosed: () => closing || Promise.resolve(),
  };
}
