/* BEJÚ founder CRM: each client's OWN billing cycle (SIMAS 12-07: "track every client by their own 30-day cycle from the date they
   paid, not calendar month"). Pure math + two small HTML pieces for the Clients page (side.js calls window.BEJU_CYCLE).
   - A subscription (public.retainers): cycle end = current_period_end (Stripe's next renewal); cycle length = interval_count × interval.
     public.retainers has no interval_count, so it comes from the first period: (period end − started) ÷ invoices paid, in whole
     intervals (the same rule as crm.js monthlyOf). E.g. billed every 2 months → a 60-day cycle, half the price a month.
     Cycle start = the Stripe payment of the plan's amount at the start of that period (± 3 days); none found = the computed start.
   - Used = the client's Shorts first delivered inside [start, end): client_items ready / sent / approved (SIMAS 12-20), versions folded (clientboard.js
     collapse + countable, the board's one count), dated by the first version's sent_at (else approved_at, else status_at), by whole UTC day.
     Versions fold by clientboard.js videosOf (numbers and names).
     Batches of the client's one-off packs and "Samples & extras" do not count against the plan. Owed = the plan size the page shows.
   - Renewal colour: ≤ 7 days left = amber (o), ≤ 3 = red (r). A one-off pack has no timer: "pack: X / Y delivered".
   scripts/retention_touch.py mirrors this math for the daily board card (keep the two in step). */
