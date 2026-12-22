/* 12-22 Control Room (?p=ai, crm/aiwork.js room()): replay of 12-21, when the Mac died and nothing on the page said so. Made-up names. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
const win = {}; new Function("window", "setInterval", fs.readFileSync(path.join(__dirname, "../crm/aiwork.js"), "utf8"))(win, undefined);
const room = win.BEJU_SIDE_PAGES.ai.room, now = Date.parse("2026-12-21T21:00:00Z"), at = m => new Date(now - m * 6e4).toISOString();
const good = () => ({ alerts: [], launchd: [{ label: "com.beju.a", running: false, last_exit: 0, seen_at: at(5) }, { label: "com.beju.line", running: true, last_exit: 1, seen_at: at(5) }],
  hb: ["watch_replies", "watch_claude_sync", "forms_responses"].map(n => ({ name: "hb:simas:" + n, ran_at: at(3) })), agents: [{ id: "simas:room", title: "feed", state: "working", updated_at: at(4) }, { id: "simas:ctab:1", title: "Business manager", state: "working", since: at(9), detail: { lane: "hub" }, updated_at: at(4) },
    { id: "simas:usage:a", title: "Claude plan: a", progress: 12, since: at(60), detail: { read_at: at(60) }, updated_at: at(4) },
    { id: "simas:mac", title: "This Mac", state: "working", detail: { load: 6, cores: 10, mem_free: 58, disk_gb: 120 }, updated_at: at(4) }], waiting: [], oblig: [], jobs: [], jobsAt: at(10), at: at(0) });
const run = f => { const x = good(); f(x); return Object.fromEntries(room(x, now).map(b => [b.key, b])); };
const reds = b => Object.values(b).filter(x => x.red).map(x => x.key);
test("a healthy day: six blocks, none red", () => { const b = run(() => {}); assert.equal(Object.keys(b).length, 6); assert.deepEqual(reds(b), []); });
test("a watcher silent for 31 min is red", () => { const b = run(x => { x.hb[0].ran_at = at(31); }); assert.deepEqual(reds(b), ["alarms"]); assert.match(b.alarms.rows[0].t, /watch replies/); });
test("plan usage at 86% is red", () => assert.deepEqual(reds(run(x => { x.agents[2].progress = 86; })), ["usage"]));
test("a usage reading from yesterday is red", () => assert.deepEqual(reds(run(x => { x.agents[2].detail.read_at = at(1500); })), ["usage"]));
test("a job that exits with 78 is red", () => { const b = run(x => { x.launchd[0].last_exit = 78; }); assert.deepEqual(reds(b), ["alarms"]); assert.match(b.alarms.rows[0].s, /78/); });
test("two Hub tabs are red", () => { const b = run(x => { x.agents.push({ ...x.agents[1], id: "simas:ctab:2" }); }); assert.deepEqual(reds(b), ["tabs"]); });
test("no job report for 41 min is red", () => { const b = run(x => { x.launchd.forEach(r => { r.seen_at = at(41); }); }); assert.deepEqual(reds(b), ["alarms"]); assert.match(b.alarms.rows[0].t, /stopped reporting/); });
test("a dead Mac: tabs, usage and deadlines go red by age", () => assert.deepEqual(reds(run(x => { x.agents.forEach(r => { r.updated_at = at(90); }); x.jobsAt = at(90); })), ["tabs", "usage", "mac", "dead"]));
test("a read that fails is red, never 'all good'", () => assert.deepEqual(reds(run(x => { x.alerts = null; x.agents = null; x.waiting = null; })), ["alarms", "needs", "tabs", "usage", "mac"]));
test("failed or missing sources are red, never healthy", () => {
  assert.deepEqual(reds(run(x => { x.hb = []; x.jobsOk = false; })), ["alarms", "mac", "dead"]);
  assert.deepEqual(reds(run(x => { x.hb[0].ok = false; })), ["alarms"]);
  assert.deepEqual(reds(run(x => { x.hb.splice(0, 1); })), ["alarms"]);
  assert.deepEqual(reds(run(x => { x.miss = ["hand-offs"]; })), ["needs"]);
  assert.deepEqual(reds(run(x => { x.agents[0].state = "error"; x.agents[0].step = "tabs: FileNotFoundError"; x.agents.splice(1, 1); })), ["tabs"]);
  assert.deepEqual(reds(run(x => { x.oblig = null; })), ["dead"]);
  assert.deepEqual(reds(run(x => { x.agents = []; })), ["tabs", "usage", "mac"]);
});
test("late work is grouped and red; an old approval is red", () => {
  const b = run(x => { x.oblig = [1, 2, 3].map(i => ({ status: "open", kind: "video", title: "Video " + i, due_at: at(60 * i), clients: { name: "Ann" } })); x.waiting = [{ t: "A", s: "", at: at(2000) }]; });
  assert.deepEqual(reds(b), ["needs", "dead"]); assert.equal(b.dead.rows.length, 1); assert.match(b.dead.rows[0].t, /3 videos late/);
});
test("an unloaded job is shown, a one-off job is not", () => {
  const b = run(x => { x.launchd.push({ label: "com.beju.gone", seen_at: at(120) }, { label: "com.beju.fix_once1500", seen_at: at(120) }); });
  assert.equal(b.alarms.rows.length, 1); assert.equal(b.alarms.red, false);
});
test("plan usage: 70% and a reading over 3 h old are orange, not red", () => {
  for (const f of [x => { x.agents[2].progress = 72; }, x => { x.agents[2].detail.read_at = at(200); }]) { const b = run(f); assert.deepEqual(reds(b), []); assert.equal(b.usage.rows[0].lv, "o"); }
});
test("this Mac: low memory, a full disk or a missing number are red; only live video jobs count", () => {
  for (const d of [{ mem_free: 12 }, { disk_gb: 6 }, { mem_free: null }, { load: 45 }]) assert.deepEqual(reds(run(x => { Object.assign(x.agents[3].detail, d); })), ["mac"]);
  const b = run(x => { x.jobs = [{ lane: "video", status: "running", title: "A", seen_at: at(5) }, { lane: "video", status: "running", title: "old", seen_at: at(900) }, { lane: "video", status: "queued", title: "Q", seen_at: at(5) }]; });
  assert.equal(b.mac.rows[3].t, "Videos in work: 1");
});
