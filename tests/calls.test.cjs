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
/* the calls card on the To-dos board */
const CARDS = () => [{call_uid: 'u1', lead_email: 'a@x.co', name: '<i>Ann', start_at: ago(3), what: 'call', founder: 'Benas'}, {call_uid: 'u2', lead_email: 'b@x.co', name: 'Bob', start_at: ago(2), what: 'cancelled', founder: 'Both'}, {call_uid: 'u3', lead_email: 'c@x.co', name: 'Cy', start_at: ago(1), what: 'call', founder: 'Simas'}];
const board = async (rows, rpc = async () => ({data: {}})) => {
  const w = load('<div id="b"></div>'), K = w.BEJU_CALL_CARD, said = [], db = {rows}, el = w.document.getElementById('b'); let done = 0;
  const sb = () => ({from: () => ({select: () => ({limit: async () => db.rows ? {data: db.rows} : {error: {message: 'x'}}})}), rpc});
  await K.load(sb()); const draw = () => { el.innerHTML = K.html('Benas') + K.html('Simas'); }; draw(); K.wire(el, {sb, toast: s => said.push(s), done: () => done++}); K.wire(el, {sb, toast: s => said.push(s), done: () => done++});
  return {w, K, el, said, db, draw, done: () => done, one: f => el.querySelector(`[data-ck=${f}]`)};
};
test('calls card: one per founder, a call nobody owns is on both, one line open, data escaped, no card without calls', async () => {
  const x = await board(CARDS()), n = f => [...x.one(f).querySelectorAll('[data-ck-open]')].map(b => b.dataset.ckOpen).join();
  assert.deepEqual([n('Benas'), n('Simas')], ['u1,u2', 'u2,u3']); assert.equal(x.el.querySelector('i'), null); assert.equal(x.el.querySelector('[style]'), null); assert.match(x.one('Benas').textContent, /How did these 2 calls go\?.*cancelled/s);
  assert.deepEqual([...x.one('Benas').querySelectorAll('[data-ck-res]')].map(b => b.dataset.ckRes), ['wants_plan', 'thinking', 'no', 'missed', 'new_time', 'not_sales']);
  x.one('Benas').querySelector('[data-ck-open=u2]').click(); assert.equal(x.one('Benas').querySelector('[aria-expanded=true]').dataset.ckOpen, 'u2'); assert.equal(x.one('Simas').querySelectorAll('[aria-expanded=true]').length, 1);
  assert.equal((await board([])).el.innerHTML, ''); assert.match((await board(null)).el.textContent, /could not be read/); assert.equal((await board([])).K.has('Simas'), false);
});
test('calls card: an answer is saved once, a failed save keeps the note, and the last answer closes the card on both boards', async () => {
  const calls = []; let fail = true, x;
  x = await board([CARDS()[1]], async (f, a) => { calls.push([f, {...a}]); if (fail) return {error: {message: 'x'}}; x.db.rows = []; return {data: {}}; });
  const wait = () => new Promise(r => setTimeout(r, 20)), go = () => x.el.querySelector('[data-ck-save]').dispatchEvent(new x.w.Event('submit', {bubbles: true, cancelable: true}));
  x.one('Benas').querySelector('[data-ck-res=new_time]').click(); assert.equal(x.el.querySelectorAll('[data-ck-save]').length, 1); assert.equal(x.K.typing(), true);
  const note = x.el.querySelector('[name=note]'); note.value = 'after "New Year"'; note.dispatchEvent(new x.w.Event('input', {bubbles: true})); x.draw(); assert.equal(x.el.querySelector('[name=note]').value, 'after "New Year"');
  x.one('Benas').querySelector('[data-ck-open=u2]').click(); assert.equal(x.el.querySelector('[name=note]').value, 'after "New Year"');
  x.el.querySelector('[name=next]').value = '2026-12-30'; go(); go(); await wait(); assert.equal(calls.length, 1); assert.match(x.said[0], /Not saved/); assert.ok(x.el.querySelector('[data-ck-save]'));
  fail = false; go(); await wait(); assert.deepEqual(calls[1], ['call_card_answer', {p_uid: 'u2', p_result: 'new_time', p_note: 'after "New Year"', p_next: '2026-12-30T14:00:00.000Z'}]);
  assert.equal(x.el.innerHTML, ''); assert.match(x.said.at(-1), /Every call has an answer/); assert.equal(x.K.typing(), false); assert.ok(x.done() > 0);
});
test('calls card: an answer the other founder already gave is not overwritten, and the card is read again', async () => {
  let x; x = await board([CARDS()[1]], async () => { x.db.rows = []; return {error: {code: 'P0409', message: 'already answered'}}; });
  x.one('Simas').querySelector('[data-ck-res=missed]').click(); x.el.querySelector('[data-ck-save]').dispatchEvent(new x.w.Event('submit', {bubbles: true, cancelable: true})); await new Promise(r => setTimeout(r, 20));
  assert.match(x.said[0], /already has an answer/); assert.equal(x.el.innerHTML, ''); assert.equal(x.K.typing(), false);
});
