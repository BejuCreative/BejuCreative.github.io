/* Fix 10 (12-06 audit): ONE paid-client count = distinct clients with a payment, refunds left out.
   RED when the Dashboard funnel "Buyers" or "Ever paid" differs from that count; Performance must name its list "Active clients".
   node crm/tests/check_client_count.js <fixtureDir> [gitRev] */
"use strict";
const fs = require("fs"), path = require("path"), H = require("./harness"), [dir, rev] = process.argv.slice(2);
const pays = JSON.parse(fs.readFileSync(path.join(dir, "payments.json"), "utf8"));
const truth = new Set(pays.filter(p => !p.refunded && p.paid_at && +p.amount > 0).map(p => p.client_id || String(p.email || "").toLowerCase())).size;
const w = H.boot(dir, { "crm.js": H.src("crm.js", rev) }, { "crm.js": "globalThis.__T.run = async () => { sb = globalThis.BEJU_CRM_SB; RAW = await fetchAll(); return derive(); };" });
const perfLabel = /<b>Active clients<\/b>/.test(H.src("perf.js", rev));
w.__T.run().then(d => {
  const got = { payersInPayments: truth, funnelBuyers: d.funnel[4][1], everPaid: d.paidEver, perfLabelActive: perfLabel };
  console.log(JSON.stringify(got));
  const bad = [got.funnelBuyers !== truth && "funnel Buyers", got.everPaid !== truth && "Ever paid", !perfLabel && "Performance label"].filter(Boolean);
  console.log(bad.length ? `RED: ${bad.join(", ")} off` : "GREEN"); process.exit(bad.length ? 1 : 0);
}, e => { console.log("RED (error)", e && e.stack); process.exit(1); });
