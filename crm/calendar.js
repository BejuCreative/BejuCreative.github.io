/* calendar.js: ?p=calendar, a near clone of Google Calendar (round 4, SIMAS 12-19: "the calendar looks nasty, nothing like real Google Calendar").
   Look: top bar (Today, < >, title, Day / Week / Month / Agenda), left rail (Create with plus-reveal, mini month, My calendars),
   a 00-24 time grid scrolled to 8:00 with hour lines, a red now-line and an all-day row on top, coloured blocks sized by duration
   (overlaps side by side), a month grid with "+N more", and an agenda list. Phone: Agenda (default), Day, 3 days, Month.
   Times in Europe/Vilnius. Real rows only:
     calls        public.calls (cal.com + Fathom 'held' + 'agreed'), last 400 days. Cancelled = struck. 'superseded' (the real booking came) is hidden.
                  'held' is hidden when a booked call of the same person sits within 2 h (same rule as Today, metrics.js).
     obligations  the shared snapshot: posting_day -> Posting days, video -> Videos due, renewal -> Renewals (only for clients with no live retainer)
     retainers    live ones: current_period_end = the renewal charge date (same rule as Today / Money, metrics.js r4 audit)
     to-dos       public.tasks, founder sources (the To-dos board), with a due date. Date only: a click on a time slot adds a to-do for that DAY.
     GHL posts    ghl_scheduled_posts: one chip per client per day, with the real platform logos; the popover lists each post.
   Click a thing -> a small Google-style popover (lives in <body>, so a data refresh never wipes it). Click an empty slot -> quick add.
   URL: ?v=day|week|month|agenda|3day&d=YYYY-MM-DD. Old ?v=list and ?s=calls|due|renewals links still work (?s= sets the ticks for that visit only).
   Keys: Left / Right = previous / next, Up / Down = a week, t = today, d w m a = view, Esc = close.
   CSP: no inline styles; positions are custom properties (data-v) set with style.setProperty. Styles: r4-cal.css (gc-* classes). */
