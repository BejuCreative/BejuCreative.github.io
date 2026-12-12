/* BEJÚ founder CRM: "Active now" (?p=active) + the Today strip on Home. Ported 12-12 from the v7 mock-up (SIMAS: "no huge design
   changes, implement the things in the main CRM"; the CRM must be an ACTIVE interface: what do we owe today, what are our Claudes doing).
   READ-ONLY. Nothing here writes or sends.
   WHERE EVERY NUMBER COMES FROM (same rows crm.js already loads, so it matches the Home cards and follows any number fix in crm.js):
     window.BEJU_CRM_REPLIES.raw  = crm.js RAW rows (sync_status, checks = founder to-dos from tasks, calls, daily, payments, retainers, pipeline, approvals, clients)
     window.BEJU_CRM_REPLIES.d    = crm.js computed numbers (replyWait, sampDue, month money)
     window.BEJU_CRM_REPLIES.at   = when crm.js last loaded OK (the "read at" time of live tables)
   Own soft reads, only on the Active page: tasks (source claude + "Check:" cards), client_items (building / changes), client_health.
   Every number shows "as of" and goes grey when older than its source's own max_age_min (sync_status row) or its stated limit.
   A source that does not exist shows "no data", never a guess. Hand-offs per Claude tab (Main / Autopilot / Middleman) are files on the
   Mac only (scripts/data/handoff), not in the database: the panel says so.
   Registered with side.js through window.BEJU_SIDE_PAGES (loads before side.js). CSP: no inline styles (CSSOM only), look in active.css. */
