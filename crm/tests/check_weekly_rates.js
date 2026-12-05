/* Fix 11 (12-06 audit): Weekly analysis "Funnel leak finder" step % never passes 100%: each step counts a subset of the one before it.
   Also "Scopes sent" counts scope links we emailed (outbound threads), not only the 4-row scopes table.
   RED when any step % or 4-wk avg is over 100%, or no scope was counted in the 4 weeks before.
   node crm/tests/check_weekly_rates.js <fixtureDir> [gitRev] */
"use strict";
const H = require("./harness"), [dir, rev] = process.argv.slice(2);
const w = H.boot(dir, { "side.js": H.src("side.js", rev) }, { "side.js": "globalThis.__T.loadWeekly = loadWeekly;" });
w.__T.loadWeekly().then(r => {
  const W = r.W || r, FL = W.FL || [];
  FL.forEach(s => console.log(JSON.stringify({ step: s.label, now: s.now, pct: s.conv == null ? null : +s.conv.toFixed(1), avg4: s.avg == null ? null : +s.avg.toFixed(1) })));
  const over = FL.filter(s => (s.conv || 0) > 100 || (s.avg || 0) > 100).map(s => s.label), sc = FL.find(s => /^Scopes sent/.test(s.label));
  const bad = [...over.map(l => `${l} over 100%`), !(sc && sc.avg) && "no scopes in the 4-wk base"].filter(Boolean);
  console.log(bad.length ? `RED: ${bad.join("; ")}` : "GREEN"); process.exit(bad.length ? 1 : 0);
}, e => { console.log("RED (error)", e && e.stack); process.exit(1); });
