/* Fix 13 (12-06 audit, optional): the client-health strip says when the next check runs (launchd com.beju.clienthealth, daily 09:00 Vilnius).
   RED when the strip shows "checked N h ago" with no "next check 09:00". node crm/tests/check_health_next.js [gitRev] */
"use strict";
const H = require("./harness"), [rev] = process.argv.slice(2);
const w = H.boot(__dirname, { "health.js": H.src("health.js", rev) });
let html = "";
const el = { querySelector: s => (s === ".sp-h" ? { insertAdjacentHTML: (_, h) => { html = h; } } : null), insertAdjacentHTML: (_, h) => { html = h; } };
const sb = { from: () => ({ select: () => Promise.resolve({ data: [{ name: "A", status: "🟢", data: {}, checked_at: new Date(Date.now() - 9 * 36e5).toISOString() }], error: null }) }) };
w.BEJU_HEALTH_STRIP(el, sb).then(() => {
  const at = (/<span class="ch-at">([^<]*)<\/span>/.exec(html) || [])[1] || "";
  console.log(JSON.stringify({ label: at }));
  const ok = /next check 09:00/.test(at);
  console.log(ok ? "GREEN" : "RED: no next-check time"); process.exit(ok ? 0 : 1);
});
