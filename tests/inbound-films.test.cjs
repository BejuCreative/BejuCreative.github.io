/* Inbound page, table "Per video": whose film is it, and who counts as an email. Made-up people only. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '../crm', f), 'utf8');
const crm = read('crm.js'), rule = crm.slice(crm.indexOf('const isTestLead'), crm.indexOf('async function all('));   // the CRM's real rule for our own tests
const NOW = Date.now(), iso = days => new Date(NOW - days * 864e5).toISOString();   // one clock for the whole file: "same time" stays the same time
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
test('our own tests stay out of the lists below too; ?test=1 shows them; the tag test-contact is a test', () => {
  const soon = new Date(Date.now() + 2 * 864e5), p2 = x => String(x).padStart(2, '0'), start = `${p2(soon.getMonth() + 1)}-${p2(soon.getDate())}-${soon.getFullYear()} 05:00 PM`;
  const hot = { 'bj-hot': 1 }, mk = (email, name, tags = {}) => person({}, { ...hot, ...tags }, { email, name });
  const rows = [mk('real@x.example', 'Real Lead'), mk('bejusipe+a@gmail.com', 'Plus Address'), mk('b@x.example', 'HQTest 4'), mk('c@x.example', 'Tagged Contact', { 'test-contact': 1 }),
    person({ booking_start_local: start }, { 'bj-booked': 1 }, { email: 'bejusipe+call@gmail.com', name: 'Test Call' }), person({}, { 'bj-noshow': 1, 'bj-bad-email': 1, 'bj-reengage': 1 }, { email: 'bejusipe+no@gmail.com', name: 'Test Noshow' })];
  const names = ['Plus Address', 'HQTest 4', 'Tagged Contact', 'Test Call', 'Test Noshow'], h = page(rows), all = page(rows, '?p=inbound&w=all&test=1');
  assert.ok(h.includes('Real Lead') && h.includes(' 1 funnel contacts shown')); for (const n of names) assert.ok(!h.includes(n), n);
  for (const n of ['Real Lead', ...names]) assert.ok(all.includes(n), n); assert.ok(all.includes(' 6 funnel contacts shown'));
});
test('a held time (bejusipe+hold-…) shows as "Held" in Upcoming calls and counts nowhere; a cancelled or past one is gone', () => {
  const p2 = x => String(x).padStart(2, '0'), at = days => { const d = new Date(Date.now() + days * 864e5); return `${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${d.getFullYear()} 05:00 PM`; };
  const T = { ...AUDIT, ...GUIDE, 'bj-booked': 1, 'bj-hot': 1, 'bj-noshow': 1, 'bj-reengage': 1, paid: 1, 'bj-dm-sent': 1 };
  const hold = (name, days, status) => person({ booking_start_local: at(days), video_id: 'V019', ...(status ? { booking_status: status } : {}) }, T, { email: `bejusipe+hold-${name}@gmail.com`, name: 'HOLD ' + name });
  const rows = [hold('madeup', 3, 'booked'), hold('gone', 3, 'cancelled'), hold('past', -3), person({ booking_start_local: at(2), booking_status: 'booked' }, { 'bj-booked': 1 }, { name: 'Real Call' }), person({ booking_start_local: at(2) }, { 'bj-booked': 1 }, { name: 'Our Test', email: 'bejusipe+x@gmail.com' })];
  for (const s of ['?p=inbound&w=all', '?p=inbound&w=all&test=1']) { const h = page(rows, s), t = s.includes('test=1'), up = h.slice(h.indexOf('<h2>Upcoming calls'), h.indexOf('</section>', h.indexOf('<h2>Upcoming calls')));
    assert.match(up, /HOLD madeup[\s\S]*?05:00 PM<\/b> · Held</); assert.equal((h.match(/HOLD madeup/g) || []).length, 1); assert.equal((h.match(/· Held</g) || []).length, 1);
    assert.ok(!h.includes('HOLD gone') && !h.includes('HOLD past')); assert.equal(up.includes('Our Test'), t); assert.ok(up.includes(`<span class="ibd-n">${t ? 2 : 1}</span>`));
    assert.deepEqual(card(rows, s), { 'DM sent': 0, 'Email captured': 0, 'Nurture done': 0, 'Call booked': t ? 2 : 1, 'No-show': 0, Paid: 0 }); assert.deepEqual(table(rows, s), {}); assert.ok(h.includes(` ${t ? 2 : 1} funnel contacts shown`)); }
  assert.ok(!page([person({ booking_start_local: at(2) }, { 'bj-booked': 1 }, { name: 'Hold Holden', email: 'hold-me@x.example' })]).includes('· Held'));
});
/* "Gave their email, audit not finished" under Needs a human: { n, names, all } */
const HEAD = 'Gave their email, audit not finished';
function unfinished(rows, search) { const h = page(rows, search), i = h.indexOf('<h3>' + HEAD), sec = h.slice(i, h.indexOf('<h3>', i + 4));
  assert.ok(i > h.indexOf('<h2>Needs a human')); return { n: +/ibd-n">(\d+)</.exec(sec)[1], names: [...sec.matchAll(/<b>(.*?)<\/b>/g)].map(m => m[1]), human: +/Needs a human <span class="ibd-n">(\d+)</.exec(h)[1], sec }; }
const CHAT = { 'bj-dm-sent': 3, 'bj-kw-audit': 3, 'bj-email-consent': 3, 'bj-v-v019': 3 };   // what the Instagram chat leaves behind when somebody types an address for the audit

test('email given for the audit in the chat, nothing finished: listed after 24 hours, newest first, and counted', () => {
  const u = unfinished([person({}, CHAT, { name: 'Old' }), person({}, { ...CHAT, 'bj-email-consent': 1.1 }, { name: 'New' }), person({}, { ...CHAT, 'bj-email-consent': 0.9 }, { name: 'Too early' })]);
  assert.deepEqual([u.n, u.names, u.human], [2, ['New', 'Old'], 2]); assert.match(u.sec, /Email given \d+ \w+/); assert.ok(!u.sec.includes('Invalid'));
  assert.deepEqual(unfinished([]).names, []);
});
test('finished, stopped, on hold, a client, a dead address, a booked call, or no email: not in the list', () => {
  for (const t of ['magnet:audit', 'bj-dm-stop', 'bj-no-email', 'bj-hold', 'bj-bad-email', 'bj-booked', 'client', 'bj-client', 'paid', 'bj-paid', 'stripe-paid', 'client-somebody', 'internal-test', 'test-contact'])
    assert.equal(unfinished([person({}, { ...CHAT, [t]: 2 })]).n, 0, t);
  assert.equal(unfinished([person({}, CHAT, { email: '' })]).n, 0);
  assert.equal(unfinished([person({}, CHAT, { email: 'bejusipe+a1@gmail.com' })]).n, 0); assert.equal(unfinished([person({}, CHAT, { name: 'HQTest 9' })]).n, 0);
  assert.equal(unfinished([person({}, CHAT, { email: 'bejusipe+hold-ann@gmail.com' })]).n, 0);
  assert.equal(unfinished([person({}, CHAT, { email: 'bejusipe+a1@gmail.com' })], '?p=inbound&w=all&test=1').n, 1);
});
test('only a comment AUDIT, without an email in the chat: not in the list, also when the consent is from the guide or the playbook', () => {
  const no = [{ 'bj-dm-sent': 3, 'bj-kw-audit': 3 }, { 'bj-email-consent': 9, 'bj-optin': 9, 'bj-kw-engine': 9, 'bj-kw-audit': 3 }, { 'bj-email-consent': 9, playbook_2027: 9, 'bj-kw-audit': 3 }, { 'bj-kw-audit': 3 }, { 'bj-email-consent': 3, 'bj-dm-sent': 3 },
    { 'bj-kw-audit': 5, 'bj-email-consent': 3, 'bj-optin': 3 }, { 'bj-kw-audit': 5, 'bj-email-consent': 3, playbook_2027: 3 }, { 'bj-email-consent': 9, 'bj-kw-engine': 9 }, { 'bj-kw-audit': 5, 'bj-email-consent': 3, 'bj-optin': 6 }];
  for (const t of no) { const p = person({}, t); assert.equal(unfinished([p]).n, 0, JSON.stringify(t)); }
  assert.equal(unfinished([person({}, CHAT, { gone: { 'bj-optin': 1 } })]).n, 0);   // the guide tag was taken off since: its date isn't on the page, so it isn't sure
  const same = person({}, { ...CHAT }); same.tags.push('bj-optin'); same.tags_ever.push('bj-optin'); same.tag_at['bj-optin'] = same.tag_at['bj-email-consent']; assert.equal(unfinished([same]).n, 0);
});
test('the guide or another keyword came after the audit email: still in the list; the period above changes nothing', () => {
  for (const t of [{ 'bj-optin': 1, 'bj-kw-engine': 1 }, { playbook_2027: 1 }, { playbook_2027: 9 }]) assert.equal(unfinished([person({}, { ...CHAT, ...t })]).n, 1);
  assert.equal(unfinished([person({}, { 'bj-email-consent': 3, 'bj-kw-engine': 1 }, { gone: { 'bj-kw-audit': 3 } })]).n, 1);   // a new comment clears the old keyword
  for (const w of ['week', 'month', 'all']) assert.equal(unfinished([person({}, { ...CHAT, 'bj-email-consent': 50 })], '?p=inbound&w=' + w).n, 1);
});
test('dates that are estimates, missing or broken never break the page', () => {
  const est = person({}, CHAT); est.tag_at['bj-email-consent'] += '|est'; assert.equal(unfinished([est]).n, 1);
  for (const v of [undefined, '', 'soon']) { const p = person({}, CHAT); p.tag_at['bj-email-consent'] = v; assert.equal(unfinished([p]).n, 0); }
  const bare = person({}, CHAT); delete bare.tag_at; delete bare.tags_ever; assert.equal(unfinished([bare]).n, 0);
});
test('somebody in two lists of "Needs a human" counts once there', () => {
  const u = unfinished([person({}, { ...CHAT, 'bj-noshow': 1 })]); assert.deepEqual([u.n, u.human], [1, 1]);
});
test('a booked call without the tag bj-booked: the booking field keeps them out; a cancelled call does not', () => {
  const at = { booking_start_local: '12-28-2026 05:00 PM' }, n = (cf, t = {}) => unfinished([person(cf, { ...CHAT, ...t })]).n;
  assert.equal(n({ ...at, booking_status: 'booked' }, { 'bj-email-convo': 2 }), 0); assert.equal(n({ ...at, booking_status: ' Booked ' }), 0);
  for (const s of ['cancelled', 'noshow', '']) assert.equal(n({ ...at, booking_status: s }), 1, s);
  assert.equal(n(undefined), 1);
});
test('the border is 24 hours; a finished audit or a consent whose tag was taken off since stays out', () => {
  const h = x => unfinished([person({}, { ...CHAT, 'bj-email-consent': x / 24 })]).n;
  assert.deepEqual([h(22), h(23.95), h(24), h(24.05), h(25)], [0, 0, 1, 1, 1]);
  assert.equal(unfinished([person({}, CHAT, { gone: { 'magnet:audit': 1 } })]).n, 0);
  assert.equal(unfinished([person({}, { 'bj-dm-sent': 3, 'bj-kw-audit': 3 }, { gone: { 'bj-email-consent': 3 } })]).n, 0);
});
test('Upcoming calls stay in the order of their time with a held time between them; a hold counts in any spelling', () => {
  const p2 = x => String(x).padStart(2, '0'), at = days => { const d = new Date(NOW + days * 864e5); return `${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${d.getFullYear()} 05:00 PM`; };
  const h = page([person({ booking_start_local: at(5) }, { 'bj-booked': 1 }, { name: 'Third' }), person({ booking_start_local: at(3) }, {}, { name: 'Second', email: 'BEJUSIPE+Hold-madeup@Gmail.com' }), person({ booking_start_local: at(2) }, { 'bj-booked': 1 }, { name: 'First' })]);
  const up = h.slice(h.indexOf('<h2>Upcoming calls')); assert.ok(up.indexOf('First') < up.indexOf('Second') && up.indexOf('Second') < up.indexOf('Third')); assert.equal((h.match(/· Held</g) || []).length, 1);
});
