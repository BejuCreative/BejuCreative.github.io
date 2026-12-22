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
/* 12-19 round 4 (r4-pages): design-system pieces (DS.md). One headline, one number, at most one short line; explanations behind (i). */
const hI = n => window.BEJU_ICON ? window.BEJU_ICON(n) : "";
const hL = (n, sz = 16) => window.BEJU_LOGO ? window.BEJU_LOGO(n, sz, false) : "";
const hHl = o => `<${o.p ? `a href="?p=${esc(o.p)}" data-hb-p="${esc(o.p)}"` : "div"} class="ds-card ds-headline" data-tone="${o.tone || "info"}" data-tilt="3"><span class="ds-hl-label"><i class="ds-ico" data-tone="${o.tone || "info"}">${hI(o.icon)}</i><span>${esc(o.label)}</span></span>
  <b class="ds-hl-num${o.text === "—" ? " ds-missing" : ""}" data-count="hb.${esc(o.key)}">${o.text}</b><span class="ds-hl-foot">${o.sub ? `<span class="ds-hl-sub">${o.sub}</span>` : ""}</span></${o.p ? "a" : "div"}>`;
const hInfo = ps => `<details class="ds-drop is-right r4-info"><summary aria-label="How this is counted"><i class="r4-i" aria-hidden="true">i</i></summary><div class="ds-drop-pop">${ps.map(t => `<p>${t}</p>`).join("")}</div></details>`;
const hCard = (title, body, extra = "", icon = "chart", tone = "info", cls = "") => `<section class="ds-card${cls ? " " + cls : ""}"><header class="ds-card-h"><i class="ds-ico" data-tone="${tone}">${icon.startsWith("<") ? icon : hI(icon)}</i><h2>${title}</h2>${extra}</header>${body}</section>`;
const hPill = (t, tone) => `<span class="ds-pill" data-tone="${tone}">${esc(t)}</span>`;
const PT = { r: "risk", g: "ok", o: "watch", "": "neutral" };
/* real tool logos: which tool a sync / table belongs to */
const toolOf = n => { n = String(n || "").toLowerCase(); return /instantly|interested|lead_adds|lead_campaigns|campaigns_paused|replies|new_lead_target|reply/.test(n) ? "instantly" : /gmail/.test(n) ? "gmail" : /ghl/.test(n) ? "ghl" : /slack/.test(n) ? "slack" : /fathom/.test(n) ? "fathom" : /sheet|deliveries|client_metrics|drive|brief|forms/.test(n) ? "drive" : /stripe|finance|payment|orders/.test(n) ? "stripe" : /push/.test(n) ? "" : ""; };
const R4_IC = { star: "star", mail: "mail", video: "video", search: "search", board: "board", users: "users", reply: "mail", film: "video", cash: "money", pulse: "bolt" };
const R4_TONE = { violet: "money", blue: "accent", orange: "orange", teal: "teal", amber: "watch", green: "ok", red: "risk" };
const dsq = pair => `<i class="ds-ico" data-tone="${R4_TONE[pair[1]] || "info"}">${hI(R4_IC[pair[0]] || pair[0])}</i>`;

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
const aiName = (side, lane) => (SIDE[side] ? SIDE[side] + "'s " : "") + ((LANES[lane] || [lane])[0] || lane);   // 12-20 r10 #3: every AI says whose it is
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
  const [jobs, hand, ap, dr, cards, rules, cron, health, me] = await Promise.all([
    sb.from("ai_jobs").select("id,side,lane,title,status,started_at,updated_at,seen_at,last_line,link").or(`status.in.(queued,running),updated_at.gte.${d7}`).order("updated_at", { ascending: false }).limit(500),
    sb.from("ai_handoffs").select("id,from_side,to_side,title,status,claimed_by,due_at,result,created_at,updated_at").or(`status.in.(open,claimed,blocked),done_at.gte.${d7}`).limit(300),
    A.all("approvals", "*", q => q.in("status", ["pending", "held"])),
    A.all("drafts_waiting", "*").catch(() => null),
    sb.from("tasks").select("id,title,owner,status,due_at,created_at,lead_email").in("source", FSRC).eq("big", true).in("status", ["todo", "doing", "waiting", "fixing"]).order("created_at", { ascending: false }).limit(50),
    sb.from("crm_panels").select("data,updated_at").eq("id", "brain_hard_lines").maybeSingle(),
    sb.rpc("admin_cron_stats"),
    sb.rpc("crm_sync_health"),
    A.me ? A.me().catch(() => null) : null,
  ]);
  return { jobs: must(jobs), hand: must(hand), ap, dr, cards: must(cards), who: (me && me.who) || "Both", rules: rules.error ? null : rules.data, cron: cron.error ? null : cron.data, health: health.error ? null : health.data, at: new Date().toISOString() };
}
const ORDER = ["hub", "hq", "autopilot", "video", "scraper", "build"];
const rank = (a, vs) => (a.side === (vs || "simas") ? 0 : 100) + (ORDER.includes(a.lane) ? ORDER.indexOf(a.lane) : 50);   // the viewer's own side first
/* 12-19 #16: the side, like crm_sync_health: the side column, then the id prefix (simas-hub, benas-hq) */
/* 12-19 r7 #43: last sign of life = the later of updated_at and seen_at (`ai_jobs_sync.py beat` moves only seen_at), same as Today and AI work */
const seenJ = j => Math.max(ms(j.updated_at), ms(j.seen_at));
const jobSide = j => j.side === "simas" || j.side === "benas" ? j.side : ((/^(simas|benas)[-:]/.exec(j.id || "") || [])[1] || j.side || "simas");
function agents(d) {
  const now = Date.now(), M = {};
  const get = (side, lane) => M[side + ":" + lane] || (M[side + ":" + lane] = { side, lane, jobs: [], blocked: [] });
  /* 12-20 r10 #3: seed both sides' lanes (ops.js RUN_LANES, minus middleman), not only Simas's */
  ["hub", "autopilot", "video", "scraper"].forEach(l => get("simas", l)); ["hq", "autopilot", "video"].forEach(l => get("benas", l));
  d.jobs.forEach(j => get(jobSide(j), j.lane || "other").jobs.push(j));
  d.hand.filter(h => h.status === "blocked" && h.claimed_by).forEach(h => { const m = /^(simas|benas)-([a-z]+)/.exec(h.claimed_by); if (m) get(m[1], m[2]).blocked.push(h); });
  return Object.values(M).map(a => {
    const run = a.jobs.filter(j => j.status === "running" || j.status === "queued"), fresh = run.filter(j => (now - seenJ(j)) / 36e5 <= QUIET_H);
    const okAt = Math.max(0, ...a.jobs.filter(j => j.status === "done").map(j => ms(j.updated_at)));   // 12-19 #15: a later finished job clears older failures
    const failed = a.jobs.filter(j => j.status === "failed" && now - ms(j.updated_at) < DAY && ms(j.updated_at) > okAt), last = a.jobs[0] || null;
    const st = a.blocked.length || failed.length ? ["Needs you", "r"] : fresh.some(j => j.status === "running") ? ["Working", "g"] : fresh.length ? ["Queued", "o"] : run.length ? [`Quiet ${hrs((now - seenJ(run[0])) / 36e5)}`, "o"] : ["Idle", ""];
    return { ...a, run, fresh, failed, last, st, working: fresh.some(j => j.status === "running") };
  }).sort((x, y) => rank(x, viewSide(d)) - rank(y, viewSide(d)));
}
const viewSide = d => /^(simas|benas)$/i.test(d.who || "") ? d.who.toLowerCase() : "";   // "" = Both: show every side
/* 12-19 HUB/SIMAS: Sync health. Each shared table, per side: when it was last written and how many rows in 24 h (rpc crm_sync_health).
   Red = nothing for over 24 h. Threads have no write time, so their cell is the newest message. */
