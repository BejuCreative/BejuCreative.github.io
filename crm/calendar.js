/* calendar.js: 12-19 swarm build. ?p=calendar, a Google Calendar style page (SIMAS 12-19, CloseCRM screen 06).
   Month / Week / Day views (default Week, Monday first), times in Europe/Vilnius. Its own left column: Add a to-do, a mini month,
   "My calendars" ticks (kept in this browser), the next 5 things and four numbers that match Today (data-m).
   Real rows only:
     calls        public.calls (cal.com), read here for the last 400 days; a cancelled call is grey and struck through
     obligations  the shared snapshot (open + closed in the last 30 days): posting_day -> Posting days, video -> Videos due, renewal -> Renewals
     retainers    live ones (same rule as Money), current_period_end = the renewal; skipped when a renewal obligation for that client sits within 3 days
     to-dos       public.tasks, founder sources only (same as the To-dos board), with a due date
   Only calls are timed blocks. Deadlines (obligations default to 17:30) sit in a "Due" row on top, so the grid never fills with 17:30 chips.
   URL: ?v=month|week|day&d=YYYY-MM-DD. Old links ?p=calendar&s=calls|due|renewals still work: they set the ticks for that visit only.
   Click a thing -> the detail panel on the right (Esc closes). Click an empty slot or day -> add a to-do for that date: it is written the
   same way as the To-dos board (todo_cards insert; the DB mirrors it into tasks). Arrows move the day (up / down = a week).
   Phone width: a day list. CSP: no inline styles; positions are data-v vars set with style.setProperty. Overrides ops.js P.calendar. */
