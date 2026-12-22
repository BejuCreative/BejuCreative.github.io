/* BEJÚ founder CRM on a phone (12-22): a very long list shows its first rows and a "Show more" button. Slack was 67,000 px long, Activity 30,000,
   To-dos 24,000 (228 done cards). Wide screens are not touched. The rows stay in the page (class fold-x), so every click handler keeps working. */
(() => {
"use strict";
const LISTS = [[".sl-list", ".sl-m", 12], [".w2a-list", "li", 40], [".dl-list", ".dl-card", 15], [".sd-c-done", ".sd-card", 10]];
const el = document.getElementById("spage"), PHONE = matchMedia("(max-width:700px)"), OPEN = new Map();   // list -> rows shown, kept over a redraw
let T = 0;
function fold() {
  T = 0;
  for (const [box, row, n] of LISTS) el.querySelectorAll(box).forEach((b, i) => {
    const rows = [...b.children].filter(r => r.matches(row)), key = location.search.replace(/[?&]ts=[^&]*/, "") + box + i;
    let show = PHONE.matches ? OPEN.get(key) || n : Infinity;
    const at = rows.findIndex(r => r.classList.contains("flash") || r.contains(document.activeElement));   // the row a notification points at
    if (at >= show) { show = at + 1; OPEN.set(key, show); }
    rows.forEach((r, k) => { if (r.classList.contains("fold-x") !== k >= show) r.classList.toggle("fold-x", k >= show); });
    const left = rows.length - show, host = b.tagName === "SECTION" ? b : b.parentElement;
    let m = host.querySelector(`:scope>.fold-m[data-i="${i}"]`);
    if (!(left > 0)) { if (m) m.remove(); return; }
    if (!m) { m = document.createElement("button"); m.type = "button"; m.className = "fold-m"; m.dataset.i = i; b === host ? b.append(m) : b.after(m); }
    const t = `Show ${Math.min(left, n * 2)} more (${left} left)`; if (m.textContent !== t) m.textContent = t;
    m.onclick = () => { OPEN.set(key, show + n * 2); fold(); };
  });
}
if (!el) return;
const soon = () => { if (!T) T = requestAnimationFrame(fold); };
new MutationObserver(soon).observe(el, { childList: true, subtree: true });
PHONE.addEventListener("change", soon);
})();
