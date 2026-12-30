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
  for (const m of ['inbound', 'audit']) for (const x of [{}, { review: true }, { tier: 'hot' }]) assert.equal(done({ name: 'anna Lee', email: 'anna@coach.com', ...x }, m), want);
  assert.equal(done({ name: '', email: 'a@b.co' }), "Thank you. Your request is in, and you'll hear from us at <b>a@b.co</b>.");
});
test('from a cold email link: the strong words, the same for new, hold, stop, client and ordered before; no inbox, no time', async () => {
  const say = {}, submit = s.slice(s.indexOf('  async function submit()'), s.indexOf('  // The same words for everybody.')), send = s.slice(s.indexOf('  async function sendOrder('), s.indexOf('  async function submit()'));
  // what sample-order answers in cold mode today: a new person, hold, stop and client the same; who ordered before today gets `dup`; the short form's words, in case it ever sends them here
  const answers = { new: { ok: true, tier: 'cold', review: false }, hold: { ok: true, tier: 'cold', review: false }, stop: { ok: true, tier: 'cold', review: false }, client: { ok: true, tier: 'cold', review: false }, before: { ok: true, dup: true }, before2: { ok: true, dup: true, case: 'again' } };
  for (const [k, answer] of Object.entries(answers)) { const seen = [], btn = {}, $ = q => q === '#website_url' ? { value: '' } : /err/.test(q) ? { set textContent(v) { if (v) seen.push(v); } } : btn;
    await new Function('$', 'S', 'doneScreen', 'payload', 'timeout', 'fetch', 'post', 'navigator', 'INTAKE', 'ORDER_FN', 'FORM', 'TEST', 'T', 'aid', 'store', 'save', 'show', 'window', `let sending, submitted, cur, copies = {}; const AGAIN = ''; ${send}${submit}; return submit();`)(
      $, { a: {}, gone: {}, missed: 0 }, a => seen.push(done(a, 'cold')), () => ({ a: { name: 'anna Lee', email: 'anna@coach.com' }, body: '' }), p => p, async () => ({}), async () => ({ ok: true, json: async () => answer }), { onLine: true }, 'i', 'o', 'f', false, () => {}, () => ({}), { set() {} }, () => {}, () => {}, {});
    say[k] = seen.join(' | '); }
  assert.deepEqual([...new Set(Object.values(say))], ["You're in, Anna. We're making your Short now. You'll hear from us at <b>anna@coach.com</b>."]);
  assert.equal(done({ name: '', email: 'a@b.co' }, 'cold'), "You're in. We're making your Short now. You'll hear from us at <b>a@b.co</b>.");
  assert.doesNotMatch(fn, /inbox|soon|hour|day\b|tomorrow/);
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
  assert.doesNotMatch(after, /already with us|lands in your inbox|as soon as it's ready|looks at every request|answers by email|Christmas/);
});
