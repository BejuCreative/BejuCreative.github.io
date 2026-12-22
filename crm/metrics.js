/* BEJÚ CRM: the number rules in ONE place (12-12, Simas: "every number linked with an API so it doesn't lie").
   Pure functions only: no DOM, no network, no clock except the `now` you pass in. crm.js, side.js and the node tests
   (the node tests) all call these, so the page and the tests cannot drift apart. The tests are NOT in this site repo (it is published as-is):
   they live next to the staged copy in beju-build/crm-port-1212-tests (metrics.test.js for node, run.py + bt_fix_merged.py for the browser).
   Loaded before crm.js as window.BEJU_METRICS; also a CommonJS module for node. */
(function (root) {
"use strict";

/* ---------- freshness (B) ----------
   INTERVAL_MIN = how often the writer of that source runs. A number is STALE when its as-of time is older than 2 x that interval.
   (sync_status.max_age_min is NOT used: it is the job's alarm limit, 25 h for new_lead_target, far looser than 2 x the interval.) */
const STALE_X = 2;
const INTERVAL_MIN = {
  metrics: 15,       // crm_panels 'metrics' (crm_panels_sync.py, launchd 15 min)
  instantly: 10,     // campaign_live, inbox_live, campaign_daily (instantly-sync edge function)
  replies: 10,       // reply_queue, needs_attention (ops-sync)
  interested: 10,    // interested_leads (ops-sync)
  sheet: 5,          // pipeline / samples (ops-sync 'sheet' job)
  payments: 60,      // payments (crm_sync.py hourly; stripe-webhook is faster but not guaranteed)
  deliveries: 15,    // deliveries (Drive walk)
  kpi: 10,           // kpi_daily
  target: 30,        // sync_status 'new_lead_target' (new_lead_target.py: NOT scheduled today, so it will show stale until it is)
  finance: 15,       // finance_snapshot (finance-sync)
  health: 1440,      // client_health (daily 09:00)
  read: 5,           // tables with no sync job (tasks, calls, desk): as old as this page's last good full read (it reads every 5 min)
  leadAdds: 60,      // lead_adds (crm_sync.py hourly)
};
const ageText = min => min < 1 ? "just now" : min < 60 ? Math.round(min) + " min" : min < 2880 ? Math.round(min / 60) + " h" : Math.round(min / 1440) + " d";
const hhmm = (iso, tz) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz || "Europe/Vilnius" }).format(new Date(iso));
/* asOf: ISO time the SOURCE was read. Returns { known, ageMin, stale, text }. No time = unknown = stale (never presented as current). */
function freshness(asOf, intervalMin, now) {
  const t = asOf ? +new Date(asOf) : NaN, n = now == null ? Date.now() : +new Date(now);
  if (!isFinite(t)) return { known: false, ageMin: null, stale: true, text: "as of unknown" };
  const ageMin = Math.max(0, (n - t) / 6e4), stale = ageMin > STALE_X * intervalMin;
  return { known: true, ageMin, stale, text: stale ? "stale " + ageText(ageMin) : "as of " + hhmm(t), at: t };
}
/* the OLDEST of several sources decides (a card is only as fresh as its slowest number) */
function freshest(list, now) {   // list = [[asOfIso, intervalMin], ...]
  const fs = list.map(([a, i]) => freshness(a, i, now)), bad = fs.filter(f => f.stale);
  return bad.sort((x, y) => (y.ageMin == null ? Infinity : y.ageMin) - (x.ageMin == null ? Infinity : x.ageMin))[0] || fs.reduce((o, f) => (!o || f.at < o.at ? f : o), null) || freshness(null, 1, now);
}

/* the OLDEST contributing source decides what a number's as-of says: deps = [keys], src = { key: [asOfIso, intervalMin] }.
   Any stale or unknown dependency makes the number stale; the text names the oldest one (unknown first). */
function combine(deps, src, now) {
  const parts = deps.map(n => ({ n, f: src && src[n] ? freshness(src[n][0], src[n][1], now) : freshness(null, 1, now) })), bad = parts.filter(p => p.f.stale);
  const rank = p => p.f.known ? p.f.ageMin : Infinity, pool = bad.length ? bad : parts, worst = pool.slice().sort((a, b) => rank(b) - rank(a))[0] || null;
  return { stale: bad.length > 0 || !parts.length, known: !!worst && worst.f.known, worst, parts, ageMin: worst ? worst.f.ageMin : null, at: worst ? worst.f.at : null, text: worst ? worst.f.text : "as of unknown" };
}
/* oldest timestamp of a set of rows (a table is only as fresh as its slowest row); one row without a time = unknown (null); no rows = null */
function oldestAsOf(rows, field) {
  if (!rows || !rows.length) return null; let m = Infinity;
  for (const r of rows) { const t = r && r[field || "updated_at"] ? +new Date(r[field || "updated_at"]) : NaN; if (!isFinite(t)) return null; if (t < m) m = t; }
  return new Date(m).toISOString();
}
/* the dependencies of every number, named once. crm.js (Home cards, hero, summary row) and active.js (Today strip) both read this. */
const DEPS = {
  hero: ["payments", "metrics", "sheet", "target"], summary: ["payments", "metrics", "camps", "replies", "target"],
  replies: ["replies"], overdue: ["read"], calls: ["read"], samples: ["sheet", "read"], money: ["payments", "read"],
  leadsMetrics: ["metrics"], leadsDaily: ["camps"], target: ["target"],
};

