// 12-22 calendar: a moved or ticked to-do writes the right row, Undo writes back from the saved state, an older page read never shows the old day. node --test (jsdom).
const {test, after} = require('node:test');
const WINS = []; after(() => WINS.forEach(w => w.close()));   // its clocks would keep the run open
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {readFileSync} = require('node:fs');
const src = readFileSync('crm/calendar.js', 'utf8'), tick = () => new Promise(r => setTimeout(r, 5));
const row = o => ({id: 7, title: 'Pay <b>bill</b>', detail: null, owner: 'Simas', status: 'todo', due_at: '2026-12-23T21:30:00+00:00', source: 'manual', source_ref: null, done_at: null, ...o});
function open(tasks, url = 'v=week&d=2026-12-22') {
  const w = new JSDOM('<!doctype html><div id="spage"></div>', {runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://local.test/crm/?p=calendar&' + url}).window;
  WINS.push(w); w.matchMedia = () => ({matches: false, addEventListener() {}}); w.CSS = {escape: s => String(s).replace(/["\\|:]/g, '\\$&')};
  w.calls = []; w.toasts = []; w.BEJU_CRM_TODOS = {set: async (t, p) => { w.calls.push([{...t}, {...p}]); if (w.fail) throw new Error('x'); }};
  w.eval(src); const P = w.BEJU_SIDE_PAGES.calendar, el = w.document.getElementById('spage'), A = {el, toast: t => w.toasts.push(t), me: async () => null};
  w.show = d => { el.innerHTML = P.view({S: {}, calls: [], sched: [], fathomUrl: {}, from: Date.now(), at: Date.now(), ...d}); P.wire(A); };
  w.show({tasks}); w.$ = q => w.document.querySelector(q); w.on = d => (w.$(`.gc-adc[data-slot="${d}"]`) || {}).textContent || '';
  return w;
}
const move = (w, d) => { w.$('[data-ev="task:7"]').click(); w.$('#gc-pop [data-moveto]').value = d; w.$('#gc-pop [data-movego]').click(); };

test('move keeps the time of day, Undo writes from the saved state, text is escaped', async () => {
  const w = open([row()]); assert.match(w.on('2026-12-23'), /Pay/); assert.doesNotMatch(w.document.body.innerHTML, /<b>bill|style="[^-"]/);
  move(w, '2026-12-25'); await tick();
  assert.equal(w.calls.length, 1); assert.deepEqual(w.calls[0][1], {due: '2026-12-25', dueAt: '2026-12-25T21:30:00.000Z'}); assert.match(w.on('2026-12-25'), /Pay/); assert.equal(w.on('2026-12-23'), '');
  w.show({tasks: [row()], from: Date.now() - 5000}); assert.match(w.on('2026-12-25'), /Pay/);   // a read that began before the save
  w.$('#gc-snack button').click(); await tick();
  assert.equal(w.calls.length, 2); assert.equal(w.calls[1][0].due_at, '2026-12-25T21:30:00.000Z'); assert.equal(w.calls[1][1].dueAt, '2026-12-23T21:30:00+00:00'); assert.match(w.on('2026-12-23'), /Pay/);
});
test('tick, then an older read, then Undo: the undo starts from "done"', async () => {
  const w = open([row({status: 'waiting'})]); w.$('[data-ev="task:7"]').click(); w.$('#gc-pop [data-tick]').click(); await tick();
  assert.deepEqual(w.calls[0][1], {st: 'done'}); w.show({tasks: [row({status: 'waiting'})], from: Date.now() - 5000}); w.$('#gc-snack button').click(); await tick();
  assert.equal(w.calls[1][0].status, 'done'); assert.deepEqual(w.calls[1][1], {st: 'waiting'});
});
test('a failed save puts the to-do back and offers no Undo; a "Check:" card has no tick', async () => {
  const w = open([row()]); w.fail = true; move(w, '2026-12-25'); await tick();
  assert.match(w.on('2026-12-23'), /Pay/); assert.equal(w.toasts.length, 1); assert.equal(w.$('#gc-snack button'), null);
  const c = open([row({title: 'Check: new page'})]); c.$('[data-ev="task:7"]').click(); assert.equal(c.$('#gc-pop [data-tick]'), null); assert.ok(c.$('#gc-pop [data-move]'));
});
test('clock change: 23:30 stays 23:30 on 28 March 2027; typing a date alone saves nothing', async () => {
  const w = open([row()]); w.$('[data-ev="task:7"]').click(); const i = w.$('#gc-pop [data-moveto]'); i.value = '2027-03-28'; i.dispatchEvent(new w.Event('change', {bubbles: true})); await tick(); assert.equal(w.calls.length, 0);
  w.$('#gc-pop [data-movego]').click(); await tick(); assert.equal(w.calls[0][1].dueAt, '2027-03-28T20:30:00.000Z');
});
test('calls that could not be read are never "no calls"', () => { const w = open([]); assert.match(w.$('.gc-next').textContent, /No calls booked ahead/); w.show({tasks: [], callsErr: true}); assert.match(w.$('.gc-next').textContent, /could not be read/); });
test('every view and old link draws', () => { for (const [u, q] of [['v=day', '.gc-n1'], ['v=list', '.gc-n7'], ['v=month&d=2027-02-10', '.gc-month'], ['v=year', '.gc-year'], ['v=agenda', '.gc-agenda'], ['s=due', '.gc-n7']]) assert.ok(open([row()], u).$(q), u); });
