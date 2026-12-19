/* BEJÚ founder CRM, redesign round 2 (SIMAS 12-19, the "Halden Build" reel, docs/CRM-GLOSSARY.md).
   The business screens. Each answers one question (its page subtitle):
     ?p=overview            Today       what needs doing now
     ?p=jobs                Jobs        where every job is, by stage (New lead → … → Renewal due)
     ?p=job&id=…            a job       one lead / order / renewal, with its emails, stage log and payments
     ?p=clientlist          Clients     who we work for, and who needs something
     ?p=client&c=<uuid>     a client    obligations, orders, deliveries, payments, emails
     ?p=money               Money       what came in, what is unpaid, MRR against $10k a month
     ?p=calendar            Calendar    calls, posting slots and delivery dates, next 14 days
   ONE snapshot (snap) is read once a minute and ONE function (BEJU_METRICS.ops in metrics.js) turns it into every number, so the same
   number is the same everywhere. Each number carries data-m="key"; tests/crm-numbers.check.cjs fails if two screens disagree.
   READ-ONLY: nothing here writes or sends. No inline styles (CSP): bar widths are hb-wNN classes. Loads after hub.js, before side.js. */
(() => {
"use strict";
const CFG = window.BEJU_CRM || {}, TZ = CFG.timezone || "Europe/Vilnius", GOAL = +CFG.monthlyGoal || 10000, DAY = 864e5;
const M = () => window.BEJU_METRICS;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ms = t => t ? +new Date(t) : 0;
const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const usd = v => "$" + nf.format(Math.round(+v || 0));
const lc = s => String(s || "").trim().toLowerCase();
const hrs = h => h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} d`;
const age = t => t ? hrs(Math.abs(Date.now() - t) / 36e5) : "";
const ago = t => { if (!t) return "never"; const h = (Date.now() - ms(t)) / 36e5; return h < 0 ? "in " + hrs(-h) : h < 0.02 ? "just now" : hrs(h) + " ago"; };
const vDate = t => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
const hm = t => t ? new Date(t).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }) : "";
const dmy = t => t ? new Date(t).toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "short" }) : "—";
const dayName = t => new Date(t).toLocaleDateString("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
const cut = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const safe = u => /^https:\/\//i.test(u || "") ? u : "";
const must = r => { if (r.error) throw r.error; return r.data; };
const w5 = p => "hb-w" + Math.max(0, Math.min(100, Math.round((+p || 0) / 5) * 5));
const initials = s => { const w = String(s || "?").replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/); return ((w[0] || "?")[0] + ((w[1] || w[0] || "")[w[1] ? 0 : 1] || "")).toUpperCase(); };
function vStart(ymd) {   // the UTC instant of Vilnius midnight on ymd
  const g = new Date(ymd + "T00:00:00Z"), p = {};
  new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(g).forEach(x => p[x.type] = x.value);
  return +g - (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - +g);
}
const addD = (ymd, n) => new Date(Date.parse(ymd + "T12:00:00Z") + n * DAY).toISOString().slice(0, 10);

/* ---------- small view pieces (the reel's parts: tinted icon circle, big number, tiny caption; outline "Open"; black pill) ---------- */
const ic = (n, cls = "") => `<svg class="ic${cls ? " " + cls : ""}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const go = (p, label, extra = "", cls = "rl-open") => `<a class="${cls}" href="?p=${esc(p)}${extra ? "&amp;" + esc(extra) : ""}" data-hb-p="${esc(p)}"${extra ? ` data-hb-x="${esc(extra)}"` : ""}>${label}</a>`;
const pill = (href, label, icon, ext) => `<a class="rl-pill" href="${esc(href)}"${ext ? ' target="_blank" rel="noopener noreferrer"' : ""}>${icon ? ic(icon) : ""}${esc(label)}</a>`;
const pillGo = (p, label, icon, extra = "") => `<a class="rl-pill" href="?p=${esc(p)}${extra ? "&amp;" + esc(extra) : ""}" data-hb-p="${esc(p)}"${extra ? ` data-hb-x="${esc(extra)}"` : ""}>${icon ? ic(icon) : ""}${esc(label)}</a>`;
const num = (key, text) => `<b class="rl-kv" data-m="${esc(key)}">${text}</b>`;
const kpi = (icon, tone, key, text, cap, opt = {}) => `<${opt.href ? `a href="${esc(opt.href)}" data-hb-p="${esc(opt.p)}"${opt.x ? ` data-hb-x="${esc(opt.x)}"` : ""}` : "div"} class="rl-kpi${opt.cls ? " " + opt.cls : ""}"><span class="rl-ico t-${tone}">${ic(icon)}</span>${num(key, text)}<small class="rl-kc">${cap}</small>${opt.bar != null ? `<span class="rl-bar"><i class="${w5(opt.bar)}"></i></span>` : ""}</${opt.href ? "a" : "div"}>`;
const kpiLink = (p, x = "") => ({ href: `?p=${p}${x ? "&" + x : ""}`, p, x });
const card = (title, body, right = "", cls = "") => `<section class="rl-card${cls ? " " + cls : ""}"><header class="rl-ch"><h2>${title}</h2>${right}</header>${body}</section>`;
const empty = t => `<p class="rl-empty">${esc(t)}</p>`;
const chip = (t, c = "") => `<span class="rl-chip${c ? " " + c : ""}">${esc(t)}</span>`;
const back = (p, label) => `<a class="rl-back" href="?p=${esc(p)}" data-hb-p="${esc(p)}">${ic("back")}${esc(label)}</a>`;
const STAGE_ICON = { new: ["mail", "blue"], replied: ["reply", "violet"], sample: ["video", "orange"], offer: ["send", "amber"], paid: ["cash", "green"], production: ["film", "teal"], delivered: ["check", "green"], renewal: ["refresh", "red"] };

/* ---------- ONE snapshot for every business screen (60 s) ---------- */
let SNAP = null, SNAP_AT = 0, SNAP_P = null;
const repliesReady = () => { const r = window.BEJU_CRM_REPLIES; return r && r.d && Array.isArray(r.d.replyWaitAll) ? r : null; };
const waitReplies = () => repliesReady() ? Promise.resolve() : new Promise(res => { const f = () => { if (repliesReady()) { removeEventListener("beju-crm:data", f); res(); } }; addEventListener("beju-crm:data", f); setTimeout(() => { removeEventListener("beju-crm:data", f); res(); }, 9000); });
async function readSnap(A) {
  const sb = A.sb(), now = Date.now(), d30 = new Date(now - 30 * DAY).toISOString(), from = new Date(vStart(vDate(now)) - DAY).toISOString();
  const [clients, orders, payments, retainers, scopes, oblOpen, oblRecent, calls, leadStage, pipeline, approvals, drafts] = await Promise.all([
    A.all("clients", "id,name,emails,show,drive_folder"),
    A.all("order_progress", "id,client_id,client,kind,status,bought,delivered,left_to_deliver,opened_at,period_end,last_delivery_at,expected_by_now,folder", q => q.neq("status", "legacy")),
    A.all("payments", "id,client_id,email,payer_name,amount,currency,package,paid_at,refunded"),
    A.all("retainers", "id,email,name,amount,currency,interval,status,started_at,current_period_end,cancel_at_period_end,invoices_paid"),
    A.all("scopes", "slug,client,email,offer,amount,currency,monthly,sent_at,paid_at,status,url"),
    A.all("obligations", "id,client_id,kind,title,due_at,owner,status,done_at,note", q => q.eq("status", "open")),
    A.all("obligations", "id,client_id,kind,title,due_at,owner,status,done_at,note", q => q.in("status", ["done", "missed"]).gte("updated_at", d30)),
    A.all("calls", "uid,name,email,title,start_at,end_at,status,meet_url", q => q.gte("start_at", from)),
    A.all("lead_stage", "email,name,owner,stage,stage_since,last_contact_at", q => q.in("stage", ["replied", "engaged", "proposal", "committed"])),
    A.all("pipeline", "email,name,show,owner,status,yes_at,delivered_at,stage_changed_at,updated_at,drive_link"),
    A.all("approvals", "*", q => q.in("status", ["pending", "held"])).catch(() => null),
    A.all("drafts_waiting", "*").catch(() => null),
  ]);
  await waitReplies();
  const R = repliesReady(), AP = window.BEJU_APPROVALS;
  const goes = approvals && AP ? AP.queue({ approvals, drafts, pipeline: (R && R.raw && R.raw.pipeline) || [] }).items.filter(x => x.status !== "held") : null;
  return { clients, orders, payments, retainers, scopes, obligations: oblOpen.concat(oblRecent), calls, leadStage, pipeline, goes,
    replies: R ? R.d.replyWaitAll.map(x => ({ email: x.email, name: x.name, due: x.due, detail: x.detail, owner: x.owner })) : null, at: now };
}
function snap(A, fresh) {
  if (!fresh && SNAP && Date.now() - SNAP_AT < 60000) return Promise.resolve(SNAP);
  if (SNAP_P) return SNAP_P;
  SNAP_P = readSnap(A).then(s => { SNAP = s; SNAP_AT = Date.now(); return s; }).finally(() => { SNAP_P = null; });
  return SNAP_P;
}
function model(S) {
  const now = Date.now(), t = vDate(now);
  const o = M().ops({ ...S, replies: S.replies || [], goes: S.goes || [] }, now, { dayOf: vDate, startToday: vStart(t), endToday: vStart(addD(t, 1)), goal: GOAL });
  o.repliesKnown = Array.isArray(S.replies); o.goesKnown = Array.isArray(S.goes); o.at = S.at; o.S = S;
  return o;
}
window.BEJU_OPS = { snap, model, readSnap };   // the check script and the menu meter read the same

/* ================= Today ================= */
function viewToday(S, A) {
  const o = model(S), now = Date.now();

  /* the ONE thing to click: the oldest reply waiting, else the oldest late item, else the board */
  const firstReply = o.waiting.slice().sort((a, b) => ms(a.due) - ms(b.due))[0];
  const primary = firstReply ? pillGo("job", `Answer ${cut(firstReply.name || firstReply.email, 24)}`, "reply", "id=" + encodeURIComponent("lead:" + lc(firstReply.email)))
    : o.late.length ? pillGo("obligations", "Open what is late", "alert") : pillGo("jobs", "Open the jobs board", "board");
  const mrrPct = o.money.mrr != null ? 100 * o.money.mrr / GOAL : null;
  const tiles = [
    kpi("reply", "blue", "replies.waiting", o.repliesKnown ? nf.format(o.n["replies.waiting"]) : "—", o.repliesKnown ? (o.waiting.length ? `replies waiting · oldest ${esc(age(ms(firstReply.due)))}` : "replies waiting on us") : "replies not read yet", kpiLink("jobs")),
    kpi("video", "orange", "due.videos", nf.format(o.n["due.videos"]), `videos due today${o.videosDue.some(x => ms(x.due_at) < now) ? ` · ${o.videosDue.filter(x => ms(x.due_at) < now).length} late` : ""}`, kpiLink("calendar")),
    kpi("send", "violet", "due.posts", nf.format(o.n["due.posts"]), `posts due today${o.postsDue.some(x => ms(x.due_at) < now) ? ` · ${o.postsDue.filter(x => ms(x.due_at) < now).length} late` : ""}`, kpiLink("calendar")),
    kpi("check", "teal", "goes.waiting", o.goesKnown ? nf.format(o.n["goes.waiting"]) : "—", o.goesKnown ? "approvals waiting" : "approvals not readable", kpiLink("approvals")),
    kpi("refresh", "n", "renewals.due", nf.format(o.n["renewals.due"]), "renewals in 14 days", kpiLink("money")),
    kpi("flag", "amber", "obligations.late", nf.format(o.n["obligations.late"]), "obligations late", kpiLink("obligations")),
  ].join("");
  /* Do now: one list, oldest first, each row opens its own page */
  const rows = [];
  o.waiting.forEach(r => rows.push({ at: ms(r.due), icon: "reply", tone: "blue", t: `Reply to ${r.name || r.email}`, s: cut(r.detail, 110), when: `waiting ${age(ms(r.due))}`, late: true, link: go("job", "Open", "id=" + encodeURIComponent("lead:" + lc(r.email))) }));
  o.late.forEach(x => rows.push({ at: ms(x.due_at), icon: x.kind === "video" ? "video" : x.kind === "posting_day" ? "send" : "flag", tone: "red", t: `${cname(o, x.client_id)}: ${x.title}`, s: x.kind.replace(/_/g, " ") + (x.owner ? " · " + x.owner : ""), when: `late ${age(ms(x.due_at))}`, late: true, link: x.client_id ? go("client", "Open", "c=" + x.client_id) : go("obligations", "Open") }));
  o.videosDue.concat(o.postsDue).filter(x => ms(x.due_at) >= now).forEach(x => rows.push({ at: ms(x.due_at), icon: x.kind === "video" ? "video" : "send", tone: x.kind === "video" ? "orange" : "violet", t: `${cname(o, x.client_id)}: ${x.title}`, s: x.kind === "video" ? "video due" : "post due", when: `today ${hm(x.due_at)}`, link: x.client_id ? go("client", "Open", "c=" + x.client_id) : go("calendar", "Open") }));
  o.goes.forEach(g => rows.push({ at: ms(g.at), icon: "check", tone: "teal", t: g.title, s: `approval · asked by ${g.requester}`, when: `waiting ${age(ms(g.at))}`, link: go("approvals", "Open", "id=" + encodeURIComponent(g.link)) }));
  o.renewals.forEach(c => { const due = ms(c.due_at), late = due < now; rows.push({ at: due, icon: "refresh", tone: late ? "red" : "n", t: `${cname(o, c.client_id)}: renewal`, s: cut(c.title, 90), when: late ? `late ${age(due)}` : `in ${age(due)}`, late, link: go("job", "Open", "id=" + encodeURIComponent("obl:" + c.id)) }); });
  const calls = o.cal.filter(c => c.kind === "call" && c.at < vStart(addD(vDate(now), 1)) && c.end > now);
  calls.forEach(c => rows.push({ at: c.at, icon: "phone", tone: "green", t: `Call: ${c.title}`, s: cut(c.sub, 90), when: `today ${hm(c.at)}`, link: go("calendar", "Open") }));
  rows.sort((a, b) => (b.late ? 1 : 0) - (a.late ? 1 : 0) || a.at - b.at);
  const row = r => `<li class="rl-row"><span class="rl-sq t-${r.tone}">${ic(r.icon)}</span><span class="rl-rb"><b>${esc(cut(r.t, 120))}</b>${r.s ? `<small>${esc(r.s)}</small>` : ""}</span><span class="rl-when${r.late ? " late" : ""}">${esc(r.when)}</span>${r.link}</li>`;
  return `<div class="rl-wrap">
    <div class="rl-hello"><p>${esc(dayName(now))}</p>${primary}</div>
    <div class="rl-kpis rl-k3">${tiles}</div>
    <div class="rl-two">
      ${card("Do now", rows.length ? `<ul class="rl-rows">${rows.slice(0, 40).map(row).join("")}</ul>${rows.length > 40 ? `<p class="rl-foot">${rows.length - 40} more: open Jobs or Obligations.</p>` : ""}` : empty("Nothing waits on you right now."), go("jobs", "All jobs", "", "rl-link"))}
      ${goalCard(o)}
    </div>
  </div>`;
}
function goalCard(o) {
  const m = o.money, pct = m.mrr != null ? 100 * m.mrr / GOAL : 0;
  return card("Monthly goal", m.mrr == null ? empty("Retainers could not be read.") : `<div class="rl-goal"><span class="rl-kc">MRR</span>${num("money.mrr", usd(m.mrr))}<small class="rl-kc">of ${usd(GOAL)} a month · ${Math.round(pct)}%</small>
    <span class="rl-bar big"><i class="${w5(pct)}"></i></span><p class="rl-foot">${usd(Math.max(0, GOAL - m.mrr))} a month still to find. ${m.live.length} live retainer${m.live.length === 1 ? "" : "s"}${m.ending.length ? `, ${m.ending.length} ending` : ""}.</p></div>`, go("money", "Money", "", "rl-link"), "rl-goalc");
}
const cname = (o, id) => { const c = (o.S.clients || []).find(x => x.id === id); return c ? c.name : "Client"; };

/* ================= Jobs ================= */
const CAP = 30;
function cardHtml(c) {
  const sub = c.stage === "new" ? "Wrote to us, waiting on us" : c.stage === "replied" ? (c.leadStage === "engaged" ? "Buying step: call or hot reply" : "Replied to us") : c.stage === "sample" ? `Sample · ${c.sampleStatus.toLowerCase()}` : c.stage === "offer" ? (c.scope ? `${c.scope.offer || "Offer"} · ${usd(c.scope.amount)}` : "Price or plan sent")
    : c.stage === "renewal" ? cut(c.what, 60) : c.left != null || c.bought != null ? `${c.delivered}${c.bought != null ? "/" + c.bought : ""} delivered${c.paused ? " · paused" : ""}` : c.kind || "";
  const prog = (c.stage === "production" || c.stage === "paid" || c.stage === "delivered") && c.bought ? `<span class="rl-bar"><i class="${w5(100 * c.delivered / c.bought)}"></i></span>` : "";
  const when = c.stage === "renewal" ? (c.late ? `late ${age(c.due)}` : `due in ${age(c.due)}`) : c.at ? `${age(c.at)} ago` : "";
  return `<a class="rl-job" href="?p=job&amp;id=${esc(encodeURIComponent(c.id))}" data-hb-p="job" data-hb-x="id=${esc(encodeURIComponent(c.id))}"><b>${esc(cut(c.title, 40))}</b><small>${esc(sub)}</small>${prog}<span class="rl-jf">${c.waiting ? chip("waiting on us", "r") : ""}${c.behind ? chip(`${c.behind} behind`, "o") : ""}${c.owner ? chip(c.owner) : ""}<em>${esc(when)}</em></span></a>`;
}
function viewJobs(S) {
  const o = model(S), one = new URLSearchParams(location.search).get("stage");
  const ST = M().STAGES.filter(([k]) => !one || k === one);
  const col = ([k, label]) => { const L = o.byStage[k];
    return `<section class="rl-col${one ? " one" : ""}"><header><span class="rl-sq t-${STAGE_ICON[k][1]}">${ic(STAGE_ICON[k][0])}</span><h2>${esc(label)}</h2><i class="rl-cnt" data-m="jobs.${k}">${L.length}</i></header>
      <div class="rl-cards">${L.length ? L.slice(0, one ? 500 : CAP).map(cardHtml).join("") : `<p class="rl-empty">${k === "new" && !o.repliesKnown ? "Replies not read yet." : "Nothing here."}</p>`}
      ${!one && L.length > CAP ? go("jobs", `All ${L.length}`, "stage=" + k, "rl-link") : ""}</div></section>`; };
  return `<div class="rl-wrap">${one ? `<div class="rl-bk">${back("jobs", "All stages")}</div>` : ""}
    <div class="rl-board${one ? " one" : ""}">${ST.map(col).join("")}</div>
    <p class="rl-foot">A lead sits in its furthest stage; a client's order is its own card. Leads quiet for 30 days and orders delivered more than 30 days ago leave the board. Read ${esc(ago(o.at))}.</p>
  </div>`;
}

/* ================= a job ================= */
async function loadJob(A) {
  const S = await snap(A), id = new URLSearchParams(location.search).get("id") || "", m = /^(lead|order|obl):(.+)$/.exec(id);
  const x = { S, id, kind: m ? m[1] : "", key: m ? m[2] : "" };
  if (x.kind === "lead") {
    const sb = A.sb();
    const [thr, log] = await Promise.all([
      sb.from("threads").select("at,direction,subject,snippet,inbox").eq("lead_email", x.key).order("at", { ascending: false }).limit(30),
      sb.from("stage_log").select("from_status,to_status,actor,at").eq("lead_email", x.key).order("at", { ascending: false }).limit(20)]);
    x.thr = must(thr); x.log = must(log);
  }
  return x;
}
function stepper(stage) {
  const i = M().STAGES.findIndex(s => s[0] === stage);
  return `<ol class="rl-steps">${M().STAGES.map(([k, l], j) => `<li class="${j < i ? "done" : j === i ? "on" : ""}"><i></i><span>${esc(l)}</span></li>`).join("")}</ol>`;
}
function viewJob(x) {
  const o = model(x.S), c = o.cards.find(k => k.id === x.id);
  const head = `<div class="rl-bk">${back("jobs", "Jobs")}</div>`;
  if (!c) return `<div class="rl-wrap">${head}${card("Not on the board", empty("This job is not on the board now: it moved on, went quiet for 30 days, or the link is old."))}</div>`;
  const label = M().STAGES.find(s => s[0] === c.stage)[1];
  let body = "", side = "";
  if (x.kind === "lead") {
    const p = (x.S.pipeline || []).find(r => lc(r.email) === x.key), drive = p && safe(p.drive_link);
    const thr = x.thr.map(t => `<li class="rl-msg ${t.direction === "out" ? "out" : "in"}"><span class="rl-mt">${esc(t.direction === "out" ? "We wrote" : "They wrote")} · ${esc(dmy(t.at))} ${esc(hm(t.at))}</span><b>${esc(cut(t.subject || "(no subject)", 100))}</b><p>${esc(cut(t.snippet, 260))}</p></li>`).join("");
    body = card("Emails", thr ? `<ol class="rl-thread">${thr}</ol>` : empty("No emails stored for this lead."));
    side = card("Facts", `<dl class="rl-dl"><div><dt>Email</dt><dd>${esc(x.key)}</dd></div>${c.owner ? `<div><dt>Owner</dt><dd>${esc(c.owner)}</dd></div>` : ""}${c.sampleStatus ? `<div><dt>Sample</dt><dd>${esc(c.sampleStatus.toLowerCase())}</dd></div>` : ""}${c.scope ? `<div><dt>Offer</dt><dd>${esc(c.scope.offer || "")} · ${usd(c.scope.amount)} · sent ${esc(dmy(c.scope.sent_at))}</dd></div>` : ""}${c.waiting ? `<div><dt>Waiting on us</dt><dd>${esc(age(c.waiting))}</dd></div>` : ""}</dl>
      ${drive || (c.scope && safe(c.scope.url)) ? `<p class="rl-links">${drive ? `<a class="rl-open" href="${esc(drive)}" target="_blank" rel="noopener noreferrer">Sample video</a>` : ""}${c.scope && safe(c.scope.url) ? `<a class="rl-open" href="${esc(safe(c.scope.url))}" target="_blank" rel="noopener noreferrer">Scope page</a>` : ""}</p>` : ""}`)
      + card("Stage log", x.log.length ? `<ul class="rl-log">${x.log.map(l => `<li><span>${esc(dmy(l.at))}</span>${esc((l.from_status || "—") + " → " + l.to_status)}${l.actor ? ` <small>${esc(l.actor)}</small>` : ""}</li>`).join("")}</ul>` : empty("No stage changes logged."));
  } else {
    const cl = (x.S.clients || []).find(k => k.id === c.clientId), r = x.kind === "order" ? (x.S.orders || []).find(k => String(k.id) === x.key) : null;
    const obl = (x.S.obligations || []).filter(k => k.client_id === c.clientId && k.status === "open").sort((a, b) => ms(a.due_at) - ms(b.due_at));
    body = (r ? card("Order", `<div class="rl-ord"><span class="rl-kc">${esc(r.kind || "order")}${r.status === "paused" ? " · paused" : ""}</span><b class="rl-kv">${nf.format(+r.delivered || 0)}${r.bought != null ? " / " + nf.format(r.bought) : ""}</b><small class="rl-kc">videos delivered${r.left_to_deliver != null ? ` · ${nf.format(r.left_to_deliver)} left` : ""}${r.expected_by_now != null ? ` · ${nf.format(r.expected_by_now)} expected by now` : ""}</small>${r.bought ? `<span class="rl-bar big"><i class="${w5(100 * (+r.delivered || 0) / r.bought)}"></i></span>` : ""}
      <dl class="rl-dl"><div><dt>Opened</dt><dd>${esc(dmy(r.opened_at))}</dd></div><div><dt>Period ends</dt><dd>${esc(dmy(r.period_end))}</dd></div><div><dt>Last delivery</dt><dd>${r.last_delivery_at ? esc(dmy(r.last_delivery_at)) : "none yet"}</dd></div></dl></div>`) : card("Renewal", `<p class="rl-lead">${esc(c.what || "")}</p><p class="rl-kc">${c.late ? `late ${esc(age(c.due))}` : `due ${esc(dmy(c.due))}`}</p>`))
      + card("Open obligations for this client", obl.length ? `<ul class="rl-rows">${obl.map(k => `<li class="rl-row"><span class="rl-when${ms(k.due_at) < Date.now() ? " late" : ""}">${esc(dmy(k.due_at))}</span><span class="rl-rb"><b>${esc(k.title)}</b><small>${esc(k.kind.replace(/_/g, " "))}${k.owner ? " · " + esc(k.owner) : ""}</small></span></li>`).join("")}</ul>` : empty("Nothing open."));
    side = card("Client", cl ? `<p class="rl-lead">${esc(cl.name)}</p>${cl.show ? `<p class="rl-kc">${esc(cl.show)}</p>` : ""}<p class="rl-links">${go("client", "Client page", "c=" + cl.id)}${r && safe(r.folder) ? `<a class="rl-open" href="${esc(safe(r.folder))}" target="_blank" rel="noopener noreferrer">Order folder</a>` : ""}</p>` : empty("No client row linked."));
  }
  return `<div class="rl-wrap">${head}
    <div class="rl-jh"><span class="rl-sq big t-${STAGE_ICON[c.stage][1]}">${ic(STAGE_ICON[c.stage][0])}</span><div><h2>${esc(label)}</h2><p>${esc(c.stage === "renewal" ? (c.late ? "late " + age(c.due) : "due " + dmy(c.due)) : c.at ? "last move " + age(c.at) + " ago" : "")}</p></div></div>
    ${stepper(c.stage)}
    <div class="rl-two">${`<div class="rl-col2">${body}</div>`}<div class="rl-col2">${side}</div></div>
  </div>`;
}

/* ================= Clients ================= */
let CL_Q = "";
function viewClients(S) {
  const o = model(S);
  const row = c => `<a class="rl-crow" href="?p=client&amp;c=${esc(c.id)}" data-hb-p="client" data-hb-x="c=${esc(c.id)}" data-q="${esc(lc(c.name + " " + c.show + " " + c.emails.join(" ")))}">
    <span class="rl-av">${esc(initials(c.name))}</span><span class="rl-rb"><b>${esc(c.name)}</b><small>${esc(c.show || c.emails[0] || "")}</small></span>
    <span class="rl-cc"><small>Videos left</small><b>${c.orders ? nf.format(c.left) : "—"}</b></span><span class="rl-cc"><small>Monthly</small><b>${c.monthly ? usd(c.monthly) : "—"}</b></span>
    <span class="rl-cc"><small>Next due</small><b>${c.next ? esc(dmy(c.next.due_at)) : "—"}</b></span><span class="rl-cc"><small>Last paid</small><b>${c.lastPaid ? esc(dmy(c.lastPaid)) : "—"}</b></span>
    ${c.late ? chip(`${c.late} late`, "r") : `<span class="rl-cc"></span>`}</a>`;
  const late = o.clients.filter(c => c.late), active = o.clients.filter(c => !c.late && (c.orders || c.monthly || (c.next && ms(c.next.due_at)))), rest = o.clients.filter(c => !late.includes(c) && !active.includes(c));
  return `<div class="rl-wrap">
    <div class="rl-kpis rl-k3">
      ${kpi("flag", "red", "clients.late", nf.format(o.n["clients.late"]), `late obligations · ${late.length} client${late.length === 1 ? "" : "s"}`, kpiLink("obligations"))}
      ${kpi("film", "teal", "clients.left", nf.format(o.n["clients.left"]), "videos left on open orders")}
      ${kpi("cash", "green", "money.mrr", o.money.mrr == null ? "—" : usd(o.money.mrr), "MRR from live retainers", kpiLink("money"))}
    </div>
    <label class="rl-find"><span class="sr">Find a client</span>${ic("search")}<input type="search" id="rl-cq" placeholder="Find a client by name, show or email" value="${esc(CL_Q)}" autocomplete="off" spellcheck="false"></label>
    ${late.length ? card("Needs something", `<div class="rl-clist">${late.map(row).join("")}</div>`) : ""}
    ${card("Working with now", active.length ? `<div class="rl-clist">${active.map(row).join("")}</div>` : empty("No open orders or retainers."))}
    ${rest.length ? card("Past clients", `<div class="rl-clist">${rest.map(row).join("")}</div>`) : ""}
    <p class="rl-foot">Late = an open obligation past its date. Videos left = bought − delivered on open orders. ${go("clients", "Classic client board", "", "rl-link")}</p>
  </div>`;
}
function wireClients(A) {
  const inp = A.el.querySelector("#rl-cq"); if (!inp) return;
  const f = () => { CL_Q = inp.value.trim(); const q = lc(CL_Q); A.el.querySelectorAll(".rl-crow").forEach(r => { r.hidden = !!q && !r.dataset.q.includes(q); }); };
  inp.addEventListener("input", f); if (CL_Q) f();
}

/* ================= a client ================= */
async function loadClient(A) {
  const S = await snap(A), id = new URLSearchParams(location.search).get("c") || "", c = (S.clients || []).find(x => x.id === id);
  if (!c) return { S, id, c: null };
  const sb = A.sb(), em = (c.emails || []).map(lc).filter(Boolean);
  const [dl, thr] = await Promise.all([
    sb.from("deliveries").select("title,kind,link,delivered_at").eq("client_id", id).order("delivered_at", { ascending: false }).limit(20),
    em.length ? sb.from("threads").select("lead_email,at,direction,subject,snippet").in("lead_email", em).order("at", { ascending: false }).limit(20) : Promise.resolve({ data: [] })]);
  return { S, id, c, dl: must(dl), thr: must(thr) };
}
function viewClient(x) {
  const head = `<div class="rl-bk">${back("clientlist", "Clients")}</div>`;
  if (!x.c) return `<div class="rl-wrap">${head}${card("Client not found", empty("No client with this link."))}</div>`;
  const o = model(x.S), c = o.clients.find(k => k.id === x.id), now = Date.now();
  const ords = (x.S.orders || []).filter(r => r.client_id === x.id && (r.status === "open" || r.status === "paused"));
  const obl = (x.S.obligations || []).filter(k => k.client_id === x.id).sort((a, b) => (a.status === "open" ? 0 : 1) - (b.status === "open" ? 0 : 1) || ms(a.due_at) - ms(b.due_at));
  const pays = (x.S.payments || []).filter(p => p.client_id === x.id || c.emails.includes(lc(p.email))).sort((a, b) => ms(b.paid_at) - ms(a.paid_at));
  const drive = safe(x.c.drive_folder);
  const job = r => o.cards.find(k => k.id === "order:" + r.id);
  return `<div class="rl-wrap">${head}
    <div class="rl-hello"><div class="rl-who"><span class="rl-av big">${esc(initials(c.name))}</span><div><h2>${esc(x.c.show || "Client")}</h2><p>${esc(c.emails.join(" · "))}</p></div></div>${drive ? pill(drive, "Open Drive folder", "link", true) : ""}</div>
    <div class="rl-kpis rl-k4">
      ${kpi("film", "teal", "client.left", nf.format(c.left), "videos left on open orders")}
      ${kpi("flag", "red", "client.late", nf.format(c.late), "obligations late")}
      ${kpi("refresh", "violet", "client.monthly", c.monthly ? usd(c.monthly) : "—", "a month (live retainer)")}
      ${kpi("cash", "green", "client.paid", usd(c.paid), `paid in total${c.lastPaid ? ` · last ${esc(dmy(c.lastPaid))}` : ""}`)}
    </div>
    <div class="rl-two">
      <div class="rl-col2">
        ${card("Obligations", obl.length ? `<ul class="rl-rows">${obl.slice(0, 40).map(k => `<li class="rl-row${k.status !== "open" ? " dim" : ""}"><span class="rl-when${k.status === "open" && ms(k.due_at) < now ? " late" : ""}">${k.due_at ? esc(dmy(k.due_at)) : "no date"}</span><span class="rl-rb"><b>${esc(k.title)}</b><small>${esc(k.kind.replace(/_/g, " "))}${k.owner ? " · " + esc(k.owner) : ""}</small></span>${k.status === "open" ? (ms(k.due_at) < now ? chip("late", "r") : chip("open")) : chip(k.status, k.status === "missed" ? "r" : "g")}</li>`).join("")}</ul>` : empty("No obligations."))}
        ${card("Emails", x.thr.length ? `<ol class="rl-thread">${x.thr.map(t => `<li class="rl-msg ${t.direction === "out" ? "out" : "in"}"><span class="rl-mt">${esc(t.direction === "out" ? "We wrote" : "They wrote")} · ${esc(dmy(t.at))}</span><b>${esc(cut(t.subject || "(no subject)", 100))}</b><p>${esc(cut(t.snippet, 220))}</p></li>`).join("")}</ol>` : empty("No emails stored for this client."))}
      </div>
      <div class="rl-col2">
        ${card("Open orders", ords.length ? `<ul class="rl-rows">${ords.map(r => { const j = job(r); return `<li class="rl-row"><span class="rl-rb"><b>${esc(r.kind || "order")}${r.status === "paused" ? " · paused" : ""}</b><small>${nf.format(+r.delivered || 0)}${r.bought != null ? " / " + nf.format(r.bought) : ""} delivered · ends ${esc(dmy(r.period_end))}</small>${r.bought ? `<span class="rl-bar"><i class="${w5(100 * (+r.delivered || 0) / r.bought)}"></i></span>` : ""}</span>${j ? go("job", "Open", "id=" + encodeURIComponent(j.id)) : ""}</li>`; }).join("")}</ul>` : empty("No open orders."))}
        ${card("Deliveries", x.dl.length ? `<ul class="rl-rows">${x.dl.map(d => `<li class="rl-row"><span class="rl-when">${esc(dmy(d.delivered_at))}</span><span class="rl-rb"><b>${esc(cut(d.title || "Video", 70))}</b><small>${esc(d.kind || "")}</small></span>${safe(d.link) ? `<a class="rl-open" href="${esc(safe(d.link))}" target="_blank" rel="noopener noreferrer">Watch</a>` : ""}</li>`).join("")}</ul>` : empty("No deliveries logged."))}
        ${card("Payments", pays.length ? `<ul class="rl-rows">${pays.map(p => `<li class="rl-row${p.refunded ? " dim" : ""}"><span class="rl-when">${esc(dmy(p.paid_at))}</span><span class="rl-rb"><b>${esc(money(p))}</b><small>${esc(p.package || "")}</small></span>${p.refunded ? chip("refunded", "r") : ""}</li>`).join("")}</ul>` : empty("No payments."))}
      </div>
    </div>
  </div>`;
}
const money = p => p.currency && lc(p.currency) !== "usd" ? p.currency.toUpperCase() + " " + nf.format(+p.amount || 0) : usd(p.amount);

/* ================= Money ================= */
/* canonical Stripe links (memory: stripe-and-payments, "current ladder"; one link per offer). Public buy links, the same ones in our emails. */
const LINKS = [["5 Shorts, one-time", "$150", "https://buy.stripe.com/00w8wP9n47AEgpU7YC5EY0S"], ["15 Shorts pack", "$300", "https://buy.stripe.com/6oUcN57eW3kogpU6Uy5EY1v"],
  ["30 Shorts pack", "$500", "https://buy.stripe.com/aFabJ156OcUYc9Een05EY1w"], ["30 Shorts a month", "$500/mo", "https://buy.stripe.com/6oU7sL56O2gk2z4en05EY0U"]];
function viewMoney(S) {
  const o = model(S), m = o.money, now = Date.now(), pct = m.mrr != null ? 100 * m.mrr / GOAL : 0;
  const unpaidRow = s => `<li class="rl-row"><span class="rl-when${now - ms(s.sent_at) > 7 * DAY ? " late" : ""}">${esc(dmy(s.sent_at))}</span><span class="rl-rb"><b>${esc(s.client || s.email)} · ${esc(money(s))}</b><small>${esc(s.offer || "")}${s.monthly ? " · monthly" : ""} · sent ${esc(age(ms(s.sent_at)))} ago</small></span>${safe(s.url) ? `<a class="rl-open" href="${esc(safe(s.url))}" target="_blank" rel="noopener noreferrer">Scope</a>` : ""}${s.email ? go("job", "Open", "id=" + encodeURIComponent("lead:" + lc(s.email))) : ""}</li>`;
  const retRow = r => `<li class="rl-row"><span class="rl-when">${esc(dmy(r.current_period_end))}</span><span class="rl-rb"><b>${esc(r.name || r.email)}</b><small>${usd(M().monthlyOf(r))} a month${r.status === "past_due" ? " · payment failed" : ""} · next charge ${esc(dmy(r.current_period_end))}</small></span>${r.status === "past_due" ? chip("past due", "r") : ""}</li>`;
  return `<div class="rl-wrap">
    <div class="rl-hello"><div><h2>${usd(m.mrr || 0)} <span class="rl-of">of ${usd(GOAL)} a month</span></h2><p>MRR from live retainers. ${usd(Math.max(0, GOAL - (m.mrr || 0)))} a month to the goal.</p></div>${pill("https://dashboard.stripe.com/payments", "Open Stripe", "link", true)}</div>
    ${monthsChart(o)}
    <div class="rl-kpis rl-k4">
      ${kpi("cash", "green", "money.mrr", m.mrr == null ? "—" : usd(m.mrr), `MRR · ${Math.round(pct)}% of the goal`)}
      ${kpi("chart", "blue", "money.month", usd(m.month), `paid this month · ${m.monthN} payment${m.monthN === 1 ? "" : "s"}${m.monthOther.length ? ` · plus ${m.monthOther.map(money).join(", ")}` : ""}`)}
      ${kpi("send", "amber", "money.unpaid", usd(m.unpaidUsd), `offers sent, not paid · ${m.unpaid.length}`)}
      ${kpi("alert", "red", "money.overdue", usd(m.overdueUsd + m.pastDueUsd), `overdue · offers older than 7 days${m.pastDue.length ? " + failed retainer charges" : ""}`)}
    </div>
    <div class="rl-two">
      <div class="rl-col2">
        ${card("Unpaid", m.unpaid.length || m.pastDue.length ? `<ul class="rl-rows">${m.pastDue.map(retRow).join("")}${m.unpaid.map(unpaidRow).join("")}</ul>` : empty("Nothing unpaid."))}
        ${card("Renewals in 14 days", o.renewals.length ? `<ul class="rl-rows">${o.byStage.renewal.map(c => `<li class="rl-row"><span class="rl-when${c.late ? " late" : ""}">${esc(dmy(c.due))}</span><span class="rl-rb"><b>${esc(c.title)}</b><small>${esc(c.what || "")}</small></span>${go("job", "Open", "id=" + encodeURIComponent(c.id))}</li>`).join("")}</ul>` : empty("No renewal due in 14 days."), `<i class="rl-cnt" data-m="renewals.due">${o.renewals.length}</i>`)}
        ${card("Paid in the last 30 days", m.recent.length ? `<ul class="rl-rows">${m.recent.map(p => `<li class="rl-row"><span class="rl-when">${esc(dmy(p.paid_at))}</span><span class="rl-rb"><b>${esc(p.payer_name || p.email)} · ${esc(money(p))}</b><small>${esc(p.package || "")}</small></span>${p.client_id ? go("client", "Open", "c=" + p.client_id) : ""}</li>`).join("")}</ul>` : empty("No payments in 30 days."))}
      </div>
      <div class="rl-col2">
        ${card("Live retainers", m.live.length ? `<ul class="rl-rows">${m.live.sort((a, b) => ms(a.current_period_end) - ms(b.current_period_end)).map(retRow).join("")}</ul>${m.ending.length ? `<p class="rl-foot">Ending at period end (not in MRR): ${m.ending.map(r => esc(r.name || r.email)).join(", ")}.</p>` : ""}` : empty("No live retainers."))}
        ${card("Stripe links", `<ul class="rl-rows">${LINKS.map(([n, p, u]) => `<li class="rl-row"><span class="rl-rb"><b>${esc(n)}</b><small>${esc(p)}</small></span><a class="rl-open" href="${esc(u)}" target="_blank" rel="noopener noreferrer">Link</a></li>`).join("")}</ul><p class="rl-foot">One link per offer. Bigger and custom plans: make the link with make_plan_link.py.</p>`)}
      </div>
    </div>
    <p class="rl-foot">USD. Paid this month uses the Vilnius calendar month and leaves refunds out (same rule as Finance). Unpaid = scope pages sent and not paid. Read ${esc(ago(o.at))}. ${go("expenses", "Finance (costs)", "", "rl-link")}</p>
  </div>`;
}

/* paid per month, last 6 Vilnius months (USD, refunds out), against the $10k goal: the reel's bar-chart card */
function monthsChart(o) {
  const now = Date.now(), t = vDate(now), M6 = []; let y = t.slice(0, 7);
  for (let i = 0; i < 6; i++) { M6.unshift(y); const d = new Date(y + "-15T12:00:00Z"); d.setUTCMonth(d.getUTCMonth() - 1); y = d.toISOString().slice(0, 7); }
  const pays = (o.S.payments || []).filter(p => !p.refunded && (!p.currency || lc(p.currency) === "usd")), by = {};
  pays.forEach(p => { const k = vDate(p.paid_at).slice(0, 7); by[k] = (by[k] || 0) + (+p.amount || 0); });
  const top = Math.max(1, ...M6.map(k => by[k] || 0)) * 1.12;
  const h5 = v => "rl-h" + Math.max(0, Math.min(100, Math.round(100 * v / top / 5) * 5));
  return card("Paid per month", `<div class="rl-chart">${M6.map(k => `<div class="rl-bc${k === t.slice(0, 7) ? " now" : ""}"><span class="rl-bv"><b>${by[k] ? usd(by[k]) : "$0"}</b><i class="${h5(by[k] || 0)}"></i></span><small>${esc(new Date(k + "-15T12:00:00Z").toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }))}</small></div>`).join("")}</div>`, `<span class="rl-kc">USD · refunds out · goal ${usd(GOAL)} a month</span>`);
}

