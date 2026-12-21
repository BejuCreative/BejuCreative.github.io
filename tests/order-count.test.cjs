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
