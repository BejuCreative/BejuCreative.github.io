// node --test tests/cid.test.cjs   No packages, no network. The contact id of an Instagram link (?cid=): out of the address bar, never in a
// beacon, a log or another request, only in the sign-up; without one every request is as before.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync: read } = require('node:fs');
const vm = require('node:vm');
const CID = 'Ab3'.repeat(6) + 'Zz', PAGES = ['engine', 'audit', 'sample', 'playbook'];
const src = p => p === 'playbook' ? read('playbook/playbook.js', 'utf8') : read(p + '/index.html', 'utf8');
// the tracker block of a page (playbook.js is one block: tracker and form)
const tracker = p => p === 'playbook' ? src(p) : [...src(p).matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes('window.bejuTrack = track'));
const el = (o = {}) => ({ listeners: {}, addEventListener(t, f) { this.listeners[t] = f; }, classList: { contains: () => false, add() {}, remove() {}, toggle() {} }, setAttribute() {}, removeAttribute() {}, focus() {}, textContent: '', ...o });
function world(url, { store = {}, forms = [], blocked = false } = {}) {
  const u = new URL(url), out = { bar: null, beacons: [], posts: [], logs: [], store };
  const w = { console: { log: (...a) => out.logs.push(a.join(' ')), error: (...a) => out.logs.push(a.join(' ')) }, URLSearchParams, URL, JSON, Date, Math, String, AbortSignal, performance: { now: () => 9000 }, setTimeout, clearTimeout,
    location: { search: u.search, pathname: u.pathname, hash: u.hash, hostname: u.hostname }, history: { state: null, replaceState: (_, __, x) => out.bar = x },
    sessionStorage: blocked ? { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } } : { getItem: k => store[k] ?? null, setItem: (k, v) => store[k] = v },
    localStorage: { getItem: () => null, setItem() {} }, navigator: { sendBeacon: (_, b) => (out.beacons.push(b), true) }, crypto: { randomUUID: () => 'sid' }, addEventListener() {}, requestAnimationFrame() {}, scrollY: 0, innerHeight: 800,
    document: { ...el(), referrer: '', documentElement: el({ scrollHeight: 900 }), getElementById: () => null, querySelector: () => null, querySelectorAll: s => s === 'form.gate' ? forms : [] },
    fetch: async (url, o) => { out.posts.push({ url, body: JSON.parse(o.body) }); return { ok: false, status: 500, json: async () => ({}) }; } };
  w.window = w.self = w; out.w = vm.createContext(w); return out;
}
const go = (p, q, o) => { const x = world(`https://bejucreative.digital/${p}/${q}`, o); vm.runInContext(tracker(p), x.w); return x; };
const same = x => JSON.stringify([x.beacons, x.logs, x.posts]);
for (const p of PAGES) {
  test(`${p}: a good id leaves the address bar, the rest of the address stays, no beacon or log has it`, () => {
    const x = go(p, `?v=V001&cid=${CID}&src=ig&kw=guide#a`); x.w.bejuTrack && x.w.bejuTrack('sample_click', { step: 'x' });
    assert.equal(x.bar, `/${p}/?v=V001&src=ig&kw=guide#a`); assert.equal(x.w.bejuCid(), CID); assert.ok(x.beacons.length); assert.ok(!same(x).includes(CID)); assert.ok(!x.store.beju_attr.includes(CID));
    assert.equal(go(p, `?cid=${CID}`).bar, `/${p}/`);
  });
  test(`${p}: a bad id is taken out too and never used`, () => {
    for (const bad of ['', 'short', CID + 'x', '{{contact.id}}', '../contacts/zzzzzzzzz', CID + '%0A', '<script>']) { const x = go(p, '?src=ig&cid=' + bad); assert.equal(x.bar, `/${p}/?src=ig`, bad); assert.equal(x.w.bejuCid(), undefined, bad); }
  });
  test(`${p}: no id: the address bar is not touched`, () => { const x = go(p, '?v=V001&src=ig'); assert.equal(x.bar, null); assert.equal(x.w.bejuCid(), undefined); });
  test(`${p}: the id goes with the person to the next page and survives a reload; an old copy in the attribution is dropped`, () => {
    const store = {}; go(p, `?cid=${CID}`, { store });
    for (const n of PAGES) assert.equal(go(n, '?src=' + p, { store }).w.bejuCid(), CID, n);
    const old = go(p, '', { store: { beju_attr: JSON.stringify({ cid: 'x', kw: 'k' }) } }); assert.ok(!old.beacons.join().includes('"cid"')); assert.ok(old.beacons.join().includes('"kw":"k"'));
  });
  test(`${p}: session storage blocked: this page still has the id`, () => { const x = go(p, `?cid=${CID}`, { blocked: true }); assert.equal(x.w.bejuCid(), CID); assert.equal(x.bar, `/${p}/`); });
}
test('playbook: the sign-up carries the id, and without one the field is not there', async () => {
  for (const [q, want] of [[`?cid=${CID}`, CID], ['', undefined]]) {
    const form = el({ id: 'gate1', dataset: {}, elements: { first_name: el({ value: 'Ann' }), email: el({ value: 'ann@coach.com' }), website: { value: '' } }, querySelector: s => s === '.consent' ? null : el() });
    const x = world('https://bejucreative.digital/playbook/' + q, { forms: [form] }); Object.assign(x.w, { Map, Promise, AbortController, clearTimeout: () => {}, removeEventListener() {}, setTimeout: (f, ms) => ms === 1000 ? setTimeout(f, 0) : 0 });
    vm.runInContext(read('lm/send.js', 'utf8'), x.w); vm.runInContext(tracker('playbook'), x.w); await form.listeners.submit({ preventDefault() {} });
    assert.equal(x.posts.length, 2);   // the pretend server answers 500, so the page tries once more
    for (const p of x.posts) { assert.match(p.url, /playbook-optin$/); assert.equal(p.body.cid, want); assert.equal('cid' in p.body, !!want); }
  }
});
test('sample: only our order function gets the id, the CRM copy and the Google Form do not', async () => {
  const s = src('sample'), fn = s.slice(s.indexOf('  const timeout = (p, ms)'), s.indexOf('  async function submit() {'));
  const posts = [], c = vm.createContext({ JSON, Promise, setTimeout, Error, URLSearchParams, INTAKE: 'intake', FORM: 'form', ORDER_FN: 'order', S: { a: {} }, save() {}, fetch: async (url, o) => { posts.push([url, String(o.body)]); return { ok: true, json: async () => ({}) }; }, window: { bejuCid: () => CID } });
  await vm.runInContext(fn + ';sendOrder({ email: "ann@coach.com" }, new URLSearchParams({ e: "1" }))', c);
  assert.deepEqual(posts.map(p => [p[0], p[1].includes(CID)]).sort(), [['form', false], ['intake', false], ['order', true]]);
});
test('audit and engine: only the sign-up requests carry the id, and no link does', () => {
  const uses = p => src(p).split('\n').filter(l => /bejuCid/.test(l) && !/window\.bejuCid = /.test(l) && !/^\s*\/\//.test(l));
  // the audit has two ways, and a person uses one: openKnown (email given in the Instagram chat, only with an id), else the form
  assert.equal(uses('audit').length, 2); assert.match(uses('audit')[0], /const cid = window\.bejuCid.*if \(!cid \|\|.*return false/); assert.match(uses('audit')[1], /\.\.\.attrib\(\), cid: window\.bejuCid/);
  assert.equal(uses('engine').length, 1); assert.match(uses('engine')[0], /website_url.*cid: window\.bejuCid/);
});
