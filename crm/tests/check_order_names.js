/* Fix 5 (12-06 audit): old Drive-folder order names ("5-Short Form Video Pack(order 12)", "(Order 10)", a bare "2026-10-23") show in ONE
   shape on the Clients page: "Order N · <last delivery day>" (the size sits next to it). The DB keeps the Drive names (orders_rebuild_all
   matches deliveries.order_name to orders.folder, so renaming them in the DB would spawn duplicate orders).
   RED when any of Marcus's order rows still shows a raw folder name. node crm/tests/check_order_names.js <fixtureDir> [gitRev] */
"use strict";
const H = require("./harness"), [dir, rev] = process.argv.slice(2);
const files = ["clientboard.js", "side.js"], srcs = Object.fromEntries(files.map(f => [f, H.src(f, rev)]));
const w = H.boot(dir, srcs, { "side.js": "globalThis.__T.loadClients = loadClients;" });
const MARCUS = "8c54c240-e5d6-44c0-86ef-f39a6e344c79";
(async () => {
  const d = await w.__T.loadClients(), c = d.list.find(x => x.id === MARCUS), os = c.packs.concat(c.legacy);
  const names = os.map(o => o.name), bad = names.filter(n => !/^(Orders? \d+( \+ \d+)*|Older order|Pack|Monthly|Long-form|Custom|Referral) · [A-Z][a-z]{2} \d{1,2}$/.test(n));
  console.log(`${os.length} orders:`, JSON.stringify(names.slice(0, 6)), "...");
  const o23 = os.find(o => /^Order 23 /.test(o.name)); console.log("order 23:", o23 && `${o23.done}/${o23.bought} status ${o23.status}`);
  console.log(bad.length ? `RED: ${bad.length} raw names, e.g. ${JSON.stringify(bad.slice(0, 3))}` : "GREEN");
  process.exit(bad.length ? 1 : 0);
})().catch(e => { console.log("RED (error)", e && e.stack); process.exit(1); });
