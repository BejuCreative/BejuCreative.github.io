// node --test tests/email.test.cjs   No packages, no network. The email box of the forms (/lm/email.js) and the playbook sign-up on a bad connection.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync: read } = require('node:fs');
const vm = require('node:vm');
const el = (o = {}) => { const n = { on: {}, kids: [], style: {}, dataset: {}, textContent: '', addEventListener(t, f) { (this.on[t] ??= []).push(f); }, fire(t) { return Promise.all((this.on[t] || []).map(f => f({ preventDefault() {} }))); },
  append(...k) { this.kids.push(...k); }, before(q) { this.previousElementSibling = q; q.home = this; }, remove() { if (this.home) this.home.previousElementSibling = null; }, setAttribute() {}, removeAttribute() {}, focus() {}, scrollIntoView() {}, replaceWith() {},
  classList: { s: new Set(), add(x) { this.s.add(x); }, remove(x) { this.s.delete(x); }, contains(x) { return this.s.has(x) || (n.className || '').split(' ').includes(x); }, toggle() {} }, ...o }; return n; };
const doc = o => ({ getElementById: () => null, createElement: t => el({ tag: t }), head: el(), ...o });
const load = () => { const w = {}; w.window = w; w.document = doc(); vm.runInContext(read('lm/email.js', 'utf8'), vm.createContext(w)); return w; };
const E = load().bejuEmail;
test('a comma or full stop at the end goes, the rest stays', () => {
  for (const [a, b] of [['ann@gmail.com,', 'ann@gmail.com'], [' ann@gmail.com. ', 'ann@gmail.com'], ['ann@gmail.com ;', 'ann@gmail.com'], ['Ann.B+x@coach.co.uk', 'Ann.B+x@coach.co.uk'], ['', ''], [null, '']]) assert.equal(E.clean(a), b);
});
test('common typos get a question, with the name part as typed', () => {
  for (const [a, b] of [['Ann.B@gmial.com', 'Ann.B@gmail.com'], ['ann@gmail.con', 'ann@gmail.com'], ['ann@gmail.com,', ''], ['ann@gmail', 'ann@gmail.com'], ['ann@GMAL.COM', 'ann@gmail.com'], ['ann@gmial.con', 'ann@gmail.com'], ['ann@hotmial.com', 'ann@hotmail.com'], ['ann@yaho.com', 'ann@yahoo.com'], ['ann@coach.cmo', 'ann@coach.com'], ['ann@outlook.co', 'ann@outlook.com']]) assert.equal(E.hint(a), b, a);
});
test('real addresses never get a question', () => {
  for (const a of ['ann@gmail.com', 'ann@googlemail.com', 'ann@mail.com', 'ann@email.com', 'ann@gmx.com', 'ann@ymail.com', 'ann@yahoo.co.uk', 'ann@yahoo.co', 'ann@hotmail.co.uk', 'ann@hotmail.fr', 'ann@outlook.de', 'ann@live.co', 'ann@coach.co', 'ann@coach.cm', 'ann@me.com', 'ann@proton.me', 'ann@coach.community', 'constructor@toString', 'ann', 'ann@', '']) assert.equal(E.hint(a), '', a);
});
test('one tap corrects, one tap keeps, both go on; the same address is not asked again', () => {
  for (const [i, want] of [[0, 'ann@gmail.com'], [1, 'ann@gmial.com']]) {
    const e = load().bejuEmail, input = el({ value: 'ann@gmial.com' }), box = el(); let n = 0; assert.equal(e.ask(input, box, () => n++), true);
    const q = box.previousElementSibling; assert.equal(n, 0); q.kids[1].kids[i].fire('click'); assert.deepEqual([input.value, n, box.previousElementSibling, e.ask(input, box, () => n++)], [want, 1, null, false]);
    input.value = 'bob@gmal.com'; assert.equal(e.ask(input, box, () => {}), true); e.ask(input, box, () => {}); assert.ok(box.previousElementSibling); input.value = 'bob@coach.com'; assert.equal(e.ask(input, box, () => {}), false); assert.equal(box.previousElementSibling, null);
  }
});
test('the forms load it and go on without it', () => {
  for (const p of ['engine/index.html', 'audit/index.html', 'playbook/index.html']) assert.equal(read(p, 'utf8').split('/lm/email.js').length, 2, p);
});