/* ---------- A4: new-lead target. ONE source: sync_status 'new_lead_target' (written by scripts/new_lead_target.py).
   detail starts with the number ("375 (cap 375; half of 1030); possible 402"). No row / no number = null = the page says "unknown". ---------- */
function parseTarget(row) {
  if (!row) return { value: null, asOf: null };
  const v = parseInt(String(row.detail || ""), 10);
  return { value: v > 0 ? v : null, asOf: row.ran_at || null };
}
/* streak = days in a row with new leads at or above the target. Only meaningful against a known target; unknown = null (no made-up bar). */
function streak(series, target) {   // series: oldest to newest, last = today, each { nw }
  if (!target) return null;
  const n = series.length; let s = series[n - 1].nw >= target ? 1 : 0;
  for (let i = n - 2; i >= 0 && series[i].nw >= target; i--) s++;
  return s;
}

/* ---------- A2: positives. ONE definition: leads Instantly currently marks Interested = interested_leads rows. ---------- */
function positives(interested, dayOf, today, addDays) {
  if (!Array.isArray(interested)) return null;   // read failed = no data (never a 0); an EMPTY successful read is a real 0
  const rows = interested, dayRow = x => dayOf(x.interest_changed_at || x.last_reply_at || x.created_at);
  const on = d => rows.filter(x => dayRow(x) === d).length, from = addDays(today, -6);
  return { all: rows.length, today: on(today), yesterday: on(addDays(today, -1)), d7: rows.filter(x => { const d = dayRow(x); return d >= from && d <= today; }).length };
}

function positivesBetween(interested, dayOf, from, to) {   // same row-day rule as positives(); null = read failed
  if (!Array.isArray(interested)) return null;
  return interested.filter(x => { const d = dayOf(x.interest_changed_at || x.last_reply_at || x.created_at); return d >= from && d <= to; }).length;
}

/* ---------- A3: inboxes. status 1 = active, negative = error (Instantly), anything else = paused/other. ---------- */
function inboxStats(inboxes) {
  const L = inboxes || [], act = L.filter(i => i.status === 1), err = L.filter(i => Number(i.status) < 0), sum = (a, f) => a.reduce((s, x) => s + (+f(x) || 0), 0);
  const warming = act.filter(i => !(i.campaigns || []).length);
  return { total: L.length, n: act.length, error: err.length, errorList: err.map(i => i.email), other: L.length - act.length - err.length,
    cap: sum(L, i => i.daily_limit), capOn: sum(act, i => i.daily_limit), sent: sum(L, i => i.sent_today),
    warming: warming.length, sending: act.length - warming.length, warm: L.length ? sum(L, i => i.warmup_score) / L.length : null };
}

/* ---------- A5: "sent today" = Instantly's analytics day (crm_panels periods.today.sent). The per-inbox /emails count (Chicago day) is NOT a card number. ---------- */
function sentToday(M, series) {
  const p = M && M.periods && M.periods.today;
  return p && p.sent != null ? { n: p.sent, source: "instantly overview" } : { n: series && series.length ? series[series.length - 1].sent : null, source: "campaign_daily" };
}

/* ---------- new leads emailed today: ONE number for the strip, the hero and the cards. The account-wide Instantly overview when there is one
   (campaign_daily only holds status-1 campaigns, so it misses paused ones), else the campaign_daily sum. ---------- */
function newLeadsToday(M, series) {
  const p = M && M.periods && M.periods.today;
  return p && p.contacted != null ? { n: p.contacted, source: "metrics" } : { n: series && series.length ? series[series.length - 1].nw : null, source: "camps" };
}

/* ---------- A8: campaign_daily only holds status-1 campaigns, so replies on paused ones drop out. Today and yesterday come from the account-wide
   Instantly overview (periods) instead; older days stay as the table has them until instantly-sync loops every campaign. ---------- */
