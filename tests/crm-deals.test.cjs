// BENAS 12-21: Deals page (crm/deals.js). Registers, renders every section from rows, flags the right problems,
// writes only planned touches (source 'deals'), and is wired into the menu + second sidebar. Run with node --test (jsdom).
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {readFileSync} = require('node:fs');
const SRC = readFileSync('crm/deals.js', 'utf8');

const now = Date.now(), d = n => new Date(now - n * 864e5).toISOString();
const ROWS = [
  {email: 'a@x.com', name: 'Ann', stage: 'replied', ord: 1, is_open: true, probability: 0.05, owner: 'Benas', owner_src: 'set', next_step: 'FU1', next_at: d(-1), late: false, no_next: false, gone_quiet: false, days_quiet: 1, max_quiet_days: 2, value_usd: 150, value_src: 'est', segment: 'Coaches', source_channel: 'cold_email', entered_at: d(3), reached_engaged: false, reached_proposal: false, paid_usd: 0},
  {email: 'b@x.com', name: 'Bob <script>', stage: 'proposal', ord: 3, is_open: true, probability: 0.25, owner: 'Simas', owner_src: 'inbox', next_step: null, next_at: null, late: false, no_next: true, gone_quiet: true, days_quiet: 9, max_quiet_days: 7, value_usd: 1000, value_src: 'quoted', monthly: true, segment: 'Pro sellers', source_channel: 'cold_email', entered_at: d(20), reached_engaged: true, reached_proposal: true, paid_usd: 0},
  {email: 'c@x.com', name: 'Cy', stage: 'engaged', ord: 2, is_open: true, probability: 0.15, owner: null, owner_src: null, next_step: 'Call', next_at: d(2), late: true, no_next: false, gone_quiet: false, days_quiet: 0, max_quiet_days: 3, value_usd: 150, value_src: 'est', segment: 'Inbound', source_channel: 'inbound', entered_at: d(5), reached_engaged: true, reached_proposal: false, paid_usd: 0, next_touch_id: 7},
  {email: 'w@x.com', name: 'Win', stage: 'won', ord: 5, is_open: false, probability: 1, owner: 'Benas', owner_src: 'set', segment: 'Coaches', source_channel: 'cold_email', entered_at: d(40), first_paid_at: d(10), reached_engaged: true, reached_proposal: true, paid_usd: 450, value_usd: 150, value_src: 'est'},
  {email: 'l@x.com', name: 'Lo', stage: 'lost', ord: 7, is_open: false, probability: 0, owner: 'Simas', owner_src: 'set', segment: 'Podcasters', source_channel: 'cold_email', entered_at: d(30), lost_reason: null, reached_engaged: true, reached_proposal: false, paid_usd: 0, value_usd: 150, value_src: 'est'},
  {email: 'z@x.com', name: 'Zed', stage: 'engaged', ord: 2, is_open: true, probability: 0.15, owner: 'Benas', owner_src: 'set', next_step: 'x', next_at: d(-3), segment: 'Coaches', source_channel: 'cold_email', entered_at: d(4), snoozed_until: d(-5), value_usd: 150, value_src: 'est', paid_usd: 0},
];
function load(url) {
  const w = new JSDOM('<!doctype html><div id="app"></div>', {runScripts: 'outside-only', url}).window;
  w.eval(SRC);
  const A = {esc: s => String(s ?? '').replace(/[&<>"'`]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;'}[c])),
    usd: n => '$' + Math.round(n), toast() {}, me: async () => ({who: 'Benas'})};
  return {w, P: w.BEJU_SIDE_PAGES.deals, A};
}

test('registers as a side page with load / view / wire', () => {
  const {w, P} = load('https://local.test/crm/?p=deals');
  try { assert.ok(P && P.title === 'Deals' && P.head && typeof P.load === 'function' && typeof P.view === 'function' && typeof P.wire === 'function'); }
  finally { w.close(); }
});

test('board: 4 open columns, snoozed hidden, problems flagged, names escaped', () => {
  const {w, P, A} = load('https://local.test/crm/?p=deals');
  try {
    const html = P.view({rows: ROWS, me: 'Benas'}, A);
    const doc = new JSDOM(html).window.document;
    assert.equal(doc.querySelectorAll('.dl-col').length, 4);
    const leads = [...doc.querySelectorAll('.dl-card [data-dl-lead]')].map(b => b.dataset.dlLead).sort();
    assert.deepEqual(leads, ['a@x.com', 'b@x.com', 'c@x.com'], 'open, not snoozed, not closed');
    assert.ok(!html.includes('<script>'), 'names are escaped');
    assert.match(doc.querySelector('[data-stage="proposal"] .dl-next').textContent, /No next step/);
    assert.match(doc.querySelector('[data-stage="engaged"] .dl-chip').textContent, /No owner/);
    assert.match(doc.querySelector('[data-stage="proposal"] .dl-chip').textContent, /Simas · auto/);
    assert.match(html, /1 snoozed deal hidden/);
    const h = Object.fromEntries([...doc.querySelectorAll('.dl-h')].map(a => [a.textContent.replace(/^\d+/, ''), +a.querySelector('b').textContent]));
    assert.equal(h['No owner'], 1); assert.equal(h['No next step'], 1); assert.equal(h['Next step late'], 1); assert.equal(h['Gone quiet'], 1); assert.equal(h['Lost, no reason'], 1);
  } finally { w.close(); }
});

test('owner filter, fix list and reports render', () => {
  let {w, P, A} = load('https://local.test/crm/?p=deals&o=Simas');
  try { const doc = new JSDOM(P.view({rows: ROWS}, A)).window.document;
    assert.deepEqual([...doc.querySelectorAll('.dl-card [data-dl-lead]')].map(b => b.dataset.dlLead), ['b@x.com']); } finally { w.close(); }
  ({w, P, A} = load('https://local.test/crm/?p=deals&s=fix&f=late'));
  try { const doc = new JSDOM(P.view({rows: ROWS}, A)).window.document;
    assert.deepEqual([...doc.querySelectorAll('.dl-rows [data-dl-lead]')].map(b => b.dataset.dlLead), ['c@x.com']); } finally { w.close(); }
  ({w, P, A} = load('https://local.test/crm/?p=deals&s=reports&w=all'));
  try { const html = P.view({rows: ROWS}, A), doc = new JSDOM(html).window.document;
    assert.equal(doc.querySelectorAll('.dl-t').length, 4);
    const cold = [...doc.querySelectorAll('.dl-t')[0].querySelectorAll('tr')].find(tr => /Cold email/.test(tr.textContent));
    const td = [...cold.querySelectorAll('td')].map(x => x.textContent);
    assert.equal(td[1], '5'); assert.equal(td[4], '1'); assert.equal(td[5], '50%'); assert.equal(td[6], '$450');   // won 1 of closed 2 (won + lost)
    assert.match(html, /no reason given/);
  } finally { w.close(); }
});

test('12-22: quotes and estimates never add up to one number', () => {
  const {w, P, A} = load('https://local.test/crm/?p=deals');
  const row = (email, value_usd, value_src, monthly, value_known) => ({email, name: email, stage: 'proposal', ord: 3, is_open: true, probability: 0.5, owner: 'Benas', owner_src: 'set', next_step: 'x', next_at: d(-1), value_usd, value_src, monthly, value_known});
  try {
    const doc = new JSDOM(P.view({rows: [row('q', 1000, 'quoted', true, true), row('e', 150, 'est', false, false), row('x', 2000, 'est', true, true)]}, A)).window.document;
    const v = Object.fromEntries([...doc.querySelectorAll('.dl-card')].map(c => [c.querySelector('b').textContent, c.querySelector('.dl-v').innerHTML]));
    assert.match(v.q, /class="dl-quo">\$1000 \/ month quoted</); assert.match(v.e, /class="dl-est"[^>]*>est\. \$150</); assert.match(v.x, /class="dl-est"[^>]*>\$2000 \/ month expected</);
    const head = doc.querySelector('[data-stage="proposal"] header small').textContent, k = doc.querySelector('.dl-kpis').textContent;
    assert.match(head, /\$1000 quoted · est\. \$2150/); assert.match(k, /\$1000 quoted · est\. \$2150 not quoted/); assert.match(k, /\$500.*est\. \$1075 not quoted/);
    assert.ok(!/3150|1575/.test(doc.body.textContent), 'no mixed total');
  } finally { w.close(); }
});

test('12-22: a won client with several emails is one, each payment counts once, an open deal stays', () => {
  const {w, P} = load('https://local.test/crm/?p=deals');
  const row = (email, stage, o = {}) => ({email, stage, is_open: stage !== 'won' && stage !== 'lost', paid_usd: 300, value_usd: 150, value_src: 'est', entered_at: d(9), first_paid_at: d(8), ...o});
  try {
    const R = [row('pay@x.com', 'won', {value_usd: 300, value_src: 'quoted'}), row('Lead@x.com', 'won', {next_step: 'Report', owner: 'Benas', entered_at: d(20)}), row('third@x.com', 'engaged', {name: 'Upgrade'}), row('solo@y.com', 'won', {paid_usd: 0}), row('lost@z.com', 'lost')];
    const C = [{id: 'c1', name: 'Ann', emails: ['pay@x.com', 'lead@x.com', 'third@x.com']}], M = [{client_id: 'c1', amount: 100}, {client_id: 'c1', amount: 50}, {client_id: 'c1', amount: 70, refunded: true}, {client_id: 'c1', amount: 70, voided_at: d(0)}];
    const O = P._t.onePer(R, C, M), won = O.filter(r => r.stage === 'won'), a = won.find(r => r.emails);
    assert.equal(O.length, 4); assert.equal(won.length, 2); assert.equal(a.paid_usd, 150); assert.equal(a.email, 'Lead@x.com'); assert.equal(a.next_step, 'Report'); assert.equal(a.name, 'Ann'); assert.equal(a.value_usd, 300);
    assert.equal(a.entered_at, R[1].entered_at); assert.deepEqual([...a.emails].sort(), ['lead@x.com', 'pay@x.com', 'third@x.com']);
    assert.equal(O.filter(r => r.is_open).length, 1); assert.equal(P._t.onePer(R, null, M).length, 5);
    const X = [row('pay@x.com', 'won', {next_step: 'Go', source_channel: 'unknown', segment: 'Unknown', paid_usd: 150}), row('lead@x.com', 'won', {owner: 'Simas', owner_src: 'set', source_channel: 'cold_email', segment: 'Coaches', paid_usd: 170})];
    const b = P._t.onePer(X, C, null)[0]; assert.equal(P._t.onePer(X, C, null).length, 1); assert.equal(b.paid_usd, 170); assert.equal(b.next_step, 'Go'); assert.equal(b.owner, 'Simas'); assert.equal(b.source_channel, 'cold_email'); assert.equal(b.segment, 'Coaches');
    assert.equal(P._t.onePer(X, C, [{client_id: 'c1', amount: 90, currency: 'eur'}, {client_id: 'c1', amount: 20, currency: 'usd'}])[0].paid_usd, 20);
    assert.equal(P._t.onePer(X, C, [{client_id: 'c1', amount: 90, currency: 'eur'}])[0].paid_usd, 0);   // read, but nothing counts
    assert.equal(P._t.onePer([{...X[0], owner: 'Benas', owner_src: 'inbox'}, X[1]], C, null)[0].owner, 'Simas');   // a set owner beats an auto one
    const E = P._t.onePer(X, [...C, {id: 'c2', name: 'Bo', emails: []}, {id: 'c3', name: 'Free', emails: []}], [{client_id: 'c1', amount: 90}, {client_id: 'c2', amount: 50, email: 'Pay@x.com', paid_at: d(5)}]);   // Ann paid for Bo
    assert.equal(E.length, 2); assert.deepEqual([E[1].name, E[1].paid_usd, E[1].email, E[0].paid_usd], ['Bo', 50, 'pay@x.com', 90]);
    assert.equal(P._t.onePer([row('new@q.com', 'won')], [{id: 'c2', name: 'Bo', emails: []}], [{client_id: 'c2', amount: 50, email: 'new@q.com'}]).length, 1);   // the payer's row already counts it
    const T = P._t.onePer([row('pay@x.com', 'won'), row('new@q.com', 'won', {paid_usd: 50})], [...C, {id: 'c2', name: 'Bo', emails: []}], [{client_id: 'c1', amount: 90}, {client_id: 'c2', amount: 30, email: 'pay@x.com'}, {client_id: 'c2', amount: 50, email: 'new@q.com'}]);
    assert.equal(T.reduce((n, r) => n + r.paid_usd, 0), 170);
    const B2 = P._t.onePer([row('pay@x.com', 'won'), row('bo@b.com', 'won'), row('new@q.com', 'won', {paid_usd: 50})], [...C, {id: 'c2', name: 'Bo', emails: ['bo@b.com']}], [{client_id: 'c1', amount: 90}, {client_id: 'c2', amount: 30, email: 'bo@b.com'}, {client_id: 'c2', amount: 50, email: 'new@q.com'}]);
    assert.equal(B2.reduce((n, r) => n + r.paid_usd, 0), 170);
  } finally { w.close(); }
});

test('issues + Vilnius dates', () => {
  const {w, P} = load('https://local.test/crm/?p=deals');
  try {
    const {issues, vAt, vKey} = P._t;
    assert.deepEqual([...issues({is_open: true, owner: null, no_next: true, late: false, gone_quiet: true, value_src: 'est'})], ['no_owner', 'no_next', 'quiet', 'est']);
    assert.deepEqual([...issues({stage: 'lost', is_open: false, lost_reason: null})], ['lost_why']);
    assert.equal(vKey(vAt('2026-12-22', 9)), '2026-12-22 09:00');   // winter UTC+2
    assert.equal(vKey(vAt('2026-07-01', 9)), '2026-07-01 09:00');   // summer UTC+3
  } finally { w.close(); }
});

test('writes only planned touches from this page; never sends or touches campaigns', () => {
  const writes = [...SRC.matchAll(/from\("([a-z_]+)"\)\.(insert|update|upsert|delete)\(/g)].map(m => m[1] + '.' + m[2]);
  assert.deepEqual([...new Set(writes)].sort(), ['touches.insert', 'touches.update']);
  assert.doesNotMatch(SRC, /\.delete\(\)|\.rpc\(|instantly|send_reply|functions\.invoke/i);
  assert.match(SRC, /source: "deals"/);
  // founders may update only these touches columns (crm_touch2.sql + crm_callnotes1.sql)
  const OK = ['status', 'scheduled_at', 'summary', 'next_step', 'next_at', 'takeaways', 'recording_url'];
  for (const m of SRC.matchAll(/from\("touches"\)\.update\(\{([^}]*)\}/g)) for (const k of m[1].split(',').map(x => x.split(':')[0].trim())) assert.ok(OK.includes(k), 'ungranted column ' + k);
  // the new step is inserted before older ones are canceled
  assert.ok(SRC.indexOf('.insert({ lead_email') < SRC.indexOf('update({ status: "canceled" })'));
});

test('menu entry, in-page sections and script order', () => {
  const html = readFileSync('crm/index.html', 'utf8'), doc = new JSDOM(html).window.document;
  assert.ok(doc.querySelector('#snav a[data-nav="deals"]'), 'menu entry');
  const s = [...doc.querySelectorAll('script[src]')].map(x => x.getAttribute('src').split('?')[0]);
  assert.ok(s.indexOf('deals.js') > -1 && s.indexOf('deals.js') < s.indexOf('side.js'), 'deals.js before side.js');
  assert.ok(doc.querySelector('link[href^="deals.css"]'));
  const {w, P, A} = load('https://local.test/crm/?p=deals&s=fix&f=late&o=Benas');
  try { const d2 = new JSDOM(P.view({rows: ROWS}, A)).window.document, segs = [...d2.querySelectorAll('.dl-bar .dl-segs')[0].querySelectorAll('a')];
    assert.deepEqual(segs.map(a => a.textContent), ['Board', 'Fix list', 'Reports']);
    assert.equal(segs[0].dataset.hbX, 'o=Benas', 'Board keeps the owner, drops the fix filter');
    assert.equal(segs[2].dataset.hbX, 's=reports&o=Benas'); } finally { w.close(); }
});
