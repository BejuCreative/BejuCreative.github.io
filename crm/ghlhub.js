/* BEJÚ founder CRM: GHL hub (?p=ghlhub). SIMAS 12-21: "more GHL in the CRM, whole client management and our own" (list agreed with
   the GHL content tab). Reads public.crm_panels id='ghl_hub', written every 30 min by scripts/ghl_hub_sync.py (READ-ONLY GHL API).
   Top: one card per GHL account (BEJÚ + each client). Below: the picked account (?a=key): alerts, workflows (draft / published),
   pipeline stages, social posts, calendar events, contacts (keywords, videos, bad email), and for BEJÚ the funnel links check.
   READ-ONLY: nothing here writes. Registered with side.js through window.BEJU_SIDE_PAGES. CSP: no inline styles (ghlhub.css). */
(() => {
"use strict";
const TZ = (window.BEJU_CRM || {}).timezone || "Europe/Vilnius";
const when = t => { if (!t) return "—"; const d = new Date(/^\d+$/.test(String(t)) ? +t : t); return isNaN(d) ? String(t) : d.toLocaleString("en-GB", { timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };
const nf = new Intl.NumberFormat("en-US"), n = v => v == null ? "—" : nf.format(v), usd0 = v => "$" + nf.format(Math.round(+v || 0));

async function load(A) {
  const r = await A.sb().from("crm_panels").select("data,updated_at").eq("id", "ghl_hub").maybeSingle();
  if (r.error) throw r.error;
  return r.data;
}
function view(d, A) {
  const esc = A.esc;
  if (!d || !d.data) return `<section class="ds-card"><p class="gx-mut">No GHL data yet. It arrives with the next sync (every 30 minutes).</p></section>`;
  const L = d.data.locations || [], Q = new URLSearchParams(location.search), cur = L.find(b => b.key === Q.get("a")) || L[0];
  if (!cur) return `<section class="ds-card"><p class="gx-mut">No GHL accounts.</p></section>`;
  const opp = b => b.pipelines ? b.pipelines.reduce((a, p) => a + p.open, 0) : null, wfLive = b => (b.workflows || []).filter(w => w.status === "published").length;
  const cards = L.map(b => `<a class="gx-acc${b === cur ? " on" : ""}" href="?p=ghlhub&amp;a=${esc(b.key)}" data-hb-p="ghlhub" data-hb-x="a=${esc(b.key)}"${b === cur ? ' aria-current="page"' : ""}>
      <b>${esc(b.label)}</b>${b.ours ? `<span class="gx-tag">ours</span>` : ""}
      <span class="gx-kv"><span><i>${n(b.unread)}</i>unread</span><span><i>${n(b.posts ? b.posts.scheduled : null)}</i>posts queued</span><span><i>${n(opp(b))}</i>open deals</span><span><i>${n((b.contacts || {}).total)}</i>contacts</span></span>
      ${(b.alerts || []).length || (b.posts || {}).failed || b.errors.length ? `<span class="gx-warn">${esc([(b.alerts || []).length ? `${b.alerts.length} alert${b.alerts.length > 1 ? "s" : ""}` : "", (b.posts || {}).failed ? `${b.posts.failed} failed post${b.posts.failed > 1 ? "s" : ""}` : "", b.errors.length ? `${b.errors.length} read error` : ""].filter(Boolean).join(" · "))}</span>` : `<span class="gx-ok">${wfLive(b)} of ${(b.workflows || []).length} workflows live</span>`}</a>`).join("");
  const sec = (title, body, extra) => `<section class="ds-card gx-sec"><div class="gx-h"><h2>${title}</h2>${extra || ""}</div>${body}</section>`;
  const b = cur, C = b.contacts || {};
  /* Astra 12-21: a section that failed to read says so, never "none" or 0 */
  const failed = k => !(k in b), na = `<p class="gx-mut">Could not read this from GHL on the last sync.</p>`;
  const safeUrl = u => /^https?:\/\//i.test(String(u || "")) ? u : null;
  const alerts = (b.alerts || []).concat(b.errors.map(e => "Read error: " + e));
  const wf = failed("workflows") ? na : (b.workflows || []).length ? `<ul class="gx-l">${b.workflows.map(w => `<li><span>${esc(w.name || "Workflow")}</span><span class="gx-pill ${w.status === "published" ? "live" : "draft"}">${esc(w.status || "?")}</span></li>`).join("")}</ul>` : `<p class="gx-mut">No workflows in this account.</p>`;
  const pipes = failed("pipelines") ? na : (b.pipelines || []).length ? b.pipelines.map(p => { const top = Math.max(1, ...p.stages.map(s => s.n));
      return `<h3>${esc(p.name)} <small>${n(p.open)} open${p.won ? ` · ${n(p.won)} won, ${usd0(p.won_value)}` : ""}</small></h3><ul class="gx-st">${p.stages.map(s => `<li><span>${esc(s.name)}</span><span class="gx-bar"><i class="w${Math.round(10 * s.n / top) * 10}"></i></span><b>${n(s.n)}</b>${s.value ? `<small>${usd0(s.value)}</small>` : "<small></small>"}</li>`).join("")}</ul>`; }).join("") : `<p class="gx-mut">No pipelines.</p>`;
  const P = b.posts || {}, posts = failed("posts") ? na : `${(P.capped || []).length ? `<p class="gx-mut">Over 200 ${esc(P.capped.join(", "))} posts: the count may be short.</p>` : ""}<div class="gx-nums"><span><b>${n(P.scheduled)}</b>queued, next 14 days</span><span class="${P.failed ? "bad" : ""}"><b>${n(P.failed)}</b>failed, 14 days</span><span><b>${n(P.published)}</b>published, 7 days</span></div>`;
  const ev = b.ours ? `<p class="gx-mut">BEJÚ calls book through cal.com: see <a href="?p=inbound">Inbound</a>, Upcoming calls.</p>`
    : failed("events") ? na : (b.events || []).length ? `<ul class="gx-l">${b.events.map(e => `<li><span>${esc(e.title || "Appointment")}<small>${esc(e.calendar || "")}</small></span><span class="gx-c">${esc(when(e.start))} · ${esc(e.status || "")}</span></li>`).join("")}</ul>` : `<p class="gx-mut">No appointments in the last 7 or next 14 days.</p>`;
  const kv = o => Object.entries(o || {}).sort((a, z) => z[1] - a[1]).map(([t, c]) => `<span class="gx-chip">${esc(t)} <b>${n(c)}</b></span>`).join("") || `<span class="gx-mut">none</span>`;
  const contacts = failed("contacts") ? na : `<div class="gx-nums"><span><b>${n(C.total)}</b>contacts</span><span><b>${n(C.new_7d)}</b>new, 7 days</span><span class="${C.bad_email ? "bad" : ""}"><b>${n(C.bad_email)}</b>bad email</span><span><b>${n(C.dnd)}</b>do not disturb</span></div>
    <h3>Keywords</h3><div class="gx-chips">${kv(C.keywords)}</div><h3>Videos</h3><div class="gx-chips">${kv(C.videos)}</div>`;
  const links = (b.links || []).length ? sec("Funnel links", `<ul class="gx-l">${b.links.map(l => `<li><span>${esc(l.name)}${safeUrl(l.url) ? `<small><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.url.slice(0, 70))}</a></small>` : l.url ? `<small>${esc(String(l.url).slice(0, 70))}</small>` : ""}</span><span class="gx-pill ${l.code === 200 ? "live" : "bad"}">${esc(l.url ? (l.code === 200 ? "200 OK" : "HTTP " + (l.code || "no answer")) : "not set")}</span></li>`).join("")}</ul>`) : "";
  return `<div class="gx"><div class="gx-accs">${cards}</div>
    ${alerts.length ? `<section class="ds-card gx-alert"><ul>${alerts.slice(0, 3).map(a => `<li>${esc(a)}</li>`).join("")}</ul>${alerts.length > 3 ? `<details><summary>${alerts.length - 3} more alerts</summary><ul>${alerts.slice(3).map(a => `<li>${esc(a)}</li>`).join("")}</ul></details>` : ""}</section>` : ""}
    <div class="gx-2">${sec("Workflows", wf, `<small class="gx-mut">${wfLive(b)} live · status only, GHL's API has no run errors</small>`)}${sec("Pipeline", pipes)}</div>
    <div class="gx-2">${sec("Social posts", posts)}${sec("Appointments", ev)}</div>
    ${sec("Contacts", contacts)}${links}
    <p class="gx-mut gx-foot">${safeUrl(b.link) ? `<a href="${esc(b.link)}" target="_blank" rel="noopener">Open ${esc(b.label)} in GHL</a> · ` : ""}Read-only, synced every 30 min. GHL's sample "(Example)" deals are left out.</p></div>`;
}
(window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {}).ghlhub = {
  title: "GHL hub", head: ["GHL <em class=\"sf\">hub</em>", "Every GoHighLevel account in one place: ours and each client's."],
  src: d => d ? ["GHL API", d.updated_at] : null, load, view
};
})();