(() => {
"use strict";
const CFG = window.BEJU_CRM || {}, TZ = CFG.timezone || "Europe/Vilnius", GOAL = +CFG.monthlyGoal || 0;
const esc = s => String(s ?? "").replace(/[&<>"'`]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" }[c]));
const lc = s => String(s || "").toLowerCase().trim();
const ms = t => { const v = t ? +new Date(t) : 0; return isFinite(v) ? v : 0; };
const ic = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const DF = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const TF = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayOf = t => t ? DF.format(new Date(t)) : "";
const hm = t => TF.format(new Date(t));
const dayNum = d => Math.round(Date.parse(d + "T00:00:00Z") / 864e5);
const today = () => dayOf(Date.now());
const usd = n => "$" + Math.round(+n || 0).toLocaleString("en-US");
const ago = t => { if (!t) return "never"; const m = Math.max(0, Math.round((Date.now() - ms(t)) / 6e4)); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
const missing = e => !!e && (/42P01|PGRST20[45]|does not exist|schema cache|Could not find the (table|function)/i.test(`${e.code || ""} ${e.message || ""}`));
const R = () => window.BEJU_CRM_REPLIES || null;
const who = by => { const b = lc(by); return /simas/.test(b) ? "Simas's Claude" : /benas/.test(b) ? "Benas's Claude" : by ? String(by) : "Claude"; };
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

/* ---------------- the numbers: value + where it was read + whether that is old ---------------- */
const syncRow = (raw, name) => ((raw && raw.sync) || []).find(s => s.name === name) || null;
/* freshness: the sync row's own ran_at / max_age_min when there is one (crm.js staleOf), else the page's last good load */
function fresh(raw, at, name, fallbackMax) {
  const s = name ? syncRow(raw, name) : null;
  if (s && s.ran_at) { const max = +s.max_age_min || fallbackMax || 0; return { at: s.ran_at, old: !s.ok || (max > 0 && (Date.now() - ms(s.ran_at)) / 6e4 > max), bad: s.ok === false, src: name }; }
  return { at: at || null, old: !at || (Date.now() - ms(at)) / 6e4 > (fallbackMax || 10), bad: false, src: "page load" };
}
const asof = f => !f || !f.at ? "no read yet" : `as of ${ms(f.at) > Date.now() - 12 * 36e5 ? hm(f.at) : `${dayOf(f.at).slice(5)} ${hm(f.at)}`}${f.bad ? " · last run failed" : ""}`;

function numbers(raw, d, at) {
  const t = today(), out = {};
  /* 1. replies waiting: crm.js's ONE list (hero, Leads badge, Do next read the same) */
  out.replies = d && Array.isArray(d.replyWait) ? { v: d.replyWait.length, f: fresh(raw, at, "replies", 15), sub: "waiting on us", page: null } : null;
  /* 2. overdue founder to-dos (tasks, status todo, due day before today) */
  if (Array.isArray(raw.checks)) {   // crm.js loads the founder to-dos (tasks, status todo, founder sources) into RAW.checks
    const od = raw.checks.filter(x => x.due_at && dayOf(x.due_at) < t), by = o => od.filter(x => (x.owner || "Both") === o).length;
    out.overdue = { v: od.length, f: fresh(raw, at, null, 10), sub: od.length ? `Simas ${by("Simas")} · Benas ${by("Benas")} · Both ${od.length - by("Simas") - by("Benas")}` : "none overdue", page: "todos" };
  } else out.overdue = null;
  /* 3. calls today (cal.com bookings) */
  if (Array.isArray(raw.calls)) {
    const cs = raw.calls.filter(x => x.status === "booked" && dayOf(x.start_at) === t).sort((a, b) => ms(a.start_at) - ms(b.start_at)), nxt = cs.find(x => ms(x.end_at || x.start_at) >= Date.now() - 15 * 6e4);
    out.calls = { v: cs.length, f: fresh(raw, at, null, 30), sub: cs.length ? (nxt ? `next ${hm(nxt.start_at)} ${nxt.name || nxt.email || ""}`.trim() : "all done for today") : "no calls booked", page: null };
  } else out.calls = null;
  /* 4. samples due (crm.js sampDue: said yes / claimed / built, not held) */
  out.samples = d && d.sampDue ? { v: d.sampDue.n, f: fresh(raw, at, "sheet", 150), sub: d.sampDue.late ? `${d.sampDue.late} over a day old` : "none late", page: "samples" } : null;
  /* 5. new leads contacted today vs the target (the target row is its own sync_status value; no row = no target) */
  if (Array.isArray(raw.daily)) {
    const n = raw.daily.filter(r => r.day === t).reduce((a, r) => a + (+r.new_leads || 0), 0), ts = syncRow(raw, "new_lead_target"), tg = ts ? parseInt(ts.detail, 10) : NaN, f = fresh(raw, at, "instantly", 40);
    const tf = ts ? { at: ts.ran_at, old: (Date.now() - ms(ts.ran_at)) / 36e5 > 26 } : null;
    out.leads = { v: n, of: tg > 0 ? tg : null, f, tf, sub: tg > 0 ? `target ${tg} (${asof(tf).replace("as of ", "set ")})` : "no target set", page: null };
  } else out.leads = null;
  return out;
}

/* ---------------- the Today tiles (one html for Home and for the page) ---------------- */
function tile(label, n, key) {
  if (!n) return `<div class="ac-t ac-nd" data-k="${key}"><span class="ac-l">${esc(label)}</span><b class="ac-v">no data</b><small>no source read yet</small></div>`;
  const f = n.f, v = n.of ? `${n.v}<small> / ${n.of}</small>` : String(n.v), pct = n.of ? Math.min(100, Math.round(100 * n.v / n.of)) : null;
  const tag = n.page ? "button" : "div", att = n.page ? ` type="button" data-act="page" data-p="${n.page}"` : "";
  return `<${tag} class="ac-t${f.old ? " old" : ""}${n.v && key !== "leads" ? " hot" : ""}" data-k="${key}"${att}><span class="ac-l">${esc(label)}</span><b class="ac-v">${v}</b>${pct != null ? `<i class="ac-bar" aria-hidden="true"><i data-v="w:${Math.max(2, pct)}%"></i></i>` : ""}<small>${esc(n.sub)}</small><em class="ac-as${f.old ? " old" : ""}" title="${esc(f.old ? "Older than its sync interval: may be out of date" : "Fresh")}">${esc(asof(f))}${f.old ? " · old" : ""}</em></${tag}>`;
}
function todayHtml(N) {
  return `${tile("Replies waiting", N.replies, "replies")}${tile("Overdue to-dos", N.overdue, "overdue")}${tile("Calls today", N.calls, "calls")}${tile("Samples due", N.samples, "samples")}${tile("New leads vs target", N.leads, "leads")}`;
}
function vars(root) { root.querySelectorAll("[data-v]").forEach(el => el.dataset.v.split(";").forEach(p => { const i = p.indexOf(":"); if (i > 0) el.style.setProperty("--" + p.slice(0, i), p.slice(i + 1)); })); }

/* ---------------- Home strip ---------------- */
let LASTSIG = "";
function paintStrip(force) {
  const el = document.getElementById("act-strip"), rp = R(); if (!el || !rp || !rp.raw || !rp.d) return;
  const sig = `${rp.at}|${document.documentElement.dataset.tab}`; if (!force && sig === LASTSIG && el.firstChild) return; LASTSIG = sig;
  el.innerHTML = `<div class="ac-row" role="group" aria-label="Today">${todayHtml(numbers(rp.raw, rp.d, rp.at))}</div><button type="button" class="ac-go" data-act="page" data-p="active">Active now: Claudes, clients, money ${ic("chev")}</button>`;
  vars(el);
}

/* ---------------- the page ---------------- */
let X = null, XAT = 0, XBUSY = false, XERR = {};   // the page's own soft reads
const CLAUDE_OPEN = new Set(["todo", "doing", "fixing", "waiting"]);
async function loadExtra(api) {
  const sb = api.sb(); if (!sb || XBUSY) return; XBUSY = true;
  const soft = async (key, q) => { try { const { data, error } = await q; if (error) { XERR[key] = missing(error) ? "missing" : "error"; return null; } delete XERR[key]; return data || []; } catch { XERR[key] = "error"; return null; } };
  try {
    const TC = "id,title,owner,status,due_at,source,source_ref,created_by,created_at,done_at";
    const [cl, ck, it, ch] = await Promise.all([
      soft("claude", sb.from("tasks").select(TC).eq("source", "claude").order("created_at", { ascending: false }).limit(100)),
      soft("checks", sb.from("tasks").select(TC).ilike("title", "Check:%").order("created_at", { ascending: false }).limit(100)),
      soft("items", sb.from("client_items").select("id,client_name,title,status,status_at").in("status", ["building", "changes"]).order("status_at", { ascending: false }).limit(60)),
      soft("health", sb.from("client_health").select("client_id,name,status,data,checked_at")),
    ]);
    X = { claude: cl, checks: ck, items: it, health: ch }; XAT = Date.now();
  } finally { XBUSY = false; }
}

/* Claudes panel: only what the database holds */
function claudes(raw, d, at) {
  const a = [], sec = (title, n, rows, empty) => `<section class="ac-col"><h3>${esc(title)} <span class="n">${n == null ? "no data" : n}</span></h3>${rows == null ? `<p class="ac-none">no data source</p>` : rows.length ? `<ul class="ac-ls">${rows.join("")}</ul>` : `<p class="ac-none">${esc(empty)}</p>`}</section>`;
  const li = (txt, meta, cls) => `<li class="${cls || ""}"><span class="ac-lt">${esc(txt)}</span><small>${esc(meta)}</small></li>`;
  const X0 = X || {}, ct = X0.claude, ck = X0.checks, items = X0.items;
  const taskRows = (rows, st) => (rows || []).filter(t => st.includes(t.status));
  const run = [], que = [];
  taskRows(ct, ["doing"]).forEach(t => run.push(li(t.title, `${who(t.created_by)} · started ${ago(t.created_at)}`)));
  ((items || []).filter(i => i.status === "building")).slice(0, 8).forEach(i => run.push(li(`${i.client_name || "Client"}: ${i.title}`, `video job · building since ${ago(i.status_at)}`)));
  const pipe = Array.isArray(raw.pipeline) ? raw.pipeline : null;
  const sm = st => (pipe || []).filter(p => String(p.status || "").toUpperCase() === st);
  sm("CLAIMED").slice(0, 6).forEach(p => run.push(li(`Free sample: ${p.name || p.email}`, "claimed, being built")));
  taskRows(ct, ["todo"]).forEach(t => que.push(li(t.title, `${who(t.created_by)} · queued ${ago(t.created_at)}`)));
  ((items || []).filter(i => i.status === "changes")).slice(0, 6).forEach(i => que.push(li(`${i.client_name || "Client"}: ${i.title}`, `changes asked · ${ago(i.status_at)}`)));
  sm("YES").slice(0, 6).forEach(p => que.push(li(`Free sample: ${p.name || p.email}`, "said yes, not claimed yet")));
  const A = window.BEJU_APPROVALS; let Q = null; try { Q = A && A.queue ? A.queue(raw) : null; } catch (e) { Q = null; }
  const wait = [];
  (Q ? Q.items : []).slice(0, 8).forEach(x => wait.push(li(x.title, `${x.requester} · ${x.urgency}${x.status === "held" ? " · held" : ""} · ${ago(x.at)}`, x.urgency === "money" ? "r" : "")));
  taskRows(ck, ["todo", "fixing"]).slice(0, 8).forEach(t => wait.push(li(t.title, `${who(t.created_by)} · check card · ${ago(t.created_at)}${t.status === "fixing" ? " · sent back" : ""}`)));
  const done = [...(ct || []), ...(ck || [])].filter(t => t.status === "done" && t.done_at).sort((x, y) => ms(y.done_at) - ms(x.done_at)).slice(0, 5)
    .map(t => li(t.title, `${who(t.created_by)} · ${ago(t.done_at)}`, "g"));
  const haveRun = ct != null || items != null || pipe, haveDone = ct != null || ck != null;
  const beats = ((raw.sync || []).filter(s => /^hb:/.test(s.name))).map(s => { const p = s.name.split(":"), age = (Date.now() - ms(s.ran_at)) / 6e4, st = !!(+s.max_age_min && age > +s.max_age_min);
    return `<li class="${st ? "old" : ""}"><span class="ac-dot${st ? " old" : ""}" aria-hidden="true"></span><span class="ac-lt">${esc(p[1] === "benas" ? "Benas" : "Simas")} · ${esc((p[2] || "").replace(/_/g, " "))}</span><small>${esc(ago(s.ran_at))}${st ? " · stale" : ""}</small></li>`; });
  return `<section class="card sp-card ac-card" aria-labelledby="ac-h1"><h2 id="ac-h1">What our Claudes are doing <small>${XAT ? `jobs read ${esc(ago(XAT))}` : "loading"}</small></h2>
    <div class="ac-cols">${sec("Running now", haveRun ? run.length : null, haveRun ? run : null, "Nothing running that the CRM can see")}${sec("Queued", haveRun ? que.length : null, haveRun ? que : null, "Nothing queued")}${sec("Waiting on you", Q || ck != null ? wait.length : null, Q || ck != null ? wait : null, "Nothing waits for a founder")}${sec("Newest 5 done", haveDone ? done.length : null, haveDone ? done : null, "No finished jobs yet")}</div>
    <h3 class="ac-sh">Watchers alive <span class="n">${beats.length}</span></h3>${beats.length ? `<ul class="ac-bt">${beats.join("")}</ul>` : `<p class="ac-none">no heartbeat rows</p>`}
    <p class="ac-gap">${ic("alert")}<span><b>Per tab (Main · Autopilot · Middleman):</b> no data. The hand-off lists live as files on the Mac (scripts/data/handoff), not in the database, so the CRM cannot count running / queued per tab yet. The lists above are the jobs that do reach the database.${Object.keys(XERR).length ? ` Could not read: ${esc(Object.keys(XERR).map(k => ({ claude: "Claude tasks", checks: "Check cards", items: "video jobs", health: "client health" }[k] || k)).join(", "))}.` : ""}</span></p></section>`;
}

/* per-client strip from client_health (pack_count.py: paid / delivered / owed) + the live retainer period end */
const PK = /paid\s+(\d+)\s*\(from\s+([\d-]+)\)\s*·\s*delivered\s+(\d+)\s*·\s*owed\s+(\d+)(?:\s*·\s*cycle ends\s+([\d-]+))?/i;
function clientRows(raw, H) {
  if (!H) return null;
  const emails = {}; (raw.clients || []).forEach(c => { emails[c.id] = (c.emails || []).map(lc); });
  const ret = {}; (raw.retainers || []).forEach(r => { if (/active|trialing|past_due/i.test(r.status || "")) ret[lc(r.email)] = r; });
  const t = dayNum(today());
  return H.map(h => {
    const dt = h.data || {}, pk = PK.exec(dt.pack || ""), live = (emails[h.client_id] || []).map(e => ret[e]).find(Boolean);
    const renew = live ? dayOf(live.current_period_end) : dt.renewal || null, endD = renew || (pk && pk[5]) || null, left = endD ? dayNum(endD) - t : null;
    return { name: h.name, st: h.status, paid: pk ? +pk[1] : null, got: pk ? +pk[3] : null, owed: pk ? +pk[4] : null, rawPack: dt.pack || "", left, renews: !!renew, src: live ? "Stripe retainer" : renew ? "client_health" : pk && pk[5] ? "pack cycle" : "", at: h.checked_at };
  }).sort((a, b) => (a.left == null) - (b.left == null) || (a.left ?? 0) - (b.left ?? 0) || (b.owed || 0) - (a.owed || 0) || a.name.localeCompare(b.name));
}
function clientsHtml(raw) {
  const H = X && X.health, rows = clientRows(raw, H);
  const head = `<h2 id="ac-h3">Clients: plan, delivered, owed, renewal ${rows && H.length ? `<small class="${(Date.now() - ms(H[0].checked_at)) / 36e5 > 26 ? "old" : ""}">counts as of ${esc(hm(H[0].checked_at))}${dayOf(H[0].checked_at) === today() ? "" : " " + esc(dayOf(H[0].checked_at).slice(5))}, renewal live from Stripe</small>` : ""}</h2>`;
  if (!rows) return `<section class="card sp-card ac-card" aria-labelledby="ac-h3">${head}<p class="ac-none">${X ? "no data: client_health could not be read" : "loading"}</p></section>`;
  if (!rows.length) return `<section class="card sp-card ac-card" aria-labelledby="ac-h3">${head}<p class="ac-none">no client rows yet</p></section>`;
  const dot = { "🔴": "r", "🟡": "o", "🟢": "g" };
  return `<section class="card sp-card ac-card" aria-labelledby="ac-h3">${head}<ul class="ac-cl">${rows.map(r => {
    const lv = r.left == null ? "" : r.left <= 3 ? "r" : r.left <= 7 ? "o" : "";
    const ren = r.left == null ? `<span class="chip">no renewal</span>` : `<span class="chip${lv ? " " + lv : ""}" title="${esc(r.src)}">${r.left < 0 ? `${-r.left} d late` : r.left === 0 ? (r.renews ? "renews today" : "cycle ends today") : `${r.renews ? "renews" : "cycle ends"} in ${r.left} d`}</span>`;
    const plan = r.paid != null ? `<span class="ac-pl"><b>${r.paid}</b><small>plan</small></span><span class="ac-pl"><b>${r.got}</b><small>delivered</small></span><span class="ac-pl${r.owed ? " ow" : ""}"><b>${r.owed}</b><small>owed</small></span>` : `<span class="ac-pn">${esc(r.rawPack || "plan: no data")}</span>`;
    return `<li class="ac-cr"><span class="ac-d ${dot[r.st] || ""}" aria-hidden="true"></span><b class="ac-cn">${esc(r.name)}</b>${plan}${ren}</li>`; }).join("")}</ul></section>`;
}

/* money vs the monthly goal: crm.js's own month numbers (payments, non-refunded, Vilnius month) + retainers */
function moneyHtml(raw, d, at) {
  const f = fresh(raw, at, "sheet", 150);
  if (!d || d.month == null || !GOAL) return `<section class="card sp-card ac-card" aria-labelledby="ac-h2"><h2 id="ac-h2">Money vs the goal</h2><p class="ac-none">no data${GOAL ? "" : ": no monthly goal in config.js"}</p></section>`;
  const mrr = window.BEJU_CRM_MRR && Array.isArray(raw.retainers) ? raw.retainers.filter(r => /active|trialing|past_due/i.test(r.status || "")).reduce((a, r) => a + window.BEJU_CRM_MRR(r), 0) : null;
  const t = dayNum(today()), due7 = Array.isArray(raw.retainers) ? raw.retainers.filter(r => /active|trialing|past_due/i.test(r.status || "") && r.current_period_end && dayNum(dayOf(r.current_period_end)) - t >= 0 && dayNum(dayOf(r.current_period_end)) - t <= 7) : null;
  const pct = Math.min(100, Math.round(d.goalPct || 0)), onPace = d.projected >= GOAL;
  return `<section class="card sp-card ac-card${f.old ? " old" : ""}" aria-labelledby="ac-h2"><h2 id="ac-h2">Money vs the goal <small>${esc(d.monthName)} · ${esc(asof(f))} (payments sync)${f.old ? " · old" : ""}</small></h2>
    <div class="ac-mn"><b class="ac-v">${usd(d.month)}<small> / ${usd(GOAL)}</small></b><span class="chip ${onPace ? "g" : "o"}">${Math.round(d.goalPct)}% · ${onPace ? "on pace" : "behind pace"}</span></div>
    <i class="ac-bar big" role="img" aria-label="${pct}% of the monthly goal"><i data-v="w:${Math.max(2, pct)}%"></i></i>
    <div class="ac-kv"><span><b>${usd(d.perDay)}</b><small>needed per day, ${d.daysLeft} days left</small></span><span><b>${usd(d.projected)}</b><small>on pace for</small></span><span><b>${d.monthN}</b><small>payments this month</small></span><span><b>${mrr == null ? "no data" : usd(mrr)}</b><small>monthly retainers (MRR)</small></span><span><b>${due7 == null ? "no data" : due7.length}</b><small>renewals in 7 days${due7 && due7.length ? ": " + usd(due7.reduce((a, r) => a + (+r.amount || 0), 0)) : ""}</small></span></div>
    <p class="ac-foot">Goal is the number in config.js (monthlyGoal), not a Stripe value.</p></section>`;
}

function pageHtml() {
  const rp = R();
  if (!rp || !rp.raw || !rp.d) return `<p class="ac-none">Waiting for the CRM data…</p>`;
  const raw = rp.raw, d = rp.d, N = numbers(raw, d, rp.at);
  return `<div id="act-root" class="ac"><section class="card sp-card ac-card" aria-labelledby="ac-h0"><h2 id="ac-h0">Today <small>read ${esc(ago(rp.at))}</small></h2><div class="ac-row">${todayHtml(N)}</div></section>
    ${claudes(raw, d, rp.at)}${clientsHtml(raw)}${moneyHtml(raw, d, rp.at)}</div>`;
}

let PSIG = "";
function paintPage(el) {
  const rp = R(); if (!el) return;
  const sig = `${rp && rp.at}|${XAT}`; if (sig === PSIG && el.firstChild) return; PSIG = sig;
  el.innerHTML = pageHtml(); vars(el);
}

(window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {}).active = {
  title: "Active now",
  head: ["Active <em class=\"sf\">now</em>", "What is due today, what our Claudes are doing, where each client stands, money against the goal. Every number says when it was read."],
  src: () => ["CRM database (same rows as Home)", null],
  load: async api => { await loadExtra(api); return { at: XAT }; },
  view: () => { PSIG = ""; return `<div id="act-mount" class="ac-mount">${pageHtml()}</div>`; },
  wire: api => {
    const mount = document.getElementById("act-mount"); if (mount) vars(mount);
    const again = setInterval(() => { if (!mount || !mount.isConnected) return clearInterval(again); if (!document.hidden) loadExtra(api); }, 60000);   // the page's own reads repeat every minute while it is open
  },
};

/* repaint: the strip and the page follow crm.js's loads (it reloads every minute + on live changes) */
setInterval(() => { try {
  if (document.hidden) return;
  paintStrip(false);
  const m = document.getElementById("act-mount"); if (m && m.isConnected) paintPage(m);
} catch (e) { /* the strip is extra: never break the page */ } }, 3000);
document.addEventListener("click", () => setTimeout(() => paintStrip(false), 60), true);   // a tab switch (Home / More) repaints at once
})();