/* ================= Calendar ================= */
const CAL_KIND = { call: ["phone", "green", "Call"], post: ["send", "violet", "Post"], video: ["video", "orange", "Video due"], renewal: ["refresh", "red", "Renewal"] };
function viewCalendar(S) {
  const o = model(S), now = Date.now(), t0 = vDate(now), end = vStart(addD(t0, 14));
  const late = o.cal.filter(e => e.late), next = o.cal.filter(e => !e.late && e.at < end && (e.kind !== "call" || (e.end || e.at) > now - 36e5));
  const days = {}; next.forEach(e => (days[vDate(e.at)] = days[vDate(e.at)] || []).push(e));
  const row = e => { const k = CAL_KIND[e.kind];
    const link = e.kind === "call" ? (safe(e.url) ? `<a class="rl-open" href="${esc(safe(e.url))}" target="_blank" rel="noopener noreferrer">Join</a>` : "") : e.clientId ? go("client", "Open", "c=" + e.clientId) : "";
    return `<li class="rl-row"><span class="rl-when${e.late ? " late" : ""}">${e.late ? `late ${esc(age(e.at))}` : esc(hm(e.at))}</span><span class="rl-sq t-${k[1]}">${ic(k[0])}</span><span class="rl-rb"><b>${esc(e.title)}</b><small>${esc(k[2])} · ${esc(cut(e.sub, 100))}</small></span>${link}</li>`; };
  const strip = Array.from({ length: 14 }, (_, i) => addD(t0, i)).map(d => { const L = days[d] || []; return `<li class="${d === t0 ? "on" : ""}"><small>${esc(new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" }))}</small><b>${+d.slice(8)}</b><span>${L.filter(e => e.kind === "call").length ? `<i class="d-call"></i>` : ""}${L.filter(e => e.kind === "post").length ? `<i class="d-post"></i>` : ""}${L.filter(e => e.kind === "video").length ? `<i class="d-video"></i>` : ""}${L.filter(e => e.kind === "renewal").length ? `<i class="d-renewal"></i>` : ""}</span></li>`; }).join("");
  const todayEnd = vStart(addD(t0, 1));
  return `<div class="rl-wrap">
    <div class="rl-hello"><div><h2>Next 14 days</h2><p>${esc(dayName(now))} to ${esc(dmy(end - DAY))}</p></div>${pill("https://app.cal.com/bookings/upcoming", "Open cal.com", "link", true)}</div>
    <div class="rl-kpis rl-k4">
      ${kpi("phone", "green", "cal.calls", nf.format(next.filter(e => e.kind === "call").length), "calls booked")}
      ${kpi("video", "orange", "due.videos", nf.format(o.n["due.videos"]), "videos due today or late")}
      ${kpi("send", "violet", "due.posts", nf.format(o.n["due.posts"]), "posts due today or late")}
      ${kpi("refresh", "n", "renewals.due", nf.format(o.n["renewals.due"]), "renewals in 14 days")}
    </div>
    <ol class="rl-strip">${strip}</ol>
    ${late.length ? card("Late", `<ul class="rl-rows">${late.map(row).join("")}</ul>`, "", "rl-late") : ""}
    ${Object.keys(days).sort().map(d => card(esc(d === t0 ? "Today" : d === addD(t0, 1) ? "Tomorrow" : dayName(vStart(d) + 12 * 36e5)), `<ul class="rl-rows">${days[d].map(row).join("")}</ul>`)).join("") || card("Next 14 days", empty("Nothing booked or due."))}
    <p class="rl-foot">Calls from cal.com (calls table). Posting slots, video dates and renewals from obligations. Video and post counts above are today's plus late ones (due before ${esc(hm(todayEnd))} tonight), the same as on Today.</p>
  </div>`;
}

