// 12-22 "Where the money comes from": totals, first/repeat split, honest unknowns, no fake per-1,000 number. Run with node --test (jsdom).
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {readFileSync} = require('node:fs');
const src = readFileSync('crm/moneyfrom.js', 'utf8');
const load = () => { const w = new JSDOM('<!doctype html>', {runScripts: 'outside-only', url: 'https://local.test/crm/'}).window; w.eval(src); return w; };
const step = (o, d) => Object.fromEntries(['source','campaign','lead_list','arm','page','video'].map(k => [k, k in o ? o[k] : d]));
const payer = (id, person, camp, first, rep, vals, stats) => ({client_id: id, person_id: person, name: id, campaign_id: camp, first_amount: first, repeat_total: rep, total: first + rep, payments: rep ? 2 : 1,
  first_paid_at: '2026-12-01T10:00:00Z', vals: step(vals, 'Not recorded'), stats: step(stats, 'unknown'), steps: [{step: 'source', value: '<b>x</b>', at: null, status: 'unknown', proof: 'Nothing in our records'}]});
const d = {
  paths: [payer('a', 'a', 'c1', 100, 50, {source: 'Cold email', campaign: 'One', arm: 'COLD_TEXT_1119 B · COLD_SUBJECT_1119 ts'}, {source: 'proven', campaign: 'proven', arm: 'proven'}),
    payer('a2', 'a', 'c1', 100, 50, {source: 'Cold email', campaign: 'One'}, {source: 'proven', campaign: 'proven'}),   // second client row of the same person
    payer('b', 'b', null, 30, 0, {}, {})],
  camps: [{campaign_id: 'c1', name: 'One', new_contacted: 1000}, {campaign_id: 'c2', name: 'Two', new_contacted: 500}, {campaign_id: 'c3', name: 'Tiny', new_contacted: 5}],
  arms: [['COLD_TEXT_1119', 'A', 300], ['COLD_TEXT_1119', 'B', 200], ['COLD_SUBJECT_1119', 'ts', 400], ['COLD_SUBJECT_1128', 'ts', 60]].map(([experiment, arm, emailed]) => ({experiment, arm, emailed, first_at: '2026-11-19T20:00:00Z', complete: experiment !== 'COLD_TEXT_1119'}))};

