/* Fix 6 (12-06 audit): MRR counts a plan billed every 2 months at half (Ben Kump $900 / 2 months = $450 / mo). Judy counts her $1,500 plan
   only (the cancelling $300 sub stays out). RED when the Clients hero MRR or the Funnel plan line still counts $900 a month.
   node crm/tests/check_mrr.js <fixtureDir> [gitRev] */
"use strict";
const H = require("./harness"), [dir, rev] = process.argv.slice(2);
const files = ["crm.js", "clientboard.js", "funnel.js", "side.js"], srcs = Object.fromEntries(files.map(f => [f, H.src(f, rev)]));
const w = H.boot(dir, srcs, { "side.js": "globalThis.__T.loadClients = loadClients; Object.defineProperty(globalThis.__T, 'API', { get: () => API });" });
w.BEJU_CRM_SB = H.fakeSb(dir);   // crm.js may reset it while it boots without a session
const BEN = "8dc6eb0c-7fbf-4c13-a3e5-e1e801b98422";
(async () => {
  const d = await w.__T.loadClients(), F = await w.BEJU_SIDE_PAGES.funnel.load(w.__T.API).catch(e => ({ err: String(e) }));
  const live = require(require("path").join(dir, "retainers.json")).filter(r => /active|trialing|past_due/.test(r.status) && !r.cancel_at_period_end);
  const crmMrr = w.BEJU_CRM_MRR ? live.reduce((a, r) => a + w.BEJU_CRM_MRR(r), 0) : live.reduce((a, r) => a + +r.amount, 0);
  const ben = (F.clients || []).find(c => c.id === BEN);
  const got = { heroMrr: d.hero.mrr, dashboardMrr: crmMrr, funnelBen: ben ? ben.plan : "(Ben not a funnel client)" };
  console.log(JSON.stringify(got));
  const bad = [];
  if (got.heroMrr !== 3990) bad.push(`Clients hero MRR ${got.heroMrr} (want 3990)`);
  if (got.dashboardMrr !== 3990) bad.push(`Dashboard MRR ${got.dashboardMrr} (want 3990)`);
  if (ben && !/^\$450 \/ mo/.test(ben.plan)) bad.push(`Funnel Ben "${ben.plan}"`);
  console.log(bad.length ? "RED: " + bad.join("; ") : "GREEN");
  process.exit(bad.length ? 1 : 0);
})().catch(e => { console.log("RED (error)", e && e.stack); process.exit(1); });
