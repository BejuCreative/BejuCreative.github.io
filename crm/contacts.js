/* BEJÚ founder CRM: Contacts page (?p=contacts). BENAS 11-21 17:37 / 19:31: one list of every PERSON we talk to.
   Reads public.contacts ONCE per visit (one row per person; the view recomputes on every query, so search and filters run here
   in the browser). Tap a row: a client opens the client drill, anyone else the lead drawer (both live in crm.js).
   "Edit details" writes public.contact_info (phone, role, LinkedIn, tags, notes) by contact_id, as the signed-in founder (RLS is_admin).
   Registered with side.js through window.BEJU_SIDE_PAGES, so this file loads before side.js. CSP: no inline styles. */
(() => {
"use strict";
const COLS = "contact_id,primary_email,emails,name,company,role,phone,linkedin,tags,notes,client_id,is_client,lifetime_usd,stage,owner,next_step,next_at,last_contact_at,open_orders,open_tasks,open_promises,on_hold";
const STAGE_L = { replied: "Replied", engaged: "Engaged", proposal: "Proposal", committed: "Committed", won: "Won", parked: "Parked", lost: "Lost" };
const OPEN_ST = new Set(["replied", "engaged", "proposal", "committed"]);
const FILTERS = [["all", "All", () => true], ["clients", "Client contacts", c => c.is_client], ["lead", "Leads", c => c._lead], ["open", "Open deals", c => OPEN_ST.has(c.stage)], ["hold", "Sends held", c => c.on_hold], ["simas", "Simas", c => c.owner === "Simas"], ["benas", "Benas", c => c.owner === "Benas"]];
/* r9 #22: ?p=contacts&st=lead (Journey board "Lead" card) = the same rule as crm_journey_counts: an interested reply in the last 30 days,
   not a client, no free-sample row yet. Computed here from interested_leads + pipeline + clients; the chip hides if those reads fail.
   r9 #26: on_hold is an open founder send-hold (desk_items), not a client status: it reads "Sends held", and a client with a live
   Stripe retainer reads "Live client" (the same retainers Clients and Money use). */
const LIVE_RE = /active|trialing|past_due/;
let ST_SEEN = null;
new MutationObserver(() => { if (document.documentElement.dataset.pg !== "contacts") ST_SEEN = null; }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-pg"] });   // the next ?st= link picks its chip again
const PAGE = 100;   // rows drawn at a time (r5 #37: all 598 at once made the page 41,000 px tall); search and filters still run over every row
let A = null, D = null, Q = "", F = "all", QFOCUS = false, LIM = PAGE;

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const keyOf = c => A.lc([c.name, c.company, c.role, ...(c.emails || []), c.primary_email, ...(c.tags || [])].filter(Boolean).join(" "));
function prep(c) {
  c.lifetime_usd = +c.lifetime_usd || 0; c.tags = Array.isArray(c.tags) ? c.tags : []; c.emails = Array.isArray(c.emails) ? c.emails : [];
  c.k = keyOf(c); return c;
}
/* clients first by lifetime $, then the newest conversation */
const byOrder = (a, b) => (b.is_client - a.is_client) || (a.is_client ? b.lifetime_usd - a.lifetime_usd : 0) || String(b.last_contact_at || "").localeCompare(String(a.last_contact_at || ""));

function shown() {
  const f = (FILTERS.find(x => x[0] === F) || FILTERS[0])[2], q = A.lc(Q).split(/\s+/).filter(Boolean);
  return D.rows.filter(c => f(c) && q.every(w => c.k.includes(w)));
}
function row(c) {
  const { esc, ic, usd, dLabel, dayOf, initials } = A, nm = c.name || c.primary_email || "No email on file";
  const sub = [c.company, c.role].filter(Boolean).join(" · ") || (c.name ? c.primary_email : "") || "";
  const open = c.client_id ? `data-act="drill" data-k="client" data-a="c:${esc(c.client_id)}" title="Open the client: payments, videos, conversation"`
    : `data-act="lead" data-email="${esc(c.primary_email)}" title="Open the lead"`;
  const late = c.next_at && new Date(c.next_at) < Date.now(), st = c.stage ? `<span class="chip ${OPEN_ST.has(c.stage) ? "b" : c.stage === "won" ? "g" : ""}">${esc(STAGE_L[c.stage] || c.stage)}</span>` : "";
  const counts = [c.open_orders && plural(c.open_orders, "open order", "open orders"), c.open_tasks && plural(c.open_tasks, "task", "tasks"), c.open_promises && plural(c.open_promises, "promise", "promises")].filter(Boolean);
  return `<div class="ct-row tile" data-id="${esc(c.contact_id)}">
    <button type="button" class="ct-main" ${open}>
      <span class="av">${esc(initials(nm))}</span>
      <span class="ct-who"><span class="ct-nl"><b>${esc(nm)}</b>${c.is_client ? `<span class="chip g">${c._live ? "Live client" : "Client"}</span>` : ""}${c._lead ? `<span class="chip b">Lead</span>` : ""}${c.on_hold ? `<span class="chip r" title="A founder hold is open: no automatic emails to this person">${ic("flag")}Sends held</span>` : ""}</span>${sub ? `<small>${esc(sub)}</small>` : ""}${c.tags.length ? `<span class="ct-tags">${c.tags.map(t => `<span class="chip">${esc(t)}</span>`).join("")}</span>` : ""}</span>
      <span class="ct-next">${c.next_step ? `<span class="ct-nx" title="${esc(c.next_step)}">${c.next_at ? `<i class="${late ? "late" : ""}">${esc(dLabel(dayOf(c.next_at)))}</i>` : ""}${esc(c.next_step)}</span>` : ""}${counts.length ? `<small class="ct-cn">${esc(counts.join(" · "))}</small>` : ""}</span>
      <span class="ct-meta">${st}${c.owner ? `<small>${esc(c.owner)}</small>` : ""}</span>
      <span class="ct-usd">${c.lifetime_usd > 0 ? esc(usd(c.lifetime_usd)) : ""}</span>
    </button>
    <button type="button" class="icon-btn ct-ed" data-ct-edit="${esc(c.contact_id)}" aria-expanded="false" aria-label="Edit details: ${esc(nm)}" title="Edit details">${ic("edit")}</button>
  </div>`;
}
function form(c) {
  const { esc } = A, v = k => esc(c[k] == null ? "" : c[k]);
  return `<form class="ct-form" data-keep data-id="${esc(c.contact_id)}" novalidate>
    <p class="ct-fh"><b>Edit details</b><small>${esc(c.name || c.primary_email || "")}</small></p>
    <label><span>Phone</span><input name="phone" type="tel" maxlength="40" autocomplete="off" value="${v("phone")}"></label>
    <label><span>Role</span><input name="role" type="text" maxlength="120" placeholder="e.g. Host, marketing lead" value="${v("role")}"></label>
    <label class="w2"><span>LinkedIn</span><input name="linkedin" type="text" inputmode="url" maxlength="300" placeholder="linkedin.com/in/…" autocapitalize="none" spellcheck="false" value="${v("linkedin")}"></label>
    <label class="w4"><span>Tags (comma between them)</span><input name="tags" type="text" maxlength="400" placeholder="e.g. podcast, referral" value="${esc(c.tags.join(", "))}"></label>
    <label class="w4"><span>Notes</span><textarea name="notes" rows="3" maxlength="4000">${v("notes")}</textarea></label>
    <p class="ct-err w4" role="alert" hidden></p>
    <div class="ct-fb w4"><span class="sp-note">Founders only. It stays with this person on all their addresses.</span><button type="button" class="act" data-ct-cancel>Cancel</button><button type="submit" class="act go">Save</button></div>
  </form>`;
}
function view(d, api) {
  A = api; D = d;
  /* 12-19 round 4 (r4-pages): headline row (DS.md) */
  const I = n => window.BEJU_ICON ? window.BEJU_ICON(n) : "", cl = d.rows.filter(c => c.is_client);
  const hl = (icon, tone, label, num, sub) => `<div class="ds-card ds-headline" data-tone="${tone}" data-tilt="3"><span class="ds-hl-label"><i class="ds-ico" data-tone="${tone}">${I(icon)}</i><span>${api.esc(label)}</span></span><b class="ds-hl-num" data-count="ct.${tone}">${num}</b><span class="ds-hl-foot">${sub ? `<span class="ds-hl-sub">${sub}</span>` : ""}</span></div>`;
  return `<div class="ds-page r4-pg"><div class="ds-hrow" data-stagger>
    ${hl("users", "info", "Contacts", api.esc(String(d.rows.length)), "everyone we talk to")}
    ${hl("star", "ok", "Client contacts", api.esc(String(cl.length)), "all time, not only active")}
    ${hl("money", "money", "Paid in total", api.esc(api.usd(cl.reduce((s, c) => s + c.lifetime_usd, 0))), "by clients")}
    ${hl("send", "watch", "Open deals", api.esc(String(d.rows.filter(c => OPEN_ST.has(c.stage)).length)), `${d.rows.filter(c => c.on_hold).length} with sends held`)}
  </div><section class="card sp-card ct-card">
    <div class="ct-tools"><input class="cl-q ct-q" id="ct-q" type="search" placeholder="Search a name, email, company or tag" aria-label="Search contacts" autocomplete="off" spellcheck="false" value="${api.esc(Q)}">
      <div class="ct-chips" role="group" aria-label="Show">${FILTERS.filter(([k]) => k !== "lead" || d.leads).map(([k, l, f]) => `<button type="button" class="chip${F === k ? " acc" : ""}" data-ctf="${k}" aria-pressed="${F === k}">${l}<span class="ct-cnt">${d.rows.filter(f).length}</span></button>`).join("")}</div></div>
    <p class="ct-n sp-note" id="ct-n" aria-live="polite"></p>
    <div class="stack ct-list" id="ct-list"></div>
  </section></div>`;
}
function paint() {
  const list = A.el.querySelector("#ct-list"), n = A.el.querySelector("#ct-n"); if (!list) return;
  const rows = shown(), keep = list.querySelector(".ct-form"), cl = rows.filter(c => c.is_client), all = D.rows.length;
  if (keep) { const i = rows.findIndex(c => c.contact_id === keep.dataset.id); if (i >= LIM) LIM = Math.ceil((i + 1) / PAGE) * PAGE; }   // an open edit form stays on screen
  const vis = rows.slice(0, LIM), left = rows.length - vis.length;
  n.textContent = `${rows.length === all ? plural(all, "person", "people") : `${rows.length} of ${plural(all, "person", "people")}`}${cl.length ? ` · ${plural(cl.length, "client contact", "client contacts")} (all time) · ${A.usd(cl.reduce((s, c) => s + c.lifetime_usd, 0))} paid in total` : ""}${left ? ` · showing the first ${vis.length}` : ""}`;
  list.innerHTML = (vis.map(row).join("") || `<p class="empty">No one matches. Try part of a name, an email or a tag.</p>`)
    + (left ? `<button type="button" class="act ct-more" data-ct-more>Show ${Math.min(PAGE, left)} more <small>(${left} not shown)</small></button>` : "");
  if (keep) { const r = list.querySelector(`.ct-row[data-id="${CSS.escape(keep.dataset.id)}"]`); if (r) { r.after(keep); r.querySelector(".ct-ed").setAttribute("aria-expanded", "true"); } }
}
function closeForm(focus) {
  const f = A.el.querySelector(".ct-form"); if (!f) return;
  const b = A.el.querySelector(`.ct-ed[data-ct-edit="${CSS.escape(f.dataset.id)}"]`); f.remove();
  if (b) { b.setAttribute("aria-expanded", "false"); if (focus) b.focus(); }
}
function clean(v, max) { v = String(v || "").trim(); return v ? v.slice(0, max) : null; }
async function save(f) {
  const c = D.rows.find(x => x.contact_id === f.dataset.id), err = f.querySelector(".ct-err"), go = f.querySelector('button[type="submit"]'); if (!c) return;
  const say = t => { err.hidden = false; err.textContent = t; };
  let li = clean(f.elements.linkedin.value, 300);
  if (li && !/^https?:\/\//i.test(li)) li = "https://" + li;
  if (li) { try { const u = new URL(li); if (!/\./.test(u.hostname)) throw 0; } catch { say("LinkedIn: paste the profile link, e.g. linkedin.com/in/name."); f.elements.linkedin.focus(); return; } }
  const seen = new Set(), tags = String(f.elements.tags.value || "").split(",").map(t => t.trim().slice(0, 40)).filter(t => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase())).slice(0, 12);
  const me = await A.me().catch(() => null);
  const rec = { contact_id: c.contact_id, phone: clean(f.elements.phone.value, 40), role: clean(f.elements.role.value, 120), linkedin: li, tags, notes: clean(f.elements.notes.value, 4000),
    updated_by: (me && (me.who !== "Both" ? me.who : me.name)) || null, updated_at: new Date().toISOString() };
  go.disabled = true; err.hidden = true;
  try {
    const { data, error } = await A.sb().from("contact_info").upsert(rec, { onConflict: "contact_id" }).select("contact_id,phone,role,linkedin,tags,notes");
    if (error) throw error;
    if (!data || !data.length) throw { code: "42501" };   // nothing came back: the row-level security refused it
    Object.assign(c, data[0]); prep(c);
    closeForm(false); paint();
    const b = A.el.querySelector(`.ct-ed[data-ct-edit="${CSS.escape(c.contact_id)}"]`); if (b) b.focus();
    A.toast(`Saved: ${c.name || c.primary_email || "contact"}`);
  } catch (e) {
    go.disabled = false;
    const rls = e && (e.code === "42501" || /row-level security|permission denied/i.test(e.message || ""));
    say(rls ? "Not saved: the database refused it (founders only). Your 2-step login may have expired: sign out, sign in again, then save."
      : `Couldn't save: ${String((e && e.message) || e).slice(0, 160)}`);
  }
}
function wire(api) {
  A = api; const el = api.el, q = el.querySelector("#ct-q"), list = el.querySelector("#ct-list");
  paint();
  q.addEventListener("input", () => { Q = q.value; LIM = PAGE; paint(); });
  q.addEventListener("focus", () => { QFOCUS = true; }); q.addEventListener("blur", () => { QFOCUS = false; });
  if (QFOCUS) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }   // the 5-minute refresh redraws the page: keep typing
  el.querySelectorAll("[data-ctf]").forEach(b => b.addEventListener("click", () => {
    F = b.dataset.ctf; LIM = PAGE; el.querySelectorAll("[data-ctf]").forEach(x => { const on = x.dataset.ctf === F; x.classList.toggle("acc", on); x.setAttribute("aria-pressed", on); }); paint();
  }));
  list.addEventListener("click", ev => {
    const e = ev.target.closest("[data-ct-edit]"), x = ev.target.closest("[data-ct-cancel]");
    if (x) return closeForm(true);
    if (ev.target.closest("[data-ct-more]")) {   // the button is redrawn away: focus the first new row
      const from = LIM; LIM += PAGE; paint();
      const r = list.querySelectorAll(".ct-row")[from]; if (r) r.querySelector(".ct-main").focus();
      return;
    }
    if (!e) return;
    const was = e.getAttribute("aria-expanded") === "true", c = D.rows.find(r => r.contact_id === e.dataset.ctEdit); closeForm(false);
    if (was || !c) return;
    e.closest(".ct-row").insertAdjacentHTML("afterend", form(c)); e.setAttribute("aria-expanded", "true"); list.querySelector(".ct-form input").focus();
  });
  list.addEventListener("submit", ev => { const f = ev.target.closest(".ct-form"); if (!f) return; ev.preventDefault(); save(f); });
  list.addEventListener("keydown", ev => { if (ev.key === "Escape" && ev.target.closest(".ct-form")) { ev.stopPropagation(); closeForm(true); } });
}
(window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {}).contacts = {
  title: "Contacts",
  head: ["All <em class=\"sf\">contacts</em>", "Everyone we talk to. Clients first."],
  src: d => d ? ["CRM database", d.at] : null,
  load: async api => {
    A = api; const opt = p => Promise.resolve(p).then(r => r, () => null), since = Date.now() - 30 * 864e5;
    const [rows, il, pl, cl, ret] = await Promise.all([api.all("contacts", COLS, x => x.order("contact_id")),
      opt(api.all("interested_leads", "email,last_reply_at,created_at")), opt(api.all("pipeline", "email")), opt(api.all("clients", "emails,archived_at")), opt(api.all("retainers", "email,status"))]);
    let leads = null;
    if (il && pl && cl) {
      const no = new Set(); pl.forEach(p => p.email && no.add(A.lc(p.email).trim())); cl.forEach(c => { if (!c.archived_at) (c.emails || []).forEach(e => no.add(A.lc(e).trim())); });
      leads = new Set(il.filter(x => x.email && +new Date(x.last_reply_at || x.created_at) > since && !no.has(A.lc(x.email).trim())).map(x => A.lc(x.email).trim()));
    }
    const live = ret ? new Set(ret.filter(r => r.email && LIVE_RE.test(r.status || "")).map(r => A.lc(r.email).trim())) : null;
    rows.forEach(c => { const em = [c.primary_email, ...(Array.isArray(c.emails) ? c.emails : [])].filter(Boolean).map(e => A.lc(e).trim());
      c._lead = !!leads && !c.is_client && em.some(e => leads.has(e)); c._live = !!live && !!c.is_client && em.some(e => live.has(e)); });
    const st = new URLSearchParams(location.search).get("st");
    if (st !== ST_SEEN) { ST_SEEN = st; if (st === "lead" && leads) { F = "lead"; Q = ""; LIM = PAGE; } }   // the link picks the chip once; chip clicks rule after that
    return { rows: rows.map(prep).sort(byOrder), leads: !!leads, at: new Date().toISOString() };
  },
  view, wire,
};
})();
