/* BEJÚ founder CRM: loads the heavy page files only when they are needed (SIMAS 12-13: "the whole CRM loads very slow").
   Home needs crm.js, side.js and a few small files. Everything else (the Samples, Funnel, Performance and Clients pages, the
   report renderer, the Expenses carry-over and the BEJÚ Line) is a <link rel="lazy" data-lz="id" href="file.js?v=..."> in index.html.
   That tag is the one place the file name and its ?v= key live, so update.js still sees a new version (it reads every link[href]).
   BEJU_LAZY.need("clients") resolves when the files of that group have run, and REJECTS if one cannot be fetched: the page shows its own
   "Couldn't load this page" + Try again, and the next need() fetches the missing file again (a failed file is never remembered).
   Home warms the Talk button. Other groups start on navigation intent or first use.
   Order inside a group does not matter: the files only read each other's globals when a page opens, never while loading. */
(() => {
"use strict";
const GROUPS = {
  clients: ["clientboard", "cycles", "health", "cycles-style", "samples-style"],
  samples: ["samples", "samples-style"],
  funnel: ["clientboard", "funnel", "samples-style", "funnel-style"],
  perf: ["report", "clientboard", "perf", "report-style", "samples-style", "perf-style"],
  expenses: ["expcarry"],
  line: ["line"],
};
const IDLE = ["line"];   // the Talk button first: it sits on Home
const WAIT = 25000;
const P = Object.create(null);
function one(id) {
  if (P[id]) return P[id];
  const link = document.querySelector('link[data-lz="' + id + '"]');
  const href = link?.getAttribute("href");
  // Activate CSS in place so the original cascade and update.js manifest stay intact.
  if (href && id.endsWith("-style")) {
    return P[id] = new Promise((ok, no) => {
      const finish = loaded => {
        clearTimeout(timer);
        link.onload = link.onerror = null;
        if (loaded) return ok();
        link.rel = "lazy";
        delete P[id];
        no(new Error("Could not load " + id + ". Check your connection."));
      };
      const timer = setTimeout(() => finish(false), WAIT);
      link.onload = () => finish(true);
      link.onerror = () => finish(false);
      link.rel = "stylesheet";
    });
  }
  if (!href) return Promise.reject(new Error("No script is listed for " + id + "."));
  return (P[id] = new Promise((ok, no) => {
    const s = document.createElement("script"), fail = why => { clearTimeout(t); s.remove(); delete P[id]; no(new Error(why)); };
    const t = setTimeout(() => fail("Loading " + id + " took too long. Check your connection."), WAIT);
    s.src = href; s.async = true;
    s.onload = () => { clearTimeout(t); ok(); };
    s.onerror = () => fail("Could not load " + id + ". Check your connection.");
    document.head.append(s);
  }));
}
const need = group => Promise.all((GROUPS[group] || [group]).map(one)).then(() => undefined);
function anticipate(event) {
  const group = event.target.closest?.("a[data-nav]")?.dataset.nav;
  if (group && Object.hasOwn(GROUPS, group)) need(group).catch(() => {});
}
document.addEventListener("pointerover", anticipate);
document.addEventListener("focusin", anticipate);
/* tell the service worker (sw.js) which files this visit used, so the next visit reads them from its cache instead of asking the network */
function remember() {
  try {
    const sw = navigator.serviceWorker; if (!sw) return;
    const urls = performance.getEntriesByType("resource").map(r => r.name).filter(u => u.indexOf(location.origin) === 0);
    sw.ready.then(r => { if (r.active) r.active.postMessage({ type: "beju-cache", urls }); }).catch(() => {});
  } catch {}
}
let warming = false, done = false, armed = false, retryT = null;
const TRIES = Object.create(null), MAXTRY = 4;   // a file the idle loader could not fetch is tried again later (5 s, 15 s, 45 s), then left to need() and the next "online"
function warm() {
  if (warming || done || window.__BEJU_LAZY_NOWARM) return; warming = true; clearTimeout(retryT); let i = 0, bad = 0;   // __BEJU_LAZY_NOWARM: test hook (like update.js's __BEJU_UPD)
  const next = () => {
    if (i >= IDLE.length) {
      warming = false;
      if (!bad) { done = true; setTimeout(remember, 1500); return; }
      const n = Math.max(...IDLE.map(x => TRIES[x] || 0));
      if (n < MAXTRY) retryT = setTimeout(warm, Math.min((window.__BEJU_LAZY_RETRY_MS || 5000) * Math.pow(3, n - 1), 60000));
      return;
    }
    const id = IDLE[i++];
    if ((TRIES[id] || 0) >= MAXTRY) { bad++; return next(); }
    const go = () => one(id).then(() => { delete TRIES[id]; }, () => { TRIES[id] = (TRIES[id] || 0) + 1; bad++; }).then(() => setTimeout(next, 250));
    if (document.hidden) { addEventListener("visibilitychange", function f() { if (!document.hidden) { removeEventListener("visibilitychange", f); go(); } }); return; }
    window.requestIdleCallback ? requestIdleCallback(go, { timeout: 6000 }) : setTimeout(go, 2000);
  };
  next();
}
addEventListener("online", () => { for (const k in TRIES) delete TRIES[k]; if (!warming && !done && armed) warm(); });   // back online: start over
addEventListener("beju-crm:data", () => { armed = true; setTimeout(warm, 1500); setTimeout(remember, 5000); }, { once: true });   // crm.js fires this after every render; the first one = Home has its data
window.BEJU_LAZY = { need, warm, remember, ids: () => Object.keys(P), tries: () => ({ ...TRIES }) };
})();
