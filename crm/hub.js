/* BEJÚ founder CRM: redesign phase 1 (SIMAS 12-19, docs/CRM-REDESIGN-1219.md, the "Halden Build" reel).
   New pages, registered with side.js through window.BEJU_SIDE_PAGES (this file loads before side.js):
     ?p=overview      greeting, KPI tiles, Supervisor feed, Due today
     ?p=supervisor    one card per real agent (ai_jobs lanes), Needs your OK (approvals + Claude cards), Rules it follows
     ?p=automations   one card per job: launchd jobs (public.job_runs, written by scripts/run_job.py) + Supabase cron
                      (rpc admin_cron_stats, founders only, counts kept by public.cron_runs_daily)
     ?p=activity      one merged timeline: sends, hand-offs, payments, deliveries, obligations, agent jobs
     ?p=obligations   every open obligation, late first
     ?p=integrations  each sync job's last run (sync_status)
   Plus: the menu's live count badges + Supervisor live dot, and extra palette results (clients, tasks, threads).
   NOTHING FAKE: every number is read from a table; a source that is missing shows "no data", never 0.
   READ-ONLY: nothing here writes or sends. CSP: no inline styles; look in hub.css. */
(() => {
"use strict";
const TZ = (window.BEJU_CRM && window.BEJU_CRM.timezone) || "Europe/Vilnius";
const GOAL = +(window.BEJU_CRM && window.BEJU_CRM.monthlyGoal) || 10000;
const DAY = 864e5, QUIET_H = 2;
const R = () => window.BEJU_CRM_REPLIES || null;   // crm.js rows + computed numbers (same as Home)
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ms = t => t ? +new Date(t) : 0;
const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const usd = v => "$" + nf.format(Math.round(+v || 0));
const money = p => p.currency && p.currency.toLowerCase() !== "usd" ? p.currency.toUpperCase() + " " + nf.format(+p.amount || 0) : usd(p.amount);
const hrs = h => h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} d`;
const ago = t => { if (!t) return "never"; const h = (Date.now() - ms(t)) / 36e5; return h < 0 ? "in " + hrs(-h) : h < 0.02 ? "just now" : hrs(h) + " ago"; };
const when = t => t ? new Date(t).toLocaleString("en-GB", { timeZone: TZ, day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
const hm = t => t ? new Date(t).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }) : "";
const cut = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const must = r => { if (r.error) throw r.error; return r.data; };
const safe = u => /^https:\/\//i.test(u || "") ? u : "";

/* Vilnius calendar helpers */
const vDate = t => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
const vHour = () => +new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(new Date());
function vStart(ymd) {   // the UTC instant of Vilnius midnight on ymd
  const g = new Date(ymd + "T00:00:00Z"), p = {};
  new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(g).forEach(x => p[x.type] = x.value);
  const local = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return new Date(+g - (local - +g));
}
const addD = (ymd, n) => new Date(Date.parse(ymd + "T12:00:00Z") + n * DAY).toISOString().slice(0, 10);
const today = () => vDate(Date.now());
const weekStart = () => { const t = today(), dow = (new Date(t + "T12:00:00Z").getUTCDay() + 6) % 7; return addD(t, -dow); };   // Monday
const monthStart = () => today().slice(0, 8) + "01";

/* small view pieces */
const chip = (t, c = "") => `<span class="chip${c ? " " + c : ""}">${esc(t)}</span>`;
const go = (p, label, extra = "", cls = "act") => `<a class="${cls}" href="?p=${esc(p)}${extra ? "&amp;" + extra : ""}" data-hb-p="${esc(p)}"${extra ? ` data-hb-x="${esc(extra)}"` : ""}>${label}</a>`;
const empty = t => `<p class="hb-empty">${esc(t)}</p>`;
const tile = (label, val, sub, opt = {}) => `<div class="hb-kpi${opt.cls ? " " + opt.cls : ""}">${opt.ic ? `<span class="rl-ico t-${opt.ic[1]}"><svg class="ic" aria-hidden="true"><use href="#i-${opt.ic[0]}"/></svg></span>` : ""}<span class="hb-kl">${esc(label)}</span><b class="hb-kv">${val}</b>${opt.bar != null ? `<span class="hb-bar"><i class="hb-w${Math.max(0, Math.min(100, Math.round(opt.bar / 5) * 5))}"></i></span>` : ""}<small class="hb-ks">${sub}</small>${opt.p ? go(opt.p, "Open", "", "hb-kgo") : ""}</div>`;
const card = (title, body, extra = "") => `<section class="hb-card"><header class="hb-ch"><h2>${title}</h2>${extra}</header>${body}</section>`;

/* who did it: real labels only (ai_jobs lane / claimed_by, inbox side, Stripe) */
const LANES = {
  hub: ["Hub", "The business-manager tab: audits, plans and builds."],
  autopilot: ["Autopilot", "Answers lead email and runs the routine jobs."],
  video: ["Video", "Builds and renders the client and sample videos."],
  scraper: ["Scraper", "Finds, checks and pushes new leads."],
  build: ["Build tabs", "One-off build jobs started from the Hub."],
  hq: ["HQ", "Benas's main tab."],
};
const SIDE = { simas: "Simas", benas: "Benas" };
/* 12-19 round 2: the reel's coloured square per agent / automation category (reel.css .rl-sq t-*) */
const LANE_IC = { hub: ["star", "violet"], autopilot: ["mail", "blue"], video: ["video", "orange"], scraper: ["search", "teal"], build: ["board", "amber"], hq: ["users", "green"] };
const CAT_IC = { "Leads": ["users", "blue"], "Replies & follow-ups": ["reply", "violet"], "Video": ["video", "orange"], "Clients": ["film", "teal"], "Money": ["cash", "green"], "System": ["pulse", "amber"] };
const sq = (n, t) => `<span class="rl-sq t-${t}"><svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg></span>`;
const FSRC = ["founder_tasks", "board", "deferred", "manual"];   // the founder board's sources (side.js); Claude's own tasks are not on it
const laneName = (side, lane) => (side === "simas" ? "" : (SIDE[side] || side) + " · ") + ((LANES[lane] || [lane])[0] || lane);
const byId = id => { const m = /^(simas|benas)-([a-z]+)/.exec(id || ""); return m ? laneName(m[1], m[2]) : id || "Claude"; };
/* 12-19 (SIMAS "I can't understand half of it"): plain words for a founder. No ids, step keys, cron names, paths or JSON on screen. */
const DOES = { hub: "planning and building the business", autopilot: "answering lead emails and running the daily jobs", video: "making client and sample videos",
  scraper: "finding and checking new leads", build: "doing one-off build jobs", hq: "Benas's main AI, running his side" };
const aiName = (side, lane) => (side === "benas" ? "Benas's " : "") + ((LANES[lane] || [lane])[0] || lane);
const plain = s => String(s || "")
  .replace(/^\s*OPS ALERT:\s*send dispatching for (\d+) min:\s*\S*\s*to\s+([^\s(]+?)[.,]?\s.*$/i, "Alert: the email to $2 has been stuck sending for $1 min")
  .replace(/^\s*OPS ALERT:\s*/i, "Alert: ").replace(/\bPAYMENT WITHOUT PLAN\b/g, "Payment with no plan set:").replace(/::/g, ":")
  .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b(:\d+)*/gi, "")
  .replace(/\b(?:fu|ch|cs|py|pi|in|ho|job)[:_][A-Za-z0-9:_-]{5,}/g, "")
  .replace(/\((?:[^()]*@[^()]*)\)/g, "")
  .replace(/(?:~|\.)?(?:\/[\w.@-]+){2,}\/?/g, "")
  .replace(/\b(?:handoff|hand-off|card|job|item|approval)\s*#\d+/gi, "").replace(/#\d+/g, "")
  .replace(/(?<![\w.@-])[a-z]+(?:_[a-z0-9]+)+(?![\w@])/g, m => m.replace(/_/g, " "))
  .replace(/\s{2,}/g, " ").replace(/\s+([:,.;)])/g, "$1").replace(/[:;,\s]+$/, "").trim();
const NAMES = () => { const m = {}, r = R() && R().raw; if (r) { (r.pipeline || []).forEach(p => { if (p.email && p.name) m[String(p.email).toLowerCase()] = p.name; }); (r.clients || []).forEach(c => (c.emails || []).forEach(e => { m[String(e).toLowerCase()] = c.name; })); } return m; };
const firstName = n => { const w = String(n || "").trim().split(/\s+/)[0]; return w && !w.includes("@") ? w : n; };
const inboxSide = ib => { const l = String(ib || "").split("@")[0].toLowerCase(); return /^(simas|simon)/.test(l) ? "Email · Simas side" : /^(ben|benas)/.test(l) ? "Email · Benas side" : "Email · team inbox"; };

/* ================= Overview ================= */
async function loadOverview(A) {
  const sb = A.sb(), now = Date.now(), wk = vStart(weekStart()).toISOString(), soon = new Date(now + 7 * DAY).toISOString(), d7 = new Date(now - 7 * DAY).toISOString();
  const [sc, del, rep, ob, jobs, hand, thr, pay] = await Promise.all([
    sb.from("scorecard_weekly").select("week_start,metric,value,display,detail,computed_at").in("metric", ["mrr", "sample_paid_14d", "reply_20min"]).order("week_start", { ascending: false }).limit(12),
    A.all("pipeline", "email,name,delivered_at", q => q.gte("delivered_at", wk)),
    A.all("reply_events", "received_at,first_response_at", q => q.eq("actionable", true).gte("received_at", d7)),
    A.all("obligations", "id,kind,title,due_at,owner,status,clients(name)", q => q.eq("status", "open").lte("due_at", soon).order("due_at", { ascending: true })),
    sb.from("ai_jobs").select("id,side,lane,title,status,updated_at,last_line").order("updated_at", { ascending: false }).limit(20),
    sb.from("ai_handoffs").select("id,from_side,to_side,title,status,claimed_by,created_at,updated_at,done_at").order("updated_at", { ascending: false }).limit(20),
    sb.from("threads").select("lead_email,at,inbox,subject").eq("direction", "out").order("at", { ascending: false }).limit(20),
    sb.from("payments").select("id,payer_name,email,amount,currency,package,paid_at,refunded").order("paid_at", { ascending: false }).limit(20),
  ]);
  return { sc: must(sc), del, rep, ob, jobs: must(jobs), hand: must(hand), thr: must(thr), pay: must(pay), at: new Date().toISOString() };
}
function feedOf(d) {
  const out = [];
  d.jobs.forEach(j => out.push({ at: j.updated_at, who: laneName(j.side, j.lane), txt: `${j.status === "done" ? "Finished" : j.status === "failed" ? "Failed" : j.status === "running" ? "Working on" : "Queued"}: ${j.title || j.id}`, sub: j.last_line, cls: j.status === "failed" ? "r" : "" }));
  d.hand.forEach(h => out.push({ at: h.updated_at || h.created_at, who: h.claimed_by ? byId(h.claimed_by) : `${SIDE[h.from_side] || h.from_side}'s Claude`, txt: `Hand-off ${SIDE[h.from_side] || h.from_side} → ${SIDE[h.to_side] || h.to_side} (${h.status}): ${h.title}`, cls: h.status === "blocked" ? "r" : "" }));
  d.thr.forEach(t => out.push({ at: t.at, who: inboxSide(t.inbox), txt: `Email to ${t.lead_email}`, sub: t.subject }));
  d.pay.forEach(p => out.push({ at: p.paid_at, who: "Stripe", txt: `${p.refunded ? "Refunded" : "Payment"} ${money(p)} from ${p.payer_name || p.email || "a client"}`, sub: p.package, cls: p.refunded ? "r" : "g" }));
  return out.filter(x => x.at).sort((a, b) => ms(b.at) - ms(a.at)).slice(0, 20);
}
const feedRow = x => `<li class="hb-fi"><span class="hb-ft">${esc(hm(x.at))}<small>${esc(vDate(x.at) === today() ? "today" : when(x.at).slice(0, 6))}</small></span><span class="hb-fb"><span class="chip ${x.cls === "r" ? "r" : x.cls === "g" ? "g" : "b"}">${esc(x.who)}</span> ${esc(cut(x.txt, 140))}${x.sub ? `<small>${esc(cut(x.sub, 120))}</small>` : ""}</span></li>`;
function liveTiles(d) {   // tiles that use crm.js's numbers, so they match Home exactly
  const r = R(), raw = r && r.raw, dd = r && r.d, out = [];
  let mrr = null, mrrSrc = "";
  if (dd && dd.ret && isFinite(dd.ret.mrr) && !(raw && raw.rd && raw.rd.retainers === false)) {
    mrr = dd.ret.mrr; mrrSrc = "live retainers, same as Home";
  } else { const s = d.sc.find(x => x.metric === "mrr"); if (s) { mrr = +s.value; mrrSrc = `scorecard, as of ${ago(s.computed_at)}`; } }
  out.push(mrr == null ? tile("MRR vs $10k", "—", "no source read yet") : tile("MRR vs $10k", usd(mrr), `${Math.round(100 * mrr / GOAL)}% of ${usd(GOAL)} · ${esc(mrrSrc)}`, { bar: 100 * mrr / GOAL, cls: "hb-accent", p: "expenses" }));
  if (dd && isFinite(dd.todayNew)) out.push(tile("New leads today", nf.format(dd.todayNew), dd.target > 0 ? `emailed so far · target ${nf.format(dd.target)}` : "emailed so far · no target set", { bar: dd.target > 0 ? 100 * dd.todayNew / dd.target : null }));
  else out.push(tile("New leads today", "—", "Home's numbers are still loading"));
  return out.join("");
}
const mins = m => m < 60 ? `${Math.round(m)} min` : `${(m / 60).toFixed(1)} h`;
function medTile(med, n, unans, sc) {   // live reply_events first; when that table has no rows (being rebuilt), the scorecard's own median from the same table
  if (med != null) return tile("Median first reply", mins(med), `${n} answered human replies, last 7 d${unans ? ` · ${unans} not answered yet` : ""}`);
  const m = sc && /median (\d+(?:\.\d+)?) min/.exec(sc.detail || "");
  if (m && +m[1] > 0) return tile("Median first reply", mins(+m[1]), `week of ${esc(sc.week_start.slice(5))} · scorecard, as of ${esc(ago(sc.computed_at))} · ${esc(sc.display || "")} ≤ 20 min`);
  return tile("Median first reply", "—", "no reply rows in the last 7 days");
}
function viewOverview(d) {
  const h = vHour(), hi = h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  const date = new Date().toLocaleDateString("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
  const sp = d.sc.find(x => x.metric === "sample_paid_14d");
  const fr = d.rep.filter(x => x.first_response_at).map(x => (ms(x.first_response_at) - ms(x.received_at)) / 6e4).filter(x => x >= 0).sort((a, b) => a - b);
  const med = fr.length ? (fr.length % 2 ? fr[(fr.length - 1) / 2] : (fr[fr.length / 2 - 1] + fr[fr.length / 2]) / 2) : null;
  const unans = d.rep.length - fr.length;
  const vids = d.ob.filter(o => o.kind === "video");
  const endToday = +vStart(addD(today(), 1));
  const due = d.ob.filter(o => ms(o.due_at) < endToday);
  const tiles = [
    tile("Samples delivered this week", nf.format(d.del.length), `since Monday · samples pipeline`, { p: "samples" }),
    tile("Sample → paid (14 d)", sp ? esc(sp.display || sp.value + "%") : "—", sp ? `week of ${esc(sp.week_start.slice(5))} · target ≥ 13% · scorecard` : "no scorecard row", { p: "weekly" }),
    medTile(med, fr.length, unans, d.sc.find(x => x.metric === "reply_20min")),
    tile("Client videos due in 7 d", nf.format(vids.length), `${vids.filter(o => ms(o.due_at) < Date.now()).length} late · obligations`, { p: "obligations" }),
  ].join("");
  const dueRow = o => `<li class="hb-di${ms(o.due_at) < Date.now() ? " late" : ""}"><span class="hb-dt">${esc(ms(o.due_at) < Date.now() ? "late " + hrs((Date.now() - ms(o.due_at)) / 36e5) : hm(o.due_at))}</span><span class="hb-db"><b>${esc(o.clients && o.clients.name || "—")}</b> ${esc(cut(o.title, 110))}</span>${chip(o.kind.replace(/_/g, " "))}${o.owner ? chip(o.owner) : ""}</li>`;
  return `<div class="hb-wrap">
    <div class="hb-hello"><h2>${hi}, <em class="sf">founders</em></h2><p>${esc(date)} · Europe/Vilnius</p></div>
    <div class="hb-kpis" id="hb-live">${liveTiles(d)}${tiles}</div>
    <div class="hb-two">
      ${card("Supervisor <em class=\"sf\">feed</em>", d.jobs.length + d.hand.length + d.thr.length + d.pay.length ? `<ol class="hb-feed">${feedOf(d).map(feedRow).join("")}</ol>` : empty("Nothing logged yet."), go("activity", "Activity log"))}
      ${card("Due <em class=\"sf\">today</em>", due.length ? `<ul class="hb-due">${due.map(dueRow).join("")}</ul>` : empty("Nothing due today, nothing late."), go("obligations", "All obligations"))}
    </div>
    <p class="hb-foot">Read ${esc(ago(d.at))}. MRR and new leads use the same numbers as Home; the rest come from scorecard_weekly, pipeline, reply_events, obligations, ai_jobs, ai_handoffs, threads and payments.</p>
  </div>`;
}
function wireOverview() {
  const el = document.getElementById("hb-live"); if (!el) return;
  const d = CUR.overview; let last = "";
  const paint = () => { const box = document.getElementById("hb-live"); if (!box) return removeEventListener("beju-crm:data", paint); const h = liveTiles(d); if (h === last) return; last = h;
    const rest = [...box.children].slice(2).map(x => x.outerHTML).join(""); box.innerHTML = h + rest; };
  addEventListener("beju-crm:data", paint);
}

/* ================= Supervisor ================= */
async function loadSupervisor(A) {
  const sb = A.sb(), d7 = new Date(Date.now() - 7 * DAY).toISOString();
  const [jobs, hand, ap, dr, cards, rules, cron] = await Promise.all([
    sb.from("ai_jobs").select("id,side,lane,title,status,started_at,updated_at,last_line,link").or(`status.in.(queued,running),updated_at.gte.${d7}`).order("updated_at", { ascending: false }).limit(500),
    sb.from("ai_handoffs").select("id,from_side,to_side,title,status,claimed_by,due_at,result,created_at,updated_at").or(`status.in.(open,claimed,blocked),done_at.gte.${d7}`).limit(300),
    A.all("approvals", "*", q => q.in("status", ["pending", "held"])),
    A.all("drafts_waiting", "*").catch(() => null),
    sb.from("tasks").select("id,title,owner,status,due_at,created_at,lead_email").in("source", FSRC).eq("big", true).in("status", ["todo", "doing", "waiting", "fixing"]).order("created_at", { ascending: false }).limit(50),
    sb.from("crm_panels").select("data,updated_at").eq("id", "brain_hard_lines").maybeSingle(),
    sb.rpc("admin_cron_stats"),
  ]);
  return { jobs: must(jobs), hand: must(hand), ap, dr, cards: must(cards), rules: rules.error ? null : rules.data, cron: cron.error ? null : cron.data, at: new Date().toISOString() };
}
const ORDER = ["hub", "autopilot", "video", "scraper", "build"];
const rank = a => (a.side === "simas" ? 0 : 100) + (ORDER.includes(a.lane) ? ORDER.indexOf(a.lane) : 50);
function agents(d) {
  const now = Date.now(), M = {};
  const get = (side, lane) => M[side + ":" + lane] || (M[side + ":" + lane] = { side, lane, jobs: [], blocked: [] });
  ["hub", "autopilot", "video", "scraper"].forEach(l => get("simas", l));
  d.jobs.forEach(j => get(j.side || "simas", j.lane || "other").jobs.push(j));
  d.hand.filter(h => h.status === "blocked" && h.claimed_by).forEach(h => { const m = /^(simas|benas)-([a-z]+)/.exec(h.claimed_by); if (m) get(m[1], m[2]).blocked.push(h); });
  return Object.values(M).map(a => {
    const run = a.jobs.filter(j => j.status === "running" || j.status === "queued"), fresh = run.filter(j => (now - ms(j.updated_at)) / 36e5 <= QUIET_H);
    const failed = a.jobs.filter(j => j.status === "failed" && now - ms(j.updated_at) < DAY), last = a.jobs[0] || null;
    const st = a.blocked.length || failed.length ? ["Needs you", "r"] : fresh.length ? ["Working", "g"] : run.length ? [`Quiet ${hrs((now - ms(run[0].updated_at)) / 36e5)}`, "o"] : ["Idle", ""];
    return { ...a, run, fresh, failed, last, st, working: fresh.some(j => j.status === "running") };
  }).sort((x, y) => rank(x) - rank(y));
}
function viewSupervisor(d) {
  const A = agents(d), now = Date.now();
  const Q = window.BEJU_APPROVALS && d.ap ? window.BEJU_APPROVALS.queue({ approvals: d.ap, drafts: d.dr, pipeline: (R() && R().raw && R().raw.pipeline) || [] }) : null;
  const wk = d.jobs.filter(j => now - ms(j.updated_at) < 7 * DAY), ok = wk.filter(j => j.status === "done").length, bad = wk.filter(j => j.status === "failed").length;
  const openH = d.hand.filter(h => h.status !== "done" && h.status !== "cancelled");
  const ds = d.cron && d.cron.find(c => c.jobname === "draft-sender");
  /* one status word per AI: Waiting for you (stuck on a founder) · Down (a job failed in 24 h and nothing ran since) · Working · Idle */
  const word = a => a.blocked.length ? ["Waiting for you", "o"] : a.failed.length && !a.fresh.length ? ["Down", "r"] : a.fresh.length ? ["Working", "g"] : ["Idle", ""];
  const aiRow = a => { const w = word(a), li = LANE_IC[a.lane] || ["star", "blue"], last = a.run[0] || a.last;
    return `<li class="hb-ai">${sq(li[0], li[1])}<span class="hb-aib"><b>${esc(aiName(a.side, a.lane))}: ${esc(DOES[a.lane] || "an AI helper")}.</b>
      <small>${last ? `${a.run[0] ? "Doing now" : "Last did"}: ${esc(cut(plain(last.title), 90) || "a job")}, ${esc(ago(last.updated_at))}.` : "Nothing reported this week."}</small></span>${chip(w[0], w[1])}</li>`; };
  /* needs you: every item has ONE action */
  const need = [];
  if (Q) Q.items.forEach(x => need.push({ t: `Approve or change: ${plain(x.title)}`, s: `asked by ${x.requester}, ${ago(x.at)}${x.status === "held" ? " · on hold" : ""}`, a: go("approvals", "Review", "id=" + encodeURIComponent(x.link)), at: ms(x.at) }));
  A.forEach(a => a.blocked.forEach(h => need.push({ t: `${aiName(a.side, a.lane)} is stuck: ${plain(h.title)}`, s: `waiting since ${ago(h.updated_at || h.created_at)}`, a: go("ai", "Answer"), at: ms(h.updated_at) })));
  A.forEach(a => { if (a.failed.length && !a.fresh.length) need.push({ t: `${aiName(a.side, a.lane)} could not finish: ${plain(a.failed[0].title)}`, s: ago(a.failed[0].updated_at), a: go("ai", "See what broke"), at: ms(a.failed[0].updated_at) }); });
  d.cards.forEach(t => need.push({ t: plain(t.title), s: `big to-do for ${t.owner || "both"} · ${ago(t.created_at)}`, a: go("todos", "Open", "t=" + t.id), at: ms(t.created_at) }));
  const needRow = x => `<li class="hb-ok"><span class="hb-okb"><b>${esc(cut(x.t, 120))}</b><small>${esc(x.s)}</small></span>${x.a}</li>`;
  /* tasks for the AIs (ai_handoffs): who asked, what for, status in words. The body text is never shown. */
  const HS = { open: "Waiting to start", claimed: "In progress", blocked: "Stuck: needs you", done: "Done", cancelled: "Cancelled" };
  const asker = h => h.from_side === "simas" || h.from_side === "benas" ? `${SIDE[h.from_side]}'s AI` : "A founder";
  const doer = h => h.claimed_by ? byId(h.claimed_by) : `${SIDE[h.to_side] || "the other"}'s AI`;
  const handRow = h => `<li class="hb-ok"><span class="hb-okb"><b>${esc(cut(plain(h.title), 120) || "A task")}</b><small>${esc(asker(h))} asked ${esc(doer(h))} · ${esc(ago(h.created_at))}</small></span>${chip(HS[h.status] || h.status, h.status === "blocked" ? "r" : h.status === "claimed" ? "g" : h.status === "done" ? "" : "o")}</li>`;
  const recentH = d.hand.slice().sort((a, b) => (a.status === "done" ? 1 : 0) - (b.status === "done" ? 1 : 0) || ms(b.updated_at) - ms(a.updated_at));
  const rules = d.rules && d.rules.data && Array.isArray(d.rules.data.lines) ? d.rules.data : null;
  return `<div class="hb-wrap">
    ${card("Your AIs", `<ul class="hb-ais">${A.map(aiRow).join("")}</ul>`, `<span class="hb-sub">${A.filter(a => word(a)[0] === "Working").length} working now</span>`)}
    <div class="hb-two">
      ${card("Needs you", need.length ? `<ul class="hb-oks">${need.sort((a, b) => a.at - b.at).slice(0, 12).map(needRow).join("")}</ul>${need.length > 12 ? `<p class="hb-foot">${need.length - 12} more in Approvals and Tasks.</p>` : ""}` : empty("Nothing waits for you."))}
      ${card("Tasks for the AIs", recentH.length ? `<ul class="hb-oks">${recentH.slice(0, 10).map(handRow).join("")}</ul>` : empty("No tasks between the AIs this week."), `<span class="hb-sub">${openH.length} open</span>`)}
    </div>
    <details class="hb-more"><summary>Details</summary>
      <p>This week ${ok} AI jobs worked and ${bad} failed${ok + bad ? ` (${Math.round(100 * ok / (ok + bad))}% worked)` : ""}.</p>
      <p>${ds ? (ds.active ? "Reply drafts send themselves when their send time comes." : "Reply drafts do not send themselves right now: each waits for a founder.") : "Could not read whether reply drafts send themselves."} Offers of $1,000 or more, custom offers and new terms always wait for a founder.</p>
      ${rules ? `<h3 class="hb-h3">Rules the AIs follow</h3><ol class="hb-rules">${rules.lines.map(l => `<li><b>${esc(l.title)}</b> ${esc(l.text)}</li>`).join("")}</ol>` : ""}
    </details>
  </div>`;
}

/* ================= Automations ================= */
const CATS = ["Leads", "Replies & follow-ups", "Video", "Clients", "Money", "System"];
/* purposes from each script's docstring / SQL function body (12-19). launchd jobs = the ones scripts/run_job.py wraps */
const JOBS = {
  crmsync: ["Mac (launchd)", "Clients", "Fills the CRM with every paying client: Stripe payments, delivered videos, show and channel.", "hourly"],
  fathomsync: ["Mac (launchd)", "Clients", "Pulls Fathom call recordings and summaries into the CRM.", "every 15 min"],
  crmextras: ["Mac (launchd)", "System", "Refreshes the CRM's Stripe links list and the Supabase storage card.", "hourly"],
  fathomfollowups: ["Mac (launchd)", "Replies & follow-ups", "Finds follow-up calls agreed in Fathom calls; asks a founder to book them (Needs your OK).", "hourly"],
  briefsync: ["Mac (launchd)", "Clients", "Copies brief-form answers into the CRM and rings the bell for each new form.", "every 5 min"],
  callsboard: ["Mac (launchd)", "Replies & follow-ups", "Puts every upcoming founder call on the to-do board with a prep note.", "every 15 min"],
  fu7: ["Mac (launchd)", "Replies & follow-ups", "Daily follow-up reminder, so no hot lead is forgotten.", "daily 13:30"],
  health: ["Mac (launchd)", "System", "One daily health line: zero-lead days and missed replies.", "daily 08:30"],
  tripwire: ["Mac (launchd)", "System", "Alarm if we emailed one of our own inboxes in the last hour.", "hourly"],
  "instantly-sync": ["Supabase cron", "Leads", "Pulls Instantly campaign numbers into the CRM."],
  "ops-sync": ["Supabase cron", "Leads", "Pulls Instantly interested leads and conversations into the CRM."],
  "kpi-daily": ["Supabase cron", "Leads", "Saves today's lead totals for the daily KPI numbers."],
  "reply-tasks": ["Supabase cron", "Replies & follow-ups", "Makes a 'Reply to …' to-do for every lead reply that waits."],
  "offer-reminders": ["Supabase cron", "Replies & follow-ups", "Makes a follow-up to-do when a price or plan email gets no reply."],
  "draft-sender": ["Supabase cron", "Replies & follow-ups", "Sends a reply draft when its auto-send time comes, unless a founder acted."],
  "approvals-remind": ["Supabase cron", "Replies & follow-ups", "Reminds the founders about approvals waiting 1 h and 3 h."],
  "approvals-reconcile": ["Supabase cron", "Replies & follow-ups", "Closes an approval once the approved email went out."],
  "perf-sync": ["Supabase cron", "Clients", "Refreshes the client video performance numbers."],
  "finance-sync": ["Supabase cron", "Money", "Pulls the Finance sheet and Stripe numbers into the CRM."],
  "orders-rebuild-daily": ["Supabase cron", "Money", "Rebuilds one order per Stripe payment."],
  "slack-sync": ["Supabase cron", "System", "Copies #claude-sync and #red-alert into the CRM Slack page."],
  "push-send": ["Supabase cron", "System", "Sends the phone push notifications."],
  "purge-cron-log": ["Supabase cron", "System", "Deletes cron run logs older than 3 days."],
  "cron-runs-rollup": ["Supabase cron", "System", "Keeps a daily count of cron runs for this page."],
};
const LAUNCHD = Object.keys(JOBS).filter(k => JOBS[k][0] === "Mac (launchd)");
let AUTO_CAT = "All";
async function loadAutomations(A) {
  const m0 = vStart(monthStart()), since = new Date(Math.min(+m0, Date.now() - DAY)).toISOString();
  const [cron, runs] = await Promise.all([A.sb().rpc("admin_cron_stats"), A.all("job_runs", "job,started_at,ended_at,ok,detail", q => q.gte("started_at", since).order("started_at", { ascending: false }))]);
  if (cron.error) throw cron.error;
  return { cron: cron.data || [], runs: runs.filter(r => ms(r.started_at) >= +m0), runs24: runs.filter(r => Date.now() - ms(r.started_at) < DAY), at: new Date().toISOString() };
}
function autoModel(d) {
  const list = [];
  const jobsSeen = new Set(LAUNCHD.concat(d.runs.map(r => r.job)));
  jobsSeen.forEach(name => {
    const rs = d.runs.filter(r => r.job === name), m = JOBS[name] || ["Mac (launchd)", "System", "A launchd job wrapped by run_job.py.", ""];
    const ok = rs.filter(r => r.ok).length, last = rs[0];
    list.push({ name, src: m[0], cat: m[1], what: m[2], sched: m[3] || "", runs: rs.length, ok, since: rs.length ? vDate(rs[rs.length - 1].started_at) : null, last: last ? last.started_at : null, lastOk: last ? last.ok : null, lastMsg: last && !last.ok ? last.detail : "", note: rs.length ? "" : "No run logged yet: logging started 19 Dec" });
  });
  d.cron.forEach(c => {
    const m = JOBS[c.jobname] || ["Supabase cron", "System", "A Supabase cron job."];
    list.push({ name: c.jobname, src: m[0], cat: m[1], what: m[2], sched: c.schedule, active: c.active, runs: c.runs_month, ok: c.ok_month, since: c.since, last: c.last_start, lastOk: c.last_status === "succeeded" ? true : c.last_status === "failed" ? false : null, lastMsg: c.last_status === "failed" ? c.last_message : "", note: c.runs_month ? "" : "No run counted yet" });
  });
  return list.sort((a, b) => CATS.indexOf(a.cat) - CATS.indexOf(b.cat) || a.name.localeCompare(b.name));
}
function viewAutomations(d) {
  const L = autoModel(d), runs = L.reduce((a, x) => a + x.runs, 0), ok = L.reduce((a, x) => a + x.ok, 0);
  const cover = L.map(x => x.since).filter(Boolean).sort()[0];
  const fail24 = d.runs24.filter(r => !r.ok).length + d.cron.reduce((a, c) => a + (c.runs_24h - c.ok_24h), 0);
  const chips = ["All"].concat(CATS).map(c => `<button type="button" class="hb-fchip" data-hb-cat="${esc(c)}" aria-pressed="${c === AUTO_CAT}">${esc(c)} <small>${c === "All" ? L.length : L.filter(x => x.cat === c).length}</small></button>`).join("");
  const jc = x => { const ci = CAT_IC[x.cat] || ["bolt", "blue"];
    return `<article class="hb-job" data-cat="${esc(x.cat)}"${AUTO_CAT !== "All" && AUTO_CAT !== x.cat ? " hidden" : ""}>
    <header>${sq(ci[0], ci[1])}${x.active === false ? chip("Paused", "o") : x.lastOk === false ? chip("Last run failed", "r") : x.runs ? chip("Running", "g") : chip("No run yet")}</header>
    <b class="hb-jt">${esc(x.name)}</b>
    <p class="hb-what">${esc(x.what)}</p>
    <div class="hb-jl">${chip(x.cat, "b")}<span>${nf.format(x.runs)} runs</span><span>${x.runs ? Math.round(100 * x.ok / x.runs) + "% " + (x.src === "Supabase cron" ? "fired OK" : "worked") : ""}</span><span class="hb-jw">${x.last ? esc(ago(x.last)) : "never"}</span></div>
    <p class="hb-jsrc">${esc(x.src)}${x.sched ? " · " + esc(x.sched) : ""}</p>
    ${x.note ? `<p class="hb-note">${esc(x.note)}</p>` : x.since && x.since > monthStart() ? `<p class="hb-note">Counted since ${esc(x.since.slice(5))}</p>` : ""}${x.lastMsg ? `<p class="hb-note r">${esc(cut(x.lastMsg, 160))}</p>` : ""}
  </article>`; };
  return `<div class="hb-wrap">
    <div class="hb-kpis">
      ${tile("Runs this month", nf.format(runs), cover ? `counted since ${esc(cover.slice(5))} (the cron log keeps 3 days; launchd logging started 19 Dec)` : "nothing counted yet", { ic: ["bolt", "blue"] })}
      ${tile("Ran OK", runs ? (Math.round(1000 * ok / runs) / 10) + "%" : "—", `${nf.format(runs - ok)} failed runs · for a cron job OK = it fired`, { ic: ["check", "green"] })}
      ${tile("Failed runs in 24 h", nf.format(fail24), fail24 ? "see the red cards" : "none failed to run; results of the synced data are on Integrations", { cls: fail24 ? "hb-bad" : "", p: "integrations", ic: ["alert", "red"] })}
      ${tile("Jobs tracked", nf.format(L.length), `${L.filter(x => x.src === "Supabase cron").length} Supabase cron · ${L.filter(x => x.src !== "Supabase cron").length} Mac launchd`, { ic: ["board", "violet"] })}
    </div>
    <div class="hb-fchips" role="group" aria-label="Filter by category">${chips}</div>
    <div class="hb-jobs">${L.map(jc).join("")}</div>
    <p class="hb-foot">For Supabase cron jobs "fired OK" means pg_cron started the call; whether the sync itself worked shows on Integrations. Only the launchd jobs wrapped by run_job.py are logged so far; the other Mac jobs come in phase 2. No on/off switches here yet. Read ${esc(ago(d.at))}.</p>
  </div>`;
}
function wireAutomations(A) {
  const root = A.el;
  root.querySelectorAll("[data-hb-cat]").forEach(b => b.addEventListener("click", () => {
    AUTO_CAT = b.dataset.hbCat;
    root.querySelectorAll("[data-hb-cat]").forEach(x => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
    root.querySelectorAll(".hb-job").forEach(j => { j.hidden = AUTO_CAT !== "All" && j.dataset.cat !== AUTO_CAT; });
  }));
}

/* ================= Activity log ================= */
const RANGES = { "24h": 1, "7d": 7, "30d": 30 };
let ACT_RANGE = "7d", ACT_KIND = "all", ACT_Q = "";
const KINDS = { edit: "Changes we made", send: "Emails", payment: "Payments", delivery: "Videos and samples", obligation: "Client promises", handoff: "Tasks for the AIs", job: "AI jobs" };
const WHO = { all: "Everyone", Simas: "Simas", Benas: "Benas", AI: "The AIs", Clients: "Clients" };
let ACT_WHO = "all";
async function loadActivity(A) {
  const since = new Date(Date.now() - RANGES[ACT_RANGE] * DAY).toISOString();
  const [thr, hand, pay, del, obd, obm, jobs, aud] = await Promise.all([
    A.all("threads", "lead_email,at,inbox,subject", q => q.eq("direction", "out").gte("at", since)),
    A.all("ai_handoffs", "id,from_side,to_side,title,status,claimed_by,created_at,done_at,updated_at", q => q.gte("updated_at", since)),
    A.all("payments", "id,payer_name,email,amount,currency,package,paid_at,refunded", q => q.gte("paid_at", since)),
    A.all("pipeline", "email,name,delivered_at,owner", q => q.gte("delivered_at", since)),
    A.all("obligations", "id,kind,title,done_at,owner,clients(name)", q => q.eq("status", "done").gte("done_at", since)),
    A.all("obligations", "id,kind,title,due_at,owner,clients(name)", q => q.eq("status", "missed").gte("due_at", since)),
    A.all("ai_jobs", "id,side,lane,title,status,updated_at,last_line", q => q.in("status", ["done", "failed"]).gte("updated_at", since)),
    A.all("audit_log", "id,at,table_name,row_key,op,actor,source,changed", q => q.eq("source", "page").gte("at", since).in("table_name", ["clients", "orders", "payments", "obligations", "tasks", "todo_cards", "pipeline", "lead_flags"])).catch(() => []),
  ]);
  const ev = [], N = NAMES(), nm = e => N[String(e || "").toLowerCase()] || e || "a lead";
  const sideOf = ib => { const l = String(ib || "").split("@")[0].toLowerCase(); return /^(simas|simon)/.test(l) ? "Simas" : /^(ben|benas)/.test(l) ? "Benas" : "Team"; };
  thr.forEach(t => { const sd = sideOf(t.inbox), re = /^\s*re:/i.test(t.subject || "");
    ev.push({ k: "send", p: sd === "Team" ? "AI" : sd, at: t.at, who: sd === "Team" ? "Team inbox" : sd, txt: `${re ? "Replied to" : "Emailed"} ${firstName(nm(t.lead_email))}${t.subject ? ` (“${cut(t.subject.replace(/^\s*re:\s*/i, ""), 60)}”)` : ""}` }); });
  hand.forEach(h => { const from = h.from_side === "simas" || h.from_side === "benas" ? `${SIDE[h.from_side]}'s AI` : "A founder";
    if (ms(h.created_at) >= ms(since)) ev.push({ k: "handoff", p: "AI", at: h.created_at, who: "AI task", txt: `${from}${h.from_side === h.to_side ? " made itself a task" : ` asked ${SIDE[h.to_side] || "the other"}'s AI`}: ${cut(plain(h.title), 110) || "a task"}` });
    if (h.done_at && ms(h.done_at) >= ms(since)) ev.push({ k: "handoff", p: "AI", at: h.done_at, who: "AI task", txt: `${h.claimed_by ? byId(h.claimed_by) : "An AI"} finished: ${cut(plain(h.title), 110) || "a task"}`, cls: "g" }); });
  pay.forEach(p => ev.push({ k: "payment", p: "Clients", at: p.paid_at, who: /^manual_/.test(p.id) ? "Payment" : "Stripe", txt: `${p.payer_name || nm(p.email) || "A client"} ${p.refunded ? "was refunded" : "paid"} ${money(p)}${p.package ? ` (${p.package})` : ""}`, cls: p.refunded ? "r" : "g" }));
  del.forEach(p => ev.push({ k: "delivery", p: p.owner === "Benas" ? "Benas" : p.owner === "Simas" ? "Simas" : "AI", at: p.delivered_at, who: "Sample", txt: `Free sample sent to ${p.name || p.email}` }));
  obd.forEach(o => ev.push({ k: o.kind === "video" ? "delivery" : "obligation", p: "AI", at: o.done_at, who: o.kind === "video" ? "Video" : "Promise kept", txt: `${o.clients && o.clients.name ? o.clients.name + ": " : ""}${plain(o.title)}`, cls: "g" }));
  obm.forEach(o => ev.push({ k: "obligation", p: "AI", at: o.due_at, who: "Promise missed", txt: `${o.clients && o.clients.name ? o.clients.name + ": " : ""}${plain(o.title)}`, cls: "r" }));
  /* founder edits made in the CRM (audit_log, source = page): one sentence each */
  const ch = a => a.changed || {}, nw = (a, k) => { const v = ch(a)[k]; return Array.isArray(v) ? v[1] : v; }, keys = a => Object.keys(ch(a)).filter(k => !/^(updated_at|pos|id|created_at)$/.test(k));
  const ED = {
    clients: a => a.op === "insert" ? `added client ${nw(a, "name") || ""}` : "archived_at" in ch(a) ? `${nw(a, "archived_at") ? "archived" : "restored"} client ${((R() && R().raw && R().raw.clients) || []).find(c => c.id === a.row_key)?.name || ""}` : `edited a client (${keys(a).join(", ").replace(/_/g, " ")})`,
    orders: a => a.op === "insert" ? `added an order (${nw(a, "kind") || ""}${nw(a, "shorts_bought") ? ", " + nw(a, "shorts_bought") + " videos" : ""})` : "status" in ch(a) ? `set an order to ${nw(a, "status")}` : `edited an order (${keys(a).join(", ").replace(/_/g, " ")})`,
    payments: a => a.op === "insert" ? `added a payment of ${money({ amount: nw(a, "amount"), currency: nw(a, "currency") })} from ${nw(a, "payer_name") || "a client"}` : "voided_at" in ch(a) ? `${nw(a, "voided_at") ? "voided" : "restored"} a payment` : "edited a payment note",
    obligations: a => "status" in ch(a) ? `marked “${cut(nw(a, "title") || "an obligation", 60)}” ${nw(a, "status")}` : a.op === "insert" ? "added an obligation" : "added a note to an obligation",
    tasks: a => a.op === "insert" ? `added a to-do` : "status" in ch(a) ? `${({ done: "finished", dropped: "removed", todo: "reopened", doing: "started", waiting: "parked" })[nw(a, "status")] || "moved"} a to-do` : "edited a to-do",
    todo_cards: a => a.op === "insert" ? `added a card: ${cut(nw(a, "title") || "", 60)}` : "edited a board card",
    pipeline: a => a.op === "insert" ? `added lead ${nw(a, "name") || a.row_key}` : "fu_stage" in ch(a) ? `set ${firstName(nm(a.row_key))}'s follow-up stage to ${String(nw(a, "fu_stage") || "none").replace(/_/g, " ")}` : `edited lead ${firstName(nm(a.row_key))}`,
    lead_flags: a => "lost_reason" in ch(a) ? (nw(a, "lost_reason") ? `marked ${firstName(nm(a.row_key))} lost (${String(nw(a, "lost_reason")).replace(/_/g, " ")})` : `marked ${firstName(nm(a.row_key))} not lost`) : `wrote a note on ${firstName(nm(a.row_key))}`,
  };
  (aud || []).forEach(a => { const f = ED[a.table_name]; if (!f) return; const who = String(a.actor || "A founder").split(/\s+/)[0];
    ev.push({ k: "edit", p: /^benas/i.test(who) ? "Benas" : /^simas/i.test(who) ? "Simas" : "AI", at: a.at, who, txt: `${who} ${f(a)}` }); });
  jobs.forEach(j => ev.push({ k: "job", p: "AI", at: j.updated_at, who: aiName(j.side, j.lane), txt: `${j.status === "failed" ? "Could not finish" : "Finished"}: ${cut(plain(j.title), 110) || "a job"}`, cls: j.status === "failed" ? "r" : "" }));
  return { ev: ev.filter(x => x.at).sort((a, b) => ms(b.at) - ms(a.at)), since, at: new Date().toISOString() };
}
function actList(d) {
  const q = ACT_Q.toLowerCase(), L = d.ev.filter(x => (ACT_KIND === "all" || x.k === ACT_KIND) && (ACT_WHO === "all" || x.p === ACT_WHO) && (!q || (x.who + " " + x.txt + " " + (x.sub || "")).toLowerCase().includes(q)));
  let day = "";
  return L.length ? `<ol class="hb-feed hb-log">${L.slice(0, 400).map(x => { const dd = vDate(x.at), head = dd !== day ? `<li class="hb-day">${esc(dd === today() ? "Today" : new Date(x.at).toLocaleDateString("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }))}</li>` : ""; day = dd; return head + feedRow(x); }).join("")}</ol>${L.length > 400 ? `<p class="hb-foot">Showing the newest 400 of ${L.length}. Narrow the filter to see older ones.</p>` : ""}` : empty("Nothing in this range.");
}
function viewActivity(d) {
  const n = k => d.ev.filter(x => k === "all" || x.k === k).length;
  return `<div class="hb-wrap">
    <div class="hb-tools">
      <div class="hb-fchips" role="group" aria-label="Type">${["all"].concat(Object.keys(KINDS)).map(k => `<button type="button" class="hb-fchip" data-hb-kind="${k}" aria-pressed="${k === ACT_KIND}">${esc(k === "all" ? "All" : KINDS[k])} <small>${n(k)}</small></button>`).join("")}</div>
      <div class="hb-fchips" role="group" aria-label="Who">${Object.keys(WHO).map(k => `<button type="button" class="hb-fchip" data-hb-who="${k}" aria-pressed="${k === ACT_WHO}">${esc(WHO[k])}</button>`).join("")}</div>
      <div class="hb-fchips" role="group" aria-label="Range">${Object.keys(RANGES).map(r => `<button type="button" class="hb-fchip" data-hb-range="${r}" aria-pressed="${r === ACT_RANGE}">${r === "24h" ? "24 h" : r === "7d" ? "7 days" : "30 days"}</button>`).join("")}</div>
      <label class="hb-find"><span class="sr">Filter the log</span><input type="search" id="hb-act-q" placeholder="Filter: a name, an email, a word" value="${esc(ACT_Q)}" autocomplete="off" spellcheck="false"></label>
    </div>
    <section class="hb-card" id="hb-act-list">${actList(d)}</section>
    <p class="hb-foot">Emails we sent, payments, samples and videos sent, client promises kept or missed, and what the AIs did. Read ${esc(ago(d.at))}.</p>
  </div>`;
}
function wireActivity(A) {
  const root = A.el, d = CUR.activity, list = () => root.querySelector("#hb-act-list");
  root.querySelectorAll("[data-hb-kind]").forEach(b => b.addEventListener("click", () => { ACT_KIND = b.dataset.hbKind; root.querySelectorAll("[data-hb-kind]").forEach(x => x.setAttribute("aria-pressed", x === b ? "true" : "false")); list().innerHTML = actList(d); }));
  root.querySelectorAll("[data-hb-who]").forEach(b => b.addEventListener("click", () => { ACT_WHO = b.dataset.hbWho; root.querySelectorAll("[data-hb-who]").forEach(x => x.setAttribute("aria-pressed", x === b ? "true" : "false")); list().innerHTML = actList(d); }));
  root.querySelectorAll("[data-hb-range]").forEach(b => b.addEventListener("click", () => { if (ACT_RANGE === b.dataset.hbRange) return; ACT_RANGE = b.dataset.hbRange; window.BEJU_CRM_PAGE && window.BEJU_CRM_PAGE("activity"); }));
  const inp = root.querySelector("#hb-act-q"); let t = 0;
  if (inp) inp.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { ACT_Q = inp.value.trim(); const l = list(); if (l && l.isConnected) l.innerHTML = actList(d); }, 150); });
}

/* ================= Obligations ================= */
async function loadObligations(A) {
  const back = new Date(Date.now() - 30 * DAY).toISOString(), d7 = new Date(Date.now() - 7 * DAY).toISOString();
  const [open, recent] = await Promise.all([
    A.all("obligations", "id,kind,title,due_at,owner,status,note,proof,clients(name)", q => q.or(`status.eq.open,and(status.eq.missed,due_at.gte.${back})`).order("due_at", { ascending: true })),
    A.all("obligations", "id,kind,title,due_at,done_at,owner,status,clients(name)", q => q.eq("status", "done").gte("done_at", d7).order("done_at", { ascending: false })),
  ]);
  return { open, recent, at: new Date().toISOString() };
}
function viewObligations(d) {
  const now = Date.now(), endT = +vStart(addD(today(), 1)), end7 = now + 7 * DAY;
  const g = { "Late or missed": [], "Due today": [], "Next 7 days": [], "Later": [], "No date": [] };
  const late = o => o.due_at && ms(o.due_at) < now;
  d.open.forEach(o => { const t = ms(o.due_at); (o.status === "missed" || late(o) ? g["Late or missed"] : !o.due_at ? g["No date"] : t < endT ? g["Due today"] : t < end7 ? g["Next 7 days"] : g["Later"]).push(o); });
  const row = o => `<tr class="${o.status === "missed" || late(o) ? "hb-late" : ""}"><td>${o.due_at ? esc(when(o.due_at)) : "no date"}${late(o) ? `<small class="dn">late ${esc(hrs((now - ms(o.due_at)) / 36e5))}</small>` : ""}</td><td><b>${esc(o.clients && o.clients.name || "—")}</b></td><td>${esc(o.title)}${o.note ? `<small>${esc(cut(o.note, 140))}</small>` : ""}</td><td>${chip(o.kind.replace(/_/g, " "))}</td><td>${o.status === "missed" ? chip("missed", "r") : esc(o.owner || "")}</td></tr>`;
  const tbl = rows => `<div class="hb-scroll"><table class="hb-tbl"><thead><tr><th>Due</th><th>Client</th><th>What</th><th>Kind</th><th>Owner</th></tr></thead><tbody>${rows.map(row).join("")}</tbody></table></div>`;
  return `<div class="hb-wrap">
    <div class="hb-kpis">${Object.entries(g).map(([k, v]) => tile(k, nf.format(v.length), k === "Later" ? "beyond 7 days" : k === "No date" ? "open, no due date set" : "open obligations", { cls: k === "Late or missed" && v.length ? "hb-bad" : "" })).join("")}${tile("Done in 7 days", nf.format(d.recent.length), "closed with proof")}</div>
    ${Object.entries(g).filter(([, v]) => v.length).map(([k, v]) => card(esc(k), tbl(v))).join("") || card("Open", empty("No open obligations."))}
    <p class="hb-foot">From public.obligations (scripts/obligations_from_payments.py). Read-only. Read ${esc(ago(d.at))}.</p>
  </div>`;
}

/* ================= Integrations ================= */
const SVC = [["Instantly (email outreach)", /^(instantly|instantly_webhook|interested|lead_adds|lead_campaigns|campaigns_paused|replies|new_lead_target)$/], ["Google Sheets & Drive", /^(sheet|deliveries|client_metrics)$/], ["Slack", /^slack/], ["Claude tabs (heartbeats)", /^hb:/], ["CRM jobs (Supabase + Mac)", /./]];
async function loadIntegrations(A) {
  const [rows, sto] = await Promise.all([A.all("sync_status", "name,ran_at,ok,detail,max_age_min"),
    A.sb().from("crm_panels").select("data,updated_at").eq("id", "storage").maybeSingle().then(r => r.error ? null : r.data, () => null)]);
  return { rows, sto, at: new Date().toISOString() };
}
/* 12-19 Simas: "see Supabase storage and what's left". crm_panels 'storage' (scripts/crm_storage.py: Supabase disk API + database sizes). */
const mb = b => b == null ? "—" : b >= 1e9 ? (b / 1073741824).toFixed(2) + " GB" : Math.round(b / 1048576) + " MB";
const PLAN = { name: "Free", db: 500 * 1048576, files: 1024 * 1048576 };   // SIMAS 12-19: the project is on Supabase Free (500 MB database, 1 GB files)
function storageCard(x) {
  const d = x && x.data; if (!d || !d.db) return card("Supabase storage", `<p class="hb-empty">Storage not measured yet.</p>`);
  const meter = (label, used, cap) => { const pc = Math.min(100, 100 * used / cap), left = Math.max(0, cap - used);
    return `<div class="hb-stom"><div class="hb-stoh"><div><small>${esc(label)}</small><b>${mb(used)}</b> of ${mb(cap)}</div><div class="hb-stor"><b class="${pc >= 80 ? "hb-red" : ""}">${Math.round(pc)}%</b><small>${mb(left)} left</small></div></div>
    <svg class="hb-stob" viewBox="0 0 100 6" preserveAspectRatio="none" role="img" aria-label="${esc(label)}: ${Math.round(pc)}% used"><rect x="0" y="0" width="100" height="6" class="hb-st free"></rect><rect x="0" y="0" width="${pc.toFixed(2)}" height="6" class="hb-st ${pc >= 80 ? "red" : "s0"}"></rect></svg></div>`; };
  return card("Supabase storage", `<div class="hb-sto">${meter("Database", d.db, PLAN.db)}${meter("Files", d.files, PLAN.files)}
    <table class="hb-tbl"><thead><tr><th>Part of the database</th><th>Size</th><th>Share</th></tr></thead><tbody>${(d.modules || []).map(m => `<tr><td>${esc(m.name)}</td><td>${mb(m.bytes)}</td><td>${Math.round(100 * m.bytes / (d.db || 1))}%</td></tr>`).join("")}</tbody></table>
    <p class="hb-foot">${PLAN.name} plan limits. ${nf.format(d.files_n || 0)} files. Server disk: ${mb(d.disk_used)} of ${mb(d.disk_total)}. Measured ${esc(ago(x.updated_at))}, refreshed every hour.</p></div>`);
}
function viewIntegrations(d) {
  const now = Date.now(), grp = SVC.map(s => [s[0], []]);
  d.rows.forEach(r => grp[SVC.findIndex(s => s[1].test(r.name))][1].push(r));
  const stale = r => r.max_age_min && now - ms(r.ran_at) > r.max_age_min * 6e4;
  const st = r => r.ok === false ? chip("failed", "r") : stale(r) ? chip("late", "o") : chip("OK", "g");
  const bad = d.rows.filter(r => r.ok === false || stale(r)).length;
  return `<div class="hb-wrap">
    <div class="hb-kpis">${tile("Sync jobs", nf.format(d.rows.length), "rows in sync_status", { ic: ["link", "blue"] })}${tile("Failed or late", nf.format(bad), bad ? "see the red and orange rows" : "all fresh", { cls: bad ? "hb-bad" : "", ic: ["alert", "red"] })}</div>
    ${grp.filter(g => g[1].length).map(([name, rows]) => card(esc(name), `<div class="hb-scroll"><table class="hb-tbl"><thead><tr><th>Job</th><th>Status</th><th>Last run</th><th>Detail</th></tr></thead><tbody>${rows.sort((a, b) => a.name.localeCompare(b.name)).map(r => `<tr><td><b>${esc(r.name)}</b>${r.max_age_min ? `<small>expected every ${esc(r.max_age_min < 120 ? r.max_age_min + " min" : Math.round(r.max_age_min / 60) + " h")} or less</small>` : ""}</td><td>${st(r)}</td><td>${esc(ago(r.ran_at))}</td><td class="hb-det">${esc(cut(r.detail, 160))}</td></tr>`).join("")}</tbody></table></div>`)).join("")}
    ${storageCard(d.sto)}
    <p class="hb-foot">From public.sync_status: each sync job writes its own row when it runs. Read ${esc(ago(d.at))}.</p>
  </div>`;
}

/* ================= register the pages ================= */
const CUR = {};
const page = (id, title, head, loadFn, viewFn, wireFn, src) => ({
  title, head, src: () => [src, null],
  load: async A => (CUR[id] = await loadFn(A)),
  view: (d, A) => viewFn(d, A),
  wire: A => { if (wireFn) wireFn(A); },
});
/* in-page links (?p=...) move through side.js's router, like the menu; a modified click opens a new tab */
document.addEventListener("click", ev => {
  const a = ev.target.closest && ev.target.closest("a[data-hb-p]"); if (!a || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button > 0 || !window.BEJU_CRM_PAGE) return;
  ev.preventDefault(); const x = {}; new URLSearchParams(a.dataset.hbX || "").forEach((v, k) => { x[k] = v; }); window.BEJU_CRM_PAGE(a.dataset.hbP, x);
});
const P = (window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {});
P.overview = page("overview", "Overview", ["Over<em class=\"sf\">view</em>", "The business today: money, leads, samples, replies, what our Claudes did and what is due."], loadOverview, viewOverview, wireOverview, "CRM database");
P.supervisor = page("supervisor", "Supervisor", ["Super<em class=\"sf\">visor</em>", "What is each AI doing, and what does it need from you?"], loadSupervisor, viewSupervisor, null, "AI reports");
P.automations = page("automations", "Automations", ["Auto<em class=\"sf\">mations</em>", "Every scheduled job: what it does, how often it ran this month, and how often it worked."], loadAutomations, viewAutomations, wireAutomations, "job_runs + Supabase cron");
P.activity = page("activity", "Activity log", ["Activity <em class=\"sf\">log</em>", "What happened, and who did it? Newest first."], loadActivity, viewActivity, wireActivity, "CRM database");
P.obligations = page("obligations", "Obligations", ["Obli<em class=\"sf\">gations</em>", "Everything we owe a client, with a date. Late first."], loadObligations, viewObligations, null, "obligations");
P.integrations = page("integrations", "Integrations", ["Inte<em class=\"sf\">grations</em>", "When each sync last ran and whether it worked."], loadIntegrations, viewIntegrations, null, "sync_status");

/* ================= menu badges + Supervisor live dot ================= */
const sbc = () => window.BEJU_CRM_SB;
const setBadge = (id, n, tip) => { const b = document.getElementById(id); if (!b) return; b.hidden = !(n > 0); b.textContent = n > 99 ? "99+" : String(n || ""); const a = b.closest("a"); if (a && tip) a.dataset.tip = tip; };
let BUSY = false;
async function badges() {
  const sb = sbc(), app = document.getElementById("app");
  if (BUSY || !sb || !app || app.hidden || document.hidden) return; BUSY = true;
  try {
    const now = Date.now(), endT = vStart(addD(today(), 1)).toISOString(), d2 = new Date(now - 2 * DAY).toISOString(), q2h = new Date(now - QUIET_H * 36e5).toISOString(), d1 = new Date(now - DAY).toISOString();
    const head = { count: "exact", head: true };
    const [enq, obl, blk, fj, live, jr, cron] = await Promise.all([
      sb.from("reply_events").select("msg_id", head).eq("actionable", true).is("first_response_at", null).gte("received_at", d2),
      sb.from("obligations").select("id", head).eq("status", "open").lt("due_at", endT),
      sb.from("ai_handoffs").select("id", head).eq("status", "blocked"),
      sb.from("ai_jobs").select("id", head).eq("status", "failed").gte("updated_at", d1),
      sb.from("ai_jobs").select("id", head).eq("status", "running").gte("updated_at", q2h),
      sb.from("job_runs").select("id", head).eq("ok", false).gte("started_at", d1),
      sb.rpc("admin_cron_stats"),
    ]);
    if (!enq.error) setBadge("sn-enq-n", enq.count, `Contacts · ${enq.count || 0} human replies not answered (48 h)`);
    if (!obl.error) setBadge("sn-obl-n", obl.count, `Obligations · ${obl.count || 0} due today or late`);
    if (!blk.error && !fj.error) setBadge("sn-sup-n", (blk.count || 0) + (fj.count || 0), `Supervisor · ${blk.count || 0} blocked hand-offs, ${fj.count || 0} failed jobs (24 h)`);
    if (!jr.error && !cron.error) { const f = (jr.count || 0) + (cron.data || []).reduce((a, c) => a + (c.runs_24h - c.ok_24h), 0); setBadge("sn-auto-n", f, `Automations · ${f} failed runs (24 h)`); }
    const dot = document.getElementById("sn-live"); if (dot && !live.error) { dot.classList.toggle("on", live.count > 0); const a = dot.closest("a"); if (a) a.dataset.tip = live.count > 0 ? `Supervisor · ${live.count} agent job${live.count > 1 ? "s" : ""} working` : "Supervisor · no agent working now"; }
  } catch (e) { /* badges are extra: never break the page */ } finally { BUSY = false; }
}
function sampBadge() { const r = R(), s = r && r.d && r.d.sampDue; if (s) setBadge("sn-samp-n", s.n, `Samples · ${s.n} to send${s.late ? `, ${s.late} late` : ""}`); }
addEventListener("beju-crm:data", sampBadge);
setTimeout(badges, 4000); setInterval(badges, 120000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) badges(); });

/* ================= palette: clients, tasks, threads ================= */
const PAL = { q: "", items: [], t: 0, seq: 0 };
const like = s => "%" + s.replace(/[\\%_]/g, m => "\\" + m) + "%";
async function palFetch(q, seq) {
  const sb = sbc(); if (!sb) return;
  const p = like(q);
  const [cl, tk, ts, te] = await Promise.all([
    sb.from("clients").select("id,name,show").ilike("name", p).limit(5),
    sb.from("tasks").select("id,title,owner,status").ilike("title", p).in("source", FSRC).neq("status", "dropped").order("created_at", { ascending: false }).limit(6),
    sb.from("threads").select("lead_email,subject,at").ilike("subject", p).order("at", { ascending: false }).limit(5),
    sb.from("threads").select("lead_email,subject,at").ilike("lead_email", p).order("at", { ascending: false }).limit(5),
  ]);
  if (seq !== PAL.seq) return;
  const items = [];
  (cl.data || []).forEach(c => items.push({ g: "Clients", label: c.name, hint: c.show || "client board", icon: "film", run: () => window.BEJU_CRM_PAGE && window.BEJU_CRM_PAGE("clients", { c: c.id }) }));
  (tk.data || []).forEach(t => items.push({ g: "Tasks", label: cut(t.title, 80), hint: `${t.owner || ""} · ${t.status}`, icon: "board", run: () => window.BEJU_CRM_PAGE && window.BEJU_CRM_PAGE("todos", { t: t.id }) }));
  const seen = new Set();
  [...(ts.data || []), ...(te.data || [])].filter(t => { const k = t.lead_email + "|" + t.subject; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 6)
    .forEach(t => items.push({ g: "Threads", label: cut(t.subject || "(no subject)", 80), hint: `${t.lead_email} · ${ago(t.at)}`, icon: "mail", run: () => window.BEJU_CRM_LEAD && window.BEJU_CRM_LEAD(t.lead_email) }));
  PAL.items = items;
  const inp = document.getElementById("pal-q");
  if (inp && !document.getElementById("pal").hidden && inp.value.trim().toLowerCase() === q && window.BEJU_PAL_RENDER) window.BEJU_PAL_RENDER();
}
window.BEJU_PAL_MORE = raw => {
  const q = String(raw || "").trim().toLowerCase();
  if (q.length < 2) { PAL.q = q; PAL.items = []; return []; }
  if (q !== PAL.q) { PAL.q = q; PAL.items = []; clearTimeout(PAL.t); const seq = ++PAL.seq; PAL.t = setTimeout(() => palFetch(q, seq).catch(() => {}), 220); }
  return PAL.items;
};
})();
