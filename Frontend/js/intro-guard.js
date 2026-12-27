/* Nobody gets stuck behind the intro.
   The intro waits for a tap on the character or on Enter, and opening the site is normally done by
   hero.js and worlds.js. If either fails to load or crashes, this plain script (no modules, nothing
   it depends on) still lets the visitor in: Enter always works, and a failed script opens the site. */
(() => {
  const body = document.body;
  const stuck = () => !body.classList.contains("intro-done");
  const open = () => {
    if (!stuck()) return;
    body.classList.add("intro-done");
    body.classList.remove("is-intro");
  };

  // While the intro covers the page, keyboard and screen readers stay on the intro, not on the
  // links hidden behind it. Lifted however the site gets opened.
  const behind = document.querySelectorAll(".topbar, main");
  if (stuck()) {
    behind.forEach((n) => { n.inert = true; });
    const watch = new MutationObserver(() => {
      if (stuck()) return;
      watch.disconnect();
      behind.forEach((n) => { n.inert = false; });
    });
    watch.observe(body, { attributes: true, attributeFilter: ["class"] });
  }

  // Enter: give the character a moment to do his entrance, then make sure the site is open.
  const skip = document.getElementById("intro-skip");
  if (skip) skip.addEventListener("click", () => setTimeout(open, 500));

  // A site script that failed to load or threw while the intro is still up: open the site.
  addEventListener("error", (e) => {
    const src = e.target && e.target.tagName === "SCRIPT" ? e.target.src : e.filename;
    if (stuck() && typeof src === "string" && src.includes("/js/")) setTimeout(open, 1200);
  }, true);
})();
