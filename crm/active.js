/* BEJÚ founder CRM: "Active now" (?p=active) + the Today strip on Home. Ported 12-12 from the v7 mock-up (SIMAS: "no huge design
   changes, implement the things in the main CRM"; the CRM must be an ACTIVE interface: what do we owe today, what are our Claudes doing).
   READ-ONLY. Nothing here writes or sends.
   WHERE EVERY NUMBER COMES FROM (same rows crm.js already loads, so it matches the Home cards and follows any number fix in crm.js):
     window.BEJU_CRM_REPLIES.raw  = crm.js RAW rows (sync_status, checks = founder to-dos from tasks, calls, daily, payments, retainers, pipeline, approvals, clients)
     window.BEJU_CRM_REPLIES.d    = crm.js computed numbers (replyWait, sampDue, month money)
     window.BEJU_CRM_REPLIES.at   = when crm.js last loaded OK; .rev = the data revision (bumps on EVERY render: load, realtime, owner switch);
   window.BEJU_CRM_REPLIES.srcs = each source's [as-of, writer interval] (crm.js freshSources); raw.rd = which reads worked in the last load
   Own soft reads, only on the Active page: tasks (source claude + "Check:" cards), client_items (building / changes), client_health.
   Every number shows "as of" = its OLDEST dependency (metrics.js DEPS + combine) and goes grey when that is older than 2 x the writer's interval
   (BEJU_METRICS.freshness). A read that FAILED shows "no data / could not read", never a 0.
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

/* ---------------- the numbers: value + what it depends on + the OLDEST dependency's as-of ---------------- */
const MX = () => window.BEJU_METRICS;
function F(deps, srcs) { const c = MX().combine(deps, srcs || {}); return { stale: c.stale, text: c.text, title: c.parts.map(x => `${x.n}: ${x.f.text}`).join(" · ") }; }
const nd = why => ({ nd: why });   // no data: the source was never read, or the read failed

function numbers(raw, d, srcs) {
  const t = today(), rd = raw.rd || {}, D = MX().DEPS, out = {};
  /* 1. replies waiting: crm.js's ONE list (hero, Leads badge, Do next read the same). A failed needs_attention read is never a 0 */
  if (!d || !Array.isArray(d.replyWait)) out.replies = nd("no source read yet");
  else if (rd.attention === false && !rd.attentionKept) out.replies = nd("could not read replies");
  else { const f = F(D.replies, srcs), kept = rd.attention === false; if (kept) { f.stale = true; f.text = "last read failed · older rows"; }
    out.replies = { v: d.replyWait.length, f, sub: kept ? "last read failed: showing the last rows read" : "waiting on us", page: null }; }
  /* 2. overdue founder to-dos (tasks, status todo, due day before today) */
  if (!Array.isArray(raw.checks)) out.overdue = nd("no source read yet");
  else if (rd.checks === false) out.overdue = nd("could not read to-dos");
  else { const od = raw.checks.filter(x => x.due_at && dayOf(x.due_at) < t), by = o => od.filter(x => (x.owner || "Both") === o).length;
    out.overdue = { v: od.length, f: F(D.overdue, srcs), sub: od.length ? `Simas ${by("Simas")} · Benas ${by("Benas")} · Both ${od.length - by("Simas") - by("Benas")}` : "none overdue", page: "todos" }; }
  /* 3. calls today (cal.com bookings) */
  if (!Array.isArray(raw.calls)) out.calls = nd("no source read yet");
  else if (rd.calls === false) out.calls = nd("could not read calls");
  else { const cs = raw.calls.filter(x => x.status === "booked" && dayOf(x.start_at) === t).sort((a, b) => ms(a.start_at) - ms(b.start_at)), nxt = cs.find(x => ms(x.end_at || x.start_at) >= Date.now() - 15 * 6e4);
    out.calls = { v: cs.length, f: F(D.calls, srcs), sub: cs.length ? (nxt ? `next ${hm(nxt.start_at)} ${nxt.name || nxt.email || ""}`.trim() : "all done for today") : "no calls booked", page: null }; }
  /* 4. samples due (crm.js sampDue = metrics.js samplesDue: said yes / claimed / building / built, not held) */
  out.samples = d && d.sampDue ? { v: d.sampDue.n, f: F(D.samples, srcs), sub: d.sampDue.late ? `${d.sampDue.late} over a day old` : "none late", page: "samples" } : nd("no source read yet");
  /* 5. new leads emailed today = d.todayNew, the SAME number and source as the Home hero and cards (account-wide overview, else campaign_daily).
        The target is its own sync_status value; no row = no target. Its age counts too (the tile is only as fresh as the target it is compared with). */
  if (!d || !isFinite(d.todayNew)) out.leads = nd("no source read yet");
  else { const tg = d.target > 0 ? d.target : null, deps = [d.todayNewSrc === "metrics" ? "metrics" : "camps"].concat(tg ? ["target"] : []), f = F(deps, srcs), tf = tg && srcs && srcs.target ? MX().freshness(srcs.target[0], srcs.target[1]) : null;
    out.leads = { v: d.todayNew, of: tg, f, sub: tg ? `target ${tg} (${tf ? tf.text.replace("as of ", "set ") : "set at an unknown time"})` : "no target set", page: null }; }
  return out;
}

