/* live.js: live tracking for the AI ops pages (12-19 round 2; DB side: Beju Dashboard/sql/live_tracking_1219.sql).
   What it does:
   - Listens (Supabase realtime, INSERT + UPDATE only) to the tables that say what our Claudes, syncs and launchd jobs do:
     ai_jobs, ai_handoffs, sync_status, job_runs, ops_heartbeats, ops_alerts, launchd_state. RLS: founders only (is_admin()).
   - ONE channel per table: a table that the server rejects must not stop the others (same rule as crm.js liveSub).
   - A rejected or dropped channel is removed and tried again with backoff (30 s, 1, 2, 4 ... max 15 min). Until then that
     table is "poll": every 60 s while the tab is visible, ONE tiny read (newest change time) and an event only when it moved.
   - Starts only after crm.js has loaded the founder data (first "beju-crm:data" event) and a session exists; stops on sign-out.
   - Pauses when the tab is hidden for over 30 s (channels closed, no polls); back on the tab it reconnects and catches up once.
   - Emits window event "beju:live" with detail { table, row, at, via } (via = "realtime" | "poll"); row is the changed row
     (realtime) or null (poll). Every 60 s while visible it also emits { table: "clock" } so "No signal" rules can age.
     Events per table are coalesced: 1.5 s for ai_jobs / ai_handoffs, 5 s for the rest (the last row wins).
   - window.BEJU_LIVE = { on(table, fn) -> off(), state() -> { table: { mode: live|poll|off, at } }, mode() -> live|poll|off }.
   - A small pulse chip (bottom right, AI ops pages only) shows "Live" / "Checks every 60 s" / "Offline" and blinks on events.
   Never throws: every read and every channel call sits in a try. Reads nothing else, writes nothing. */
