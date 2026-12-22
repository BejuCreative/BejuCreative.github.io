/* 12-22: the short build state beside "videos left" (metrics.js buildState). No state must never read "Build now". */
const test = require("node:test"), assert = require("node:assert");
const { buildState } = require("../crm/metrics.js");
const row = (s, x = {}) => ({ status: "open", bought: 15, left_to_deliver: 5, build_state: s, build_state_on: "2026-12-20", build_state_src: "Their email, 20 Dec", ...x });
test("a set state shows its words, date and source", () => {
  assert.deepEqual(buildState([row("client_hold")]), { key: "client_hold", txt: "Client asked to hold", tone: "risk", on: "20 Dec", src: "Their email, 20 Dec" });
  assert.equal(buildState([row("build_now")]).txt, "Build now");
});
test("no state, no date, no source, unknown word or unread rows = check emails first", () => {
  for (const r of [[row(null)], [row("build_now", { build_state_on: null })], [row("build_now", { build_state_src: "" })], [row("build_now", { build_state_on: "infinity" })], [row("build_now", { build_state_src: "\t" })], [row("toString")], [], null]) assert.equal(buildState(r).txt, "Check emails first");
});
test("several open orders: the careful one wins, finished ones do not count", () => {
  assert.equal(buildState([row("build_now"), row("founder_hold")]).txt, "Founder hold");
  assert.equal(buildState([row("build_now"), row(null)]).txt, "Check emails first");
  assert.equal(buildState([row("build_now"), row(null, { left_to_deliver: 0 }), row(null, { status: "complete" })]).txt, "Build now");
  assert.equal(buildState([row("build_now"), row(null, { bought: null, left_to_deliver: 0 })]).txt, "Check emails first");   // unknown size
  assert.equal(buildState([row("build_now", { status: "paused" })]).txt, "Check emails first");
  assert.equal(buildState([row("on_request", { status: "paused" })]).txt, "On request only");
});
