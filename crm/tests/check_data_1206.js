/* 12-06 audit data fixes (#1 Alison sent dates, #2 Dawn batch, #4 "(previous version)", #8 Judy): reads a table dump, uses clientboard.js's
   own collapse / madeOf. RED on the dump taken before the PATCHes, GREEN after.  node crm/tests/check_data_1206.js <fixtureDir> */
"use strict";
const H = require("./harness"), path = require("path"), fs = require("fs"), [dir] = process.argv.slice(2);
const w = H.boot(dir, { "clientboard.js": H.src("clientboard.js") }), B = w.BEJU_CLIENT_BOARD;
const rd = t => { const p = path.join(dir, t + ".json"); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : []; };
const items = rd("client_items"), orders = rd("orders"), scope = rd("scope_items");
const DAWN = "809dee1f-3468-4bc7-9494-f83632c6a0e7", ALISON = "5c88d5ff-7705-41c7-ae85-7c1acd9034b0", JUDY = "35c290eb-b459-4555-9d82-16f2b3303720";
const of = (cid, bk) => items.filter(i => i.client_id === cid && (bk == null || i.batch_key === bk));
const prevTops = B.collapse(items).filter(i => /\(previous version\)/i.test(i.title || "")).length;
const dawnO1 = B.madeOf(of(DAWN, "10 Shorts · Order 1 · 2026-11-28"));
const a117 = orders.find(o => o.id === 117), alisonDec = a117 ? B.orderDone(items.filter(i => i.client_id === ALISON && String(i.sent_at || "") >= "2026-12"), a117) : null;
const j = id => items.find(i => i.id === id) || {};
const res = {
  "#4 previous-version cards": [prevTops, 0],
  "#2 Dawn Order 1 made (10 Shorts)": [dawnO1, 10],
  "#1 Alison Order 2 sent in December": [alisonDec, 5],
  "#8 Judy Short 15 Thanksgiving retired": [/^Retired/.test(j(3).batch_key || ""), true],
  "#8 scope 'Thanksgiving Shorts 13–15' dropped": [(scope.find(s => s.id === 5) || {}).status || "n/a", "dropped"],
  "#8 Judy Shorts 21–25 in her plan batch": [[512, 513, 514, 515, 516].every(id => j(id).batch_key === "60 Shorts · Order 2 · 2026-11-24"), true],
  "#8 Judy $200 order is custom (booklet)": [(orders.find(o => o.id === 114) || {}).kind, "custom"],
};
let bad = 0;
for (const [k, [got, want]] of Object.entries(res)) { const ok = got === want; bad += !ok; console.log(`${ok ? "ok " : "BAD"} ${k}: ${JSON.stringify(got)} (want ${JSON.stringify(want)})`); }
console.log(bad ? `RED: ${bad} of ${Object.keys(res).length} wrong` : "GREEN");
process.exit(bad ? 1 : 0);
