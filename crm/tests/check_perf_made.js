/* Fix 3 (12-06 audit): Performance "made" / plan progress = the Clients page's count (one shared helper in clientboard.js).
   RED when any client shows a different "done this order" on Performance than on Clients.
   node crm/tests/check_perf_made.js <fixtureDir> [gitRev] */
"use strict";
const H = require("./harness"), [dir, rev] = process.argv.slice(2);
const files = ["clientboard.js", "perf.js", "side.js"], srcs = Object.fromEntries(files.map(f => [f, H.src(f, rev)]));
const w = H.boot(dir, srcs, { "side.js": "globalThis.__T.loadClients = loadClients; Object.defineProperty(globalThis.__T, 'API', { get: () => API });" });
(async () => {
  const d = await w.__T.loadClients(), pf = await w.BEJU_SIDE_PAGES.perf.load(w.__T.API);
  const lc = s => String(s || "").toLowerCase().trim(), rows = [];
  d.list.forEach(c => {
    const p = pf.clients.find(x => (c.emails || []).map(lc).includes(x.key)); if (!p) return;
    const os = c.packs.filter(o => o.status === "open" && o.bought != null), mo = os.filter(o => o.kind === "monthly").pop();
    const cl = mo ? [mo.done, mo.bought] : os.length ? [os.reduce((a, o) => a + Math.min(o.done, o.bought), 0), os.reduce((a, o) => a + o.bought, 0)] : null;
    if (!cl) return;
    rows.push({ id: c.id.slice(0, 8), clients: cl.join("/"), perf: p.hasPlan ? `${p.planMade}/${p.planTotal}` : "no plan", made: p.made });
  });
  rows.forEach(r => console.log(JSON.stringify(r)));
  const bad = rows.filter(r => r.clients !== r.perf);
  console.log(bad.length ? `RED: ${bad.length} of ${rows.length} clients differ` : `GREEN: ${rows.length} clients match`);
  process.exit(bad.length ? 1 : 0);
})().catch(e => { console.log("RED (error)", e && e.stack); process.exit(1); });