function mergeSeries(series, periods, today, addDays) {
  const set = (day, p) => { if (!p) return; const s = series.find(x => x.day === day); if (!s) return;
    if (p.sent != null) s.sent = p.sent; if (p.contacted != null) s.nw = p.contacted; if (p.replies != null) s.rep = p.replies; if (p.replies_auto != null) s.auto = p.replies_auto; };
  set(today, periods && periods.today); set(addDays(today, -1), periods && periods.yesterday);
  return series;
}

/* ---------- A7: samples. ONE "live" status set = still to build or send. PUBLIC (public-link sample) is shown on the board but is not "to build". ---------- */
const SAMPLE_LIVE = ["YES", "CLAIMED", "BUILDING", "BUILT"];
const SAMPLE_LIVE_RX = new RegExp("^(" + SAMPLE_LIVE.join("|") + ")$", "i");
const sampleLive = st => SAMPLE_LIVE_RX.test(String(st || "").trim());
/* late = a live sample with no delivery 24 h after the yes. The Samples board and Home's totals both use THIS (PUBLIC keeps its Ready column, is never late) */
const sampleLate = (p, now) => sampleLive(p && p.status) && !p.delivered_at && !!p.yes_at && now - +new Date(p.yes_at) > 864e5;
function samplesDue(pipeline, holdEmails, now) {   // first sample row per email; HOLD and held people out; late = no delivery 24 h after the yes
  const seen = new Set(), due = [], lc = s => String(s || "").toLowerCase();
  (pipeline || []).forEach(p => { const k = lc(p.email), st = String(p.status || "").toUpperCase();
    if (!k || seen.has(k) || !(p.yes_at || p.delivered_at || String(p.drive_link || "").trim() || p.public_at || sampleLive(st) || st === "PUBLIC")) return; seen.add(k);
    if (st === "HOLD" || (holdEmails && holdEmails.has(k)) || !sampleLive(st)) return;
    due.push({ email: p.email, late: sampleLate(p, now) }); });
  return { n: due.length, late: due.filter(x => x.late).length, list: due };
}

/* ---------- A1: "money in this month" on the Money page. finance_snapshot buckets Stripe by UTC day; the Dashboard by Vilnius day.
   EUR = sheet income + (Vilnius USD - UTC USD) x rate, so both pages say the same month. ---------- */
function moneyIn(pays, MO, dayOf, fmIncome, rate) {
  const ok = (pays || []).filter(p => !p.refunded && !p.voided_at && (!p.currency || /^usd$/i.test(p.currency))), sum = a => a.reduce((s, p) => s + (+p.amount || 0), 0);
  const usdVilnius = sum(ok.filter(p => dayOf(p.paid_at).startsWith(MO))), usdUtc = sum(ok.filter(p => String(p.paid_at || "").slice(0, 7) === MO));
  const eur = fmIncome != null ? fmIncome + (usdVilnius - usdUtc) * rate : usdVilnius * rate;
  return { usdVilnius, usdUtc, shiftUsd: usdVilnius - usdUtc, eur };
}

/* ---------- 12-19 round 2: MRR. ONE rule for Home (crm.js), Today, Money and the menu's goal meter. ----------
   12-06 audit (e.g. a 2-month price billed every 2 months = half of it a month): a subscription's MONTHLY value. Stripe's interval says "month" for a 2-month
   plan, so the billing period length (period end − start, per paid invoice) gives the months per bill. */
function monthlyOf(r) {
  const a = +(r && r.amount) || 0; if (!a) return 0;
  if (r.monthly_usd != null) return +r.monthly_usd;   /* 12-22: a term paid in fewer payments (2 payments for 3 months): the real monthly value is on the row */
  /* 12-19 Astra H5: Stripe's own interval_count (crm_sync.py) when we have it; the estimate below is only the fallback for old rows */
  const ic = +r.interval_count || 0;
  if (ic) return r.interval === "year" ? a / 12 / ic : r.interval === "week" ? a * 52 / 12 / ic : r.interval === "day" ? a * 365 / 12 / ic : a / ic;
  if (r.interval === "year") return a / 12; if (r.interval === "week") return a * 52 / 12;
  const s = +new Date(r.started_at), e = +new Date(r.current_period_end), n = Math.max(1, +r.invoices_paid || 1);
  return a / (s && e > s ? Math.max(1, Math.round((e - s) / 864e5 / 30.44 / n)) : 1);
}
/* 11-24 audit (F4): a subscription set to cancel at period end is not recurring revenue ("ending"), never in MRR */
const RET_ON = /^(active|past_due|trialing)$/;
const retLive = r => RET_ON.test((r && r.status) || "") && !r.cancel_at_period_end;
const retEnding = r => RET_ON.test((r && r.status) || "") && !!r.cancel_at_period_end;
const retUsd = r => !(r && r.currency) || /^usd$/i.test(r.currency);
function mrr(retainers) {
  if (!Array.isArray(retainers)) return null;   // read failed = unknown, never 0
  const live = retainers.filter(retLive);
  /* r9 #34: USD only (no currency = USD, the payments rule). A live retainer in another currency stays in live, listed apart in other, never added as dollars. */
  return { mrr: live.filter(retUsd).reduce((s, r) => s + monthlyOf(r), 0), live, other: live.filter(r => !retUsd(r)), ending: retainers.filter(retEnding) };
}