// ---------- the playbook sign-up ----------
const FAST = 200, sleep = ms => new Promise(r => setTimeout(r, ms / FAST));   // the page's clock runs 200 times faster here: 8 s are 40 ms
async function signUp(answers, { email = 'ann@coach.com', helper = true, sender = true } = {}) {
  let n = 0; const posts = [], line = el(), err = el(), btn = el(), form = el({ id: 'gate1', elements: { first_name: el({ value: 'Ann' }), email: el({ value: email }), website: { value: '' } }, querySelector: s => s === '.err' ? err : s === '.consent' ? null : btn });
  const w = { console, URLSearchParams, URL, JSON, Date: class extends Date { static now() { return performance.now() * FAST; } }, Math, String, Promise, Map, AbortController, performance: { now: () => 9000 }, setTimeout: (f, ms) => setTimeout(f, ms / FAST), clearTimeout, location: { search: '?test', pathname: '/playbook/', hash: '', hostname: 'bejucreative.digital' }, history: {}, wins: {}, addEventListener(t, f) { w.wins[t] = f; }, removeEventListener(t) { delete w.wins[t]; }, requestAnimationFrame() {}, scrollY: 0, innerHeight: 800,
    sessionStorage: { getItem: () => null, setItem() {} }, localStorage: { getItem: () => null, setItem() {} }, navigator: {}, crypto: { randomUUID: () => 'id' + ++n },
    document: doc({ referrer: '', documentElement: el({ scrollHeight: 900 }), addEventListener() {}, getElementById: i => i === 'welcomeLine' ? line : null, querySelector: () => null, querySelectorAll: s => s === 'form.gate' ? [form] : [] }),
    fetch: async (u, o) => { posts.push({ ...o, body: JSON.parse(o.body) }); const a = answers[posts.length - 1] ?? 'down'; if (a === 'down') throw new TypeError('Failed to fetch'); if (a[2]) await sleep(a[2]); return { ok: a[0] < 400, status: a[0], json: async () => a[1] }; } };
  w.window = w.self = w; vm.createContext(w); if (helper) vm.runInContext(read('lm/email.js', 'utf8'), w); if (sender) vm.runInContext(read('lm/send.js', 'utf8'), w); vm.runInContext(read('playbook/playbook.js', 'utf8'), w);
  btn.on.click = [() => form.fire('submit')]; btn.click = () => form.fire('submit');
  await form.fire('submit');
  return { w, now: () => line.textContent, posts, line: line.textContent, err: err.textContent, form, box: err, tap: async i => { await err.previousElementSibling.kids[1].kids[i].fire('click'); await new Promise(r => setTimeout(r, 30)); return line.textContent; } };
}
const OK = [200, { ok: true }];
test('playbook: a normal sign-up: one request that survives leaving the page', async () => { const x = await signUp([OK]); assert.equal(x.posts.length, 1); assert.equal(x.posts[0].keepalive, true); assert.match(x.line, /on its way to your inbox/); });
test('playbook: signed up before: no promise of an email', async () => { const x = await signUp([[200, { ok: true, repeat: true }]]); assert.match(x.line, /We sent the PDF to this email before/); assert.doesNotMatch(x.line, /on its way/); });
for (const first of ['down', [503, {}]]) test(`playbook: first try ${first}: a second one by itself`, async () => { const x = await signUp([first, OK]); assert.equal(x.posts.length, 2); assert.match(x.line, /on its way/); });
test('playbook: the first try came through but its answer got lost: the second one says repeat, the email is on its way', async () => { const x = await signUp(['down', [200, { ok: true, repeat: true }]]); assert.match(x.line, /on its way/); });
test('playbook: refused (400) or too many (429): no second try', async () => { for (const s of [400, 429]) assert.equal((await signUp([[s, {}]])).posts.length, 1); });
test('playbook: our server is silent: it opens after 8 s, without a promise, and says where to write', async () => {
  const t0 = performance.now(), x = await signUp([[200, { ok: true }, 200000]]), s = (performance.now() - t0) * FAST / 1000; assert.ok(s >= 7.9 && s < 14, s); assert.equal(x.posts.length, 1);
  assert.match(x.line, /Please download the PDF here\. If no email comes, write to hello@bejucreative\.digital\./); assert.doesNotMatch(x.line, /on its way/);
});
test('playbook: the answer comes after 12 s: no second try, and the line says that the email is on its way', async () => { const x = await signUp([[200, { ok: true }, 12000]]); assert.doesNotMatch(x.line, /on its way/); await sleep(16000); assert.match(x.now(), /on its way/); await sleep(40000); assert.equal(x.posts.length, 1); });
test('playbook: a typo: nothing is sent before the tap, then the corrected address', async () => { const x = await signUp([OK], { email: 'ann@gmial.com,' }); assert.equal(x.posts.length, 0); assert.match(await x.tap(0), /on its way/); assert.equal(x.posts[0].body.email, 'ann@gmail.com'); });
test('playbook: the helper file did not load: the form works', async () => { assert.equal((await signUp([OK], { helper: false })).posts.length, 1); });
test('playbook: the sender did not load: it says so, and the button works again', async () => { const x = await signUp([OK], { sender: false }); assert.equal(x.posts.length, 0); assert.match(x.err, /refresh the page/); });
test('playbook: still not saved: it tries again while they read, and at once when the connection is back; saved once, then it stops', async () => {
  const x = await signUp(['down', 'down', [503, {}], [202, { ok: true }], [429, {}], OK, OK]); assert.equal(x.posts.length, 2); await sleep(17000); assert.equal(x.posts.length, 3); assert.doesNotMatch(x.now(), /on its way/);
  await x.w.wins.online(); await x.w.wins.online(); await x.w.wins.online(); await sleep(400); assert.ok(x.posts.length >= 4);
  await sleep(90000); assert.equal(x.posts.length, 6); assert.match(x.now(), /on its way to your inbox/); assert.equal(x.w.wins.online, undefined);
  assert.equal(new Set(x.posts.map(p => p.body.try_id)).size, 1); assert.ok(x.posts[0].body.try_id);
  const y = await signUp([]); await sleep(400000); assert.equal(y.posts.length, 12);   // two at once, ten in the background, then it stops
});
test('playbook: a corrected address is a new sign-up with its own id, and the first one stops', async () => {
  const x = await signUp(['down', 'down', OK, OK]); x.form.elements.email.value = 'ann@other.com'; await x.form.fire('submit'); await sleep(60000);
  assert.deepEqual(x.posts.map(p => p.body.email), ['ann@coach.com', 'ann@coach.com', 'ann@other.com']); assert.notEqual(x.posts[0].body.try_id, x.posts[2].body.try_id);
});
