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
