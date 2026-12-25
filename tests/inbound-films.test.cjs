/* Inbound page, table "Per video": whose film is it, and who counts as an email. Made-up people only. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '../crm', f), 'utf8');
const crm = read('crm.js'), rule = crm.slice(crm.indexOf('const isTestLead'), crm.indexOf('async function all('));   // the CRM's real rule for our own tests
const iso = days => new Date(Date.now() - days * 864e5).toISOString();
let n = 0;
/* tags = {tag: days ago}; gone = tags seen earlier and taken off since */
const person = (cf, tags, more = {}) => { const { gone = {}, ...rest } = more, at = Object.fromEntries(Object.entries(tags).map(([t, d]) => [t, iso(d)])), old = Object.fromEntries(Object.entries(gone).map(([t, d]) => [t, iso(d)])), ever = { ...at, ...old };
  return { id: 'c' + ++n, name: 'Lead ' + n, email: `lead${n}@x.example`, link: '#', cf, tags: Object.keys(tags), tag_at: at, tags_ever: Object.keys(ever).sort(), ever_at: Object.fromEntries(Object.entries(ever).filter(([t]) => t.startsWith('bj-v-'))), ...rest }; };
function page(rows, search = '?p=inbound&w=all', withRule = true) {
  const ctx = { window: {}, location: { search }, URLSearchParams, Intl, Date, console };
  vm.createContext(ctx);
  if (withRule) vm.runInContext(rule, ctx);
  vm.runInContext(read('inbound.js'), ctx);
  return ctx.window.BEJU_SIDE_PAGES.inbound.view({ data: { rows } }, { esc: String, usd: String });
}
function table(...a) {
  const html = page(...a), sec = html.slice(html.indexOf('<h2>Per video</h2>'), html.indexOf('</section>', html.indexOf('<h2>Per video</h2>')));
  return Object.fromEntries([...sec.matchAll(/<tr><td><b>(.*?)<\/b><\/td><td>(.*?)<\/td><td>(\d+)<\/td><td>(\d+)<\/td><td>(\d+)<\/td><\/tr>/g)].map(m => [m[1], { kw: m[2], emails: +m[3], calls: +m[4], paid: +m[5] }]));
}
/* the Funnel card: { 'Email captured': 3, … } */
const card = (...a) => Object.fromEntries([...page(...a).matchAll(/<li><span>(.*?)<\/span><b>(\d+)<\/b>/g)].map(m => [m[1], +m[2]]));
const AUDIT = { 'bj-kw-audit': 1, 'magnet:audit': 1 }, GUIDE = { 'bj-kw-engine': 1, 'bj-optin': 1 };

