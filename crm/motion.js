/* motion.js: CRM round 4 motion helpers (Simas 12-19). Read crm/DS.md. window.BEJU_MOTION.
   Rules: every effect is a CSS class from ds.css (transform / opacity only, < 400 ms; confetti is the one longer burst),
   no inline style strings (only el.style.setProperty on --ds-* custom properties, which the CSP allows),
   and nothing moves when the OS asks for reduced motion or the Look menu is set to "calm".
   Pages only add classes / data attributes; a MutationObserver on <body> wires new nodes (scan). */
(function () {
  "use strict";
  var D = document, H = D.documentElement, W = window;
  var RMQ = W.matchMedia ? W.matchMedia("(prefers-reduced-motion: reduce)") : null;
  var PHONE = W.matchMedia ? W.matchMedia("(max-width: 600px)") : null;
  function calm() { return !!(RMQ && RMQ.matches) || H.dataset.motion === "calm"; }
  function raf(f) { return W.requestAnimationFrame(f); }
  /* re-trigger a one-shot animation class: remove, then add on the next frame (no forced reflow) */
  function flash(el, cls, ms) {
    if (!el || calm()) return;
    el.classList.remove(cls);
    raf(function () { raf(function () { el.classList.add(cls); setTimeout(function () { el.classList.remove(cls); }, ms); }); });
  }

  /* ---------- numbers ---------- */
  var NUM = /-?\d[\d,]*(\.\d+)?/;
  var LAST = new Map();          // data-count key -> last text shown (so a re-render with the same value does not replay)
  var SEEN = new WeakSet();      // elements already handled
  var RUN = new WeakMap();       // element -> {node, final} while a count runs, so a second call never reads a half-counted value
  function settle(el) { var r = RUN.get(el); if (r) { r.node.nodeValue = r.final; RUN.delete(el); el._dsCount = null; } }
  function numText(el) {          // first text node that holds a number (keeps child elements such as <small>)
    var w = D.createTreeWalker(el, NodeFilter.SHOW_TEXT, null), n;
    while ((n = w.nextNode())) if (NUM.test(n.nodeValue)) return n;
    return null;
  }
  function parse(s) {
    var m = s.match(NUM); if (!m) return null;
    var v = parseFloat(m[0].replace(/,/g, "")); if (!isFinite(v)) return null;
    return { v: v, dec: m[1] ? m[1].length - 1 : 0, comma: m[0].indexOf(",") > -1, pre: s.slice(0, m.index), post: s.slice(m.index + m[0].length) };
  }
  /* countUp(el, from?): counts the number in el from `from` (default 0) to the number already rendered there, then
     puts back the EXACT original text. Text without a digit ("—", "no data") is left alone. */
  function countUp(el, from) {
    if (!el) return;
    settle(el);
    var node = numText(el); if (!node) return;
    var final = node.nodeValue, p = parse(final); if (!p) return;
    var a = typeof from === "number" && isFinite(from) ? from : 0;
    if (calm() || a === p.v) return;
    var fmt = function (x) {
      var t = p.comma ? Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: p.dec, maximumFractionDigits: p.dec }) : Math.abs(x).toFixed(p.dec);
      return (x < 0 ? "-" : "") + t;
    };
    var t0 = 0, dur = 380, tok = {}; el._dsCount = tok; RUN.set(el, { node: node, final: final });
    el.classList.add("ds-pop"); setTimeout(function () { el.classList.remove("ds-pop"); }, 400);
    raf(function step(t) {
      if (el._dsCount !== tok) return;
      if (!node.isConnected) { RUN.delete(el); return; }
      if (!t0) t0 = t;
      var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      if (k < 1) { node.nodeValue = p.pre + fmt(a + (p.v - a) * e) + p.post; raf(step); }
      else { node.nodeValue = final; RUN.delete(el); }
    });
  }
  function autoCount(el) {
    settle(el);
    var key = el.dataset.count, txt = el.textContent.trim();
    if (key) {
      var prev = LAST.get(key); LAST.set(key, txt);
      if (prev === txt) return;                                   // same value re-rendered: stay still
      if (prev !== undefined) { var pp = parse(prev); countUp(el, pp ? pp.v : 0); return; }
    } else if (SEEN.has(el)) return;
    SEEN.add(el); countUp(el, 0);
  }
  function numberPop(el) { flash(el, "ds-pop", 400); }

  /* ---------- text ---------- */
  function textSwap(el, text) {
    if (!el) return;
    text = String(text);
    if (el.textContent === text) return;
    if (calm()) { el.textContent = text; return; }
    var tok = {}; el._dsSwap = tok;
    el.classList.remove("ds-swap-in"); el.classList.add("ds-swap-out");
    setTimeout(function () {
      if (el._dsSwap !== tok) return;
      el.textContent = text; el.classList.remove("ds-swap-out"); el.classList.add("ds-swap-in");
      setTimeout(function () { if (el._dsSwap === tok) el.classList.remove("ds-swap-in"); }, 240);
    }, 140);
  }
  /* textReveal(el): words rise in one after another. Plain-text elements only; anything with child elements just fades up. */
  function textReveal(el) {
    if (!el || el._dsTr || calm()) return;
    el._dsTr = 1;
    if (el.children.length || el.textContent.length > 240) { flash(el, "ds-enter", 420); return; }
    var words = el.textContent.split(/(\s+)/), f = D.createDocumentFragment(), i = 0;
    words.forEach(function (w) {
      if (!w) return;
      if (/^\s+$/.test(w)) { f.appendChild(D.createTextNode(w)); return; }
      var s = D.createElement("span"); s.className = "ds-tr-w"; s.textContent = w; s.style.setProperty("--ds-i", String(i++)); f.appendChild(s);
    });
    el.textContent = ""; el.appendChild(f);
  }

  /* ---------- skeleton -> reveal ---------- */
  function skeleton(el) { if (el) el.classList.add("ds-skel"); }
  function reveal(el, i) {
    if (!el) return;
    el.classList.remove("ds-skel");
    if (calm()) return;
    if (i) el.style.setProperty("--ds-i", String(i));
    el.classList.add("ds-reveal");
    setTimeout(function () { el.classList.remove("ds-reveal"); }, 400 + (i || 0) * 40);
  }
  function stagger(root) {                                           // [data-stagger]: its children rise in, 40 ms apart (max 12)
    if (!root || root._dsSt) return; root._dsSt = 1;
    if (calm()) return;
    Array.prototype.slice.call(root.children, 0, 12).forEach(function (c, i) { reveal(c, i); });
  }

  /* ---------- success, error ---------- */
  function successCheck(el, big) {
    var s = D.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "ds-check" + (big ? " lg" : "")); s.setAttribute("aria-hidden", "true");
    s.innerHTML = '<circle cx="12" cy="12" r="11"/><path d="M7 12.5l3.2 3.2L17 9"/>';
    if (el) el.appendChild(s);
    return s;
  }
  function shake(el) { flash(el, "ds-shake", 380); }

  /* ---------- confetti: REAL wins only (a payment arrived, a renewal was paid). Own canvas, gone after ~1 s. ---------- */
  var FX = null;
  var HUES = ["#3d5afe", "#8b5cf6", "#ec4899", "#f59e0b", "#16a34a", "#0ea5e9", "#ef4444"];
  function confetti(x, y) {
    if (calm()) return;
    if (x && x.getBoundingClientRect) { var r = x.getBoundingClientRect(); y = r.top + r.height / 2; x = r.left + r.width / 2; }
    if (typeof x !== "number") { x = W.innerWidth / 2; y = W.innerHeight / 3; }
    if (!FX) { FX = D.createElement("canvas"); FX.className = "ds-fx"; FX.setAttribute("aria-hidden", "true"); D.body.appendChild(FX); }
    var dpr = Math.min(2, W.devicePixelRatio || 1), cw = W.innerWidth, ch = W.innerHeight;
    FX.width = cw * dpr; FX.height = ch * dpr; FX.hidden = false;
    var c = FX.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    var P = [];
    for (var i = 0; i < 90; i++) {
      var a = Math.random() * Math.PI * 2, v = 4 + Math.random() * 7;
      P.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 5, r: Math.random() * 6.28, vr: (Math.random() - .5) * .4,
        w: 5 + Math.random() * 5, h: 3 + Math.random() * 4, c: HUES[i % HUES.length] });
    }
    var t0 = 0, life = 1100, tok = {}; FX._tok = tok;
    raf(function step(t) {
      if (FX._tok !== tok) return;
      if (!t0) t0 = t;
      var k = (t - t0) / life;
      c.clearRect(0, 0, cw, ch);
      if (k >= 1) { FX.hidden = true; return; }
      c.globalAlpha = k > .7 ? (1 - k) / .3 : 1;
      P.forEach(function (p) {
        p.vy += .32; p.vx *= .985; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        c.save(); c.translate(p.x, p.y); c.rotate(p.r); c.fillStyle = p.c; c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); c.restore();
      });
      raf(step);
    });
  }

  /* ---------- plus-reveal, icon swap, dropdown ---------- */
  function plusToggle(box, open) {
    if (!box) return;
    var on = typeof open === "boolean" ? open : !box.classList.contains("is-open");
    box.classList.toggle("is-open", on);
    var b = box.querySelector(".ds-plus-btn"); if (b) b.setAttribute("aria-expanded", on ? "true" : "false");
    if (on) { var f = box.querySelector(".ds-plus-body input, .ds-plus-body textarea, .ds-plus-body select"); if (f) setTimeout(function () { f.focus(); }, calm() ? 0 : 120); }
  }
  function iconSwap(el, toB) {
    if (!el) return;
    var on = typeof toB === "boolean" ? toB : !el.classList.contains("is-b");
    el.classList.toggle("is-b", on);
  }

  /* ---------- 3D tilt on [data-tilt] (mouse only; data-tilt="4" = max 4 deg, default and cap 6) ---------- */
  var TILTED = new WeakSet();
  function tilt(el) {
    if (!el || TILTED.has(el)) return; TILTED.add(el);
    var rect = null, pend = false, px = 0, py = 0;
    var max = Math.min(6, parseFloat(el.dataset.tilt) || 6);
    el.addEventListener("pointerenter", function (e) { if (e.pointerType !== "mouse" || calm()) return; rect = el.getBoundingClientRect(); el.classList.add("is-tilting"); });
    el.addEventListener("pointermove", function (e) {
      if (!rect) return; px = e.clientX; py = e.clientY;
      if (pend) return; pend = true;
      raf(function () {
        pend = false; if (!rect) return;
        var nx = (px - rect.left) / rect.width, ny = (py - rect.top) / rect.height;
        el.style.setProperty("--ds-ry", ((nx - .5) * 2 * max).toFixed(2) + "deg");
        el.style.setProperty("--ds-rx", ((.5 - ny) * 2 * max).toFixed(2) + "deg");
        el.style.setProperty("--ds-gx", (nx * 100).toFixed(1) + "%"); el.style.setProperty("--ds-gy", (ny * 100).toFixed(1) + "%");
      });
    });
    el.addEventListener("pointerleave", function () {
      rect = null; el.classList.remove("is-tilting");
      el.style.setProperty("--ds-rx", "0deg"); el.style.setProperty("--ds-ry", "0deg");
    });
  }

  /* ---------- input clear with dissolve (.ds-field with an <input> and a [data-clear] button) ---------- */
  function syncField(inp) {
    var f = inp && inp.closest(".ds-field"); if (!f) return;
    f.classList.toggle("has-value", !!inp.value);
    /* an empty field's clear button is invisible: keep it out of the tab order and away from screen readers */
    f.querySelectorAll("[data-clear]").forEach(function (x) { if (inp.value) { x.removeAttribute("tabindex"); x.removeAttribute("aria-hidden"); } else { x.tabIndex = -1; x.setAttribute("aria-hidden", "true"); } });
  }
  function clearInput(inp) {
    if (!inp) return;
    var done = function () {
      inp.classList.remove("ds-dissolve"); inp.value = ""; syncField(inp);
      inp.dispatchEvent(new Event("input", { bubbles: true })); inp.focus();
    };
    if (calm() || !inp.value) { done(); return; }
    inp.classList.add("ds-dissolve"); setTimeout(done, 250);
  }

  /* ---------- progress bars: <span class="ds-bar" data-pct="31"><i></i></span> (0..100, clamped) ---------- */
  function bar(el, pct) {
    if (!el) return;
    var v = parseFloat(pct != null ? pct : el.dataset.pct); if (!isFinite(v)) v = 0;
    v = Math.max(0, Math.min(100, v));
    var i = el.querySelector("i") || el.appendChild(D.createElement("i"));
    i.style.setProperty("--p", v + "%");
  }

  /* ---------- tabs: the sliding indicator under the selected tab ---------- */
  function tabs(box) {
    if (!box) return;
    var ind = box.querySelector(":scope > .ds-tabs-ind");
    if (!ind) { ind = D.createElement("i"); ind.className = "ds-tabs-ind"; ind.setAttribute("aria-hidden", "true"); box.insertBefore(ind, box.firstChild); box.classList.add("has-ind"); }
    var on = box.querySelector(':scope > [aria-selected="true"], :scope > [aria-current="page"], :scope > .on');
    if (!on) { ind.hidden = true; return; }
    ind.hidden = false;
    box.style.setProperty("--ds-ti-x", on.offsetLeft + "px"); box.style.setProperty("--ds-ti-w", on.offsetWidth + "px");
  }

  /* ---------- right panel / phone sheet ---------- */
  var BACK = null, STACK = [];
  var KEYED = false;                     /* last input was a key (not a pointer): openPanel shows the focus ring only then */
  D.addEventListener("keydown", function () { KEYED = true; }, true);
  D.addEventListener("pointerdown", function () { KEYED = false; }, true);
  function backdrop() {
    if (!BACK) { BACK = D.createElement("div"); BACK.className = "ds-backdrop"; BACK.hidden = true; D.body.appendChild(BACK); BACK.addEventListener("click", function () { closePanel(); }); }
    return BACK;
  }
  /* panel(id, wide?): the ONE panel with this id, created once in <body> (page re-renders of #spage never touch it).
     Fill panel.querySelector(".ds-panel-t") (title) and ".ds-panel-b" (body), then openPanel(panel). */
  function panel(id, wide) {
    var p = D.getElementById(id);
    if (p) return p;
    p = D.createElement("aside"); p.id = id; p.className = "ds-panel" + (wide ? " is-wide" : ""); p.hidden = true;
    p.setAttribute("role", "dialog"); p.setAttribute("aria-modal", "true"); p.setAttribute("aria-labelledby", id + "-t");
    p.innerHTML = '<header class="ds-panel-h"><span class="ds-grab" aria-hidden="true"></span><span class="ds-panel-lead"></span><h2 class="ds-panel-t" id="' + id + '-t"></h2>' +
      '<button type="button" class="ds-iconbtn" data-ds-close aria-label="Close">' + (W.BEJU_ICON ? W.BEJU_ICON("x") : "×") + '</button></header><div class="ds-panel-b"></div>';
    D.body.appendChild(p);
    return p;
  }
  /* openPanel(panelEl, {onClose, focus}): shows a .ds-panel. A panel found inside the page is moved to <body> first. */
  function openPanel(p, o) {
    if (!p) return;
    o = o || {};
    if (p.parentNode !== D.body) D.body.appendChild(p);
    if (STACK.indexOf(p) < 0) STACK.push(p);
    p._dsOpts = o; p._dsBack = D.activeElement;
    if (!p.hasAttribute("tabindex")) p.setAttribute("tabindex", "-1");
    var b = backdrop(); b.hidden = false; p.hidden = false; H.classList.add("ds-lock");
    p.style.setProperty("--ds-drag", "0px");
    raf(function () { raf(function () { b.classList.add("is-open"); p.classList.add("is-open"); }); });
    /* focusVisible:false = no ring on the first focus when the panel opens by click or deep link; Tab shows it as usual */
    setTimeout(function () { var f = o.focus || p.querySelector("[autofocus]") || p; try { f.focus({ preventScroll: true, focusVisible: KEYED }); } catch (e) {} }, calm() ? 0 : 60);
  }
  function closePanel(p) {
    p = p || STACK[STACK.length - 1];
    if (!p || !p.classList.contains("is-open")) return;
    STACK = STACK.filter(function (x) { return x !== p; });
    p.classList.remove("is-open", "is-dragging");
    if (!STACK.length && BACK) BACK.classList.remove("is-open");
    setTimeout(function () {
      if (p.classList.contains("is-open")) return;
      p.hidden = true;
      if (!STACK.length) { if (BACK) BACK.hidden = true; H.classList.remove("ds-lock"); }
    }, calm() ? 0 : 360);
    var back = p._dsBack; if (back && back.focus && D.contains(back)) try { back.focus({ preventScroll: true }); } catch (e) {}
    var o = p._dsOpts || {}; if (typeof o.onClose === "function") o.onClose();
    p.dispatchEvent(new CustomEvent("ds:close", { bubbles: true }));
  }
  /* phone: drag the panel head down to close (past 110 px) */
  D.addEventListener("pointerdown", function (e) {
    var h = e.target.closest && e.target.closest(".ds-panel.is-open .ds-panel-h");
    if (!h || !PHONE || !PHONE.matches || e.target.closest("button, a, input, select, textarea")) return;
    var p = h.closest(".ds-panel"), y0 = e.clientY, dy = 0;
    p.classList.add("is-dragging");
    var mv = function (ev) { dy = Math.max(0, ev.clientY - y0); p.style.setProperty("--ds-drag", dy + "px"); };
    var up = function () {
      D.removeEventListener("pointermove", mv); D.removeEventListener("pointerup", up); D.removeEventListener("pointercancel", up);
      p.classList.remove("is-dragging"); p.style.setProperty("--ds-drag", "0px");
      if (dy > 110) closePanel(p);
    };
    D.addEventListener("pointermove", mv); D.addEventListener("pointerup", up); D.addEventListener("pointercancel", up);
  });

  /* ---------- delegated events ---------- */
  D.addEventListener("click", function (e) {
    var t = e.target; if (!t.closest) return;
    var x;
    if ((x = t.closest(".ds-panel [data-ds-close]"))) { closePanel(x.closest(".ds-panel")); return; }
    if ((x = t.closest(".ds-plus > .ds-plus-btn"))) { e.preventDefault(); plusToggle(x.parentNode); return; }
    if ((x = t.closest(".ds-field [data-clear]"))) { e.preventDefault(); clearInput(x.closest(".ds-field").querySelector("input")); return; }
    if ((x = t.closest(".ds-iswap[data-toggle]"))) iconSwap(x);
    if ((x = t.closest(".ds-tabs"))) { var box = x; setTimeout(function () { tabs(box); }, 0); }
    D.querySelectorAll("details.ds-drop[open]").forEach(function (d) { if (!d.contains(t) || t.closest(".ds-drop-pop > a, .ds-drop-pop > button")) d.open = false; });
  });
  /* aria-modal panel: Tab and Shift+Tab stay inside the top open panel and wrap (another dialog on top, e.g. Cmd+K, is left alone) */
  var OVER = "#pal:not([hidden]), #veil:not([hidden]), #dlg:not([hidden]), #drawer:not([hidden])", TABBED = 0;
  function topPanel() { var p = STACK[STACK.length - 1]; return p && p.classList.contains("is-open") && !D.querySelector(OVER) ? p : null; }
  function tabbables(p) {
    return Array.prototype.filter.call(p.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'), function (el) {
      return !el.closest("[inert]") && el.getClientRects().length && getComputedStyle(el).visibility !== "hidden";
    });
  }
  function trapTab(e) {
    var p = topPanel(); if (!p) return;
    TABBED = e.shiftKey ? -1 : 1; setTimeout(function () { TABBED = 0; }, 0);
    var l = tabbables(p), a = D.activeElement, i = l.indexOf(a);
    if (!l.length) { e.preventDefault(); p.focus(); return; }
    if (i < 0 && p.contains(a) && a !== p) return;                 /* inside but not in the list (e.g. a radio group): let the browser move, focusin catches an escape */
    if (i < 0 || (e.shiftKey && i === 0) || (!e.shiftKey && i === l.length - 1)) { e.preventDefault(); l[e.shiftKey ? l.length - 1 : 0].focus(); }
  }
  D.addEventListener("focusin", function (e) {
    if (!TABBED) return;
    var p = topPanel(); if (!p || p.contains(e.target) || (e.target.closest && e.target.closest('[aria-modal="true"]'))) return;
    var l = tabbables(p); (l.length ? l[TABBED < 0 ? l.length - 1 : 0] : p).focus();
  });
  D.addEventListener("keydown", function (e) {
    if (e.key === "Tab" && !e.altKey && !e.ctrlKey && !e.metaKey) { trapTab(e); return; }
    if (e.key !== "Escape") return;
    var d = D.querySelector("details.ds-drop[open]"); if (d) { var inD = d.contains(D.activeElement); d.open = false; if (inD) { var sm = d.querySelector("summary"); if (sm) sm.focus(); } return; }   /* focus back on the summary, not <body> (r3 #28) */
    var pl = e.target.closest && e.target.closest(".ds-plus.is-open"); if (pl) { plusToggle(pl, false); return; }
    if (STACK.length && !D.querySelector(OVER)) { e.stopPropagation(); closePanel(); }
  }, true);
  function orphans() {                      /* a panel removed from the page while open: drop the backdrop and the scroll lock */
    var gone = STACK.filter(function (x) { return !x.isConnected; });
    if (!gone.length) return;
    STACK = STACK.filter(function (x) { return x.isConnected; });
    if (!STACK.length) { if (BACK) { BACK.classList.remove("is-open"); BACK.hidden = true; } H.classList.remove("ds-lock"); }
  }
  D.addEventListener("input", function (e) { if (e.target.closest && e.target.closest(".ds-field")) syncField(e.target); });

  /* ---------- auto-wire ---------- */
  function each(root, sel, f) {
    if (root.matches && root.matches(sel)) f(root);
    if (root.querySelectorAll) Array.prototype.forEach.call(root.querySelectorAll(sel), function (x) { f(x); });
  }
  function scan(root) {
    root = root || D.body; if (!root || root.nodeType !== 1) return;
    each(root, "[data-count]", autoCount);
    each(root, "[data-reveal]", textReveal);
    each(root, "[data-stagger]", stagger);
    each(root, "[data-tilt]", tilt);
    each(root, ".ds-tabs", tabs);
    each(root, ".ds-field input", syncField);
    each(root, ".ds-bar[data-pct]", bar);
  }
  var PEND = new Set(), queued = false;
  function flush() { queued = false; var l = Array.from(PEND); PEND.clear(); l.forEach(function (n) { if (n.isConnected) scan(n); }); }
  function watch() {
    scan(D.body);
    new MutationObserver(function (ms) {
      if (STACK.length) orphans();
      for (var i = 0; i < ms.length; i++) for (var j = 0; j < ms[i].addedNodes.length; j++) { var n = ms[i].addedNodes[j]; if (n.nodeType === 1 && !(n.classList && n.classList.contains("ds-tabs-ind"))) PEND.add(n); }
      if (PEND.size && !queued) { queued = true; raf(flush); }
    }).observe(D.body, { childList: true, subtree: true });
    var rt = 0; W.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { D.querySelectorAll(".ds-tabs").forEach(tabs); }, 120); });
  }
  if (D.body) watch(); else D.addEventListener("DOMContentLoaded", watch);

  W.BEJU_MOTION = { calm: calm, scan: scan, countUp: countUp, numberPop: numberPop, textSwap: textSwap, textReveal: textReveal,
    skeleton: skeleton, reveal: reveal, stagger: stagger, successCheck: successCheck, shake: shake, confetti: confetti,
    plusToggle: plusToggle, iconSwap: iconSwap, tilt: tilt, clearInput: clearInput, tabs: tabs, bar: bar, panel: panel, openPanel: openPanel, closePanel: closePanel };
})();