/* ---------- 12-19 round 4 (SIMAS "videos left is wrong"): videos OWED, one rule for every screen. ----------
   owed = quota of the current paid period (the order) − DELIVERED in that period. 12-22 (Hub): delivered = sent to the client, with proof
   (order_progress.delivered; the rpc reads it). A finished video that waits on the board is "made, not sent" and stays in the number left. A monthly order that a newer monthly order replaced is not current (e.g. an order of 60 + the
   20 left on order 67, so 67 must not count again). A MONTHLY order whose period ended with no newer one is not current either: its rest goes to
   `ended` (its own number, never mixed in). A one-off pack stays current until done. Unknown size = unknown (never a fake 0).
   check = open video obligations of the order's payment; it must equal owed when the payment has video obligations (a mismatch = the order's
   size or the obligations are wrong; e.g. size 6 vs 15 obligations). rows = rpc crm_client_owed (one per open / paused started order).
   Returns { [client_id]: { owed, ended, unknown, built, quota, mismatch, orders: [...] } }. No rows = {} (the page shows "—"). */
/* the one sentence for it, on every screen: "180 left to deliver · 13 made, not sent" */
const leftTxt = (left, made) => `${Number(left).toLocaleString("en-US")} left to deliver${left > 0 && made > 0 ? ` · ${Number(made).toLocaleString("en-US")} made, not sent` : ""}`;
function owedRow(r) {
  const q = r.quota == null ? null : +r.quota, built = Math.max(+r.built_drive || 0, +r.built_done || 0), owed = q == null ? null : Math.max(0, q - built);
  const hasObl = (+r.built_done || 0) + (+r.open_videos || 0) > 0;
  return { id: r.order_id, kind: r.kind, status: r.status, quota: q, built, owed, ended: r.kind === "monthly" && !!r.period_over, end: r.period_end || null, start: r.opened_at || null,
    openVideos: hasObl ? +r.open_videos || 0 : null, mismatch: hasObl && owed != null && owed !== (+r.open_videos || 0) };
}
function owedByClient(rows) {
  const out = {};
  (rows || []).filter(r => !r.superseded).forEach(r => { const x = owedRow(r), c = out[r.client_id] || (out[r.client_id] = { owed: 0, ended: 0, unknown: 0, built: 0, quota: 0, mismatch: 0, orders: [] });
    c.orders.push(x); if (x.mismatch) c.mismatch++;
    if (x.owed == null) c.unknown++; else if (x.ended) c.ended += x.owed; else { c.owed += x.owed; c.built += x.built; c.quota += x.quota; } });
  return out;
}

/* ---------- 12-19 round 2: the job stages (docs/CRM-GLOSSARY.md). Every Today / Jobs / Clients / Money / Calendar number comes from ops(). ----------
   S = one snapshot (ops.js loads it once; the check script feeds the same shape from founder-RLS rows):
     replies   [{email,name,due}]   crm.js's "waiting on us" list (needs_attention kind reply, minus answered / dismissed / auto / hard pass)
     leadStage lead_stage rows (is_open)       pipeline  pipeline rows        scopes   scopes rows
     orders    order_progress rows (not legacy) obligations open + missed + done (30 d)   retainers  retainers rows
     payments  payments rows       clients clients rows       calls calls rows (from yesterday)       goes  founder go's (approvals queue items)
   now = ms. Pure: no DOM, no network. */
