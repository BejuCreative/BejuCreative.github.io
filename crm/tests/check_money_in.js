/* Fix 7 (12-06 audit): Expenses "Money in" uses Vilnius months like the Dashboard.
   A payment at 23:59 UTC on the last day of a month belongs to the next month (Vilnius = UTC+2).
   RED when Money in for the month leaves out a payment the Dashboard counts in it.
   node crm/tests/check_money_in.js <fixtureDir> [gitRev]   (uses payments.json from the fixture; the Stripe sheet buckets by UTC) */
"use strict";
const fs = require("fs"), path = require("path"), H = require("./harness"), [dir, rev] = process.argv.slice(2);
const w = H.boot(dir, { "side.js": H.src("side.js", rev) }, { "side.js": "globalThis.__T.boardModel = boardModel;" });
const pays = JSON.parse(fs.readFileSync(path.join(dir, "payments.json"), "utf8"));
const FX = 0.9154, MO = "2026-12";
/* the Stripe snapshot's month income in EUR, bucketed by UTC day (as finance_snapshot 'stripe' has it): built from the same payments */
const utcEur = pays.filter(p => !p.refunded && String(p.paid_at).slice(0, 7) === MO).reduce((a, p) => a + +p.amount * FX, 0);
const E = { d: { subs: [] }, F: null, t: "2026-12-06", months: [MO], ym: MO, tools: [], rows: [], fx: FX, ST: { fx_usd_eur: FX, months: { [MO]: { income: utcEur, fees: 0 } } } };
const B = w.__T.boardModel({ pays, status: [], entries: [] }, E, MO);
const wantEur = B.usdIn * FX;
console.log(JSON.stringify({ month: MO, dashboardUsd: B.usdIn, utcSheetEur: +utcEur.toFixed(2), moneyInEur: +B.inEur.toFixed(2), wantEur: +wantEur.toFixed(2) }));
const ok = Math.abs(B.inEur - wantEur) < 0.01;
console.log(ok ? "GREEN" : `RED: Money in €${B.inEur.toFixed(2)} ≠ Vilnius month €${wantEur.toFixed(2)}`);
process.exit(ok ? 0 : 1);
