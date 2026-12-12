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
  const ok = (pays || []).filter(p => !p.refunded), sum = a => a.reduce((s, p) => s + (+p.amount || 0), 0);
  const usdVilnius = sum(ok.filter(p => dayOf(p.paid_at).startsWith(MO))), usdUtc = sum(ok.filter(p => String(p.paid_at || "").slice(0, 7) === MO));
  const eur = fmIncome != null ? fmIncome + (usdVilnius - usdUtc) * rate : usdVilnius * rate;
  return { usdVilnius, usdUtc, shiftUsd: usdVilnius - usdUtc, eur };
}

const api = { STALE_X, INTERVAL_MIN, ageText, hhmm, freshness, freshest, combine, oldestAsOf, DEPS, parseTarget, streak, positives, positivesBetween, inboxStats, sentToday, newLeadsToday, mergeSeries,
  SAMPLE_LIVE, sampleLive, sampleLate, samplesDue, moneyIn };
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.BEJU_METRICS = api;
})(typeof window !== "undefined" ? window : globalThis);