/* ---------------- the Today tiles (one html for Home and for the page) ---------------- */
function tile(label, n, key) {
  if (!n || n.nd) return `<div class="ac-t ac-nd" data-k="${key}"><span class="ac-l">${esc(label)}</span><b class="ac-v">no data</b><small>${esc(n ? n.nd : "no source read yet")}</small></div>`;
  const f = n.f, v = n.of ? `${n.v}<small> / ${n.of}</small>` : String(n.v), pct = n.of ? Math.min(100, Math.round(100 * n.v / n.of)) : null;
  const tag = n.page ? "button" : "div", att = n.page ? ` type="button" data-act="page" data-p="${n.page}"` : "";
  return `<${tag} class="ac-t${f.stale ? " old" : ""}${n.v && key !== "leads" ? " hot" : ""}" data-k="${key}"${att}><span class="ac-l">${esc(label)}</span><b class="ac-v">${v}</b>${pct != null ? `<i class="ac-bar" aria-hidden="true"><i data-v="w:${Math.max(2, pct)}%"></i></i>` : ""}<small>${esc(n.sub)}</small><em class="ac-as${f.stale ? " old" : ""}" title="${esc(f.title)}">${esc(f.text)}</em></${tag}>`;
}
const TILES = [["replies", "Replies waiting"], ["overdue", "Overdue to-dos"], ["calls", "Calls today"], ["samples", "Samples due"], ["leads", "New leads vs target"]];
function todayHtml(N) { return TILES.map(([k, l]) => tile(l, N[k], k)).join(""); }
function vars(root) { root.querySelectorAll("[data-v]").forEach(el => el.dataset.v.split(";").forEach(p => { const i = p.indexOf(":"); if (i > 0) el.style.setProperty("--" + p.slice(0, i), p.slice(i + 1)); })); }

/* ---------------- keep keyboard focus across repaints (final review #11) ----------------
   Strip: each tile is replaced on its own ONLY when its html changed, and focus goes back to the new element. Page: the whole page is replaced
   only when its html changed, and focus is put back by action / key (not by position alone). preventScroll: a refresh never moves the view. */
const SIG = new WeakMap(), FOCUSABLE = "button,a[href],input,select,textarea,[tabindex]";
function putKeyed(host, sel, html) {
  const cur = host.querySelector(sel); if (cur && SIG.get(cur) === html) return;
  const tp = document.createElement("template"); tp.innerHTML = html; const nx = tp.content.firstElementChild; SIG.set(nx, html);
  if (cur) { const had = cur === document.activeElement || cur.contains(document.activeElement); cur.replaceWith(nx); vars(nx); if (had && nx.tabIndex >= 0) nx.focus({ preventScroll: true }); } else { host.appendChild(nx); vars(nx); }
}
const keyOf = a => ({ tag: a.tagName, act: a.dataset.act || "", p: a.dataset.p || "", k: a.dataset.k || "", txt: (a.textContent || "").trim().slice(0, 40) });
function focusKey(root) {
  const a = document.activeElement; if (!a || a === document.body || !root.contains(a)) return null;
  return { i: [...root.querySelectorAll(FOCUSABLE)].indexOf(a), ...keyOf(a) };
}
function restoreFocus(root, key) {
  if (!key) return; const list = [...root.querySelectorAll(FOCUSABLE)], same = x => { const o = keyOf(x); return o.tag === key.tag && o.act === key.act && o.p === key.p && o.k === key.k && o.txt === key.txt; };
  const hit = list.find(same) || list[key.i]; if (hit && hit !== document.activeElement) hit.focus({ preventScroll: true });
}

