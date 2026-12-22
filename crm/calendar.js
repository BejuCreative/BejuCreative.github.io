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
const CFG = window.BEJU_CRM || {}, TZ = CFG.timezone || "Europe/Vilnius", DAY = 864e5, MIN = 6e4, HH = 48;   // px per hour (r4-cal.css --gc-hh)
const FSRC = ["founder_tasks", "board", "deferred", "manual"];   // the To-dos board's founder sources (side.js)
const TCOLS = "id,title,detail,owner,status,due_at,lead_email,source,source_ref,pos,created_by,created_at,done_at";
const KINDS = [["call", "Calls"], ["renewal", "Renewals"], ["video", "Videos due"], ["sched", "Scheduled posts"], ["post", "Posting days"], ["task", "To-dos"]];
const KLAB = { call: "Call", renewal: "Renewal", video: "Video due", post: "Posting day", task: "To-do", sched: "Scheduled posts" };
const KICO = { call: "phone", renewal: "renew", video: "video", post: "calendar", task: "check", sched: "send" };
const SF = { calls: ["call"], due: ["video", "sched", "post"], renewals: ["renewal"] };   // old ?s= links
const PLAT = ["instagram", "tiktok", "youtube", "facebook", "linkedin"];
const LSK = "beju-cal-hide", PHONE = matchMedia("(max-width: 600px)");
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
const today = () => ymd(Date.now());
const isD = s => /^\d{4}-\d{2}-\d{2}$/.test(s || "") && !isNaN(Date.parse(s + "T12:00:00Z"));
const gmt = d => { const h = Math.round(off(vStart(d) + 12 * 36e5) / 36e5);   // the shown days' offset, not today's (r3 #30)
  return `GMT${h >= 0 ? "+" : "−"}${Math.abs(h)}`; };
const span = e => hm(e.at) + (e.endAt ? ` – ${hm(e.endAt)}` : "");   // r5 #39: the real end; the 15-min floor is only for block height
const whenLong = e => { const d = ymd(e.at); return `${fd(d, { weekday: "long", day: "numeric", month: "long" })}${e.timed ? ` · ${span(e)}` : e.kind === "task" || e.kind === "sched" || e.ret ? "" : ` · by ${hm(e.at)}`}`; };

/* ---------- state: view + day live in the URL; the popover, ticks and scroll here ---------- */
const ST = { sel: null, pop: null, only: null, onlyKey: null, D: null, api: null, saving: false, allOpen: false, scroll: null, lastKey: "", plus: false, rail: false };
const qs = () => new URLSearchParams(location.search);
const VIEWS = () => PHONE.matches ? [["agenda", "Agenda"], ["day", "Day"], ["3day", "3 days"], ["month", "Month"]] : [["day", "Day"], ["week", "Week"], ["month", "Month"], ["agenda", "Agenda"]];
function view() {
  const v = qs().get("v");
  if (PHONE.matches) return ["agenda", "day", "3day", "month"].includes(v) ? v : v === "week" ? "3day" : "agenda";
  return ["day", "week", "month", "agenda"].includes(v) ? v : "week";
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
      late: !done && ymd(at) < today(), email: lc(t.lead_email), taskId: t.id, doneAt: ms(t.done_at) }); });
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
const kcls = e => `k-${e.kind}${e.held ? " held" : ""}${e.agreed ? " agreed" : ""}${e.late ? " late" : ""}${e.done ? " done" : ""}${e.cancelled ? " cx" : ""}${ST.sel === e.id ? " on" : ""}`;
const nG = (e, one, many) => `${e.group.length} ${e.group.length === 1 ? one : many}`;
const lab = e => e.group ? (e.kind === "video" ? `${e.title}: ${nG(e, "video", "videos")} promised` : e.kind === "post" ? `${e.title}: ${nG(e, "posting slot", "posting slots")}` : `${e.title}: ${nG(e, "renewal", "renewals")}`)
  : e.kind === "post" ? `Posting day · ${e.title}` : e.kind === "video" ? `${e.title}: ${e.what || "video"}` : e.kind === "renewal" ? `${e.title} ${e.term ? "pays the next part" : "renews"}` : e.kind === "sched" ? `${e.title} · ${e.posts.length} post${e.posts.length === 1 ? "" : "s"}` : e.title;