const STAGES = [["new", "New lead"], ["replied", "Replied"], ["sample", "Sample sent"], ["offer", "Offer sent"], ["paid", "Paid"], ["production", "In production"], ["delivered", "Delivered"], ["renewal", "Renewal due"]];
const SAMPLE_OUT = /^(YES|CLAIMED|BUILDING|BUILT|PUBLIC|READY|SENT|DELIVERED|FU1|FU2|FU3|HOT|REPLIED)$/;   // a sample asked for, being made, or out; SILENT/LOST/WON/DONE/HOLD are not
const DAYMS = 864e5, LEAD_DAYS = 30, DONE_DAYS = 30, RENEW_DAYS = 14, OVERDUE_DAYS = 7;
function ops(S, now, opt) {
  const o = opt || {}, dayOf = o.dayOf || (t => new Date(t).toISOString().slice(0, 10)), endToday = o.endToday != null ? o.endToday : now;
  const lc = s => String(s || "").trim().toLowerCase(), t = x => x ? +new Date(x) : 0, sum = (a, f) => a.reduce((s, x) => s + (+f(x) || 0), 0);
  const clients = S.clients || [], byId = {}, byEmail = {};
  clients.forEach(c => { byId[c.id] = c; (c.emails || []).forEach(e => { byEmail[lc(e)] = c; }); });
  const pays = (S.payments || []).filter(p => !p.refunded && !p.voided_at), payers = new Set(pays.map(p => lc(p.email)).filter(Boolean));
  pays.forEach(p => { const c = p.client_id && byId[p.client_id]; if (c) (c.emails || []).forEach(e => payers.add(lc(e))); });
  const isClient = e => payers.has(lc(e)) || !!byEmail[lc(e)];
  /* r8: greeting words ("Hi there", "Hello team", "Job ...") are not names: fall back to the client name or the email */
  const junkName = n => /^(there|team|job|hi|hey|hello|all|everyone|sir|madam|friend|guys|folks)$/i.test(String(n || "").trim());
  const nameOf = (e, n) => (!junkName(n) && n) || (byEmail[lc(e)] || {}).name || e;
  const waiting = new Map((S.replies || []).map(r => [lc(r.email), r]));
  /* lead stages: one card per email, the furthest stage wins */
  const L = new Map(), RANK = { new: 0, replied: 1, sample: 2, offer: 3 };
  const put = (email, stage, at, extra) => { const k = lc(email); if (!k) return; const cur = L.get(k); if (extra && junkName(extra.name)) { extra = { ...extra }; extra.name = cur ? cur.name : ""; } if (!cur || RANK[stage] > RANK[cur.stage] || (RANK[stage] === RANK[cur.stage] && at > cur.at)) L.set(k, { ...(cur || {}), ...extra, email: k, stage, at: Math.max(at, cur ? cur.at : 0) }); };
  (S.replies || []).forEach(r => { if (!isClient(r.email)) put(r.email, "new", t(r.due), { name: r.name }); });
  (S.leadStage || []).forEach(l => { const at = t(l.last_contact_at || l.stage_since); if (now - at > LEAD_DAYS * DAYMS || isClient(l.email)) return;
    if (l.stage === "replied" || l.stage === "engaged") put(l.email, "replied", at, { name: l.name, owner: l.owner, leadStage: l.stage });
    else if (l.stage === "proposal" || l.stage === "committed") put(l.email, "offer", at, { name: l.name, owner: l.owner }); });
  (S.pipeline || []).forEach(p => { const st = String(p.status || "").toUpperCase(), at = t(p.stage_changed_at || p.delivered_at || p.yes_at || p.updated_at);
    if (!SAMPLE_OUT.test(st) || now - at > LEAD_DAYS * DAYMS || isClient(p.email)) return;
    put(p.email, "sample", at, { name: p.name, owner: p.owner, sampleStatus: st, show: p.show }); });
  const scopesOut = (S.scopes || []).filter(s => s.status === "sent" && !s.paid_at);
  scopesOut.forEach(s => { const k = lc(s.email); if (!k) return; const cur = L.get(k);
    if (isClient(k)) return;   // an upsell to a client shows on Money and the client page, not as a new lead
    const keep = cur && cur.scope && t(cur.scope.sent_at) > t(s.sent_at);   // r7: the newest scope wins, so its date, amount and link stay together (rows are unordered)
    L.set(k, { ...(cur || {}), email: k, name: (cur && cur.name) || s.client, stage: "offer", at: Math.max(t(s.sent_at), cur ? cur.at : 0), scope: keep ? cur.scope : s }); });
  const cards = [...L.values()].map(x => ({ id: "lead:" + x.email, stage: x.stage, title: nameOf(x.email, x.name), email: x.email, at: x.at, owner: x.owner || "",
    waiting: waiting.has(x.email) ? t(waiting.get(x.email).due) : 0, sampleStatus: x.sampleStatus || "", leadStage: x.leadStage || "", scope: x.scope || null }));
  /* order stages: one card per order (order_progress, legacy rows left out) */
  const orders = (S.orders || []).filter(r => r.status !== "legacy");
  orders.forEach(r => { const left = r.left_to_deliver == null ? null : +r.left_to_deliver, del = +r.delivered || 0;
    let stage = null;
    if (r.status === "complete" || (r.status === "open" && left === 0 && del > 0)) { if (now - t(r.last_delivery_at || r.period_end) <= DONE_DAYS * DAYMS) stage = "delivered"; }
    else if (r.status === "open" || r.status === "paused") stage = del > 0 || +r.made_not_sent > 0 ? "production" : "paid";
    if (!stage) return;
    const c = byId[r.client_id] || {};
    cards.push({ id: "order:" + r.id, stage, title: c.name || r.client || "Client", clientId: r.client_id || null, kind: r.kind, bought: r.bought, delivered: del, left, paused: r.status === "paused",
      at: t(stage === "delivered" ? r.last_delivery_at || r.period_end : r.last_delivery_at || r.opened_at), due: t(r.period_end), behind: r.expected_by_now != null && del < +r.expected_by_now ? +r.expected_by_now - del : 0 }); });
  /* renewal due. 12-19 r4 audit: the date is the Stripe charge (live retainer current_period_end), within 14 days or late. The renewal
     obligation is only a reminder ~5 days before it: once a founder marks it done the renewal still comes (a 12-23 renewal was missing).
     An open renewal obligation of a client with no live retainer still counts (by its own date). Each row keeps the obligation shape
     (id = obligation id or null, client_id, due_at, title); card = the job-card id ("obl:<id>" or "ret:<id>"). */
  const obl = S.obligations || [], open = obl.filter(x => x.status === "open");
  const liveRet = (S.retainers || []).filter(retLive), retCid = r => (byEmail[lc(r.email)] || {}).id || null, oblR = open.filter(x => x.kind === "renewal" && x.due_at), usedObl = new Set();
  const renewals = [];
  /* r10 #36: "within 14 days" = Vilnius calendar days (charge day minus today), the same rule as Clients (clients4.js days_left) */
  const daysTo = x => Math.round((Date.parse(dayOf(x)) - Date.parse(dayOf(now))) / DAYMS), inRenew = x => daysTo(x) <= RENEW_DAYS;
  /* 12-22: a multi-month term (monthly_usd set) does not renew at Stripe's next payment: only its own reminder counts */
  const isTerm = r => r.monthly_usd != null;
  liveRet.filter(r => !isTerm(r)).forEach(r => { const due = t(r.current_period_end); if (!due) return; const cid = retCid(r);
    const ob = cid ? oblR.find(x => !usedObl.has(x.id) && x.client_id === cid && Math.abs(t(x.due_at) - due) <= RENEW_DAYS * DAYMS) : null;
    if (ob) usedObl.add(ob.id);
    if (inRenew(due)) renewals.push({ id: ob ? ob.id : null, card: ob ? "obl:" + ob.id : "ret:" + r.id, ret_id: r.id, client_id: cid, kind: "renewal", status: "open",
      due_at: new Date(due).toISOString(), title: ob ? ob.title : "Retainer renews", amount: +r.amount || 0, source: "stripe" }); });
  const retClients = new Set(liveRet.filter(r => !isTerm(r)).map(retCid).filter(Boolean));
  oblR.filter(x => !usedObl.has(x.id) && !retClients.has(x.client_id) && inRenew(t(x.due_at))).forEach(x => renewals.push({ ...x, card: "obl:" + x.id, source: "obligation" }));
  renewals.sort((a, b) => t(a.due_at) - t(b.due_at));
  renewals.forEach(x => { const c = byId[x.client_id] || {}; cards.push({ id: x.card, stage: "renewal", title: c.name || "Client", clientId: x.client_id || null, at: t(x.due_at), due: t(x.due_at), late: t(x.due_at) < now, what: x.title }); });
  const byStage = {}; STAGES.forEach(([k]) => { byStage[k] = []; });
  cards.forEach(c => byStage[c.stage].push(c));
  Object.values(byStage).forEach(a => a.sort((x, y) => (y.waiting ? 1 : 0) - (x.waiting ? 1 : 0) || (x.stage === "renewal" ? x.due - y.due : y.at - x.at)));
  /* due: obligations by kind (late = due before now; today = due before the end of today) */
  const dueBy = (kind, until) => open.filter(x => (!kind || x.kind === kind) && x.due_at && t(x.due_at) < until).sort((a, b) => t(a.due_at) - t(b.due_at));
  /* r8: missed posting slots (due in the last 30 days) count as late posts, the same rule as the Obligations page "Late or missed" */
  const missedPosts = obl.filter(x => x.status === "missed" && x.kind === "posting_day" && x.due_at && t(x.due_at) < endToday && t(x.due_at) >= now - 30 * DAYMS);
  const videosDue = dueBy("video", endToday), postsDue = dueBy("posting_day", endToday).concat(missedPosts).sort((a, b) => t(a.due_at) - t(b.due_at)), late = dueBy(null, now);
  /* money */
  const M = mrr(S.retainers), goal = o.goal || 10000, mo = dayOf(now).slice(0, 7);
  const monthPays = pays.filter(p => dayOf(p.paid_at).slice(0, 7) === mo), usdOnly = p => !p.currency || lc(p.currency) === "usd";
  const overdue = scopesOut.filter(s => now - t(s.sent_at) > OVERDUE_DAYS * DAYMS), pastDue = (S.retainers || []).filter(r => r.status === "past_due");
  const money = { mrr: M ? M.mrr : null, goal, live: M ? M.live : [], mrrOther: M ? M.other : [], ending: M ? M.ending : [], month: sum(monthPays.filter(usdOnly), p => p.amount), monthOther: monthPays.filter(p => !usdOnly(p)), monthN: monthPays.length, allTime: sum(pays.filter(usdOnly), p => p.amount), allN: pays.filter(usdOnly).length, allOther: pays.filter(p => !usdOnly(p)), allSince: pays.filter(usdOnly).map(p => p.paid_at).filter(Boolean).sort()[0] || null,   /* Astra 12-21: count + since from the same USD rows */   /* 12-21 SIMAS: all-time revenue on Money */
   
    unpaid: scopesOut.sort((a, b) => t(a.sent_at) - t(b.sent_at)), unpaidUsd: sum(scopesOut.filter(usdOnly), s => s.amount), overdue, overdueUsd: sum(overdue.filter(usdOnly), s => s.amount), pastDue, pastDueUsd: sum(pastDue.filter(usdOnly), r => +r.amount || 0),
    recent: pays.filter(p => now - t(p.paid_at) <= 30 * DAYMS).sort((a, b) => t(b.paid_at) - t(a.paid_at)) };
  /* per client. 12-19 r4: left = videos OWED this paid period (owedByClient, one rule); leftKnown false = not known (no rpc rows, or no
     current order has a size): show "—", never 0. leftUnknown = current orders with no size; leftEnded = rest of a monthly period that ended. */
  const owedOk = Array.isArray(S.owed), OW = owedOk ? owedByClient(S.owed) : {};
  const per = clients.map(c => { const em = new Set((c.emails || []).map(lc)), mine = x => x.client_id === c.id;
    const ord = orders.filter(r => mine(r) && (r.status === "open" || r.status === "paused")), ob = open.filter(mine), cp = pays.filter(p => mine(p) || (!p.client_id && em.has(lc(p.email))));
    const ret = (M ? M.live : []).filter(r => em.has(lc(r.email))), ow = OW[c.id] || null;
    return { id: c.id, name: c.name || "Client", show: c.show || "", emails: [...em], left: ow ? ow.owed : 0, leftKnown: !!ow && ow.orders.some(x => x.owed != null && !x.ended), leftUnknown: ow ? ow.unknown : 0, leftEnded: ow ? ow.ended : 0, made: ow ? sum(ord.filter(r => ow.orders.some(x => x.id === r.id && x.owed > 0 && !x.ended)), r => r.made_not_sent) : 0, owed: ow, orders: ord.length, late: ob.filter(x => x.due_at && t(x.due_at) < now).length,
      next: ob.filter(x => x.due_at).sort((a, b) => t(a.due_at) - t(b.due_at))[0] || null, monthly: sum(ret.filter(usdOnly), monthlyOf), paid: sum(cp.filter(usdOnly), p => p.amount), lastPaid: cp.reduce((m, p) => Math.max(m, t(p.paid_at)), 0) }; })
    .sort((a, b) => b.late - a.late || (a.next ? t(a.next.due_at) : Infinity) - (b.next ? t(b.next.due_at) : Infinity) || b.lastPaid - a.lastPaid);
  /* calendar: calls (booked), posting slots, delivery dates (video obligations), renewals; late items first */
  const cal = [];
  /* 12-19 HUB/SIMAS: status 'agreed' = a time agreed out loud on a Fathom call, no invite yet (scripts: fathom follow-ups). Own kind, so
     it never counts as a booked call. 'superseded' (the real booking arrived) is not shown. */
  (S.calls || []).filter(c => c.status === "agreed" && t(c.start_at) >= o.startToday).forEach(c => cal.push({ kind: "agreed", at: t(c.start_at), end: t(c.end_at), title: c.name || c.email, sub: c.title, email: lc(c.email), uid: c.uid }));
  (S.calls || []).filter(c => c.status === "booked" && t(c.start_at) >= o.startToday).forEach(c => cal.push({ kind: "call", at: t(c.start_at), end: t(c.end_at), title: c.name || c.email, sub: c.title, email: lc(c.email), url: c.meet_url || "" }));
  /* 12-19 r4 audit: 'held' = a Fathom recording with no invite (calls_board.py: calls set by a bare Meet link). It happened, so it is a call
     today. Not when a booked call of the same person sits within 2 h (the manual row or the invite already shows it). */
  const booked = (S.calls || []).filter(c => c.status === "booked");
  (S.calls || []).filter(c => c.status === "held" && t(c.start_at) >= o.startToday && !booked.some(b => lc(b.email) && lc(b.email) === lc(c.email) && Math.abs(t(b.start_at) - t(c.start_at)) <= 2 * 36e5))
    .forEach(c => cal.push({ kind: "call", held: true, at: t(c.start_at), end: t(c.end_at), title: c.name || c.email, sub: c.title, email: lc(c.email), url: c.meet_url || "" }));
  open.filter(x => x.due_at && (x.kind === "posting_day" || x.kind === "video" || (x.kind === "renewal" && !retClients.has(x.client_id)))).forEach(x => cal.push({ kind: x.kind === "posting_day" ? "post" : x.kind === "video" ? "video" : "renewal", at: t(x.due_at), title: (byId[x.client_id] || {}).name || "Client", sub: x.title, clientId: x.client_id, late: t(x.due_at) < now, id: x.id }));
  liveRet.forEach(r => { const at = t(r.current_period_end); if (at) cal.push({ kind: "renewal", at, title: (byId[retCid(r)] || {}).name || r.name || r.email, sub: isTerm(r) ? "Next payment (Stripe)" : "Renews (Stripe)", clientId: retCid(r), late: at < now, id: null, ret: r.id }); });   // r4: the charge date, not the reminder
  cal.sort((a, b) => a.at - b.at);
  const goes = S.goes || [];
  /* the numbers, by key: every screen that shows one of these tags it data-m="key"; the check script compares them across screens */
  const n = { "replies.waiting": (S.replies || []).length, "due.videos": videosDue.length, "due.posts": postsDue.length, "renewals.due": renewals.length, "goes.waiting": goes.length,
    "obligations.late": late.length, "money.mrr": money.mrr == null ? null : Math.round(money.mrr), "money.unpaid": Math.round(money.unpaidUsd), "money.overdue": Math.round(money.overdueUsd + money.pastDueUsd),
    "money.month": Math.round(money.month), "money.alltime": Math.round(money.allTime), "clients.late": per.reduce((s, c) => s + c.late, 0), "clients.left": owedOk ? per.reduce((s, c) => s + c.left, 0) : null, "clients.left.ended": owedOk ? per.reduce((s, c) => s + c.leftEnded, 0) : null };
  STAGES.forEach(([k]) => { n["jobs." + k] = byStage[k].length; });
  return { cards, byStage, waiting: S.replies || [], videosDue, postsDue, late, renewals, goes, money, clients: per, cal, n };
}

