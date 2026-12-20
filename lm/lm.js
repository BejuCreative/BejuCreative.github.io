/* BEJÚ lead-magnet background (2026-12-21). The drift itself is pure CSS (a GPU transform, no work per frame here).
   This file only adds the two layers if a page forgot them, pauses the drift while the tab is hidden, and holds it
   still on weak devices or if the first seconds run below ~30 fps. Never throws, never blocks. */
(() => {
  try {
    const root = document.documentElement, d = document;
    const add = () => {
      if (!d.querySelector(".lm-bg")) { const b = d.createElement("div"); b.className = "lm-bg"; b.setAttribute("aria-hidden", "true"); d.body.prepend(b); }
      if (!d.querySelector(".lm-grain")) { const g = d.createElement("div"); g.className = "lm-grain"; g.setAttribute("aria-hidden", "true"); d.querySelector(".lm-bg").after(g); }
    };
    d.body ? add() : d.addEventListener("DOMContentLoaded", add);
    const n = navigator, c = n.connection || {};
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || c.saveData || (n.deviceMemory && n.deviceMemory <= 2) || (n.hardwareConcurrency && n.hardwareConcurrency <= 2)) { root.classList.add("lm-still"); return; }
    d.addEventListener("visibilitychange", () => root.classList.toggle("lm-paused", d.hidden));
    // watchdog: sample ~90 frames after load; if the median frame is slower than 33 ms, stop the drift for this visit
    addEventListener("load", () => {
      if (d.hidden) return;
      const ts = []; let last = 0;
      const tick = t => { if (last) ts.push(t - last); last = t;
        if (ts.length < 90) return requestAnimationFrame(tick);
        ts.sort((a, b) => a - b); const med = ts[ts.length >> 1];
        root.dataset.lmFrame = med.toFixed(1);
        if (med > 33) root.classList.add("lm-still"); };
      setTimeout(() => requestAnimationFrame(tick), 600);
    });
  } catch (_) {}
})();
