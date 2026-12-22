/* BEJÚ founder CRM service worker (BENAS 11-25, iPhone notifications). Scope: /crm/. Two jobs: Web Push, and (12-13 speed) a cache so
   the 2nd visit does not ask the network about ~40 files.
   CACHE (fetch handler): ONLY same-origin GET requests for a script / stylesheet / image / font. A file whose URL carries ?v=<key> is
   cache-first: that URL is one fixed version (every deploy bumps the key, update.js relies on it), so the cached copy is the right one.
   When a new key for the same file arrives, the old keys of that file are deleted (the cache never grows past one copy per file).
   A file with no ?v= (fonts, icons, the logo) is stale-while-revalidate: shown from the cache, refreshed behind it.
   NEVER cached: the page itself (index.html, any navigation), sw.js, and any request to another origin (the database, the CDN script),
   so a deploy is always seen: index.html comes from the network, carries the new keys, and update.js reloads the tab.
   push: shows the notification the server sent {title, body, tag, url, event}. iOS requires every push to show one, so a
     malformed payload still shows a plain "BEJÚ CRM" notification.
   notificationclick: focuses an open CRM window and tells it where to go (push.js opens the page / card); with no window open, opens the url.
   The url is relative to /crm/ (e.g. "?p=todos"). Nothing sensitive goes in a payload: a first name or an amount. */
"use strict";
const ICON = "icon-192.png";
const CACHE = "beju-crm-assets-35";   // change the number to throw every cached file away

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil((async () => {
  try { for (const k of await caches.keys()) if (k.startsWith("beju-crm-assets-") && k !== CACHE) await caches.delete(k); } catch {}
  await self.clients.claim();
})()));

const ASSET = /\.(?:js|css|png|jpe?g|svg|ico|woff2?)$/i;
self.addEventListener("fetch", e => {
  const r = e.request; if (r.method !== "GET" || r.mode === "navigate") return;
  const u = new URL(r.url); if (u.origin !== self.location.origin || !ASSET.test(u.pathname) || /\/sw\.js$/.test(u.pathname)) return;
  e.respondWith(/[?&]v=/.test(u.search) ? cacheFirst(e, r, u) : staleWhileRevalidate(e, r));
});
async function keep(c, r, res, u) {
  if (!res || !res.ok || res.type !== "basic") return;
  await c.put(r, res.clone());
  if (u) for (const k of await c.keys()) { const x = new URL(k.url); if (x.pathname === u.pathname && x.search !== u.search) await c.delete(k); }   // older keys of this file
}
/* the page tells the worker which files it just used (lazy.js, performance entries): the first visit's files were fetched before this worker
   controlled the page, so they are stored from the browser's own copy now (cache: "force-cache" = no new download when it is still held) */
self.addEventListener("message", e => {
  const m = e.data; if (!m || m.type !== "beju-cache" || !Array.isArray(m.urls)) return;
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    for (const raw of m.urls.slice(0, 90)) {
      try {
        const u = new URL(String(raw), self.location.href); if (u.origin !== self.location.origin || !ASSET.test(u.pathname) || /\/sw\.js$/.test(u.pathname)) continue;
        const req = new Request(u.href); if (await c.match(req, { ignoreVary: true })) continue;
        await keep(c, req, await fetch(req, { cache: "force-cache" }), /[?&]v=/.test(u.search) ? u : null);
      } catch {}
    }
  })());
});
async function cacheFirst(e, r, u) {
  let c; try { c = await caches.open(CACHE); const hit = await c.match(r, { ignoreVary: true }); if (hit) return hit; } catch {}
  const res = await fetch(r);
  if (c) e.waitUntil(keep(c, r, res, u).catch(() => {}));   // the page gets the file now; the copy is stored behind it
  return res;
}
async function staleWhileRevalidate(e, r) {
  let c, hit; try { c = await caches.open(CACHE); hit = await c.match(r, { ignoreVary: true }); } catch {}
  const net = fetch(r).then(res => { if (c) e.waitUntil(keep(c, r, res, null).catch(() => {})); return res; });
  if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
  return net;
}

self.addEventListener("push", e => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { try { m = { body: e.data.text() }; } catch { m = {}; } }
  const title = String(m.title || "BEJÚ CRM").slice(0, 120);
  const opts = {
    body: String(m.body || "").slice(0, 200),
    icon: ICON, badge: ICON,
    tag: m.tag ? String(m.tag) : undefined,   // same tag = the phone replaces instead of stacking
    renotify: !!m.tag,
    data: { url: typeof m.url === "string" ? m.url : "./", event: m.event || "" },
  };
  e.waitUntil(self.registration.showNotification(title, opts));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  let u; try { u = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope); } catch { u = null; }
  const sc = new URL(self.registration.scope);
  if (!u || u.origin !== sc.origin || !u.pathname.startsWith(sc.pathname)) u = sc;   // only this app's own pages (a push payload can't open another site)
  const url = u.href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const mine = wins.find(w => w.url.startsWith(self.registration.scope));
    if (mine) {
      try { await mine.focus(); } catch {}
      mine.postMessage({ type: "beju-open", url });
      return;
    }
    await self.clients.openWindow(url);
  })());
});