test('one person counts once, money splits into first and repeat, per 1,000 is right', () => {
  const T = load().BEJU_SIDE_PAGES.moneyfrom._t.tables(d);
  assert.equal(T.R.length, 2);
  for (const k of ['campaign', 'source', 'video', 'page', 'lead_list']) assert.equal(T[k].reduce((a, g) => a + g.tot, 0), 180, k);
  const one = T.campaign.find(g => g.k === 'c1');
  assert.deepEqual([one.n, one.first, one.rep, one.leads, one.per], [1, 100, 50, 1000, 150]);
  assert.equal(T.campaign.find(g => g.k === 'c2').per, 0);
  assert.ok(!T.campaign.some(g => g.k === 'c3'));
  assert.equal(T.campaign.at(-1).status, 'unknown');
  const arm = k => { const g = T.arm.find(x => x.k === k); return [g.n, g.tot, g.leads, g.per]; };
  assert.deepEqual(arm('COLD_TEXT_1119 B'), [1, 150, 200, null]);
  assert.deepEqual(arm('COLD_SUBJECT_1119 ts'), [1, 150, 400, 375]);
  assert.deepEqual(arm('COLD_TEXT_1119 A'), [0, 0, 300, null]);       // the losing group shows; incomplete records = no per-1,000 number
  assert.deepEqual(arm('COLD_SUBJECT_1128 ts'), [0, 0, 60, null]);    // the two subject rounds stay apart; under 100 leads = no number
  assert.equal(T.arm.find(g => g.k === 'COLD_TEXT_1119 B').label, 'Email text test, 19 November: text B');
  assert.equal(T.arm.find(g => g.k === 'none').per, null);
});
test('path escapes data, names a repeat payment, never writes', () => {
  const w = load(), h = w.BEJU_SIDE_PAGES.moneyfrom._t.pathHtml(d.paths[0], {at: '2026-12-05T10:00:00Z', usd: 50});
  assert.match(h, /Repeat payment/); assert.doesNotMatch(h, /<b>x<\/b>/); assert.match(h, /Unknown/);
  assert.match(w.BEJU_SIDE_PAGES.moneyfrom._t.pathHtml(d.paths[0], {at: '2026-12-01T10:00:00+00:00', usd: 100}), /First payment/);
  assert.doesNotMatch(src, /\.(insert|update|upsert|delete|rpc)\((?!d\.)/);
});

test('period: first and repeat money stay right, both client rows of one person count once', () => {
  const t = load().BEJU_SIDE_PAGES.moneyfrom._t, now = Date.now(), ago = n => new Date(now - n * 864e5).toISOString();
  const paths = d.paths.map(p => ({...p, first_paid_at: p.person_id === 'a' ? ago(50) : ago(10)}));
  const pays = [{id: 1, client_id: 'a', amount: 100, paid_at: ago(50)}, {id: 2, client_id: 'a2', amount: 50, paid_at: ago(5)}, {id: 3, client_id: 'b', amount: 30, paid_at: ago(10)}, {id: 4, client_id: 'b', amount: 999, paid_at: ago(1), refunded: true}];
  t.S.range = '30'; const T = t.tables({...d, paths: t.scoped({...d, paths, pays})});
  assert.deepEqual(Array.from(T.R, r => [r.person_id, r.first_amount, r.repeat_total]), [['a', 0, 50], ['b', 30, 0]]);
  t.S.range = 'all'; assert.equal(t.scoped({...d, paths, pays}), paths);
});
test('flow: names are escaped, every band and node carries the right money', () => {
  const t = load().BEJU_SIDE_PAGES.moneyfrom._t, R = t.tables(d).R.map(r => ({...r, name: '<i>' + r.name}));
  for (const w of [1040, 340]) { const h = t.flow(R, w); assert.doesNotMatch(h, /<i>|NaN|style=/); assert.match(h, /\$150/); assert.match(h, /Not known/); }
  assert.match(t.answer(R), /83% of the money/);
  assert.doesNotMatch(t.answer(R), /No campaign|Not known/);          // unknown money is never named as the winner
  t.S.range = '30'; assert.match(t.answer(R), /of the money in this period/); t.S.range = 'all';
});

test('test results: not-marked replies and unfinished windows are said, a dash where no question was asked, names escaped', () => {
  const t = load().BEJU_SIDE_PAGES.moneyfrom._t, x = {experiment: 'COLD_IDEAS_1228_R1', name: null, leads: 300, emailed: 300, done: 100, wants_it: 9, real_answer: null, wants_short: 9, buying_step: 2, paid: 1, replies: 12, unmarked: 0, full_at: '2027-01-18T10:00:00Z'};
  const h = t.results([{...x, arm: 'B', name: '<i>slides', unmarked: 3}, {...x, arm: 'A'}, {...x, experiment: 'COLD_IDEAS_1228_R2', arm: 'A', emailed: 0}]);
  assert.match(h, /Ideas test, round 1</); assert.doesNotMatch(h, /round 2/); assert.match(h, /200 of 600 leads/); assert.match(h, /18 Jan 2027/); assert.match(h, /3 replies are not marked yet/);
  assert.match(h, /B: &lt;i&gt;slides/); assert.doesNotMatch(h, /<i>|NaN|undefined|style=/); assert.match(h, /—/); assert.ok(h.indexOf('<td>A') < h.indexOf('<td>B'));
  const many = t.results([2, 10, 9].map(r => ({...x, arm: 'A', experiment: `COLD_IDEAS_1228_R${r}`}))); assert.deepEqual([...many.matchAll(/round (\d+)/g)].map(m => +m[1]), [10, 9, 2]);
  assert.match(t.results([{...x, arm: 'A', done: 300}]), /All 300 emailed leads/); assert.equal(t.results([]), ''); assert.equal(t.results(undefined), '');
});
