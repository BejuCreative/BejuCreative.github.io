/* Applies the saved look before the first paint (CSP allows no inline script). crm.js owns the picker.
   11-24 (BENAS, phone app): the page background, the browser / home-screen theme colour and the iOS status bar follow the look from
   the first frame (CSSOM, allowed by the CSP), so a launch from the home screen never flashes white. */
/* 12-07 harden: anti-clickjacking. GitHub Pages cannot send X-Frame-Options, and CSP frame-ancestors is ignored in a <meta>, so the
   page hides itself and tries to break out when it is loaded inside a frame. try/catch: a sandboxed frame blocks the navigation. */
if (window.top !== window.self) { document.documentElement.style.display = "none"; try { window.top.location = window.self.location.href; } catch (e) {} }
(function () {
  var MODE = { frost: "light", graphite: "dark", forest: "dark", ocean: "dark", sunset: "dark" }, t = null, m = null;
  var BG = { frost: "#eef1f8", graphite: "#0b0c0e", forest: "#070805", ocean: "#041226", sunset: "#1a0e16" };
  try { t = localStorage.getItem("beju-crm-look"); m = localStorage.getItem("beju-crm-motion"); } catch (e) {}
  /* 12-21 (Simas): the new navy menu lives on the light look; show it once on every device, Look can switch back after. */
  try { if (!localStorage.getItem("beju-crm-navy1221")) { t = "frost"; localStorage.setItem("beju-crm-look", t); localStorage.setItem("beju-crm-navy1221", "1"); } } catch (e) {}
  if (!MODE[t]) t = "frost";
  var h = document.documentElement;
  h.dataset.theme = t; h.dataset.mode = MODE[t]; h.dataset.motion = m === "calm" ? "calm" : "full";
  h.style.backgroundColor = BG[t];
  /* 12-07 speed (CLS 0.43): no saved login on this device = the login card shows from the first paint (crm.css), instead of the
     loading skeleton being swapped for it. crm.js's first show() removes the flag. Login links (#access_token, ?code=) keep the skeleton. */
  try {
    var has = false;
    for (var i = 0; i < localStorage.length; i++) if (/^sb-.+-auth-token$/.test(localStorage.key(i) || "")) { has = true; break; }
    if (!has && !/access_token=|refresh_token=|[?&#]code=|error_description=/.test(location.hash + location.search)) h.dataset.auth = "out";
  } catch (e) {}
  var tc = document.querySelector('meta[name="theme-color"]'), sb = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  if (tc) tc.content = BG[t];
  if (sb) sb.content = MODE[t] === "dark" ? "black-translucent" : "default";   // dark looks run under the status bar (white text on the dark page)
})();
