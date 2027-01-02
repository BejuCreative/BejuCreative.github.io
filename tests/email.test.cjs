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
// manager + HQ, 30 December: no promise of an email, and the same words for all, so nobody on hold or on the stop list can see it
const THANKS = /^Thanks, Ann\. The full playbook is open, and you can download the PDF here\.$/;
test('playbook: a normal sign-up: one request that survives leaving the page', async () => { const x = await signUp([OK]); assert.equal(x.posts.length, 1); assert.equal(x.posts[0].keepalive, true); assert.match(x.line, THANKS); });
test('playbook: signed up before, on hold or on the stop list: the same words as for everybody', async () => { for (const a of [{ ok: true, repeat: true }, { ok: true, pdf: '/x.pdf' }]) assert.match((await signUp([[200, a]])).line, THANKS); assert.doesNotMatch(read('playbook/playbook.js', 'utf8'), /on its way|your inbox|sent the PDF/); });
for (const first of ['down', [503, {}]]) test(`playbook: first try ${first}: a second one by itself`, async () => { const x = await signUp([first, OK]); assert.equal(x.posts.length, 2); assert.match(x.line, THANKS); });
test('playbook: refused (400) or too many (429): no second try', async () => { for (const s of [400, 429]) assert.equal((await signUp([[s, {}]])).posts.length, 1); });
test('playbook: our server is silent: it opens after 8 s, without a promise, and says where to write', async () => {
  const t0 = performance.now(), x = await signUp([[200, { ok: true }, 200000]]), s = (performance.now() - t0) * FAST / 1000; assert.ok(s >= 7.9 && s < 14, s); assert.equal(x.posts.length, 1);
  assert.match(x.line, /Please download the PDF here\. If no email comes, write to hello@bejucreative\.digital\./); assert.doesNotMatch(x.line, THANKS);
});
test('playbook: the answer comes after 12 s: no second try, and the line is the one for everybody', async () => { const x = await signUp([[200, { ok: true }, 12000]]); assert.match(x.line, /If no email comes/); await sleep(16000); assert.match(x.now(), THANKS); await sleep(40000); assert.equal(x.posts.length, 1); });
test('playbook: a typo: nothing is sent before the tap, then the corrected address', async () => { const x = await signUp([OK], { email: 'ann@gmial.com,' }); assert.equal(x.posts.length, 0); assert.match(await x.tap(0), THANKS); assert.equal(x.posts[0].body.email, 'ann@gmail.com'); });
test('playbook: the helper file did not load: the form works', async () => { assert.equal((await signUp([OK], { helper: false })).posts.length, 1); });
test('playbook: the sender did not load: it says so, and the button works again', async () => { const x = await signUp([OK], { sender: false }); assert.equal(x.posts.length, 0); assert.match(x.err, /refresh the page/); });
test('playbook: still not saved: it tries again while they read, and at once when the connection is back; saved once, then it stops', async () => {
  const x = await signUp(['down', 'down', [503, {}], [202, { ok: true }], [429, {}], OK, OK]); assert.equal(x.posts.length, 2); await sleep(17000); assert.equal(x.posts.length, 3); assert.match(x.now(), /If no email comes/);
  await x.w.wins.online(); await x.w.wins.online(); await x.w.wins.online(); await sleep(400); assert.ok(x.posts.length >= 4);
  await sleep(90000); assert.equal(x.posts.length, 6); assert.match(x.now(), THANKS); assert.equal(x.w.wins.online, undefined);
  assert.equal(new Set(x.posts.map(p => p.body.try_id)).size, 1); assert.ok(x.posts[0].body.try_id);
  const y = await signUp([]); await sleep(400000); assert.equal(y.posts.length, 12);   // two at once, ten in the background, then it stops
  assert.match(y.now(), /If no email comes, write to hello@bejucreative\.digital/); assert.doesNotMatch(y.now(), THANKS);
});
test('playbook: a corrected address is a new sign-up with its own id, and the first one stops', async () => {
  const x = await signUp(['down', 'down', OK, OK]); x.form.elements.email.value = 'ann@other.com'; await x.form.fire('submit'); await sleep(60000);
  assert.deepEqual(x.posts.map(p => p.body.email), ['ann@coach.com', 'ann@coach.com', 'ann@other.com']); assert.notEqual(x.posts[0].body.try_id, x.posts[2].body.try_id);
});

