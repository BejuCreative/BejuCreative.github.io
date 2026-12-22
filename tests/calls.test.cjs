// 12-22 Calls page: who needs a result, one line per person, forms, and the exact Vilnius time. Run with node --test (jsdom).
const {test, after} = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {readFileSync} = require('node:fs');
const src = readFileSync('crm/calls.js', 'utf8'), wins = [];
const load = (html = '<main id="m"></main>') => { const w = new JSDOM('<!doctype html>' + html, {runScripts: 'outside-only', url: 'https://local.test/crm/'}).window; w.eval(src); wins.push(w); return w; };
after(() => wins.forEach(w => w.close()));
const ago = n => new Date(Date.now() - n * 864e5).toISOString();
const st = (email, state, days, o = {}) => { const r = {email, call_email: email, call_uid: 'u-' + email, call_name: '<b>' + email, state, start_at: ago(days), call_status: 'booked', ...o}, past = days > 0;
  return {last_uid: past ? r.call_uid : null, last_start: past ? r.start_at : null, last_end: past ? r.start_at : null, no_result: state === 'needs_result', result: ['thinking', 'no'].includes(state) ? state : null, ...r}; };
const D = () => ({maybes: [], over: [], states: [st('a@x.co', 'needs_result', 2), st('alias@y.co', 'needs_result', 2, {call_email: 'a@x.co', call_uid: 'u-a@x.co'}), st('b@x.co', 'needs_result', 60), st('c@x.co', 'needs_new_time', 3),
  st('d@x.co', 'booked', -1), st('e@x.co', 'booked', -2, {call_uid: 'agreed-1', call_status: 'agreed'}), st('f@x.co', 'client', 3), st('g@x.co', 'thinking', 3), st('h@x.co', 'paid', 3)],
  calls: [{uid: 'f1', email: null, status: 'held', start_at: ago(5)}, {uid: 'f2', email: null, status: 'held', start_at: ago(90)}]});
test('counts people once, and keeps clients, old calls and nameless recordings apart', () => {
  const L = load().BEJU_SIDE_PAGES.calls._t.lists(D());
  assert.deepEqual([L.need.map(r => r.email).join(), L.old.length, L.moved.length, L.next.map(r => r.email).join(), L.clients, L.noname], ['a@x.co', 1, 1, 'd@x.co,e@x.co', 1, 1]);
});
test('two calls: the first one still needs a result while the next is booked; a running call does not; written ones can be changed', () => {
  const w = load(), P = w.BEJU_SIDE_PAGES.calls, m = w.document.getElementById('m');
  const states = [st('two@x.co', 'booked', -1, {last_uid: 'first', last_start: ago(2), last_end: ago(2), no_result: true}), st('run@x.co', 'needs_result', 0.01, {last_end: ago(-0.01)}), st('no@x.co', 'no', 3, {result_by: '<i>Benas', result_note: '<i>x'})];
  const L = P._t.lists({states, calls: []}); assert.deepEqual([L.need.map(r => r.call_uid).join(), L.next.length, L.done.map(r => r.email).join()], ['first', 1, 'no@x.co']);
  m.innerHTML = P.view({states, calls: [], maybes: [], over: []}); assert.equal(m.querySelector('[data-uid="u-no@x.co"][aria-pressed=true]').dataset.crRes, 'no'); assert.equal(m.querySelector('i'), null);
});
test('the page escapes data, says the number, and only hand-added calls can be taken back', () => {
  const w = load(), m = w.document.getElementById('m'); m.innerHTML = w.BEJU_SIDE_PAGES.calls.view(D());
  assert.equal(m.querySelector('.clr-big').textContent, '1'); assert.match(m.textContent, /1 person had a call and has no result/);
  assert.equal(m.querySelectorAll('.clr-h b, .clr-n b').length, 0); assert.equal(m.querySelectorAll('[data-cr-off]').length, 2); assert.equal(m.querySelector('[style]'), null);
  assert.match(w.BEJU_SIDE_PAGES.calls.view({...D(), maybes: null}), /could not be read/);
});
test('Vilnius time is right in winter, in summer and on the day the clock changes', () => {
  const v = load().BEJU_SIDE_PAGES.calls._t.vil;
  assert.deepEqual([v('2026-12-30', '18:00'), v('2027-07-01', '18:00'), v('2027-03-28', '09:00')].map(x => x.toISOString()), ['2026-12-30T16:00:00.000Z', '2027-07-01T15:00:00.000Z', '2027-03-28T06:00:00.000Z']);
});
test('a result is saved once with the note and the date; a failed save keeps the form', async () => {
  const w = load(), el = w.document.getElementById('m'), calls = [], said = []; let fail = true;
  const A = {el, toast: s => said.push(s), all: async t => D()[t === 'call_states' ? 'states' : 'calls'], sb: () => ({rpc: async (f, a) => { if (f === 'call_maybes') return {data: []}; calls.push([f, a]); return fail ? {error: {message: 'x'}} : {data: {}}; },
    from: () => ({select: () => ({order: () => ({limit: async () => ({data: []})})})})})};
  w.BEJU_CRM_API = A; const P = w.BEJU_SIDE_PAGES.calls; el.innerHTML = P.view(await P.load(A)); P.wire(A); P.wire(A);
  el.querySelector('[data-cr-res=thinking]').click();
  const f = el.querySelector('[data-cr-save]'); assert.ok(f.matches('[data-keep]')); f.querySelector('[name=note]').value = 'after Christmas'; f.querySelector('[name=next]').value = '2026-12-30';
  const go = () => el.querySelector('[data-cr-save]').dispatchEvent(new w.Event('submit', {bubbles: true, cancelable: true})), wait = () => new Promise(r => setTimeout(r, 20));
  go(); go(); await wait(); assert.equal(calls.length, 1); assert.ok(el.querySelector('[data-cr-save]')); assert.match(said[0], /Not saved/);
  fail = false; go(); await wait();
  assert.equal(calls[1][0], 'call_result_set'); assert.deepEqual({...calls[1][1]}, {p_uid: 'u-a@x.co', p_result: 'thinking', p_note: 'after Christmas', p_next: '2026-12-30T14:00:00.000Z'});
  assert.equal(el.querySelector('[data-cr-save]'), null); assert.equal(said.at(-1), 'Saved');
});