test('an audit sign-up counts under the film in its field, without any film tag', () => {
  assert.deepEqual(table([person({ video_id: 'V019' }, AUDIT)]), { V019: { kw: 'AUDIT', emails: 1, calls: 0, paid: 0 } });
});
test('order: first_video_id, then video_id, then the tag', () => {
  const t = { ...GUIDE, 'bj-v-v001': 5 };
  assert.deepEqual(Object.keys(table([person({ first_video_id: 'V005', video_id: 'V006' }, t)])), ['V005']);
  assert.deepEqual(Object.keys(table([person({ first_video_id: '', video_id: 'V006' }, t)])), ['V006']);
  assert.deepEqual(Object.keys(table([person({}, t)])), ['V001']);
  assert.deepEqual(Object.keys(table([person(undefined, t)])), ['V001']);
});
test('an old bj-v-v001 tag never wins over the field, whenever it came', () => {
  for (const day of [30, 1, 0]) assert.deepEqual(table([person({ video_id: 'V019' }, { ...AUDIT, 'bj-v-v001': day })]), { V019: { kw: 'AUDIT', emails: 1, calls: 0, paid: 0 } });
});
test('the tag of the same film, put on after the sign-up, does not lose the sign-up', () => {
  assert.equal(table([person({ video_id: 'V001' }, { 'bj-kw-audit': 4, 'magnet:audit': 4, 'bj-v-v001': 1 })]).V001.emails, 1);
});
test('one person with guide and audit counts once; two people count twice', () => {
  const both = () => person({ first_video_id: 'V005' }, { ...AUDIT, ...GUIDE });
  assert.equal(table([both()]).V005.emails, 1);
  assert.equal(table([both(), both()]).V005.emails, 2);
});
test('guide in an earlier period and audit this week: counted once, at the first one', () => {
  const p = person({ first_video_id: 'V005' }, { 'bj-kw-engine': 60, 'bj-optin': 60, 'magnet:audit': 0 });
  assert.equal(table([p]).V005.emails, 1); assert.equal(table([p], '?p=inbound&w=week').V005.emails, 0);
  assert.equal(table([person({ video_id: 'V005' }, { 'bj-kw-audit': 0, 'magnet:audit': 0 })], '?p=inbound&w=week').V005.emails, 1);
});
test('calls and payments follow the person, but nothing from before the film', () => {
  assert.deepEqual(table([person({ video_id: 'V019' }, { 'bj-kw-audit': 5, 'magnet:audit': 5, 'bj-booked': 3, 'stripe-paid': 2 })]).V019, { kw: 'AUDIT', emails: 1, calls: 1, paid: 1 });
  assert.deepEqual(table([person({ video_id: 'V019' }, { 'bj-kw-audit': 5, 'magnet:audit': 5, 'bj-booked': 40, 'stripe-paid': 39 })]).V019, { kw: 'AUDIT', emails: 1, calls: 0, paid: 0 });
  assert.equal(table([person({}, { 'bj-v-v002': 5, 'bj-optin': 9 })]).V002.emails, 0);   // tag only: as before
});
test('two film tags and no field: the earlier one, also when it was taken off since', () => {
  assert.deepEqual(Object.keys(table([person({}, { ...GUIDE, 'bj-v-v002': 2 }, { gone: { 'bj-v-v003': 6 } })])), ['V003']);
});
test('our own test sign-ups stay out; ?test=1 shows them', () => {
  const rows = [person({ video_id: 'V019' }, AUDIT), person({ video_id: 'V019' }, AUDIT, { email: 'bejusipe+made-up@gmail.com' }), person({ video_id: 'V020' }, AUDIT, { name: 'HQTest 3' }), person({ video_id: 'V019' }, { ...AUDIT, 'internal-test': 1 })];
  const t = table(rows); assert.deepEqual(Object.keys(t), ['V019']); assert.equal(t.V019.emails, 1);
  const all = table(rows, '?p=inbound&w=all&test=1'); assert.equal(all.V019.emails, 3); assert.equal(all.V020.emails, 1);
  assert.equal(table(rows, undefined, false).V019.emails, 2);   // crm.js not there: the page still draws
});
test('a field that is no film code is no film; small letters and spaces are fine', () => {
  assert.deepEqual(table([person({ video_id: 'dQw4w9WgXcQ' }, AUDIT)]), {});
  assert.deepEqual(Object.keys(table([person({ first_video_id: 'dQw4w9WgXcQ', video_id: ' v019 ' }, AUDIT)])), ['V019']);
  assert.deepEqual(table([]), {});
});
test('Funnel card: guide or audit is one email per person, in the period of the first one', () => {
  const rows = [person({}, AUDIT), person({}, GUIDE), person({}, { ...AUDIT, ...GUIDE }), person({}, { 'bj-dm-sent': 1 })];
  assert.equal(card(rows)['Email captured'], 3); assert.equal(card(rows)['DM sent'], 1);
  const early = person({}, { 'bj-optin': 60, 'magnet:audit': 0 });
  assert.equal(card([early])['Email captured'], 1); assert.equal(card([early], '?p=inbound&w=week')['Email captured'], 0);
});
test('Funnel card: our own tests stay out of every step; ?test=1 shows them', () => {
  const rows = [person({}, AUDIT), person({}, { ...AUDIT, 'bj-booked': 0, 'bj-dm-sent': 1 }, { email: 'bejusipe+made-up@gmail.com' }), person({}, { ...GUIDE, 'internal-test': 1 })];
  const a = card(rows); assert.deepEqual([a['DM sent'], a['Email captured'], a['Call booked']], [0, 1, 0]);
  const b = card(rows, '?p=inbound&w=all&test=1'); assert.deepEqual([b['DM sent'], b['Email captured'], b['Call booked']], [1, 3, 1]);
});
test('card and table agree for the same people, in every period; only people without a film make the card higher', () => {
  const days = [0, 1, 3, 9, 20, 45], rows = [];
  for (const d of days) for (const e of days) rows.push(person({ first_video_id: 'V005' }, { 'bj-optin': d, 'magnet:audit': e, 'bj-v-v001': e }), person({ video_id: 'V019' }, { 'bj-kw-audit': d, 'magnet:audit': d }), person({}, { 'bj-v-v006': d, 'bj-optin': d }));
  for (const w of ['week', 'month', 'all']) { const s = '?p=inbound&w=' + w, sum = r => Object.values(table(r, s)).reduce((a, x) => a + x.emails, 0);
    assert.equal(sum(rows), card(rows, s)['Email captured']);
    const none = [person({}, { 'bj-kw-audit': 0, 'magnet:audit': 0 })]; assert.equal(card(rows.concat(none), s)['Email captured'], sum(rows.concat(none)) + 1); }
});
test('an audit sign-up without any bj- tag counts in both places; a client with neither stays out', () => {
  const rows = [person({ video_id: 'V019' }, { audit: 0, 'magnet:audit': 0, 'tier:hot': 0 }), person({ video_id: 'V020' }, { client: 0 })];
  assert.deepEqual(table(rows), { V019: { kw: '—', emails: 1, calls: 0, paid: 0 } }); assert.equal(card(rows)['Email captured'], 1);
});
test('a filled field that is no film code: the tag does not step in; the other field still can', () => {
  const t = { ...AUDIT, 'bj-v-v001': 1 };
  assert.deepEqual(table([person({ video_id: 'dQw4w9WgXcQ' }, t)]), {});
  assert.deepEqual(Object.keys(table([person({ first_video_id: 'dQw4w9WgXcQ', video_id: 'V019' }, t)])), ['V019']);
  assert.deepEqual(Object.keys(table([person({ video_id: '  ' }, t)])), ['V001']);
});
test('the table never shows more emails than the card: guide long ago, then a film tag and an audit today', () => {
  const p = person({}, { 'bj-optin': 60, 'bj-v-v002': 0, 'magnet:audit': 0 });
  for (const w of ['week', 'month', 'all']) assert.ok(table([p], '?p=inbound&w=' + w).V002.emails <= card([p], '?p=inbound&w=' + w)['Email captured']);
});
test('random people: the sum of the table is never above the card, in any period', () => {
  let z = 7; const R = k => (z = (z * 16807) % 2147483647) % k;
  for (let i = 0; i < 150; i++) { const rows = [...Array(12)].map(() => { const t = {}; for (const k of ['bj-optin', 'magnet:audit', 'bj-kw-audit', 'bj-v-v001', 'bj-v-v002', 'bj-dm-sent']) if (R(2)) t[k] = R(70);
      return person([{}, { video_id: 'V005' }, { first_video_id: 'V006', video_id: 'V005' }, { video_id: 'junk' }][R(4)], t); });
    for (const w of ['week', 'month', 'all']) { const s = '?p=inbound&w=' + w; assert.ok(Object.values(table(rows, s)).reduce((a, x) => a + x.emails, 0) <= card(rows, s)['Email captured']); } }
});
