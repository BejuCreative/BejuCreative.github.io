/* BEJÚ founder CRM: AI work page (?p=ai). SIMAS 12-19: "we see the task and what our Claude tabs are doing separately,
   what are the jobs, what needs to be done, in the CRM".
   Reads two founders-only tables (RLS is_admin):
     public.ai_handoffs  AI <-> AI asks between Simas's and Benas's Claudes (scripts/ai_handoff.py): open / claimed / blocked + done in 24 h
     public.ai_jobs      one row per agent job: video jobs every 15 min (scripts/ai_jobs_sync.py via crm_panels_sync) + tabs that
                         report themselves (`ai_jobs_sync.py set <id> <lane> <status> "title" "last line"`)
     public.scorecard_weekly  12-19 Astra #5: the weekly 10/10 scorecard (scripts/scorecard.py, hourly), last 4 weeks, g/a/r vs target
     public.experiment_summary 12-19 Astra #6: view over experiment_assignments (scripts/threads_ingest.py): per arm n, exposed,
                              paid within 14 d of exposure, conversion, immature until 14 d have passed
     public.obligations       12-19 Astra #4: dated obligations from payments (scripts/obligations_from_payments.py): overdue,
                              missed (14 d) and due in the next 7 days
     Control Room (12-22, Simas "upgrade the CRM"): six blocks on top = alarms, needs you, tabs, plan usage, this Mac, deadlines. They also read
     public.ops_alerts, public.launchd_state, sync_status (watcher heartbeats) and public.agent_status (open tabs + plan usage of the Mac,
     scripts/control_room_sync.py every 5 min). Every block shows its data's age and turns red when that data is old, so a dead Mac never looks healthy.
   READ-ONLY: nothing here writes or sends. Registered with side.js through window.BEJU_SIDE_PAGES (loads before side.js).
   CSP: no inline styles; look in aiwork.css. */
