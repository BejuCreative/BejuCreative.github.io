/* Fix 8c (12-06 audit): a client's "last call" / "last contact" also counts Fathom-recorded calls (ad-hoc Meet calls never booked on cal.com).
   RED when Judy's last call is older than her newest Fathom call. node crm/tests/check_last_call.js <fixtureDir> [gitRev] */
"use strict";
const H = require("./harness"), [dir, rev] = process.argv.slice(2);
const files = ["clientboard.js", "side.js"], srcs = Object.fromEntries(files.map(f => [f, H.src(f, rev)]));
const w = H.boot(dir, srcs, { "side.js": "globalThis.BEJU_CRM_FX = globalThis.BEJU_CRM_FX || { cols: '*', merge: p => p }; globalThis.__T.loadClients = loadClients;" });
const JUDY = "35c290eb-b459-4555-9d82-16f2b3303720";
(async () => {
  const d = await w.__T.loadClients(), c = d.list.find(x => x.id === JUDY);
  const fx = require(require("path").join(dir, "fathom_calls.json")).filter(f => f.client_id === JUDY && +new Date(f.start_at) <= Date.now());
  const want = fx.length ? new Date(Math.max(...fx.map(f => +new Date(f.start_at)))).toISOString().slice(0, 10) : null;
  const got = c && c.lastCall ? new Date(c.lastCall).toISOString().slice(0, 10) : null;
  console.log(JSON.stringify({ judyLastCall: got, newestFathom: want }));
  const ok = want && got === want;
  console.log(ok ? "GREEN" : `RED: last call ${got} (want ${want})`);
  process.exit(ok ? 0 : 1);
})().catch(e => { console.log("RED (error)", e && e.stack); process.exit(1); });
