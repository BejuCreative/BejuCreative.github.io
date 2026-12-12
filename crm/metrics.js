/* BEJÚ CRM: the number rules in ONE place (12-12, Simas: "every number linked with an API so it doesn't lie").
   Pure functions only: no DOM, no network, no clock except the `now` you pass in. crm.js, side.js and the node tests
   (tests/metrics.test.js) all call these, so the page and the tests cannot drift apart.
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
  const fs = list.map(([a, i]) => freshness(a, i, now));
  return fs.find(f => f.stale) || fs.reduce((o, f) => (!o || f.at < o.at ? f : o), null) || freshness(null, 1, now);
}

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
  const rows = interested || [], dayRow = x => dayOf(x.interest_changed_at || x.last_reply_at || x.created_at);
  const on = d => rows.filter(x => dayRow(x) === d).length, from = addDays(today, -6);
  return { all: rows.length, today: on(today), yesterday: on(addDays(today, -1)), d7: rows.filter(x => { const d = dayRow(x); return d >= from && d <= today; }).length };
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
function samplesDue(pipeline, holdEmails, now) {   // first sample row per email; HOLD and held people out; late = no delivery 24 h after the yes
  const seen = new Set(), due = [], lc = s => String(s || "").toLowerCase();
  (pipeline || []).forEach(p => { const k = lc(p.email), st = String(p.status || "").toUpperCase();
    if (!k || seen.has(k) || !(p.yes_at || p.delivered_at || String(p.drive_link || "").trim() || p.public_at || sampleLive(st) || st === "PUBLIC")) return; seen.add(k);
    if (st === "HOLD" || (holdEmails && holdEmails.has(k)) || !sampleLive(st)) return;
    due.push({ email: p.email, late: !p.delivered_at && !!p.yes_at && now - +new Date(p.yes_at) > 864e5 }); });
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

const api = { STALE_X, INTERVAL_MIN, ageText, hhmm, freshness, freshest, parseTarget, streak, positives, inboxStats, sentToday, mergeSeries,
  SAMPLE_LIVE, sampleLive, samplesDue, moneyIn };
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.BEJU_METRICS = api;
})(typeof window !== "undefined" ? window : globalThis);