const SH_ROWS = [["ai_jobs", "AI jobs (tab reports)"], ["push_ledger", "Push ledger"], ["send_reservations", "Send reservations"], ["reply_events", "Reply events"],
  ["ai_handoffs", "Hand-offs"], ["experiment_assignments", "Experiments"], ["threads · instantly", "Threads · Instantly"], ["threads · gmail", "Threads · Gmail"], ["threads · ghl", "Threads · GHL"]];
function syncHealth(h) {
  if (typeof h === "string") try { h = JSON.parse(h); } catch { h = null; }
  if (!Array.isArray(h)) return hCard("Sync health", `<div class="ds-empty"><b>Could not read sync health</b><p>Sign in again with the 2-step code.</p></div>`, "", "refresh", "teal");
  const at = {}; h.forEach(r => { at[r.tbl + "|" + r.side] = r; });
  const cell = r => { if (!r) return `<td class="sh-na">—</td>`; const old = Date.now() - ms(r.last_at) > DAY;
    return `<td title="${esc(r.n24)} rows in 24 h">${old ? hPill(ago(r.last_at), "risk") : `<i class="ds-dot" data-tone="ok"></i> ${esc(ago(r.last_at))}`}</td>`; };
  const known = new Set(SH_ROWS.map(x => x[0])), extra = [...new Set(h.map(r => r.tbl))].filter(t => !known.has(t));
  const rows = [...SH_ROWS, ...extra.map(t => [t, t])].filter(([t]) => h.some(r => r.tbl === t));
  const red = h.filter(r => (r.side === "simas" || r.side === "benas") && Date.now() - ms(r.last_at) > DAY).length;
  return hCard("Sync health", `<div class="r4-scroll" tabindex="0" role="region" aria-label="Sync health table, scrolls sideways"><table class="r4-tbl r4-sh"><thead><tr><th>Table</th><th><i class="r4-side" data-s="Simas">S</i> Simas</th><th><i class="r4-side" data-s="Benas">B</i> Benas</th><th>Team</th></tr></thead><tbody>${
    rows.map(([t, l]) => { const tl = toolOf(t); return `<tr><td><span class="r4-name">${tl ? hL(tl, 16) : `<i class="ds-dot" data-tone="neutral"></i>`}<span>${esc(l)}</span></span></td>${cell(at[t + "|simas"])}${cell(at[t + "|benas"])}${cell(at[t + "|other"])}</tr>`; }).join("")}</tbody></table></div>`,
    `${red ? hPill(`${red} silent over 24 h`, "risk") : hPill("All sides wrote in 24 h", "ok")}${hInfo(["Each cell = the last write from that side, and (on hover) the rows written in 24 h. Red = nothing for over 24 h.", "The side comes from the side / actor prefix. Threads are split by inbox and timed by the newest message."])}`, "refresh", "teal");
}
function viewSupervisor(d) {
  const A = agents(d), now = Date.now();
  const Q = window.BEJU_APPROVALS && d.ap ? window.BEJU_APPROVALS.queue({ approvals: d.ap, drafts: d.dr, pipeline: (R() && R().raw && R().raw.pipeline) || [] }) : null;
  const wk = d.jobs.filter(j => now - ms(j.updated_at) < 7 * DAY), ok = wk.filter(j => j.status === "done").length, bad = wk.filter(j => j.status === "failed").length;
  const openH = d.hand.filter(h => h.status !== "done" && h.status !== "cancelled");
  const ds = d.cron && d.cron.find(c => c.jobname === "draft-sender");
  /* one status word per AI: Waiting for you (stuck on a founder) · Down (a job failed in 24 h and nothing ran since) · Working (a job running) · Queued (only queued jobs) · Idle */
  const word = a => a.blocked.length ? ["Waiting for you", "o"] : a.failed.length && !a.fresh.length ? ["Down", "r"] : a.working ? ["Working", "g"] : a.fresh.length ? ["Queued", ""] : ["Idle", ""];   // 12-20 r8 #40: queued-only is not "Working"
  const aiRow = a => { const w = word(a), li = LANE_IC[a.lane] || ["star", "blue"], last = a.run[0] || a.last;
    return `<li><div class="ds-row">${dsq(li)}<span class="ds-row-main"><span class="ds-row-t" title="${esc(DOES[a.lane] || "")}">${esc(aiName(a.side, a.lane))}</span>
      <span class="ds-row-s">${last ? `${esc(cut(plain(last.title), 80) || "a job")} · ${esc(ago(last.updated_at))}` : "Nothing this week"}</span></span><span class="ds-row-end">${w[0] === "Working" ? `<span class="ds-pill" data-tone="ok"><i class="ds-dot is-live" data-tone="ok"></i>Working</span>` : hPill(w[0], PT[w[1]])}</span></div></li>`; };
  /* needs you: every item has ONE action */
  const need = [];
  if (Q) Q.items.forEach(x => need.push({ t: `Approve or change: ${plain(x.title)}`, s: `asked by ${x.requester}, ${ago(x.at)}${x.status === "held" ? " · on hold" : ""}`, a: go("approvals", "Review", "id=" + encodeURIComponent(x.link)), at: ms(x.at) }));
  const mySide = a => !viewSide(d) || a.side === viewSide(d);   // 12-20 r10 #3: the other founder's stuck or failed AI is not "Needs you" (same rule as the to-dos)
  A.filter(mySide).forEach(a => a.blocked.forEach(h => need.push({ t: `${aiName(a.side, a.lane)} is stuck: ${plain(h.title)}`, s: `waiting since ${ago(h.updated_at || h.created_at)}`, a: go("ai", "Answer"), at: ms(h.updated_at) })));
  A.filter(mySide).forEach(a => { if (a.failed.length && !a.fresh.length) need.push({ t: `${aiName(a.side, a.lane)} could not finish: ${plain(a.failed[0].title)}`, s: ago(a.failed[0].updated_at), a: go("ai", "See what broke"), at: ms(a.failed[0].updated_at) }); });
  const mine = t => d.who === "Both" || !t.owner || /^both$/i.test(t.owner) || String(t.owner).toLowerCase() === d.who.toLowerCase();   // 12-19 #14: the other founder's big to-dos are not "Needs you"
  d.cards.filter(mine).forEach(t => need.push({ t: plain(t.title), s: `big to-do for ${t.owner || "both"} · ${ago(t.created_at)}`, a: go("todos", "Open", "t=" + t.id), at: ms(t.created_at) }));
  const needRow = x => `<li class="hb-ok r4-ok"><span class="hb-okb"><b>${esc(cut(x.t, 110))}</b><small>${esc(cut(x.s, 60))}</small></span>${x.a}</li>`;
  /* tasks for the AIs (ai_handoffs): who asked, what for, status in words. The body text is never shown. */
  const HS = { open: "Waiting to start", claimed: "In progress", blocked: "Stuck: needs you", done: "Done", cancelled: "Cancelled" };
  const asker = h => h.from_side === "simas" || h.from_side === "benas" ? `${SIDE[h.from_side]}'s AI` : "A founder";
  const doer = h => h.claimed_by ? byId(h.claimed_by) : `${SIDE[h.to_side] || "the other"}'s AI`;
  const handRow = h => `<li class="hb-ok r4-ok"><span class="hb-okb"><b>${esc(cut(plain(h.title), 100) || "A task")}</b><small>${esc(ago(h.created_at))}</small></span>${hPill(HS[h.status] || h.status, h.status === "blocked" ? "risk" : h.status === "claimed" ? "ok" : h.status === "done" ? "neutral" : "watch")}</li>`;
  const recentH = d.hand.slice().sort((a, b) => (a.status === "done" ? 1 : 0) - (b.status === "done" ? 1 : 0) || ms(b.updated_at) - ms(a.updated_at));
  const rules = d.rules && d.rules.data && Array.isArray(d.rules.data.lines) ? d.rules.data : null;
  const nWork = A.filter(a => word(a)[0] === "Working").length, nDown = A.filter(a => word(a)[0] === "Down").length;
  /* 12-19 r7 #6: the sidebar badge = stuck hand-offs + AI jobs failed in 24 h (same rule as badges()); the page says so in words; 12-20 r8 #12: and the "AIs working" headline shows the same number */
  const nBlk = d.hand.filter(h => h.status === "blocked").length, nFail = d.jobs.filter(j => j.status === "failed" && now - ms(j.updated_at) < DAY).length;
  supBadge(nBlk, nFail);
  return `<div class="ds-page r4-pg hb-wrap">
    <div class="ds-hrow" data-stagger>
      ${hHl({ icon: "bolt", tone: nWork ? "ok" : "neutral", key: "sup.work", label: "AIs working", text: nf.format(nWork), sub: `of ${A.length}${nDown ? ` · <span class="r4-bad">${nDown} down</span>` : ""}${nBlk + nFail ? ` · <span class="r4-bad">${nf.format(nBlk + nFail)} alert${nBlk + nFail === 1 ? "" : "s"}</span>` : ""}` })}
      ${hHl({ icon: "flag", tone: need.length ? "risk" : "ok", key: "sup.need", label: "Needs you", text: nf.format(need.length), sub: need.length ? "oldest first below" : "nothing waits" })}
      ${hHl({ icon: "board", tone: "money", key: "sup.tasks", label: "AI tasks open", text: nf.format(openH.length) })}
      ${hHl({ icon: "check", tone: bad > ok ? "risk" : "ok", key: "sup.rate", label: "AI jobs worked, 7 d", text: ok + bad ? Math.round(100 * ok / (ok + bad)) + "%" : "—", sub: `${nf.format(ok)} done · ${nf.format(bad)} failed` })}
    </div>
    <div class="r4-two">
      ${hCard(`Needs you <span class="ds-count">${need.length}</span>`, need.length ? `<ul class="hb-oks">${need.sort((a, b) => a.at - b.at).slice(0, 12).map(needRow).join("")}</ul>${need.length > 12 ? `<p class="r4-kc">${need.length - 12} more in Approvals and Tasks</p>` : ""}` : `<div class="ds-empty"><i class="ds-ico lg" data-tone="ok">${hI("check")}</i><b>Nothing waits for you</b></div>`, "", "flag", "risk")}
      ${hCard("Your AIs", `<ul class="ds-list">${A.map(aiRow).join("")}</ul><p class="r4-kc hb-alerts">Sidebar alerts: <b>${nf.format(nBlk + nFail)}</b> = ${nf.format(nBlk)} stuck hand-off${nBlk === 1 ? "" : "s"} + ${nf.format(nFail)} AI job${nFail === 1 ? "" : "s"} failed in 24 h</p>`, `<span class="ds-shimmer-organic r4-kc">${nWork} working now</span>`, "spark", "money")}
    </div>
    ${hCard(`Tasks for the AIs <span class="ds-count">${openH.length} open</span>`, recentH.length ? `<ul class="hb-oks">${recentH.slice(0, 10).map(handRow).join("")}</ul>${recentH.length > 10 ? `<details class="r4-fold"><summary>Show ${recentH.length - 10} more (${recentH.length} in all${recentH.length > openH.length ? `, ${recentH.length - openH.length} done or cancelled` : ""})</summary><ul class="hb-oks">${recentH.slice(10).map(handRow).join("")}</ul></details>` : ""}` : `<div class="ds-empty"><b>No tasks between the AIs this week</b></div>`, "", "board", "accent")}
    ${syncHealth(d.health)}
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
  "ops-watch": ["Supabase cron", "Replies & follow-ups", "Opens an alert (hand-off + phone push) when a heartbeat stops or an email send is stuck (sql/ops_watch_1219h.sql)."],
};
/* 12-19 wave 2 SIMAS "explain the value in one line": why each job matters, in plain words */
const WHY = {
  crmsync: "New paying clients and delivered videos show in the CRM.", fathomsync: "Call notes reach the CRM, so follow-ups use what the lead said.",
  crmextras: "Stripe links and the storage card stay fresh.", fathomfollowups: "Follow-up calls agreed on a call are not forgotten.",
  briefsync: "A new brief form reaches us within minutes, while the lead is warm.", callsboard: "No founder walks into a call unprepared.",
  fu7: "Hot leads get a follow-up instead of going cold.", health: "Tells us fast when leads or replies stop.",
  tripwire: "Alarms if we email our own inboxes, which hurts deliverability.", "instantly-sync": "Outreach numbers are only as fresh as this job.",
  "ops-sync": "Interested leads and their emails show up in the CRM.", "kpi-daily": "Daily lead totals for Today and the trends.",
  "reply-tasks": "Every lead reply gets a to-do, so none waits unseen.", "offer-reminders": "A sent price gets chased, so deals do not stall.",
  "draft-sender": "Reply drafts go out on time.", "approvals-remind": "Questions for the founders do not sit unanswered.",
  "approvals-reconcile": "Needs your OK stays clean once an email is sent.", "perf-sync": "Client video numbers stay current for reports.",
  "finance-sync": "Money pages match the Finance sheet and Stripe.", "orders-rebuild-daily": "Every payment has an order, so no paid work is missed.",
  "slack-sync": "The CRM Slack page stays current.", "push-send": "Phone alerts reach the founders.",
  "purge-cron-log": "Keeps the database small (free plan).", "ops-watch": "Warns us when the reply feed stops or a send gets stuck, even while the Macs sleep.", "cron-runs-rollup": "Run counts on this page survive the log clean-up.",
};
/* how often a job should run, in minutes; null = unknown (then it is never called late) */
const everyMin = s => { s = String(s || "").trim(); let m;
  if ((m = /^every (\d+) min$/.exec(s))) return +m[1]; if (s === "hourly") return 60; if (/^daily\b/.test(s)) return 1440;
  const c = s.split(/\s+/); if (c.length !== 5 || c.slice(2).some(x => x !== "*")) return null;
  if (c[0] === "*" && c[1] === "*") return 1; if ((m = /^(?:\*|\d+-\d+)\/(\d+)$/.exec(c[0])) && c[1] === "*") return +m[1];
  if (/^\d+$/.test(c[0]) && c[1] === "*") return 60; if (/^\d+$/.test(c[0]) && /^\d+$/.test(c[1])) return 1440; if (/^\d+$/.test(c[0]) && (m = /^\*\/(\d+)$/.exec(c[1]))) return 60 * m[1];
  return null; };
const everyTxt = e => e < 60 ? (e === 1 ? "every minute" : `every ${e} min`) : e === 60 ? "hourly" : e < 1440 ? `every ${e / 60} h` : "daily";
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
  const jobsSeen = new Set(LAUNCHD.concat(d.runs.map(r => r.job), d.runs24.map(r => r.job)));   // 12-20 r10 #38: a failure from last month's last 24 h still gets a row
  jobsSeen.forEach(name => {
    const rs = d.runs.filter(r => r.job === name), m = JOBS[name] || ["Mac (launchd)", "System", "A launchd job wrapped by run_job.py.", ""];
    const ok = rs.filter(r => r.ok).length, last = rs[0] || d.runs24.find(r => r.job === name);
    list.push({ name, src: m[0], cat: m[1], what: m[2], sched: m[3] || "", fail24: d.runs24.filter(r => r.job === name && !r.ok).length, runs: rs.length, ok, since: rs.length ? vDate(rs[rs.length - 1].started_at) : null, last: last ? last.started_at : null, lastOk: last ? last.ok : null, lastMsg: last && !last.ok ? last.detail : "", note: last ? "" : "No run logged yet: logging started 19 Dec" });
  });
  d.cron.forEach(c => {
    const m = JOBS[c.jobname] || ["Supabase cron", "System", "A Supabase cron job."];
    list.push({ name: c.jobname, src: m[0], cat: m[1], what: m[2], sched: c.schedule, active: c.active, fail24: Math.max(0, (c.runs_24h || 0) - (c.ok_24h || 0)), runs: c.runs_month, ok: c.ok_month, since: c.since, last: c.last_start, lastOk: c.last_status === "succeeded" ? true : c.last_status === "failed" ? false : null, lastMsg: c.last_status === "failed" ? c.last_message : "", note: c.runs_month ? "" : "No run counted yet" });
  });
  const now = Date.now();
  list.forEach(x => { const e = everyMin(x.sched); x.why = WHY[x.name] || "";
    x.late = x.active !== false && !!e && !!x.last && now - ms(x.last) > Math.max(2 * e, e + 30) * 6e4;
    x.bad = x.active !== false && (x.lastOk === false || x.fail24 > 0 || x.late); });
  return list.sort((a, b) => CATS.indexOf(a.cat) - CATS.indexOf(b.cat) || a.name.localeCompare(b.name));
}
function viewAutomations(d) {
  const L = autoModel(d), runs = L.reduce((a, x) => a + x.runs, 0), ok = L.reduce((a, x) => a + x.ok, 0);
  const cover = L.map(x => x.since).filter(Boolean).sort()[0];
  const fail24 = d.runs24.filter(r => !r.ok).length + d.cron.reduce((a, c) => a + (c.runs_24h - c.ok_24h), 0);
  const chips = ["All"].concat(CATS).map(c => `<button type="button" class="hb-fchip" data-hb-cat="${esc(c)}" aria-pressed="${c === AUTO_CAT}">${esc(c)} <small>${c === "All" ? L.length : L.filter(x => x.cat === c).length}</small></button>`).join("");
  const jc = x => { const ci = CAT_IC[x.cat] || ["bolt", "blue"], e = everyMin(x.sched);
    const pill = x.active === false ? hPill("Paused", "watch") : x.lastOk === false ? hPill("Failed", "risk") : x.fail24 ? hPill(`${x.fail24} failed`, "risk") : x.late ? hPill("Late", "watch") : x.runs ? hPill("OK", "ok") : hPill("No run yet", "neutral");
    return `<li class="r4-job" data-cat="${esc(x.cat)}"${AUTO_CAT !== "All" && AUTO_CAT !== x.cat ? " hidden" : ""}><div class="ds-row is-4">${dsq(ci)}
    <span class="ds-row-main"><span class="ds-row-t">${esc(x.name)} <span class="r4-src">${x.src === "Supabase cron" ? "Supabase" : "Mac"}</span></span><span class="ds-row-s" title="${esc(x.what)}">${x.lastMsg ? `<span class="r4-bad">${esc(cut(x.lastMsg, 110))}</span>` : esc(x.why || x.what)}</span></span>
    <span class="r4-jl ds-hide-phone" title="${esc(x.src + (x.sched ? " · " + x.sched : ""))}"><b>${x.last ? esc(ago(x.last)) : "never"}</b><small>${e ? esc(everyTxt(e)) : x.runs ? `${Math.round(100 * x.ok / x.runs)}% OK` : ""}</small></span>
    <span class="ds-row-end">${pill}</span></div></li>`; };
  const bad = L.filter(x => x.bad), fine = L.filter(x => !x.bad), badF = bad.filter(x => x.lastOk === false || x.fail24 > 0).length;   // 12-20 r8 #12: say what "Need a look" is made of
  const hidB = bad.some(x => AUTO_CAT === "All" || x.cat === AUTO_CAT) ? "" : " hidden";   // 12-19 wave 2: failing / late on top, healthy ones folded
  return `<div class="ds-page r4-pg hb-wrap">
    <div class="ds-hrow" data-stagger>
      ${hHl({ icon: "alert", tone: badF ? "risk" : bad.length ? "watch" : "ok", key: "auto.bad", label: "Need a look", text: nf.format(bad.length), sub: bad.length ? [badF ? `${nf.format(badF)} with a failed run` : "", bad.length - badF ? `${nf.format(bad.length - badF)} late` : ""].filter(Boolean).join(" · ") : "all healthy" })}
      ${hHl({ icon: "x", tone: fail24 ? "risk" : bad.length ? "neutral" : "ok", key: "auto.fail", label: "Cron runs failed, 24 h", text: nf.format(fail24), p: "integrations" })}
      ${hHl({ icon: "check", tone: bad.length ? "neutral" : "ok", key: "auto.ok", label: "Fired OK, month", text: runs ? (Math.round(1000 * ok / runs) / 10) + "%" : "—", sub: `${nf.format(runs)} runs` })}
      ${hHl({ icon: "bolt", tone: "money", key: "auto.n", label: "Jobs", text: nf.format(L.length), sub: `${L.filter(x => x.src === "Supabase cron").length} Supabase · ${L.filter(x => x.src !== "Supabase cron").length} Mac` })}
    </div>
    <div class="hb-fchips" role="group" aria-label="Filter by category">${chips}</div>
    ${bad.length ? `<section class="ds-card r4-badsec"${hidB}><header class="ds-card-h"><i class="ds-ico" data-tone="${badF ? "risk" : "watch"}">${hI("alert")}</i><h2 class="w2-h">Need a look <span class="ds-count">${bad.length}</span></h2>${hInfo([`Cron "OK" = the job fired; whether the sync worked shows on Integrations.`, `Late = no run for twice its schedule. Read ${esc(ago(d.at))}.`])}</header><ul class="ds-list r4-jobs">${bad.map(jc).join("")}</ul></section>` : `<div class="ds-card ds-empty"><i class="ds-ico lg" data-tone="ok">${hI("check")}</i><b>No job failed or is late</b></div>`}
    <section class="ds-card"><details class="r4-fold"><summary><i class="ds-ico" data-tone="ok">${hI("check")}</i>${nf.format(fine.length)} healthy jobs</summary><ul class="ds-list r4-jobs">${fine.map(jc).join("")}</ul></details></section>
  </div>`;
}
function wireAutomations(A) {
  const root = A.el;
  root.querySelectorAll("[data-hb-cat]").forEach(b => b.addEventListener("click", () => {
    AUTO_CAT = b.dataset.hbCat;
    root.querySelectorAll("[data-hb-cat]").forEach(x => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
    root.querySelectorAll(".r4-job").forEach(j => { j.hidden = AUTO_CAT !== "All" && j.dataset.cat !== AUTO_CAT; });
    const sec = root.querySelector(".r4-badsec"), g = sec && sec.querySelector(".r4-jobs"); if (g) sec.hidden = ![...g.children].some(j => !j.hidden);   // 12-19 wave 2: no empty "Need a look"
  }));
}

/* ================= Activity log ================= */
/* 12-19 wave 2 (SIMAS "too many sections"): one row of group chips with counts, a range select and a search box; rows = time, who, what, link.
   Groups: Replies = emails to and from leads (threads in + out) and lead edits (pipeline, lead_flags) · Videos = free samples sent, video promises kept,
   video-lane AI jobs · Internal work = AI hand-offs, other AI jobs, to-do edits · New idea = new cards on the To-dos board (tasks, source board / call)
   · Money = payments, payment and order edits · Clients = client promises kept or missed, client edits. ?p=activity&g=<group> opens one group. */
const RANGES = { "24h": [1, "Last 24 h"], "7d": [7, "Last 7 days"], "30d": [30, "Last 30 days"] };
const GROUPS = { replies: "Replies", videos: "Videos", internal: "Internal work", idea: "New idea", money: "Money", clients: "Clients" };
let ACT_RANGE = "7d", ACT_G = "all", ACT_Q = "";
async function loadActivity(A) {
  const g0 = new URLSearchParams(location.search).get("g"); if (g0 && GROUPS[g0]) ACT_G = g0;
  const since = new Date(Date.now() - RANGES[ACT_RANGE][0] * DAY).toISOString();
  const [thr, hand, pay, del, obd, obm, jobs, aud, ideas] = await Promise.all([
    A.all("threads", "lead_email,at,inbox,subject,direction", q => q.in("direction", ["in", "out"]).gte("at", since)),
    A.all("ai_handoffs", "id,from_side,to_side,title,status,claimed_by,created_at,done_at,updated_at,link", q => q.gte("updated_at", since)),
    A.all("payments", "id,payer_name,email,amount,currency,package,paid_at,refunded", q => q.gte("paid_at", since)),
    A.all("pipeline", "email,name,delivered_at,owner", q => q.gte("delivered_at", since)),
    A.all("obligations", "id,kind,title,done_at,owner,clients(name)", q => q.eq("status", "done").gte("done_at", since)),
    A.all("obligations", "id,kind,title,due_at,owner,clients(name)", q => q.eq("status", "missed").gte("due_at", since)),
    A.all("ai_jobs", "id,side,lane,title,status,updated_at,last_line", q => q.in("status", ["done", "failed"]).gte("updated_at", since)),
    A.all("audit_log", "id,at,table_name,row_key,op,actor,source,changed", q => q.eq("source", "page").gte("at", since).in("table_name", ["clients", "orders", "payments", "obligations", "tasks", "todo_cards", "pipeline", "lead_flags"])).catch(() => []),
    A.all("tasks", "id,title,owner,source,created_by,created_at,lead_email", q => q.in("source", ["board", "call"]).gte("created_at", since)).catch(() => []),
  ]);
  const ev = [], N = NAMES(), nm = e => N[String(e || "").toLowerCase()] || e || "a lead";
  const inboxOwner = R() && R().ownerOfInbox, sideOf = ib => (inboxOwner && inboxOwner(ib)) || "Team inbox";   /* r11 #7: the same inbox owner rule as Inbox and Contacts (crm.js ownerOfInbox) */
  const subj = s => s ? ` (“${cut(String(s).replace(/^\s*re:\s*/i, ""), 60)}”)` : "";
  const lead = e => e ? { email: e } : null, pg = (p, l, x = "") => ({ p, l, x });
  thr.forEach(t => { if (t.direction === "in") ev.push({ g: "replies", at: t.at, who: firstName(nm(t.lead_email)), txt: `Replied${subj(t.subject)}`, ln: lead(t.lead_email) });
    else ev.push({ g: "replies", at: t.at, who: sideOf(t.inbox), txt: `${/^\s*re:/i.test(t.subject || "") ? "Replied to" : "Emailed"} ${firstName(nm(t.lead_email))}${subj(t.subject)}`, ln: lead(t.lead_email) }); });
  hand.forEach(h => { const from = h.from_side === "simas" || h.from_side === "benas" ? `${SIDE[h.from_side]}'s AI` : "A founder", u = safe(h.link), ln = u ? { url: u } : pg("ai", "AI work");
    if (ms(h.created_at) >= ms(since)) ev.push({ g: "internal", at: h.created_at, who: from, txt: `${h.from_side === h.to_side ? "Made itself a task" : `Asked ${SIDE[h.to_side] || "the other"}'s AI`}: ${cut(plain(h.title), 110) || "a task"}`, ln });
    if (h.done_at && ms(h.done_at) >= ms(since)) ev.push({ g: "internal", at: h.done_at, who: h.claimed_by ? byId(h.claimed_by) : "An AI", txt: `Finished: ${cut(plain(h.title), 110) || "a task"}`, ln, cls: "g" }); });
  pay.forEach(p => ev.push({ g: "money", at: p.paid_at, who: p.payer_name || firstName(nm(p.email)) || "A client", txt: `${p.refunded ? "Was refunded" : "Paid"} ${money(p)}${p.package ? ` (${p.package})` : ""}${/^manual_/.test(p.id) ? " · added by hand" : ""}`, ln: pg("money", "Money", "s=paid"), cls: p.refunded ? "r" : "g" }));
  del.forEach(p => ev.push({ g: "videos", at: p.delivered_at, who: p.owner || "—", txt: `Free sample sent to ${p.name || p.email}`, ln: lead(p.email) }));
  const cl = o => o.clients && o.clients.name ? o.clients.name + ": " : "";
  const OWN = { simas: "Simas", benas: "Benas", "simas-ai": "Simas's AI", "benas-ai": "Benas's AI", video: "Video tab" }, own = o => OWN[o.owner] || o.owner || "—";
  obd.forEach(o => ev.push({ g: o.kind === "video" ? "videos" : "clients", at: o.done_at, who: own(o), txt: `${o.kind === "video" ? "Video delivered" : "Promise kept"} · ${cl(o)}${plain(o.title)}`, ln: pg("obligations", "Obligations"), cls: "g" }));
  obm.forEach(o => ev.push({ g: o.kind === "video" ? "videos" : "clients", at: o.due_at, who: own(o), txt: `Promise missed · ${cl(o)}${plain(o.title)}`, ln: pg("obligations", "Obligations"), cls: "r" }));
  ideas.forEach(t => ev.push({ g: "idea", at: t.created_at, who: t.created_by || t.owner || "—", txt: `${t.source === "call" ? "From a call" : "Added to the board"}: ${cut(plain(t.title), 110)}${t.owner && t.owner !== t.created_by ? ` · for ${t.owner}` : ""}`, ln: pg("todos", "To-dos") }));
  /* founder edits made in the CRM (audit_log, source = page): one sentence each. New to-dos come from tasks above, so their inserts are skipped here. */
  const ch = a => a.changed || {}, nw = (a, k) => { const v = ch(a)[k]; return Array.isArray(v) ? v[1] : v; }, keys = a => Object.keys(ch(a)).filter(k => !/^(updated_at|pos|id|created_at)$/.test(k));
  const ED = {
    clients: ["clients", a => a.op === "insert" ? `Added client ${nw(a, "name") || ""}` : "archived_at" in ch(a) ? `${nw(a, "archived_at") ? "Archived" : "Restored"} client ${((R() && R().raw && R().raw.clients) || []).find(c => c.id === a.row_key)?.name || ""}` : `Edited a client (${keys(a).join(", ").replace(/_/g, " ")})`, () => pg("clientlist", "Clients")],
    orders: ["money", a => a.op === "insert" ? `Added an order (${nw(a, "kind") || ""}${nw(a, "shorts_bought") ? ", " + nw(a, "shorts_bought") + " videos" : ""})` : "status" in ch(a) ? `Set an order to ${nw(a, "status")}` : `Edited an order (${keys(a).join(", ").replace(/_/g, " ")})`, () => pg("clientlist", "Clients", "s=deliver")],
    payments: ["money", a => a.op === "insert" ? `Added a payment of ${money({ amount: nw(a, "amount"), currency: nw(a, "currency") })} from ${nw(a, "payer_name") || "a client"}` : "voided_at" in ch(a) ? `${nw(a, "voided_at") ? "Voided" : "Restored"} a payment` : "Edited a payment note", () => pg("money", "Money", "s=paid")],
    obligations: ["clients", a => "status" in ch(a) ? `Marked “${cut(nw(a, "title") || "an obligation", 60)}” ${nw(a, "status")}` : a.op === "insert" ? "Added an obligation" : "Added a note to an obligation", () => pg("obligations", "Obligations")],
    tasks: ["internal", a => a.op === "insert" ? "" : "status" in ch(a) ? `${({ done: "Finished", dropped: "Removed", todo: "Reopened", doing: "Started", waiting: "Parked" })[nw(a, "status")] || "Moved"} a to-do` : "Edited a to-do", () => pg("todos", "To-dos")],
    todo_cards: ["internal", a => a.op === "insert" ? "" : "Edited a board card", () => pg("todos", "To-dos")],
    pipeline: ["replies", a => a.op === "insert" ? `Added lead ${nw(a, "name") || a.row_key}` : "fu_stage" in ch(a) ? `Set ${firstName(nm(a.row_key))}'s follow-up stage to ${String(nw(a, "fu_stage") || "none").replace(/_/g, " ")}` : `Edited lead ${firstName(nm(a.row_key))}`, a => lead(a.row_key)],
    lead_flags: ["replies", a => "lost_reason" in ch(a) ? (nw(a, "lost_reason") ? `Marked ${firstName(nm(a.row_key))} lost (${String(nw(a, "lost_reason")).replace(/_/g, " ")})` : `Marked ${firstName(nm(a.row_key))} not lost`) : `Wrote a note on ${firstName(nm(a.row_key))}`, a => lead(a.row_key)],
  };
  (aud || []).forEach(a => { const f = ED[a.table_name]; if (!f) return; const txt = f[1](a); if (!txt) return;
    ev.push({ g: f[0], at: a.at, who: String(a.actor || "A founder").split(/\s+/)[0], txt, ln: f[2](a) }); });
  jobs.forEach(j => ev.push({ g: j.lane === "video" ? "videos" : "internal", at: j.updated_at, who: aiName(j.side, j.lane), txt: `${j.status === "failed" ? "Could not finish" : "Finished"}: ${cut(plain(j.title), 110) || "a job"}`, ln: pg("ai", "AI work"), cls: j.status === "failed" ? "r" : "" }));
  const now = Date.now(), key = x => Math.min(ms(x.at), now);   // 12-19 r7 #42: some writers stamp done_at as the end of the day; never sort or show a future time
  return { ev: ev.filter(x => x.at).sort((a, b) => key(b) - key(a)), since, at: new Date().toISOString() };
}
const actMatch = q => x => !q || (x.who + " " + x.txt).toLowerCase().includes(q);
const actLink = l => !l ? "" : l.email ? `<button type="button" class="w2a-lk" data-act="lead" data-email="${esc(l.email)}">Open lead</button>`
  : l.url ? `<a class="w2a-lk" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">Open</a>` : go(l.p, esc(l.l), l.x, "w2a-lk");