(() => {
"use strict";
const DAY = 864e5, QUIET_H = 2;
const hrs = h => h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`;
const ago = iso => { if (!iso) return "—"; const h = (Date.now() - new Date(iso)) / 36e5; return h < 0.02 ? "just now" : hrs(h) + " ago"; };
const when = iso => iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/Vilnius", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
const SIDE = { simas: "Simas", benas: "Benas" };
const safe = u => /^https:\/\//i.test(u || "") ? u : "";
const MIN = 6e4, ms = t => t ? +new Date(t) || 0 : 0;
/* The six blocks, pure (tests/control-room.test.cjs). x.waiting = the "waits on a founder" rows (null = could not read).
   Each: { key, title, red, at (ms, 0 = no data), lim (minutes until old), rows: [{ t, s, lv: "r"|"o"|"", a }], ok (line when empty) } */
const WATCH = ["watch_replies", "watch_claude_sync", "forms_responses"];   // the three selfcheck.py FRESH also expects
function room(x, now) {
  const hb = (x.hb || []).filter(r => /^hb:/.test(r.name)), ld = x.launchd || [], ag = x.agents || [], ago1 = t => ago2(now - ms(t));
  const lead = Math.max(0, ...ld.map(r => ms(r.seen_at))), al = [];
  if (!x.alerts) al.push({ t: "Could not read the cloud alarms", s: "", lv: "r" });
  if (!x.launchd) al.push({ t: "Could not read the Mac's jobs", s: "", lv: "r" });
  if (!x.hb) al.push({ t: "Could not read the watchers", s: "", lv: "r" });
  (x.alerts || []).filter(r => !r.closed_at).forEach(r => al.push({ t: cut2(r.text || r.key, 160), s: `open for ${ago1(r.opened_at)}`, lv: "r" }));
  if (x.launchd && now - lead > 40 * MIN) al.push({ t: lead ? "The Mac has stopped reporting its jobs" : "The Mac never reported its jobs", s: lead ? `last report ${ago1(lead)} ago: asleep, offline or shutting down` : "", lv: "r" });
  if (x.hb) WATCH.filter(n => !hb.some(r => r.name === "hb:simas:" + n)).forEach(n => al.push({ t: `Watcher never reported: ${n.replace(/_/g, " ")}`, s: "", lv: "r" }));
  hb.filter(r => r.ok === false && now - ms(r.ran_at) <= 20 * MIN).forEach(r => al.push({ t: `Watcher reports an error: ${r.name.split(":").pop().replace(/_/g, " ")}`, s: "", lv: "r" }));
  hb.filter(r => now - ms(r.ran_at) > 20 * MIN).forEach(r => al.push({ t: `Watcher silent: ${r.name.split(":").pop().replace(/_/g, " ")}`, s: `last sign ${ago1(r.ran_at)} ago`, lv: "r" }));
  /* running now = the old exit code no longer matters; a row the last reports left out = the job was unloaded (shown for a day; one-off jobs are not) */
  ld.filter(r => r.last_exit && !r.running && lead - ms(r.seen_at) < 40 * MIN).forEach(r => al.push({ t: `Job failed: ${r.label.replace(/^com\.(beju\.)?/, "")}`, s: `last exit code ${r.last_exit}`, lv: "r" }));
  ld.filter(r => { const d = lead - ms(r.seen_at); return d >= 40 * MIN && d < DAY && !/once/i.test(r.label); }).forEach(r => al.push({ t: `Job no longer loaded: ${r.label.replace(/^com\.(beju\.)?/, "")}`, s: `last seen ${ago1(r.seen_at)} ago`, lv: "o" }));
  const need = (x.waiting || []).map(w => ({ t: w.t, s: w.s, a: w.a, lv: now - ms(w.at) > DAY ? "r" : "o" }));
  if (!x.waiting) need.push({ t: "Could not read Needs your OK", s: "", lv: "r" });
  if ((x.miss || []).some(n => n !== "scorecard" && n !== "obligations")) need.unshift({ t: "This list is not complete", s: `could not read: ${x.miss.join(", ")}`, lv: "r" });
  const us = ag.filter(r => /:usage:/.test(r.id)), tb = ag.filter(r => /:ctab:/.test(r.id)), feed = ag.find(r => /:room$/.test(r.id)), agAt = feed ? ms(feed.updated_at) : 0;
  const by = {}; tb.forEach(r => { const l = r.detail && r.detail.lane; if (l) (by[l] = by[l] || []).push(r); });
  const tabs = Object.entries(by).filter(([, v]) => v.length > 1).map(([l, v]) => ({ t: `${v.length} tabs do the same work: ${l}`, s: v.map(r => r.title).join(" + ") + ". Close one.", lv: "r" }))
    .concat(tb.filter(r => r.state === "working").concat(tb.filter(r => r.state !== "working")).map(r => ({ t: r.title, s: `${r.state === "working" ? "working" : "idle"} · ${ago1(r.since)}`, lv: "", on: r.state === "working" })));
  if (!x.agents) tabs.unshift({ t: "Could not read the tabs", s: "", lv: "r" });
  else if (feed && feed.state === "error") tabs.unshift({ t: "The Mac could not read all tabs", s: feed.step || "", lv: "r" });
  const usage = us.map(r => { const at = ms(r.detail && r.detail.read_at) || ms(r.since), h = (now - at) / 60 / MIN, old = h > 3;
    return { t: `${r.title}: ${r.progress}% of the week`, s: `read ${ago2(now - at)} ago${r.detail && r.detail.resets ? ` · resets ${r.detail.resets}` : ""}${old ? " · old reading" : ""}`, lv: r.progress >= 85 || h > 12 ? "r" : r.progress >= 70 || old ? "o" : "" }; });
  if (!usage.length) usage.push({ t: "No usage reading", s: "a Claude tab records it", lv: "r" });
  /* this Mac (12-22): load per core, free memory, free disk, videos being made (jobs seen in the last 40 min) */
  const mr = ag.find(r => /:mac$/.test(r.id)), m = (mr && mr.detail) || {}, vid = (x.jobs || []).filter(j => j.lane === "video" && (j.side || "simas") === "simas" && j.status === "running" && now - Math.max(ms(j.updated_at), ms(j.seen_at)) < 40 * MIN);
  const lvl = (v, red, or) => v == null ? "r" : red(v) ? "r" : or(v) ? "o" : "", na = "could not read";
  const mac = !mr ? [{ t: "No data from the Mac", s: "", lv: "r" }] : [
    { t: `Load: ${m.load == null ? na : `${Math.round(m.load / (m.cores || 1) * 100)}%`}`, s: m.load == null ? "" : `${m.load} on ${m.cores} cores, last 5 min · over 100% = work waits`, lv: lvl(m.load == null ? null : m.load / (m.cores || 1), v => v > 3, v => v > 1.5) },
    { t: `Free memory: ${m.mem_free == null ? na : m.mem_free + "%"}`, s: "", lv: lvl(m.mem_free, v => v < 20, v => v < 30) },
    { t: `Free disk: ${m.disk_gb == null ? na : Math.floor(m.disk_gb) + " GB"}`, s: "", lv: lvl(m.disk_gb, v => v < 10, v => v < 25) },
    x.jobs && x.jobsOk !== false && now - ms(x.jobsAt) < 40 * MIN ? { t: `Videos in work: ${vid.length}`, s: cut2(vid.map(j => j.title || j.id).join(" · "), 140), lv: "" } : { t: "Could not read the video jobs", s: "", lv: "r" }];
  const grp = new Map(); (x.oblig || []).filter(o => o.status === "open" && o.due_at && ms(o.due_at) < now + DAY).forEach(o => { const late = ms(o.due_at) < now, k = `${late}|${(o.clients && o.clients.name) || "?"}|${o.kind}`; (grp.get(k) || grp.set(k, []).get(k)).push(o); });
  const dl = [...grp.values()].map(v => { const o = v[0], late = ms(o.due_at) < now, c = (o.clients && o.clients.name) || "?";
    return { t: v.length > 1 ? `${c}: ${v.length} ${KIND[o.kind] || o.kind}${late ? " late" : " due"}` : `${c}: ${o.title}`, s: late ? `late by ${ago1(o.due_at)}` : `due in ${ago2(ms(o.due_at) - now)}`, lv: late ? "r" : "", at: ms(o.due_at) }; }).sort((a, b) => a.at - b.at);
  (x.jobs || []).filter(j => j.status === "failed").forEach(j => dl.push({ t: `Job failed: ${j.title || j.id}`, s: `${ago1(j.updated_at)} ago`, lv: "r" }));
  if (!x.oblig) dl.unshift({ t: "Could not read the deadlines", s: "", lv: "r" });
  if (!x.jobs) dl.unshift({ t: "Could not read the AI jobs", s: "", lv: "r" });
  if (x.jobsOk === false) dl.unshift({ t: "The last AI job sync failed", s: "the jobs below can be out of date", lv: "r" });
  const run = (x.jobs || []).filter(j => j.status === "running"); if (run.length) dl.push({ t: `${run.length} AI job${run.length > 1 ? "s" : ""} running`, s: cut2(run.map(j => j.title || j.id).join(" · "), 140), lv: "" });
  const B = [["alarms", "Alarms", al, lead, 40, "No alarm is on."], ["needs", "Needs you", need, ms(x.at), 15, "Nothing waits for a founder."],
    ["tabs", "Claude tabs on the Mac", tabs, agAt, 15, "No tab is open."], ["usage", "Plan usage", usage, agAt, 15, ""], ["mac", "This Mac", mac, mr ? ms(mr.updated_at) : 0, 15, ""], ["dead", "Next 24 hours", dl, ms(x.jobsAt), 40, "Nothing due."]];
  return B.map(([key, title, rows, at, lim, ok]) => ({ key, title, rows, at, lim, ok, red: rows.some(r => r.lv === "r") || now - at > lim * MIN }));
}
const KIND = { video: "videos", posting_day: "posts", promise: "promises", report: "reports", renewal: "renewals", onboarding: "onboardings", posting_setup: "posting setups" };
const ago2 = d => hrs(Math.max(0, d) / 36e5);
const asOf = (at, lim, now) => !at ? "no data yet" : now - at < 90e3 ? "as of now" : `as of ${ago2(now - at)} ago${now - at > lim * MIN ? " · OLD DATA" : ""}`;
function roomHtml(blocks, now, esc) {
  const li = r => `<li class="${r.lv ? "cr-" + r.lv : ""}${r.on ? " cr-on" : ""}"><span><b>${esc(r.t)}</b>${r.s ? `<small>${esc(r.s)}</small>` : ""}</span>${r.a || ""}</li>`;
  return `<section class="cr" aria-label="Control Room">${blocks.map(b => { const bad = b.rows.filter(r => r.lv === "r").length, top = b.rows.slice(0, 5), more = b.rows.slice(5);
    return `<div class="card sp-card cr-b${b.red ? " cr-red" : ""}" data-key="${b.key}" data-at="${b.at}" data-lim="${b.lim}" data-bad="${bad}"><header><h2 class="aw-h">${esc(b.title)}</h2><span class="cr-at">${esc(asOf(b.at, b.lim, now))}</span></header>
      ${b.rows.length ? `<ul class="aw-list cr-ls">${top.map(li).join("")}</ul>${more.length ? `<details class="w2-fold cr-more"><summary>${more.length} more</summary><ul class="aw-list cr-ls">${more.map(li).join("")}</ul></details>` : ""}` : `<p class="mut aw-none">${esc(b.ok)}</p>`}</div>`; }).join("")}</section>`;
}
/* an open page keeps telling the truth: the ages move every 30 s, a block goes red when its data gets old, and the page reads again every 5 min */
let TICK = Date.now();
if (typeof setInterval === "function" && typeof document !== "undefined") setInterval(() => {
  const el = document.querySelectorAll(".cr-b[data-at]"), now = Date.now(); if (!el.length) { TICK = now; return; }
  el.forEach(e => { const at = +e.dataset.at, lim = +e.dataset.lim; e.querySelector(".cr-at").textContent = asOf(at, lim, now); e.classList.toggle("cr-red", +e.dataset.bad > 0 || now - at > lim * MIN); });
  if (!document.hidden && now - TICK > 5 * MIN) { TICK = now; dispatchEvent(new CustomEvent("beju:live", { detail: { table: "ai_jobs" } })); }
}, 30000);
const cut2 = (t, n) => { t = String(t || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };

async function load(A) {
  const since = new Date(Date.now() - DAY).toISOString();
  const wk0 = new Date(Date.now() - 35 * DAY).toISOString().slice(0, 10), soon = new Date(Date.now() + 7 * DAY).toISOString(),
    back = new Date(Date.now() - 14 * DAY).toISOString();
  const [h, j, sc, ob] = await Promise.all([
    A.sb().from("ai_handoffs").select("id,from_side,to_side,title,detail,lead_email,client,due_at,status,claimed_by,claim_expires_at,result,link,created_at,updated_at,done_at")
      .or(`status.in.(open,claimed,blocked),done_at.gte.${since}`).order("due_at", { ascending: true, nullsFirst: false }).limit(200),
    A.sb().from("ai_jobs").select("id,side,lane,title,status,started_at,updated_at,seen_at,last_line,link")
      .or(`status.in.(queued,running),updated_at.gte.${since}`).order("updated_at", { ascending: false }).limit(200),
    A.sb().from("scorecard_weekly").select("week_start,metric,label,value,display,target,status,detail,source,computed_at")
      .gte("week_start", wk0).order("week_start", { ascending: true }).limit(200),
    A.sb().from("obligations").select("id,kind,title,due_at,owner,status,proof,note,handoff_id,clients(name)")
      .or(`and(status.eq.missed,due_at.gte.${back}),and(status.eq.open,due_at.lte.${soon})`).order("due_at", { ascending: true }).limit(200),
  ]);
  /* 12-22: one failed read never takes the whole page down: its block says so in red */
  const miss = [[h, "hand-offs"], [j, "AI jobs"], [sc, "scorecard"], [ob, "obligations"]].filter(([r]) => r.error).map(x => x[1]);
  if (miss.length === 4) throw h.error;
  const ex = await A.sb().from("experiment_summary").select("experiment,arm,n,exposed,paid_14d,rate_pct,immature,mature,paid_14d_mature,first_exposed,arm_mismatch")
    .order("experiment").order("arm").limit(50);   // optional: the page still loads if the view is missing
  /* 12-19 wave 2: "Waiting on a founder" uses the same queue as Needs your OK (approvals + reply drafts), so the counts match */
  const [ap, dr] = await Promise.all([A.all("approvals", "*", q => q.in("status", ["pending", "held"])).catch(() => null), A.all("drafts_waiting", "*").catch(() => null)]);
  /* 12-22 Control Room: a read that fails gives null = a red line on its block, never an empty "all good" */
  const rd = q => Promise.resolve(q).then(r => r.error ? null : r.data || [], () => null);
  const [alerts, launchd, hb, agents] = await Promise.all([
    rd(A.sb().from("ops_alerts").select("key,text,opened_at,closed_at").is("closed_at", null).limit(50)),
    rd(A.sb().from("launchd_state").select("label,running,last_exit,seen_at").limit(300)),
    rd(A.sb().from("sync_status").select("name,ran_at,ok").or("name.like.hb:%,name.eq.ai_jobs").limit(50)),
    rd(A.sb().from("agent_status").select("id,title,state,progress,since,detail,updated_at").eq("machine", "simas").eq("kind", "tab").limit(80))]);
  return { alerts, launchd, hb, agents, miss, handoffs: h.data || [], jobs: j.data || [], score: sc.data || [], oblig: ob.data || [], exp: ex.error ? null : (ex.data || []),
    ap, dr, at: new Date().toISOString() };
}

function view(d, A) {
  const { esc } = A, now = Date.now();
  const shut = h => h.status === "done" || h.status === "cancelled";   // 12-19 r7 #8: cancelled is not open (same as Supervisor's "AI tasks open")
  const open = d.handoffs.filter(h => !shut(h)), done = d.handoffs.filter(shut);
  const late = h => h.due_at && new Date(h.due_at) < now;
  const over = open.filter(late);
  /* 12-19 r7 #8/#43: one rule with Supervisor and Today: last sign of life = the later of updated_at and seen_at; running + quiet 2 h+ is not "running now" */
  const seen = j => Math.max(j.updated_at ? +new Date(j.updated_at) : 0, j.seen_at ? +new Date(j.seen_at) : 0);
  const quiet = j => j.status === "running" && (now - seen(j)) / 36e5 > QUIET_H;
  const run = d.jobs.filter(j => j.status === "running" && !quiet(j)), runQ = d.jobs.filter(quiet);
  const failed = d.jobs.filter(j => j.status === "failed");
  const hStatus = h => h.status === "blocked" ? `<span class="chip r">blocked</span>`
    : h.status === "claimed" ? `<span class="chip o">claimed · ${esc(h.claimed_by || "?")}</span>`
    : h.status === "done" ? `<span class="chip g">done</span>` : h.status === "cancelled" ? `<span class="chip">cancelled</span>` : `<span class="chip">open · not claimed</span>`;
  const hRow = h => {
    const who = [h.client, h.lead_email].filter(Boolean).join(" · "), link = safe(h.link);
    const note = h.status === "blocked" || h.status === "done" ? h.result : h.detail;
    return `<tr class="${late(h) && !shut(h) ? "aw-late" : ""}">
      <td class="aw-dir"><b>${esc(SIDE[h.from_side] || h.from_side)}</b> → <b>${esc(SIDE[h.to_side] || h.to_side)}</b><span class="sub">#${esc(h.id)}</span></td>
      <td><b>${esc(h.title)}</b>${who ? `<span class="sub">${esc(who)}</span>` : ""}${note ? `<span class="sub aw-note">${h.status === "blocked" ? "Why: " : ""}${esc(note)}</span>` : ""}</td>
      <td>${hStatus(h)}</td>
      <td class="aw-due">${shut(h) ? `<span class="sub">${esc(h.status)} ${esc(ago(h.done_at))}</span>` : h.due_at ? `${esc(when(h.due_at))}${late(h) ? `<span class="sub dn">overdue ${esc(hrs((now - new Date(h.due_at)) / 36e5))}</span>` : ""}` : `<span class="mut">no due time</span>`}</td>
      <td>${link ? `<a class="act" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Open</a>` : ""}</td></tr>`;
  };
  const jStatus = j => j.status === "running" ? `<span class="chip ${quiet(j) ? "o" : "g"}">${quiet(j) ? `running · quiet ${esc(hrs((now - seen(j)) / 36e5))}` : "running"}</span>`
    : j.status === "queued" ? `<span class="chip">queued</span>` : j.status === "failed" ? `<span class="chip r">failed</span>` : `<span class="chip">done</span>`;
  const jRow = j => { const link = safe(j.link);
    return `<tr class="${j.status === "failed" ? "aw-late" : ""}">
      <td class="aw-dir"><b>${esc(SIDE[j.side] || j.side)}</b><span class="sub">${esc(j.lane)}</span></td>
      <td><b>${esc(j.title || j.id)}</b>${j.last_line ? `<span class="sub aw-note aw-mono">${esc(j.last_line)}</span>` : ""}</td>
      <td>${jStatus(j)}</td>
      <td class="aw-due">${esc(when(j.started_at))}<span class="sub">updated ${esc(ago(j.updated_at))}</span></td>
      <td>${link ? `<a class="act" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Open</a>` : ""}</td></tr>`; };
  const RANK = { running: 0, queued: 1, failed: 2, done: 3 };
  const jobs = d.jobs.slice().sort((a, b) => RANK[a.status] - RANK[b.status] || String(b.updated_at).localeCompare(String(a.updated_at)));
  const head = `<thead><tr><th>Who</th><th>What</th><th>Status</th><th>When</th><th></th></tr></thead>`;
  // Scorecard (12-19 Astra #5): metric rows x the last 4 weeks; colour = status vs target, hover = detail
  const weeks = [...new Set(d.score.map(r => r.week_start))].sort().slice(-4);
  const ORDER = ["sample_paid_14d", "positive_reply_rate", "reply_20min", "missed_replies", "video_first_pass", "obligations_on_time",
    "leads_pushed_day", "bounce_rate", "duplicate_sends", "mrr"];
  const metrics = [...new Map(d.score.map(r => [r.metric, r])).values()]
    .sort((a, b) => (ORDER.indexOf(a.metric) + 1 || 99) - (ORDER.indexOf(b.metric) + 1 || 99));
  const SC = { g: "g", a: "o", r: "r" };
  const cell = r => !r ? `<span class="mut">—</span>`
    : r.status === "na" ? `<span class="mut" title="${esc(r.detail || "")}">n/a</span>`
    : `<span class="chip${SC[r.status] ? " " + SC[r.status] : ""}" title="${esc((r.status === "imm" ? "Not judged yet. " : "") + (r.detail || ""))}">${esc(r.display || "")}${r.status === "imm" ? " · open" : ""}</span>`;
  const wkLabel = w => new Date(w + "T12:00:00Z").toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
  const cur = weeks[weeks.length - 1];
  const scRow = m => { const by = Object.fromEntries(d.score.filter(r => r.metric === m.metric).map(r => [r.week_start, r]));
    const last = by[cur] || m;
    return `<tr><td><b>${esc(m.label)}</b><span class="sub">${esc(last.source || "")}</span></td><td class="aw-due">${esc(m.target || "")}</td>
      ${weeks.map(w => `<td class="aw-sc">${cell(by[w])}</td>`).join("")}</tr>`; };
  const na = metrics.map(m => d.score.find(r => r.metric === m.metric && r.week_start === cur)).filter(r => r && r.status === "na");
  const reds = metrics.map(m => d.score.find(r => r.metric === m.metric && r.week_start === cur)).filter(r => r && r.status === "r").length;
  // Live sales experiments (12-19 Astra #6): one row per arm; immature until the 14-day window has closed for every exposed lead
  const EXP = { FIX1: "FIX1: pay link with sample (Simas side)", BENAS_NOLINK: "Benas-side samples (no link, not in FIX1)",
    PRICE: "Price test (ARM P2 vs CTRL)", FIX4: "FIX4: warm re-ask (now vs 01-05)" };
  const exRow = e => `<tr><td><b>${esc(EXP[e.experiment] || e.experiment)}</b></td><td><b>${esc(e.arm)}</b></td><td>${esc(e.n)}</td><td>${esc(e.exposed)}</td>
    <td>${esc(e.paid_14d)}</td><td>${e.rate_pct == null ? `<span class="mut">—</span>` : esc(e.rate_pct + "%")}</td>
    <td>${e.immature ? `<span class="chip" title="${esc(`14-day window still open. Mature leads: ${e.mature}, paid among them: ${e.paid_14d_mature}.`)}">immature</span>` : `<span class="chip g">mature</span>`}${e.arm_mismatch ? ` <span class="chip r" title="tag arm differs from the hash arm">${esc(e.arm_mismatch)} mismatch</span>` : ""}</td></tr>`;
  const expSec = d.exp == null ? `<p class="sp-note">Experiments: view experiment_summary could not be read.</p>`
    : `<h3 class="aw-h">Live experiments: paid within 14 days of exposure</h3><div class="sp-scroll"><table class="sp-tbl aw-tbl">
    <thead><tr><th>Experiment</th><th>Arm</th><th>Leads</th><th>Exposed</th><th>Paid 14 d</th><th>Rate</th><th>Status</th></tr></thead>
    <tbody>${d.exp.filter(e => !String(e.experiment).startsWith("COLD_")).map(exRow).join("") || `<tr><td colspan="7" class="mut">No experiment leads yet.</td></tr>`}</tbody></table></div>
    <p class="sp-note">View experiment_summary over experiment_assignments (scripts/threads_ingest.py, hourly). Exposed = first send carrying the treatment (CRM tag or the pay link in the thread). Paid = a payment (aliases via clients.emails, refunds out) within 14 days of exposure. Rate = paid / exposed. "Immature" until 14 days have passed since the last exposure: do not call a winner. Cold email tests are on Money, Where it comes from.</p>`;
  const scoreSec = `<section class="card sp-card"><h2 class="aw-h">Scorecard: the 10/10 targets, last 4 weeks</h2>
    <div class="sp-scroll"><table class="sp-tbl aw-tbl"><thead><tr><th>Metric</th><th>Target</th>${weeks.map(w => `<th>${esc(wkLabel(w))}${w === cur ? " (this week)" : ""}</th>`).join("")}</tr></thead>
    <tbody>${metrics.map(scRow).join("") || `<tr><td colspan="6" class="mut">No scorecard rows yet (scripts/scorecard.py).</td></tr>`}</tbody></table></div>
    <p class="sp-note">Table scorecard_weekly, rebuilt hourly by scripts/scorecard.py. Weeks start Monday. Green = on target, amber = close, red = off, grey = no target or not judged yet. Hover a value for how it was counted.${reds ? ` This week: ${reds} red.` : ""}</p>
    ${expSec}
    ${na.length ? `<p class="sp-note">Source missing this week: ${na.map(r => `<b>${esc(r.label)}</b>: ${esc(r.detail || "")}`).join(" · ")}</p>` : ""}</section>`;
  // Obligations (12-19 Astra #4): overdue / missed / due within 7 days
  const oState = o => o.status === "missed" ? `<span class="chip r">missed</span>`
    : o.due_at && new Date(o.due_at) < now ? `<span class="chip r">overdue${o.handoff_id ? ` · hand-off #${esc(o.handoff_id)}` : ""}</span>`
    : `<span class="chip">open</span>`;
  const oRow = o => { const proof = safe(o.proof);
    return `<tr class="${o.status === "missed" || (o.due_at && new Date(o.due_at) < now) ? "aw-late" : ""}">
      <td class="aw-dir"><b>${esc((o.clients && o.clients.name) || "?")}</b><span class="sub">${esc(o.kind)} · ${esc(o.owner)}</span></td>
      <td><b>${esc(o.title)}</b>${o.note ? `<span class="sub aw-note">${esc(o.note)}</span>` : ""}${o.proof && !proof ? `<span class="sub aw-note">${esc(o.proof)}</span>` : ""}</td>
      <td>${oState(o)}</td><td class="aw-due">${esc(when(o.due_at))}</td>
      <td>${proof ? `<a class="act" href="${esc(proof)}" target="_blank" rel="noopener noreferrer">Proof</a>` : ""}</td></tr>`; };
  const obRed = d.oblig.filter(o => o.status === "missed" || (o.due_at && new Date(o.due_at) < now)).length;
  const obSec = `<section class="card sp-card"><h2 class="aw-h">Obligations from payments: late and next 7 days${obRed ? ` · <span class="dn">${obRed} red</span>` : ""}</h2>
    <div class="sp-scroll"><table class="sp-tbl aw-tbl">${head}<tbody>${d.oblig.map(oRow).join("") || `<tr><td colspan="5" class="mut">Nothing late, nothing due in 7 days.</td></tr>`}</tbody></table></div>
    <p class="sp-note">Table obligations, made from each payment's plan by scripts/obligations_from_payments.py (hourly). An overdue item gets one hand-off to its owner's side and stays here until it is done (with proof), missed or waived. Missed items stay 14 days.</p></section>`;
  /* 12-19 wave 2 SIMAS "too much info": two plain answers on top, every detail folded below */
  const vday = t => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vilnius", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
  const today = vday(now), isToday = t => !!t && vday(t) === today;
  const fold = (title, body, open) => `<details class="w2-fold aw-fold"${open ? " open" : ""}><summary>${title}</summary>${body}</details>`;
  const sideCol = side => { const J = d.jobs.filter(j => (j.side || "simas") === side), T = J.filter(j => isToday(j.updated_at)).sort((a, b) => RANK[a.status] - RANK[b.status] || String(b.updated_at).localeCompare(String(a.updated_at)));
    const dn = T.filter(j => j.status === "done").length, fl = T.filter(j => j.status === "failed").length, wk = J.filter(j => j.status === "running" && !quiet(j)).length;
    const hd = d.handoffs.filter(h => h.status === "done" && isToday(h.done_at) && (h.claimed_by ? String(h.claimed_by).startsWith(side) : h.to_side === side)).length;
    return `<div class="aw-side"><h3>${esc(SIDE[side])}'s Claude</h3>
      <div class="aw-nums"><span><b>${dn}</b>done</span><span class="${fl ? "dn" : ""}"><b>${fl}</b>failed</span><span><b>${wk}</b>working now</span><span><b>${hd}</b>hand-offs done</span></div>
      ${T.length ? fold(`See ${T.length} job${T.length > 1 ? "s" : ""}`, `<ul class="aw-list">${T.slice(0, 40).map(j => `<li><span>${esc(j.title || j.id)}</span>${jStatus(j)}<small>${esc(ago(j.updated_at))}</small></li>`).join("")}</ul>`) : `<p class="mut aw-none">Nothing reported today.</p>`}</div>`; };
  const AQ = window.BEJU_APPROVALS && d.ap && d.dr ? window.BEJU_APPROVALS.queue({ approvals: d.ap, drafts: d.dr, pipeline: (window.BEJU_CRM_REPLIES && window.BEJU_CRM_REPLIES.raw && window.BEJU_CRM_REPLIES.raw.pipeline) || [] }).items : null;
  const blocked = open.filter(h => h.status === "blocked");
  /* same rule as Supervisor's "Needs you": a tab (side + lane) whose job failed in 24 h and that has not run since */
  const LANE = { hub: "HQ", hq: "HQ", autopilot: "Autopilot", video: "Video editor", scraper: "Scraper", build: "Build tab", middleman: "Middleman" };
  const stuck = [...new Set(d.jobs.map(j => (j.side || "simas") + ":" + (j.lane || "other")))].map(k => { const [sd, ln] = k.split(":"), J = d.jobs.filter(j => (j.side || "simas") === sd && (j.lane || "other") === ln);
    const f = J.filter(j => j.status === "failed").sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
    return f.length && !J.some(j => (j.status === "running" || j.status === "queued") && !quiet(j)) ? { sd, ln, f } : null; }).filter(Boolean);
  const wait = (AQ || []).map(x => ({ t: x.title, s: `asked by ${x.requester} · ${ago(x.at)}${x.status === "held" ? " · on hold" : ""}`, a: `<a class="act" href="?p=approvals&amp;id=${esc(encodeURIComponent(x.link))}" data-hb-p="approvals" data-hb-x="id=${esc(encodeURIComponent(x.link))}">Review</a>`, at: x.at }))
    .concat(stuck.map(x => ({ t: `${SIDE[x.sd] || x.sd}'s ${LANE[x.ln] || x.ln} could not finish: ${x.f[0].title || x.f[0].id}`, s: `${x.f.length} failed in 24 h · last ${ago(x.f[0].updated_at)}`, a: `<a class="act" href="?p=claudes&amp;s=${esc(x.sd)}" data-hb-p="claudes" data-hb-x="s=${esc(x.sd)}">See</a>`, at: x.f[0].updated_at })))
    .concat(blocked.map(h => ({ t: `${SIDE[h.to_side] || h.to_side}'s Claude is stuck: ${h.title}`, s: `${h.result ? "Why: " + cut2(h.result, 140) + " · " : ""}since ${ago(h.updated_at || h.created_at)}`, a: "", at: h.updated_at })))
    .sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const js = (d.hb || []).find(r => r.name === "ai_jobs") || {}, bad = n => (d.miss || []).includes(n);
  const blocks = room({ alerts: d.alerts, launchd: d.launchd, hb: d.hb, agents: d.agents, waiting: AQ ? wait : null, oblig: bad("obligations") ? null : d.oblig, jobs: bad("AI jobs") ? null : d.jobs, jobsAt: js.ran_at, jobsOk: js.ok, miss: d.miss, at: d.at }, now);
  /* 12-19 round 4 (r4-pages): headline row from the numbers below (DS.md) */
  const I = n => window.BEJU_ICON ? window.BEJU_ICON(n) : "";
  const hl = (icon, tone, label, n, sub) => `<div class="ds-card ds-headline" data-tone="${tone}" data-tilt="3"><span class="ds-hl-label"><i class="ds-ico" data-tone="${tone}">${I(icon)}</i><span>${esc(label)}</span></span><b class="ds-hl-num" data-count="aw.${icon}">${n}</b><span class="ds-hl-foot">${sub ? `<span class="ds-hl-sub">${sub}</span>` : ""}</span></div>`;
  return `<div class="aw-wrap ds-page r4-pg">${roomHtml(blocks, now, esc)}
  ${(d.miss || []).length ? `<p class="cr-miss">Could not read: ${esc(d.miss.join(", "))}. Those lists below are not complete.</p>` : ""}
  ${fold("What each AI did today", `<div class="ds-hrow" data-stagger>
    ${hl("flag", wait.length ? "watch" : "ok", "Waiting on you", AQ ? wait.length : "—", AQ ? "big to-dos not counted: see Supervisor" : "could not read")}
    ${hl("bolt", "info", "AI jobs running now", run.length, runQ.length ? `${runQ.length} quiet ${QUIET_H} h+ not counted` : "")}
    ${hl("alert", failed.length ? "risk" : "ok", "AI jobs failed, 24 h", failed.length, "not cron runs: those are on Automations")}
    ${hl("arrow", over.length ? "watch" : "neutral", "Hand-offs open", open.length, over.length ? `<span class="r4-bad">${over.length} overdue</span>` : "")}
  </div>
  <section class="card sp-card"><div class="aw-sides">${sideCol("simas")}${sideCol("benas")}</div></section>`)}
  ${fold(`Hand-offs between the Claudes · ${open.length} open${over.length ? `, ${over.length} overdue` : ""}`, `<div class="sp-scroll"><table class="sp-tbl aw-tbl">${head}<tbody>${open.concat(done).map(hRow).join("") || `<tr><td colspan="5" class="mut">No open hand-offs.</td></tr>`}</tbody></table></div>
    <p class="sp-note">Table ai_handoffs. Done ones stay 24 h.</p>`)}
  ${fold(`All agent jobs, last 24 h · ${run.length} running${runQ.length ? `, ${runQ.length} quiet` : ""}, ${failed.length} failed`, `<div class="sp-scroll"><table class="sp-tbl aw-tbl">${head}<tbody>${jobs.map(jRow).join("") || `<tr><td colspan="5" class="mut">No job ran in the last 24 h.</td></tr>`}</tbody></table></div>
    <p class="sp-note">Table ai_jobs. "Quiet" = running with no update or heartbeat (seen_at) for ${QUIET_H} h+.</p>`)}
  ${fold(`Scorecard and experiments${reds ? ` · ${reds} red this week` : ""}`, scoreSec)}
  ${fold(`Obligations, late and next 7 days${obRed ? ` · ${obRed} red` : ""}`, obSec)}</div>`;
}

(window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {}).ai = {
  title: "AI work", head: ["AI <em class=\"sf\">work</em>", "Is anything broken, and what needs you."],
  src: () => ["ops_alerts, launchd_state, agent_status, ai_jobs, obligations + 4 more", null], load, view, room
};
})();
