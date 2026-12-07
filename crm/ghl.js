/* BEJÚ founder CRM: GHL page (?p=ghl). SIMAS 12-07: "we started using GHL, need a tab to track clients who reply there".
   Reads public.crm_panels id='ghl', written every 5 min by scripts/ghl_convos_sync.py (read-only GHL API, no LLM).
   One row per GHL conversation: who, which GHL account, last message, who sent last, how long they have waited on us.
   Only our own sub-account (BEJÚ) alerts after 2 h; a client's account (Ben Kump's) is his own inbox: shown, not ours to answer.
   Registered with side.js through window.BEJU_SIDE_PAGES, so this file loads before side.js. CSP: no inline styles. */
(() => {
"use strict";
let F = "ours", LAST = null;
const hrs = h => h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`;
const ago = iso => { if (!iso) return "—"; const h = (Date.now() - new Date(iso)) / 36e5; return h < 0.02 ? "just now" : hrs(h) + " ago"; };

async function load(A) {
  const r = await A.sb().from("crm_panels").select("data,updated_at").eq("id", "ghl").maybeSingle();
  if (r.error) throw r.error;
  return r.data;
}
function view(d, A) {
  if (!d || !d.data) return `<section class="card sp-card"><p class="mut">No GHL data yet. It arrives with the next sync (every 5 minutes).</p></section>`;
  LAST = d;
  const D = d.data, rows = D.rows || [], lim = D.alert_after_h || 2, live = rows.map(r => ({ ...r, w: r.last_from === "them" && r.last_at && !r.closed ? (Date.now() - new Date(r.last_at)) / 36e5 : 0 }));
  const ours = live.filter(r => r.ours), late = ours.filter(r => r.w >= lim), waiting = ours.filter(r => r.w > 0);
  const locs = (D.locations || []).map(l => l.name);
  const FL = [["ours", `Our clients (BEJÚ) · ${ours.length}`], ...locs.filter(n => !(D.locations.find(l => l.name === n) || {}).ours).map(n => [n, `${n}'s inbox · ${live.filter(r => r.location === n).length}`]), ["all", `All · ${live.length}`]];
  const list = live.filter(r => F === "all" ? true : F === "ours" ? r.ours : r.location === F).sort((a, b) => b.w - a.w || String(b.last_at).localeCompare(String(a.last_at)));
  const row = r => `<tr class="${r.ours && r.w >= lim ? "gh-late" : ""}"><td><b>${A.esc(r.name)}</b><span class="sub">${A.esc(r.location)}${r.channel ? " · " + A.esc(r.channel) : ""}${r.email ? " · " + A.esc(r.email) : ""}</span></td>
    <td class="gh-snip">${A.esc(r.snippet || "")}</td>
    <td>${r.closed ? `<span class="chip">no reply needed</span>` : r.last_from === "them" ? `<span class="chip ${r.ours && r.w >= lim ? "r" : r.ours ? "o" : ""}">${r.ours ? "waiting on us" : "they wrote last"} · ${hrs(r.w)}</span>` : `<span class="chip g">we replied</span>`}<span class="sub">${A.esc(ago(r.last_at))}</span></td>
    <td><a class="act" href="${A.esc(/^https:\/\//i.test(r.link || "") ? r.link : "#")}" target="_blank" rel="noopener noreferrer">Open in GHL</a></td></tr>`;
  const stat = (label, val, sub, cls) => `<div class="wk-stat${cls ? " " + cls : ""}"><span>${label}</span><b>${val}</b><small>${sub}</small></div>`;
  return `<div class="gh-wrap"><section class="card sp-card"><div class="wk-stats">
      ${stat("Late replies", late.length, `our clients waiting over ${lim} h`, late.length ? "gh-bad" : "")}
      ${stat("Waiting on us", waiting.length, "client wrote last", "")}
      ${stat("Conversations", ours.length, "in our BEJÚ GHL account", "")}</div>
    ${late.length ? `<p class="sp-note gh-alert"><b>${late.map(r => A.esc(r.name)).join(", ")}</b> ${late.length === 1 ? "has" : "have"} waited over ${lim} h for our reply. New late replies also alert #claude-sync and the main tab.</p>` : ""}</section>
  <div class="seg" role="group" aria-label="Which GHL account">${FL.map(([k, l]) => `<button type="button" data-ghf="${A.esc(k)}" class="${F === k ? "on" : ""}" aria-pressed="${F === k}">${A.esc(l)}</button>`).join("")}</div>
  <section class="card sp-card"><div class="sp-scroll"><table class="sp-tbl gh-tbl"><thead><tr><th>Who</th><th>Last message</th><th>Status</th><th></th></tr></thead><tbody>${list.map(row).join("") || `<tr><td colspan="4" class="mut">No conversations here.</td></tr>`}</tbody></table></div>
    <p class="sp-note">From GHL every 5 minutes (read-only). Our clients alert after ${lim} h without a reply. ${A.esc(locs.filter(n => n !== "BEJÚ").join(", "))} is the client's own inbox (his leads): shown here, not ours to answer.${(D.missing || []).length ? " Not connected yet: " + A.esc(D.missing.join("; ")) + "." : ""}${(D.errors || []).length ? ` <span class="chip r">sync error: ${A.esc(D.errors.join("; "))}</span>` : ""}</p></section>`;
}
function wire(A) {
  A.el.querySelectorAll("[data-ghf]").forEach(b => b.addEventListener("click", () => {
    F = b.dataset.ghf; const w = A.el.querySelector(".gh-wrap"); if (!w || !LAST) return;
    w.outerHTML = view(LAST, A); wire(A); A.el.querySelector(`[data-ghf="${CSS.escape(F)}"]`)?.focus();
  }));
}
(window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {}).ghl = {
  title: "GHL inbox", head: ["GHL <em class=\"sf\">inbox</em>", "Client conversations in GoHighLevel: who is waiting on us, and for how long."],
  src: d => d ? ["GHL API", d.updated_at] : null, load, view, wire
};
})();