(() => {
"use strict";
const TB = {   // table: [columns whose newest value is the poll signature, coalesce ms]
  ai_jobs: [["seen_at", "updated_at"], 1500], ai_handoffs: [["updated_at"], 1500],
  sync_status: [["ran_at"], 5000], job_runs: [["started_at", "ended_at"], 5000],
  ops_heartbeats: [["updated_at"], 5000], ops_alerts: [["opened_at", "last_alert_at", "closed_at"], 5000], launchd_state: [["seen_at"], 5000],
  /* r4 fix (Simas 12-19 "live updates lag"): the business tables the Today / Jobs / Clients / Money / Calendar pages show. Most are not
     in the realtime publication, so they run on the 60 s poll (one tiny read each). They do not count for the AI pulse chip. */
  /* 1 = realtime (in the publication), 2 = poll only (not in the publication 12-19: no channel, so no rejected-channel retries) */
  payments: [["paid_at", "voided_at"], 5000, 1], pipeline: [["updated_at"], 5000, 1], client_items: [["updated_at"], 5000, 1], deliveries: [["updated_at"], 5000, 1],
  obligations: [["updated_at"], 5000, 2], orders: [["updated_at"], 5000, 2], calls: [["updated_at"], 5000, 2], retainers: [["updated_at"], 5000, 2],
  scopes: [["updated_at"], 5000, 2], client_mood: [["at"], 5000, 2], ghl_scheduled_posts: [["synced_at"], 5000, 2],
};
const CORE = Object.keys(TB).filter(t => !TB[t][2]);   // the AI ops tables the chip reports on
const POLL_MS = 60000, HIDE_MS = 30000, BACK0 = 30000, BACK_MAX = 15 * 60000;
const S = Object.fromEntries(Object.keys(TB).map(t => [t, { ch: null, mode: "off", at: 0, back: BACK0, retry: null, t: null, row: null, sig: null, busy: false }]));
const FN = {};   // table -> Set of listeners
let GEN = 0;   // Astra M6: bumped on pause / stop; a read or a queued event from an older run is dropped
let ON = false, sb = null, POLL = null, CLOCK = null, HIDE_T = null, PAUSED = false, AUTH = null, chip = null, blinkT = null;

const emit = (table, row, via) => {
  const at = Date.now(); if (S[table]) S[table].at = at;
  try { dispatchEvent(new CustomEvent("beju:live", { detail: { table, row: row || null, at, via } })); } catch {}
  (FN[table] || []).forEach(f => { try { f({ table, row: row || null, at, via }); } catch {} });
  if (CORE.includes(table)) blink();
  paint();
};
function queue(table, row) {   // coalesce a burst of realtime events into one
  const s = S[table]; s.row = row;
  if (s.t || !ON || PAUSED) return;
  s.t = setTimeout(() => { s.t = null; const r = s.row; s.row = null; if (ON && !PAUSED) emit(table, r, "realtime"); }, TB[table][1]);
}

/* ---- realtime, one channel per table ---- */
function drop(table) {
  const s = S[table]; clearTimeout(s.retry); s.retry = null;
  if (s.ch) { const ch = s.ch; s.ch = null; try { sb.removeChannel(ch); } catch {} }
}
function fail(table, ch) {
  const s = S[table]; if (s.ch !== ch) return;   // an old channel's late message
  drop(table); s.mode = ON && !PAUSED ? "poll" : "off"; paint();
  if (!ON || PAUSED) return;
  s.retry = setTimeout(() => sub(table), s.back); s.back = Math.min(s.back * 2, BACK_MAX);
}
function sub(table) {
  const s = S[table]; drop(table); if (!ON || PAUSED || !sb || typeof sb.channel !== "function") return;
  if (TB[table][2] === 2) { s.mode = "poll"; paint(); return; }   // r4: poll-only table
  try {
    const ch = s.ch = sb.channel("beju-live-" + table);
    ["INSERT", "UPDATE"].forEach(ev => ch.on("postgres_changes", { event: ev, schema: "public", table }, m => queue(table, m && m.new)));
    ch.on("system", {}, m => { if (m && m.extension === "postgres_changes" && m.status === "error") fail(table, ch); });
    ch.subscribe(st => {
      if (s.ch !== ch) return;
      if (st === "SUBSCRIBED") { s.mode = "live"; s.back = BACK0; paint(); }
      else if (st === "CHANNEL_ERROR" || st === "TIMED_OUT" || st === "CLOSED") fail(table, ch);
    });
    if (s.mode === "off") s.mode = "poll";   // until the server says SUBSCRIBED, the poll covers it
  } catch { s.ch = null; s.mode = "poll"; }
  paint();
}

/* ---- poll: one tiny read per non-live table, only while visible ---- */
async function newest(table) {
  const cols = TB[table][0], out = [];
  for (const c of cols) {
    const { data, error } = await sb.from(table).select(c).order(c, { ascending: false, nullsFirst: false }).limit(1);
    if (error) throw error;
    out.push((data && data[0] && data[0][c]) || "");
  }
  return out.join("|");
}
async function pollOne(table, quiet) {
  const s = S[table]; if (s.busy || !sb) return; s.busy = true; const g = GEN;
  try {
    const sig = await newest(table);
    if (g !== GEN || !ON) return;   // paused or stopped while reading
    const moved = s.sig !== null && sig !== s.sig; s.sig = sig;
    if (moved && !quiet) emit(table, null, "poll");
    if (s.mode === "off" && s.ch) s.mode = "poll";
  } catch { if (g === GEN && !s.ch) s.mode = "off"; }   // not readable here (no table, no rights): stay quiet, never throw
  finally { s.busy = false; }
}
function pollAll(all) {
  if (!ON || PAUSED || document.hidden) return;
  Object.keys(TB).forEach(t => { if (all || S[t].mode !== "live") pollOne(t).catch(() => {}); });
}

/* ---- start / stop / pause ---- */
function start() {
  if (ON) return; sb = window.BEJU_CRM_SB; if (!sb) return;
  ON = true; PAUSED = !!document.hidden;
  try { if (!AUTH && sb.auth && sb.auth.onAuthStateChange) AUTH = sb.auth.onAuthStateChange(ev => { if (ev === "SIGNED_OUT") setTimeout(stop, 0); }); } catch {}
  Object.keys(TB).forEach(t => pollOne(t, true).catch(() => {}));   // the baseline signatures: no event for what is already on screen
  if (!PAUSED) resume(true);
  mountChip(); paint();
}
function stop() {
  GEN++; ON = false; PAUSED = false; clearInterval(POLL); clearInterval(CLOCK); clearTimeout(HIDE_T); POLL = CLOCK = HIDE_T = null;
  Object.keys(TB).forEach(t => { const s = S[t]; drop(t); clearTimeout(s.t); s.t = null; s.mode = "off"; s.sig = null; s.back = BACK0; });
  try { AUTH && AUTH.data && AUTH.data.subscription && AUTH.data.subscription.unsubscribe(); } catch {} AUTH = null;
  paint();
}
function pause() {
  GEN++; PAUSED = true; clearInterval(POLL); clearInterval(CLOCK); POLL = CLOCK = null;
  Object.keys(TB).forEach(t => { const s = S[t]; drop(t); clearTimeout(s.t); s.t = null; s.row = null; s.mode = "off"; }); paint();
}
function resume(first) {
  PAUSED = false; Object.keys(TB).forEach(sub);
  clearInterval(POLL); POLL = setInterval(() => pollAll(false), POLL_MS);
  clearInterval(CLOCK); CLOCK = setInterval(() => { if (!document.hidden) emit("clock", null, "clock"); }, 60000);
  if (!first) { pollAll(true); emit("clock", null, "clock"); }   // back on the tab: catch up once on every table
}
document.addEventListener("visibilitychange", () => {
  if (!ON) return;
  if (document.hidden) { clearTimeout(HIDE_T); HIDE_T = setTimeout(() => { if (document.hidden && ON) pause(); }, HIDE_MS); return; }
  clearTimeout(HIDE_T); HIDE_T = null; if (PAUSED) resume(false);
});
function tryStart() {   // crm.js shows #app only to a signed-in founder (profiles.is_admin); RLS is the real guard
  const c = window.BEJU_CRM_SB, app = document.getElementById("app");
  if (ON || !c || !app || app.hidden) return;
  Promise.resolve().then(() => c.auth.getSession()).then(r => { if (r && r.data && r.data.session) start(); }).catch(() => {});
}
addEventListener("beju-crm:data", tryStart);   // fired after every founder data render
function watchApp() {   // the first render can land before this file runs: also start when #app turns visible
  tryStart(); const app = document.getElementById("app");
  if (app && typeof MutationObserver === "function") new MutationObserver(() => { if (!app.hidden) tryStart(); }).observe(app, { attributes: true, attributeFilter: ["hidden"] });
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watchApp); else watchApp();

/* ---- the pulse chip (CSS in live.css; shown on the AI ops pages only) ---- */
function mode() {
  if (!ON || PAUSED) return "off";
  const m = CORE.map(t => S[t].mode);
  return m.every(x => x === "live") ? "live" : m.some(x => x !== "off") ? "poll" : "off";
}
function mountChip() {
  if (!document.querySelector('link[href^="live.css"]')) {
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "live.css?v=20261219lv1"; document.head.appendChild(l);
  }
  if (chip || !document.body) return;
  chip = document.createElement("div"); chip.className = "lv-chip"; chip.setAttribute("role", "status");
  chip.innerHTML = '<i class="lv-dot" aria-hidden="true"></i><span class="lv-t"></span>';
  document.body.appendChild(chip);
}
const ago = t => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? "just now" : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`; };
function paint() {
  if (!chip) return;
  const m = mode(), last = Math.max(0, ...CORE.map(t => S[t].at));
  chip.dataset.m = m;
  chip.querySelector(".lv-t").textContent = m === "live" ? "Live" : m === "poll" ? "Checks every 60 s" : "Offline";
  chip.title = (m === "live" ? "AI status updates arrive as they happen." : m === "poll" ? "Some live links are down: those parts are checked every 60 s." : "Live updates are off (signed out, or the tab was hidden).")
    + (last ? ` Last update ${ago(last)}.` : " No update yet.");
}
function blink() {
  if (!chip) return; chip.classList.add("hit"); clearTimeout(blinkT); blinkT = setTimeout(() => chip && chip.classList.remove("hit"), 1200);
}

window.BEJU_LIVE = {
  on(table, fn) { (FN[table] = FN[table] || new Set()).add(fn); return () => FN[table].delete(fn); },
  state() { return Object.fromEntries(Object.entries(S).map(([t, s]) => [t, { mode: ON && !PAUSED ? s.mode : "off", at: s.at || null }])); },
  mode,
};
})();