/* ---------------- Home strip ---------------- */
function paintStrip() {
  const el = document.getElementById("act-strip"), rp = R(); if (!el || !rp || !rp.raw || !rp.d) return;
  let row = el.querySelector(".ac-row");
  if (!row) { el.innerHTML = `<div class="ac-row" role="group" aria-label="Today"></div><button type="button" class="ac-go" data-act="page" data-p="active">Active now: Claudes, clients, money ${ic("chev")}</button>`; row = el.querySelector(".ac-row"); }
  const N = numbers(rp.raw, rp.d, rp.srcs); TILES.forEach(([k, l]) => putKeyed(row, `[data-k="${k}"]`, tile(l, N[k], k)));
}

/* ---------------- the page ---------------- */
let X = null, XAT = 0, XBUSY = false, XERR = {};   // the page's own soft reads
const CAP = 300, LIM = 10;   // rows asked per open-state query (a count that hits CAP says "300+") / rows drawn per list (the header counts ALL of them)
async function loadExtra(api) {
  const sb = api.sb(); if (!sb || XBUSY) return; XBUSY = true;
  const soft = async (key, q) => { try { const { data, error } = await q; if (error) { XERR[key] = missing(error) ? "missing" : "error"; return null; } delete XERR[key]; return data || []; } catch { XERR[key] = "error"; return null; } };
  try {
    const TC = "id,title,owner,status,due_at,source,source_ref,created_by,created_at,done_at";
    const claudeQ = () => sb.from("tasks").select(TC).eq("source", "claude"), checkQ = () => sb.from("tasks").select(TC).ilike("title", "Check:%");
    /* open work is asked for by STATE (so a flood of newer finished tasks cannot push a running one out of the result); finished work is its own small query */
    const [co, cd, ko, kd, it, ch] = await Promise.all([
      soft("claude", claudeQ().in("status", ["todo", "doing"]).order("created_at", { ascending: false }).limit(CAP)),
      soft("claudeDone", claudeQ().eq("status", "done").order("done_at", { ascending: false }).limit(5)),
      soft("checks", checkQ().in("status", ["todo", "fixing"]).order("created_at", { ascending: false }).limit(CAP)),
      soft("checksDone", checkQ().eq("status", "done").order("done_at", { ascending: false }).limit(5)),
      soft("items", sb.from("client_items").select("id,client_name,title,status,status_at").in("status", ["building", "changes"]).or("batch_key.is.null,batch_key.not.ilike.Retired*").order("status_at", { ascending: false }).limit(CAP)),
      soft("health", sb.from("client_health").select("client_id,name,status,data,checked_at")),
    ]);
    X = { claude: co, checks: ko, done: cd == null && kd == null ? null : [...(cd || []), ...(kd || [])], items: it, health: ch }; XAT = Date.now();
  } finally { XBUSY = false; }
}

