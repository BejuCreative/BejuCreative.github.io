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
  for (const r of [h, j, sc, ob]) if (r.error) throw r.error;
  const ex = await A.sb().from("experiment_summary").select("experiment,arm,n,exposed,paid_14d,rate_pct,immature,mature,paid_14d_mature,first_exposed,arm_mismatch")
    .order("experiment").order("arm").limit(50);   // optional: the page still loads if the view is missing
  /* 12-19 wave 2: "Waiting on a founder" uses the same queue as Needs your OK (approvals + reply drafts), so the counts match */
  const [ap, dr] = await Promise.all([A.all("approvals", "*", q => q.in("status", ["pending", "held"])).catch(() => null), A.all("drafts_waiting", "*").catch(() => null)]);
  return { handoffs: h.data || [], jobs: j.data || [], score: sc.data || [], oblig: ob.data || [], exp: ex.error ? null : (ex.data || []),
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
    <tbody>${d.exp.map(exRow).join("") || `<tr><td colspan="7" class="mut">No experiment leads yet.</td></tr>`}</tbody></table></div>
    <p class="sp-note">View experiment_summary over experiment_assignments (scripts/threads_ingest.py, hourly). Exposed = first send carrying the treatment (CRM tag or the pay link in the thread). Paid = a payment (aliases via clients.emails, refunds out) within 14 days of exposure. Rate = paid / exposed. "Immature" until 14 days have passed since the last exposure: do not call a winner.</p>`;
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
  const AQ = window.BEJU_APPROVALS && d.ap ? window.BEJU_APPROVALS.queue({ approvals: d.ap, drafts: d.dr, pipeline: (window.BEJU_CRM_REPLIES && window.BEJU_CRM_REPLIES.raw && window.BEJU_CRM_REPLIES.raw.pipeline) || [] }).items : null;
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
  const waitSec = `<section class="card sp-card"><h2 class="aw-h">Waiting on a founder${wait.length ? ` · ${wait.length}` : ""}</h2>
    ${wait.length ? `<ul class="aw-list aw-wait">${wait.slice(0, 15).map(x => `<li><span><b>${esc(x.t)}</b><small>${esc(x.s)}</small></span>${x.a}</li>`).join("")}</ul>${wait.length > 15 ? `<p class="sp-note">${wait.length - 15} more in Needs your OK.</p>` : ""}`
      : `<p class="mut aw-none">${AQ ? "Nothing waits for a founder." : "Could not read Needs your OK."}</p>`}
    <p class="sp-note">Approvals, stuck hand-offs and tabs that could not finish. Big to-dos are on <a href="?p=supervisor" data-hb-p="supervisor">Supervisor</a>.</p></section>`;
  /* 12-19 round 4 (r4-pages): headline row from the numbers below (DS.md) */
  const I = n => window.BEJU_ICON ? window.BEJU_ICON(n) : "";
  const hl = (icon, tone, label, n, sub) => `<div class="ds-card ds-headline" data-tone="${tone}" data-tilt="3"><span class="ds-hl-label"><i class="ds-ico" data-tone="${tone}">${I(icon)}</i><span>${esc(label)}</span></span><b class="ds-hl-num" data-count="aw.${icon}">${n}</b><span class="ds-hl-foot">${sub ? `<span class="ds-hl-sub">${sub}</span>` : ""}</span></div>`;
  return `<div class="aw-wrap ds-page r4-pg"><div class="ds-hrow" data-stagger>
    ${hl("flag", wait.length ? "watch" : "ok", "Waiting on you", AQ ? wait.length : "—", AQ ? "big to-dos not counted: see Supervisor" : "could not read")}
    ${hl("bolt", "info", "AI jobs running now", run.length, runQ.length ? `${runQ.length} quiet ${QUIET_H} h+ not counted` : "")}
    ${hl("alert", failed.length ? "risk" : "ok", "AI jobs failed, 24 h", failed.length, "not cron runs: those are on Automations")}
    ${hl("arrow", over.length ? "watch" : "neutral", "Hand-offs open", open.length, over.length ? `<span class="r4-bad">${over.length} overdue</span>` : "")}
  </div>
  <section class="card sp-card"><h2 class="aw-h">What each AI did today</h2><div class="aw-sides">${sideCol("simas")}${sideCol("benas")}</div></section>
  ${waitSec}
  ${fold(`Hand-offs between the Claudes · ${open.length} open${over.length ? `, ${over.length} overdue` : ""}`, `<div class="sp-scroll"><table class="sp-tbl aw-tbl">${head}<tbody>${open.concat(done).map(hRow).join("") || `<tr><td colspan="5" class="mut">No open hand-offs.</td></tr>`}</tbody></table></div>
    <p class="sp-note">Table ai_handoffs. Done ones stay 24 h.</p>`)}
  ${fold(`All agent jobs, last 24 h · ${run.length} running${runQ.length ? `, ${runQ.length} quiet` : ""}, ${failed.length} failed`, `<div class="sp-scroll"><table class="sp-tbl aw-tbl">${head}<tbody>${jobs.map(jRow).join("") || `<tr><td colspan="5" class="mut">No job ran in the last 24 h.</td></tr>`}</tbody></table></div>
    <p class="sp-note">Table ai_jobs. "Quiet" = running with no update or heartbeat (seen_at) for ${QUIET_H} h+.</p>`)}
  ${fold(`Scorecard and experiments${reds ? ` · ${reds} red this week` : ""}`, scoreSec)}
  ${fold(`Obligations, late and next 7 days${obRed ? ` · ${obRed} red` : ""}`, obSec)}</div>`;
}

(window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {}).ai = {
  title: "AI work", head: ["AI <em class=\"sf\">work</em>", "What each AI did today, and what waits on you."],
  src: () => ["ai_handoffs, ai_jobs, scorecard_weekly, experiment_summary, obligations", null], load, view
};
})();