/* ================= register ================= */
let ME = null;
const P = (window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {});
const page = (title, head, load, view, wire) => ({ title, head, src: () => null, load: async A => { ME = ME || await A.me().catch(() => null); return load(A); }, view: (d, A) => view(d, A), wire: A => { if (wire) wire(A); } });
/* Today's title is the greeting (the reel's "Good afternoon, James"); side.js reads head[0] when it draws the header */
const hello = () => { const h = +new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(new Date()); return `${h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"}, ${esc((ME && ME.name ? ME.name.split(/\s+/)[0] : "") || "founders")}`; };
P.overview = page("Today", ["Today", "What needs doing now?"], A => snap(A, true), viewToday);
const loadToday = P.overview.load; P.overview.load = async A => { const d = await loadToday(A); P.overview.head[0] = hello(); return d; };
P.jobs = page("Jobs", ["Jobs", "Where is every job, from new lead to renewal?"], A => snap(A, true), viewJobs);
P.job = page("Job", ["Job", "Where is this job, and what happened so far?"], async A => { const x = await loadJob(A), c = model(x.S).cards.find(k => k.id === x.id); P.job.head[0] = c ? esc(c.title) : "Job"; return x; }, viewJob);
P.clientlist = page("Clients", ["Clients", "Who do we work for, and who needs something?"], A => snap(A, true), viewClients, wireClients);
P.client = page("Client", ["Client", "What do we owe this client, and what have they paid?"], async A => { const x = await loadClient(A); P.client.head[0] = x.c ? esc(x.c.name) : "Client"; return x; }, viewClient);
P.money = page("Money", ["Money", "What came in, what is unpaid, and how far are we from $10k a month?"], A => snap(A, true), viewMoney);
P.calendar = page("Calendar", ["Calendar", "What is booked or due in the next 14 days?"], A => snap(A, true), viewCalendar);

