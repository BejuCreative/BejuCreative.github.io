/* Fix 1 (12-06 audit): owed = order size − collapsed Shorts sent in the open order (client_items), not the Drive-folder count.
   node crm/tests/check_owed.js <fixtureDir> [gitRev]   (gitRev = run the old files) */
"use strict";
const H = require("./harness"), [dir, rev] = process.argv.slice(2);
const files = ["clientboard.js", "side.js"], srcs = Object.fromEntries(files.map(f => [f, H.src(f, rev)]));
const w = H.boot(dir, srcs, { "side.js": "globalThis.__T.loadClients = loadClients;" });
const ELEANOR = "375bd631-3712-4a23-bd11-749ac86ee965", DAWN = "809dee1f-3468-4bc7-9494-f83632c6a0e7", ALISON = "5c88d5ff-7705-41c7-ae85-7c1acd9034b0";
(async () => {
  const d = await w.__T.loadClients();
  const owed = id => { const c = d.list.find(x => x.id === id); if (!c) return "n/a";
    if (c.plan && c.plan.shorts) return Math.max(0, c.plan.shorts - (c.plan.done || 0));
    const o = (c.packs || []).filter(x => x.status === "open" && x.bought != null); return o.reduce((a, x) => a + Math.max(0, x.bought - Math.min(x.done || 0, x.bought)), 0); };
  const got = { eleanor: owed(ELEANOR), dawn: owed(DAWN), alison: owed(ALISON), heroOwed: d.hero.owed };
  console.log(JSON.stringify(got));
  const want = { eleanor: 2, alison: 0 }, bad = Object.keys(want).filter(k => got[k] !== want[k]);
  console.log(bad.length ? `RED: ${bad.map(k => `${k} ${got[k]} (want ${want[k]})`).join(", ")}` : "GREEN");
  process.exit(bad.length ? 1 : 0);
})().catch(e => { console.log("RED (error)", e && e.stack); process.exit(1); });
