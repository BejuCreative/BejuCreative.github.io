/* clients4.js: CRM round 4 (Simas 12-19, docs/CRM-ROUND4-PLAN.md in Beju Dashboard). The Clients page.
   ?p=clients                 list (search, stage tabs, mood filter, sort by risk). Click a client = right panel (?p=clients&c=<id>).
   ?p=clients&s=board         journey board: one column per stage, the same panel.
   ?p=clients&s=renewals      subscriptions by charge date (countdown) + packs that finished.
   Data: rpc crm_client_journey() (one founder RPC, so every page agrees) + crm_journey_counts() for the pipeline stages.
   Writes: rpc crm_mood_set (founder mood override) and rpc crm_order_set p_shorts (order video count, audited). No fake numbers: unknown stays "unknown".
   Replaces the classic "Client board" at this id (side.js); old ?p=clients&c=<id> links open the same client in the panel.
   Registered through window.BEJU_SIDE_PAGES (loads before side.js). CSP: no inline styles, classes in r4-clients.css. */
(() => {
"use strict";
const P = (window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {});
const D = document, W = window;
const esc = s => String(s ?? "").replace(/[&<>"'`]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" }[c]));
const I = n => W.BEJU_ICON ? W.BEJU_ICON(n) : "";
const LOGO = (n, s, l) => W.BEJU_LOGO ? W.BEJU_LOGO(n, s, l) : "";
const MO = () => W.BEJU_MOTION || null;
const lc = s => String(s || "").trim().toLowerCase();
const https = u => /^https:\/\/[^\s"'<>]+$/i.test(String(u || "")) ? String(u) : "";
const nf = new Intl.NumberFormat("en-US");
const money = (v, cur) => v == null ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency: String(cur || "usd").toUpperCase(), maximumFractionDigits: 0 }).format(v);
const TZ = "Europe/Vilnius";
const dd = t => t ? new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: TZ }) : "—";
const vday = t => new Date(t).toLocaleDateString("en-CA", { timeZone: TZ });   // YYYY-MM-DD in Vilnius
const ago = t => { if (!t) return ""; const d = Math.floor((Date.now() - new Date(t)) / 864e5); return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };
const hue = id => { let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h % 8; };
const days = n => `${nf.format(n)} ${Math.abs(n) === 1 ? "day" : "days"}`;
/* r9 #34: a renewal total per currency (USD first), never USD + EUR added as one number */
const sumCur = L => { const t = {}; L.forEach(c => { const v = c.money && c.money.price; if (v == null || isNaN(+v)) return; const k = lc(c.money.currency) || "usd"; t[k] = (t[k] || 0) + +v; });
  const ks = Object.keys(t).sort((a, b) => (b === "usd") - (a === "usd") || a.localeCompare(b)); return ks.length ? ks.map(k => money(t[k], k)).join(" + ") : "—"; };
const pg = () => D.documentElement.dataset.pg || "";
const syncClear = inp => { const b = inp.closest(".ds-field")?.querySelector("[data-clear]"); if (b) b.tabIndex = inp.value ? 0 : -1; };   // empty field: Clear is invisible, so out of the tab order
const qs = () => new URLSearchParams(location.search);

/* the journey (plan decision): Lead → Free sample → Call → Paid → Onboarding → Delivering → Renewal due → Renewed / Lost */
const ST = {
  lead: ["Lead", "user", "neutral"], sample: ["Free sample", "video", "pink"], call: ["Call", "phone", "info"], paid: ["Paid", "money", "money"],
  onboarding: ["Onboarding", "flag", "teal"], delivering: ["Delivering", "play", "accent"], renewal_due: ["Renewal due", "renew", "watch"],
  renewed: ["Renewed", "check", "ok"], delivered: ["Pack delivered", "check", "ok"], lost: ["Lost", "x", "neutral"] };
const SHORT = { sample: "Sample", onboarding: "Onboard", delivering: "Delivery", renewal_due: "Renewal", delivered: "Delivered" };
const TRACK = ["lead", "sample", "call", "paid", "onboarding", "delivering", "renewal_due", "renewed"];
const MOOD = { happy: ["Happy", "smile", "ok"], ok: ["OK", "meh", "watch"], risk: ["At risk", "frown", "risk"] };
const stPill = k => { const s = ST[k] || [k || "Unknown", "spark", "neutral"]; return `<span class="ds-pill" data-tone="${s[2]}">${I(s[1])}${esc(s[0])}</span>`; };
const face = (m, big) => m && MOOD[m.mood]
  ? `<span class="c4-face${big ? " lg" : ""}" data-tone="${MOOD[m.mood][2]}" role="img" aria-label="${esc("Mood: " + MOOD[m.mood][0])}" title="${esc(MOOD[m.mood][0] + (m.reason ? ": " + m.reason : ""))}">${I(MOOD[m.mood][1])}</span>`
  : `<span class="c4-face is-none ds-missing${big ? " lg" : ""}" role="img" aria-label="Mood: not scored yet" title="Not scored yet">—</span>`;   // r9 #17: no mood = a muted dash, the meh face is only the OK mood
const av = (c, cls = "") => `<span class="ds-avatar${cls ? " " + cls : ""}" data-c="${hue(c.id)}">${esc(c.initials || "?")}</span>`;

/* state that survives a repaint (5-minute timer, live refresh, Back) */
let CUR = null, API = null, Q = "", STF = "active", MDF = "", OWF = "", SORT = "risk", FIRST = true, LOST_OPEN = false;

/* ---------- derived facts (never invented) ---------- */
const flagsOf = c => (c.health_flags || []);
const redN = c => flagsOf(c).filter(f => f.level === "red").length;
const isLost = c => c.stage === "lost";
function riskScore(c) {
  if (isLost(c)) return -1000;
  const m = c.mood && c.mood.mood, v = c.videos || {}, r = c.renewal;
  return (m === "risk" ? 60 : m === "ok" ? 8 : 0) + redN(c) * 25 + (flagsOf(c).length - redN(c)) * 8 + (v.late || 0) * 10
    + (r && r.days_left != null && r.days_left <= 7 ? 12 : 0) + (r && r.cancel_at_period_end ? 20 : 0) + (r && r.status === "past_due" ? 30 : 0);
}
/* videos left this period: unknown size and an ended period are said plainly, never shown as 0 */
function leftOf(c) {
  const v = c.videos || {};
  if (isLost(c)) return { txt: "—", tone: "", why: "Not a client now" };
  if (v.owed == null || v.paid == null) return { txt: "Size unknown", tone: "missing", why: "The order has no video count" };   // no size = no owed number, never a fake 0
  if (!v.period_open) return { txt: v.owed > 0 ? `${W.BEJU_METRICS.leftTxt(v.owed, v.made_not_sent)}, ended` : "Period ended", tone: v.owed > 0 ? "watch" : "missing", why: "This paid period is over" };
  if (v.late > 0) return { txt: W.BEJU_METRICS.leftTxt(v.owed, v.made_not_sent), tone: "risk", late: v.late };
  return { txt: v.owed > 0 ? W.BEJU_METRICS.leftTxt(v.owed, v.made_not_sent) : "All delivered", tone: v.owed > 0 ? "" : "ok" };
}
/* 12-22 HUB: the build state shows only beside a real "left to deliver" number */
const bsOf = c => !isLost(c) && (c.videos || {}).owed > 0 && (c.videos || {}).paid != null ? c._bs : null;
const bsPill = b => b ? `<span class="ds-pill c4-bs" data-tone="${b.tone}" title="${esc(b.src || "No state on this order yet: read the client's emails before you build")}">${esc(b.txt)}${b.on ? ` · ${esc(b.on)}` : ""}</span>` : "";
function renewOf(c) {
  const r = c.renewal;
  if (!r) return c.stage === "delivered" ? { txt: "Pack done", tone: "watch" } : { txt: "—", tone: "missing" };
  const n = r.days_left;
  if (r.status === "past_due") return { txt: "Past due", tone: "risk" };
  if (n == null) return { txt: "—", tone: "missing" };   // no charge date on record: never "0 days"
  if (r.cancel_at_period_end) return { txt: `Ends in ${days(n)}`, tone: "risk" };
  return { txt: n < 0 ? `${days(-n)} late` : n === 0 ? "Today" : `In ${days(n)}`, tone: n <= 3 ? "risk" : n <= 7 ? "watch" : "info" };
}

