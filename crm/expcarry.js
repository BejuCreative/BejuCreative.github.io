/* BEJÚ CRM: Expenses month board, pure logic (no DOM, no clock). Loaded before side.js; unit-tested in node.
   One month's bills = base items (monthly subscriptions + that month's real sheet rows + not-yet-synced entries + ticks of bills that left the sheet)
   + CARRIED items (12-12 SIMAS: "everything that was in November should be in December, and from now on in each month").
   Carry-over is computed here in the browser from the panel data: nothing is written to the sheet or the database for it.
   Paid is per (month, key) in expense_status (primary key month+key), so a November tick can never mark December.
   "Stop repeating" is a row in the same table: key "stop:<id>", month = the month it was clicked in, paid = true (false = repeats again). */
(function (root) {
"use strict";
const CARRY_START = "2026-12";   // fixed anchor: Sep-Nov history is never rewritten, and December does not change when January arrives
const pad = n => String(n).padStart(2, "0");
const ymAdd = (y, n) => { const d = new Date(y + "-15T12:00:00Z"); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
const dimOf = ym => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate();
const MONRE = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i;
/* the item text changes every month ("Hypergrowth plan (Nov 29–Dec 29)"): drop brackets that hold dates, numbers, domains or long notes; keep short ones like "(Simas)" */
const norm = s => String(s || "").toLowerCase().replace(/\(([^)]*)\)/g, (m, c) => /\d|\./.test(c) || MONRE.test(c) || c.length > 20 ? " " : " " + c + " ").replace(/[^a-z0-9]+/g, " ").trim();
const idBase = (vendor, item) => String(vendor || "").toLowerCase().trim() + "|" + norm(item);
const yearlyLike = b => /year|annual/i.test(b || ""), oneTimeLike = b => /one.?(time|off)/i.test(b || "");
const tolOk = (a, b) => Math.abs(a - b) <= Math.max(.02, b * .01);

function dedupeKeys(list) {
  const seen = {}; list.forEach(i => { seen[i.key] = (seen[i.key] || 0) + 1; if (seen[i.key] > 1) i.key += "#" + seen[i.key]; });
}
/* Item id = stable name of a bill across months (stop/carry key). Alone in its month: just vendor|cleaned item.
   Several with the SAME vendor+item in one month: base + "#" + its amount ("acme|seat#100.00"), so the id comes from what the bill IS, never from its order
   (an ordinal would swap ids when one of them is missing the next month). Exact twins (same amount too) get "~2", "~3". */
function assignIds(list) {
  const g = {}; list.forEach(i => { (g[idBase(i.vendor, i.item)] = g[idBase(i.vendor, i.item)] || []).push(i); });
  Object.entries(g).forEach(([b, a]) => { if (a.length === 1) { a[0].id = b; return; }
    const n = {}; a.slice().sort((x, y) => String(x.due).localeCompare(String(y.due)) || String(x.key).localeCompare(String(y.key))).forEach(i => { const k = b + "#" + (+i.amount || 0).toFixed(2); n[k] = (n[k] || 0) + 1; i.id = n[k] > 1 ? k + "~" + n[k] : k; }); });
}
function uniqIds(list) { const seen = {}; list.forEach(i => { seen[i.id] = (seen[i.id] || 0) + 1; if (seen[i.id] > 1) i.id += "~d" + seen[i.id]; }); }

/* ctx = { rows, subs, entries (unsynced only), status (expense_status rows or null), catOf, fx, first (first tracked month) } */
function baseItems(ctx, MO) {
  const subs = (ctx.subs || []).filter(s => !/^cancel/i.test(s.status || "")), items = [], dim = dimOf(MO), catOf = ctx.catOf || {};
  const pool = (ctx.rows || []).filter(e => (e.date || "").startsWith(MO)).map(e => ({ ...e, used: false }));
  if (MO >= ctx.first) subs.forEach(s => {
    const yearly = /year/i.test(s.cadence); if (yearly && !(s.next_due && s.next_due.slice(5, 7) === MO.slice(5, 7))) return;
    const day = yearly ? +s.next_due.slice(8, 10) : Math.min(dim, parseInt(s.due_day, 10) || 1);
    const hit = pool.find(e => !e.used && e.vendor === s.vendor && e.currency === s.currency && tolOk(e.amount, s.amount)); if (hit) hit.used = true;
    items.push({ key: `sub:${s.vendor}|${s.item}`, src: "sub", vendor: s.vendor, item: s.item, eur: hit ? hit.eur : s.eur_charge, amount: s.amount, currency: s.currency, due: `${MO}-${pad(day)}`, payer: s.payer, kind: yearly ? "yearly" : "monthly", logged: !!hit, cat: catOf[s.vendor] || "Other", bill: s.cadence });
  });
  pool.filter(e => !e.used).forEach(e => items.push({ key: `exp:${e.date}|${e.vendor}|${e.item}`, src: "real", vendor: e.vendor, item: e.item, eur: e.eur, amount: e.amount, currency: e.currency, due: e.date, payer: e.paid_by, kind: "one-off", logged: true, cat: e.category || "Other", bill: e.billing }));
  (ctx.entries || []).filter(e => !e.synced_at && String(e.day).startsWith(MO)).forEach(e => items.push({ key: `ent:${e.id}`, src: "entry", vendor: e.vendor, item: e.item || "", eur: e.currency === "EUR" ? +e.amount : +e.amount * (ctx.fx || 1), amount: +e.amount, currency: e.currency, due: e.day, payer: e.paid_by, kind: "new", logged: true, cat: e.category, bill: e.recurring }));
  /* a tick for a subscription that is no longer in the sheet (the Claude plans): kept as an item with NO amount, never an invented one */
  const have = new Set(items.map(i => i.key));
  (ctx.status || []).filter(r => r.month === MO && /^sub:/.test(r.key) && !have.has(r.key)).forEach(r => {
    const k = r.key.slice(4), p = k.indexOf("|"), vendor = p < 0 ? k : k.slice(0, p), item = p < 0 ? "" : k.slice(p + 1);
    items.push({ key: r.key, src: "orphan", vendor, item, eur: 0, amount: null, currency: "", due: r.paid_at && /^\d{4}-\d{2}-\d{2}/.test(r.paid_at) ? MO + "-" + r.paid_at.slice(8, 10) : MO + "-01", payer: null, kind: "orphan", logged: false, cat: catOf[vendor] || "Other", bill: "Monthly" });
  });
  dedupeKeys(items); assignIds(items);
  return items;
}
function carryable(i) {
  if (!i || i.src === "sub" || i.fixed || i.kind === "auto" || i.kind === "yearly" || yearlyLike(i.bill) || oneTimeLike(i.bill)) return false;
  return i.src === "orphan" || (+i.amount > 0 && +i.eur > 0);
}
/* latest stop row at or before month ym decides (true = stopped) */
function stopped(status, id, ym) {
  let best = null; (status || []).forEach(r => { if (r.key === "stop:" + id && r.month <= ym && (!best || r.month >= best.month)) best = r; });
  return !!(best && best.paid);
}
/* one-to-one: each current item removes at most one carried twin, matched ONLY by item text (same base id = vendor + cleaned item).
   When several share the base, the closest amount wins (never the order). No vendor+amount fallback: a different item that happens to cost the same
   (Email vs Storage, both 100) must stay visible: an extra tile that can be stopped is better than a hidden bill.
   A matched current item takes over its twin's id, so stops and later months keep pointing at the same bill. */
function carry(prev, cur, status, MO) {
  const pym = ymAdd(MO, -1), cand = prev.filter(i => carryable(i) && !stopped(status, i.id, pym)), used = new Set(), out = [], matchedCur = new Set();
  const pairs = []; cur.forEach((b, bi) => cand.forEach((c, ci) => { if (idBase(c.vendor, c.item) === idBase(b.vendor, b.item)) pairs.push({ b, c, d: Math.abs((+b.eur || 0) - (+c.eur || 0)), bi, ci }); }));
  pairs.sort((x, y) => x.d - y.d || x.bi - y.bi || x.ci - y.ci).forEach(p => { if (matchedCur.has(p.b) || used.has(p.c)) return; matchedCur.add(p.b); used.add(p.c); p.b.id = p.c.id; });
  const dim = dimOf(MO);
  cand.forEach(c => { if (used.has(c)) return; const d0 = c.day0 || parseInt(String(c.due).slice(8, 10), 10) || 1;
    out.push({ ...c, key: "car:" + c.id, src: c.src === "orphan" ? "orphan" : c.src, kind: "carried", carried: true, from: c.from || pym, day0: d0, due: `${MO}-${pad(Math.min(dim, d0))}`, logged: false, fixed: false }); });
  return out;
}
function effective(ctx, MO) {
  const start = ctx.carryStart || CARRY_START, memo = ctx._memo || (ctx._memo = {});
  if (memo[MO]) return memo[MO];
  const base = baseItems(ctx, MO);
  let r = base;
  if (MO >= start && MO > ctx.first) { const prev = effective(ctx, ymAdd(MO, -1)); const car = carry(prev, base, ctx.status, MO); dedupeKeys(car); r = base.concat(car); uniqIds(r); }
  return (memo[MO] = r);
}
/* paid is per (month, key): the tick row of THIS month decides. No tick: carried or no-amount bills start UNPAID; a bill with a receipt in the sheet starts paid */
const paidDefault = (i, row) => i.fixed ? true : row ? !!row.paid : (i.carried || i.src === "orphan") ? false : !!i.logged;
const rowFor = (status, MO, key) => (status || []).find(r => r.month === MO && r.key === key) || null;
/* what the tile needs: can the user stop it, and is it already stopped (it stays this month, not the next ones) */
function stopInfo(ctx, i, MO) { const can = carryable(i) && MO >= (ctx.carryStart || CARRY_START); return { can, stopped: can && stopped(ctx.status, i.id, MO) }; }

const api = { CARRY_START, ymAdd, dimOf, norm, idBase, baseItems, carryable, carry, effective, stopped, stopInfo, paidDefault, rowFor };
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.BEJU_EXPCARRY = api;
})(typeof window !== "undefined" ? window : globalThis);