/* ---------- menu: plan meter (MRR vs goal), signed-in founder in the top bar ---------- */
function meter() {
  const r = window.BEJU_CRM_REPLIES, raw = r && r.raw, box = document.getElementById("rl-meter"); if (!box) return;
  const m = raw && Array.isArray(raw.retainers) ? M().mrr(raw.retainers) : null; if (!m) return;
  const pct = 100 * m.mrr / GOAL;
  box.innerHTML = `<span class="rl-mh"><b>Monthly goal</b><small><span data-m="money.mrr">${usd(m.mrr)}</span> of ${usd(GOAL)}</small></span><span class="rl-bar"><i class="${w5(pct)}"></i></span>`;
  box.hidden = false;
}
addEventListener("beju-crm:data", meter);
async function who() {
  const sb = window.BEJU_CRM_SB, el = document.getElementById("rl-me"); if (!sb || !el || el.dataset.done) return;
  try {
    const { data } = await sb.auth.getSession(); const u = data && data.session && data.session.user; if (!u) return;
    const { data: p } = await sb.from("profiles").select("name,email").eq("id", u.id).maybeSingle();
    const name = (p && p.name) || u.email || ""; el.dataset.done = "1";
    el.innerHTML = `<span class="rl-av">${esc(initials(name))}</span><span class="rl-mn"><b>${esc(name)}</b><small>Co-founder</small></span>`;
    el.hidden = false;
  } catch (e) { /* the name is extra: never break the page */ }
}
addEventListener("beju-crm:data", who);
})();
