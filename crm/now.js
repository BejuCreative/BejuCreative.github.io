/* BEJÚ founder CRM: "Right now" strip at the top of the Dashboard (SIMAS 12-07: "CRM rn sucks, we don't see important shit;
   connect everything to APIs so data is live, not eating usage").
   One row of chips, plain words: late promises, replies waiting on us, GHL clients waiting, deliveries due, money this week, campaign health.
   Red = bad now, amber = soon, green = fine (most chips simply hide when fine). Each chip says how old its data is; a source older than
   2x its sync interval turns the chip grey ("stale").
   Data: crm.js's own read (RAW: promises, payments, scopes, campaign_live, campaign_daily, sync_status; D.replyWait = the ONE replies-waiting
   list) + three small reads here: client_items (open, with a due date), crm_panels id='ghl', reply_queue newest synced_at.
   No new timer for data: it redraws on crm.js's "beju-crm:data" event (5-min refresh + realtime), and re-reads its 3 extras only when crm.js
   brought new data. A 60 s tick only repaints the "x min ago" labels (no network).
   Taps: existing drills / pages (data-act, routed by crm.js); promises and money open a small list under the strip.
   Read-only. CSP: no inline styles; look in now.css. */
(() => {
"use strict";
const esc = s => String(s ?? "").replace(/[&<>"'`]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" }[c]));
const TZ = ((typeof window !== "undefined" && window.BEJU_CRM) || {}).timezone || "Europe/Vilnius";
const dayOf = t => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
const hourOf = t => +new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(new Date(t));
const usd = n => "$" + Math.round(n).toLocaleString("en-US");
const dur = ms => { const m = Math.max(0, ms) / 6e4; return m < 1 ? "now" : m < 60 ? `${Math.round(m)} min` : m < 48 * 60 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };
const pl = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const ms = x => x ? +new Date(x) : 0;
const OPEN_ST = new Set(["building", "ready", "changes"]);   // = clientboard.js: not delivered yet, carries a due date
const MIN = 6e4;

/* Pure: inputs -> chips. The harness calls it with rows from the database. now = ms. */
function nowChips(I, now) {
  const t = dayOf(now), out = [];
  const age = (at, everyMin, extra) => { const a = at ? now - ms(at) : Infinity; return { age: at ? dur(a) : "no data", stale: !(a <= 2 * everyMin * MIN), note: extra || "" }; };
  const live = age(I.readAt, 5);   // promises, payments: crm.js reads them every 5 min (+ realtime for payments)

  /* 1. promises: open, not on hold; late = past due, soon = due within 48 h */
  const P = (I.promises || []).filter(p => p.due_at && !(I.held && I.held(p.lead_email)));
  const pLate = P.filter(p => ms(p.due_at) < now), pSoon = P.filter(p => ms(p.due_at) >= now && ms(p.due_at) < now + 48 * 36e5);
  if (pLate.length || pSoon.length) out.push({ k: "prom", lvl: pLate.length ? "red" : "amb", sheet: "prom",
    text: [pLate.length ? pl(pLate.length, "promise late", "promises late") : "", pSoon.length ? `${pSoon.length} due in 48 h` : ""].filter(Boolean).join(" · "),
    title: "Open promises to leads and clients. Tap for the list.", ...live, rows: { late: pLate, soon: pSoon } });

  /* 2a. lead replies waiting on us (D.replyWait: real, unanswered, not a pass / auto-reply, lead not lost or snoozed) */
  const W = I.replyWait || [];
  if (W.length) { const old = now - Math.min(...W.map(x => ms(x.due) || now));
    out.push({ k: "rep", lvl: old >= 2 * 36e5 ? "red" : "amb", act: { act: "drill", k: "rwait", a: "" },
      text: `${pl(W.length, "reply", "replies")} waiting · oldest ${dur(old)}`, title: "Lead replies waiting on us. Tap for the list.",
      ...age(I.replySyncAt, 10, I.replySyncOk === false ? "last sync failed" : "") }); }

  /* 2b. GHL client conversations where the client wrote last (our BEJÚ account only, not closed: same rule as the GHL page) */
  if (I.ghl && I.ghl.data) { const D = I.ghl.data, lim = D.alert_after_h || 2;
    const G = (D.rows || []).filter(r => r.ours && r.last_from === "them" && r.last_at && !r.closed).map(r => (now - ms(r.last_at)) / 36e5).filter(h => h > 0);
    if (G.length) { const late = G.filter(h => h >= lim).length, old = Math.max(...G);
      out.push({ k: "ghl", lvl: late ? "red" : "amb", act: { act: "page", p: "ghl" },
        text: `${pl(G.length, "GHL client", "GHL clients")} waiting · ${dur(old * 36e5)}`, title: `Clients who wrote last in GHL. Late after ${lim} h. Tap for the GHL inbox.`,
        ...age(I.ghl.updated_at, 5) }); } }

  /* 3. deliveries: client items not delivered yet, due today or late */
  if (I.items) { const it = I.items.filter(i => OPEN_ST.has(i.status) && i.due_at);
    const late = it.filter(i => ms(i.due_at) < now), today = it.filter(i => ms(i.due_at) >= now && dayOf(i.due_at) === t);
    if (late.length || today.length) out.push({ k: "dlv", lvl: late.length ? "red" : "amb", act: { act: "page", p: "clients" },
      text: [late.length ? pl(late.length, "delivery late", "deliveries late") : "", today.length ? `${today.length} due today` : ""].filter(Boolean).join(" · "),
      title: "Client videos not delivered yet (building, ready or changes asked) past their due time or due today. Tap for the Clients page.", ...age(I.itemsAt, 5) }); }

  /* 4. money: paid today / this week (Monday start, like the rest of the page) + scopes sent and not paid */
  { const pays = I.pays || [], wk = pays.filter(p => p.day >= I.wk), td = pays.filter(p => p.day === t);
    const sc = (I.scopes || []).filter(s => s.status === "sent" && !s.paid_at), wkSum = wk.reduce((s, p) => s + p.amount, 0), tdSum = td.reduce((s, p) => s + p.amount, 0);
    out.push({ k: "pay", lvl: sc.length ? "amb" : "grn", sheet: "pay",
      text: [tdSum ? `${usd(tdSum)} today` : "", `${usd(wkSum)} paid this week`, sc.length ? `${pl(sc.length, "scope", "scopes")} unpaid` : ""].filter(Boolean).join(" · "),
      title: "Stripe payments (live via webhook) and scopes we sent that are not paid. Tap for the list.", ...live, rows: { wk, sc } }); }

  /* 5. campaigns: active ones (status 1). Red: an active campaign sent 0 today while others did, or lifetime bounce over 3% (100+ sent) */
  { const act = (I.camps || []).filter(c => c.status === 1), sent = {}, rep = {};
    (I.daily || []).filter(r => r.day === t).forEach(r => { sent[r.campaign_id] = (sent[r.campaign_id] || 0) + (r.sent || 0); rep[r.campaign_id] = (rep[r.campaign_id] || 0) + (r.replies || 0); });
    const anySent = act.some(c => sent[c.campaign_id] > 0);
    const zero = anySent ? act.filter(c => !sent[c.campaign_id]) : [], bounce = act.filter(c => c.emails_sent >= 100 && c.bounced / c.emails_sent > 0.03);
    const tot = act.reduce((s, c) => s + (sent[c.campaign_id] || 0), 0), reps = act.reduce((s, c) => s + (rep[c.campaign_id] || 0), 0), bad = new Set([...zero, ...bounce]);
    const pct = c => (c.bounced / c.emails_sent * 100).toFixed(1) + "%", short = c => String(c.name || "Campaign").replace(/\s*\(.*?\)\s*/g, " ").trim();
    let text;
    if (bad.size === 1) { const c = [...bad][0]; text = `${short(c)}: ${bounce.includes(c) ? "bounce " + pct(c) : "0 sent today"}`; }
    else if (bad.size) text = `${pl(bad.size, "campaign needs", "campaigns need")} a look · ${[zero.length ? `${zero.length} sent 0 today` : "", bounce.length ? `${bounce.length} bounce over 3%` : ""].filter(Boolean).join(" · ")}`;
    else text = act.length ? `${pl(act.length, "campaign", "campaigns")} · ${tot.toLocaleString("en-US")} sent today · ${pl(reps, "reply", "replies")}` : "No campaign is sending";
    out.push({ k: "camp", lvl: bad.size || !act.length ? "red" : "grn", act: { act: "page", p: "email" }, text,
      title: `Instantly, active campaigns. Bounce is all-time per campaign (no daily bounce in the data).${[...bad].map(c => `\n${c.name}: ${sent[c.campaign_id] || 0} sent today, bounce ${c.emails_sent ? pct(c) : "—"}`).join("")}\nTap for Email campaigns.`,
      ...age(I.campSyncAt, 10, I.campSyncOk === false ? "last sync failed" : "") }); }

  const rank = { red: 0, amb: 1, grn: 2 };
  return out.sort((a, b) => (a.stale - b.stale) || rank[a.lvl] - rank[b.lvl]);
}

/* ---- view ---- */
const fdt = x => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(x));
function chipHtml(c, open) {
  const a = c.act ? Object.entries(c.act).map(([k, v]) => ` data-${k}="${esc(v)}"`).join("") : ` data-nw="${esc(c.sheet)}" aria-expanded="${open === c.sheet}"`;
  const ageT = c.stale ? `stale · ${c.age}` : c.age === "now" ? "just now" : `${c.age} ago`;
  return `<button type="button" class="nw-c nw-${c.stale ? "old" : c.lvl}"${a} title="${esc(c.title + (c.note ? " (" + c.note + ")" : "") + `\nData: ${ageT}`)}"><i aria-hidden="true"></i><span class="nw-t">${esc(c.text)}</span><span class="nw-a">${esc(ageT)}${c.note ? " · " + esc(c.note) : ""}</span></button>`;
}
function sheetHtml(c, nameOf) {
  if (!c) return "";
  const lead = (em, main, sub, end) => `<li><button type="button" class="nw-r"${em ? ` data-act="lead" data-email="${esc(em)}"` : " disabled"}><span><b>${esc(main)}</b><small>${esc(sub)}</small></span><em>${esc(end)}</em></button></li>`;
  let body = "";
  if (c.k === "prom") { const r = c.rows, one = (p, late) => lead(p.lead_email, nameOf(p.lead_email), `${p.owner ? p.owner + " · " : ""}${p.promise || ""}`, (late ? "was due " : "due ") + fdt(p.due_at));
    body = (r.late.length ? `<h3>Late</h3><ul>${r.late.sort((a, b) => ms(a.due_at) - ms(b.due_at)).map(p => one(p, 1)).join("")}</ul>` : "") + (r.soon.length ? `<h3>Due in the next 48 h</h3><ul>${r.soon.sort((a, b) => ms(a.due_at) - ms(b.due_at)).map(p => one(p, 0)).join("")}</ul>` : ""); }
  if (c.k === "pay") { const r = c.rows;
    body = `<h3>Paid this week</h3>${r.wk.length ? `<ul>${r.wk.map(p => lead(p.email, p.payer_name || p.email || "Payment", p.package || p.description || "", `${usd(p.amount)} · ${fdt(p.paid_at)}`)).join("")}</ul>` : `<p class="nw-m">No payment yet this week.</p>`}`
      + (r.sc.length ? `<h3>Scopes sent, not paid</h3><ul>${r.sc.map(s => lead(s.email, s.client || nameOf(s.email), s.offer || "", `${usd(+s.amount || 0)}${s.monthly ? "/mo" : ""} · sent ${s.sent_at ? fdt(s.sent_at) : "—"}`)).join("")}</ul>` : "")
      + `<p class="nw-m"><button type="button" class="act" data-act="drill" data-k="pays" data-a="month">All payments this month</button></p>`; }
  return `<div class="nw-sh card" id="nw-sh" role="region" aria-label="${esc(c.text)}">${body}</div>`;
}
function stripHtml(chips, open, nameOf) {
  const bad = chips.some(c => c.lvl !== "grn" && !c.stale);
  return `<div class="nw-row"><span class="nw-h">Right now</span>${chips.map(c => chipHtml(c, open)).join("")}${bad ? "" : `<span class="nw-ok">Nothing urgent</span>`}</div>${sheetHtml(chips.find(c => c.sheet && c.sheet === open), nameOf)}`;
}