const tip = e => `${KLAB[e.kind]}: ${lab(e)}. ${whenLong(e)}${e.agreed ? ". Agreed on a call, not booked yet" : e.cancelled ? ". Cancelled" : e.late ? (e.kind === "sched" ? ". A post failed" : ". Late") : e.done ? ". Done" : ""}`;
/* an all-day chip (week / day row, month cell, agenda) */
function chip(e, cls = "gc-chip") {
  const lead = e.kind === "sched" ? `${avatar(e, "gc-av")}${logos(e.plats, 13)}` : `<span class="gc-ci">${I(e.late && !e.done ? "alert" : KICO[e.kind])}</span>`;
  const txt = e.kind === "sched" ? `<span class="gc-ct gc-sct">${esc(e.title)}</span><b class="gc-cn">${e.posts.length}</b>` : `<span class="gc-ct">${esc(lab(e))}</span>`;
  return `<button type="button" class="${cls} ${kcls(e)}" data-ev="${esc(e.id)}" title="${esc(tip(e))}" aria-label="${esc(tip(e))}">${lead}${txt}</button>`;
}
/* a timed item inside a month cell: dot, time, name (Google) */
const mItem = e => e.timed ? `<button type="button" class="gc-mi ${kcls(e)}" data-ev="${esc(e.id)}" title="${esc(tip(e))}" aria-label="${esc(tip(e))}"><i class="gc-dot" aria-hidden="true"></i><span class="gc-mt">${esc(hm(e.at))}</span><span class="gc-ct">${esc(e.title)}</span></button>` : chip(e);