/* Claudes panel: only what the database holds */
function claudes(raw, d, at) {
  const sec = (title, rows, empty, capped) => `<section class="ac-col"><h3>${esc(title)} <span class="n">${rows == null ? "no data" : rows.length + (capped ? "+" : "")}</span></h3>${rows == null ? `<p class="ac-none">no data source</p>` : rows.length ? `<ul class="ac-ls">${rows.slice(0, LIM).join("")}${rows.length > LIM ? `<li><span class="ac-lt">+${rows.length - LIM} more</span></li>` : ""}</ul>` : `<p class="ac-none">${esc(empty)}</p>`}</section>`;
  const li = (txt, meta, cls) => `<li class="${cls || ""}"><span class="ac-lt">${esc(txt)}</span><small>${esc(meta)}</small></li>`;
  const X0 = X || {}, ct = X0.claude, ck = X0.checks, items = X0.items;
  const taskRows = (rows, st) => (rows || []).filter(t => st.includes(t.status));
  const capC = (ct || []).length >= CAP, capK = (ck || []).length >= CAP, capI = (items || []).length >= CAP;
  const ckIds = new Set((ck || []).map(t => t.id));   // a claude task titled "Check:" is a check card: it waits on a founder, it is not also "queued"
  const run = [], que = [];
  taskRows(ct, ["doing"]).forEach(t => run.push(li(t.title, `${who(t.created_by)} · started ${ago(t.created_at)}`)));
  ((items || []).filter(i => i.status === "building")).forEach(i => run.push(li(`${i.client_name || "Client"}: ${i.title}`, `video job · building since ${ago(i.status_at)}`)));
  const pipe = Array.isArray(raw.pipeline) ? raw.pipeline : null;
  const sm = st => (pipe || []).filter(p => String(p.status || "").toUpperCase() === st);
  sm("CLAIMED").forEach(p => run.push(li(`Free sample: ${p.name || p.email}`, "claimed, being built")));
  taskRows(ct, ["todo"]).filter(t => !ckIds.has(t.id)).forEach(t => que.push(li(t.title, `${who(t.created_by)} · queued ${ago(t.created_at)}`)));
  ((items || []).filter(i => i.status === "changes")).forEach(i => que.push(li(`${i.client_name || "Client"}: ${i.title}`, `changes asked · ${ago(i.status_at)}`)));
  sm("YES").forEach(p => que.push(li(`Free sample: ${p.name || p.email}`, "said yes, not claimed yet")));
  const A = window.BEJU_APPROVALS; let Q = null; try { Q = A && A.queue ? A.queue(raw) : null; } catch (e) { Q = null; }
  const wait = [];
  (Q ? Q.items : []).forEach(x => wait.push(li(x.title, `${x.requester} · ${x.urgency}${x.status === "held" ? " · held" : ""} · ${ago(x.at)}`, x.urgency === "money" ? "r" : "")));
  taskRows(ck, ["todo", "fixing"]).forEach(t => wait.push(li(t.title, `${who(t.created_by)} · check card · ${ago(t.created_at)}${t.status === "fixing" ? " · sent back" : ""}`)));
  const seen = new Set(), done = (X0.done || []).filter(t => t.status === "done" && t.done_at && !seen.has(t.id) && seen.add(t.id)).sort((x, y) => ms(y.done_at) - ms(x.done_at)).slice(0, 5)   // one row per task id (a claude task titled "Check:" comes back from both queries)
    .map(t => li(t.title, `${who(t.created_by)} · ${ago(t.done_at)}`, "g"));
  const haveRun = ct != null || items != null || pipe, haveDone = X0.done != null;
  const beats = ((raw.sync || []).filter(s => /^hb:/.test(s.name))).map(s => { const p = s.name.split(":"), age = (Date.now() - ms(s.ran_at)) / 6e4, st = !!(+s.max_age_min && age > +s.max_age_min);
    return `<li class="${st ? "old" : ""}"><span class="ac-dot${st ? " old" : ""}" aria-hidden="true"></span><span class="ac-lt">${esc(p[1] === "benas" ? "Benas" : "Simas")} · ${esc((p[2] || "").replace(/_/g, " "))}</span><small>${esc(ago(s.ran_at))}${st ? " · stale" : ""}</small></li>`; });
  return `<section class="card sp-card ac-card" aria-labelledby="ac-h1"><h2 id="ac-h1">What our Claudes are doing <small>${XAT ? `jobs read ${esc(ago(XAT))}` : "loading"}</small></h2>
    <div class="ac-cols">${sec("Running now", haveRun ? run : null, "Nothing running that the CRM can see", capC || capI)}${sec("Queued", haveRun ? que : null, "Nothing queued", capC || capI)}${sec("Waiting on you", Q || ck != null ? wait : null, "Nothing waits for a founder", capK)}${sec("Newest 5 done", haveDone ? done : null, "No finished jobs yet")}</div>
    <h3 class="ac-sh">Watchers alive <span class="n">${beats.length}</span></h3>${beats.length ? `<ul class="ac-bt">${beats.join("")}</ul>` : `<p class="ac-none">no heartbeat rows</p>`}
    <p class="ac-gap">${ic("alert")}<span><b>Per tab (Main · Autopilot · Middleman):</b> no data. The hand-off lists live as files on the Mac (scripts/data/handoff), not in the database, so the CRM cannot count running / queued per tab yet. The lists above are the jobs that do reach the database.${Object.keys(XERR).length ? ` Could not read: ${esc(Object.keys(XERR).map(k => ({ claude: "Claude tasks", claudeDone: "finished Claude tasks", checks: "Check cards", checksDone: "finished Check cards", items: "video jobs", health: "client health" }[k] || k)).join(", "))}.` : ""}</span></p></section>`;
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
    return { name: h.name, st: h.status, paid: pk ? +pk[1] : null, got: pk ? +pk[3] : null, owed: pk ? +pk[4] : null, rawPack: dt.pack || "", left, renews: !!renew, src: live ? "Stripe retainer" : renew ? "client_health" : pk && pk[5] ? "pack cycle" : "", at: h.checked_at, f: window.BEJU_METRICS.freshness(h.checked_at, window.BEJU_METRICS.INTERVAL_MIN.health) };   // each row's own checked_at against the health job's interval
  }).sort((a, b) => (a.left == null) - (b.left == null) || (a.left ?? 0) - (b.left ?? 0) || (b.owed || 0) - (a.owed || 0) || a.name.localeCompare(b.name));
}
function clientsHtml(raw) {
  const H = X && X.health, rows = clientRows(raw, H);
  const M = window.BEJU_METRICS, oldest = rows && H.length ? M.freshness(M.oldestAsOf(H, "checked_at"), M.INTERVAL_MIN.health) : null;   // the header says the OLDEST client row, never the first one in the list
  const head = `<h2 id="ac-h3">Clients: plan, delivered, owed, renewal ${oldest ? `<small class="${oldest.stale ? "old" : ""}">counts: oldest row ${esc(oldest.text)}, renewal live from Stripe</small>` : ""}</h2>`;
  if (!rows) return `<section class="card sp-card ac-card" aria-labelledby="ac-h3">${head}<p class="ac-none">${X ? "no data: client_health could not be read" : "loading"}</p></section>`;
  if (!rows.length) return `<section class="card sp-card ac-card" aria-labelledby="ac-h3">${head}<p class="ac-none">no client rows yet</p></section>`;
  const dot = { "🔴": "r", "🟡": "o", "🟢": "g" };
  return `<section class="card sp-card ac-card" aria-labelledby="ac-h3">${head}<ul class="ac-cl">${rows.map(r => {
    const lv = r.left == null ? "" : r.left <= 3 ? "r" : r.left <= 7 ? "o" : "";
    const ren = r.left == null ? `<span class="chip">no renewal</span>` : `<span class="chip${lv ? " " + lv : ""}" title="${esc(r.src)}">${r.left < 0 ? `${-r.left} d late` : r.left === 0 ? (r.renews ? "renews today" : "cycle ends today") : `${r.renews ? "renews" : "cycle ends"} in ${r.left} d`}</span>`;
    const plan = r.paid != null ? `<span class="ac-pl"><b>${r.paid}</b><small>plan</small></span><span class="ac-pl"><b>${r.got}</b><small>delivered</small></span><span class="ac-pl${r.owed ? " ow" : ""}"><b>${r.owed}</b><small>owed</small></span>` : `<span class="ac-pn">${esc(r.rawPack || "plan: no data")}</span>`;
    return `<li class="ac-cr${r.f.stale ? " old" : ""}"><span class="ac-d ${dot[r.st] || ""}" aria-hidden="true"></span><b class="ac-cn">${esc(r.name)}<small class="ac-ck${r.f.stale ? " old" : ""}">counts ${esc(r.f.text)}</small></b>${plan}${ren}</li>`; }).join("")}</ul></section>`;
}