const actRow = x => `<li class="w2a-row${x.cls === "r" ? " w2a-bad" : ""}">${ms(x.at) > Date.now() + 6e4 ? `<span class="w2a-t" title="Exact time not recorded">—</span>` : `<time class="w2a-t" datetime="${esc(x.at)}">${esc(hm(x.at))}</time>`}<b class="w2a-who">${esc(cut(x.who, 28))}</b><span class="w2a-what">${x.cls === "r" ? '<i class="w2a-dot" aria-hidden="true"></i>' : ""}${esc(cut(x.txt, 150))}</span><span class="w2a-go">${actLink(x.ln)}</span></li>`;
function actChips(d) {
  const L = d.ev.filter(actMatch(ACT_Q.toLowerCase())), n = g => g === "all" ? L.length : L.filter(x => x.g === g).length;
  return ["all"].concat(Object.keys(GROUPS)).map(g => `<button type="button" class="hb-fchip" data-hb-g="${g}" aria-pressed="${g === ACT_G}">${esc(g === "all" ? "All" : GROUPS[g])} <small>${n(g)}</small></button>`).join("");
}
function actList(d) {
  const L = d.ev.filter(x => ACT_G === "all" || x.g === ACT_G).filter(actMatch(ACT_Q.toLowerCase()));
  let day = "";
  return L.length ? `<ol class="w2a-list">${L.slice(0, 400).map(x => { const dd = vDate(x.at), head = dd !== day ? `<li class="w2a-day">${esc(dd === today() ? "Today" : new Date(x.at).toLocaleDateString("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }))}</li>` : ""; day = dd; return head + actRow(x); }).join("")}</ol>${L.length > 400 ? `<p class="hb-foot">Showing the newest 400 of ${L.length}. Pick a group or search to see older ones.</p>` : ""}`
    : empty(ACT_G === "idea" && !ACT_Q ? "No new cards on the To-dos board in this range." : "Nothing in this range.");
}
function viewActivity(d) {
  return `<div class="ds-page r4-pg hb-wrap w2a">
    <div class="hb-fchips w2a-chips" role="group" aria-label="Show">${actChips(d)}</div>
    <div class="w2a-tools">
      <label class="hb-find ds-field">${hI("search")}<span class="sr">Search the log</span><input type="search" id="hb-act-q" placeholder="Search: a name, an email, a word" value="${esc(ACT_Q)}" autocomplete="off" spellcheck="false"></label>
      <label class="w2a-range"><span class="sr">Time range</span><select id="w2a-range">${Object.keys(RANGES).map(r => `<option value="${r}"${r === ACT_RANGE ? " selected" : ""}>${RANGES[r][1]}</option>`).join("")}</select></label>
    </div>
    <section class="ds-card" id="hb-act-list">${actList(d)}</section>
  </div>`;
}
function wireActivity(A) {
  const root = A.el, d = CUR.activity, list = () => root.querySelector("#hb-act-list"), chips = root.querySelector(".w2a-chips");
  const redraw = counts => { const l = list(); if (!l || !l.isConnected) return; l.innerHTML = actList(d); if (counts && chips) chips.innerHTML = actChips(d); };
  if (chips) chips.addEventListener("click", e => { const b = e.target.closest("[data-hb-g]"); if (!b) return; ACT_G = b.dataset.hbG; chips.querySelectorAll("[data-hb-g]").forEach(x => x.setAttribute("aria-pressed", x === b ? "true" : "false")); redraw(false); });
  const sel = root.querySelector("#w2a-range");
  if (sel) sel.addEventListener("change", () => { ACT_RANGE = sel.value; window.BEJU_CRM_PAGE && window.BEJU_CRM_PAGE("activity"); });
  const inp = root.querySelector("#hb-act-q"); let t = 0;
  if (inp) inp.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { ACT_Q = inp.value.trim(); redraw(true); }, 150); });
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
  /* r11 #2: ?k=video (Today's Videos due card) shows video obligations only, rows and headline counts alike */
  const vOnly = new URLSearchParams(location.search).get("k") === "video", open = vOnly ? d.open.filter(o => o.kind === "video") : d.open, recent = vOnly ? d.recent.filter(o => o.kind === "video") : d.recent;
  const now = Date.now(), endT = +vStart(addD(today(), 1)), end7 = now + 7 * DAY;
  const g = { "Late or missed": [], "Due today": [], "Next 7 days": [], "Later": [], "No date": [] };
  const late = o => o.due_at && ms(o.due_at) < now;
  open.forEach(o => { const t = ms(o.due_at); (o.status === "missed" || late(o) ? g["Late or missed"] : !o.due_at ? g["No date"] : t < endT ? g["Due today"] : t < end7 ? g["Next 7 days"] : g["Later"]).push(o); });
  /* 12-22: Shorts of a plan without daily dates = one line per client, not one line per Short */
  const nd = new Map(), one = []; g["No date"].forEach(o => o.kind !== "video" ? one.push(o) : (nd.get((o.clients || {}).name) || nd.set((o.clients || {}).name, []).get((o.clients || {}).name)).push(o));
  g["No date"] = [...nd.values()].map(L => L.length < 4 ? L : [{ ...L[0], title: `${L.length} Shorts still to make, no daily deadline` }]).flat().concat(one);
  /* 12-19 round 3: plain words for kind and owner; one row = when, client, what, who */
  const KIND = { posting_day: "Post day", video: "Video due", renewal: "Renewal", report: "Report", promise: "Promise", onboarding: "Onboarding", posting_setup: "Posting setup" };
  const WHO = { simas: "Simas", benas: "Benas", "simas-ai": "Simas's Claude", "benas-ai": "Benas's Claude", video: "Video tab" };
  const KI = { posting_day: ["send", "pink"], video: ["video", "orange"], renewal: ["renew", "watch"], report: ["chart", "info"], promise: ["flag", "money"], onboarding: ["user", "teal"], posting_setup: ["link", "accent"] };
  const row = o => { const k = KI[o.kind] || ["flag", "neutral"], bad = o.status === "missed" || late(o);
    return `<li><div class="ds-row is-4"><i class="ds-ico" data-tone="${k[1]}" title="${esc(KIND[o.kind] || String(o.kind || "").replace(/_/g, " "))}">${hI(k[0])}</i><span class="ds-row-main"><span class="ds-row-t">${esc(o.clients && o.clients.name || "—")} · ${esc(plain(o.title))}</span><span class="ds-row-s">${esc(KIND[o.kind] || String(o.kind || "").replace(/_/g, " "))} · ${esc(WHO[o.owner] || o.owner || "—")}</span></span>
      <span class="r4-kc">${o.due_at ? esc(when(o.due_at)) : "no date"}</span><span class="ds-row-end">${o.status === "missed" ? hPill("Missed", "risk") : late(o) ? hPill(`Late ${hrs((now - ms(o.due_at)) / 36e5)}`, "risk") : ""}</span></div></li>`; };
  const tone = { "Late or missed": "risk", "Due today": "watch", "Next 7 days": "info", "Later": "neutral", "No date": "neutral" };
  const ico = { "Late or missed": "alert", "Due today": "clock", "Next 7 days": "calendar", "Later": "calendar", "No date": "flag" };
  return `<div class="ds-page r4-pg hb-wrap">
    <div class="ds-hrow" data-stagger>
      ${hHl({ icon: "alert", tone: g["Late or missed"].length ? "risk" : "ok", key: "ob.late", label: "Late or missed", text: nf.format(g["Late or missed"].length) })}
      ${hHl({ icon: "clock", tone: "watch", key: "ob.today", label: "Due today", text: nf.format(g["Due today"].length) })}
      ${hHl({ icon: "calendar", tone: "info", key: "ob.week", label: "Next 7 days", text: nf.format(g["Next 7 days"].length), sub: `+${nf.format(g["Later"].length + g["No date"].length)} later` })}
      ${hHl({ icon: "check", tone: "ok", key: "ob.done", label: "Done, 7 days", text: nf.format(recent.length) })}
    </div>
    ${vOnly ? `<p class="r4-kc hb-vonly">Videos only. <a href="?p=obligations" data-hb-p="obligations" data-hb-x="k=">Show every obligation</a></p>` : ""}
    ${Object.entries(g).filter(([, v]) => v.length).map(([k, v], i) => hCard(`${esc(k)} <span class="ds-count">${v.length}</span>`, k === "Later" || k === "No date" ? `<details class="r4-fold"><summary>Show ${v.length}</summary><ul class="ds-list">${v.map(row).join("")}</ul></details>` : `<ul class="ds-list">${v.map(row).join("")}</ul>`, i === 0 ? hInfo(["An obligation is a promise to a client with a date: a posting day, a video due, a renewal, a report. It closes when it is done, with proof.", `From the obligations table. Read-only. Read ${esc(ago(d.at))}.`]) : "", ico[k], tone[k])).join("") || hCard("Open", `<div class="ds-empty"><i class="ds-ico lg" data-tone="ok">${hI("check")}</i><b>${vOnly ? "No open video obligations" : "No open obligations"}</b></div>`, "", "check", "ok")}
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
  const d = x && x.data; if (!d || !d.db) return hCard("Supabase storage", `<div class="ds-empty"><b>Storage not measured yet</b></div>`, "", "chart", "teal");
  const meter = (label, used, cap) => { const pc = Math.min(100, 100 * used / cap), left = Math.max(0, cap - used);
    return `<div class="hb-stom"><div class="hb-stoh"><div><small>${esc(label)}</small><b>${mb(used)}</b> of ${mb(cap)}</div><div class="hb-stor"><b class="${pc >= 80 ? "hb-red" : ""}">${Math.round(pc)}%</b><small>${mb(left)} left</small></div></div>
    <svg class="hb-stob" viewBox="0 0 100 6" preserveAspectRatio="none" role="img" aria-label="${esc(label)}: ${Math.round(pc)}% used"><rect x="0" y="0" width="100" height="6" class="hb-st free"></rect><rect x="0" y="0" width="${pc.toFixed(2)}" height="6" class="hb-st ${pc >= 80 ? "red" : "s0"}"></rect></svg></div>`; };
  return hCard("Supabase storage", `<div class="hb-sto">${meter("Database", d.db, PLAN.db)}${meter("Files", d.files, PLAN.files)}
    <details class="r4-fold"><summary>What uses the space</summary><table class="r4-tbl"><thead><tr><th>Part</th><th>Size</th><th>Share</th></tr></thead><tbody>${(d.modules || []).map(m => `<tr><td>${esc(m.name)}</td><td>${mb(m.bytes)}</td><td>${Math.round(100 * m.bytes / (d.db || 1))}%</td></tr>`).join("")}</tbody></table></details></div>`,
    hInfo([`${PLAN.name} plan limits. ${nf.format(d.files_n || 0)} files. Server disk: ${mb(d.disk_used)} of ${mb(d.disk_total)}.`, `Measured ${esc(ago(x.updated_at))}, refreshed every hour.`]), "chart", "teal");
}
function viewIntegrations(d) {   // 12-19 wave 2 SIMAS: storage first; one simple list (name, OK / broken, last run, one line); broken first, working folded
  const now = Date.now();
  const stale = r => r.max_age_min && now - ms(r.ran_at) > r.max_age_min * 6e4;
  const st = r => r.ok === false ? hPill("Broken", "risk") : stale(r) ? hPill("Late", "watch") : hPill("OK", "ok");
  const nm = r => { const h = /^hb:([a-z]+):(.+)$/.exec(r.name); const t = (h ? h[2] : r.name).replace(/[_-]+/g, " "); return (h ? `${SIDE[h[1]] || h[1]}'s heartbeat: ` : "") + t.charAt(0).toUpperCase() + t.slice(1); };
  const svc = r => (SVC.find(x => x[1].test(r.name)) || ["CRM jobs"])[0];
  const row = r => { const tl = /^hb:/.test(r.name) ? "" : toolOf(r.name); return `<li><div class="ds-row is-4">${tl ? `<i class="ds-ico is-plain r4-tool">${hL(tl, 22)}</i>` : `<i class="ds-ico" data-tone="${/^hb:/.test(r.name) ? "money" : "neutral"}">${hI(/^hb:/.test(r.name) ? "heart" : "bolt")}</i>`}<span class="ds-row-main"><span class="ds-row-t" title="${esc(r.name)}">${esc(nm(r))}</span><span class="ds-row-s">${esc(cut(r.detail && !/^\s*[{[]/.test(r.detail) ? r.detail : svc(r), 80))}</span></span><span class="r4-kc ds-hide-phone">${esc(ago(r.ran_at))}</span><span class="ds-row-end">${st(r)}</span></div></li>`; };
  const byName = (a, b) => nm(a).localeCompare(nm(b));
  const bad = d.rows.filter(r => r.ok === false || stale(r)).sort(byName), fine = d.rows.filter(r => !(r.ok === false || stale(r))).sort(byName);
  const brk = d.rows.filter(r => r.ok === false).length, tools = [...new Set(d.rows.map(r => /^hb:/.test(r.name) ? "" : toolOf(r.name)).filter(Boolean))];
  return `<div class="ds-page r4-pg hb-wrap">
    <div class="ds-hrow" data-stagger>
      ${hHl({ icon: "x", tone: brk ? "risk" : "ok", key: "int.broken", label: "Broken", text: nf.format(brk), sub: brk ? "last run failed" : "none" })}
      ${hHl({ icon: "clock", tone: bad.length - brk ? "watch" : "ok", key: "int.late", label: "Late", text: nf.format(bad.length - brk), sub: "no run in time" })}
      ${hHl({ icon: "check", tone: "ok", key: "int.ok", label: "Working", text: nf.format(fine.length), sub: `<span class="ds-logos">${tools.map(t => hL(t, 14)).join("")}</span>` })}
      ${hHl({ icon: "chart", tone: "teal", key: "int.db", label: "Database used", text: d.sto && d.sto.data && d.sto.data.db ? Math.round(100 * d.sto.data.db / PLAN.db) + "%" : "—", sub: `of ${mb(PLAN.db)}` })}
    </div>
    ${hCard(`Syncs <span class="ds-count">${d.rows.length}</span>`, `${bad.length ? `<ul class="ds-list">${bad.map(row).join("")}</ul>` : `<div class="ds-empty"><i class="ds-ico lg" data-tone="ok">${hI("check")}</i><b>All ${nf.format(fine.length)} syncs work</b></div>`}
      ${fine.length ? `<details class="r4-fold"><summary>${nf.format(fine.length)} working</summary><ul class="ds-list">${fine.map(row).join("")}</ul></details>` : ""}`, hInfo(["Each sync writes its own row in sync_status when it runs.", `Late = no run within its expected time. Read ${esc(ago(d.at))}.`]), "link", "accent")}
    ${storageCard(d.sto)}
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
P.overview = page("overview", "Overview", ["Over<em class=\"sf\">view</em>", "The business today: money, leads, samples, replies, what our Claudes did and what is due."], loadOverview, viewOverview, wireOverview, "Payments, leads, replies, AI jobs");
P.supervisor = page("supervisor", "Supervisor", ["Super<em class=\"sf\">visor</em>", "What is each AI doing, and what does it need from you?"], loadSupervisor, viewSupervisor, null, "AI reports");
P.automations = page("automations", "Automations", ["Auto<em class=\"sf\">mations</em>", "Failed or late first."], loadAutomations, viewAutomations, wireAutomations, "job_runs + Supabase cron");
P.activity = page("activity", "Activity log", ["Activity <em class=\"sf\">log</em>", "What happened, and who did it? Newest first."], loadActivity, viewActivity, wireActivity, "Replies, tasks, edit log");
P.obligations = page("obligations", "Obligations", ["Obli<em class=\"sf\">gations</em>", "Everything we owe a client, with a date. Late first."], loadObligations, viewObligations, null, "obligations");
P.integrations = page("integrations", "Integrations", ["Inte<em class=\"sf\">grations</em>", "Storage, and whether each sync works."], loadIntegrations, viewIntegrations, null, "sync_status");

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
    const d30 = new Date(now - 30 * DAY).toISOString();
    const [enq, obl, blk, fj, live, jr, cron, oblM] = await Promise.all([
      sb.from("reply_events").select("msg_id", head).eq("actionable", true).is("first_response_at", null).gte("received_at", d2),
      sb.from("obligations").select("id", head).eq("status", "open").lt("due_at", endT),
      sb.from("ai_handoffs").select("id", head).eq("status", "blocked"),
      sb.from("ai_jobs").select("id", head).eq("status", "failed").gte("updated_at", d1),
      sb.from("ai_jobs").select("id", head).eq("status", "running").or(`updated_at.gte.${q2h},seen_at.gte.${q2h}`),
      sb.from("job_runs").select("id", head).eq("ok", false).gte("started_at", d1),
      sb.rpc("admin_cron_stats"),
      sb.from("obligations").select("id", head).eq("status", "missed").gte("due_at", d30),   // 12-20 r10 #13: missed in 30 d, as the page's "Late or missed"
    ]);
    if (!enq.error) setBadge("sn-enq-n", enq.count, `Contacts · ${enq.count || 0} human replies not answered (48 h)`);
    if (!obl.error && !oblM.error) { const n = (obl.count || 0) + (oblM.count || 0); setBadge("sn-obl-n", n, `Obligations · ${n} due today, late or missed`); }
    if (!blk.error && !fj.error) supBadge(blk.count || 0, fj.count || 0);
    if (!jr.error && !cron.error) { const f = (jr.count || 0) + (cron.data || []).reduce((a, c) => a + (c.runs_24h - c.ok_24h), 0); setBadge("sn-auto-n", f, `Automations · ${f} failed runs (24 h)`); }
    const dot = document.getElementById("sn-live"); if (dot && !live.error) { dot.classList.toggle("on", live.count > 0); liveTag(live.count > 0); const a = dot.closest("a"); if (a) a.dataset.tip = (live.count > 0 ? `Supervisor · ${live.count} agent job${live.count > 1 ? "s" : ""} working` : "Supervisor · no agent working now") + (SUP_TIP ? ` · ${SUP_TIP}` : ""); }
  } catch (e) { /* badges are extra: never break the page */ } finally { BUSY = false; }
}
/* 12-19 r7 #6: the Supervisor badge says what it counts; the "Live" tag shows only while an AI job is running (same freshness rule as the page) */
let SUP_TIP = "";
function supBadge(blk, fail) { SUP_TIP = blk + fail ? `${blk + fail} alerts: ${blk} stuck hand-off${blk === 1 ? "" : "s"}, ${fail} AI job${fail === 1 ? "" : "s"} failed (24 h)` : ""; setBadge("sn-sup-n", blk + fail, `Supervisor${SUP_TIP ? " · " + SUP_TIP : ""}`); }
function liveTag(on) { const t = document.querySelector(".hb-livetag"); if (t) t.hidden = !on; }
liveTag(false);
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
    sb.from("clients").select("id,name,show,emails").order("name").limit(1000),   // 12-22: found by name or by any of their emails (a list column, so matched here)
    sb.from("tasks").select("id,title,owner,status").ilike("title", p).in("source", FSRC).or(`status.in.(todo,doing,waiting,fixing),and(status.eq.done,done_at.gte.${new Date(Date.now() - 30 * DAY).toISOString()})`).order("created_at", { ascending: false }).limit(6),
    sb.from("threads").select("lead_email,subject,at").ilike("subject", p).order("at", { ascending: false }).limit(5),
    sb.from("threads").select("lead_email,subject,at").ilike("lead_email", p).order("at", { ascending: false }).limit(5),
  ]);
  if (seq !== PAL.seq) return;
  const items = [];
  (cl.data || []).filter(c => [c.name, ...(c.emails || [])].some(v => String(v || "").toLowerCase().includes(q))).slice(0, 5).forEach(c => items.push({ g: "Clients", label: c.name, hint: c.show || "client board", icon: "film", run: () => window.BEJU_CRM_PAGE && window.BEJU_CRM_PAGE("clients", { c: c.id }) }));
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