(() => {
"use strict";
const CFG = window.BEJU_CRM || {}, TZ = CFG.timezone || "Europe/Vilnius", DAY = 864e5, MIN = 6e4;
const FSRC = ["founder_tasks", "board", "deferred", "manual"];   // the To-dos board's founder sources (side.js)
const TCOLS = "id,title,detail,owner,status,due_at,lead_email,source,source_ref,pos,created_by,created_at,done_at";
const KINDS = [["call", "Calls"], ["renewal", "Renewals"], ["video", "Videos due"], ["sched", "Scheduled posts (GHL)"], ["post", "Posting days"], ["task", "Tasks"]];
const KLAB = { call: "Call", renewal: "Renewal", video: "Video due", post: "Posting day", task: "Task" };
const SF = { calls: ["call"], due: ["video", "sched", "post"], renewals: ["renewal"] };   // old ?s= links
const LSK = "beju-cal-hide", PHONE = matchMedia("(max-width: 600px)");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const lc = s => String(s || "").trim().toLowerCase();
const ms = t => t ? +new Date(t) : 0;
const ic = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const cut = (s, n) => { s = String(s || ""); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const safe = u => { try { const x = new URL(u); return x.protocol === "https:" ? x.href : ""; } catch { return ""; } };
const go = (p, label, extra = "", cls = "cal-a") => `<a class="${cls}" href="?p=${esc(p)}${extra ? "&amp;" + esc(extra) : ""}" data-hb-p="${esc(p)}"${extra ? ` data-hb-x="${esc(extra)}"` : ""}>${label}</a>`;

/* ---------- Vilnius time ---------- */
const PF = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const parts = t => Object.fromEntries(PF.formatToParts(new Date(t)).map(x => [x.type, x.value]));
const off = t => { const p = parts(t); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(t / 1000) * 1000; };
const ymd = t => { const p = parts(t); return `${p.year}-${p.month}-${p.day}`; };
const vStart = d => { const g = Date.parse(d + "T00:00:00Z"); return g - off(g - off(g)); };   // a Vilnius day's midnight as epoch ms
const minOf = t => { const p = parts(t); return +p.hour * 60 + +p.minute; };
const addD = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * DAY).toISOString().slice(0, 10);
const addM = (d, n) => { const y = +d.slice(0, 4), m = +d.slice(5, 7) - 1 + n, x = new Date(Date.UTC(y, m, 1)); return x.toISOString().slice(0, 10); };
const dow = d => (new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7;   // Monday = 0
const wkStart = d => addD(d, -dow(d));
const fd = (d, o) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", ...o });
const hm = t => new Date(t).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const today = () => ymd(Date.now());
const isD = s => /^\d{4}-\d{2}-\d{2}$/.test(s || "") && !isNaN(Date.parse(s + "T12:00:00Z"));
const whenLong = e => { const d = ymd(e.at); return `${fd(d, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}${e.timed ? `, ${hm(e.at)}${e.end > e.at ? `–${hm(e.end)}` : ""}` : e.kind === "task" ? "" : `, by ${hm(e.at)}`}`; };

/* ---------- state: view + day live in the URL; panel, add form and ticks here ---------- */
const ST = { sel: null, add: null, only: null, onlyKey: null, D: null, api: null, saving: false };
const qs = () => new URLSearchParams(location.search);
const view = () => PHONE.matches ? "list" : (["month", "week", "day"].includes(qs().get("v")) ? qs().get("v") : "week");
const anchor = () => isD(qs().get("d")) ? qs().get("d") : today();
function setUrl(patch) {
  const u = new URL(location.href);
  Object.entries(patch).forEach(([k, v]) => v == null || v === "" ? u.searchParams.delete(k) : u.searchParams.set(k, v));
  history.replaceState(history.state, "", u.pathname + u.search + u.hash);
}
function shown() {   // the visible kinds: ?s= sets them for this visit only (never saved); else the saved ticks
  const s = qs().get("s");
  if (SF[s]) { if (ST.onlyKey !== s) { ST.only = new Set(SF[s]); ST.onlyKey = s; } return ST.only; }
  ST.only = null; ST.onlyKey = null;
  let hid = []; try { hid = JSON.parse(localStorage.getItem(LSK) || "[]"); } catch {}
  return new Set(KINDS.map(k => k[0]).filter(k => !hid.includes(k)));
}
function toggleKind(k) {
  if (ST.only) { ST.only.has(k) ? ST.only.delete(k) : ST.only.add(k); return; }
  const on = shown(); on.has(k) ? on.delete(k) : on.add(k);
  try { localStorage.setItem(LSK, JSON.stringify(KINDS.map(x => x[0]).filter(x => !on.has(x)))); } catch {}
}

/* ---------- events from real rows ---------- */
let EV_FOR = null, EV = [], EV_BY = new Map();
function events(D) {
  if (EV_FOR === D) return EV;
  const S = D.S || {}, now = Date.now(), out = [], cl = S.clients || [], byId = new Map(cl.map(c => [c.id, c])), byEm = new Map();
  cl.forEach(c => (c.emails || []).forEach(e => byEm.set(lc(e), c)));
  const cn = id => (byId.get(id) || {}).name || "Client";
  (D.calls || []).forEach(c => { const at = ms(c.start_at); if (!at) return; const end = Math.max(ms(c.end_at) || 0, at + 15 * MIN), x = byEm.get(lc(c.email));
    if (c.status === "superseded") return;   // an agreed slot whose real booking arrived: the booking shows instead
    const cancelled = /^cancel/i.test(c.status || ""), agreed = c.status === "agreed", rid = agreed ? (/^fathom-(\d+)/.exec(c.uid || "") || [])[1] || "" : "";
    out.push({ id: "call:" + c.uid, kind: "call", timed: true, at, end, title: c.name || c.email || "Call", what: c.title || "", email: lc(c.email), url: safe(c.meet_url),
      cancelled, done: !cancelled && end < now, held: c.status === "held", agreed, fathom: rid && D.fathomUrl ? D.fathomUrl[rid] || "" : "", prep: c.prep_md || "", booked: c.booked_at, organizer: c.organizer || "", clientId: x ? x.id : null, client: x ? x.name : "" }); });
  const OK = { posting_day: "post", video: "video", renewal: "renewal" }, renewAt = new Map();
  (S.obligations || []).forEach(o => { const k = OK[o.kind], at = ms(o.due_at); if (!k || !at || o.status === "waived") return;
    const done = o.status === "done", missed = o.status === "missed";
    const ev = { id: "obl:" + o.id, kind: k, at, end: at, title: cn(o.client_id), what: o.title || "", clientId: o.client_id, owner: o.owner || "", note: o.note || "",
      done, missed, late: !done && (missed || at < now), status: o.status, oblId: o.id };
    if (k === "renewal") (renewAt.get(o.client_id) || renewAt.set(o.client_id, []).get(o.client_id)).push(ev);
    out.push(ev); });
  const O = window.BEJU_OPS, live = O && D.S ? (O.model(D.S).money.live || []) : [];
  live.forEach(r => { const at = ms(r.current_period_end); if (!at) return; const x = byEm.get(lc(r.email));
    const ob = x && (renewAt.get(x.id) || []).find(o => o.at >= at - 14 * DAY && o.at <= at + 3 * DAY);   // the renewal obligation sits a few days before the charge
    if (ob) { ob.charge = at; return; }   // it already shows this renewal: show the charge date in its panel, not a second chip
    out.push({ id: "ret:" + r.id, kind: "renewal", at, end: at, title: x ? x.name : (r.name || r.email || "Retainer"), what: "Retainer renews", clientId: x ? x.id : null,
      amount: +r.amount || 0, currency: r.currency || "", interval: r.interval || "", late: false, ret: true }); });
  (D.tasks || []).forEach(t => { const at = ms(t.due_at); if (!at) return; const done = t.status === "done";
    out.push({ id: "task:" + t.id, kind: "task", at, end: at, title: t.title || "To-do", what: t.detail || "", owner: t.owner || "Both", status: t.status, done,
      late: !done && ymd(at) < today(), email: lc(t.lead_email), taskId: t.id }); });
  /* 12-19 SIMAS: what GHL has scheduled for each client, one chip per client per Vilnius day ("Judy · 4 videos, 1 image"). */
  const SG = new Map();
  (D.sched || []).forEach(g => { const at = ms(g.scheduled_at); if (!at) return; const k = (g.client_id || g.client || "?") + "|" + ymd(at);
    (SG.get(k) || SG.set(k, []).get(k)).push(g); });
  SG.forEach((L, k) => { L.sort((a, b) => ms(a.scheduled_at) - ms(b.scheduled_at)); const v = L.filter(g => g.kind === "video").length, o = L.length - v, f = L.filter(g => g.status === "failed").length;
    const what = [v ? `${v} video${v === 1 ? "" : "s"}` : "", o ? `${o} other post${o === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ");
    out.push({ id: "sched:" + k, kind: "sched", at: ms(L[0].scheduled_at), end: ms(L[0].scheduled_at), title: L[0].client || "Client", what: what + " scheduled",
      clientId: L[0].client_id || null, late: f > 0, status: f ? "failed" : "scheduled",
      note: L.map(g => `${hm(ms(g.scheduled_at))} · ${g.kind || "post"} · ${(g.platforms || []).join(", ")}${g.status === "failed" ? " · FAILED" : ""} · ${String(g.title || "").slice(0, 60)}`).join("\n") }); });
  out.sort((a, b) => a.at - b.at || (a.timed ? -1 : 1));
  EV_FOR = D; EV = out; EV_BY = new Map(out.map(e => [e.id, e]));
  return out;
}
const visible = D => { const on = shown(); return events(D).filter(e => on.has(e.kind)); };
const byDay = L => { const m = new Map(); L.forEach(e => { const d = ymd(e.at); (m.get(d) || m.set(d, []).get(d)).push(e); }); return m; };

/* ---------- pieces ---------- */
const kcls = e => `k-${e.kind}${e.agreed ? " agreed" : ""}${e.late ? " late" : ""}${e.done ? " done" : ""}${e.cancelled ? " cx" : ""}${ST.sel === e.id ? " on" : ""}`;
const lab = e => e.kind === "sched" ? `${e.title} · ${e.what.replace(/ scheduled$/, "")}` : e.kind === "post" ? `Post · ${e.title}` : e.kind === "video" ? `${e.title}: ${e.what || "video"}` : e.kind === "renewal" ? `${e.title} renews` : e.title;
const tip = e => `${KLAB[e.kind]}: ${lab(e)}. ${whenLong(e)}${e.agreed ? ". Agreed on call, not booked yet" : e.late ? ". Late" : e.done ? ". Done" : e.cancelled ? ". Cancelled" : ""}`;
const chip = e => `<button type="button" class="cal-chip ${kcls(e)}" data-ev="${esc(e.id)}" title="${esc(tip(e))}">${e.timed ? `<span class="cal-ct">${esc(hm(e.at))}</span>` : ""}<span class="cal-cl">${esc(lab(e))}</span></button>`;
const swatch = k => `<i class="cal-sw k-${k}" aria-hidden="true"></i>`;

function miniMonth(d, vis) {
  const m0 = d.slice(0, 7) + "-01", g0 = wkStart(m0), t = today(), has = new Set(vis.filter(e => e.kind === "call" || e.kind === "task").map(e => ymd(e.at)));
  const cells = Array.from({ length: 42 }, (_, i) => addD(g0, i)).map(x => `<button type="button" class="cal-md${x.slice(0, 7) !== m0.slice(0, 7) ? " out" : ""}${x === t ? " now" : ""}${x === d ? " sel" : ""}${has.has(x) ? " has" : ""}" data-go="${x}" aria-label="${esc(fd(x, { weekday: "long", day: "numeric", month: "long" }))}">${+x.slice(8)}</button>`).join("");
  return `<div class="cal-mini"><div class="cal-mh"><b>${esc(fd(m0, { month: "long", year: "numeric" }))}</b><span><button type="button" class="cal-ib" data-mm="-1" aria-label="Previous month">‹</button><button type="button" class="cal-ib" data-mm="1" aria-label="Next month">›</button></span></div>
    <div class="cal-mg">${["M", "T", "W", "T", "F", "S", "S"].map(x => `<small>${x}</small>`).join("")}${cells}</div></div>`;
}
function sideCol(D, vis) {
  const on = shown(), now = Date.now(), s = qs().get("s");
  const next = vis.filter(e => (e.timed ? e.end : e.at) >= now && !e.done && !e.cancelled).slice(0, 5);
  const O = window.BEJU_OPS, o = O && D.S ? O.model(D.S) : null;
  let glance = "";
  if (o) { const t0 = today(), end = vStart(addD(t0, 14)), n14 = o.cal.filter(e => e.kind === "call" && !e.late && e.at < end && (e.end || e.at) > now - 36e5).length;   // same rule as the old page and Today
    const r = (k, v, l) => `<li><span>${esc(l)}</span><b data-m="${k}">${v == null ? "—" : new Intl.NumberFormat("en-US").format(v)}</b></li>`;
    glance = `<div class="cal-blk"><h3>At a glance</h3><ul class="cal-gl">${r("cal.calls", n14, "Calls, next 14 days")}${r("due.videos", o.n["due.videos"], "Videos due today or late")}${r("due.posts", o.n["due.posts"], "Posts due today or late")}${r("renewals.due", o.n["renewals.due"], "Renewals in 14 days")}</ul></div>`; }
  return `<aside class="cal-side" aria-label="Calendar tools">
    <button type="button" class="rl-pill cal-new" data-add="${esc(anchor())}">${ic("plus")}Add a to-do</button>
    ${miniMonth(anchor(), vis)}
    <div class="cal-blk"><h3>My calendars</h3>${SF[s] ? `<p class="cal-note">Showing one filter from the link. ${go("calendar", "Show my ticks", "", "cal-a")}</p>` : ""}
      <ul class="cal-cals">${KINDS.map(([k, l]) => `<li><label><input type="checkbox" data-kind="${k}"${on.has(k) ? " checked" : ""}>${swatch(k)}<span>${esc(l)}</span></label></li>`).join("")}</ul></div>
    <div class="cal-blk"><h3>Next up</h3>${next.length ? `<ul class="cal-next">${next.map(e => `<li><button type="button" class="cal-nx" data-ev="${esc(e.id)}" data-go="${ymd(e.at)}">${swatch(e.kind)}<span><b>${esc(cut(lab(e), 40))}</b><small>${esc(whenLong(e))}</small></span></button></li>`).join("")}</ul>` : `<p class="cal-note">Nothing booked or due.</p>`}</div>
    ${glance}
  </aside>`;
}
function bar(v, d) {
  const w0 = wkStart(d), w6 = addD(w0, 6);
  const title = v === "day" || v === "list" ? fd(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" })
    : v === "week" && w0.slice(0, 7) !== w6.slice(0, 7) ? `${fd(w0, { month: "short" })} – ${fd(w6, { month: "short", year: "numeric" })}` : fd(d, { month: "long", year: "numeric" });
  const seg = v === "list" ? "" : `<div class="cal-seg" role="group" aria-label="View">${[["month", "Month"], ["week", "Week"], ["day", "Day"]].map(([k, l]) => `<button type="button" data-view="${k}" aria-pressed="${v === k}">${l}</button>`).join("")}</div>`;
  return `<header class="cal-bar"><button type="button" class="cal-btn" data-go="${today()}">Today</button>
    <span class="cal-nav"><button type="button" class="cal-ib" data-step="-1" aria-label="Previous">‹</button><button type="button" class="cal-ib" data-step="1" aria-label="Next">›</button></span>
    <h2 class="cal-title">${esc(title)}</h2>${seg}<a class="rl-pill cal-cal" href="https://app.cal.com/bookings/upcoming" target="_blank" rel="noopener noreferrer">${ic("link")}Open cal.com</a></header>`;
}
function lanes(L) {   // side by side when calls overlap
  const out = []; let grp = [], end = 0;
  const flush = () => { const cols = []; grp.forEach(e => { let i = cols.findIndex(t => t <= e.at); if (i < 0) { i = cols.length; cols.push(0); } cols[i] = e.end; e._l = i; }); grp.forEach(e => out.push([e, e._l, cols.length])); grp = []; };
  L.slice().sort((a, b) => a.at - b.at).forEach(e => { if (grp.length && e.at >= end) flush(); grp.push(e); end = Math.max(end, e.end); });
  if (grp.length) flush();
  return out;
}
const pct = x => Math.max(0, Math.min(100, x)).toFixed(3) + "%";
function grid(days, vis, full) {   // week (7 days) or day (1 day)
  const t = today(), m = byDay(vis), calls = vis.filter(e => e.timed && days.includes(ymd(e.at)));
  let h0 = 7, h1 = 22; calls.forEach(e => { h0 = Math.min(h0, Math.floor(minOf(e.at) / 60)); const em = ymd(e.end) === ymd(e.at) ? minOf(e.end) : 1440; h1 = Math.max(h1, Math.ceil(em / 60)); });
  const span = (h1 - h0) * 60, max = full ? 99 : 3, n = days.length;
  const head = days.map(d => `<button type="button" class="cal-dh${d === t ? " now" : ""}${d === anchor() && n > 1 ? " sel" : ""}" data-day="${d}" aria-label="Open ${esc(fd(d, { weekday: "long", day: "numeric", month: "long" }))}"><small>${esc(fd(d, { weekday: "short" }))}</small><b>${+d.slice(8)}</b></button>`).join("");
  const due = days.map(d => { const L = (m.get(d) || []).filter(e => !e.timed);
    return `<div class="cal-adc" data-slot="${d}">${L.slice(0, max).map(chip).join("")}${L.length > max ? `<button type="button" class="cal-more" data-day="${d}">+${L.length - max} more</button>` : ""}</div>`; }).join("");
  const cols = days.map(d => { const L = lanes(calls.filter(e => ymd(e.at) === d)), s0 = vStart(d) + h0 * 60 * MIN;
    const evs = L.map(([e, l, k]) => { const top = (e.at - s0) / MIN / span * 100, h = Math.max((e.end - e.at) / MIN / span * 100, 100 * 20 / span);
      return `<button type="button" class="cal-ev ${kcls(e)}" data-ev="${esc(e.id)}" data-v="t:${pct(top)};h:${pct(h)};l:${pct(100 * l / k)};w:${pct(100 / k)}" title="${esc(tip(e))}"><b>${esc(cut(e.title, 40))}</b><small>${esc(hm(e.at))}–${esc(hm(e.end))}${e.what ? " · " + esc(cut(e.what, 40)) : ""}</small></button>`; }).join("");
    const nowL = d === t ? (() => { const x = (Date.now() - s0) / MIN / span * 100; return x >= 0 && x <= 100 ? `<i class="cal-now" data-v="t:${pct(x)}" aria-hidden="true"></i>` : ""; })() : "";
    return `<div class="cal-col${d === t ? " now" : ""}" data-slot="${d}">${evs}${nowL}</div>`; }).join("");
  const hrs = Array.from({ length: h1 - h0 }, (_, i) => `<small>${String(h0 + i).padStart(2, "0")}:00</small>`).join("");
  const none = !calls.length ? `<p class="cal-empty">${n > 1 ? "No calls booked this week." : "No calls booked this day."}</p>` : "";
  return `<div class="cal-grid cal-n${n}" data-v="hrs:${h1 - h0}">
    <div class="cal-r cal-hd"><span class="cal-gut"></span>${head}</div>
    <div class="cal-r cal-due"><span class="cal-gut">Due</span>${due}</div>
    <div class="cal-r cal-body"><div class="cal-hrs">${hrs}</div>${cols}</div>${none}</div>`;
}
function month(d, vis) {
  const m0 = d.slice(0, 7) + "-01", g0 = wkStart(m0), t = today(), m = byDay(vis);
  const cells = Array.from({ length: 42 }, (_, i) => addD(g0, i)).map(x => { const L = m.get(x) || [];
    return `<div class="cal-mc${x.slice(0, 7) !== m0.slice(0, 7) ? " out" : ""}${x === t ? " now" : ""}${x === d ? " sel" : ""}" data-slot="${x}"><button type="button" class="cal-mn" data-day="${x}" aria-label="Open ${esc(fd(x, { weekday: "long", day: "numeric", month: "long" }))}">${+x.slice(8)}</button>
      ${L.slice(0, 3).map(chip).join("")}${L.length > 3 ? `<button type="button" class="cal-more" data-day="${x}">+${L.length - 3} more</button>` : ""}</div>`; }).join("");
  return `<div class="cal-month"><div class="cal-mw">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(x => `<small>${x}</small>`).join("")}</div><div class="cal-mb">${cells}</div></div>`;
}
function dayList(d, vis) {   // phone
  const w0 = wkStart(d), t = today(), m = byDay(vis), L = m.get(d) || [];
  const strip = Array.from({ length: 7 }, (_, i) => addD(w0, i)).map(x => `<li><button type="button" class="cal-ps${x === d ? " sel" : ""}${x === t ? " now" : ""}${m.has(x) ? " has" : ""}" data-go="${x}"><small>${esc(fd(x, { weekday: "short" }))}</small><b>${+x.slice(8)}</b></button></li>`).join("");
  return `<ol class="cal-pstrip">${strip}</ol>${L.length ? `<ul class="cal-plist">${L.map(e => `<li>${chip(e)}</li>`).join("")}</ul>` : `<p class="cal-empty">Nothing booked or due this day.</p>`}
    <button type="button" class="cal-btn cal-padd" data-add="${d}">${ic("plus")}Add a to-do on ${esc(fd(d, { day: "numeric", month: "short" }))}</button>`;
}

/* ---------- right panel: details or the add form ---------- */
function detail(e) {
  const rows = [], row = (k, v) => v ? rows.push(`<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`) : 0;
  const st = e.cancelled ? "Cancelled" : e.kind === "call" ? (e.agreed ? "Agreed on call, not booked yet" : e.held ? "Held (Fathom recording)" : e.done ? "Done" : "Booked") : e.done ? "Done" : e.missed ? "Missed" : e.late ? "Late" : e.ret ? "Live retainer" : e.status === "waiting" ? "Waiting" : "Open";
  row("When", esc(whenLong(e)) + " <small>(Vilnius)</small>");
  row("Status", `<span class="cal-st${e.late || e.missed ? " r" : e.done ? " g" : ""}">${esc(st)}</span>`);
  const links = [];
  if (e.kind === "call") {
    row("What", esc(e.what)); row("With", esc(e.title) + (e.client ? ` · ${esc(e.client)}` : ""));
    row("Booked", e.booked ? esc(whenLong({ at: ms(e.booked), timed: true, end: 0, kind: "call" })) : ""); row("Organizer", esc(e.organizer));
    if (e.agreed) {
      if (e.fathom) links.push(`<a class="rl-pill" href="${esc(e.fathom)}" target="_blank" rel="noopener noreferrer">${ic("link")}Fathom moment</a>`);
      links.push(`<a class="rl-pill" href="${esc(window.BEJU_BOOK_URL ? window.BEJU_BOOK_URL({ title: e.title, email: e.email, at: e.at }) : "https://cal.com/beju-creative/15min-call")}" target="_blank" rel="noopener noreferrer">${ic("link")}Book it</a>`);
    }
    if (!e.held && !e.cancelled && !e.agreed) row("Prep", e.prep ? `<span class="cal-prep">${esc(e.prep)}</span>` : "— (written for calls in the next 7 days)");   // 12-19: calls_board.py writes calls.prep_md
    if (e.url && !e.cancelled && !e.done) links.push(`<a class="rl-pill" href="${esc(e.url)}" target="_blank" rel="noopener noreferrer">${ic("link")}Join</a>`);
    if (e.email) links.push(go("job", "Open the lead", "id=" + encodeURIComponent("lead:" + e.email), "cal-btn"));
  } else if (e.ret) {
    row("Client", esc(e.title)); row("Plan", e.amount ? esc(`${e.currency.toUpperCase()} ${new Intl.NumberFormat("en-US").format(e.amount)} / ${e.interval || "period"}`) : "—");
    links.push(go("money", "Open live retainers", "s=retainers", "cal-btn"));
  } else if (e.kind === "task") {
    row("For", esc(e.owner === "Both" ? "Both (General)" : e.owner)); row("Details", e.what ? `<span class="cal-pre">${esc(cut(e.what, 600))}</span>` : "");
    links.push(go("todos", "Open on the To-dos board", "t=" + e.taskId, "cal-btn"));
  } else {
    row("Client", esc(e.title)); row("What", esc(e.what)); row("Retainer charges on", e.charge ? esc(whenLong({ at: e.charge, timed: true, end: 0, kind: "call" })) : ""); row("Owner", esc(e.owner)); e.kind === "sched" ? row("Posts", `<span class="cal-prep">${esc(e.note)}</span>`) : row("Note", esc(cut(e.note, 300)));
    links.push(go("job", "Open details", "id=" + encodeURIComponent("obl:" + e.oblId), "cal-btn"));
  }
  if (e.clientId) links.push(go("client", "Open client", "c=" + e.clientId, "cal-btn"));
  return `<header class="cal-ph"><span class="cal-kind">${swatch(e.kind)}${esc(KLAB[e.kind])}</span><button type="button" class="cal-ib cal-x" aria-label="Close">×</button></header>
    <h2 class="cal-pt${e.cancelled ? " cx" : ""}">${esc(lab(e))}</h2><dl class="cal-dl">${rows.join("")}</dl>${links.length ? `<div class="cal-links">${links.join("")}</div>` : ""}`;
}
function addForm(d, who) {
  const own = who === "Simas" || who === "Benas" ? who : "Both";
  return `<header class="cal-ph"><span class="cal-kind">${swatch("task")}New to-do</span><button type="button" class="cal-ib cal-x" aria-label="Close">×</button></header>
    <form class="cal-add" data-keep autocomplete="off">
      <label class="cal-f"><span>What</span><input name="title" required maxlength="300" placeholder="What needs doing?"></label>
      <label class="cal-f"><span>Date</span><input type="date" name="due" required value="${esc(d)}"></label>
      <fieldset class="cal-f cal-own"><legend>For</legend>${["Simas", "Benas", "Both"].map(o => `<label><input type="radio" name="owner" value="${o}"${o === own ? " checked" : ""}><span>${o === "Both" ? "Both" : o}</span></label>`).join("")}</fieldset>
      <label class="cal-f"><span>Details (optional)</span><textarea name="detail" rows="3" maxlength="4000"></textarea></label>
      <div class="cal-links"><button type="submit" class="rl-pill">Add to-do</button><button type="button" class="cal-btn cal-x">Cancel</button></div>
      <p class="cal-note">It goes on the To-dos board, like a card added there.</p>
    </form>`;
}

/* ---------- render ---------- */
function inner(D) {
  const v = view(), d = anchor(), vis = visible(D), e = ST.sel && EV_BY.get(ST.sel);
  if (ST.sel && !e) ST.sel = null;
  const body = v === "month" ? month(d, vis) : v === "day" ? grid([d], vis, true) : v === "list" ? dayList(d, vis) : grid(Array.from({ length: 7 }, (_, i) => addD(wkStart(d), i)), vis, false);
  const pan = ST.add ? addForm(ST.add, ST.who) : e ? detail(e) : "";
  const first = v === "month" ? wkStart(d.slice(0, 7) + "-01") : v === "week" ? wkStart(d) : d;
  const warn = (D.callsErr ? `<p class="cal-note">Calls couldn't be read: showing the ones from today on.</p>` : "")
    + (vStart(first) < Date.now() - 30 * DAY ? `<p class="cal-note">Closed deadlines older than 30 days are not shown here.</p>` : "");
  return `${sideCol(D, vis)}<section class="cal-main cal-v-${v}" aria-label="Calendar">${bar(v, d)}${warn}${body}
    <p class="cal-foot">Times in Vilnius. Calls from cal.com. Videos, posting days and renewals from obligations, plus live retainers. Scheduled posts from GoHighLevel (synced hourly). Tasks from the To-dos board.</p></section>
    ${pan ? `<aside class="cal-pan" role="dialog" aria-label="${ST.add ? "New to-do" : "Details"}">${pan}</aside>` : ""}`;
}
function vars(root) { root.querySelectorAll("[data-v]").forEach(el => el.dataset.v.split(";").forEach(p => { const i = p.indexOf(":"); if (i > 0) el.style.setProperty("--" + p.slice(0, i), p.slice(i + 1)); })); }
const root = () => document.getElementById("cal-root");
function paint(focusSel) {
  const r = root(); if (!r || !ST.D) return;
  r.classList.toggle("has-pan", !!(ST.sel || ST.add));
  r.innerHTML = inner(ST.D); vars(r);
  if (focusSel) r.querySelector(focusSel)?.focus({ preventScroll: true });
}
function step(n) {
  const v = view(), d = anchor();
  setUrl({ d: v === "month" ? addM(d, n) : v === "week" ? addD(d, 7 * n) : addD(d, n) });
}
async function openAdd(d) { ST.sel = null; ST.add = isD(d) ? d : anchor(); const me = ST.api ? await ST.api.me().catch(() => null) : null; ST.who = me && me.who; paint(".cal-add input[name=title]"); }
async function save(f) {
  if (ST.saving) return;
  const A = ST.api, title = f.title.value.trim(), due = f.due.value, owner = (f.querySelector("input[name=owner]:checked") || {}).value || "Both", detail = f.detail.value.trim() || null;
  if (!title) { f.title.focus(); return; } if (!isD(due)) { f.due.focus(); return; }
  ST.saving = true; f.querySelector("[type=submit]").disabled = true;
  try {
    const sb = A.sb(), me = await A.me().catch(() => null);
    /* same row as the To-dos board's "Add a to-do" (side.js): todo_cards, column To do, on top of that founder's column (pos - 1024) */
    const top = await sb.from("tasks").select("pos").in("source", FSRC).in("status", ["todo", "doing"]).eq("owner", owner).order("pos", { ascending: true }).limit(1);
    const p0 = top && !top.error && top.data && top.data[0] ? +top.data[0].pos : null;
    const row = { title, detail, owner, due, col: "todo", pos: p0 == null || isNaN(p0) ? 1024 : p0 - 1024, created_by: (me && me.name) || null };
    const ins = await sb.from("todo_cards").insert(row).select().single(); if (ins.error) throw ins.error;
    const t = ins.data && ins.data.id != null ? await sb.from("tasks").select(TCOLS).eq("source", "board").eq("source_ref", String(ins.data.id)).maybeSingle() : null;
    ST.add = null; A.toast("To-do added");
    if (t && t.data) { ST.D.tasks = (ST.D.tasks || []).concat(t.data); EV_FOR = null; ST.sel = "task:" + t.data.id; paint(); }
    else if (window.BEJU_CRM_PAGE) window.BEJU_CRM_PAGE("calendar", Object.fromEntries(qs().entries()));   // re-read; the DB copies the card into tasks
    else paint();
  } catch (e) { A.toast("Couldn't add that to-do. Check your connection."); f.querySelector("[type=submit]").disabled = false; }
  finally { ST.saving = false; }
}

/* keys, once: arrows move the day, Esc closes the panel. Not while typing or when another layer is open. */
document.addEventListener("keydown", ev => {
  const r = root(); if (!r || qs().get("p") !== "calendar" || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  if (document.querySelector("#pal:not([hidden]), #dlg:not([hidden]), #drawer:not([hidden]), #veil:not([hidden]), .rl-peek")) return;
  if (ev.key === "Escape" && (ST.sel || ST.add)) { ev.preventDefault(); ev.stopPropagation(); const was = ST.sel; ST.sel = null; ST.add = null; paint(was ? `[data-ev="${CSS.escape(was)}"]` : null); return; }
  const ae = document.activeElement; if (/^(INPUT|TEXTAREA|SELECT)$/.test(ae?.tagName || "") || ae?.isContentEditable) return;
  const n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[ev.key]; if (!n) return;
  ev.preventDefault(); setUrl({ d: addD(anchor(), n) }); paint();
}, true);
PHONE.addEventListener?.("change", () => paint());

function wire(api) {
  const r = root(); if (!r) return; ST.api = api; vars(r);
  r.addEventListener("click", ev => {
    const t = ev.target.closest("button, a, input, [data-slot]"); if (!t || !r.contains(t)) return;
    if (t.matches("a")) return;   // in-app links (data-hb-p) and Join
    if (t.matches(".cal-x")) { ST.sel = null; ST.add = null; return paint(); }
    if (t.dataset.ev) { ST.add = null; ST.sel = ST.sel === t.dataset.ev && !t.dataset.go ? null : t.dataset.ev; if (t.dataset.go) setUrl({ d: t.dataset.go }); return paint(`[data-ev="${CSS.escape(t.dataset.ev)}"]`); }
    if (t.dataset.add) return openAdd(t.dataset.add);
    if (t.dataset.view) { setUrl({ v: t.dataset.view }); return paint(); }
    if (t.dataset.step) { step(+t.dataset.step); return paint(); }
    if (t.dataset.mm) { setUrl({ d: addM(anchor(), +t.dataset.mm) }); return paint(); }
    if (t.dataset.go) { setUrl({ d: t.dataset.go }); return paint(); }
    if (t.dataset.day) { setUrl({ d: t.dataset.day, v: PHONE.matches ? null : "day" }); return paint(); }
    if (t.dataset.slot && !ev.target.closest("button")) return openAdd(t.dataset.slot);   // an empty slot or day
  });
  r.addEventListener("change", ev => { const k = ev.target.dataset && ev.target.dataset.kind; if (k) { toggleKind(k); paint(`[data-kind="${k}"]`); } });
  r.addEventListener("submit", ev => { if (ev.target.matches(".cal-add")) { ev.preventDefault(); save(ev.target); } });
}

(window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {}).calendar = {
  title: "Calendar",
  head: ["Calendar", "Calls, videos due, posting days, renewals and tasks."],
  load: async api => {
    const O = window.BEJU_OPS; if (!O) throw new Error("The calendar needs ops.js. Reload the page.");
    const since = new Date(Date.now() - 400 * DAY).toISOString();
    const [S, calls, tasks, fcalls, sched] = await Promise.all([O.snap(api, true),
      api.all("calls", "uid,name,email,title,start_at,end_at,status,meet_url,booked_at,organizer,prep_md", q => q.gte("start_at", since)).catch(() => null),
      api.all("tasks", TCOLS, q => q.in("source", FSRC).in("status", ["todo", "doing", "waiting", "fixing", "done"]).gte("due_at", since)).catch(() => []),
      api.all("fathom_calls", "recording_id,share_url,url", q => q.gte("start_at", since)).catch(() => []),
      api.all("ghl_scheduled_posts", "client,client_id,kind,platforms,status,scheduled_at,title", q => q.gte("scheduled_at", new Date(Date.now() - 2 * DAY).toISOString()).order("scheduled_at")).catch(() => [])]);
    const fathomUrl = {}; (fcalls || []).forEach(f => { const u = /^https:\/\/fathom\.video\//.test(f.share_url || "") ? f.share_url : /^https:\/\/fathom\.video\//.test(f.url || "") ? f.url : ""; if (u) fathomUrl[String(f.recording_id)] = u; });
    return { S, calls: calls || (S.calls || []), callsErr: !calls, tasks, sched, fathomUrl, at: Date.now() };
  },
  view: d => { ST.D = d; return `<div id="cal-root" class="cal${ST.sel || ST.add ? " has-pan" : ""}">${inner(d)}</div>`; },
  wire,
};
})();