/* money vs the monthly goal: crm.js's own month numbers (payments, non-refunded, Vilnius month) + retainers */
function moneyHtml(raw, d, srcs) {
  const f = F(window.BEJU_METRICS.DEPS.money, srcs), rdOK = !(raw.rd && raw.rd.retainers === false);   // revenue = payments rows; MRR / renewals = retainers (a failed read is "no data", not $0)
  if (!d || d.month == null || !GOAL) return `<section class="card sp-card ac-card" aria-labelledby="ac-h2"><h2 id="ac-h2">Money vs the goal</h2><p class="ac-none">no data${GOAL ? "" : ": no monthly goal in config.js"}</p></section>`;
  const mrr = rdOK && window.BEJU_CRM_MRR && Array.isArray(raw.retainers) ? raw.retainers.filter(r => /active|trialing|past_due/i.test(r.status || "")).reduce((a, r) => a + window.BEJU_CRM_MRR(r), 0) : null;
  const t = dayNum(today()), due7 = rdOK && Array.isArray(raw.retainers) ? raw.retainers.filter(r => /active|trialing|past_due/i.test(r.status || "") && r.current_period_end && dayNum(dayOf(r.current_period_end)) - t >= 0 && dayNum(dayOf(r.current_period_end)) - t <= 7) : null;
  const pct = Math.min(100, Math.round(d.goalPct || 0)), onPace = d.projected >= GOAL;
  return `<section class="card sp-card ac-card${f.stale ? " old" : ""}" aria-labelledby="ac-h2"><h2 id="ac-h2">Money vs the goal <small class="${f.stale ? "old" : ""}" title="${esc(f.title)}">${esc(d.monthName)} · ${esc(f.text)}</small></h2>
    <div class="ac-mn"><b class="ac-v">${usd(d.month)}<small> / ${usd(GOAL)}</small></b><span class="chip ${onPace ? "g" : "o"}">${Math.round(d.goalPct)}% · ${onPace ? "on pace" : "behind pace"}</span></div>
    <i class="ac-bar big" role="img" aria-label="${pct}% of the monthly goal"><i data-v="w:${Math.max(2, pct)}%"></i></i>
    <div class="ac-kv"><span><b>${usd(d.perDay)}</b><small>needed per day, ${d.daysLeft} days left</small></span><span><b>${usd(d.projected)}</b><small>on pace for</small></span><span><b>${d.monthN}</b><small>payments this month</small></span><span><b>${mrr == null ? "no data" : usd(mrr)}</b><small>${rdOK ? "monthly retainers (MRR)" : "retainers could not be read"}</small></span><span><b>${due7 == null ? "no data" : due7.length}</b><small>renewals in 7 days${due7 && due7.length ? ": " + usd(due7.reduce((a, r) => a + (+r.amount || 0), 0)) : ""}</small></span></div>
    <p class="ac-foot">Goal is the number in config.js (monthlyGoal), not a Stripe value.</p></section>`;
}

