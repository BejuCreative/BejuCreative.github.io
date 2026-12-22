/* BEJÚ founder CRM: "Calls" (?p=calls). SIMAS 12-22 (via the Hub): somebody with a booked call gets no follow-ups, and every call gets a
   written result. Reads the view call_states (one row per address, the START TIME decides), call_maybes() (same name or company, other
   address), call_overrides (follow-ups a founder let through) and calls. Writes only through call_result_set, call_add, call_cancel and
   call_person_set (founders only). Nothing here sends an email. CSP: no inline styles; all data is escaped. */
(() => {
"use strict";
const TZ = (window.BEJU_CRM || {}).timezone || "Europe/Vilnius", DAY = 864e5, WIN = 40;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const t = s => new Date(s).getTime();
const when = s => s ? new Date(s).toLocaleString("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
const ymd = ms => new Date(ms).toLocaleDateString("en-CA", { timeZone: TZ });
/* a Vilnius wall time -> the exact moment, also around a clock change */
function vil(d, h) { const u = Date.parse(`${d}T${h}:00Z`); if (Number.isNaN(u)) return null;
  const off = x => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(x).map(q => [q.type, q.value]));
    return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`) - x; };
  return new Date(u - off(u - off(u))); }
const RES = [["wants_plan", "Wants a plan"], ["thinking", "Thinking"], ["no", "Said no"], ["missed", "Missed it"], ["new_time", "Needs a new time"], ["not_sales", "Not a sales call"]];
const NEXT = { wants_plan: "Send the plan on", thinking: "Write again on", missed: "Offer a new time on", new_time: "Offer a new time on" };
const S = { open: null, res: null, busy: false, add: false };

async function load(A) {
  const opt = p => Promise.resolve(p).then(r => { if (r && r.error) throw r.error; return r && "data" in r ? r.data || [] : r; }).catch(() => null);
  const [states, calls, maybes, over] = await Promise.all([A.all("call_states", "*"), A.all("calls", "uid,name,email,title,start_at,status,meet_url,organizer"),
    opt(A.sb().rpc("call_maybes")), opt(A.sb().from("call_overrides").select("*").order("id", { ascending: false }).limit(10))]);
  return { states, calls, maybes, over, at: Date.now() };
}
/* one line per person: two addresses of the same person share the call */
const uniq = (rows, f = r => r.call_uid) => [...rows.reduce((m, r) => { const k = f(r), o = m.get(k); if (!o || r.email === r.call_email) m.set(k, r); return m; }, new Map()).values()];
function lists(d, now = Date.now()) {
  /* the LAST call has no result: also when the next one is already booked, but not while it is still running */
  const lastOf = r => ({ ...r, call_uid: r.last_uid, start_at: r.last_start }), byNew = (a, b) => t(b.start_at) - t(a.start_at), need = uniq(d.states.filter(r => r.no_result && t(r.last_end || r.last_start) <= now).map(lastOf)).sort(byNew), young = r => now - t(r.start_at) <= WIN * DAY;
  return { need: need.filter(young), old: need.filter(r => !young(r)), moved: uniq(d.states.filter(r => r.state === "needs_new_time")).sort(byNew),
    next: uniq(d.states.filter(r => r.state === "booked")).sort((a, b) => t(a.start_at) - t(b.start_at)),
    done: uniq(d.states.filter(r => r.result && r.last_uid && now - t(r.last_start) <= WIN * DAY).map(lastOf)).sort(byNew),
    clients: uniq(d.states.filter(r => r.state === "client" && young(r))).length,
    noname: d.calls.filter(c => !c.email && c.status === "held" && t(c.start_at) <= now && now - t(c.start_at) <= WIN * DAY).length };
}
const nm = r => r.call_name || r.name || r.call_email || r.email;
const lead = r => `<a class="clr-n" href="?p=job&amp;id=${encodeURIComponent("lead:" + r.call_email)}" data-hb-p="job" data-hb-x="id=${encodeURIComponent("lead:" + r.call_email)}">${esc(nm(r))}</a>`;
function form(r) {
  const next = NEXT[S.res], d0 = ymd(Date.now() + (S.res === "thinking" ? 7 : 1) * DAY);
  return `<form class="clr-f" data-keep data-cr-save="${esc(r.call_uid)}"><label>Note, if it helps<input name="note" maxlength="500" autocomplete="off" placeholder="What they said"></label>
    ${next ? `<label>${next}<input type="date" name="next" value="${d0}" min="${ymd(Date.now())}" required></label>` : ""}
    <div class="clr-b"><button type="submit" class="ds-btn is-primary sm">Save</button><button type="button" class="ds-btn is-ghost sm" data-cr-close>Cancel</button></div></form>`;
}
function row(r, what) {
  const on = S.open === r.call_uid, was = r.result && !r.no_result ? r.result : "";   // was = the written answer, on "Written results"
  return `<li class="clr-r"><div class="clr-h">${lead(r)}<small>${esc(what)} ${esc(when(r.start_at))}</small></div>
    <div class="clr-o" role="group" aria-label="${esc(`How did the call with ${nm(r)} go?`)}">${RES.map(([k, l]) => `<button type="button" class="ds-btn sm" data-cr-res="${k}" data-uid="${esc(r.call_uid)}" aria-pressed="${on ? S.res === k : was === k}">${l}</button>`).join("")}</div>${on ? form(r) : ""}</li>`;
}
function view(d) {
  const L = lists(d), n = L.need.length, card = (h, sub, body) => `<section class="ds-card clr-c"><h2>${h}</h2>${sub ? `<p class="clr-s">${sub}</p>` : ""}${body}</section>`;
  const plural = (k, a, b) => `${k} ${k === 1 ? a : b}`;
  const extra = [L.clients && `${plural(L.clients, "paying client", "paying clients")} with a call not counted`, L.noname && `${plural(L.noname, "recorded call has", "recorded calls have")} no email address, so we can't tell who it was`].filter(Boolean).join(". ");
  return `<div class="clr">
    ${card(`<b class="clr-big">${n}</b> ${n === 1 ? "person" : "people"} had a call and has no result`.replace("people had a call and has", "people had a call and have"), `Last ${WIN} days. Their follow-ups are off until you write how it went.${extra ? ` ${esc(extra)}.` : ""}`,
      n ? `<ul class="clr-l">${L.need.map(r => row(r, "Call")).join("")}</ul>` : `<p class="clr-ok">Every call has a result.</p>`)}
    ${L.moved.length ? card("Needs a new time", "They cancelled. Follow-ups stay off until there is a new call or a result.", `<ul class="clr-l">${L.moved.map(r => row(r, "Was")).join("")}</ul>`) : ""}
    ${d.maybes && d.maybes.length ? card("Same person?", "We follow up the first address. Somebody with the same name or company has a call under the second one. Until you answer, the follow-up waits.",
      `<ul class="clr-l">${d.maybes.map(m => `<li class="clr-r"><div class="clr-h"><b>${esc(m.lead_name || m.lead_email)}</b><small>${esc(m.lead_email)}</small><small>${esc(m.call_name || "")} ${esc(m.call_email)} · ${esc(m.why)} · ${esc(when(m.start_at))}</small></div>
        <div class="clr-o"><button type="button" class="ds-btn sm" data-cr-same="1" data-lead="${esc(m.lead_email)}" data-call="${esc(m.call_email)}">Same person</button><button type="button" class="ds-btn sm" data-cr-same="0" data-lead="${esc(m.lead_email)}" data-call="${esc(m.call_email)}">Different</button></div></li>`).join("")}</ul>`) : d.maybes ? "" : card("Same person?", "", `<p class="clr-s">This check could not be read. Refresh the page.</p>`)}
    ${card("Coming up", "No follow-ups go to these people before the call. Reminders and answers still do.", `${L.next.length ? `<ul class="clr-l">${L.next.map(r => `<li class="clr-r"><div class="clr-h">${lead(r)}<small>${esc(when(r.start_at))} Vilnius${r.call_status === "agreed" ? " · agreed, no invite" : ""}</small></div>
        ${/^agreed-/.test(r.call_uid) ? `<div class="clr-o"><button type="button" class="ds-btn sm" data-cr-off="0" data-uid="${esc(r.call_uid)}">They cancelled</button><button type="button" class="ds-btn sm" data-cr-off="1" data-uid="${esc(r.call_uid)}">Added by mistake</button></div>` : ""}</li>`).join("")}</ul>` : `<p class="clr-ok">No calls booked.</p>`}
      ${S.add ? `<form class="clr-f clr-add" data-keep data-cr-add><label>Their email<input type="email" name="email" required autocomplete="off"></label><label>Name<input name="name" maxlength="80" required autocomplete="off"></label>
        <label>Day<input type="date" name="day" required value="${ymd(Date.now() + DAY)}"></label><label>Time in Vilnius<input type="time" name="time" required value="18:00"></label>
        <label>Minutes<input type="number" name="min" min="5" max="240" value="30" required></label><label>Meeting link, if there is one<input type="url" name="link" pattern="https://.*" placeholder="https://"></label>
        <div class="clr-b"><button type="submit" class="ds-btn is-primary sm">Add the call</button><button type="button" class="ds-btn is-ghost sm" data-cr-close>Cancel</button></div></form>` : `<button type="button" class="ds-btn clr-addb" data-cr-open>Add a call agreed by email</button>`}`)}
    ${L.old.length ? `<details class="ds-card clr-c"><summary>${plural(L.old.length, "older call", "older calls")} without a result</summary><ul class="clr-l">${L.old.map(r => row(r, "Call")).join("")}</ul></details>` : ""}
    ${L.done.length ? `<details class="ds-card clr-c"><summary>${plural(L.done.length, "written result", "written results")}, change one here</summary><ul class="clr-l">${L.done.map(r => row(r, `${r.result_by || "Somebody"} wrote it${r.result_note ? `: ${r.result_note}` : ""}. Call`)).join("")}</ul></details>` : ""}
    ${d.over && d.over.length ? `<details class="ds-card clr-c"><summary>Follow-ups a founder let through</summary><ul class="clr-l">${d.over.map(o => `<li class="clr-r"><div class="clr-h"><b>${esc(o.lead_email)}</b><small>${esc(o.founder)}, ${esc(when(o.created_at))}: ${esc(o.reason)}</small></div></li>`).join("")}</ul></details>` : ""}
  </div>`;
}
let D0 = null;
const root = () => { const A = window.BEJU_CRM_API; return A && A.el && A.el.querySelector(".clr"); };
function paint(focus) {
  const el = root(); if (!el || !D0) return;
  const op = [...el.querySelectorAll("details")].map(x => x.open), box = document.createElement("div"); box.innerHTML = view(D0); el.replaceWith(box.firstElementChild);
  const n = root(); n.querySelectorAll("details").forEach((x, i) => { x.open = !!op[i]; }); const f = focus && n.querySelector(focus); if (f) f.focus();
}
async function save(A, fn, args, ok, btn) {
  if (S.busy) return; S.busy = true; if (btn) btn.disabled = true;
  try {
    const { error } = await A.sb().rpc(fn, args); if (error) throw error;
    S.open = S.res = null; S.add = false; A.toast(ok);
    try { D0 = await load(A); } catch { A.toast("Saved. The list could not be read again: refresh the page."); }
    paint();
  } catch (e) { const m = String((e && e.message) || ""); A.toast(`Not saved. ${/^(22023|23503)$/.test((e && e.code) || "") ? m[0].toUpperCase() + m.slice(1) + "." : "Check your connection and try again."}`); if (btn) btn.disabled = false; }
  finally { S.busy = false; }
}
function wire(A) {
  const el = A.el; if (!el || el.dataset.crOn) return; el.dataset.crOn = "1";
  el.addEventListener("click", ev => {
    const b = ev.target.closest("[data-cr-res],[data-cr-close],[data-cr-open],[data-cr-same],[data-cr-off]"); if (!b || !root() || S.busy) return;
    if (b.dataset.crRes) { S.open = b.dataset.uid; S.res = b.dataset.crRes; S.add = false; paint("[data-cr-save] input"); }
    else if (b.hasAttribute("data-cr-open")) { S.add = true; S.open = null; paint("[data-cr-add] input"); }
    else if (b.dataset.crSame) save(A, "call_person_set", { p_lead: b.dataset.lead, p_call_email: b.dataset.call, p_same: b.dataset.crSame === "1", p_why: "answered on the Calls page" }, b.dataset.crSame === "1" ? "Linked. Their follow-ups are off." : "Saved as two different people", b);
    else if (b.dataset.crOff) save(A, "call_cancel", { p_uid: b.dataset.uid, p_mistake: b.dataset.crOff === "1" }, b.dataset.crOff === "1" ? "Call removed" : "Call cancelled", b);
    else { const u = S.open; S.open = S.res = null; S.add = false; paint(u ? `[data-uid="${CSS.escape(u)}"]` : "[data-cr-open]"); }
  });
  el.addEventListener("submit", ev => {
    const f = ev.target; if (!f.matches("[data-cr-save],[data-cr-add]")) return; ev.preventDefault();
    const v = Object.fromEntries(new FormData(f)), btn = f.querySelector("[type=submit]");
    if (f.dataset.crSave) save(A, "call_result_set", { p_uid: f.dataset.crSave, p_result: S.res, p_note: v.note || null, p_next: v.next ? vil(v.next, "16:00").toISOString() : null }, "Saved", btn);
    else { const at = vil(v.day, v.time); if (!at) return A.toast("Pick a day and a time."); save(A, "call_add", { p_email: v.email, p_name: v.name, p_start: at.toISOString(), p_minutes: +v.min || 30, p_link: v.link || null }, `Call added: ${when(at)}`, btn); }
  });
  el.addEventListener("keydown", ev => { if (ev.key === "Escape" && ev.target.closest && ev.target.closest(".clr-f")) { S.open = S.res = null; S.add = false; paint(); } });
}
(window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {}).calls = { title: "Calls", head: ["Calls", "Who had a call, how it went, and who has one coming."],
  load: async A => { S.open = S.res = null; S.add = false; return load(A); }, view: d => { D0 = d; return view(d); }, wire, _t: { lists, view, vil, S } };
/* the small line on the calendar and Today: how many people had a call and have no result */
/* 12-22 (Hub, asked by Benas's side): ONE card per founder on the To-dos board with every open call (view call_cards). Each call is one line;
   one line is open at a time and shows the answers. The card is never stored: a call is on it from the minute it ends, an answer takes it off,
   and with no calls left there is no card. A call that no founder owns is on both cards. */
const C = { rows: [], sel: {}, f: null, uid: null, res: null, note: "", next: "", busy: false, x: null, at: 0 };
const day = s => new Date(s).toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "short" });
const mineOf = f => (C.rows || []).filter(r => r.founder === f || r.founder === "Both").sort((a, b) => t(a.start_at) - t(b.start_at));
function cardForm(r) {
  const next = NEXT[C.res], d = C.next || ymd(Date.now() + (C.res === "thinking" ? 7 : 1) * DAY);
  return `<form class="clk-f" data-keep data-ck-save="${esc(r.call_uid)}"><label>Note, if it helps<input name="note" maxlength="500" autocomplete="off" placeholder="What they said" value="${esc(C.note)}"></label>
    ${next ? `<label>${next}<input type="date" name="next" value="${esc(d)}" min="${ymd(Date.now())}" required></label>` : ""}
    <div class="clr-b"><button type="submit" class="ds-btn is-primary sm">Save</button><button type="button" class="ds-btn is-ghost sm" data-ck-close>Cancel</button></div></form>`;
}
function cardHtml(f) {
  if (!C.rows) return `<div class="tile clk" data-ck="${f}"><p class="clk-s">The calls without a result could not be read. Refresh the page.</p></div>`;
  const L = mineOf(f); if (!L.length) return "";
  const open = L.some(r => r.call_uid === C.sel[f]) ? C.sel[f] : L[0].call_uid;
  return `<div class="tile clk" data-ck="${f}" role="group" aria-label="Calls without a result"><b class="clk-t">${L.length === 1 ? "How did this call go?" : `How did these ${L.length} calls go?`}</b><p class="clk-s">No follow-ups until you answer.${L.some(r => r.founder === "Both") ? " A call nobody owns is on both boards." : ""}</p>
    <ul class="clk-l">${L.map(r => { const on = r.call_uid === open, form = on && C.f === f && C.uid === r.call_uid && C.res, u = esc(r.call_uid);
      return `<li><button type="button" class="clk-n" data-ck-open="${u}" aria-expanded="${on}"><b>${esc(r.name)}</b><small>${r.what === "cancelled" ? "cancelled " : ""}${esc(day(r.start_at))}</small></button>
        ${on ? `<div class="clk-o" role="group" aria-label="${esc(`How did the call with ${r.name} go?`)}">${RES.map(([k, l]) => `<button type="button" class="${k === "not_sales" ? "clk-x" : "ds-btn sm"}" data-ck-res="${k}" data-uid="${u}" aria-pressed="${!!form && C.res === k}">${l}</button>`).join("")}</div>${form ? cardForm(r) : ""}` : ""}</li>`; }).join("")}</ul></div>`;
}
function cardPaint(focus) {
  document.querySelectorAll("[data-ck]").forEach(el => { const h = cardHtml(el.dataset.ck); if (!h) return el.remove(); const b = document.createElement("div"); b.innerHTML = h; el.replaceWith(b.firstElementChild); });
  const q = focus && document.querySelector(focus); if (q) q.focus();
}
const cardLoad = sb => Promise.resolve(sb.from("call_cards").select("call_uid,lead_email,name,start_at,what,founder").limit(200)).then(r => { if (r.error) throw r.error; return r.data || []; }).catch(() => null).then(r => { C.at = Date.now(); return (C.rows = r); });
const cardShut = () => { C.f = C.uid = C.res = null; C.note = C.next = ""; };
/* x = {sb, toast, done}: done() lets the board catch up on what it skipped while an answer was open */
function cardWire(el, x) {
  C.x = x; if (Date.now() - C.at > 5e3 && !C.res && !C.busy) x.done();   // the board came from memory: read the calls again
  if (el.dataset.ckOn) return; el.dataset.ckOn = "1";
  el.addEventListener("click", ev => {
    const b = ev.target.closest("[data-ck-open],[data-ck-res],[data-ck-close]"); if (!b || C.busy) return;
    const f = b.closest("[data-ck]").dataset.ck, at = q => `[data-ck="${f}"] ${q}`;
    if (b.dataset.ckOpen) { if (b.getAttribute("aria-expanded") === "true") return;   // already open: a typed note stays
      C.sel[f] = b.dataset.ckOpen; cardShut(); cardPaint(at(`[data-ck-open=${JSON.stringify(b.dataset.ckOpen)}]`)); C.x.done(); }
    else if (b.dataset.ckRes) { if (C.f !== f || C.uid !== b.dataset.uid) cardShut(); C.f = f; C.uid = C.sel[f] = b.dataset.uid; C.res = b.dataset.ckRes; C.next = ""; cardPaint(at("[data-ck-save] input")); }
    else { const u = C.uid; cardShut(); cardPaint(at(`[data-ck-open=${JSON.stringify(u || "")}]`)); C.x.done(); }
  });
  el.addEventListener("input", ev => { const f = ev.target.form; if (f && f.matches("[data-ck-save]")) C[ev.target.name] = ev.target.value; });
  el.addEventListener("keydown", ev => { if (ev.key === "Escape" && ev.target.closest("[data-ck-save]") && !C.busy) { ev.stopPropagation(); const f = C.f, u = C.uid; cardShut(); cardPaint(`[data-ck="${f}"] [data-ck-open=${JSON.stringify(u || "")}]`); C.x.done(); } });
  el.addEventListener("submit", async ev => {
    const f = ev.target; if (!f.matches("[data-ck-save]")) return; ev.preventDefault(); if (C.busy) return; C.busy = true;
    const v = Object.fromEntries(new FormData(f)), btn = f.querySelector("[type=submit]"), who = C.f; btn.disabled = true;
    try {
      const { error } = await C.x.sb().rpc("call_card_answer", { p_uid: f.dataset.ckSave, p_result: C.res, p_note: v.note || null, p_next: v.next ? vil(v.next, "16:00").toISOString() : null }); if (error) throw error;
      C.rows = (C.rows || []).filter(r => r.call_uid !== f.dataset.ckSave); cardShut(); await cardLoad(C.x.sb());
      C.x.toast(C.rows && !mineOf(who).length ? "Saved. Every call has an answer." : "Saved. To change it, open the Calls page."); cardPaint(`[data-ck="${who}"] [aria-expanded=true]`); C.x.done();
    } catch (e) { const m = String((e && e.message) || "");
      if (e && e.code === "P0409") { cardShut(); await cardLoad(C.x.sb()); C.x.toast("Not saved: this call already has an answer. To change it, open the Calls page."); cardPaint(`[data-ck="${who}"] [aria-expanded=true]`); C.x.done(); return; }
      C.x.toast(`Not saved. ${/^(22023|23503)$/.test((e && e.code) || "") ? m[0].toUpperCase() + m.slice(1) + "." : "Check your connection and try again."}`); btn.disabled = false; }
    finally { C.busy = false; }
  });
}
window.BEJU_CALL_CARD = { load: cardLoad, html: cardHtml, wire: cardWire, has: f => !C.rows || mineOf(f).length > 0, typing: () => !!C.res || C.busy };
window.BEJU_CALLS_OPEN = A => A.all("call_states", "email,call_email,call_uid,state,start_at,last_uid,last_start,last_end,no_result,result").then(r => {
  const L = lists({ states: r, calls: [] }); window.BEJU_CALLS_UIDS = new Set([...L.need, ...L.old, ...L.done].map(x => x.call_uid)); return L.need.length; }).catch(() => null);
})();
