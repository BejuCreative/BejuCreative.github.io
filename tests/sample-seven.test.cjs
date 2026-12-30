// The free Short, cold email link: the order goes out only after the page has been open for 7 seconds, because the server drops faster ones as robots.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const s = fs.readFileSync(path.join(__dirname, '../sample/index.html'), 'utf8');
const cut = (a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i > 0 && j > i, a); return s.slice(i, j); };
const send = cut('  let copies = {};', '  async function submit() {'), submit = cut('  async function submit() {', '    } catch (_) {') + `    } catch (_) { sending = false; btn.disabled = false; errEl.textContent = 'again'; } }`;
// a page with its own clock: opened at 0, the button pressed at `at`
function open({ short = false, at = 3000, fail = 0 } = {}) {
  let now = at; const out = [], timers = [], hide = new Set(), el = {}, $ = q => q === '#website_url' ? { value: '' } : (el[q] = el[q] || {});
  const D = { now: () => now }, st = (f, ms) => { timers.push({ f, t: now + ms }); return timers.length; };
  const fetch = async (u, o) => { out.push({ u, t: now, b: typeof o.body === 'string' ? JSON.parse(o.body) : null }); if (u === 'order' && fail-- > 0) return { ok: false }; return { ok: true, json: async () => ({ ok: true }) }; };
  const go = new Function('$', 'S', 'SHORT', 'T0', 'Date', 'setTimeout', 'fetch', 'addEventListener', 'removeEventListener', 'payload', 'ORDER_FN', 'INTAKE', 'FORM', 'window', 'navigator', 'store', 'save', 'T', 'aid', 'doneScreen', 'show', 'TEST',
    `let sending = false, submitted = false, cur = 'extras'; const AGAIN = '';
     const timeout = (p, ms) => p, post = (url, b) => fetch(url, { method: "POST", keepalive: true, headers: {}, body: b });
     ${send}${submit}; return { submit, sendOrder };`)($, { a: {}, gone: {}, missed: 0 }, short, 0, D, st, fetch, (n, f) => n === 'pagehide' && hide.add(f), (n, f) => hide.delete(f),
    () => ({ a: { name: 'Anna', email: 'a@b.co', ms: now }, body: new URLSearchParams() }), 'order', 'crm', 'form', {}, { onLine: true, sendBeacon: (u, b) => { out.push({ u, t: now, b: JSON.parse(b), beacon: true }); return true; } }, { set() {} }, () => {}, () => {}, () => ({}), () => out.push({ u: 'DONE', t: now }), () => {}, false);
  const rest = async () => { for (let i = 0; i < 20; i++) await null; };
  return { ...go, out, el, rest, leave: async () => { for (const f of [...hide]) { hide.delete(f); f(); } await rest(); },
    to: async t => { for (;;) { const i = timers.findIndex(x => x.t <= t); if (i < 0) break; const [x] = timers.splice(i, 1); now = x.t; x.f(); await rest(); } now = t; await rest(); }, press: async () => { go.submit(); await rest(); }, of: u => out.filter(x => x.u === u) };
}
test('pressed after 3 seconds: the copies go at once, the order at 7 with its true time', async () => {
  const p = open(); await p.press();
  assert.equal(p.of('crm').length, 1); assert.equal(p.of('form').length, 1); assert.equal(p.of('order').length, 0); assert.equal(p.of('DONE').length, 0);
  assert.match(Object.values(p.el).map(x => x.innerHTML || '').join(), /Placing your order/);
  await p.to(6999); assert.equal(p.of('order').length, 0);
  await p.to(7000); assert.deepEqual(p.of('order').map(x => [x.t, x.b.ms]), [[7000, 7000]]); assert.equal(p.of('DONE').length, 1);
});
test('pressed after 7 seconds or later: nothing waits', async () => { for (const at of [7000, 60000]) { const p = open({ at }); await p.press(); assert.deepEqual(p.of('order').map(x => x.t), [at]); assert.equal(p.of('DONE').length, 1); } });
test('pressed twice while it waits: one order, one copy each', async () => { const p = open({ at: 1000 }); await p.press(); await p.press(); await p.to(20000); assert.equal(p.of('order').length, 1); assert.equal(p.of('crm').length, 1); assert.equal(p.of('form').length, 1); });
test('the page is closed while it waits: the order goes out once, with its true time', async () => { const p = open({ at: 2000 }); await p.press(); await p.to(4000); await p.leave(); assert.deepEqual(p.of('order').map(x => [x.b.ms, x.beacon, x.b.email]), [[4000, true, 'a@b.co']]); assert.equal(p.of('crm').length, 1); });
test('closed after the order went out: no second one', async () => { const p = open({ at: 2000 }); await p.press(); await p.to(7000); await p.leave(); assert.equal(p.of('order').length, 1); });
test('the server says no: the next tap waits no more and sends no second copy', async () => { const p = open({ at: 2000, fail: 1 }); await p.press(); await p.to(7000); assert.equal(p.of('DONE').length, 0); await p.press(); assert.equal(p.of('order').length, 2); assert.equal(p.of('crm').length, 1); assert.equal(p.of('DONE').length, 1); });
test('the normal form never waits: the server drops nobody there', async () => { const p = open({ short: true, at: 2000 }); await p.sendOrder({ ms: 2000 }, new URLSearchParams()); assert.deepEqual(p.of('order').map(x => [x.t, x.b.ms]), [[2000, 2000]]); });
test('the hidden field against robots is still asked first', () => { assert.ok(submit.indexOf('#website_url') > 0 && submit.indexOf('#website_url') < submit.indexOf('sendOrder')); });
