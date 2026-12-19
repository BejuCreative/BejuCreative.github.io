/* BEJÚ founder CRM: client-health strip at the top of the Clients page (MAIN for SIMAS 12-05: keep every paying client happy).
   Reads public.client_health (founders-only RLS; written daily 09:00 by scripts/client_health.py: one row per paying client).
   Shows 🔴 at risk first, then 🟡 slipping, one line each: why + one small "delight" idea. Green clients fold into one count line.
   Read-only: nothing here writes or sends. side.js calls window.BEJU_HEALTH_STRIP(pageEl, sb) after it paints the Clients page.
   CSP: no inline styles; look in health.css. */
(() => {
"use strict";
const esc = s => String(s ?? "").replace(/[&<>"'`]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" }[c]));
const ago = t => { const h = Math.round((Date.now() - new Date(t)) / 36e5); return h < 1 ? "just now" : h < 48 ? `${h} h ago` : `${Math.round(h / 24)} d ago`; };
const RANK = { "🔴": 0, "🟡": 1, "🟢": 2 };
let busy = false;

async function strip(el, sb) {
  if (!el || !sb || busy) return;
  busy = true;
  try {
    const { data, error } = await sb.from("client_health").select("name,status,data,checked_at");
    if (error || !data || !data.length) return;
    const rows = data.slice().sort((a, b) => (RANK[a.status] ?? 3) - (RANK[b.status] ?? 3) || a.name.localeCompare(b.name));
    const flag = rows.filter(r => r.status !== "🟢"), green = rows.filter(r => r.status === "🟢");
    const red = flag.filter(r => r.status === "🔴"), amb = flag.filter(r => r.status !== "🔴");   // 12-19 wave 2: at risk shown, slipping folded (fewer words)
    const n = s => rows.filter(r => r.status === s).length;
    const line = r => {
      const d = r.data || {}, why = (d.reasons || []).join(" · ");
      return `<li class="ch-r ${r.status === "🔴" ? "ch-red" : "ch-amb"}"><span class="ch-dot" aria-hidden="true">${r.status}</span>` +
        `<span class="ch-main"><strong>${esc(r.name)}</strong><span class="ch-why">${esc(why)}</span></span>` +
        `<span class="ch-idea" title="Delight idea">✨ ${esc(d.delight || "")}</span></li>`;
    };
    const html = `<section class="ch card" aria-label="Client health">` +
      `<div class="ch-h"><h2>Client health</h2><span class="ch-sum"><b class="dn">${n("🔴")}</b> at risk · <b class="wn">${n("🟡")}</b> slipping · <b class="up">${n("🟢")}</b> on track</span>` +
      `<span class="ch-at">checked ${esc(ago(rows[0].checked_at))}</span></div>` +
      (red.length ? `<ul class="ch-list">${red.map(line).join("")}</ul>` : flag.length ? "" : `<p class="ch-ok">Every paying client is on track.</p>`) +
      (amb.length ? `<details class="ch-more"><summary>${amb.length} slipping</summary><ul class="ch-list">${amb.map(line).join("")}</ul></details>` : "") +
      (green.length ? `<p class="ch-green">On track: ${esc(green.map(r => r.name).join(", "))}</p>` : "") + `</section>`;
    el.querySelector(".ch")?.remove();
    const head = el.querySelector(".cl-hero") || el.querySelector(".sp-h");   // 12-19 wave 2: MRR / Shorts owed / Need attention stay on top
    if (head) head.insertAdjacentHTML("afterend", html); else el.insertAdjacentHTML("afterbegin", html);
  } catch (e) { /* the strip is extra: a failed read never breaks the Clients page */ }
  finally { busy = false; }
}
window.BEJU_HEALTH_STRIP = strip;
})();
