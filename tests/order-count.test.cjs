/* 12-22: the one video count (crm/clientboard.js orderDone / madeOf). It used to fold only "Short N" titles. Made-up names only. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
const src = fs.readFileSync(path.join(__dirname, "../crm/clientboard.js"), "utf8");
const pick = (a, z) => { const i = src.indexOf(a), j = src.indexOf(z, i); assert.ok(i >= 0 && j > i, "marker " + a); return src.slice(i, j); };
const CB = new Function("const lc=s=>String(s||'').toLowerCase(),ms=t=>t?Date.parse(t)||0:0,OPEN_ST=new Set(['building','ready','changes']);"
  + pick("const SNUM", "/* a finished order") + pick("const sizeOf", "/* 12-08") + pick("const RETIRED", "function colOf") + ";return {orderDone,madeOf}")();
let id = 0; const it = (title, status = "sent", batch_key = "15 Shorts · Order 1 · 2026-12-10", x = {}) => ({ id: ++id, client_id: "c", batch_key, title, status, kind: "video", sent_at: "2026-12-11T10:00:00Z", ...x });
const ord = { client_id: "c", kind: "pack", folder: "15 Shorts · Order 1 · 2026-12-10", bought: 15 };
test("named videos count once, versions folded", () => {
  assert.equal(CB.orderDone([it("A - Short 1"), it("A - Short 1 v2"), it("A - Hot Take 1 - Why"), it("A - Hot Take 1 v2 - Why"), it("A - Hot Take 2 - No"), it("A - Ep67 - Pro")], ord), 4);
});
test("Reels, Clips and Videos fold by their number", () => {
  assert.equal(CB.orderDone([it("A - Reel 2 - X"), it("A - Reel 2 v2 - X"), it("A - Clip 3"), it("A - Order 2 Video 4 - Y"), it("A - 5 - Z")], ord), 4);
});
test("same rule as order_file_slot: # numbers, place names kept apart, format copies folded, other alphabets", () => {
  assert.equal(CB.orderDone([it("Short #05"), it("Short 5 v2")], ord), 1);
  assert.equal(CB.orderDone([it("Intro (Berlin)"), it("Intro (Paris)")], ord), 2);
  assert.equal(CB.orderDone([it("Intro (New York)"), it("Intro (New Orleans)"), it("Intro (York)"), it("Hook (new look v2)"), it("Hook new v3"), it("Hook")], ord), 4);
  assert.equal(CB.orderDone([it("Hero (web)"), it("Hero (vertical)"), it("Hero")], ord), 1);
  assert.equal(CB.orderDone([it("Привет"), it("Мир")], ord), 2);
});
test("samples, clean files, thumbnails, redo reels and unfinished videos are out", () => {
  assert.equal(CB.orderDone([it("A - Short 1"), it("A · Sample (clean) · X"), it("A - Place (clean)"), it("Booklet", "sent", undefined, { kind: "other" }), it("A - Guests Reel (redo, not counted in pack)"), it("A - Short 2", "building"), it("A - Short 3", "changes")], ord), 1);
});
test("the newest version decides", () => { assert.equal(CB.madeOf([it("A - Short 1", "sent"), it("A - Short 1 v2", "changes")]), 0); });
test("an order spread over several folders shows its proven count, never less than the files", () => {
  assert.equal(CB.orderDone([it("A - Short 1")], { ...ord, delivered: 11 }), 11);
  assert.equal(CB.orderDone([it("A - Short 1"), it("A - Short 2")], { ...ord, delivered: 1 }), 2);
  assert.equal(CB.orderDone([], { ...ord, delivered: 0 }), null);
});
test("a new monthly order without a folder never counts an older order's batch", () => {
  const term = { client_id: "c", kind: "monthly", folder: null, bought: 270, opened_at: "2026-12-19T22:00:00Z", period_end: "2027-03-19T22:00:00Z", delivered: 0 }, late = { sent_at: "2026-12-21T10:00:00Z" };
  assert.equal(CB.orderDone([it("A - Short 1", "sent", "60 Shorts · Order 2 · 2026-11-24", late)], term), 0);
  assert.equal(CB.orderDone([it("A - Short 2", "sent", "90 Shorts · 2026-12-20", late), it("A - Short 3", "sent", "", late)], term), 2);
});
test("a term: one cycle over the order's own dates, the real monthly value", () => {
  const w = {}; new Function("window", fs.readFileSync(path.join(__dirname, "../crm/cycles.js"), "utf8"))(w);
  const ret = { amount: 3750, monthly_usd: 2500, interval: "month", interval_count: 1, started_at: "2026-12-19", current_period_end: "2027-01-19", invoices_paid: 1 };
  const order = { opened: "2026-12-19T22:00:00Z", end: "2027-03-19T22:00:00Z", done: 5, led: 5 };
  const cy = w.BEJU_CYCLE.of({ id: "c", ret, packs: [], plan: { shorts: 270, term: true, order } }, [], [], Date.parse("2026-12-22T00:00:00Z"));
  assert.deepEqual([cy.used, cy.owed, cy.days, cy.left, cy.lvl, cy.amount], [5, 270, 90, 88, "", 2500]);
});
test("Delivered this month: one per Short, not one per version or file; the plan's own count is the limit", () => {
  const S = new Function("const lc=s=>String(s||'').toLowerCase(),ms=t=>t?Date.parse(t)||0:0,OPEN_ST=new Set(['building','ready','changes']),dayOf=t=>new Date(t).toISOString().slice(0,10),dLabel=x=>x;"
    + pick("const SNUM", "/* a finished order") + pick("const sizeOf", "/* 12-08") + pick("const RETIRED", "function colOf") + pick("function statsOf", "function dueTxt") + ";return statsOf")();
  const now = new Date().toISOString(), v = (title, order_name = "F") => ({ id: ++id, title, order_name, kind: "video", delivered_at: now }), i = t => it(t, "sent", "F", { sent_at: now });
  const c = { id: "c", packs: [], vids: [v("A - Short 1"), v("A - Short 1 v2"), v("A - Hot Take 1 - Why"), v("A - Hot Take 1 v2 - Why")] };
  assert.equal(S(c, [i("A - Short 1"), i("A - Short 1 v2"), i("A - Short 2")]).done, 3);
  assert.equal(S({ ...c, vids: [v("A - Short 1")] }, [i("A - Short 2")]).done, 2, "one in Drive, another on the board");
  assert.equal(S({ ...c, plan: { shorts: 15, done: 1, start: "2026-01-01" } }, []).done, 1);
});

/* 12-22 (Hub): delivered = sent with proof; a finished video that waits is "made, not sent" and stays in the number left. */
const MX = require("../crm/metrics.js");
test("left to deliver and made, not sent: one sentence, one rule", () => {
  assert.equal(MX.leftTxt(180, 13), "180 left to deliver · 13 made, not sent");
  assert.equal(MX.leftTxt(4, 0), "4 left to deliver");
  assert.equal(MX.leftTxt(0, 3), "0 left to deliver");
  const now = Date.now(), at = new Date(now - 864e5).toISOString(), end = new Date(now + 60 * 864e5).toISOString();
  const o = MX.ops({ clients: [{ id: "c", name: "A", emails: [] }], orders: [{ id: 1, client_id: "c", status: "open", kind: "monthly", bought: 180, delivered: 0, left_to_deliver: 180, made_not_sent: 13, opened_at: at, period_end: end }],
    owed: [{ order_id: 1, client_id: "c", kind: "monthly", status: "open", quota: 180, built_drive: 0, built_done: 0, open_videos: 180, opened_at: at, period_end: end, superseded: false, period_over: false }], payments: [], retainers: [], obligations: [], replies: [], goes: [], pipeline: [], scopes: [], calls: [], leadStage: [] },
    now, { dayOf: t => new Date(t).toISOString().slice(0, 10), startToday: now - 1e6, endToday: now + 1e6, goal: 1 });
  assert.deepEqual([o.clients[0].left, o.clients[0].made, o.cards.find(c => c.id === "order:1").stage], [180, 13, "production"]);
});
test("the made count keeps the finished ones that wait", () => {
  assert.equal(CB.orderDone([it("A - Short 1")], { ...ord, delivered: 0, made: 13 }), 13);
});
