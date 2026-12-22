// 12-22 "Got a Short in the last 24 hours": who gets a WhatsApp button, the exact text, the number, and "Sent?". Run with node --test (jsdom).
const {test, after} = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {readFileSync} = require('node:fs');
const src = readFileSync('crm/fresh.js', 'utf8'), wins = [];
const load = (wa = true) => { const w = new JSDOM('<!doctype html><main id="m"></main>', {runScripts: 'outside-only', url: 'https://local.test/crm/'}).window; w.eval(src); wins.push(w); w.BEJU_FRESH._t.wa(wa); return w; };
after(() => wins.forEach(w => w.close()));
const ago = h => new Date(Date.now() - h * 36e5).toISOString();
const R = o => ({email: 'a@x.co', name: 'Dr. Ann Lee', form_name: 'Dr. Ann Lee', show: 'Show', owner: 'Simas', subs: 166000, sells: 'Courses', phone: '+44 7700 900123', wa_ok: true, delivered_at: ago(2), ...o});
test('the number is never guessed', () => {
  const {waNumber: n} = load().BEJU_FRESH._t;
  assert.deepEqual(['+44 7700 900123', '0044 7700 900123', '7700900123', '14155550123', '+1 415', 'not given', '+370612abc'].map(n), ['447700900123', '447700900123', '', '', '', '', '']);
  assert.deepEqual(['+44 (0)7700 900123', '+44 07700 900123', '+1 415 555 0123 ext 5', '+1 415 555 0123', '+39 06 6982 1234', '+370 612 34567', '+30 210 1234567', '+20 100 123 4567', '+1 415 555 01234', '+49 (0) 170 1234567'].map(n),
    ['', '', '', '14155550123', '390669821234', '37061234567', '302101234567', '201001234567', '', '']);
});
test('the text is the agreed one, with the founder who is signed in', () => {
  const {text} = load().BEJU_FRESH._t;
  assert.equal(text('Dr. Ann Lee', 'Benas'), "Hi Ann, it's Benas from BEJÚ Creative. Your Short is ready. Did you get a chance to watch it?");
  assert.equal(text('@x99', 'Simas'), "Hi, it's Simas from BEJÚ Creative. Your Short is ready. Did you get a chance to watch it?");
});
test('a show name never becomes a first name', () => {
  const {first} = load().BEJU_FRESH._t; assert.deepEqual(['The Growth Show', 'Mr and Mrs Smith', 'Ann Lee', "D'Arcy Bell", '', null].map(first), ['', '', 'Ann', "D'Arcy", '', '']);
});
test('no button for clients, holds, a no, a booked call, an answer, no tick or no country code', () => {
  const w = load(), m = w.document.getElementById('m'), html = (o, me = 'Simas') => { m.innerHTML = w.BEJU_FRESH.draw([R(o)], me); return m; };
  assert.ok(html({}).querySelector('[data-fr-wa]')); assert.match(m.textContent, /Said yes to WhatsApp/); assert.match(m.querySelector('[data-fr-wa]').href, /^https:\/\/wa\.me\/447700900123\?text=Hi%20Ann/);
  for (const [o, words] of [[{client: true}, /Client/], [{hold: true}, /On hold/], [{said_no: true}, /Said no/], [{call_at: ago(-3)}, /Call booked/], [{any_in: ago(1)}, /They wrote back: read it first/], [{own_form: false}, /Form came from another email/], [{answered_at: ago(1)}, /They answered by email/],
    [{wa_ok: null}, /No yes to WhatsApp: call instead/], [{phone: '7700900123'}, /No country code/]]) { assert.equal(html(o).querySelector('[data-fr-wa]'), null, JSON.stringify(o)); assert.match(m.textContent, words); }
  assert.equal(html({}, 'Someone').querySelector('[data-fr-wa]'), null);
  assert.equal(html({phone: null, wa_ok: null}).querySelector('.fsh-p'), null);
});
test('the show line does not repeat the name', () => {
  const w = load(), m = w.document.getElementById('m'); m.innerHTML = w.BEJU_FRESH.draw([R({name: 'Ann Lee', sells: null, show: 'Ann Lee (YouTube, cooking)', phone: null, wa_ok: null, answered_at: ago(1)})], 'Simas');
  assert.equal(m.querySelector('.fsh-m span').textContent, '166k subscribers · YouTube, cooking'); assert.equal(m.querySelector('.fsh-p'), null);
});
test('older than 24 hours is gone, data is escaped, nothing to show = no block, a failed read says so', () => {
  const F = load().BEJU_FRESH; assert.equal(F.draw([R({delivered_at: ago(24.1)})], 'Simas'), ''); assert.equal(F.draw([], 'Simas'), ''); assert.match(F.draw(null, 'Simas'), /could not be read/);
  assert.doesNotMatch(F.draw([R({name: '<img src=x>', show: '<b>', sells: '<b>', owner: '<i>', phone: '+44<b>7700900123'})], 'Simas'), /<img|<i>|<b>7700/);
});
test('"Sent?" comes after the tap, No writes nothing, Yes writes once', async () => {
  const w = load(), m = w.document.getElementById('m'), rows = [], said = []; let fail = true;
  w.BEJU_CRM_API = {toast: s => said.push(s), sb: () => ({rpc: async (f, a) => { rows.push([f, a]); return {data: {at: new Date().toISOString(), by: 'Benas'}, error: fail ? {code: 'x'} : null}; }})};
  m.innerHTML = w.BEJU_FRESH.draw([R({})], 'Benas'); const wait = ms => new Promise(r => setTimeout(r, ms)), tap = async () => { m.querySelector('[data-fr-wa]').click(); await wait(450); };
  assert.equal(m.querySelector('[data-fr-yes]'), null); await tap(); assert.equal(rows.length, 0); m.querySelector('[data-fr-no]').click(); assert.equal(rows.length, 0); assert.ok(m.querySelector('[data-fr-wa]'));
  await tap(); m.querySelector('[data-fr-yes]').click(); await wait(10); assert.ok(m.querySelector('[data-fr-yes]')); assert.match(said[0], /Not saved/);
  fail = false; m.querySelector('[data-fr-yes]').click(); await wait(10);
  assert.equal(rows.length, 2); assert.equal(rows[1][0], 'crm_short_wa_sent'); assert.equal(rows[1][1].p_email, 'a@x.co'); assert.match(m.textContent, /WhatsApp sent .* by Benas/);
});
test('WhatsApp is off by default: no button, no WhatsApp words, the number is a call link', () => {
  assert.match(src, /let WA = false;/);
  const w = load(false), m = w.document.getElementById('m');
  for (const o of [{}, {wa_ok: null}, {phone: '7700900123'}, {wa_ok: false}]) { m.innerHTML = w.BEJU_FRESH.draw([R(o)], 'Simas'); assert.doesNotMatch(m.innerHTML, /whatsapp|wa\.me/i, JSON.stringify(o)); assert.match(m.querySelector('.fsh-p a').href, /^tel:/); }
  m.innerHTML = w.BEJU_FRESH.draw([R({hold: true})], 'Simas'); assert.match(m.textContent, /On hold/);
});
test('a form from another email is always a warning, also without WhatsApp', () => {
  const w = load(false), m = w.document.getElementById('m'); for (const o of [{}, {answered_at: ago(1), any_in: ago(1), waiting: true}, {any_in: ago(1)}, {client: true}, {call_at: ago(-3)}]) { m.innerHTML = w.BEJU_FRESH.draw([R({own_form: false, ...o})], 'Simas'); assert.equal(m.textContent.split("check it's them first").length, 2, JSON.stringify(o)); }
  m.innerHTML = w.BEJU_FRESH.draw([R({own_form: false, phone: null, answered_at: ago(1)})], 'Simas'); assert.doesNotMatch(m.textContent, /another email/);
});
test('on hold or said no never counts as waiting; the dialed number has no extension and no (0)', () => {
  const w = load(false), m = w.document.getElementById('m');
  for (const o of [{hold: true}, {said_no: true}]) { m.innerHTML = w.BEJU_FRESH.draw([R({waiting: true, answered_at: ago(1), any_in: ago(1), ...o})], 'Simas'); assert.doesNotMatch(m.textContent, /waiting for us/i); }
  m.innerHTML = w.BEJU_FRESH.draw([R({waiting: true, answered_at: ago(1), any_in: ago(1)})], 'Simas'); assert.match(m.textContent, /1 wrote back, 1 is waiting for us/); assert.match(m.textContent, /Waiting for usWrote 60 min ago|Waiting for usWrote 1 h ago/); assert.match(m.textContent, /Sent \d+ (h|min) ago/);
  m.innerHTML = w.BEJU_FRESH.draw([R({answered_at: ago(2), any_in: ago(2), replied: true})], 'Simas'); assert.match(m.textContent, /We replied/); assert.doesNotMatch(m.textContent, /Wrote \d/);
  m.innerHTML = w.BEJU_FRESH.draw([R({answered_at: ago(2), any_in: ago(2), replied: false})], 'Simas'); assert.match(m.textContent, /Wrote back/);   // closed by hand: we did not write
  const {dial} = w.BEJU_FRESH._t; assert.deepEqual(['+1 415 555 0123 ext 5', '+44 (0)7700 900123', '07700 900123'].map(dial), ['+14155550123', '+447700900123', '07700900123']);
});