(() => {
"use strict";
const DAY = 864e5;
const ms = t => { const v = t ? +new Date(t) : 0; return isFinite(v) ? v : 0; };
const MADE = new Set(["ready", "sent", "approved"]);   // SIMAS 12-20: every finished Short counts (clientboard.js MADE)
const back = (t, n, unit) => { const d = new Date(t);
  if (unit === "month") d.setUTCMonth(d.getUTCMonth() - n); else d.setUTCDate(d.getUTCDate() - n * (unit === "week" ? 7 : 1)); return +d; };
/* how many intervals one billing covers (Stripe interval_count) */
function stepOf(r) {
  const iv = String(r.interval || "month").toLowerCase(), s = ms(r.started_at), e = ms(r.current_period_end), k = Math.max(1, +r.invoices_paid || 1);
  const per = { day: 1, week: 7, month: 30.44, year: 365.25 }[iv] || 30.44, n = s && e > s ? Math.max(1, Math.round((e - s) / DAY / per / k)) : 1;
  return iv === "year" ? { n: n * 12, unit: "month", iv, k: n } : { n, unit: iv === "day" || iv === "week" ? iv : "month", iv, k: n };
}
/* r = the client's shown subscription; pays = the client's payment rows; now = ms */
function subCycle(r, pays, now) {
  const end = ms(r.current_period_end); if (!end) return null;
  const st = stepOf(r), calc = back(end, st.n, st.unit), amt = +r.amount || 0;
  const hit = (pays || []).filter(p => !p.refunded && Math.abs((+p.amount || 0) - amt) < 0.5 && Math.abs(ms(p.paid_at) - calc) <= 3 * DAY).sort((a, b) => ms(b.paid_at) - ms(a.paid_at))[0];
  const start = hit ? ms(hit.paid_at) : calc, days = Math.round((end - start) / DAY), left = Math.ceil((end - now) / DAY);
  return { sub: true, start, end, days, left, lvl: left <= 3 ? "r" : left <= 7 ? "o" : "", every: st.k, iv: st.iv, amount: amt, paidMatch: !!hit, ends: !!r.cancel_at_period_end };
}
/* the client's Shorts first delivered in [s, e); skip = batch keys that belong to the client's one-off packs */
function usedIn(items, clientId, s, e, skip) {
  const CB = window.BEJU_CLIENT_BOARD; if (!items || !CB || !CB.videosOf) return null;
  const mine = items.filter(i => String(i.client_id) === String(clientId) && CB.countable(i) && !/sample/i.test(i.batch_key || "") && !(skip && skip.has(i.batch_key)));   // 12-22: videosOf folds Reels, named videos and versions
  const first = i => Math.min(...[i, ...(i.hist || [])].map(v => ms(v.sent_at) || ms(v.approved_at) || ms(v.status_at)).filter(Boolean));
  const s0 = Math.floor(s / DAY) * DAY, e0 = Math.floor(e / DAY) * DAY;   // whole UTC days: many sent_at are day-only (10:00), the payment day counts in full
  return CB.videosOf(mine).filter(i => { if (!MADE.has(i.status)) return false; const t = first(i); return t >= s0 && t < e0; }).length;
}
/* the cycle of one Clients-page client c (c.ret, c.plan, c.cur, c.packs, c.cat); pays = all payment rows, items = client_items */
function of(c, pays, items, now) {
  now = now || Date.now();
  if (c.ret) { const cy = subCycle(c.ret, pays.filter(p => p.client_id === c.id || (c.emails || []).some(e => String(e).toLowerCase() === String(p.email || "").toLowerCase())), now);
    if (!cy) return null;
    const skip = new Set((c.packs || []).filter(o => o.kind !== "monthly" && o.folder).map(o => o.folder));
    cy.used = usedIn(items, c.id, cy.start, cy.end, skip);
    if (c.plan && c.plan.order && Math.abs(ms(c.plan.order.opened) - cy.start) <= 3 * DAY) cy.used = Math.max(cy.used || 0, +c.plan.order.led || 0);   // same paid cycle: never below the order's proven count (not the board's, which can hold one-off packs)
    /* 12-22: a multi-month term = ONE cycle, the order's own dates and count */
    if (c.plan && c.plan.term) { const o = c.plan.order, s = ms(o.opened), e = ms(o.end), left = Math.ceil((e - now) / DAY);
      Object.assign(cy, { start: s, end: e, days: Math.round((e - s) / DAY), left, lvl: left <= 3 ? "r" : left <= 7 ? "o" : "", amount: +c.ret.monthly_usd, every: 1, iv: "month", used: o.done }); }
    cy.owed = c.plan && c.plan.shorts != null ? +c.plan.shorts : null; return cy; }
  if (c.cat !== "past" && c.cur && c.cur.open) return { pack: true, done: c.cur.done, bought: c.cur.bought };
  return null;
}
/* H = side.js helpers { esc, dLabel, dayOf, int, usd } */
const leftTxt = n => n < 0 ? `renewal ${-n} day${n === -1 ? "" : "s"} late` : n === 0 ? "renews today" : `${n} day${n === 1 ? "" : "s"} left`;
function chip(cy, H) {
  if (!cy) return "";
  if (cy.pack) return `<span class="chip cy-chip">pack: ${H.int(cy.done)} / ${H.int(cy.bought)} delivered</span>`;
  return `<span class="chip${cy.lvl ? " " + cy.lvl : ""} cy-chip">${leftTxt(cy.left)} · ${cy.used == null ? "?" : H.int(cy.used)} / ${cy.owed == null ? "?" : H.int(cy.owed)}</span>`;
}
function block(cy, H) {
  if (!cy) return "";
  if (cy.pack) { const f = cy.bought ? Math.min(100, Math.round(100 * cy.done / cy.bought)) : 0;
    return `<section class="cl-sec cy"><h3 class="cl-h">Pack</h3><div class="tile cy-box"><div class="cy-top"><b class="cy-big">${H.int(cy.done)}<small> / ${H.int(cy.bought)} delivered</small></b><span class="chip">one-off, no renewal</span></div>
      <div class="cl-pb${f >= 100 ? " full" : ""}" role="img" aria-label="${H.int(cy.done)} of ${H.int(cy.bought)} delivered"><i data-v="w:${Math.max(2, f)}%"></i></div></div></section>`; }
  const s = new Date(cy.start).toISOString().slice(0, 10), e = new Date(cy.end).toISOString().slice(0, 10);   // Stripe dates are UTC days
  const f = cy.owed && cy.used != null ? Math.min(100, Math.round(100 * cy.used / cy.owed)) : 0, tf = Math.min(100, Math.max(0, Math.round(100 * (1 - cy.left / Math.max(1, cy.days)))));
  const bill = cy.every > 1 ? `${H.usd(cy.amount)} every ${cy.every} ${cy.iv}s · ${H.usd(cy.amount / cy.every)} / ${cy.iv === "month" ? "mo" : cy.iv}` : `${H.usd(cy.amount)} / ${cy.iv === "month" ? "mo" : cy.iv}`;
  return `<section class="cl-sec cy${cy.lvl ? " cy-" + cy.lvl : ""}"><h3 class="cl-h">This cycle <span class="n">${cy.days} days</span></h3><div class="tile cy-box">
    <div class="cy-top"><b class="cy-big">${cy.used == null ? "?" : H.int(cy.used)}<small> / ${cy.owed == null ? "?" : H.int(cy.owed)} Shorts</small></b><span class="chip${cy.lvl ? " " + cy.lvl : " g"}">${leftTxt(cy.left)}</span></div>
    ${cy.owed ? `<div class="cl-pb${f >= 100 ? " full" : ""}" role="img" aria-label="${H.int(cy.used)} of ${H.int(cy.owed)} Shorts used this cycle, ${tf}% of the cycle gone"><i data-v="w:${Math.max(2, f)}%"></i><em data-v="x:${tf}%" title="${tf}% of the cycle gone"></em></div>` : ""}
    <div class="cl-kv"><span>Started</span><b>${H.esc(H.dLabel(s))}${cy.paidMatch ? "<small> · paid</small>" : ""}</b></div>
    <div class="cl-kv"><span>${cy.ends ? "Ends (no renewal)" : "Renews"}</span><b>${H.esc(H.dLabel(e))}</b></div>
    <div class="cl-kv"><span>Billing</span><b>${H.esc(bill)}</b></div></div></section>`;
}
window.BEJU_CYCLE = { stepOf, subCycle, usedIn, of, chip, block };
})();