// ---------- the audit's email step, with the real page code and the real lm/send.js ----------
async function gate(answers, { report = null } = {}) {
  const A = read('audit/index.html', 'utf8'), i = A.indexOf('  const fname = $("#fname")'), j = A.indexOf('  fname.addEventListener("keydown"', i); assert.ok(i > 0 && j > i);
  const E = {}, $ = q => E[q] ??= Object.assign(el({ value: '', hidden: q === '#gateWay', attrs: {} }), { setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; } }), posts = [], shown = [];
  for (const q of ['#gateErr']) { let h = ''; Object.defineProperty($(q), 'textContent', { get: () => h, set: v => { h = v; } }); Object.defineProperty($(q), 'innerHTML', { get: () => h, set: v => { h = v; } }); }
  const S = { report: { id: 'r1', top: { low: 5 }, headline_leak: 'x' }, answers: { price: '5k+' }, link: 'youtube.com/@x' };
  const w = { console, URLSearchParams, JSON, Date: class extends Date { static now() { return performance.now() * FAST; } }, Math, String, Promise, Map, AbortController, setTimeout: (f, ms) => setTimeout(f, ms / FAST), clearTimeout, crypto: { randomUUID: () => 'id' }, addEventListener() {}, removeEventListener() {},
    $, S, API: 'https://f.test/', busy: false, cur: 'preview', save() {}, attrib: () => ({}), T() {}, aid: () => ({}), mine: () => ({}), renderReport() {}, show: x => shown.push(x), countUp() {}, call: async () => ({ report }), document: doc(),
    fetch: async (u, o) => { posts.push(JSON.parse(o.body)); const a = answers[posts.length - 1] ?? 'down'; if (a === 'down') throw new TypeError('Failed to fetch'); return { ok: a[0] < 400, status: a[0], json: async () => a[1] }; } };
  w.window = w.self = w; vm.createContext(w); vm.runInContext(read('lm/send.js', 'utf8'), w); vm.runInContext(A.slice(i, j), w);
  $('#fname').value = 'Ann'; $('#email').value = 'ann@coach.com'; const send = () => $('#gate').fire('submit'); await send();
  return { S, posts, shown, send, email: $('#email'), btn: $('#gateBtn'), waiting: () => !$('#gateWay').hidden, says: () => $('#gateErr').textContent };
}
const CLOSING = /^It didn't work this time\. Please write to <a href="mailto:hello@bejucreative\.digital">hello@bejucreative\.digital<\/a> and we send you the report\.$/;
test('audit: ten background tries fail: the waiting line goes, the closing line comes, and another try works with everything still there', async () => {
  const x = await gate([...Array(12).fill('down'), [200, { ok: true, report: { id: 'r1' } }]]); assert.equal(x.waiting(), true); assert.equal(x.says(), '');
  await sleep(400000); assert.equal(x.posts.length, 12); assert.equal(x.waiting(), false); assert.match(x.says(), CLOSING); assert.deepEqual(x.shown, []);
  assert.equal(x.email.value, 'ann@coach.com'); assert.equal(x.btn.disabled, false); assert.deepEqual({ ...x.S.answers }, { price: '5k+' });
  await x.send(); assert.equal(x.posts.length, 13); assert.equal(x.posts[12].try_id, x.posts[0].try_id); assert.deepEqual(x.shown, ['report']); assert.equal(x.says(), '');
});
test('audit: a late refusal: the closing line; about a wrong address: that message, and the field is marked; no more tries', async () => {
  for (const a of [[400, { error: 'bad_json' }], [403, null], [413, {}]]) { const x = await gate(['down', 'down', a]); assert.equal(x.waiting(), true); await sleep(60000); assert.equal(x.waiting(), false); assert.match(x.says(), CLOSING); assert.equal(x.email.attrs['aria-invalid'], undefined); assert.equal(x.posts.length, 3); }
  const y = await gate(['down', 'down', [400, { error: 'bad_contact' }]]); await sleep(60000); assert.equal(y.waiting(), false); assert.equal(y.says(), "That email doesn't look right. Check it and try again."); assert.equal(y.email.attrs['aria-invalid'], 'true'); assert.equal(y.posts.length, 3);
});
test('audit: a late sign-up still opens the report by itself; a restarted audit hears nothing of the old one', async () => {
  const x = await gate(['down', 'down', [200, { ok: true, report: { id: 'r1' } }]]); await sleep(60000); assert.deepEqual(x.shown, ['report']);
  const y = await gate([]); y.S.report = { id: 'r2' }; await sleep(400000); assert.equal(y.says(), '');
});
test('audit: saved, but the report does not open (at once and late): the words that are true for somebody on hold, too', async () => {
  const W = "We couldn't open your report here. If no email comes in a few minutes, write to hello@bejucreative.digital.", x = await gate([[200, { ok: true }]]); assert.equal(x.says(), W); assert.equal(x.waiting(), false);
  const y = await gate(['down', 'down', [200, { ok: true }]]); await sleep(60000); assert.equal(y.says(), W); assert.equal(y.waiting(), false); assert.doesNotMatch(read('audit/index.html', 'utf8'), /on its way to your inbox/);
});
// ---------- the guide's form, with the real page code and the real lm/send.js ----------
async function guide(answers) {
  const G = read('engine/index.html', 'utf8'), code = [...G.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes("f.addEventListener('submit'")), E = {}, posts = [], events = [];
  const $ = i => E[i] ??= el({ hidden: ['done', 'notMailed', 'status'].includes(i), href: 'https://cal.com/x', querySelectorAll: () => [], elements: { name: el({ value: 'Ann' }), email: el({ value: 'ann@coach.com' }), website_url: { value: '' } } });
  const w = { console, URLSearchParams, URL, JSON, Date: class extends Date { static now() { return performance.now() * FAST; } }, Math, String, Promise, Map, AbortController, setTimeout: (f, ms) => setTimeout(f, ms / FAST), clearTimeout, crypto: { randomUUID: () => 'id' }, addEventListener() {}, removeEventListener() {}, scrollTo() {}, encodeURIComponent,
    location: { search: '' }, document: doc({ getElementById: $ }), bejuTrack: e => events.push(e), fetch: async (u, o) => { posts.push(JSON.parse(o.body)); const a = answers[posts.length - 1] ?? 'down'; if (a === 'down') throw new TypeError('Failed to fetch'); return { ok: a[0] < 400, status: a[0], json: async () => a[1] }; } };
  w.window = w.self = w; vm.createContext(w); vm.runInContext(read('lm/send.js', 'utf8'), w); vm.runInContext(code, w); await $('f').fire('submit');
  return { posts, events, open: () => !$('done').hidden && $('f').hidden, late: () => !$('notMailed').hidden && $('mailed').hidden, says: () => $('status').textContent };
}
const SLOW = [429, { ok: false, error: 'slow' }], count = x => x.events.filter(e => e === 'lead_submit').length;
test('guide: "too many" as the very first answer: the guide opens, the page tries again quietly, and the late sign-up counts once', async () => {
  const x = await guide([SLOW, SLOW, OK]); assert.equal(x.open(), true); assert.equal(x.late(), true); assert.equal(x.says(), ''); assert.equal(count(x), 0); assert.equal(x.posts.length, 1);
  await sleep(90000); assert.equal(x.posts.length, 3); assert.equal(count(x), 1); assert.equal(x.late(), false); assert.ok(x.posts.every(p => p.try_id === x.posts[0].try_id));
});
test('guide: "too many" to the end: ten more tries, then it stops; the guide stays open and nothing is counted', async () => { const x = await guide(Array(30).fill(SLOW)); await sleep(500000); assert.equal(x.posts.length, 11); assert.equal(x.open(), true); assert.equal(count(x), 0); assert.equal(x.says(), ''); });
test('guide: a wrong address or a refusal still keeps the form open and says so', async () => { for (const [a, t] of [[[400, { error: 'email' }], /email looks wrong/], [[403, {}], /Something went wrong/]]) { const x = await guide([a]); assert.equal(x.open(), false); assert.match(x.says(), t); assert.equal(x.posts.length, 1); } });
test('guide: a normal sign-up and a silent server: as before', async () => { const x = await guide([OK]); assert.equal(x.open(), true); assert.equal(x.late(), false); assert.equal(count(x), 1); const y = await guide([]); assert.equal(y.open(), true); assert.equal(y.late(), true); assert.equal(count(y), 0); });
test('guide: after the form the same line for everybody, no promise of an email; the words before the button stay', () => {
  const s = read('engine/index.html', 'utf8'), i = s.indexOf('id="done"'); assert.match(s, /id="mailed">Download the guide below\.<\/p>/); assert.doesNotMatch(s.slice(i), /We also send it|Promotions|on its way/); assert.match(s.slice(0, i), /The guide comes by email, with a few short notes after\. Unsubscribe any time\./);
});
