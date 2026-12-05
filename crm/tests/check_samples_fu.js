/* Fix 12 (12-06 audit): Samples tab.
   (a) a sent sample's "Next" is the follow-up rule: day 2 / 5 / 10 / 18 after delivery, not the sheet's old next_action;
   (b) "samples sent, all time" = every lead with a delivered sample, the Dashboard funnel's count.
   RED when a sent card shows a next step due before day 2 after its delivery, or the two delivered counts differ.
   node crm/tests/check_samples_fu.js <fixtureDir> [gitRev]   (pipeline.json from a dump) */
"use strict";
const fs = require("fs"), path = require("path"), H = require("./harness"), [dir, rev] = process.argv.slice(2);
const pipeline = JSON.parse(fs.readFileSync(path.join(dir, "pipeline.json"), "utf8"));
const w = H.boot(dir, { "samples.js": H.src("samples.js", rev) }, { "samples.js": "globalThis.__T.model = model; globalThis.__T.bodyHTML = bodyHTML; globalThis.__T.statusLine = statusLine;" });
w.BEJU_CRM_SAMPLES = { raw: { pipeline, briefs: [], drafts: [], desk: [], sync: [] }, ownerOfInbox: () => "", liveAt: 0 };
const m = w.__T.model(), now = Date.now(), bad = [];
const dash = pipeline.filter(p => p.delivered_at).length;
m.cards.filter(c => c.col === "sent").forEach(c => {
  const html = w.__T.bodyHTML(c, now) + w.__T.statusLine(c), d = +new Date(c.p.delivered_at);
  const next = (/<b>Next<\/b> ([^<]*)/.exec(html) || [])[1] || "";
  const na = +new Date(c.p.next_action_at || 0);
  const ruleOk = !next || (/^Follow-up \d/.test(next));
  if (!ruleOk && na && na < d + 2 * 864e5) bad.push({ status: c.s, next: next.slice(0, 30), hoursAfterDelivery: +((na - d) / 36e5).toFixed(1) });
});
console.log(JSON.stringify({ sentCards: m.cards.filter(c => c.col === "sent").length, staleNext: bad.length, sample: bad.slice(0, 3), samplesTab: m.tiles.sent, dashboard: dash }));
const red = [bad.length && `${bad.length} sent cards show a next step due before day 2`, m.tiles.sent !== dash && `delivered ${m.tiles.sent} vs ${dash}`].filter(Boolean);
console.log(red.length ? `RED: ${red.join("; ")}` : "GREEN"); process.exit(red.length ? 1 : 0);
