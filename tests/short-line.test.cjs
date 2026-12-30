// Free Short, after the button: one line for everybody (manager + HQ, 30 December). A stranger who types in somebody's address must not see that we know it.
const test = require('node:test'), assert = require('node:assert/strict'), { readFileSync } = require('node:fs'), { join } = require('node:path');
const s = readFileSync(join(__dirname, '../sample/index.html'), 'utf8');
const fn = s.slice(s.indexOf('  function doneScreen('), s.indexOf('  // ---------- the one-screen form'));
const shown = s.slice(s.indexOf('  function showSent('), s.indexOf('  const readNotes ='));

function done(a, MODE = 'inbound') {
  const els = {}, $ = k => els[k] = els[k] || { textContent: '', innerHTML: '', classList: { remove() {} }, addEventListener() {} };
  new Function('$', 'MODE', 'cap1', 'esc', 'CAL', 'T', 'aid', fn + '\nreturn doneScreen;')($, MODE, x => x && x[0].toUpperCase() + x.slice(1), x => String(x).replace(/</g, '&lt;'), 'https://cal.test/x', () => {}, () => ({}))(a);
  return els['#h-done'].textContent + ' ' + els['#doneLede'].innerHTML;
}
test('the same words, whatever the tier, the size of the channel or the way they came', () => {
  const want = "Thank you, Anna. Your request is in, and you'll hear from us at <b>anna@coach.com</b>.";
  for (const m of ['inbound', 'audit', 'cold']) for (const x of [{}, { review: true }, { tier: 'hot' }]) assert.equal(done({ name: 'anna Lee', email: 'anna@coach.com', ...x }, m), want);
  assert.equal(done({ name: '', email: 'a@b.co' }), "Thank you. Your request is in, and you'll hear from us at <b>a@b.co</b>.");
});
test('ordered before ("again"): the same questions below the line as for everybody; only our own silent server ("form") hides them', () => {
  const hidden = how => {
    const S = { order: { how } }, els = {}, el = () => ({ append() {}, after() {}, before() {}, setAttribute() {}, focus() {}, classList: { remove() {} } }), $ = k => els[k] = els[k] || el();
    const f = new Function('S', '$', '$$', 'AFTER', 'doneScreen', 'document', 'window', 'show', 'flow', `let submitted, cur; $("#pbLink").parentElement = {}; ${shown}; return showSent;`);
    f(S, $, () => [], [], () => {}, { documentElement: { classList: { add() {} } } }, { scrollTo() {} }, () => {}, () => ['style'])({}); return [els['#after'].hidden, S.order.how];
  };
  assert.deepEqual([hidden(''), hidden('again'), hidden('form')], [[false, ''], [false, ''], [true, 'form']]);
});
test('no old promise is left after the button', () => {
  const after = s.slice(s.indexOf('data-s="done"'));
  assert.doesNotMatch(after, /already with us|making your Short now|lands in your inbox|as soon as it's ready|looks at every request|answers by email|Christmas/);
});