/* 12-22 HUB: one short state next to "videos left" (orders.build_state, set with scripts/build_state.py), so nobody builds what a client asked to hold.
   rows = one client's order_progress rows. Several open orders: the most careful state wins. No state, no date, no source or rows that did not
   load = "Check emails first", never "Build now". */
const BUILD = { founder_hold: ["Founder hold", "risk"], client_hold: ["Client asked to hold", "risk"], waits_footage: ["Waits for footage", "watch"], on_request: ["On request only", "watch"], build_now: ["Build now", "ok"] };
function buildState(rows) {
  const none = { key: "", txt: "Check emails first", tone: "watch", on: "", src: "" };
  const open = (rows || []).filter(r => /^(open|paused)$/.test(r.status || "") && (r.bought == null || r.left_to_deliver == null || +r.left_to_deliver > 0));   // the view says 0 left for an unknown size: that order still counts
  if (!open.length || open.some(r => !Object.hasOwn(BUILD, r.build_state || "") || !/^\d{4}-\d\d-\d\d/.test(r.build_state_on || "") || !String(r.build_state_src || "").trim() || (r.status === "paused" && r.build_state === "build_now"))) return none;
  const order = Object.keys(BUILD), r = open.slice().sort((a, b) => order.indexOf(a.build_state) - order.indexOf(b.build_state))[0];
  const d = new Date(String(r.build_state_on).slice(0, 10) + "T12:00:00Z");
  return { key: r.build_state, txt: BUILD[r.build_state][0], tone: BUILD[r.build_state][1], on: d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }), src: r.build_state_src };
}

const api = { STALE_X, INTERVAL_MIN, ageText, hhmm, freshness, freshest, combine, oldestAsOf, DEPS, parseTarget, streak, positives, positivesBetween, inboxStats, sentToday, newLeadsToday, mergeSeries,
  SAMPLE_LIVE, sampleLive, sampleLate, samplesDue, moneyIn, monthlyOf, retLive, retEnding, mrr, leftTxt, owedRow, owedByClient, buildState, STAGES, SAMPLE_OUT, ops };
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.BEJU_METRICS = api;
})(typeof window !== "undefined" ? window : globalThis);