function miniMonth(d, v) {
  const m0 = d.slice(0, 7) + "-01", g0 = wkStart(m0), t = today(), has = new Set(visible(ST.D).filter(e => e.kind === "call" || e.kind === "task").map(e => ymd(e.at)));
  const r0 = v === "week" ? wkStart(d) : d, r1 = v === "week" ? addD(wkStart(d), 6) : v === "3day" ? addD(d, 2) : d;
  const cells = Array.from({ length: 42 }, (_, i) => addD(g0, i)).map(x => `<button type="button" class="gc-md${x.slice(0, 7) !== m0.slice(0, 7) ? " out" : ""}${x === t ? " now" : ""}${x === d ? " sel" : ""}${x >= r0 && x <= r1 && v !== "month" && v !== "agenda" ? " rng" : ""}${has.has(x) ? " has" : ""}" data-go="${x}" tabindex="${x === d ? 0 : -1}"${x === d ? ' aria-current="date"' : ""} aria-label="${esc(fd(x, { weekday: "long", day: "numeric", month: "long" }))}">${+x.slice(8)}</button>`).join("");
  return `<div class="gc-mini"><div class="gc-mh"><b>${esc(fd(m0, { month: "long", year: "numeric" }))}</b><span><button type="button" class="ds-iconbtn gc-ib" data-mm="-1" aria-label="Previous month">${I("chevron", "gc-flip")}</button><button type="button" class="ds-iconbtn gc-ib" data-mm="1" aria-label="Next month">${I("chevron")}</button></span></div>
    <div class="gc-mg" role="group" aria-label="Pick a day. Arrow keys move, Enter opens.">${["M", "T", "W", "T", "F", "S", "S"].map(x => `<small>${x}</small>`).join("")}${cells}</div></div>`;
}
function addFields(d, who, id) {
  const own = who === "Simas" || who === "Benas" ? who : "Both";
  return `<label class="gc-f"><span>What</span><input name="title" required maxlength="300" placeholder="Add a to-do" autocomplete="off"></label>
      <label class="gc-f"><span>Date</span><input type="date" name="due" required value="${esc(d)}"></label>
      <p class="gc-note gc-ferr" id="gc-ferr-${id}" role="alert" hidden></p>
      <fieldset class="gc-f gc-own"><legend>For</legend>${["Simas", "Benas", "Both"].map(o => `<label><input type="radio" name="owner" value="${o}"${o === own ? " checked" : ""}><span>${o}</span></label>`).join("")}</fieldset>
      <label class="gc-f"><span>Details</span><textarea name="detail" rows="2" maxlength="4000" placeholder="Optional"></textarea></label>
      <div class="gc-acts"><button type="submit" class="ds-btn is-primary sm">${I("check")}Save</button>${id === "pop" ? `<button type="button" class="ds-btn is-ghost sm" data-close>Cancel</button>` : ""}</div>`;
}
function rail(v, d) {
  const on = shown(), s = qs().get("s");
  return `<aside class="gc-rail${ST.rail ? " is-open" : ""}" aria-label="Calendar tools">
    <div class="ds-plus gc-create${ST.plus ? " is-open" : ""}"><button type="button" class="ds-plus-btn" aria-expanded="${ST.plus}">${I("plus")}<span>Create</span></button>
      <div class="ds-plus-body"><div><form class="gc-add" data-form="rail" autocomplete="off" novalidate${ST.plus ? " data-keep" : ""}>${addFields(d, ST.who, "rail")}<p class="gc-note">Goes on the To-dos board.</p></form></div></div></div>
    ${miniMonth(d, v)}
    <div class="gc-cals"><h3>My calendars</h3>${SF[s] ? `<p class="gc-note">One filter from the link. ${go("calendar", "Show all", "", "gc-a")}</p>` : ""}
      <ul>${KINDS.map(([k, l]) => `<li><label class="k-${k}"><input type="checkbox" data-kind="${k}"${on.has(k) ? " checked" : ""}><span>${esc(l)}</span>${k === "sched" ? L("ghl", 14, false) : k === "call" ? L("calcom", 14, false) : ""}</label></li>`).join("")}</ul></div>
  </aside>`;
}
function title(v, d) {
  if (v === "day") return fd(d, PHONE.matches ? { weekday: "short", day: "numeric", month: "short" } : { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  if (v === "week" || v === "3day") { const a = v === "week" ? wkStart(d) : d, b = addD(a, v === "week" ? 6 : 2);
    if (a.slice(0, 7) !== b.slice(0, 7)) return a.slice(0, 4) !== b.slice(0, 4) ? `${fd(a, { month: "short", year: "numeric" })} – ${fd(b, { month: "short", year: "numeric" })}` : `${fd(a, { month: "short" })} – ${fd(b, { month: "short", year: "numeric" })}`; }
  return fd(d, { month: PHONE.matches ? "short" : "long", year: "numeric" });
}
function top(v, d) {
  return `<header class="gc-top">
    <button type="button" class="ds-iconbtn gc-railbtn" data-rail aria-label="Calendars and mini month" aria-expanded="${ST.rail}">${I("calendar")}</button>
    <button type="button" class="ds-btn sm gc-today" data-go="${today()}">Today</button>
    <span class="gc-nav"><button type="button" class="ds-iconbtn" data-step="-1" aria-label="Previous">${I("chevron", "gc-flip")}</button><button type="button" class="ds-iconbtn" data-step="1" aria-label="Next">${I("chevron")}</button></span>
    <h2 class="gc-title">${esc(title(v, d))}</h2>
    <a class="ds-btn is-ghost sm gc-calcom" href="https://app.cal.com/bookings/upcoming" target="_blank" rel="noopener noreferrer">${L("calcom", 16, false)}<span>cal.com</span></a>
    <nav class="ds-tabs gc-views" role="tablist" aria-label="View">${VIEWS().map(([k, l]) => `<button type="button" role="tab" data-view="${k}" aria-selected="${v === k}">${l}</button>`).join("")}</nav>
  </header>`;
}

/* time grid: day (1), 3 days, week (7). 00-24, scrolled to 8:00 the first time. */
function lanes(Lx) {   // side by side when calls overlap
  const out = []; let grp = [], end = 0;
  const flush = () => { const cols = []; grp.forEach(e => { let i = cols.findIndex(t => t <= e.s); if (i < 0) { i = cols.length; cols.push(0); } cols[i] = e.s + Math.max(e.e - e.s, 20); e._l = i; }); grp.forEach(e => out.push([e, e._l, cols.length])); grp = []; };
  Lx.slice().sort((a, b) => a.s - b.s || b.e - a.e).forEach(e => { if (grp.length && e.s >= end) flush(); grp.push(e); end = Math.max(end, e.s + Math.max(e.e - e.s, 20)); });
  if (grp.length) flush();
  return out;
}
function grid(days, vis) {
  const t = today(), m = byDay(vis), n = days.length, max = 3;
  const head = days.map(d => `<div class="gc-dh${d === t ? " now" : ""}"><small>${esc(fd(d, { weekday: "short" }))}</small><button type="button" class="gc-dn" data-day="${d}" aria-label="Open ${esc(fd(d, { weekday: "long", day: "numeric", month: "long" }))}">${+d.slice(8)}</button></div>`).join("");
  const allD = days.map(d => (m.get(d) || []).filter(e => !e.timed)), most = Math.max(0, ...allD.map(x => x.length)), cap = ST.allOpen || n === 1 ? Infinity : max;
  const all = days.map((d, i) => { const Lx = allD[i];
    return `<div class="gc-adc" data-slot="${d}">${Lx.slice(0, Lx.length > cap ? cap - 1 : cap).map(e => chip(e)).join("")}${Lx.length > cap ? `<button type="button" class="gc-more" data-all>+${Lx.length - cap + 1}<span class="gc-mw2"> more</span></button>` : ""}</div>`; }).join("");
  const cols = days.map(d => {
    const s0 = vStart(d), s1 = vStart(addD(d, 1));
    const segs = vis.filter(e => e.timed && ymd(e.at) === d)   // clipped at the day's end (a 23:00-00:30 call stops at midnight)
      .map(e => ({ ev: e, s: minOf(e.at), e: e.end >= s1 ? 1440 : minOf(e.end) }));   // clock minutes, so a DST day keeps events on their hour row (r5 #48)
    const evs = lanes(segs).map(([x, l, k]) => { const e = x.ev, dur = Math.max(x.e - x.s, 0), short = dur < 45;
      return `<button type="button" class="gc-ev ${kcls(e)}${short ? " short" : ""}" data-ev="${esc(e.id)}" data-v="t:${x.s.toFixed(1)};d:${Math.max(dur, 20).toFixed(1)};l:${l};n:${k}" title="${esc(tip(e))}" aria-label="${esc(tip(e))}">
        <span class="gc-et">${e.clientId || e.email ? avatar(e) : ""}<b>${esc(e.title)}</b>${short ? `<small>${esc(hm(e.at))}</small>` : ""}</span>${short ? "" : `<small>${esc(span(e))}</small>${dur >= 75 && e.what ? `<small class="gc-ew">${esc(e.what)}</small>` : ""}`}</button>`; }).join("");
    const nowL = d === t ? `<i class="gc-now" data-v="t:${minOf(Date.now())}" aria-hidden="true"></i>` : "";
    return `<div class="gc-col${d === t ? " now" : ""}${dow(d) > 4 ? " we" : ""}" data-slot="${d}">${evs}${nowL}</div>`; }).join("");
  const hrs = Array.from({ length: 24 }, (_, i) => `<small>${i ? String(i).padStart(2, "0") + ":00" : ""}</small>`).join("");
  return `<div class="gc-grid gc-n${n}">
    <div class="gc-gh"><span class="gc-gut gc-tz">${esc(gmt(days[0]))}</span>${head}</div>
    <div class="gc-all"><span class="gc-gut">${most > max && n > 1 ? `<button type="button" class="ds-iconbtn gc-allbtn${ST.allOpen ? " is-open" : ""}" data-all aria-label="${ST.allOpen ? "Show less" : "Show all"}">${I("chevron-down")}</button>` : ""}</span>${all}</div>
    <div class="gc-scroll"><div class="gc-body"><div class="gc-hrs">${hrs}</div>${cols}</div></div></div>`;
}
/* phone month (r4 #23): a 48 px cell can't hold a readable chip, so one tap target per day: a dot per kind + the count; it opens the day's list */
const mDots = (x, Lx) => Lx.length ? `<button type="button" class="gc-more gc-mdots" data-dayp="${x}" aria-label="${esc(`${Lx.length} on ${fd(x, { weekday: "long", day: "numeric", month: "long" })}, open the list`)}">${[...new Set(Lx.map(e => e.kind))].slice(0, 3).map(k => `<i class="gc-dot k-${k}" aria-hidden="true"></i>`).join("")}<b>${Lx.length}</b></button>` : "";
function month(d, vis) {
  const m0 = d.slice(0, 7) + "-01", g0 = wkStart(m0), t = today(), m = byDay(vis);
  const weeks = addD(g0, 35).slice(0, 7) === m0.slice(0, 7) ? 6 : 5;
  const cells = Array.from({ length: weeks * 7 }, (_, i) => addD(g0, i)).map(x => { const Lx = (m.get(x) || []).slice().sort((a, b) => (a.timed ? 1 : 0) - (b.timed ? 1 : 0) || a.at - b.at);
    return `<div class="gc-mc${x.slice(0, 7) !== m0.slice(0, 7) ? " out" : ""}${x === t ? " now" : ""}" data-slot="${x}"><button type="button" class="gc-dn" data-day="${x}" aria-label="Open ${esc(fd(x, { weekday: "long", day: "numeric", month: "long" }))}">${x.slice(8) === "01" ? esc(fd(x, { day: "numeric", month: "short" })) : +x.slice(8)}</button>
      <div class="gc-mcl">${PHONE.matches ? mDots(x, Lx) : Lx.slice(0, Lx.length > 3 ? 2 : 3).map(mItem).join("") + (Lx.length > 3 ? `<button type="button" class="gc-more" data-dayp="${x}">+${Lx.length - 2}<span class="gc-mw2"> more</span></button>` : "")}</div></div>`; }).join("");
  return `<div class="gc-month gc-w${weeks}"><div class="gc-mw">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(x => `<small>${x}</small>`).join("")}</div><div class="gc-mb">${cells}</div></div>`;
}
function agRow(e) {
  const when = e.timed ? span(e) : e.kind === "sched" ? `From ${hm(e.at)}` : e.kind === "task" || e.ret ? "All day" : e.group && e.kind === "video" ? "Period ends" : `By ${hm(e.at)}`;
  const side = e.kind === "sched" ? logos(e.plats, 16) : e.kind === "call" && (e.clientId || e.email) ? avatar(e) : "";
  const sub = e.kind === "call" ? (e.agreed ? "Agreed on a call, not booked" : e.cancelled ? "Cancelled" : e.what) : e.kind === "sched" ? (e.failed ? `${e.failed} failed` : "") : e.late && !e.done ? "Late" : "";
  return `<li><button type="button" class="gc-ar ${kcls(e)}" data-ev="${esc(e.id)}" aria-label="${esc(tip(e))}"><span class="gc-at">${esc(when)}</span><i class="gc-dot" aria-hidden="true"></i>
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
      ${Lx.length ? `<ul>${Lx.map(agRow).join("")}</ul>` : `<p class="gc-note gc-free">Nothing booked or due today.</p>`}</li>`; }).join("")}</ol></div>`;
}

/* ---------- the popover (Google style): lives in <body> ---------- */
function prow(icon, html) { return html ? `<div class="gc-pr"><span class="gc-pi">${icon}</span><div>${html}</div></div>` : ""; }
function evPop(e) {
  const st = e.cancelled ? ["neutral", "Cancelled"] : e.kind === "call" ? (e.agreed ? ["info", "Agreed on a call, not booked yet"] : e.held ? ["ok", "Held (Fathom recording)"] : e.done ? ["ok", "Done"] : ["accent", "Booked"])
    : e.kind === "sched" ? (e.failed ? ["risk", `${e.failed} failed`] : ["info", "Scheduled in GHL"]) : e.done ? ["ok", "Done"] : e.missed ? ["risk", "Missed"] : e.late ? ["risk", "Late"] : e.ret ? (e.cancelEnd ? ["watch", "Cancels at period end"] : ["money", "Live retainer"]) : e.status === "waiting" ? ["watch", "Waiting"] : ["neutral", "Open"];
  const rows = [], acts = [];
  rows.push(prow(I("clock"), `${esc(whenLong(e))}<small>Vilnius time</small>`));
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
const addPop = d => `<div class="gc-ph"><i class="gc-sq k-task" aria-hidden="true"></i><div><span class="gc-pkind">New to-do</span><h3 id="gc-pop-t">${esc(fd(d, { weekday: "long", day: "numeric", month: "long" }))}</h3></div></div>
  <form class="gc-add" data-form="pop" autocomplete="off" novalidate>${addFields(d, ST.who, "pop")}</form>`;
let POP = null, POPH = "";
function popEl() {
  if (POP && POP.isConnected) return POP;
  POP = document.createElement("div"); POP.id = "gc-pop"; POP.className = "gc-pop"; POP.hidden = true;
  POP.setAttribute("role", "dialog"); POP.setAttribute("aria-labelledby", "gc-pop-t");
  document.body.appendChild(POP);
  POP.addEventListener("click", popClick); POP.addEventListener("submit", ev => { ev.preventDefault(); save(ev.target); });
  POP.addEventListener("input", ev => { const f = ev.target.closest(".gc-add"); if (f && ev.target.matches("[aria-invalid]")) unbad(f); });
  POP.addEventListener("keydown", ev => {   // r5 #26: Tab and Shift+Tab stay inside the open popover
    if (ev.key !== "Tab") return;
    const fs = [...POP.querySelectorAll("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])")].filter(x => x.offsetParent !== null || x.getClientRects().length);
    if (!fs.length) return ev.preventDefault();
    const a = document.activeElement, i = fs.indexOf(a);
    if (ev.shiftKey && (i <= 0)) { ev.preventDefault(); fs[fs.length - 1].focus(); }
    else if (!ev.shiftKey && (i === fs.length - 1 || i < 0)) { ev.preventDefault(); fs[0].focus(); }
  });
  return POP;
}
function popHtml(p) { return p.type === "ev" ? evPop(EV_BY.get(p.id)) : p.type === "day" ? dayPop(p.d) : addPop(p.d); }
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
  const el = POP; const p = ST.pop; ST.pop = null;
  if (ST.sel) { const old = root() && root().querySelector(`[data-ev="${CSS.escape(ST.sel)}"]`); old && old.classList.remove("on"); ST.sel = null; }
  if (!el || el.hidden) return;
  el.classList.remove("is-open");
  const done = () => { if (!ST.pop) { el.hidden = true; el.innerHTML = ""; } };
  calm() ? done() : setTimeout(done, 160);
  if (back && p && p.sel) root()?.querySelector(p.sel)?.focus({ preventScroll: true });
}
function popClick(ev) {
  const t = ev.target.closest("button, a"); if (!t) return;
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

/* ---------- render ---------- */
function inner(D) {
  const v = view(), d = anchor(), vis = visible(D);
  if (ST.sel && !EV_BY.get(ST.sel)) ST.sel = null;
  const days = v === "day" ? [d] : v === "3day" ? [d, addD(d, 1), addD(d, 2)] : Array.from({ length: 7 }, (_, i) => addD(wkStart(d), i));
  const body = v === "month" ? month(d, vis) : v === "agenda" ? agenda(d, vis) : grid(days, vis);
  const first = v === "month" ? wkStart(d.slice(0, 7) + "-01") : v === "week" ? wkStart(d) : d;
  const warn = (D.callsErr ? `<p class="gc-warn">${I("alert")}Calls could not be read. Showing only today's calls from the shared data.</p>` : "")
    + (vStart(first) < Date.now() - 30 * DAY ? `<p class="gc-warn is-mute">${I("clock")}Closed deadlines older than 30 days are not shown.</p>` : "");
  return `${top(v, d)}<div class="gc-wrap">${rail(v, d)}<section class="gc-main" aria-label="Calendar">${warn}<div class="gc-view gc-v-${v}">${body}</div></section></div>
    <button type="button" class="gc-fab" data-add="${esc(d)}" aria-label="Add a to-do">${I("plus")}</button>`;
}
function vars(rt) { rt.querySelectorAll("[data-v]").forEach(el => el.dataset.v.split(";").forEach(p => { const i = p.indexOf(":"); if (i > 0) el.style.setProperty("--" + p.slice(0, i), p.slice(i + 1)); })); }
const root = () => document.getElementById("cal-root");
function fit(r) { const y = r.getBoundingClientRect().top + scrollY; r.style.setProperty("--gc-y", Math.max(0, Math.round(y)) + "px"); }
function after(r, dir) {   // after every render: vars, height, scroll, tabs slide, motion
  vars(r); fit(r);
  const sc = r.querySelector(".gc-scroll");
  if (sc) { if (ST.scroll == null) { const hh = parseFloat(getComputedStyle(sc).getPropertyValue("--gc-hh")) || HH, nowH = +new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Europe/Vilnius" }).format(new Date());
    const startH = nowH < 8 ? Math.max(0, nowH - 1) : Math.max(8, nowH - 2);   // like Google: open near now (08:00 in the morning)
    sc.scrollTop = Math.max(0, startH * hh - 6); }
  else sc.scrollTop = ST.scroll; sc.addEventListener("scroll", () => { ST.scroll = sc.scrollTop; }, { passive: true }); }
  const key = view() + "|" + (view() === "month" ? anchor().slice(0, 7) : anchor());
  const vw = r.querySelector(".gc-view");
  if (ST.lastKey && ST.lastKey !== key && vw && !calm()) { vw.classList.add(dir > 0 ? "gc-in-r" : dir < 0 ? "gc-in-l" : "gc-in"); }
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
  const f = r.querySelector(".gc-add[data-form=rail]"), keep = f ? { title: f.title.value, detail: f.detail.value, due: f.due.value, owner: (f.querySelector("input[name=owner]:checked") || {}).value } : null;
  r.innerHTML = inner(ST.D);
  const f2 = r.querySelector(".gc-add[data-form=rail]"); if (keep && f2) { f2.title.value = keep.title; f2.detail.value = keep.detail;
    if (ST.plus || keep.title.trim() || keep.detail.trim()) {   // a draft keeps its date and owner (r3 #9); an empty closed form follows the shown day (r4 #3)
      f2.due.value = keep.due; const o = keep.owner && f2.querySelector(`input[name=owner][value="${keep.owner}"]`); if (o) o.checked = true; } }
  after(r, dir);
}
function step(n) {
  const v = view(), d = anchor();
  setUrl({ d: v === "month" ? addM(d, n) : v === "week" ? addD(d, 7 * n) : v === "3day" ? addD(d, 3 * n) : v === "agenda" ? addD(d, 14 * n) : addD(d, n) });
}
async function who() { if (ST.who !== undefined || !ST.api) return; const me = await ST.api.me().catch(() => null); ST.who = me && me.who; }
async function openAdd(d, anchorEl) { closePop(false); await who(); openPop({ type: "add", d: isD(d) ? d : anchor() }, anchorEl); }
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
    const mine = f.dataset.form === "rail" || (f.isConnected && ST.pop && ST.pop.type === "add");
    if (f.dataset.form === "rail") { ST.plus = false; f.reset(); } else if (mine) closePop(false);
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
  if (ev.key === "Escape" && (ST.pop || ST.plus)) { ev.preventDefault(); ev.stopPropagation(); if (ST.pop) closePop(); else { const box = root().querySelector(".gc-create"), b = box?.querySelector(".ds-plus-btn"); ST.plus = false; window.BEJU_MOTION?.plusToggle(box, false); root().querySelector(".gc-add[data-form=rail]")?.removeAttribute("data-keep"); if (b) { b.setAttribute("aria-expanded", "false"); b.focus(); } } return; }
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
  const n = { ArrowLeft: -1, ArrowRight: 1, j: 1, k: -1 }[ev.key], wk = { ArrowUp: -7, ArrowDown: 7 }[ev.key], vk = { d: "day", w: PHONE.matches ? "3day" : "week", m: "month", a: "agenda" }[ev.key];
  if (n) { ev.preventDefault(); closePop(false); step(n); return paint(n); }
  if (wk) { ev.preventDefault(); closePop(false); setUrl({ d: addD(anchor(), wk) }); return paint(Math.sign(wk)); }
  if (vk) { ev.preventDefault(); closePop(false); setUrl({ v: vk }); return paint(); }
  if (ev.key === "t") { ev.preventDefault(); closePop(false); setUrl({ d: today() }); return paint(); }
}, true);
document.addEventListener("pointerdown", ev => {
  if (!ST.pop || !POP || POP.hidden) return;
  if (POP.contains(ev.target) || ev.target.closest("[data-ev], [data-dayp], [data-add], #toasts")) return;
  closePop(false);
}, true);
addEventListener("resize", () => { const r = root(); if (r && onCal()) { fit(r); if (ST.pop && ST.pop.anchor && ST.pop.anchor.isConnected) place(popEl(), ST.pop.anchor); } });
let DAYNOW = today();
setInterval(() => {
  const r = root(); if (!r || !onCal() || document.hidden) return;
  if (today() !== DAYNOW) { DAYNOW = today(); EV_FOR = null; return paint(); }   // midnight: move the "today" marks
  r.querySelectorAll(".gc-now").forEach(el => el.style.setProperty("--t", String(minOf(Date.now()))));
}, 30000);
PHONE.addEventListener?.("change", () => { if (onCal()) { closePop(false); paint(); } });
addEventListener("popstate", () => closePop(false));