/* ---------- load ---------- */
async function load(A) {
  API = A; const sb = A.sb();
  const opt = p => Promise.resolve(p).then(r => r, () => null);
  const since = new Date(Date.now() - 400 * 864e5).toISOString();
  const [j, cnt, acc, ret, cl, obd, ct, il, pl, opd, opr] = await Promise.all([
    sb.rpc("crm_client_journey").then(r => { if (r.error) throw r.error; return r.data || []; }),
    opt(sb.rpc("crm_journey_counts").then(r => r.error ? null : r.data)),
    opt(A.all("client_accounts", "email,platform,url,handle")),
    opt(A.all("retainers", "id,email,status,current_period_end")),
    opt(A.all("clients", "id,instagram,youtube,emails,archived_at")),
    opt(A.all("obligations", "client_id,done_at", q => q.eq("kind", "video").eq("status", "done").gte("done_at", since))),   // r8 #16: the deliveries the Activity log shows
    opt(A.all("contacts", "primary_email,emails,is_client,client_id,owner,on_hold")), opt(A.all("interested_leads", "email,last_reply_at,created_at")), opt(A.all("pipeline", "email")),
    opt(A.all("obligations", "client_id,due_at,status", q => q.eq("kind", "posting_day").in("status", ["open", "missed"]).lt("due_at", new Date().toISOString()))),
    opt(A.all("order_progress", "client_id,status,bought,left_to_deliver,build_state,build_state_on,build_state_src", q => q.in("status", ["open", "paused"]))),
  ]);
  /* r10 #5: the board's Lead card counts what Contacts ?st=lead lists (contacts.js rule): contact rows, not a client, with an interested
     reply in the last 30 days and no free-sample row. The server count can differ (it counts emails, not contact rows), so it is only the fallback. */
  let leadN = null;
  if (ct && il && pl && cl) {
    const no = new Set(), since30 = Date.now() - 30 * 864e5; pl.forEach(p => p.email && no.add(lc(p.email))); cl.forEach(c => { if (!c.archived_at) (c.emails || []).forEach(e => no.add(lc(e))); });
    const leads = new Set(il.filter(x => x.email && +new Date(x.last_reply_at || x.created_at) > since30 && !no.has(lc(x.email))).map(x => lc(x.email)));
    leadN = ct.filter(c => !c.is_client && [c.primary_email].concat(Array.isArray(c.emails) ? c.emails : []).some(e => e && leads.has(lc(e)))).length;
  }
  const byMail = {}; (acc || []).forEach(a => { const e = lc(a.email); if (e) (byMail[e] = byMail[e] || []).push(a); });
  const ret2 = {}; (ret || []).forEach(r => { const e = lc(r.email); if (e) (ret2[e] = ret2[e] || []).push(r); });
  const clMap = {}; (cl || []).forEach(r => { clMap[r.id] = r; });
  /* r11 #11: owner and the founder send-hold come from the client's contact row (the contacts view, as Contacts shows them). Read only. */
  const own = {}; (ct || []).forEach(x => { if (!x.client_id) return; const o = own[x.client_id] = own[x.client_id] || { owner: null, held: false }; if (!o.owner && x.owner) o.owner = x.owner; if (x.on_hold) o.held = true; });
  /* r11 #10: late posts = the Today rule (ops.js): an open posting slot due before now, or one marked missed in the last 30 days */
  const postLate = {}, since30p = Date.now() - 30 * 864e5; (opd || []).forEach(o => { if (!o.client_id || !o.due_at) return; const t = +new Date(o.due_at);
    if (o.status === "open" || (o.status === "missed" && t >= since30p)) postLate[o.client_id] = (postLate[o.client_id] || 0) + 1; });
  const lastDone = {}; (obd || []).forEach(o => { if (o.client_id && o.done_at && !(lastDone[o.client_id] >= o.done_at)) lastDone[o.client_id] = o.done_at; });
  (Array.isArray(j) ? j : []).forEach(c => {
    const em = (c.emails || []).map(lc), links = [], seen = new Set();
    const add = (pf, url, label) => { const u = https(url); if (!u || seen.has(u)) return; seen.add(u); links.push({ pf: lc(pf), url: u, label }); };
    em.forEach(e => (byMail[e] || []).forEach(a => add(a.platform, a.url, a.handle ? "@" + String(a.handle).replace(/^@+/, "") : LOGO_LABEL(a.platform))));
    const x = clMap[c.id] || {};
    if (x.instagram) add("instagram", /^https:/.test(x.instagram) ? x.instagram : `https://www.instagram.com/${String(x.instagram).replace(/^@/, "").replace(/[^\w.]/g, "")}/`, "@" + String(x.instagram).replace(/^@/, "").replace(/^https:\/\/(www\.)?instagram\.com\//, "").replace(/\/$/, ""));
    if (x.youtube) add("youtube", x.youtube, "YouTube");
    c._links = links;
    c._bs = window.BEJU_METRICS.buildState((opr || []).filter(o => o.client_id === c.id));   // 12-22: build now / on hold / check emails first
    /* r8 #16: the server's "Nothing delivered in N days" reads client_items and deliveries only. A video obligation marked done
       inside this period (Activity log: "Video delivered") is a delivery too, so the flag goes when the latest one is in the period. */
    const ld = lastDone[c.id], ps = (c.videos || {}).period_start;
    if (ld && ps && +new Date(ld) >= +new Date(ps)) c.health_flags = flagsOf(c).filter(f => f.key !== "nothing_sent");
    c._platforms = [...new Set(links.map(l => l.pf).filter(Boolean))];
    c._owner = ct ? ((own[c.id] || {}).owner || null) : undefined; c._held = !!(own[c.id] || {}).held;
    const pn = postLate[c.id]; if (pn && !isLost(c)) c.health_flags = flagsOf(c).concat({ key: "posts_late", text: `${nf.format(pn)} ${pn === 1 ? "post" : "posts"} late`, level: "red" });
    /* the live Stripe subscription for this client's email (a real https link only when we have its id) */
    const subs = em.flatMap(e => ret2[e] || []).filter(r => /^sub_/.test(r.id || ""));
    const live = subs.find(r => /active|trialing|past_due/.test(r.status || "")) || null;
    c._stripe = live ? `https://dashboard.stripe.com/subscriptions/${encodeURIComponent(live.id)}` : "";
    /* r9 #21: days to renewal = Vilnius calendar days (charge date minus today), not a ceil of the millisecond gap */
    /* 12-20 SIMAS: the server puts every finished pack in renewal_due. Only a subscription renews: a pack with none is Delivered. */
    if (c.stage === "renewal_due" && !c.renewal) c.stage = "delivered";
    if (c.renewal && c.renewal.at && !isNaN(+new Date(c.renewal.at))) c.renewal.days_left = Math.round((Date.parse(vday(c.renewal.at)) - Date.parse(vday(Date.now()))) / 864e5);
  });
  return { list: Array.isArray(j) ? j : [], counts: cnt || null, leadN, owners: !!ct, at: (cnt && cnt.at) || new Date().toISOString() };
}
const LOGO_LABEL = n => W.BEJU_LOGO && W.BEJU_LOGO.label ? W.BEJU_LOGO.label(n) : String(n || "");

/* ---------- list view ---------- */
const STABS = [["active", "Active"], ["delivering", "Delivering"], ["renewal_due", "Renewal stage"], ["delivered", "Packs delivered"], ["attn", "Need attention"], ["lost", "Lost"], ["all", "All"]];
const inStage = (c, f) => f === "all" ? true : f === "active" ? !isLost(c) : f === "attn" ? !isLost(c) && (flagsOf(c).length > 0 || (c.mood && c.mood.mood === "risk")) : c.stage === f;
const inMood = (c, f) => !f ? true : f === "none" ? !c.mood : !!c.mood && c.mood.mood === f;
const SORTS = { risk: ["Risk first", (a, b) => riskScore(b) - riskScore(a) || a.name.localeCompare(b.name)], name: ["Name", (a, b) => a.name.localeCompare(b.name)],
  renewal: ["Renewal date", (a, b) => (a.renewal?.days_left ?? 1e6) - (b.renewal?.days_left ?? 1e6) || a.name.localeCompare(b.name)],
  left: ["Videos left", (a, b) => ((b.videos || {}).owed ?? -1) - ((a.videos || {}).owed ?? -1) || a.name.localeCompare(b.name)] };
const inOwner = (c, f) => !f || c._owner === f;
const OWNF = [["", "All owners"], ["Simas", "Simas"], ["Benas", "Benas"]];
const MOODF = [["", "All moods", "users"], ["happy", "Happy", "smile"], ["ok", "OK", "meh"], ["risk", "At risk", "frown"], ["none", "Not scored", "spark"]];

function row(c, sel) {
  const l = leftOf(c), b = bsOf(c), r = renewOf(c), f = flagsOf(c)[0], hay = lc([c.name].concat(c.emails || []).join(" "));
  return `<li data-c4row="${esc(c.id)}" data-q="${esc(hay)}"><a class="c4-row" href="?p=clients&amp;c=${esc(encodeURIComponent(c.id))}" data-c4="${esc(c.id)}"${sel ? ' aria-current="true"' : ""}>
    ${av(c)}
    <span class="c4-who"><b class="c4-name">${esc(c.name)}</b><span class="c4-ph">${esc((ST[c.stage] || [c.stage])[0])} · ${esc(l.txt)}${b ? `<span class="c4-bs-m">${esc(b.txt)}${b.on ? ` (${esc(b.on)})` : ""}</span>` : ""}</span></span>
    <span class="c4-col c4-st">${stPill(c.stage)}</span>
    <span class="c4-col c4-md">${face(c.mood)}</span>
    <span class="c4-col c4-left${l.tone ? " is-" + l.tone : ""}"${l.why ? ` title="${esc(l.why)}"` : ""}>${esc(l.txt)}${l.late ? `<span class="ds-pill" data-tone="risk">${nf.format(l.late)} late</span>` : ""}${bsPill(b)}</span>
    <span class="c4-col c4-ren${r.tone ? " is-" + r.tone : ""}">${esc(r.txt)}</span>
    <span class="c4-col c4-flag">${f ? `<span class="ds-pill" data-tone="${f.level === "red" ? "risk" : "watch"}" title="${esc(f.text)}">${I("alert")}<span class="c4-ell">${esc(f.text)}</span></span>` : ""}</span>
    <span class="c4-mface">${face(c.mood)}</span>
  </a></li>`;
}
function listInner(L) {
  const rows = L.filter(c => inStage(c, STF) && inMood(c, MDF) && inOwner(c, OWF)).sort(SORTS[SORT][1]);
  const open = qs().get("c");
  if (!rows.length) return `<div class="ds-empty"><i class="ds-ico lg" data-tone="neutral">${I("users")}</i><b>No clients here</b><p>Try another tab, mood or owner.</p></div>`;
  return `<div class="c4-thead" aria-hidden="true"><span></span><span>Client</span><span class="c4-col">Stage</span><span class="c4-col">Mood</span><span class="c4-col">Videos this period</span><span class="c4-col">Renewal</span><span class="c4-col">Watch out</span></div>
    <ul class="c4-list" id="c4-list">${rows.map(c => row(c, c.id === open)).join("")}</ul>
    <p class="c4-none" id="c4-none" hidden>No client matches that search.</p>`;
}
function headlines(L) {
  const known = v => v.owed != null && v.paid != null, act = L.filter(c => !isLost(c)), open = act.filter(c => (c.videos || {}).period_open && known(c.videos || {}));
  const owed = open.reduce((s, c) => s + c.videos.owed, 0), unk = act.filter(c => (c.videos || {}).period_open && !known(c.videos || {})).length;
  const wait = open.reduce((s, c) => s + (c.videos.owed > 0 ? +c.videos.made_not_sent || 0 : 0), 0);
  const late = open.reduce((s, c) => s + (c.videos.late || 0), 0);   // r8 #36: the same open periods as owed
  const ren = act.filter(c => c.renewal && !c.renewal.term && !c.renewal.cancel_at_period_end && c.renewal.days_left != null && c.renewal.days_left <= 14), renSum = sumCur(ren);
  const attn = act.filter(c => inStage(c, "attn")).length;
  const hl = (tone, ico, label, num, key, sub, act) => { const inner = `<span class="ds-hl-label"><i class="ds-ico" data-tone="${tone}">${I(ico)}</i><span>${esc(label)}</span></span>
    <b class="ds-hl-num" data-count="${key}">${num}</b><span class="ds-hl-foot">${sub ? `<span class="ds-hl-sub">${sub}</span>` : ""}</span>`;
    return act === "renewals" ? `<a class="ds-card ds-headline is-link" data-tone="${tone}" href="?p=clients&amp;s=renewals" data-hb-p="clients" data-hb-x="s=renewals" data-tilt="3">${inner}</a>`
      : `<button type="button" class="ds-card ds-headline is-link c4-hl" data-tone="${tone}" data-c4go="${act}" data-tilt="3">${inner}</button>`; };
  return `<div class="ds-hrow c4-hrow"${FIRST ? " data-stagger" : ""}>
    ${hl("accent", "users", "Active clients", nf.format(act.length), "c4.active", `${nf.format(act.filter(c => c.renewal).length)} on a subscription`, "active")}
    ${hl(late ? "risk" : "info", "video", "Videos left to deliver", nf.format(owed), "c4.owed", late ? `${nf.format(late)} late` : wait ? `${nf.format(wait)} made, not sent` : unk ? `${nf.format(unk)} with unknown size` : "Open periods only", "left")}
    ${hl("money", "renew", "Renewals in 14 days", nf.format(ren.length), "c4.ren", ren.length ? `${esc(renSum)} to charge` : "None due", "renewals")}
    ${hl(attn ? "risk" : "ok", "alert", "Need attention", nf.format(attn), "c4.attn", "Flags or at-risk mood", "attn")}
  </div>`;
}
let S_SEEN = null;   // r5: ?p=clients&s=<tab key> (e.g. attn from Today's at-risk card) picks the tab once per link, then clicks rule
function viewList(d) {
  const s0 = qs().get("s"); if (s0 !== S_SEEN) { S_SEEN = s0; if (STABS.some(([k]) => k === s0)) { STF = s0; Q = ""; MDF = ""; OWF = ""; } }   // r10 #31: a new ?s= link shows that whole tab, not the old search or mood
  const L = d.list, cnt = k => L.filter(c => inStage(c, k)).length;
  const md = MOODF.find(m => m[0] === MDF) || MOODF[0], ow = OWNF.find(o => o[0] === OWF) || OWNF[0];
  const pick = on => ` role="menuitemradio" aria-checked="${on}"`;
  return `<div class="ds-page c4">
    ${headlines(L)}
    <section class="ds-card c4-card">
      <div class="c4-tools">
        <label class="ds-field c4-q${Q ? " has-value" : ""}">${I("search")}<input id="c4-q" type="text" value="${esc(Q)}" placeholder="Find a client" aria-label="Find a client" autocomplete="off"><button type="button" class="ds-iconbtn" data-clear aria-label="Clear"${Q ? "" : ' tabindex="-1"'}>${I("x")}</button></label>
        <nav class="ds-tabs c4-tabs" role="tablist" aria-label="Stage">${STABS.map(([k, l]) => `<button type="button" role="tab" id="c4-tab-${k}" data-c4st="${k}" aria-controls="c4-body" aria-selected="${k === STF}" tabindex="${k === STF ? 0 : -1}">${esc(l)} <span class="c4-n">${nf.format(cnt(k))}</span></button>`).join("")}</nav>
        <span class="c4-drops">
          <details class="ds-drop is-right c4-drop"><summary class="ds-btn sm">${I(md[2])}${esc(md[1])}${I("chevron-down")}</summary><div class="ds-drop-pop" role="menu" aria-label="Mood">${MOODF.map(([k, l, i]) => `<button type="button" data-c4md="${k}"${pick(k === MDF)}>${I(i)}${esc(l)}</button>`).join("")}</div></details>
          ${d.owners ? `<details class="ds-drop is-right c4-drop"><summary class="ds-btn sm">${I("user")}${esc(ow[1])}${I("chevron-down")}</summary><div class="ds-drop-pop" role="menu" aria-label="Owner">${OWNF.map(([k, l]) => `<button type="button" data-c4ow="${k}"${pick(k === OWF)}>${esc(l)}</button>`).join("")}</div></details>` : ""}
          <details class="ds-drop is-right c4-drop"><summary class="ds-btn sm">${I("filter")}${esc(SORTS[SORT][0])}${I("chevron-down")}</summary><div class="ds-drop-pop" role="menu" aria-label="Sort">${Object.entries(SORTS).map(([k, [l]]) => `<button type="button" data-c4so="${k}"${pick(k === SORT)}>${esc(l)}</button>`).join("")}</div></details>
        </span>
      </div>
      <div class="c4-body" id="c4-body" role="tabpanel" aria-labelledby="c4-tab-${esc(STF)}">${listInner(L)}</div>
    </section>
  </div>`;
}

/* ---------- board view ---------- */
/* r9 #22: Contacts ?st=lead lists the same leads (contacts.js). r10 #1/#5: every card says what it counts (crm_journey_counts rules), the same small line on all three */
const PIPE_LINK = { lead: ["contacts", "Leads who replied in the last 30 days, with no sample yet. Opens these leads", "st=lead", "Replied in 30 days"],
  sample: ["samples", "Leads at the free-sample stage (said yes, building, sent, follow-ups or on hold) and touched in the last 30 days. The Free samples page splits them by status and counts all time, so no single number there matches. Opens samples", "", "Leads at sample stage, 30 days"],
  call: ["calendar", "People with a call booked ahead or held in the last 14 days. Opens the calendar", "", "Booked or held, 14 days"] };
function bcard(c) {
  const l = leftOf(c), r = renewOf(c), t = c.renewal ? r : l;   // r10 #9: tone and text from the same helper (renewOf = the table's Renewal tone)
  return `<a class="ds-card is-link c4-bc" href="?p=clients&amp;s=board&amp;c=${esc(encodeURIComponent(c.id))}" data-c4="${esc(c.id)}" data-tilt="3">
    <span class="c4-bc-h">${av(c, "sm")}<b>${esc(c.name)}</b>${face(c.mood)}</span>
    <span class="c4-bc-s">${c.days_in_stage != null ? `<span>${esc(days(c.days_in_stage))}</span>` : ""}<span class="${t.tone ? "is-" + t.tone : ""}">${esc(t.txt)}</span></span>${bsOf(c) ? `<span class="c4-bc-s">${c.renewal ? `<span>${esc(l.txt)}</span>` : ""}${bsPill(bsOf(c))}</span>` : ""}
  </a>`;
}
function viewBoard(d) {
  const L = d.list, pipe = (d.counts && d.counts.pipeline) || {};
  /* lead / sample / call are people in the pipeline, not clients yet: one compact strip with the real counts and a link */
  const strip = ["lead", "sample", "call"].map(k => { const [lab, ico, tone] = ST[k], n = k === "lead" && d.leadN != null ? d.leadN : pipe[k];
    return `<a class="ds-card is-link c4-pcard" href="?p=${PIPE_LINK[k][0]}${PIPE_LINK[k][2] ? "&amp;" + PIPE_LINK[k][2] : ""}" data-hb-p="${PIPE_LINK[k][0]}"${PIPE_LINK[k][2] ? ` data-hb-x="${PIPE_LINK[k][2]}"` : ""} title="${esc(PIPE_LINK[k][1])}" data-tilt="3"><i class="ds-ico" data-tone="${tone}">${I(ico)}</i>
      <span class="c4-pcard-t"><b class="${n == null ? "ds-missing" : ""}" data-count="c4.p.${k}">${n == null ? "—" : nf.format(n)}</b><span>${esc(lab)}</span><small>${esc(PIPE_LINK[k][3])}</small></span>${I("arrow")}</a>`; }).join("");
  const cols = ["paid", "onboarding", "delivering", "renewal_due", "renewed", "delivered", "lost"].map(k => {
    const [lab, ico, tone] = ST[k], here = L.filter(c => c.stage === k).sort(SORTS.risk[1]);
    if (!here.length) return "";   // 12-20 SIMAS: empty stages are not drawn; they are named in one line above the board
    const body = k === "lost" && !LOST_OPEN
      ? `<button type="button" class="c4-stackbtn" data-c4lost aria-expanded="false"><span class="ds-stack">${here.slice(0, 3).map(c => `<span class="ds-card c4-bc"><span class="c4-bc-h">${av(c, "sm")}<b>${esc(c.name)}</b></span></span>`).join("")}</span><span class="c4-stack-l">Show all ${nf.format(here.length)}</span></button>`
      : here.map(bcard).join("");
    return `<section class="c4-colm" data-st="${k}"><header class="c4-colh"><i class="ds-ico sm" data-tone="${tone}">${I(ico)}</i><b>${esc(lab)}</b><span class="ds-count">${nf.format(here.length)}</span></header><div class="c4-colb">${body}</div></section>`;
  }).join("");
  const none = ["paid", "onboarding", "delivering", "renewal_due", "renewed", "delivered", "lost"].filter(k => !L.some(c => c.stage === k)).map(k => ST[k][0]);
  return `<div class="ds-page c4"><div class="c4-pipes"${FIRST ? " data-stagger" : ""}>${strip}</div>${none.length ? `<p class="c4-none">No clients right now in: ${esc(none.join(", "))}</p>` : ""}<div class="c4-board">${cols}</div></div>`;
}

/* ---------- renewals view ---------- */
function viewRenewals(d) {
  const L = d.list.filter(c => !isLost(c));
  const subs = L.filter(c => c.renewal).sort((a, b) => (a.renewal.days_left ?? 1e6) - (b.renewal.days_left ?? 1e6));
  const packs = L.filter(c => !c.renewal && c.stage === "delivered").sort((a, b) => (a.days_in_stage ?? 1e6) - (b.days_in_stage ?? 1e6));
  const in14 = subs.filter(c => !c.renewal.term && !c.renewal.cancel_at_period_end && c.renewal.days_left != null && c.renewal.days_left <= 14), sum = sumCur(in14);
  const srow = c => { const r = c.renewal, t = renewOf(c);
    return `<li><a class="c4-rrow" href="?p=clients&amp;s=renewals&amp;c=${esc(encodeURIComponent(c.id))}" data-c4="${esc(c.id)}">
      <span class="c4-cd" data-tone="${t.tone || "info"}">${r.days_left == null ? `<b class="ds-missing">—</b><small>no date</small>` : `<b data-count="c4.cd.${esc(c.id)}">${r.days_left < 0 ? "!" : nf.format(r.days_left)}</b><small>${r.days_left < 0 ? "late" : Math.abs(r.days_left) === 1 ? "day" : "days"}</small>`}</span>
      ${av(c)}<span class="c4-who"><b class="c4-name">${esc(c.name)}</b><span class="c4-ph">${esc(dd(r.at))} · ${esc(money(c.money?.price, c.money?.currency))} ${esc(c.money?.plan || "")}</span></span>
      <span class="c4-col c4-rdate">${esc(dd(r.at))}</span>
      <span class="c4-col c4-rmoney">${esc(money(c.money?.price, c.money?.currency))}<small class="c4-plan">${esc(c.money?.plan || "")}</small></span>
      <span class="c4-col">${r.cancel_at_period_end ? `<span class="ds-pill" data-tone="risk">${I("x")}Cancels</span>` : r.status === "past_due" ? `<span class="ds-pill" data-tone="risk">${I("alert")}Past due</span>` : r.term ? `<span class="ds-pill" data-tone="info">${I("renew")}3-month plan ends</span>` : `<span class="ds-pill" data-tone="ok">${LOGO("stripe", 14, false)}Auto-charge</span>`}</span>
      <span class="c4-col c4-md">${face(c.mood)}</span></a></li>`; };
  const prow = c => `<li><a class="c4-rrow" href="?p=clients&amp;s=renewals&amp;c=${esc(encodeURIComponent(c.id))}" data-c4="${esc(c.id)}">
      <span class="c4-cd" data-tone="watch"><b>${c.days_in_stage == null ? "—" : nf.format(c.days_in_stage)}</b><small>days ago</small></span>
      ${av(c)}<span class="c4-who"><b class="c4-name">${esc(c.name)}</b><span class="c4-ph">${esc(c.next_step || "Offer the next pack")}</span></span>
      <span class="c4-col c4-rdate">${esc(dd(c.stage_since))}</span>
      <span class="c4-col c4-rmoney">${esc(money(c.money?.price, c.money?.currency))}<small class="c4-plan">${esc(c.money?.plan || "")}</small></span>
      <span class="c4-col"><span class="ds-pill" data-tone="watch">${I("renew")}Offer next pack</span></span>
      <span class="c4-col c4-md">${face(c.mood)}</span></a></li>`;
  return `<div class="ds-page c4">
    <div class="ds-hrow c4-hrow"${FIRST ? " data-stagger" : ""}>
      <div class="ds-card ds-headline" data-tone="money"><span class="ds-hl-label"><i class="ds-ico" data-tone="money">${I("renew")}</i><span>Renewing in 14 days</span></span><b class="ds-hl-num" data-count="c4.r14">${nf.format(in14.length)}</b><span class="ds-hl-foot"><span class="ds-hl-sub">${in14.length ? esc(sum) + " to charge" : "None due"}</span></span></div>
      <div class="ds-card ds-headline" data-tone="info"><span class="ds-hl-label"><i class="ds-ico" data-tone="info">${LOGO("stripe", 18, false)}</i><span>Live subscriptions</span></span><b class="ds-hl-num" data-count="c4.rsub">${nf.format(subs.length)}</b><span class="ds-hl-foot"></span></div>
      <div class="ds-card ds-headline" data-tone="watch"><span class="ds-hl-label"><i class="ds-ico" data-tone="watch">${I("video")}</i><span>Packs finished</span></span><b class="ds-hl-num" data-count="c4.rpk">${nf.format(packs.length)}</b><span class="ds-hl-foot"><span class="ds-hl-sub">Offer the next pack</span></span></div>
    </div>
    <section class="ds-card c4-card"><header class="ds-card-h"><i class="ds-ico" data-tone="money">${I("calendar")}</i><h2>Subscriptions <span class="ds-count">${nf.format(subs.length)}</span></h2></header>
      ${subs.length ? `<ul class="c4-list c4-rlist">${subs.map(srow).join("")}</ul>` : `<div class="ds-empty"><i class="ds-ico lg" data-tone="neutral">${I("renew")}</i><b>No live subscriptions</b><p>Stripe shows no active retainer.</p></div>`}</section>
    <section class="ds-card c4-card"><header class="ds-card-h"><i class="ds-ico" data-tone="watch">${I("video")}</i><h2>Packs finished <span class="ds-count">${nf.format(packs.length)}</span></h2></header>
      ${packs.length ? `<ul class="c4-list c4-rlist">${packs.map(prow).join("")}</ul>` : `<div class="ds-empty"><i class="ds-ico lg" data-tone="ok">${I("check")}</i><b>No finished packs</b><p>Every pack client still has videos coming.</p></div>`}</section>
  </div>`;
}

function view(d) {
  CUR = d; const s = qs().get("s") || "";
  const html = s === "board" ? viewBoard(d) : s === "renewals" ? viewRenewals(d) : viewList(d);
  return html;
}

/* ---------- the client panel ---------- */
function journeyHtml(c) {
  const lost = isLost(c), steps = c.stage === "delivered" ? TRACK.slice(0, 6).concat("delivered") : TRACK.slice(0, 7).concat(lost ? "lost" : "renewed"), cur = steps.indexOf(c.stage);
  return `<ol class="c4-track${lost ? " is-lost" : ""}">${steps.map((k, i) => {
    /* r9 #16: no journey call date, but a past call on record (the Next step card's source): the Call step shows it */
    const nc = c.contact && c.contact.next_call_at, t = (c.journey || {})[k] || (k === "call" && nc && +new Date(nc) <= Date.now() ? nc : null), state = i === cur ? "cur" : i < cur ? (t ? "done" : "skip") : "todo", [lab, ico, tone] = ST[k];
    /* r11 #13: a call from the contact record that is later than Paid is the latest call, not the first: it says "last" */
    const pd = (c.journey || {}).paid, lastCall = k === "call" && !(c.journey || {}).call && t && pd && +new Date(t) > +new Date(pd);
    /* r11 #13: the current Renewal step shows the same countdown as Money; other current steps say it is time in the stage */
    const rn = k === "renewal_due" && c.renewal && c.renewal.days_left != null ? renewOf(c).txt : "";
    const dTxt = state === "cur" && rn ? rn : state === "cur" && c.days_in_stage != null ? days(c.days_in_stage) + " in" : t ? (lastCall ? "last " : "") + dd(t) : state === "skip" ? "no record" : "";
    return `<li class="c4-step is-${state}"${state === "cur" ? ` data-tone="${tone}"` : ""}><span class="c4-dot">${state === "done" ? I("check") : state === "cur" ? I(ico) : ""}</span>
      <span class="c4-step-l">${esc(SHORT[k] || lab)}</span><span class="c4-step-d"${state === "cur" && c.days_in_stage != null ? ` title="${esc(days(c.days_in_stage) + " in this stage")}"` : ""}>${esc(dTxt)}</span></li>`;
  }).join("")}</ol>`;
}
function moodHead(c) {
  const m = c.mood, M = m && MOOD[m.mood];
  const who = m ? `${m.source === "ai" ? "AI" : esc(m.set_by || "A founder")} · ${esc(ago(m.at))}` : "";
  return `<div class="c4-mood-h">${face(m, true)}<span class="c4-mood-t"><b>${M ? esc(M[0]) : "Not scored yet"}</b><span>${m ? (m.reason ? esc(m.reason) : "No reason given") : "The AI has not scored this client yet."}</span>${who ? `<small>${who}</small>` : ""}</span></div>`;
}
function moodHtml(c) {
  const m = c.mood;
  return `<div class="c4-mood" id="c4-mood">
    ${moodHead(c)}
    <div class="ds-plus c4-mset" data-keep>
      <button type="button" class="ds-plus-btn" aria-expanded="false">${I("plus")}Change mood</button>
      <div class="ds-plus-body"><form class="c4-mform" id="c4-mform" novalidate>
        <div class="c4-faces" role="radiogroup" aria-label="Mood">${Object.entries(MOOD).map(([k, [l, i, t]]) => `<button type="button" role="radio" data-mood="${k}" data-tone="${t}" aria-checked="${!!m && m.mood === k}"><span class="c4-face" data-tone="${t}">${I(i)}</span>${esc(l)}</button>`).join("")}</div>
        <label class="ds-field">${I("edit")}<input name="why" type="text" maxlength="200" placeholder="Why? One short line" aria-label="Why"><button type="button" class="ds-iconbtn" data-clear aria-label="Clear" tabindex="-1">${I("x")}</button></label>
        <div class="c4-mform-f"><span class="c4-mmsg" id="c4-mmsg" role="status"></span><button type="submit" class="ds-btn is-primary sm">Save</button></div>
      </form></div>
    </div></div>`;
}
function videosHtml(c) {
  const v0 = c.videos || {}, paid = v0.paid, k = (x) => x == null ? `<b class="ds-missing">—</b>` : `<b>${nf.format(x)}</b>`;
  /* r9 #11: a posted video was sent, so Sent shows at least Posted (display only; owed keeps the server's numbers) */
  const raise = v0.sent != null && v0.posted != null && v0.posted > v0.sent, wait = paid && v0.owed > 0 ? +v0.made_not_sent || 0 : 0,
    v = Object.assign({}, v0, raise ? { sent: v0.posted } : {}, paid && v0.owed > 0 ? { built: Math.max(v0.built || 0, paid - v0.owed + wait) } : {});   // 12-22: Made counts the finished ones that wait
  const pct = x => paid ? Math.max(0, Math.min(100, Math.round(100 * (x || 0) / paid))) : 0;
  /* r10 #24: the bar is this period only. Sent (the board count can hold earlier periods) never draws past Built or Paid, and the videos
     still to make (the same owed number as the line below) are a red share on the right, so 2 late never looks 100% done */
  const sentBar = v.sent == null ? null : Math.max(v.posted || 0, Math.min(v.sent, paid && v.owed > 0 ? Math.max(0, paid - v.owed) : v.built != null ? v.built : paid)), miss = paid && v.owed > wait ? Math.min(v.owed - wait, paid) : 0;
  const per = v.period_start || v.period_end ? `${dd(v.period_start)} to ${dd(v.period_end)}` : "No paid period on record";
  const pf = c._platforms.length && v.posted > 0 ? `<span class="ds-logos">${c._platforms.slice(0, 5).map(p => LOGO(p, 14)).join("")}</span>` : "";
  return `<section class="c4-sec"><header class="c4-sec-h"><i class="ds-ico sm" data-tone="accent">${I("video")}</i><h3>Videos this period</h3>${!v.period_open && (v.period_start || v.period_end) ? `<span class="ds-pill" data-tone="neutral">Ended</span>` : ""}${v.late ? `<span class="ds-pill" data-tone="risk">${nf.format(v.late)} late</span>` : ""}</header>
    <p class="c4-per">${esc(per)}</p>
    <div class="c4-vstats"><span>${k(paid)}<small>Paid</small></span><span>${k(v.built)}<small>Made</small></span><span>${k(v.sent)}<small>Sent</small></span><span>${k(v.posted)}<small>Posted ${pf}</small></span></div>
    ${paid ? `<div class="c4-vbar" role="img" aria-label="${esc(`${v.built ?? "unknown"} made, ${v.sent ?? "unknown"} sent, ${v.posted ?? "unknown"} posted of ${paid} paid${miss ? `, ${miss} still to make` : ""}`)}"><i class="c4-vb-b" data-w="${pct(v.built)}"></i><i class="c4-vb-s" data-w="${pct(sentBar)}"></i><i class="c4-vb-p" data-w="${pct(v.posted)}"></i>${miss ? `<i class="c4-vb-m" data-w="${pct(miss)}"></i>` : ""}</div>
      <p class="c4-vleg"><span class="c4-k b"></span>Made <span class="c4-k s"></span>Sent <span class="c4-k p"></span>Posted${miss ? ` <span class="c4-k m"></span>Still to make` : ""}</p>` : `<p class="c4-note">${paid == null && !isLost(c) ? "The order has no video count, so we cannot say how many are owed." : "No paid videos in this period."}</p>`}
    ${!raise && v.sent != null && paid != null && v.sent > paid ? `<p class="c4-note"><span class="ds-pill" data-tone="watch">${I("alert")}Sent ${nf.format(v.sent)} &gt; paid ${nf.format(paid)}</span> The bar stops at paid. Sent is the board count: it can include videos from earlier periods.</p>`
      : !raise && v.sent != null && v.built != null && v.sent > v.built ? `<p class="c4-note">Sent is the board count. It can include videos from earlier periods.</p>` : ""}
    ${raise ? `<p class="c4-note">Sent counts the ${nf.format(v0.posted)} posted videos. The board had ${nf.format(v0.sent)}.</p>` : ""}
    ${paid && v.owed != null ? `<p class="c4-left-big"><b>${nf.format(v.owed)}</b> left to deliver${wait ? ` · ${nf.format(wait)} made, not sent` : ""}${v.period_open ? "" : " (period ended)"}</p>${bsOf(c) ? `<p class="c4-note c4-bs-d">${bsPill(bsOf(c))} ${esc(bsOf(c).src || "No state on this order yet. Read the client's emails before you build.")}</p>` : ""}` : ""}
    ${sizeHtml(c)}
  </section>`;
}
/* r4b: founders set an order's video count (rpc crm_order_set p_shorts; the orders audit trigger logs who/old/new). Empty field: never a guess
   (r9 #19: the current count is only placeholder text, the value stays empty). */
const sizePh = (ord, paid) => paid == null ? `Videos paid on order #${ord}` : `Now ${nf.format(paid)}. New count for order #${ord}`;
function sizeHtml(c) {
  const ord = ((c.videos || {}).order_ids || []).slice(-1)[0];
  if (!ord) return "";
  return `<div class="ds-plus c4-sset" data-keep>
      <button type="button" class="ds-plus-btn" aria-expanded="false">${I("edit")}${c.videos.paid == null ? "Set the video count" : "Fix the video count"}</button>
      <div class="ds-plus-body"><form class="c4-sform" id="c4-sform" data-ord="${esc(ord)}" novalidate>
        <label class="ds-field">${I("video")}<input name="n" type="number" inputmode="numeric" min="1" max="500" step="1" placeholder="${esc(sizePh(ord, c.videos.order_ids.length > 1 ? null : c.videos.paid))}" aria-label="Videos paid on order ${esc(ord)}"></label>
        <div class="c4-mform-f"><span class="c4-mmsg" id="c4-smsg" role="status"></span><button type="submit" class="ds-btn is-primary sm">Save</button></div>
      </form></div>
    </div>`;
}
async function saveSize(form) {
  const msg = form.querySelector("#c4-smsg"), btn = form.querySelector('button[type="submit"]'), ord = +form.dataset.ord, n = +form.elements.n.value;
  const id = form.closest(".ds-panel")?.dataset.c4;   // captured before the await: a refill mid-save can detach this form
  if (!ord || !Number.isInteger(n) || n < 1 || n > 500) { msg.classList.remove("is-ok"); msg.textContent = "Type a whole number from 1 to 500."; MO() && MO().shake(form); return; }
  btn.disabled = true; msg.textContent = ""; msg.classList.remove("is-ok");
  try {
    const A = API || W.BEJU_CRM_API, r = await A.sb().rpc("crm_order_set", { p_id: ord, p_shorts: n });
    if (r.error) throw r.error;
    form.reset(); form.elements.n.placeholder = sizePh(ord, n);
    /* 12-22: read the numbers back from the server, never work them out here (one rule, in order_progress) */
    const J = await A.sb().rpc("crm_client_journey"), srv = J.error ? null : (J.data || []).find(x => x.id === id);
    const c = CUR && CUR.list.find(x => x.id === id);
    if (c && c.videos && srv && srv.videos) {
      Object.assign(c.videos, srv.videos);
      const sec = form.closest(".c4-sec"), tmp = D.createElement("div"); tmp.innerHTML = videosHtml(c);
      const fresh = tmp.firstElementChild, keep = form.closest(".c4-sset"), slot = fresh.querySelector(".c4-sset");
      if (sec && keep && slot && sec.isConnected) { slot.replaceWith(keep); sec.replaceWith(fresh); setBars(fresh); const lb = keep.querySelector(".ds-plus-btn"); if (lb) lb.innerHTML = `${I("edit")}Fix the video count`; }
      const root = D.getElementById("spage"), r = root && root.querySelector(`[data-c4row="${CSS.escape(id)}"]`);
      if (r) { const t = D.createElement("ul"); t.innerHTML = row(c, true); r.replaceWith(t.firstElementChild); filterQ(root); }
      const hr = root && !LIST_OFF(root.querySelector(".c4")) && root.querySelector(".c4-hrow"); if (hr) { const t = D.createElement("div"); t.innerHTML = headlines(CUR.list); hr.replaceWith(t.firstElementChild); }
    }
    msg.classList.add("is-ok"); msg.textContent = `Saved: order #${ord} = ${n} videos.${srv ? "" : " Reload to see the new count."}`;
    MO() && MO().successCheck && MO().successCheck(msg);
  } catch (e) {
    msg.textContent = `Couldn't save: ${String(e && e.message || e).slice(0, 120)}`;
    MO() && MO().shake(form);
  } finally { btn.disabled = false; }
}
function moneyHtml(c) {
  const m = c.money || {}, r = c.renewal;
  const cd = r ? `<div class="c4-count" data-tone="${renewOf(c).tone || "info"}"><b${r.days_left == null ? ' class="ds-missing"' : ""}>${r.days_left == null ? "—" : r.days_left < 0 ? nf.format(-r.days_left) : nf.format(r.days_left)}</b><span>${r.days_left == null ? "renewal date unknown" : r.days_left < 0 ? "days late" : Math.abs(r.days_left) === 1 ? "day to renewal" : "days to renewal"}<small>${esc(dd(r.at))}${r.cancel_at_period_end ? " · cancels" : ""}${r.status === "past_due" ? " · past due" : ""}</small></span></div>`
    : `<p class="c4-note">${c.stage === "delivered" ? "No subscription. The pack is done: offer the next one." : isLost(c) ? "No live subscription." : "No subscription on record."}</p>`;
  return `<section class="c4-sec"><header class="c4-sec-h"><i class="ds-ico sm" data-tone="money">${I("money")}</i><h3>Money</h3></header>
    <div class="c4-mgrid"><span><b>${esc(money(m.price, m.currency))}</b><small class="c4-plan">${esc(m.plan || "No plan")}</small></span><span><b>${esc(money(m.paid_total, m.currency))}</b><small>Paid in total</small></span><span><b${m.payments == null ? ' class="ds-missing"' : ""}>${m.payments == null ? "—" : nf.format(m.payments)}</b><small>${m.payments === 1 ? "payment" : "payments"}${m.last_payment_at ? ", last " + esc(dd(m.last_payment_at)) : ""}</small></span></div>
    ${cd}${m.payments && window.BEJU_PATH ? window.BEJU_PATH.block(c.id, null, true) : ""}</section>`;
}
function panelBody(c) {
  const v = c.videos || {}, em = (c.emails || [])[0], ord = (v.order_ids || []).slice(-1)[0];
  const flags = flagsOf(c);
  const link = (href, ico, label, inApp) => inApp ? `<a class="c4-link" href="?p=${href}" data-hb-p="${href.split("&")[0]}"${href.includes("&") ? ` data-hb-x="${esc(href.split("&").slice(1).join("&"))}"` : ""}>${ico}<span>${esc(label)}</span></a>`
    : `<a class="c4-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${ico}<span>${esc(label)}</span>${I("external")}</a>`;
  const links = [
    ord != null ? link(`job&id=${encodeURIComponent("order:" + ord)}`, `<i class="ds-ico sm" data-tone="orange">${I("board")}</i>`, "Open job", true) : "",
    em ? link(`inbox&t=${encodeURIComponent(em)}`, `<i class="ds-ico sm is-plain">${LOGO("gmail", 18, false)}</i>`, "Inbox thread", true) : "",
    link(`client&c=${encodeURIComponent(c.id)}`, `<i class="ds-ico sm" data-tone="pink">${I("user")}</i>`, "Orders and payments", true),
    c._stripe ? link(c._stripe, `<i class="ds-ico sm is-plain">${LOGO("stripe", 18, false)}</i>`, "Stripe subscription") : "",
  ].concat(c._links.slice(0, 4).map(l => link(l.url, `<i class="ds-ico sm is-plain">${LOGO(l.pf, 18, false)}</i>`, l.label || LOGO_LABEL(l.pf)))).filter(Boolean).join("");
  return `<div class="c4-ptop">${stPill(c.stage)}${c._held ? `<span class="ds-pill" data-tone="risk" title="A founder hold is open: no automatic emails to this person">${I("flag")}Sends held</span>` : ""}${c.days_in_stage != null ? `<span class="c4-ptop-d">${esc(days(c.days_in_stage))} in this stage</span>` : ""}${c._owner !== undefined ? `<span class="c4-ptop-d">Owner: ${c._owner ? esc(c._owner) : "—"}</span>` : ""}</div>
    <section class="c4-sec"><header class="c4-sec-h"><i class="ds-ico sm" data-tone="accent">${I("journey")}</i><h3>Journey</h3></header>${journeyHtml(c)}</section>
    <section class="c4-sec"><header class="c4-sec-h"><i class="ds-ico sm" data-tone="pink">${I("heart")}</i><h3>Mood</h3></header>${moodHtml(c)}</section>
    ${flags.length ? `<section class="c4-sec"><header class="c4-sec-h"><i class="ds-ico sm" data-tone="risk">${I("alert")}</i><h3>Watch out</h3></header><ul class="c4-flags">${flags.map(f => `<li><span class="ds-pill" data-tone="${f.level === "red" ? "risk" : "watch"}">${I("alert")}${esc(f.text)}</span></li>`).join("")}</ul></section>` : ""}
    ${videosHtml(c)}
    ${moneyHtml(c)}
    <section class="c4-sec"><header class="c4-sec-h"><i class="ds-ico sm" data-tone="teal">${I("flag")}</i><h3>Next step</h3></header>
      <p class="c4-next">${c.next_step ? esc(c.next_step) : `<span class="ds-missing">No next step on record</span>`}${c.next_step_due ? (vday(c.next_step_due) < vday(Date.now()) ? `<span class="ds-pill" data-tone="risk">${I("clock")}${esc(dd(c.next_step_due))} · late</span>` : `<span class="ds-pill" data-tone="info">${I("clock")}${esc(dd(c.next_step_due))}</span>`) : ""}</p>
      ${c.contact && (c.contact.last_contact_at || c.contact.next_call_at) ? `<p class="c4-note">${c.contact.next_call_at ? `${+new Date(c.contact.next_call_at) >= Date.now() ? "Next" : "Last"} call ${esc(dd(c.contact.next_call_at))}. ` : ""}${c.contact.last_contact_at ? `Last contact ${esc(ago(c.contact.last_contact_at))}.` : ""}</p>` : ""}</section>
    <section class="c4-sec"><header class="c4-sec-h"><i class="ds-ico sm" data-tone="info">${I("link")}</i><h3>Links</h3></header><div class="c4-links">${links}</div></section>`;
}
function setBars(root) {
  const go = () => root.querySelectorAll(".c4-vbar [data-w]").forEach(el => el.style.setProperty("--w", el.dataset.w + "%"));
  MO() && MO().calm && MO().calm() ? go() : requestAnimationFrame(() => requestAnimationFrame(go));
}
let OPEN_ID = null, SILENT = false, OPENED_AT = 0;
/* r10 #41: motion.js adds is-open two frames after openPanel, and closePanel skips a panel without it. A close asked for in those
   frames (Escape, Back) waits until the panel is really open, then closes it, so it never reopens by itself. */
const opening = p => !!p && !p.hidden && !p.classList.contains("is-open") && performance.now() - OPENED_AT < 400;
function afterOpen(p, fn, n = 0) { if (p.classList.contains("is-open")) fn(); else if (n < 20) requestAnimationFrame(() => afterOpen(p, fn, n + 1)); }
const panelEl = () => MO() ? MO().panel("c4-panel") : null;
function fillPanel(p, c) {
  p.querySelector(".ds-panel-lead").innerHTML = av(c, "lg");
  p.querySelector(".ds-panel-t").textContent = c.name;
  p.querySelector(".ds-panel-b").innerHTML = panelBody(c);
  p.dataset.c4 = c.id; setBars(p);
}
function urlFor(id) { const u = new URL(location.href); u.searchParams.set("p", "clients"); id ? u.searchParams.set("c", id) : u.searchParams.delete("c"); return u; }
function openClient(id, push) {
  const c = CUR && CUR.list.find(x => x.id === id), p = panelEl(); if (!c || !p) return false;
  if (push && qs().get("c") !== id) history.pushState({ p: "clients", c4: id }, "", urlFor(id));
  fillPanel(p, c); OPEN_ID = id; markRow(id);
  if (!p.classList.contains("is-open") && !opening(p)) { OPENED_AT = performance.now(); MO().openPanel(p, { onClose: onPanelClose, focus: p.querySelector("[data-ds-close]") }); }
  return true;
}
function onPanelClose() {
  OPEN_ID = null; OPENED_AT = 0; markRow(null);   // a closing panel is not an opening one (r10 #41)
  if (SILENT) return;
  if (qs().get("c")) { if (history.state && history.state.c4) history.back(); else history.replaceState({ p: "clients" }, "", urlFor(null)); }
}
function closeSilently() { const p = D.getElementById("c4-panel");
  if (!p || !p.classList.contains("is-open")) { OPEN_ID = null; if (opening(p)) afterOpen(p, () => { if (!(pg() === "clients" && qs().get("c"))) closeSilently(); }); return; }
  SILENT = true; try { MO().closePanel(p); } finally { SILENT = false; } }
D.addEventListener("keydown", ev => { if (ev.key !== "Escape") return; const p = D.getElementById("c4-panel"); if (opening(p)) afterOpen(p, () => MO().closePanel(p)); }, true);
function markRow(id) { D.querySelectorAll("#spage [data-c4]").forEach(a => a.dataset.c4 === id ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")); }
/* the URL decides: ?c= opens (or swaps) the panel, no ?c= closes it */
function syncPanel() {
  const id = qs().get("c"), p = D.getElementById("c4-panel");
  if (!id) { closeSilently(); return; }
  if (OPEN_ID === id && p && p.classList.contains("is-open")) {   // a repaint: refresh the facts, but never wipe an open form (mood or video count) or a focused field
    const c = CUR && CUR.list.find(x => x.id === id); if (c && !p.querySelector(".ds-plus.is-open") && !(p.contains(D.activeElement) && D.activeElement.matches("input, textarea, select"))) fillPanel(p, c); return; }
  if (!openClient(id, false)) { closeSilently(); if (CUR) history.replaceState({ p: "clients" }, "", urlFor(null)); }   // an unknown id: drop it from the URL
}
/* Back / Forward inside this page (only ?c= changed): handle it here, so side.js does not repaint the whole page */
addEventListener("popstate", ev => {
  if (pg() !== "clients") return; const u = qs(), cur = D.querySelector("#spage .c4");
  if (u.get("p") !== "clients" || !cur || (u.get("s") || "") !== (cur.dataset.s || "")) return;
  ev.stopImmediatePropagation(); syncPanel();
});
/* leaving the page (menu, palette, any link) closes the panel: it lives in <body>, not in the page */
new MutationObserver(() => { if (pg() !== "clients") { closeSilently(); S_SEEN = null; } }).observe(D.documentElement, { attributes: true, attributeFilter: ["data-pg"] });   // r8 #6: S_SEEN reset, so the next ?s= link into Clients picks its tab again

/* ---------- mood override (the only write) ---------- */
const MOOD_SEQ = {};   // r11 #23: per client, only the newest save may apply its answer or roll back
async function saveMood(form) {
  const p = form.closest(".ds-panel"), id = p && p.dataset.c4, c = CUR && CUR.list.find(x => x.id === id);
  const pick = form.querySelector('[data-mood][aria-checked="true"]'), why = form.elements.why.value.trim(), msg = form.querySelector("#c4-mmsg");
  if (!c) return;
  if (!pick) { msg.textContent = "Pick a face first."; MO() && MO().shake(form.querySelector(".c4-faces")); return; }
  const prev = c.mood, mood = pick.dataset.mood, btn = form.querySelector('button[type="submit"]'), tok = (MOOD_SEQ[id] = (MOOD_SEQ[id] || 0) + 1);
  c.mood = { mood, reason: why || null, source: "founder", set_by: "you", at: new Date().toISOString() };   // optimistic
  const paint = () => {
    const h = p.dataset.c4 === id && p.querySelector("#c4-mood .c4-mood-h"); if (h) h.outerHTML = moodHead(c);   // the panel may show another client by now
    const r = D.querySelector(`#spage [data-c4row="${CSS.escape(id)}"]`); if (r) r.querySelectorAll(".c4-md, .c4-mface").forEach(x => { x.innerHTML = face(c.mood); });
    D.querySelectorAll(`#spage .c4-bc[data-c4="${CSS.escape(id)}"] .c4-face, #spage .c4-rrow[data-c4="${CSS.escape(id)}"] .c4-md`).forEach(x => { if (x.classList.contains("c4-face")) x.outerHTML = face(c.mood); else x.innerHTML = face(c.mood); });
  };
  /* the list view's headline cards and tab counts depend on mood ("Need attention") */
  const counts = () => { const root = D.getElementById("spage"), box = root && root.querySelector(".c4"); if (!box || LIST_OFF(box) || !CUR) return;
    const hr = root.querySelector(".c4-hrow"); if (hr) { const tmp = D.createElement("div"); tmp.innerHTML = headlines(CUR.list); hr.replaceWith(tmp.firstElementChild); }
    root.querySelectorAll(".c4-tabs [data-c4st]").forEach(b => { const n = b.querySelector(".c4-n"); if (n) n.textContent = nf.format(CUR.list.filter(x => inStage(x, b.dataset.c4st)).length); });
    if (MDF || STF === "attn") repaintList(root); };
  paint(); btn.disabled = true; msg.textContent = "";
  try {
    const A = API || W.BEJU_CRM_API, r = await A.sb().rpc("crm_mood_set", { p_client: id, p_mood: mood, p_reason: why || null });
    if (r.error) throw r.error;
    if (MOOD_SEQ[id] !== tok) return;
    const row = r.data && typeof r.data === "object" ? r.data : null;
    if (row && MOOD[row.mood]) c.mood = { mood: row.mood, reason: row.reason ?? (why || null), source: row.source || "founder", set_by: row.set_by || "you", at: row.at || c.mood.at };
    const c2 = CUR && CUR.list.find(x => x.id === id); if (c2 && c2 !== c) c2.mood = c.mood;   // a live refresh replaced the list during the save
    paint(); counts();
    if (p.dataset.c4 !== id) return;
    const plus = form.closest(".ds-plus"); if (plus && MO()) MO().plusToggle(plus, false);
    form.reset(); syncClear(form.elements.why); form.querySelectorAll("[data-mood]").forEach(b => b.setAttribute("aria-checked", String(b.dataset.mood === c.mood.mood)));
    const h = p.querySelector(".c4-mood-t b"); if (h && MO()) MO().successCheck(h);
  } catch (e) {
    if (MOOD_SEQ[id] !== tok) return;
    c.mood = prev; paint(); counts();
    if (p.dataset.c4 !== id) return;
    msg.textContent = `Couldn't save: ${String(e && e.message || e).slice(0, 120)}`;
    MO() && MO().shake(form);
  } finally { btn.disabled = false; }
}
D.addEventListener("click", ev => {
  const t = ev.target; if (!t.closest) return;
  const f = t.closest("#c4-panel [data-mood]");
  if (f) { f.parentNode.querySelectorAll("[data-mood]").forEach(b => b.setAttribute("aria-checked", String(b === f))); return; }
  const a = t.closest("#c4-panel a[data-hb-p]"); if (a && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey) closeSilently();   // hub.js then moves to that page
});
D.addEventListener("input", ev => { const t = ev.target; if (t.closest && t.closest('#c4-panel .ds-field input[name="why"]')) syncClear(t); });
/* r10 #7: an opened mood / sort menu scrolls up above the phone tab bar (or the window bottom) so every option can be tapped */
D.addEventListener("toggle", ev => { const d = ev.target; if (!d.open || !d.matches || !d.matches("#spage .c4-drop")) return; const pop = d.querySelector(".ds-drop-pop"), tb = D.getElementById("tabs"); if (!pop) return;
  const tr = tb && tb.getClientRects().length ? tb.getBoundingClientRect().top : innerHeight, over = pop.getBoundingClientRect().top + pop.offsetHeight + 8 - Math.min(tr, innerHeight);
  if (over > 0) scrollBy({ top: over, behavior: MO() && MO().calm() ? "auto" : "smooth" }); }, true);
D.addEventListener("submit", ev => { const f = ev.target.closest && ev.target.closest("#c4-mform"); if (!f) return; ev.preventDefault(); saveMood(f); });
D.addEventListener("submit", ev => { const f = ev.target.closest && ev.target.closest("#c4-sform"); if (!f) return; ev.preventDefault(); saveSize(f); });

/* the board and renewals views have no headline row or tabs; ?s=attn (or any tab key) is still the list (r8 #5) */
const LIST_OFF = box => !box || box.dataset.s === "board" || box.dataset.s === "renewals";

/* ---------- wire (runs after every paint of this page) ---------- */
function wire(A) {
  API = A; const root = A.el, s = qs().get("s") || "", box = root.querySelector(".c4"); if (!box) return;
  box.dataset.s = s; FIRST = false;
  const h1 = root.querySelector(".sp-h h1"); if (h1) h1.textContent = s === "board" ? "Journey board" : s === "renewals" ? "Renewals" : "Clients";
  const q = root.querySelector("#c4-q");
  if (q) { q.addEventListener("input", () => { Q = q.value; q.closest(".ds-field").classList.toggle("has-value", !!Q); syncClear(q); filterQ(root); }); filterQ(root); }
  syncPanel();
}
/* one delegated click handler for the page (bound once: #spage outlives every repaint) */
D.addEventListener("click", ev => {
    const t = ev.target; if (!t.closest || !t.closest("#spage .c4")) return;
    const root = D.getElementById("spage");
    const a = t.closest("a[data-c4]");
    if (a && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && !ev.altKey && ev.button === 0) { ev.preventDefault(); openClient(a.dataset.c4, true); return; }
    const st = t.closest("[data-c4st]");
    if (st) { pickTab(root, st); return; }
    const md = t.closest("[data-c4md]");
    if (md) { MDF = md.dataset.c4md; repaintTools(root); return; }
    const ow = t.closest("[data-c4ow]");
    if (ow) { OWF = ow.dataset.c4ow; repaintTools(root); return; }
    const so = t.closest("[data-c4so]");
    if (so) { SORT = so.dataset.c4so; repaintTools(root); return; }
    if (t.closest("[data-c4lost]")) { LOST_OPEN = true; const col = root.querySelector('.c4-colm[data-st="lost"] .c4-colb'); if (col) { col.innerHTML = CUR.list.filter(isLost).sort(SORTS.risk[1]).map(bcard).join(""); MO() && MO().stagger && MO().stagger(col); } return; }
    const hg = t.closest("[data-c4go]");
    if (hg) { const k = hg.dataset.c4go; if (k === "left") { SORT = "left"; STF = "active"; } else { STF = k; } MDF = ""; OWF = ""; repaintTools(root); root.querySelector(".c4-card")?.scrollIntoView({ behavior: MO() && MO().calm() ? "auto" : "smooth", block: "start" }); }
});
function pickTab(root, st) {
  STF = st.dataset.c4st;
  st.parentNode.querySelectorAll("[data-c4st]").forEach(b => { b.setAttribute("aria-selected", String(b === st)); b.tabIndex = b === st ? 0 : -1; });
  const b = root.querySelector("#c4-body"); if (b) b.setAttribute("aria-labelledby", st.id);
  repaintList(root);
}
/* r8 #29: the stage tabs follow the ARIA tabs pattern: arrows / Home / End move and pick (one tab stop, the list is the tabpanel) */
D.addEventListener("keydown", ev => {
  const st = ev.target.closest && ev.target.closest("#spage .c4-tabs [data-c4st]"); if (!st) return;
  const all = [...st.parentNode.querySelectorAll("[data-c4st]")], i = all.indexOf(st);
  const j = ev.key === "ArrowRight" ? (i + 1) % all.length : ev.key === "ArrowLeft" ? (i - 1 + all.length) % all.length : ev.key === "Home" ? 0 : ev.key === "End" ? all.length - 1 : -1;
  if (j < 0) return; ev.preventDefault();
  const to = all[j]; to.focus(); pickTab(D.getElementById("spage"), to);
  MO() && MO().tabs && MO().tabs(st.parentNode);
});
function filterQ(root) {
  const q = lc(Q); let n = 0;
  root.querySelectorAll("#c4-list > li").forEach(li => { const hit = !q || li.dataset.q.includes(q); li.hidden = !hit; if (hit) n++; });
  const none = root.querySelector("#c4-none"); if (none) none.hidden = n > 0 || !root.querySelector("#c4-list > li");
}
function repaintList(root) { const b = root.querySelector("#c4-body"); if (!b || !CUR) return; b.innerHTML = listInner(CUR.list); filterQ(root); MO() && MO().reveal && MO().reveal(b); }
function repaintTools(root) {   // a mood / sort change: redraw the card (the dropdown labels change too), keep the search text and focus calm
  const card = root.querySelector(".c4-card"); if (!card || !CUR) return;
  const tmp = D.createElement("div"); tmp.innerHTML = viewList(CUR); const fresh = tmp.querySelector(".c4-card");
  card.replaceWith(fresh); const q = fresh.querySelector("#c4-q");
  if (q) q.addEventListener("input", () => { Q = q.value; q.closest(".ds-field").classList.toggle("has-value", !!Q); syncClear(q); filterQ(root); });
  filterQ(root); MO() && MO().tabs && MO().tabs(fresh.querySelector(".ds-tabs"));
}

P.clients = {
  title: "Clients",
  head: ["Clients", ""],
  src: d => d ? ["CRM database", d.at] : null,
  load, view, wire,
};
})();