(() => {
"use strict";
const CFG = window.BEJU_CRM || {}, TZ = CFG.timezone || "Europe/Vilnius", DAY = 864e5, MIN = 6e4, HH = 52;   // px per hour (r4-cal.css --gc-hh)
const FSRC = ["founder_tasks", "board", "deferred", "manual"];   // the To-dos board's founder sources (side.js)
const TCOLS = "id,title,detail,owner,status,due_at,lead_email,source,source_ref,pos,created_by,created_at,done_at";
const KINDS = [["call", "Calls"], ["renewal", "Renewals"], ["video", "Videos due"], ["sched", "Scheduled posts"], ["post", "Posting days"], ["task", "To-dos"]];
const KLAB = { call: "Call", renewal: "Renewal", video: "Video due", post: "Posting day", task: "To-do", sched: "Scheduled posts" };
const KICO = { call: "phone", renewal: "renew", video: "video", post: "calendar", task: "check", sched: "send" };
const SF = { calls: ["call"], due: ["video", "sched", "post"], renewals: ["renewal"] };   // old ?s= links
const PLAT = ["instagram", "tiktok", "youtube", "facebook", "linkedin"];
const NY = "America/New_York", LSK = "beju-cal-hide", PHONE = matchMedia("(max-width: 600px)");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const lc = s => String(s || "").trim().toLowerCase();
const ms = t => t ? +new Date(t) : 0;
const I = (n, c) => window.BEJU_ICON ? window.BEJU_ICON(n, c) : "";
const L = (n, s = 14, lab = false) => window.BEJU_LOGO ? window.BEJU_LOGO(n, s, lab) : "";
const cut = (s, n) => { s = String(s || ""); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const safe = u => { try { const x = new URL(u); return x.protocol === "https:" ? x.href : ""; } catch { return ""; } };
const calm = () => !!(window.BEJU_MOTION && window.BEJU_MOTION.calm());
const go = (p, label, extra = "", cls = "ds-btn sm") => `<a class="${cls}" href="?p=${esc(p)}${extra ? "&amp;" + esc(extra) : ""}" data-hb-p="${esc(p)}"${extra ? ` data-hb-x="${esc(extra)}"` : ""}>${label}</a>`;
const ext = (u, label, cls = "ds-btn sm") => `<a class="${cls}" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
const initials = s => { const w = String(s || "").replace(/^(dr|mr|mrs|ms)\.?\s+/i, "").split(/[\s@._-]+/).filter(Boolean); return ((w[0] || "?")[0] + (w[1] ? w[1][0] : "")).toUpperCase(); };
const hue = s => { let h = 0; for (const ch of String(s || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h % 8; };
const avatar = (e, cls = "sm") => `<span class="ds-avatar ${cls}" data-c="${hue(e.clientId || e.email || e.title)}" aria-hidden="true">${esc(initials(e.client || e.title))}</span>`;
const pord = ps => { const l = [...new Set((ps || []).map(lc))]; return PLAT.filter(p => l.includes(p)).concat(l.filter(p => !PLAT.includes(p))); };
const logos = (ps, s = 14) => `<span class="gc-logos">${ps.map(p => `<span class="gc-lg">${L(p, s, false)}</span>`).join("")}</span>`;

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
const hmNY = t => new Date(t).toLocaleTimeString("en-GB", { timeZone: NY, hour: "2-digit", minute: "2-digit" });
const weekNo = d => { const x = new Date(addD(wkStart(d), 3) + "T12:00:00Z"), y = Date.UTC(x.getUTCFullYear(), 0, 1); return Math.floor((+x - y) / DAY / 7) + 1; };   // ISO week
const dur = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
const today = () => ymd(Date.now());
const isD = s => /^\d{4}-\d{2}-\d{2}$/.test(s || "") && !isNaN(Date.parse(s + "T12:00:00Z"));
const gmt = d => { const h = Math.round(off(vStart(d) + 12 * 36e5) / 36e5);   // the shown days' offset, not today's (r3 #30)
  return `GMT${h >= 0 ? "+" : "−"}${Math.abs(h)}`; };
const span = e => hm(e.at) + (e.endAt ? ` – ${hm(e.endAt)}` : "");   // r5 #39: the real end; the 15-min floor is only for block height
const whenLong = e => { const d = ymd(e.at); return `${fd(d, { weekday: "long", day: "numeric", month: "long" })}${e.timed ? ` · ${span(e)}` : e.kind === "task" || e.kind === "sched" || e.ret ? "" : ` · by ${hm(e.at)}`}`; };

/* ---------- state: view + day live in the URL; the popover, ticks and scroll here ---------- */
const ST = { sel: null, pop: null, only: null, onlyKey: null, D: null, api: null, saving: false, allOpen: false, scroll: null, lastKey: "", rail: false, full: false, q: "", drag: null, fresh: new Set() };
const pref = (k, v) => { try { if (v === undefined) return localStorage.getItem("beju-cal-" + k); localStorage.setItem("beju-cal-" + k, v); } catch {} return null; };
const qs = () => new URLSearchParams(location.search);
const VIEWS = () => PHONE.matches ? [["agenda", "Agenda"], ["day", "Day"], ["3day", "3 days"], ["month", "Month"]] : [["day", "Day"], ["week", "Week"], ["month", "Month"], ["year", "Year"], ["agenda", "Schedule"]];
function view() {
  const v = qs().get("v");
  if (PHONE.matches) return ["agenda", "day", "3day", "month"].includes(v) ? v : v === "week" ? "3day" : v === "year" ? "month" : "agenda";
  return ["day", "week", "month", "year", "agenda"].includes(v) ? v : "week";
}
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
  const calls = (D.calls || []).filter(c => c.status !== "superseded"), booked = calls.filter(c => c.status === "booked");
  /* r4 #25: a bare email reads as the contact's name when a client, a pipeline row or another call knows it (else the email stays) */
  const nm = new Map(), okN = n => typeof n === "string" && n.trim() && !n.includes("@");
  const tName = t => { const m = /^(.+?) x BEJ[UÚ](?:\s|$)/i.exec(t || "") || /\bbetween Beju Creative and (.+)$/i.exec(t || ""); return m && okN(m[1]) ? m[1].trim() : ""; };   // cal.com's own event names
  (D.calls || []).forEach(c => { const n = okN(c.name) ? c.name : tName(c.title); if (lc(c.email) && n && (!nm.has(lc(c.email)) || /^[a-z]/.test(nm.get(lc(c.email))))) nm.set(lc(c.email), n.trim()); });
  (S.pipeline || []).forEach(p => { if (lc(p.email) && okN(p.name)) nm.set(lc(p.email), p.name.trim()); });
  byEm.forEach((c, e) => { if (okN(c.name)) nm.set(e, c.name.trim()); });
  const deEm = t => String(t || "").replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, m => nm.get(lc(m)) || m);
  calls.forEach(c => { const at = ms(c.start_at); if (!at) return;
    if (c.status === "held" && booked.some(b => lc(b.email) && lc(b.email) === lc(c.email) && Math.abs(ms(b.start_at) - at) <= 2 * 36e5)) return;   // the booking already shows it
    const endAt = ms(c.end_at) > at ? ms(c.end_at) : 0, end = Math.max(endAt, at + 15 * MIN), x = byEm.get(lc(c.email));
    const cancelled = /^cancel/i.test(c.status || ""), agreed = c.status === "agreed", rid = agreed ? (/^fathom-(\d+)/.exec(c.uid || "") || [])[1] || "" : "";
    out.push({ id: "call:" + c.uid, kind: "call", timed: true, at, end, endAt, title: (okN(c.name) && c.name) || nm.get(lc(c.email)) || c.email || "Call", what: c.title || "", email: lc(c.email), url: safe(c.meet_url),
      cancelled, done: !cancelled && end < now, held: c.status === "held", agreed, fathom: rid && D.fathomUrl ? D.fathomUrl[rid] || "" : "", prep: c.prep_md || "", booked: c.booked_at,
      organizer: c.organizer || "", clientId: x ? x.id : null, client: x ? x.name : "" }); });
  const O = window.BEJU_OPS, live = O && D.S ? (O.model(D.S).money.live || []) : [], retClients = new Set();
  live.filter(r => r.monthly_usd == null).forEach(r => { const x = byEm.get(lc(r.email)); if (x) retClients.add(x.id); });   // 12-22: a multi-month term keeps its own reminder
  const OK = { posting_day: "post", video: "video", renewal: "renewal" }, OG = new Map();
  (S.obligations || []).forEach(o => { const k = OK[o.kind], at = ms(o.due_at); if (!k || !at || o.status === "waived") return;
    if (k === "renewal" && retClients.has(o.client_id)) return;   // r4: a live retainer's renewal is its Stripe charge date (below), not the reminder
    const done = o.status === "done", missed = o.status === "missed";
    const ev = { id: "obl:" + o.id, kind: k, at, end: at, title: cn(o.client_id), client: cn(o.client_id), what: o.title || "", clientId: o.client_id, owner: o.owner || "", note: o.note || "",
      done, missed, late: !done && (missed || at < now), status: o.status, oblId: o.id };
    const g = k + "|" + o.client_id + "|" + ymd(at) + (k === "post" ? (ev.late ? "|late" : "|open") : ""); (OG.get(g) || OG.set(g, []).get(g)).push(ev); });   /* r6 #5: late posting slots get their own chip, apart from the ones still due */
  /* many of one kind for one client on one day (e.g. 80 videos of one order share a due date) = ONE chip; the popover lists them */
  OG.forEach((Lg, g) => { if (Lg.length === 1) return out.push(Lg[0]); Lg.sort((a, b) => a.at - b.at); const f = Lg[0], open = Lg.filter(x => !x.done);
    out.push({ ...f, id: "oblg:" + g, group: Lg, oblId: (open[0] || f).oblId, what: "", note: "", owner: [...new Set(Lg.map(x => x.owner).filter(Boolean))].join(", "),
      done: !open.length, missed: Lg.some(x => x.missed), late: Lg.some(x => x.late), status: open.length ? "open" : "done" }); });
  live.forEach(r => { const at = ms(r.current_period_end); if (!at || /^term:/.test(r.id)) return;   /* a term paid once: no Stripe payment to come, its renewal reminder is an obligation */ const x = byEm.get(lc(r.email));
    out.push({ id: "ret:" + r.id, kind: "renewal", at, end: at, title: x ? x.name : (r.name || r.email || "Retainer"), client: x ? x.name : "", what: r.monthly_usd != null ? "Next payment (Stripe)" : "Retainer renews", clientId: x ? x.id : null,
      amount: +r.amount || 0, term: r.monthly_usd != null, currency: r.currency || "", interval: r.interval || "", intervalCount: +r.interval_count || 1, late: at < now, ret: true, cancelEnd: !!r.cancel_at_period_end }); });
  /* 12-22: the "CALL name Tue 22 Dec 18:30" reminder of a booked call (same time, same person) is not shown next to the call itself */
  const isCall = (t, at) => /^CALL\b/.test(t.title || "") && calls.some(c => { const ca = ms(c.start_at); return ca && ymd(ca) === ymd(at) && !/^cancel/i.test(c.status || "")
    && t.title.includes(hm(ca)) && ((lc(c.email) && lc(c.email) === lc(t.lead_email)) || (okN(c.name) && lc(t.title).includes(lc(c.name)))); });
  (D.tasks || []).forEach(t => { const at = ms(t.due_at); if (!at) return; const done = t.status === "done";
    out.push({ id: "task:" + t.id, kind: "task", at, end: at, title: deEm(t.title) || "To-do", what: t.detail || "", owner: t.owner || "Both", status: t.status, done, dup: isCall(t, at),
      late: !done && ymd(at) < today(), email: lc(t.lead_email), taskId: t.id, doneAt: ms(t.done_at), row: t }); });
  /* GHL: one chip per client per Vilnius day, with the platforms' logos; the popover lists each post */
  const SG = new Map();
  (D.sched || []).forEach(g => { const at = ms(g.scheduled_at); if (!at) return; const k = (g.client_id || g.client || "?") + "|" + ymd(at);
    (SG.get(k) || SG.set(k, []).get(k)).push(g); });
  SG.forEach((Lp, k) => { Lp.sort((a, b) => ms(a.scheduled_at) - ms(b.scheduled_at)); const f = Lp.filter(g => g.status === "failed").length;
    const plats = pord(Lp.flatMap(g => g.platforms || []));
    out.push({ id: "sched:" + k, kind: "sched", at: ms(Lp[0].scheduled_at), end: ms(Lp[0].scheduled_at), title: Lp[0].client || "Client", client: Lp[0].client || "",
      clientId: Lp[0].client_id || null, late: f > 0, failed: f, status: f ? "failed" : "scheduled", plats, posts: Lp }); });
  out.sort((a, b) => a.at - b.at || (a.timed ? -1 : 1));
  EV_FOR = D; EV = out; EV_BY = new Map(out.map(e => [e.id, e]));
  return out;
}
const visible = D => { const on = shown(); return events(D).filter(e => on.has(e.kind) && !(e.dup && on.has("call"))); };
const byDay = Lx => { const m = new Map(); Lx.forEach(e => { const d = ymd(e.at); (m.get(d) || m.set(d, []).get(d)).push(e); }); return m; };

/* ---------- pieces ---------- */
const kcls = e => `k-${e.kind}${e.held ? " held" : ""}${e.agreed ? " agreed" : ""}${e.late ? " late" : ""}${e.done ? " done" : ""}${e.cancelled ? " cx" : ""}${ST.sel === e.id ? " on" : ""}${ST.fresh.has(e.id) ? " fresh" : ""}`;
const nG = (e, one, many) => `${e.group.length} ${e.group.length === 1 ? one : many}`;
const lab = e => e.group ? (e.kind === "video" ? `${e.title}: ${nG(e, "video", "videos")} promised` : e.kind === "post" ? `${e.title}: ${nG(e, "posting slot", "posting slots")}` : `${e.title}: ${nG(e, "renewal", "renewals")}`)
  : e.kind === "post" ? `Posting day · ${e.title}` : e.kind === "video" ? `${e.title}: ${e.what || "video"}` : e.kind === "renewal" ? `${e.title} ${e.term ? "pays the next part" : "renews"}` : e.kind === "sched" ? `${e.title} · ${e.posts.length} post${e.posts.length === 1 ? "" : "s"}` : e.title;
const tip = e => `${KLAB[e.kind]}: ${lab(e)}. ${whenLong(e)}${e.agreed ? ". Agreed on a call, not booked yet" : e.cancelled ? ". Cancelled" : e.late ? (e.kind === "sched" ? ". A post failed" : ". Late") : e.done ? ". Done" : ""}`;
const slab = e => e.group ? `${e.title} · ${e.group.length}` : e.kind === "post" || e.kind === "renewal" ? e.title : e.kind === "video" ? `${e.title}: ${e.what || "video"}` : lab(e);
const canMove = e => e.kind === "task" && !e.done && !!e.row && !!(window.BEJU_CRM_TODOS && window.BEJU_CRM_TODOS.set);
const isCheckT = e => /^check:/i.test(e.title.trim());   // a "Check:" card: Done there means approved, so it is ticked on the board only
/* an all-day chip (week / day row, month cell, agenda) */
function chip(e, long = false, cls = "gc-chip") {
  const lead = e.kind === "sched" ? `<span class="gc-ci">${I(e.late ? "alert" : "send")}</span>${avatar(e, "gc-av")}${logos(e.plats, 13)}` : `<span class="gc-ci">${I(e.late && !e.done ? "alert" : KICO[e.kind])}</span>`;
  const txt = e.kind === "sched" ? `<span class="gc-ct gc-sct">${esc(e.title)}</span><b class="gc-cn">${e.posts.length}</b>` : `<span class="gc-ct">${esc(long ? lab(e) : slab(e))}</span>`;
  return `<button type="button" class="${cls} ${kcls(e)}${canMove(e) ? " can-move" : ""}" data-ev="${esc(e.id)}" title="${esc(tip(e))}" aria-label="${esc(tip(e))}">${lead}${txt}</button>`;
}
/* a timed item inside a month cell: dot, time, name (Google) */
const mItem = e => e.timed ? `<button type="button" class="gc-mi ${kcls(e)}" data-ev="${esc(e.id)}" title="${esc(tip(e))}" aria-label="${esc(tip(e))}"><i class="gc-dot" aria-hidden="true"></i><span class="gc-mt">${esc(hm(e.at))}</span><span class="gc-ct">${esc(e.title)}</span></button>` : chip(e);

function miniMonth(d, v) {
  const m0 = d.slice(0, 7) + "-01", g0 = wkStart(m0), t = today(), has = new Set(visible(ST.D).filter(e => e.kind === "call" || e.kind === "task").map(e => ymd(e.at)));
  const r0 = v === "week" ? wkStart(d) : d, r1 = v === "week" ? addD(wkStart(d), 6) : v === "3day" ? addD(d, 2) : d;
  const cells = Array.from({ length: 42 }, (_, i) => addD(g0, i)).map(x => `<button type="button" class="gc-md${x.slice(0, 7) !== m0.slice(0, 7) ? " out" : ""}${x === t ? " now" : ""}${x === d ? " sel" : ""}${x >= r0 && x <= r1 && v !== "month" && v !== "agenda" && v !== "year" ? " rng" : ""}${has.has(x) ? " has" : ""}" data-go="${x}" tabindex="${x === d ? 0 : -1}"${x === d ? ' aria-current="date"' : ""} aria-label="${esc(fd(x, { weekday: "long", day: "numeric", month: "long" }))}">${+x.slice(8)}</button>`).join("");
  return `<div class="gc-mini"><div class="gc-mh"><b>${esc(fd(m0, { month: "long", year: "numeric" }))}</b><span><button type="button" class="ds-iconbtn gc-ib" data-mm="-1" aria-label="Previous month">${I("chevron", "gc-flip")}</button><button type="button" class="ds-iconbtn gc-ib" data-mm="1" aria-label="Next month">${I("chevron")}</button></span></div>
    <div class="gc-mg" role="group" aria-label="Pick a day. Arrow keys move, Enter opens.">${["M", "T", "W", "T", "F", "S", "S"].map(x => `<small>${x}</small>`).join("")}${cells}</div></div>`;
}
function addFields(d, who) {
  const own = who === "Simas" || who === "Benas" ? who : "Both";
  return `<label class="gc-f gc-ft"><span class="gc-sr">What</span><input name="title" required maxlength="300" placeholder="Add a title" autocomplete="off"></label>
      <p class="gc-note gc-ferr" id="gc-ferr-pop" role="alert" hidden></p>
      <label class="gc-f gc-fr">${I("clock")}<span class="gc-sr">Date</span><input type="date" name="due" required value="${esc(d)}"></label>
      <fieldset class="gc-f gc-own gc-fr">${I("user")}<legend class="gc-sr">For</legend>${["Simas", "Benas", "Both"].map(o => `<label><input type="radio" name="owner" value="${o}"${o === own ? " checked" : ""}><span>${o}</span></label>`).join("")}</fieldset>
      <label class="gc-f gc-fr">${I("edit")}<span class="gc-sr">Details</span><textarea name="detail" rows="2" maxlength="4000" placeholder="Add details"></textarea></label>
      <div class="gc-acts"><a class="ds-btn is-ghost sm" data-book href="${esc(bookOn(d))}" target="_blank" rel="noopener noreferrer">${L("calcom", 16, false)}Book a call instead</a><button type="submit" class="ds-btn is-primary sm">Save</button></div>`;
}
const bookOn = d => window.BEJU_BOOK_URL ? window.BEJU_BOOK_URL({ at: vStart(d) + 12 * 36e5 }) : "https://cal.com/beju-creative/15min-call";
/* "Up next": the next real call with a live countdown, and what is left today. Redrawn every 30 s. */
function inWords(t) {
  const m = Math.ceil((t - Date.now()) / MIN), d = ymd(t), n = today();
  return m <= 0 ? "Now" : d === n ? `in ${dur(m)}` : d === addD(n, 1) ? "Tomorrow" : fd(d, { weekday: "short", day: "numeric", month: "short" });
}
function upNext() {
  const now = Date.now(), t = today(), all = events(ST.D), day = all.filter(e => ymd(e.at) === t && !e.dup);
  const e = all.filter(x => x.kind === "call" && !x.cancelled && !x.agreed && !x.held && x.end > now)[0];
  const n = { call: day.filter(x => x.kind === "call" && !x.cancelled && !x.agreed && x.end > now).length, task: day.filter(x => x.kind === "task" && !x.done).length, sched: day.filter(x => x.kind === "sched").reduce((a, x) => a + x.posts.filter(p => ms(p.scheduled_at) > now).length, 0) };
  const w = (k, one, many) => n[k] ? `<span class="k-${k}"><i class="gc-dot" aria-hidden="true"></i>${n[k]} ${n[k] === 1 ? one : many}</span>` : "", left = w("call", "call", "calls") + w("task", "to-do", "to-dos") + w("sched", "post", "posts");
  const soon = e && e.at - now < 15 * MIN;
  return `<div class="gc-next${soon ? " soon" : ""}">${e ? `<button type="button" class="gc-nx" data-jump="${esc(e.id)}" aria-label="${esc(`Next call: ${tip(e)}`)}"><small>${e.at <= now ? "Call running" : "Next call"}<b>${esc(inWords(e.at))}</b></small>
      <strong>${esc(e.title)}</strong><span>${esc(hm(e.at))} Vilnius · ${esc(hmNY(e.at))} New York</span></button>${e.url ? ext(e.url, `${I("video")}Join`, `ds-btn sm${soon ? " is-primary" : ""}`) : ""}` : `<p class="gc-note">${ST.D.callsErr ? "Calls could not be read. Refresh the page." : "No calls booked ahead."}</p>`}
    <p class="gc-left">${left ? `<em>Left today</em>${left}` : ST.D.callsErr ? "" : "No calls, to-dos or posts left today"}</p>
    ${go("calls", ST.D.S.noResult ? `${ST.D.S.noResult} ${ST.D.S.noResult === 1 ? "call needs" : "calls need"} a result` : "Call results", "", "gc-a")}</div>`;
}
function rail(v, d, cnt) {
  const on = shown(), s = qs().get("s");
  return `<aside class="gc-rail${ST.rail ? " is-open" : ""}" aria-label="Calendar tools">
    <button type="button" class="gc-create" data-add="${esc(d)}">${I("plus")}<span>Create</span><kbd>c</kbd></button>
    ${PHONE.matches ? "" : upNext()}
    ${miniMonth(d, v)}
    <div class="gc-cals"><h3>My calendars</h3>${SF[s] ? `<p class="gc-note">One filter from the link. ${go("calendar", "Show all", "", "gc-a")}</p>` : ""}
      <ul>${KINDS.map(([k, l]) => `<li><label class="k-${k}"><input type="checkbox" data-kind="${k}"${on.has(k) ? " checked" : ""}><span>${esc(l)}</span>${k === "sched" ? L("ghl", 14, false) : k === "call" ? L("calcom", 14, false) : ""}<em title="In the dates shown">${cnt[k] || ""}</em></label></li>`).join("")}</ul></div>
  </aside>`;
}
function title(v, d) {
  if (v === "day") return fd(d, PHONE.matches ? { weekday: "short", day: "numeric", month: "short" } : { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  if (v === "week" || v === "3day") { const a = v === "week" ? wkStart(d) : d, b = addD(a, v === "week" ? 6 : 2);
    if (a.slice(0, 7) !== b.slice(0, 7)) return a.slice(0, 4) !== b.slice(0, 4) ? `${fd(a, { month: "short", year: "numeric" })} – ${fd(b, { month: "short", year: "numeric" })}` : `${fd(a, { month: "short" })} – ${fd(b, { month: "short", year: "numeric" })}`; }
  if (v === "year") return d.slice(0, 4);
  return fd(d, { month: PHONE.matches ? "short" : "long", year: "numeric" });
}
function top(v, d) {
  return `<header class="gc-top">
    <button type="button" class="ds-iconbtn gc-railbtn" data-rail aria-label="Show or hide the side panel" title="Side panel">${MENU}</button>
    <button type="button" class="ds-btn gc-today" data-go="${today()}" title="${esc(fd(today(), { weekday: "long", day: "numeric", month: "long" }))} (t)">Today</button>
    <span class="gc-nav"><button type="button" class="ds-iconbtn" data-step="-1" aria-label="Previous">${I("chevron", "gc-flip")}</button><button type="button" class="ds-iconbtn" data-step="1" aria-label="Next">${I("chevron")}</button></span>
    <h2 class="gc-title">${esc(title(v, d))}</h2>${v === "week" || v === "day" ? `<span class="gc-wk">Week ${weekNo(d)}</span>` : ""}
    <label class="gc-search">${I("search")}<span class="gc-sr">Search the calendar</span><input type="search" placeholder="Search people, clients, to-dos" value="${esc(ST.q)}" autocomplete="off" spellcheck="false"><kbd>/</kbd></label>
    <a class="ds-iconbtn gc-calcom" href="https://app.cal.com/bookings/upcoming" target="_blank" rel="noopener noreferrer" aria-label="Open cal.com bookings" title="cal.com bookings">${L("calcom", 18, false)}</a>
    <button type="button" class="ds-iconbtn gc-keysb" data-keys aria-label="Keyboard shortcuts" title="Shortcuts (?)">?</button>
    <button type="button" class="ds-iconbtn gc-fullb" data-full aria-pressed="${ST.full}" aria-label="Full screen" title="Full screen (f)">${FULL}</button>
    <nav class="ds-tabs gc-views" role="tablist" aria-label="View">${VIEWS().map(([k, l]) => `<button type="button" role="tab" data-view="${k}" aria-selected="${v === k}" title="${esc(l)} (${k[0]})">${l}</button>`).join("")}</nav>
  </header>`;
}
const MENU = `<svg class="ds-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>`;
const FULL = `<svg class="ds-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>`;

const MINB = 40;   // a block is at least this tall (in minutes), so a 15-minute call still shows its name and time on two lines
/* time grid: day (1), 3 days, week (7). 00-24, scrolled to 8:00 the first time. */
function lanes(Lx) {   // side by side when calls overlap
  const out = []; let grp = [], end = 0;
  const flush = () => { const cols = []; grp.forEach(e => { let i = cols.findIndex(t => t <= e.s); if (i < 0) { i = cols.length; cols.push(0); } cols[i] = e.s + Math.max(e.e - e.s, MINB); e._l = i; }); grp.forEach(e => out.push([e, e._l, cols.length])); grp = []; };
  Lx.slice().sort((a, b) => a.s - b.s || b.e - a.e).forEach(e => { if (grp.length && e.s >= end) flush(); grp.push(e); end = Math.max(end, e.s + Math.max(e.e - e.s, MINB)); });
  if (grp.length) flush();
  return out;
}
function grid(days, vis) {
  const t = today(), m = byDay(vis), n = days.length, max = 3;
  const head = days.map(d => `<div class="gc-dh${d === t ? " now" : ""}"><small>${esc(fd(d, { weekday: "short" }))}</small><button type="button" class="gc-dn" data-day="${d}" aria-label="Open ${esc(fd(d, { weekday: "long", day: "numeric", month: "long" }))}">${+d.slice(8)}</button></div>`).join("");
  const allD = days.map(d => (m.get(d) || []).filter(e => !e.timed)), most = Math.max(0, ...allD.map(x => x.length)), cap = ST.allOpen || n === 1 ? Infinity : max;
  const all = days.map((d, i) => { const Lx = allD[i];
    return `<div class="gc-adc" data-slot="${d}">${Lx.slice(0, Lx.length > cap ? cap - 1 : cap).map(e => chip(e, n === 1)).join("")}${Lx.length > cap ? `<button type="button" class="gc-more" data-all>+${Lx.length - cap + 1}<span class="gc-mw2"> more</span></button>` : ""}</div>`; }).join("");
  const cols = days.map(d => {
    const s0 = vStart(d), s1 = vStart(addD(d, 1));
    const segs = vis.filter(e => e.timed && ymd(e.at) === d)   // clipped at the day's end (a 23:00-00:30 call stops at midnight)
      .map(e => ({ ev: e, s: minOf(e.at), e: e.end >= s1 ? 1440 : minOf(e.end) }));   // clock minutes, so a DST day keeps events on their hour row (r5 #48)
    const evs = lanes(segs).map(([x, l, k]) => { const e = x.ev, dur = Math.max(x.e - x.s, 0);
      return `<button type="button" class="gc-ev ${kcls(e)}" data-ev="${esc(e.id)}" data-v="t:${x.s.toFixed(1)};d:${Math.max(dur, MINB).toFixed(1)};l:${l};n:${k}" title="${esc(tip(e))}" aria-label="${esc(tip(e))}">
        <span class="gc-et">${e.clientId || e.email ? avatar(e) : ""}<b>${esc(e.title)}</b></span><small>${esc(span(e))}</small>${dur >= 75 && e.what ? `<small class="gc-ew">${esc(e.what)}</small>` : ""}</button>`; }).join("");
    const nowL = days.includes(t) ? `<i class="gc-now${d === t ? "" : " thin"}" data-v="t:${minOf(Date.now())}" aria-hidden="true"></i>` : "";
    return `<div class="gc-col${d === t ? " now" : d < t ? " past" : ""}${dow(d) > 4 ? " we" : ""}" data-slot="${d}">${evs}${nowL}</div>`; }).join("");
  const ny = !PHONE.matches && pref("ny") !== "0", z0 = vStart(days[0]);   // the second time zone: most leads are in the US
  const hrs = Array.from({ length: 24 }, (_, i) => `<small>${i ? `${ny ? `<i>${esc(hmNY(z0 + i * 36e5))}</i>` : ""}<b>${String(i).padStart(2, "0")}:00</b>` : ""}</small>`).join("") + (days.includes(t) ? `<em class="gc-nowt" data-v="t:${minOf(Date.now())}">${esc(hm(Date.now()))}</em>` : "");
  return `<div class="gc-grid gc-n${n}${ny ? " gc-ny" : ""}">
    <div class="gc-gh"><span class="gc-gut gc-tz">${PHONE.matches ? esc(gmt(days[0])) : `<button type="button" data-ny aria-pressed="${ny}" title="Show or hide New York time">${ny ? "<i>New York</i>" : ""}<b>Vilnius</b></button>`}</span>${head}</div>
    <div class="gc-all"><span class="gc-gut">${most > max && n > 1 ? `<button type="button" class="ds-iconbtn gc-allbtn${ST.allOpen ? " is-open" : ""}" data-all aria-label="${ST.allOpen ? "Show less" : "Show all"}">${I("chevron-down")}</button>` : ""}</span>${all}</div>
    <div class="gc-scroll"><div class="gc-body"><div class="gc-hrs">${hrs}</div>${cols}</div></div></div>`;
}
/* phone month (r4 #23): a 48 px cell can't hold a readable chip, so one tap target per day: a dot per kind + the count; it opens the day's list */
const mDots = (x, Lx) => Lx.length ? `<button type="button" class="gc-more gc-mdots" data-dayp="${x}" aria-label="${esc(`${Lx.length} on ${fd(x, { weekday: "long", day: "numeric", month: "long" })}, open the list`)}">${[...new Set(Lx.map(e => e.kind))].slice(0, 3).map(k => `<i class="gc-dot k-${k}" aria-hidden="true"></i>`).join("")}<b>${Lx.length}</b></button>` : "";
const weeksOf = m0 => addD(wkStart(m0), 35).slice(0, 7) === m0.slice(0, 7) ? 6 : 5;
const mcap = weeks => Math.max(3, Math.floor((Math.max(weeks === 6 ? 108 : 116, (innerHeight - (ST.gy || 150) - 62) / weeks) - 38) / 24));   // rows that fit in one day of the month
function month(d, vis) {
  const m0 = d.slice(0, 7) + "-01", g0 = wkStart(m0), t = today(), m = byDay(vis);
  const weeks = weeksOf(m0), fitN = mcap(weeks);
  const cells = Array.from({ length: weeks * 7 }, (_, i) => addD(g0, i)).map(x => { const Lx = (m.get(x) || []).slice().sort((a, b) => (a.timed ? 1 : 0) - (b.timed ? 1 : 0) || a.at - b.at);
    return `<div class="gc-mc${x.slice(0, 7) !== m0.slice(0, 7) ? " out" : ""}${x === t ? " now" : ""}" data-slot="${x}"><button type="button" class="gc-dn" data-day="${x}" aria-label="Open ${esc(fd(x, { weekday: "long", day: "numeric", month: "long" }))}">${x.slice(8) === "01" ? esc(fd(x, { day: "numeric", month: "short" })) : +x.slice(8)}</button>
      <div class="gc-mcl">${PHONE.matches ? mDots(x, Lx) : Lx.slice(0, Lx.length > fitN ? fitN - 1 : fitN).map(mItem).join("") + (Lx.length > fitN ? `<button type="button" class="gc-more" data-dayp="${x}">+${Lx.length - fitN + 1}<span class="gc-mw2"> more</span></button>` : "")}</div></div>`; }).join("");
  return `<div class="gc-month gc-w${weeks}"><div class="gc-mw">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(x => `<small>${x}</small>`).join("")}</div><div class="gc-mb">${cells}</div></div>`;
}
/* year: 12 small months; the more on a day, the darker. A click on a day lists it. */
function year(d, vis) {
  const y = d.slice(0, 4), t = today(), m = byDay(vis);
  return `<div class="gc-year">${Array.from({ length: 12 }, (_, i) => { const m0 = `${y}-${String(i + 1).padStart(2, "0")}-01`, g0 = wkStart(m0), nx = addM(m0, 1);
    let n = 0; const cells = Array.from({ length: 42 }, (_, j) => addD(g0, j)).map(x => { if (x < m0 || x >= nx) return "<i></i>"; const c = (m.get(x) || []).length; n += c;
      return `<button type="button" class="gc-yd${c ? ` l${c > 7 ? 4 : c > 4 ? 3 : c > 2 ? 2 : 1}` : ""}${x === t ? " now" : ""}" ${c ? `data-dayp="${x}"` : `data-day="${x}"`} aria-label="${esc(`${fd(x, { weekday: "long", day: "numeric", month: "long" })}: ${c || "nothing"}`)}" title="${esc(`${fd(x, { weekday: "short", day: "numeric", month: "short" })}: ${c || "nothing"}`)}">${+x.slice(8)}</button>`; }).join("");
    return `<section><button type="button" class="gc-yh" data-month="${m0}"><b>${esc(fd(m0, { month: "long" }))}</b><small>${n || ""}</small></button><div class="gc-yg">${["M", "T", "W", "T", "F", "S", "S"].map(x => `<small>${x}</small>`).join("")}${cells}</div></section>`; }).join("")}</div>`;
}
/* search: every calendar, ticked or not; the coming ones first */
const hay = e => lc([KLAB[e.kind], e.title, e.client, e.what, e.email, e.owner, e.note, ...(e.group || []).map(x => x.what), ...(e.posts || []).map(x => x.title)].join(" "));
function results(D) {
  const ws = lc(ST.q).split(/\s+/).filter(Boolean), t = today(), hit = events(D).filter(e => { if (e.dup) return false; const h = hay(e); return ws.every(w => h.includes(w)); }), next = hit.filter(e => ymd(e.at) >= t), past = hit.filter(e => ymd(e.at) < t).reverse(), MAX = 60;
  const sec = (h, Lx) => Lx.length ? `<section><h3>${h} <small>${Lx.length > MAX ? `first ${MAX} of ${Lx.length}` : Lx.length}</small></h3><ul>${Lx.slice(0, MAX).map(e => agRow(e, true)).join("")}</ul></section>` : "";
  return `<div class="gc-agenda gc-res">${hit.length ? sec("Coming up", next) + sec("Before today", past) : `<div class="ds-empty"><i class="ds-ico lg" data-tone="neutral">${I("search")}</i><b>Nothing found</b><p>No call, to-do, post or deadline matches “${esc(ST.q)}”.</p></div>`}</div>`;
}
function agRow(e, dated) {
  const when = e.timed ? span(e) : e.kind === "sched" ? `From ${hm(e.at)}` : e.kind === "task" || e.ret ? "All day" : e.group && e.kind === "video" ? "Period ends" : `By ${hm(e.at)}`;
  const side = e.kind === "sched" ? logos(e.plats, 16) : e.kind === "call" && (e.clientId || e.email) ? avatar(e) : "";
  const sub = e.kind === "call" ? (e.agreed ? "Agreed on a call, not booked" : e.cancelled ? "Cancelled" : e.what) : e.kind === "sched" ? (e.failed ? `${e.failed} failed` : "") : e.late && !e.done ? "Late" : "";
  return `<li><button type="button" class="gc-ar ${kcls(e)}" data-ev="${esc(e.id)}" aria-label="${esc(tip(e))}"><span class="gc-at">${dated ? `<b>${esc(fd(ymd(e.at), { weekday: "short", day: "numeric", month: "short", ...(ymd(e.at).slice(0, 4) === today().slice(0, 4) ? {} : { year: "numeric" }) }))}</b>` : ""}${esc(when)}</span><i class="gc-dot" aria-hidden="true"></i>
    <span class="gc-am"><b>${esc(lab(e))}</b>${sub ? `<small>${esc(cut(sub, 80))}</small>` : ""}</span>${side ? `<span class="gc-as">${side}</span>` : ""}</button></li>`;
}
/* r6 #5: one time order across calls, slots and posts; "All day" rows (to-dos, renewals) on top */
const allDay = e => e.kind === "task" || e.ret ? 1 : 0;
function agenda(d, vis) {
  const t = today(), end = addD(d, 14), m = byDay(vis.filter(e => { const x = ymd(e.at); return x >= d && x < end; }));
  const days = [...m.keys()].sort();
  if (d <= t && t < end && !m.has(t)) days.push(t), days.sort();
  if (!days.length) return `<div class="gc-agenda"><div class="ds-empty"><i class="ds-ico lg" data-tone="neutral">${I("calendar")}</i><b>Nothing in these 14 days</b><p>${esc(fd(d, { day: "numeric", month: "short" }))} to ${esc(fd(addD(end, -1), { day: "numeric", month: "short" }))}.</p></div></div>`;
  return `<div class="gc-agenda"><ol>${days.map(x => { const Lx = (m.get(x) || []).slice().sort((a, b) => allDay(b) - allDay(a) || a.at - b.at);
    return `<li class="gc-ad${x === t ? " now" : ""}"><button type="button" class="gc-adate" data-day="${x}" aria-label="Open ${esc(fd(x, { weekday: "long", day: "numeric", month: "long" }))}"><b>${+x.slice(8)}</b><small>${esc(fd(x, { month: "short", weekday: "short" }))}</small></button>
      ${Lx.length ? `<ul>${Lx.map(e => agRow(e)).join("")}</ul>` : `<p class="gc-note gc-free">Nothing booked or due today.</p>`}</li>`; }).join("")}</ol></div>`;
}

/* ---------- the popover (Google style): lives in <body> ---------- */
function prow(icon, html) { return html ? `<div class="gc-pr"><span class="gc-pi">${icon}</span><div>${html}</div></div>` : ""; }
function evPop(e) {
  const st = e.cancelled ? ["neutral", "Cancelled"] : e.kind === "call" ? (e.agreed ? ["info", "Agreed on a call, not booked yet"] : e.held ? ["ok", "Held (Fathom recording)"] : e.done ? ["ok", "Done"] : ["accent", "Booked"])
    : e.kind === "sched" ? (e.failed ? ["risk", `${e.failed} failed`] : ["info", "Scheduled in GHL"]) : e.done ? ["ok", "Done"] : e.missed ? ["risk", "Missed"] : e.late ? ["risk", "Late"] : e.ret ? (e.cancelEnd ? ["watch", "Cancels at period end"] : ["money", "Live retainer"]) : e.status === "waiting" ? ["watch", "Waiting"] : ["neutral", "Open"];
  const rows = [], acts = [];
  rows.push(prow(I("clock"), `${esc(whenLong(e))}<small>${e.timed ? `Vilnius time · ${esc(hmNY(e.at))} in New York` : "Vilnius time"}</small>`));
  rows.push(prow(I("flag"), `<span class="ds-pill" data-tone="${st[0]}">${esc(st[1])}</span>`));
  if (e.kind === "call") {
    if (e.what) rows.push(prow(I("phone"), esc(e.what)));
    rows.push(prow(I("user"), `<span class="gc-who">${avatar(e)}<span>${esc(e.title)}${e.client && e.client !== e.title ? ` · ${esc(e.client)}` : ""}${e.organizer ? `<small>Host: ${esc(e.organizer)}</small>` : ""}</span></span>`));
    if (e.agreed) {
      if (e.fathom) acts.push(ext(e.fathom, `${L("fathom", 16, false)}Fathom moment`));
      acts.push(ext(window.BEJU_BOOK_URL ? window.BEJU_BOOK_URL({ title: e.title, email: e.email, at: e.at }) : "https://cal.com/beju-creative/15min-call", `${L("calcom", 16, false)}Book it`, "ds-btn is-primary sm"));
    }
    if (!e.held && !e.cancelled && !e.agreed) rows.push(prow(I("spark"), e.prep ? `<span class="gc-prep">${esc(e.prep)}</span>` : `<span class="gc-mute">No prep yet. It is written for calls in the next 7 days.</span>`));
    if (e.url && !e.cancelled && !e.done) acts.unshift(ext(e.url, `${I("video")}Join call`, "ds-btn is-primary sm"));
    if (window.BEJU_CALLS_UIDS && window.BEJU_CALLS_UIDS.has(e.id.slice(5))) acts.push(go("calls", `${I("edit")}How did it go?`));
    if (e.email) acts.push(go("job", `${I("arrow")}Open the lead`, "id=" + encodeURIComponent("lead:" + e.email)));
  } else if (e.kind === "sched") {
    rows.push(prow(L("ghl", 18, false), `<ul class="gc-posts">${e.posts.map(g => `<li class="${g.status === "failed" ? "bad" : ""}"><span class="gc-pt">${esc(hm(ms(g.scheduled_at)))}</span>${logos(pord(g.platforms), 14)}<span class="gc-pk">${esc(g.kind || "post")}</span><span class="gc-ptt">${g.status === "failed" ? "<b>Failed.</b> " : ""}${esc(cut(g.title, 90))}</span></li>`).join("")}</ul>`));
    acts.push(go("ghl", `${L("ghl", 16, false)}GHL chats`));
  } else if (e.ret) {
    rows.push(prow(I("money"), e.amount ? `<b>${esc(`${(e.currency || "usd").toUpperCase()} ${new Intl.NumberFormat("en-US").format(e.amount)}`)}</b> every ${esc(e.intervalCount > 1 ? `${e.intervalCount} ${e.interval || "period"}s` : e.interval || "period")}<small>Stripe charges on this day</small>` : `<span class="gc-mute">No amount on this retainer.</span>`));
    acts.push(go("money", `${L("stripe", 16, false)}Live retainers`, "s=retainers"));
  } else if (e.kind === "task") {
    rows.push(prow(I("user"), esc(e.owner === "Both" ? "Simas and Benas" : e.owner)));
    if (e.what) rows.push(prow(I("edit"), `<span class="gc-prep">${esc(cut(e.what, 600))}</span>`));
    if (canMove(e)) { const t = today();
      rows.push(prow(I("calendar"), `<span class="gc-mv"><button type="button" data-move="${t}">Today</button><button type="button" data-move="${addD(t, 1)}">Tomorrow</button><button type="button" data-move="${addD(wkStart(t), 7)}">Next Monday</button><label><span class="gc-sr">Move to a date</span><input type="date" data-moveto value="${ymd(e.at)}"></label><button type="button" data-movego>Move</button></span>`));
      if (!isCheckT(e)) acts.push(`<button type="button" class="ds-btn is-primary sm" data-tick>${I("check")}Mark done</button>`); }
    /* the board loads done to-dos from the last 30 days only (side.js loadTaskList), so an older done one has no card to open (r3 #37) */
    if (!e.done || (e.doneAt && Date.now() - e.doneAt < 30 * DAY)) acts.push(go("todos", `${I("board")}Open on the board`, "t=" + e.taskId));
    else rows.push(prow(I("check"), `<span class="gc-mute">Done more than 30 days ago, so it is off the board.</span>`));
  } else if (e.group) {
    const n = x => x.done ? ["ok", "Done"] : x.missed ? ["risk", "Missed"] : x.late ? ["risk", "Late"] : ["neutral", "Open"], done = e.group.filter(x => x.done).length;
    rows.push(prow(I(KICO[e.kind]), `<b>${done} of ${e.group.length} done</b><ul class="gc-olist">${e.group.slice(0, 40).map(x => `<li><span>${esc(x.what || KLAB[x.kind])}</span><span class="ds-pill" data-tone="${n(x)[0]}">${n(x)[1]}</span></li>`).join("")}</ul>${e.group.length > 40 ? `<small>And ${e.group.length - 40} more on the Obligations page.</small>` : ""}`));
    if (e.owner) rows.push(prow(I("user"), esc(e.owner)));
    acts.push(go("obligations", `${I("board")}Obligations`));
  } else {
    if (e.what) rows.push(prow(I(KICO[e.kind]), esc(e.what)));
    if (e.owner) rows.push(prow(I("user"), esc(e.owner)));
    if (e.note) rows.push(prow(I("edit"), esc(cut(e.note, 300))));
    acts.push(go("job", `${I("arrow")}Open details`, "id=" + encodeURIComponent("obl:" + e.oblId)));
  }
  if (e.clientId) acts.push(go("client", `${I("users")}Open client`, "c=" + e.clientId));
  return `<div class="gc-ph"><i class="gc-sq ${kcls(e)}" aria-hidden="true"></i><div><span class="gc-pkind">${esc(KLAB[e.kind])}</span><h3 id="gc-pop-t" class="${e.cancelled ? "cx" : ""}">${esc(lab(e))}</h3></div></div>
    ${rows.join("")}${acts.length ? `<div class="gc-acts">${acts.join("")}</div>` : ""}`;
}
function dayPop(d) {
  const Lx = (byDay(visible(ST.D)).get(d) || []).slice().sort((a, b) => (a.timed ? 1 : 0) - (b.timed ? 1 : 0) || a.at - b.at);
  return `<div class="gc-dp"><small>${esc(fd(d, { weekday: "short" }))}</small><button type="button" class="gc-dn" data-day="${d}">${+d.slice(8)}</button></div>
    <div class="gc-dpl">${Lx.map(mItem).join("")}</div>`;
}
const addPop = d => `<h3 id="gc-pop-t" class="gc-newh"><i class="gc-sq k-task" aria-hidden="true"></i>New to-do</h3>
  <form class="gc-add" data-form="pop" autocomplete="off" novalidate>${addFields(d, ST.who)}</form>`;
const KEYS = [["c", "Create a to-do"], ["/", "Search"], ["t", "Today"], ["d w m y a", "Day, week, month, year, schedule"], ["← →", "Back, forward"], ["↑ ↓", "A week back, a week on"], ["f", "Full screen"], ["?", "This list"], ["Esc", "Close"]];
const keysPop = () => `<h3 id="gc-pop-t" class="gc-newh">Shortcuts</h3><dl class="gc-keys">${KEYS.map(([k, l]) => `<div><dt>${k.split(" ").map(x => `<kbd>${x}</kbd>`).join("")}</dt><dd>${l}</dd></div>`).join("")}</dl><p class="gc-note">Drag a to-do to another day to move it. Swipe sideways to go back or forward.</p>`;
let POP = null, POPH = "";
function popEl() {
  if (POP && POP.isConnected) return POP;
  POP = document.createElement("div"); POP.id = "gc-pop"; POP.className = "gc-pop"; POP.hidden = true;
  POP.setAttribute("role", "dialog"); POP.setAttribute("aria-labelledby", "gc-pop-t");
  document.body.appendChild(POP);
  POP.addEventListener("click", popClick); POP.addEventListener("submit", ev => { ev.preventDefault(); save(ev.target); });
  POP.addEventListener("input", ev => { const f = ev.target.closest(".gc-add"); if (f) { if (ev.target.matches("[aria-invalid]")) unbad(f); newChip(f); } });
  POP.addEventListener("keydown", ev => {
    if (ev.key === "Enter" && ev.target.matches("[data-moveto]")) { ev.preventDefault(); return POP.querySelector("[data-movego]").click(); }   // r5 #26: Tab and Shift+Tab stay inside the open popover
    if (ev.key !== "Tab") return;
    const fs = [...POP.querySelectorAll("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])")].filter(x => x.offsetParent !== null || x.getClientRects().length);
    if (!fs.length) return ev.preventDefault();
    const a = document.activeElement, i = fs.indexOf(a);
    if (ev.shiftKey && (i <= 0)) { ev.preventDefault(); fs[fs.length - 1].focus(); }
    else if (!ev.shiftKey && (i === fs.length - 1 || i < 0)) { ev.preventDefault(); fs[0].focus(); }
  });
  return POP;
}
function popHtml(p) { return p.type === "ev" ? evPop(EV_BY.get(p.id)) : p.type === "day" ? dayPop(p.d) : p.type === "keys" ? keysPop() : addPop(p.d); }
function place(el, a) {
  const r = a.getBoundingClientRect(), W = innerWidth, H = innerHeight, w = Math.min(420, W - 24), h = el.offsetHeight || 300;
  let x = r.right + 10; if (x + w > W - 12) x = r.left - w - 10; if (x < 12) x = Math.max(12, Math.min(W - w - 12, r.left + r.width / 2 - w / 2));
  let y = Math.max(12, Math.min(H - h - 12, r.top - 8));
  el.style.setProperty("--x", Math.round(x) + "px"); el.style.setProperty("--y", Math.round(y) + "px");
  el.style.setProperty("--ox", Math.round(r.left + r.width / 2 - x) + "px"); el.style.setProperty("--oy", Math.round(r.top + r.height / 2 - y) + "px");
}
function openPop(p, anchorEl) {
  if (p.type === "ev" && !EV_BY.get(p.id)) return closePop();
  const el = popEl(), was = !el.hidden;
  ST.pop = { ...p, sel: anchorEl && anchorEl.dataset.ev ? `[data-ev="${CSS.escape(anchorEl.dataset.ev)}"]` : p.type === "day" ? `[data-dayp="${p.d}"]` : null, anchor: anchorEl };
  POPH = popHtml(p);
  el.innerHTML = `<div class="gc-pbar"><button type="button" class="ds-iconbtn" data-close aria-label="Close">${I("x")}</button></div><div class="gc-pb${was ? " gc-swap" : ""}">${POPH}</div>`;
  el.classList.toggle("is-wide", p.type === "ev" && EV_BY.get(p.id).kind === "sched");
  if (!was) { el.hidden = false; el.classList.remove("is-open"); }
  if (anchorEl) place(el, anchorEl);
  requestAnimationFrame(() => { el.classList.add("is-open"); if (anchorEl) place(el, anchorEl); });
  const f = el.querySelector("input[name=title]"); if (f) setTimeout(() => f.focus(), calm() ? 0 : 160); else { el.tabIndex = -1; el.focus({ preventScroll: true }); }
}
/* new data under an open popover: redraw its details (never a quick-add form: that would wipe what is being typed) (r5 #47) */
function refreshPop() {
  const p = ST.pop, el = POP; if (!p || !el || el.hidden || (p.type !== "ev" && p.type !== "day")) return;
  const pb = el.querySelector(".gc-pb"), html = popHtml(p); if (!pb || POPH === html) return;
  const had = el.contains(document.activeElement);
  pb.innerHTML = html; POPH = html;
  el.classList.toggle("is-wide", p.type === "ev" && EV_BY.get(p.id).kind === "sched");
  if (had) { el.tabIndex = -1; el.focus({ preventScroll: true }); }
}
function closePop(back = true) {
  const el = POP; const p = ST.pop; ST.pop = null; root()?.querySelectorAll(".gc-new").forEach(x => x.remove());
  if (ST.sel) { const old = root() && root().querySelector(`[data-ev="${CSS.escape(ST.sel)}"]`); old && old.classList.remove("on"); ST.sel = null; }
  if (!el || el.hidden) return;
  el.classList.remove("is-open");
  const done = () => { if (!ST.pop) { el.hidden = true; el.innerHTML = ""; } };
  calm() ? done() : setTimeout(done, 160);
  if (back && p && p.sel) root()?.querySelector(p.sel)?.focus({ preventScroll: true });
}
function popClick(ev) {
  const t = ev.target.closest("button, a"); if (!t) return;
  const mv = t.dataset.move || (t.hasAttribute("data-movego") ? POP.querySelector("[data-moveto]").value : "");
  if (t.hasAttribute("data-movego") && !isD(mv)) return POP.querySelector("[data-moveto]").focus();
  if (mv || t.hasAttribute("data-tick")) { const e = ST.pop && EV_BY.get(ST.pop.id); closePop(false); ST.kb = ev.detail === 0; if (e) mv ? moveTask(e, mv) : tickTask(e); return; }
  if (t.matches("a")) { closePop(false); return; }   // in-app links are routed by hub.js; outside links open a new tab
  if (t.hasAttribute("data-close")) return closePop();
  if (t.dataset.ev) return selectEv(t.dataset.ev, ST.pop && ST.pop.anchor);
  if (t.dataset.day) { closePop(false); setUrl({ d: t.dataset.day, v: "day" }); return paint(); }
}
function selectEv(id, anchorEl) {
  const r = root(); if (!r) return;
  r.querySelectorAll(".gc-ev.on, .gc-chip.on, .gc-mi.on, .gc-ar.on").forEach(x => x.classList.remove("on"));
  ST.sel = id; const a = r.querySelector(`[data-ev="${CSS.escape(id)}"]`) || anchorEl; a && a.classList && a.classList.add("on");
  openPop({ type: "ev", id }, a && a.isConnected ? a : anchorEl);
}

/* the new to-do shows in its day while it is typed (an all-day chip: a to-do has a day, not a time) */
function newChip(f) {
  const r = root(); if (!r) return null; r.querySelectorAll(".gc-new").forEach(x => x.remove());
  const d = f.due.value, b = f.querySelector("[data-book]"); if (b && isD(d)) b.href = bookOn(d);
  const box = isD(d) && r.querySelector(`.gc-adc[data-slot="${d}"], .gc-mc[data-slot="${d}"] .gc-mcl`); if (!box) return null;
  const c = document.createElement("span"); c.className = "gc-chip k-task gc-new"; c.innerHTML = `<span class="gc-ci">${I("check")}</span><span class="gc-ct"></span>`; c.lastChild.textContent = f.title.value.trim() || "New to-do"; box.prepend(c);
  return c;
}

/* ---------- move or tick a to-do: shown at once, saved with the board's own write, with Undo ---------- */
let SNT = null;
function snack(msg, undo, focus) {
  let s = document.getElementById("gc-snack"); if (!s) { s = document.createElement("div"); s.id = "gc-snack"; s.className = "gc-snack"; s.setAttribute("role", "status"); document.body.appendChild(s); }
  const shut = () => { clearTimeout(SNT); SNT = setTimeout(() => s.classList.remove("is-open"), 7000); };
  s.innerHTML = `<span>${esc(msg)}</span>${undo ? `<button type="button">Undo</button>` : ""}`; s.classList.add("is-open"); shut();
  s.onpointerenter = s.onfocusin = () => clearTimeout(SNT); s.onpointerleave = s.onfocusout = shut;   // it waits while someone is on it
  const b = s.querySelector("button"); if (!b) return;
  b.onclick = () => { if (ST.saving) return ST.api.toast("Still saving the last change. Try again in a moment."); s.classList.remove("is-open"); undo(); };
  if (focus) requestAnimationFrame(() => b.focus());
}
/* Our own changes, by to-do. A page read that started before a save ended can still hold the old row: view() puts these on top of it. */
const MINE = new Map();
const reread = () => { if (onCal() && window.BEJU_CRM_PAGE) window.BEJU_CRM_PAGE("calendar", Object.fromEntries(qs().entries())); };
async function writeT(id, patch, now, msg, base) {   // base = the row as we saved it a moment ago (Undo only)
  const find = () => (ST.D.tasks || []).find(x => x.id === id), row = base || find(), W = window.BEJU_CRM_TODOS, kb = ST.kb; ST.kb = false; if (!row || !W || !W.set) return;
  if (ST.saving) return ST.api.toast("Still saving the last change. Try again in a moment.");
  const old = { ...row }, back = { status: old.status, done_at: old.done_at, due_at: old.due_at };
  const put = (v, till) => { MINE.set(id, { v, till }); const x = find(); if (x) Object.assign(x, v); EV_FOR = null; if (onCal()) paint(); };
  ST.saving = true; put(now, Infinity);
  try {
    await W.set(old, patch); put(now, Date.now());
    snack(msg, base ? null : () => writeT(id, "st" in patch ? { st: old.status } : { due: ymd(ms(old.due_at)), dueAt: old.due_at }, back, "Put back", { ...old, ...now }), kb);
  } catch { put(back, 0); MINE.delete(id); ST.api.toast("Couldn't save that. Reading the to-do again."); setTimeout(reread, 300); }
  finally { ST.saving = false; }
}
function moveTask(e, d) {
  if (!canMove(e) || !isD(d) || ymd(e.at) === d) return;
  let at = vStart(d) + minOf(e.at) * MIN; at += (((minOf(e.at) - minOf(at) + 2160) % 1440) - 720) * MIN;   // the same time of day, also over a clock change
  const iso = new Date(at).toISOString();
  return writeT(e.taskId, { due: d, dueAt: iso }, { due_at: iso }, `Moved to ${fd(d, { weekday: "long", day: "numeric", month: "long" })}`);
}
const tickTask = e => canMove(e) && !isCheckT(e) ? writeT(e.taskId, { st: "done" }, { status: "done", done_at: new Date().toISOString() }, "Marked done") : null;

/* drag a to-do onto another day (week, month or the small month). Mouse and pen; on a phone the popover moves it. */
function dragEnd(drop) {
  const g = ST.drag; ST.drag = null; if (!g || !g.on) return;
  ST.dragged = Date.now(); g.ghost.remove(); const r = root(); if (r) { r.removeAttribute("data-keep"); r.classList.remove("is-drag"); r.querySelectorAll(".drop, .lift").forEach(x => x.classList.remove("drop", "lift")); }
  const e = EV_BY.get(g.id); if (drop && g.to && e) moveTask(e, g.to);
}
document.addEventListener("pointermove", ev => {
  const g = ST.drag, r = root(); if (!g) return; if (!r || !(ev.buttons & 1)) return dragEnd(false);
  if (!g.on) {
    if (Math.hypot(ev.clientX - g.x, ev.clientY - g.y) < 6) return;
    const b = g.el.getBoundingClientRect(); g.on = true; g.dx = g.x - b.left; g.dy = g.y - b.top; closePop(false);
    g.ghost = g.el.cloneNode(true); g.ghost.removeAttribute("data-ev"); g.ghost.classList.add("gc-fly"); g.ghost.style.setProperty("--w", Math.round(Math.max(b.width, 150)) + "px"); r.appendChild(g.ghost);
    g.el.classList.add("lift"); r.classList.add("is-drag"); r.setAttribute("data-keep", "");   // side.js does not redraw the page under a drag
  }
  g.ghost.style.setProperty("--x", ev.clientX - g.dx + "px"); g.ghost.style.setProperty("--y", ev.clientY - g.dy + "px");
  const o = document.elementFromPoint(ev.clientX, ev.clientY), t = o && o.closest("[data-slot], .gc-md[data-go]"), d = t && r.contains(t) ? t.dataset.slot || t.dataset.go : null;
  if (d !== g.to) { r.querySelectorAll(".drop").forEach(x => x.classList.remove("drop")); if (d) r.querySelectorAll(`[data-slot="${d}"], .gc-md[data-go="${d}"]`).forEach(x => x.classList.add("drop")); g.to = d; }
});
document.addEventListener("pointerup", () => dragEnd(true));
document.addEventListener("pointercancel", () => dragEnd(false));

/* full screen: the calendar covers the whole CRM */
function full(on) { ST.full = on; document.documentElement.classList.toggle("gc-full", on); const r = root(); if (r) { r.querySelector("[data-full]")?.setAttribute("aria-pressed", on); fit(r); if (view() === "month") paint(); } }

/* ---------- render ---------- */
function range(v, d) {   // the first and last day on screen
  const m0 = d.slice(0, 7) + "-01";
  return v === "month" ? [wkStart(m0), addD(wkStart(m0), weeksOf(m0) * 7 - 1)] : v === "week" ? [wkStart(d), addD(wkStart(d), 6)] : v === "year" ? [d.slice(0, 4) + "-01-01", d.slice(0, 4) + "-12-31"] : v === "agenda" ? [d, addD(d, 13)] : [d, v === "3day" ? addD(d, 2) : d];
}
function mainHtml(D) {
  const v = view(), d = anchor(); if (ST.q.trim()) return results(D);
  const vis = visible(D), days = v === "day" ? [d] : v === "3day" ? [d, addD(d, 1), addD(d, 2)] : Array.from({ length: 7 }, (_, i) => addD(wkStart(d), i));
  const body = v === "month" ? month(d, vis) : v === "year" ? year(d, vis) : v === "agenda" ? agenda(d, vis) : grid(days, vis);
  const warn = (D.callsErr ? `<p class="gc-warn">${I("alert")}Calls could not be read. Showing only today's calls from the shared data.</p>` : "")
    + (vStart(range(v, d)[0]) < Date.now() - 30 * DAY ? `<p class="gc-warn is-mute">${I("clock")}Closed deadlines older than 30 days are not shown.</p>` : "");
  return `${warn}<div class="gc-view gc-v-${v}">${body}</div>`;
}
function inner(D) {
  const v = view(), d = anchor(), [a, b] = range(v, d), cnt = {};
  const calls = shown().has("call");
  events(D).forEach(e => { const x = ymd(e.at); if (e.dup && calls) return; if (x >= a && x <= b) cnt[e.kind] = (cnt[e.kind] || 0) + (e.posts || e.group || [0]).length; });
  if (ST.sel && !EV_BY.get(ST.sel)) ST.sel = null;
  return `${top(v, d)}${PHONE.matches ? upNext() : ""}<div class="gc-wrap${pref("rail") === "0" ? " no-rail" : ""}">${rail(v, d, cnt)}<section class="gc-main" aria-label="Calendar">${mainHtml(D)}</section></div>
    <button type="button" class="gc-fab" data-add="${esc(d)}" aria-label="Add a to-do">${I("plus")}</button>`;
}
function vars(rt) { rt.querySelectorAll("[data-v]").forEach(el => el.dataset.v.split(";").forEach(p => { const i = p.indexOf(":"); if (i > 0) el.style.setProperty("--" + p.slice(0, i), p.slice(i + 1)); })); }
const root = () => document.getElementById("cal-root");
function fit(r) { const y = r.getBoundingClientRect().top + scrollY; ST.gy = ST.full ? 80 : Math.max(0, Math.round(y)); r.style.setProperty("--gc-y", Math.max(0, Math.round(y)) + "px"); }
function after(r, dir) {   // after every render: vars, height, scroll, tabs slide, motion
  vars(r); fit(r);
  const sc = r.querySelector(".gc-scroll");
  if (sc) { if (ST.scroll == null) { const hh = parseFloat(getComputedStyle(sc).getPropertyValue("--gc-hh")) || HH, nowH = +new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Europe/Vilnius" }).format(new Date());
    const startH = nowH < 8 ? Math.max(0, nowH - 1) : Math.max(8, nowH - 2);   // like Google: open near now (08:00 in the morning)
    sc.scrollTop = Math.max(0, startH * hh - 6); }
  else sc.scrollTop = ST.scroll; sc.addEventListener("scroll", () => { ST.scroll = sc.scrollTop; }, { passive: true }); }
  const key = view() + "|" + (view() === "month" ? anchor().slice(0, 7) : view() === "year" ? anchor().slice(0, 4) : anchor());
  const vw = r.querySelector(".gc-view");
  if (ST.lastKey && ST.lastKey !== key && vw && !calm()) { vw.classList.add(dir > 0 ? "gc-in-r" : dir < 0 ? "gc-in-l" : "gc-in"); }
  if (ST.lastKey !== key) { const ny = r.querySelector('.gc-yd.now'), yb = ny && ny.closest('.gc-year'); if (yb) yb.scrollTop = Math.max(0, ny.closest('section').offsetTop - yb.offsetTop - 24); }   // the year opens on this month
  ST.lastKey = key;
  const tb = r.querySelector(".gc-views");
  if (tb && ST.tab && window.BEJU_MOTION) { tb.style.setProperty("--ds-ti-x", ST.tab[0]); tb.style.setProperty("--ds-ti-w", ST.tab[1]); requestAnimationFrame(() => requestAnimationFrame(() => window.BEJU_MOTION.tabs(tb))); }
  if (ST.pop) {   // keep the open popover on its (new) anchor
    const a = ST.pop.sel && r.querySelector(ST.pop.sel);
    if (ST.pop.type === "ev" && !EV_BY.get(ST.pop.id)) closePop(false);
    else if (a) { ST.pop.anchor = a; if (ST.pop.type === "ev") a.classList.add("on"); refreshPop(); place(popEl(), a); }
  }
}
function paint(dir = 0) {
  const r = root(); if (!r || !ST.D) return;
  const tb = r.querySelector(".gc-views"); ST.tab = tb ? [tb.style.getPropertyValue("--ds-ti-x"), tb.style.getPropertyValue("--ds-ti-w")] : null;
  r.innerHTML = inner(ST.D);
  after(r, dir);
}
/* search repaints the main part only, so the field keeps its focus */
function find(q) { const r = root(); if (!r) return; ST.q = q; closePop(false); r.querySelector(".gc-main").innerHTML = mainHtml(ST.D); r.classList.toggle("is-find", !!q.trim()); after(r, 0); }
function clearQ() { if (!ST.q) return; ST.q = ""; root()?.classList.remove("is-find"); }
function step(n) {
  const v = view(), d = anchor();
  setUrl({ d: v === "month" ? addM(d, n) : v === "year" ? addM(d.slice(0, 4) + "-01-01", 12 * n) : v === "week" ? addD(d, 7 * n) : v === "3day" ? addD(d, 3 * n) : v === "agenda" ? addD(d, 14 * n) : addD(d, n) });
}
async function who() { if (ST.who !== undefined || !ST.api) return; const me = await ST.api.me().catch(() => null); ST.who = me && me.who; }
async function openAdd(d, anchorEl) {
  closePop(false); await who(); if (!onCal()) return; d = isD(d) ? d : anchor(); openPop({ type: "add", d }, anchorEl);
  const c = newChip(POP.querySelector("form")); if (c && !PHONE.matches) { ST.pop.anchor = c; place(POP, c); }
}
/* a field the form can't save without: say why under the fields, mark it invalid, focus it (r5 #24). Typing clears it. */
function bad(f, inp, msg) {
  const er = f.querySelector(".gc-ferr"); window.BEJU_MOTION?.shake(inp.closest(".gc-f"));
  f.querySelectorAll("[aria-invalid]").forEach(x => { x.removeAttribute("aria-invalid"); x.removeAttribute("aria-describedby"); });
  if (er) { er.textContent = msg; er.hidden = false; inp.setAttribute("aria-describedby", er.id); }
  inp.setAttribute("aria-invalid", "true"); inp.focus();
}
function unbad(f) { const er = f.querySelector(".gc-ferr"); if (er) { er.hidden = true; er.textContent = ""; } f.querySelectorAll("[aria-invalid]").forEach(x => { x.removeAttribute("aria-invalid"); x.removeAttribute("aria-describedby"); }); }
async function save(f) {
  if (!ST.api) return;
  if (ST.saving) { ST.api.toast("Still saving the last to-do. Try again in a moment."); return; }   /* r6 #26: say why the click did nothing */
  const A = ST.api, title = f.title.value.trim(), due = f.due.value, owner = (f.querySelector("input[name=owner]:checked") || {}).value || "Both", detail = f.detail.value.trim() || null;
  if (!title) return bad(f, f.title, "Write what the to-do is.");
  if (!isD(due)) return bad(f, f.due, "Pick a date.");
  const btn = f.querySelector("[type=submit]"); ST.saving = true; btn.disabled = true;
  const at0 = qs().get("d") + "|" + view();   // where the user was at submit: a slow save must not move them if they moved on (r4 #32)
  try {
    const sb = A.sb(), me = await A.me().catch(() => null);
    /* same row as the To-dos board's "Add a to-do" (side.js): todo_cards, column To do, on top of that founder's column (pos - 1024) */
    const tp = await sb.from("tasks").select("pos").in("source", FSRC).in("status", ["todo", "doing"]).eq("owner", owner).order("pos", { ascending: true }).limit(1);
    const p0 = tp && !tp.error && tp.data && tp.data[0] ? +tp.data[0].pos : null;
    const row = { title, detail, owner, due, col: "todo", pos: p0 == null || isNaN(p0) ? 1024 : p0 - 1024, created_by: (me && me.name) || null };
    const ins = await sb.from("todo_cards").insert(row).select().single(); if (ins.error) throw ins.error;
    const t = ins.data && ins.data.id != null ? await sb.from("tasks").select(TCOLS).eq("source", "board").eq("source_ref", String(ins.data.id)).maybeSingle() : null;
    window.BEJU_MOTION?.successCheck(btn);
    A.toast("To-do added");
    /* the save is slow: if the user opened another popover meanwhile, leave it and the date alone (r3 #38) */
    const mine = f.isConnected && ST.pop && ST.pop.type === "add";
    if (mine) closePop(false);
    if (t && t.data) { if (!(ST.D.tasks || []).some(x => x.id === t.data.id)) ST.D.tasks = (ST.D.tasks || []).concat(t.data); EV_FOR = null; if (mine && onCal() && qs().get("d") + "|" + view() === at0) setUrl({ d: due }); if (onCal()) paint(); }
    else if (!onCal()) {}   // the user left the calendar meanwhile: don't pull them back (r4 #32)
    else if (window.BEJU_CRM_PAGE) window.BEJU_CRM_PAGE("calendar", Object.fromEntries(qs().entries()));   // re-read; the DB copies the card into tasks
    else paint();
  } catch (e) { window.BEJU_MOTION?.shake(btn); A.toast("Couldn't add that to-do. Check your connection."); btn.disabled = false; }
  finally { ST.saving = false; }
}

/* ---------- once, at module level: keys, outside click, the now-line tick ---------- */
const onCal = () => !!root() && qs().get("p") === "calendar";
document.addEventListener("keydown", ev => {
  if (!onCal() || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  if (document.querySelector("#pal:not([hidden]), #dlg:not([hidden]), #drawer:not([hidden]), #veil:not([hidden]), .rl-peek, .ds-panel:not([hidden])")) return;
  if (ev.key === "Escape") {   // one step at a time: the drag, the popover, the search, full screen
    const inQ = document.activeElement?.closest?.(".gc-search");
    if (ST.drag && ST.drag.on) dragEnd(false); else if (ST.pop) closePop(); else if (inQ || ST.q) { clearQ(); paint(); } else if (ST.full) full(false); else return;
    ev.preventDefault(); ev.stopPropagation(); return;
  }
  const ae = document.activeElement; if (/^(INPUT|TEXTAREA|SELECT)$/.test(ae?.tagName || "") || ae?.isContentEditable) return;
  if (ae && ae.matches && ae.matches(".gc-views [role=tab]")) {   // the view tabs: arrows move between views, focus follows the new tab (r3 #8)
    const all = [...ae.parentNode.querySelectorAll("[role=tab]")], i = all.indexOf(ae);
    const j = ev.key === "ArrowRight" ? (i + 1) % all.length : ev.key === "ArrowLeft" ? (i + all.length - 1) % all.length : ev.key === "Home" ? 0 : ev.key === "End" ? all.length - 1 : null;
    if (j != null) {
      ev.preventDefault(); ev.stopPropagation(); closePop(false); setUrl({ v: all[j].dataset.view }); paint();
      root()?.querySelector(".gc-views [role=tab][aria-selected=true]")?.focus();
      return;
    }
  }
  if (ae && ae.matches && ae.matches(".gc-md")) {   // the mini month: one tab stop, arrows move between days (r5 #25)
    const mv = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[ev.key];
    const all = [...ae.parentNode.querySelectorAll(".gc-md")], i = all.indexOf(ae);
    const j = mv ? i + mv : ev.key === "Home" ? i - (i % 7) : ev.key === "End" ? i - (i % 7) + 6 : null;
    if (j != null) {
      ev.preventDefault(); ev.stopPropagation();
      const nx = all[Math.max(0, Math.min(all.length - 1, j))];   // clamped to the 6 weeks shown; the < > buttons change the month
      all.forEach(b => { b.tabIndex = b === nx ? 0 : -1; }); nx.focus();
      return;
    }
  }
  let kOn = true; try { kOn = localStorage.getItem("beju-crm-keys") !== "off"; } catch {}
  if (!kOn && ev.key.length === 1) return;   // "Single-key shortcuts: Off" in the account menu
  const n = { ArrowLeft: -1, ArrowRight: 1, j: 1, k: -1 }[ev.key], wk = { ArrowUp: -7, ArrowDown: 7 }[ev.key], vk = { d: "day", w: PHONE.matches ? "3day" : "week", m: "month", y: PHONE.matches ? "month" : "year", a: "agenda" }[ev.key];
  if (n || wk || vk || ev.key === "t") clearQ();
  if (ev.key === "c") { ev.preventDefault(); return openAdd(anchor(), root().querySelector(".gc-create")); }
  if (ev.key === "/") { ev.preventDefault(); ev.stopPropagation(); return root().querySelector(".gc-search input")?.focus(); }
  if (ev.key === "?") { ev.preventDefault(); ev.stopPropagation(); return keysOpen(); }
  if (ev.key === "f") { ev.preventDefault(); return full(!ST.full); }
  if (n) { ev.preventDefault(); closePop(false); step(n); return paint(n); }
  if (wk) { ev.preventDefault(); closePop(false); setUrl({ d: addD(anchor(), wk) }); return paint(Math.sign(wk)); }
  if (vk) { ev.preventDefault(); ev.stopPropagation(); closePop(false); setUrl({ v: vk }); return paint(); }
  if (ev.key === "t") { ev.preventDefault(); closePop(false); setUrl({ d: today() }); return paint(); }
}, true);
const keysOpen = () => { const b = root().querySelector("[data-keys]"); ST.pop && ST.pop.type === "keys" ? closePop() : openPop({ type: "keys" }, b); };
document.addEventListener("pointerdown", ev => {
  if (!ST.pop || !POP || POP.hidden) return;
  if (POP.contains(ev.target) || ev.target.closest("[data-ev], [data-dayp], [data-add], [data-keys], #toasts")) return;
  closePop(false);
}, true);
let RZ = null;
addEventListener("resize", () => { const r = root(); if (r && onCal()) { fit(r); clearTimeout(RZ); if (view() === "month" && !ST.pop && !ST.q) RZ = setTimeout(() => { if (onCal() && !ST.pop && !ST.q && !ST.drag) paint(); }, 200); if (ST.pop && ST.pop.anchor && ST.pop.anchor.isConnected) place(popEl(), ST.pop.anchor); } });
let DAYNOW = today();
setInterval(() => {
  const r = root(); if (!r || !onCal() || document.hidden) return;
  if (today() !== DAYNOW && !ST.drag) { DAYNOW = today(); EV_FOR = null; return paint(); }   // midnight: move the "today" marks
  r.querySelectorAll(".gc-now, .gc-nowt").forEach(el => el.style.setProperty("--t", String(minOf(Date.now()))));
  const nt = r.querySelector(".gc-nowt"); if (nt) nt.textContent = hm(Date.now());
  const nx = r.querySelector(".gc-next"); if (nx && ST.D && !nx.contains(document.activeElement)) nx.outerHTML = upNext();   // the countdown
}, 30000);
PHONE.addEventListener?.("change", () => { if (onCal()) { closePop(false); paint(); } });
addEventListener("popstate", () => closePop(false));

let GONE = null;
function wire(api) {
  const r = root(); if (!r) return; ST.api = api;
  if (POP && !POP.hidden && !ST.pop) closePop(false);
  after(r, 0);
  if (!GONE && r.parentNode) { GONE = new MutationObserver(() => { if (root()) return; if (POP && !POP.hidden) closePop(false); ST.q = ""; if (ST.full) full(false); }); GONE.observe(api.el || r.parentNode, { childList: true }); }   // left the page: drop the popover
  who();
  r.addEventListener("click", ev => {
    const t = ev.target.closest("button, a, input, label, [data-slot]"); if (!t || !r.contains(t)) return;
    if (ST.dragged && Date.now() - ST.dragged < 300) return;   // the click that ends a drag
    if (t.matches("a, input, label")) return;   // in-app links (data-hb-p), outside links, the calendar ticks
    if (t.dataset.ev) { if (ST.pop && ST.pop.type === "ev" && ST.pop.id === t.dataset.ev) return closePop(); return selectEv(t.dataset.ev, t); }
    if (t.dataset.dayp) return openPop({ type: "day", d: t.dataset.dayp }, t);
    if (t.dataset.add) return openAdd(t.dataset.add, t);
    if (t.hasAttribute("data-all")) { ST.allOpen = !ST.allOpen; return paint(); }
    if (t.dataset.jump) { const e = EV_BY.get(t.dataset.jump); if (!e) return; clearQ(); ST.scroll = null; setUrl({ d: ymd(e.at) }); paint(); return selectEv(e.id, root().querySelector(".gc-nx")); }
    if (t.dataset.month) { closePop(false); setUrl({ d: t.dataset.month, v: "month" }); return paint(); }
    if (t.hasAttribute("data-keys")) return keysOpen();
    if (t.hasAttribute("data-full")) return full(!ST.full);
    if (t.hasAttribute("data-ny")) { pref("ny", pref("ny") === "0" ? "1" : "0"); return paint(); }
    if (t.hasAttribute("data-rail")) {   // wide screens: the panel folds away and stays so; small ones: it opens over the grid
      if (innerWidth > 860) { const w = r.querySelector(".gc-wrap"), off = w.classList.toggle("no-rail"); pref("rail", off ? "0" : "1"); return; }
      ST.rail = !ST.rail; r.querySelector(".gc-rail")?.classList.toggle("is-open", ST.rail); return; }
    if (t.dataset.view || t.dataset.step || t.dataset.mm || t.dataset.go || t.dataset.day) clearQ();
    if (t.dataset.view) { closePop(false); setUrl({ v: t.dataset.view }); paint(); root()?.querySelector(".gc-views [role=tab][aria-selected=true]")?.focus(); return; }
    if (t.dataset.step) { closePop(false); step(+t.dataset.step); return paint(+t.dataset.step); }
    if (t.dataset.mm) { setUrl({ d: addM(anchor(), +t.dataset.mm) }); return paint(+t.dataset.mm); }
    if (t.dataset.go) { closePop(false); const was = anchor(), mini = t.matches(".gc-md"); setUrl({ d: t.dataset.go }); if (PHONE.matches) ST.rail = false;
      paint(Math.sign(Date.parse(t.dataset.go) - Date.parse(was)));
      if (mini && !PHONE.matches) root()?.querySelector(".gc-md.sel")?.focus({ preventScroll: true });   // keyboard users stay in the mini month
      return; }
    if (t.dataset.day) { closePop(false); setUrl({ d: t.dataset.day, v: "day" }); return paint(); }
    if (t.dataset.slot && !ev.target.closest("button")) {   // an empty slot or day: quick add (to-dos are date only)
      if (!t.matches(".gc-col")) return openAdd(t.dataset.slot, t);
      const a = document.createElement("span"); a.className = "gc-ghost";   // a 1 px anchor where the click was (no time is saved)
      a.style.setProperty("--gy", Math.round(ev.clientY - t.getBoundingClientRect().top) + "px");
      t.querySelectorAll(".gc-ghost").forEach(x => x.remove()); t.appendChild(a);
      return openAdd(t.dataset.slot, a);
    }
  });
  r.addEventListener("change", ev => { const k = ev.target.dataset && ev.target.dataset.kind; if (k) { toggleKind(k); closePop(false); paint(); r.querySelector(`[data-kind="${k}"]`)?.focus(); } });
  r.addEventListener("input", ev => { if (ev.target.closest(".gc-search")) find(ev.target.value); });
  r.addEventListener("pointerdown", ev => { const t = ev.target.closest(".can-move[data-ev]"); if (t && !ev.button && ev.pointerType !== "touch" && !ST.saving) ST.drag = { id: t.dataset.ev, el: t, x: ev.clientX, y: ev.clientY, on: false, to: null }; });
  r.addEventListener("dragstart", ev => ev.preventDefault());
  /* two fingers sideways on a trackpad, or a sideways swipe on a phone = back / forward */
  let wx = 0, lock = 0, idle = null, tc = null;
  const turn = n => { closePop(false); step(n); paint(n); };
  r.addEventListener("wheel", ev => { if (Math.abs(ev.deltaX) <= Math.abs(ev.deltaY) * 1.5 || !ev.target.closest(".gc-main") || ST.q || ev.ctrlKey) return;
    ev.preventDefault(); clearTimeout(idle); idle = setTimeout(() => { wx = 0; lock = 0; }, 180); if (lock) return; wx += ev.deltaX; if (Math.abs(wx) > 90) { const n = Math.sign(wx); wx = 0; lock = 1; turn(n); } }, { passive: false });   // one page per swipe: the lock opens when the swipe stops
  r.addEventListener("touchstart", ev => { tc = ev.touches.length === 1 && ev.target.closest(".gc-main") ? [ev.touches[0].clientX, ev.touches[0].clientY] : null; }, { passive: true });
  r.addEventListener("touchend", ev => { if (!tc || ST.q) return; const x = ev.changedTouches[0].clientX - tc[0], y = ev.changedTouches[0].clientY - tc[1]; tc = null; if (Math.abs(x) > 70 && Math.abs(x) > Math.abs(y) * 2) turn(x < 0 ? 1 : -1); }, { passive: true });
}

(window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {}).calendar = {
  title: "Calendar",
  head: ["Calendar", ""],
  load: async api => {
    const O = window.BEJU_OPS; if (!O) throw new Error("The calendar needs ops.js. Reload the page.");
    const from = Date.now(), since = new Date(from - 400 * DAY).toISOString();
    const [S, calls, tasks, fcalls, sched] = await Promise.all([O.snap(api, true),
      api.all("calls", "uid,name,email,title,start_at,end_at,status,meet_url,booked_at,organizer,prep_md", q => q.gte("start_at", since)).catch(() => null),
      api.all("tasks", TCOLS, q => q.in("source", FSRC).in("status", ["todo", "doing", "waiting", "fixing", "done"]).gte("due_at", since)).catch(() => []),
      api.all("fathom_calls", "recording_id,share_url,url", q => q.gte("start_at", since)).catch(() => []),
      api.all("ghl_scheduled_posts", "client,client_id,kind,platforms,status,scheduled_at,title", q => q.gte("scheduled_at", new Date(Date.now() - 2 * DAY).toISOString()).order("scheduled_at")).catch(() => [])]);
    const fathomUrl = {}; (fcalls || []).forEach(f => { const u = /^https:\/\/fathom\.video\//.test(f.share_url || "") ? f.share_url : /^https:\/\/fathom\.video\//.test(f.url || "") ? f.url : ""; if (u) fathomUrl[String(f.recording_id)] = u; });
    return { S, calls: calls || (S.calls || []), callsErr: !calls, tasks, sched, fathomUrl, from, at: Date.now() };
  },
  view: d => {
    const sig = e => `${e.at}|${e.end}|${e.title}|${e.status || ""}|${e.done}|${e.cancelled || ""}|${(e.posts || e.group || []).length}`, was = ST.D && ST.D !== d ? new Map(events(ST.D).map(e => [e.id, sig(e)])) : null;
    MINE.forEach((m, id) => { if (d.from > m.till) return MINE.delete(id); const x = (d.tasks || []).find(t => t.id === id); if (x) Object.assign(x, m.v); });
    ST.D = d; EV_FOR = null; const now = events(d);
    ST.fresh = new Set(was ? now.filter(e => was.get(e.id) !== sig(e)).map(e => e.id) : []);   // new or changed since the last read: they glow once
    if (ST.fresh.size) setTimeout(() => { ST.fresh = new Set(); }, 4000);
    return `<div id="cal-root" class="gc${ST.q.trim() ? " is-find" : ""}">${inner(d)}</div>`; },
  wire,
};
})();