let GONE = null;
function wire(api) {
  const r = root(); if (!r) return; ST.api = api;
  if (POP && !POP.hidden && !ST.pop) closePop(false);
  after(r, 0);
  if (!GONE && r.parentNode) { GONE = new MutationObserver(() => { if (!root() && POP && !POP.hidden) closePop(false); }); GONE.observe(api.el || r.parentNode, { childList: true }); }   // left the page: drop the popover
  who().then(() => { const f = root()?.querySelector(".gc-add[data-form=rail]"), o = ST.who === "Simas" || ST.who === "Benas" ? ST.who : null; if (f && o && !ST.plus) { const x = f.querySelector(`input[name=owner][value="${o}"]`); if (x) x.checked = true; } });
  r.addEventListener("click", ev => {
    const t = ev.target.closest("button, a, input, label, [data-slot]"); if (!t || !r.contains(t)) return;
    if (t.matches("a, input, label")) return;   // in-app links (data-hb-p), outside links, the calendar ticks
    if (t.matches(".ds-plus-btn")) { setTimeout(() => { const box = t.parentNode; ST.plus = box.classList.contains("is-open"); const f = box.querySelector("form"); f && f.toggleAttribute("data-keep", ST.plus); }, 0); return; }
    if (t.dataset.ev) { if (ST.pop && ST.pop.type === "ev" && ST.pop.id === t.dataset.ev) return closePop(); return selectEv(t.dataset.ev, t); }
    if (t.dataset.dayp) return openPop({ type: "day", d: t.dataset.dayp }, t);
    if (t.dataset.add) return openAdd(t.dataset.add, t);
    if (t.hasAttribute("data-all")) { ST.allOpen = !ST.allOpen; return paint(); }
    if (t.hasAttribute("data-rail")) { ST.rail = !ST.rail; r.querySelector(".gc-rail")?.classList.toggle("is-open", ST.rail); t.setAttribute("aria-expanded", ST.rail); return; }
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
  r.addEventListener("submit", ev => { if (ev.target.matches(".gc-add")) { ev.preventDefault(); save(ev.target); } });
  r.addEventListener("input", ev => { const f = ev.target.closest(".gc-add"); if (f && ev.target.matches("[aria-invalid]")) unbad(f); });
}

(window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {}).calendar = {
  title: "Calendar",
  head: ["Calendar", ""],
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
  view: d => { ST.D = d; EV_FOR = null; return `<div id="cal-root" class="gc">${inner(d)}</div>`; },
  wire,
};
})();