function pageHtml() {
  const rp = R();
  if (!rp || !rp.raw || !rp.d) return `<p class="ac-none">Waiting for the CRM data…</p>`;
  const raw = rp.raw, d = rp.d, N = numbers(raw, d, rp.srcs);
  return `<div id="act-root" class="ac"><section class="card sp-card ac-card" aria-labelledby="ac-h0"><h2 id="ac-h0">Today <small>read ${esc(ago(rp.at))}</small></h2><div class="ac-row">${todayHtml(N)}</div></section>
    ${claudes(raw, d, rp.at)}${clientsHtml(raw)}${moneyHtml(raw, d, rp.srcs)}</div>`;
}

function paintPage(el) {
  if (!el) return; const html = pageHtml(); if (el.dataset.h === html && el.firstChild) return;   // nothing changed: touch nothing
  const key = focusKey(el); el.innerHTML = html; el.dataset.h = html; vars(el); restoreFocus(el, key);
}

(window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {}).active = {
  title: "Active now",
  head: ["Active <em class=\"sf\">now</em>", "What is due today, what our Claudes are doing, where each client stands, money against the goal. Every number says when it was read."],
  src: () => ["CRM database (same rows as Home)", null],
  load: async api => { await loadExtra(api); return { at: XAT }; },
  view: () => `<div id="act-mount" class="ac-mount">${pageHtml()}</div>`,
  wire: api => {
    const mount = document.getElementById("act-mount"); if (mount) vars(mount);
    const again = setInterval(() => { if (!mount || !mount.isConnected) return clearInterval(again); if (!document.hidden) loadExtra(api); }, 60000);   // the page's own reads repeat every minute while it is open
  },
};

/* repaint: the strip and the page follow crm.js. Triggers: every render (load, realtime change, owner switch: "beju-crm:data"), crm.js's freshness clock
   ("beju-crm:tick", 30 s, so values turn stale even when refreshes fail), the tab coming back, a click (tab switch), and a slow safety timer. Each paint
   compares html first, so a repaint with nothing new changes nothing (and drops no focus). */
function repaint() { try {
  if (document.hidden) return;
  paintStrip();
  const m = document.getElementById("act-mount"); if (m && m.isConnected) paintPage(m);
} catch (e) { /* the strip is extra: never break the page */ } }
addEventListener("beju-crm:data", repaint); addEventListener("beju-crm:tick", repaint);
document.addEventListener("visibilitychange", repaint);
setInterval(repaint, 3000);
document.addEventListener("click", () => setTimeout(repaint, 60), true);   // a tab switch (Home / More) repaints at once
})();