/* ---- browser wiring (skipped in the node harness) ---- */
if (typeof document === "undefined" || !document.getElementById) { (typeof module !== "undefined") && (module.exports = { nowChips, stripHtml }); return; }
const S = { at: 0, fetchedFor: -1, items: null, itemsAt: 0, ghl: null, repAt: null, open: "", busy: false, html: "" };
async function extras(sb) {
  const [it, gh, rq] = await Promise.all([
    sb.from("client_items").select("id,client_name,title,status,due_at").in("status", [...OPEN_ST]).not("due_at", "is", null),
    sb.from("crm_panels").select("data,updated_at").eq("id", "ghl").maybeSingle(),
    sb.from("reply_queue").select("synced_at").order("synced_at", { ascending: false, nullsFirst: false }).limit(1),
  ]);
  if (!it.error) { S.items = it.data || []; S.itemsAt = Date.now(); }
  if (!gh.error) S.ghl = gh.data;
  if (!rq.error) S.repAt = rq.data && rq.data[0] ? rq.data[0].synced_at : null;
}
function paint() {
  const el = document.getElementById("now"), A = window.BEJU_CRM_REPLIES; if (!el || !A || !A.raw || !A.d) return;
  const R = A.raw, D = A.d, syn = n => (R.sync || []).find(s => s.name === n) || {};
  const chips = nowChips({ promises: R.promises, held: typeof D.held === "function" ? D.held : null, readAt: A.at, replyWait: D.replyWait, replySyncAt: S.repAt, replySyncOk: syn("replies").ok,
    ghl: S.ghl, items: S.items, itemsAt: S.itemsAt, pays: D.pays, wk: D.wk, scopes: R.scopes, camps: R.camps, daily: R.daily, campSyncAt: syn("instantly").ran_at, campSyncOk: syn("instantly").ok }, Date.now());
  const html = stripHtml(chips, S.open, A.nameOf || (e => e));
  if (html !== S.html) { S.html = html; el.innerHTML = html; }
  el.hidden = false;
}
async function onData() {
  const A = window.BEJU_CRM_REPLIES, sb = window.BEJU_CRM_SB; if (!A || !A.raw) return;
  if (sb && A.at !== S.fetchedFor && !S.busy) { S.busy = true; S.fetchedFor = A.at; try { await extras(sb); } catch {} finally { S.busy = false; } }   // only when crm.js brought new data: a period / owner click is no query
  try { paint(); } catch {}
}
addEventListener("beju-crm:data", () => { onData(); });
setInterval(() => { if (!document.hidden) try { paint(); } catch {} }, 60000);   // ages only, no network
document.addEventListener("click", ev => {
  const b = ev.target.closest && ev.target.closest("#now [data-nw]"); if (!b) return;
  S.open = S.open === b.dataset.nw ? "" : b.dataset.nw; paint();
  const nb = document.querySelector(`#now [data-nw="${CSS.escape(b.dataset.nw)}"]`); if (nb) nb.focus();
});
})();
