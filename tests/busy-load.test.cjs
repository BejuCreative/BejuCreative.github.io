// 12-22: a busy database must not empty the page. Run with node --test and jsdom; nothing here touches the network.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {readFileSync} = require('node:fs');
const source = f => readFileSync('crm/' + f, 'utf8');
const wait = ms => new Promise(r => setTimeout(r, ms));
/* a tiny IndexedDB: jsdom has none, so without it the saved Home would never be tested */
const fakeIDB = kept => ({ open() { const r = {}; setTimeout(() => { r.result = { close() {}, createObjectStore() {}, transaction: () => ({ objectStore: () => {
  const run = f => { const q = {}; setTimeout(() => { q.result = f(); q.onsuccess && q.onsuccess(); }, 0); return q; };
  return { get: k => run(() => kept[k]), put: (v, k) => run(() => { kept[k] = v; }), delete: k => run(() => { delete kept[k]; }) }; } }) }; r.onsuccess(); }, 0); return r; } });
const FOUNDER = async () => ({ data: { id: 'founder', name: 'T', email: 'tester@example.test', is_admin: true } });
function page({ profile, pipeline = async () => ({ data: [] }), session = true, kept = null }) {
  const w = new JSDOM(source('index.html'), { runScripts: 'outside-only', url: 'https://local.test/crm/', pretendToBeVisual: true }).window;
  const user = { id: 'founder', email: 'tester@example.test' }, seen = { opts: null, reads: 0, session, out: null };
  if (kept) { w.indexedDB = fakeIDB(kept); Object.defineProperty(w.document, 'currentScript', { value: { src: 'https://local.test/crm/crm.js?v=t' } }); }
  const from = table => { let single; seen.reads++; const q = new Proxy({}, { get: (_, k) => k === 'then'
    ? (y, n) => (table === 'profiles' && single ? profile() : table === 'pipeline' ? pipeline() : Promise.resolve({ data: [] })).then(y, n)
    : () => { if (k === 'maybeSingle') single = true; return q; } }); return q; };
  const sb = { from, rpc: async () => ({ data: null, error: { message: 'missing' } }), channel: () => ({ on() { return this; }, subscribe() {} }), removeChannel() {},
    auth: { onAuthStateChange(f) { seen.out = f; }, signOut: async () => {}, getSession: async () => ({ error: seen.authError || null, data: { session: seen.session ? { user, access_token: 'x.' + Buffer.from('{"aal":"aal2"}').toString('base64') + '.x' } : null } }), mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal2' } }) } } };
  const ob = class { observe() {} disconnect() {} };
  Object.assign(w, { BEJU_CRM: { supabaseUrl: 'https://db.test', supabaseAnonKey: 'fake' }, supabase: { createClient: (a, b, o) => { seen.opts = o; return sb; } },
    matchMedia: () => ({ matches: false, addEventListener() {} }), ResizeObserver: ob, IntersectionObserver: ob, scrollTo() {} });
  const real = w.setTimeout.bind(w); w.setTimeout = (f, ms, ...a) => real(f, ms >= 1000 ? ms / 100 : ms, ...a);   // long waits run 100x faster
  return { w, seen, boot() { for (const f of ['metrics.js', 'crm.js']) w.eval(source(f)); } };
}
const shown = (w, id) => !w.document.getElementById(id).hidden;

test('at most 5 reads at once, in order; saves never wait; a 503 read is asked again, a save is not', async () => {
  const { w, seen, boot } = page({ profile: async () => ({ data: null }), session: false });
  try {
    let on = 0, peak = 0, busy = 2; const order = [], open = [];
    w.history.replaceState(null, '', '?batch=0');   // the line itself, without the one-request way (batch.test.cjs)
    w.fetch = async (u, i) => { const x = String(u); if (x.includes('save')) { order.push('save'); return { status: 503 }; }
      if (x.includes('busy')) return { status: busy-- > 0 ? 503 : 200 };
      if (x.includes('dead')) throw new TypeError('network');
      order.push(x.split('t=')[1]); peak = Math.max(peak, ++on); await new Promise(r => open.push(r)); on--; return { status: 200 }; };
    boot(); await wait(20); const f = seen.opts.global.fetch, R = 'https://db.test/rest/v1/';
    const all = Array.from({ length: 12 }, (_, i) => f(i % 2 ? R + 'rpc/crm_ready_leads?t=' + i : R + 'x?t=' + i, { method: i % 2 ? 'POST' : 'GET' })); await wait(10);
    assert.equal(open.length, 5);
    assert.equal((await f(R + 'rpc/crm_order_set?save', { method: 'POST' })).status, 503);   // a save goes straight out, once
    assert.equal((await f(R + 'tasks?save', { method: 'PATCH' })).status, 503);
    assert.equal(order.filter(x => x === 'save').length, 2);
    while (open.length) { open.shift()(); await wait(2); }
    assert.ok((await Promise.all(all)).every(r => r.status === 200)); assert.equal(peak, 5);
    assert.deepEqual(order.filter(x => x !== 'save'), Array.from({ length: 12 }, (_, i) => String(i)));
    assert.equal((await f(R + 'busy')).status, 200);
    for (let i = 0; i < 7; i++) await assert.rejects(f(R + 'dead'));   // a failed read gives its place back
    busy = 0; assert.equal((await f(R + 'busy')).status, 200);
  } finally { w.close(); }
});

test('first load: a failed read keeps the loading picture and tries again, no login page', async () => {
  let n = 0; const { w, boot } = page({ profile: async () => { if (n++ < 2) throw { code: 'PGRST002', message: 'busy' }; return { data: { id: 'founder', email: 't', is_admin: true } }; } });
  try { boot(); await wait(15); assert.ok(!shown(w, 'gate')); assert.match(w.document.getElementById('offline').textContent, /busy, trying again/);
    await wait(500); assert.ok(shown(w, 'app')); assert.ok(!shown(w, 'gate')); assert.equal(w.document.getElementById('offline'), null); } finally { w.close(); }
});
test('the data read fails once after the login check: the next try fills the page once', async () => {
  let n = 0; const { w, boot } = page({ profile: async () => ({ data: { id: 'founder', email: 't', is_admin: true } }), pipeline: async () => { if (n++ < 1) throw { code: '57014', message: 'canceling statement due to statement timeout' }; return { data: [] }; } });
  try { boot(); await wait(600); assert.ok(shown(w, 'app')); const ids = [...w.document.querySelectorAll('#app [id]')].map(e => e.id); assert.equal(new Set(ids).size, ids.length, 'no part is on the page twice'); } finally { w.close(); }
});
test('a refused login still goes to the login page at once', async () => {
  const { w, boot } = page({ profile: async () => { throw { code: 'PGRST301', message: 'JWT expired' }; } });
  try { boot(); await wait(60); assert.ok(shown(w, 'gate')); } finally { w.close(); }
});
test('a database that stays busy ends with a clear line, not a blank page', async () => {
  const { w, boot } = page({ profile: async () => { throw { code: 'PGRST002', message: 'busy' }; } });
  try { boot(); await wait(900); assert.ok(shown(w, 'gate')); assert.match(w.document.getElementById('gate-msg').textContent, /database is busy/i); } finally { w.close(); }
});

const BUSY = async () => { throw { code: '57014', message: 'canceling statement due to statement timeout' }; };
async function saved() {   // one good load, saved in this browser
  const kept = {}, { w, boot } = page({ profile: FOUNDER, kept }); try { boot(); for (let i = 0; i < 60 && !kept.raw; i++) await wait(50); assert.ok(kept.raw, 'the good load was saved'); return kept; } finally { w.close(); } }

test('a busy database keeps the saved Home, and asks with one small read, slower each time', async () => {
  const kept = await saved(), { w, seen, boot } = page({ profile: FOUNDER, pipeline: BUSY, kept });
  try { boot(); await wait(300); assert.ok(shown(w, 'app')); assert.ok(!shown(w, 'gate')); assert.ok(kept.raw, 'the saved copy is still there');
    assert.match(w.document.getElementById('offline').textContent, /busy/);
    const first = seen.reads; await wait(600); const second = seen.reads; assert.ok(second > first, 'it tries again by itself');   // after 1 minute (600 ms here)
    await wait(700); assert.equal(seen.reads, second, 'and then waits longer'); } finally { w.close(); }
});
test('while the small read fails there is no full load', async () => {
  const kept = await saved(); let down = false; const { w, seen, boot } = page({ profile: () => down ? BUSY() : FOUNDER(), pipeline: BUSY, kept });
  try { boot(); await wait(300); down = true; const n = seen.reads; await wait(700); assert.equal(seen.reads, n + 1); } finally { w.close(); }
});
test('the database is back: the live rows replace the saved Home and the line goes away', async () => {
  const kept = await saved(); let ok = false; const { w, boot } = page({ profile: FOUNDER, pipeline: () => ok ? Promise.resolve({ data: [] }) : BUSY(), kept });
  try { boot(); await wait(300); ok = true; await wait(900); assert.equal(w.document.getElementById('offline'), null); assert.ok(shown(w, 'app')); } finally { w.close(); }
});
test('a hidden tab asks nothing', async () => {
  const kept = await saved(), { w, seen, boot } = page({ profile: FOUNDER, pipeline: BUSY, kept });
  try { boot(); await wait(300); Object.defineProperty(w.document, 'hidden', { value: true }); const n = seen.reads; await wait(1500); assert.equal(seen.reads, n); } finally { w.close(); }
});
test('a refused login wipes the saved Home and leaves no busy line', async () => {
  const kept = await saved(); const { w, boot } = page({ profile: async () => { throw { code: 'PGRST301', message: 'JWT expired' }; }, kept });
  try { boot(); for (let i = 0; i < 60 && (kept.raw || !shown(w, 'gate')); i++) await wait(50); assert.ok(shown(w, 'gate')); assert.equal(kept.raw, undefined); assert.equal(w.document.getElementById('offline'), null); } finally { w.close(); }
});
test('signed out while waiting: no more tries, no busy line', async () => {
  let n = 0; const { w, seen, boot } = page({ profile: async () => { n++; return BUSY(); } });
  try { boot(); await wait(15); seen.session = null; await wait(500); assert.equal(n, 1); assert.equal(w.document.getElementById('offline'), null); assert.ok(shown(w, 'gate'), 'the login page, not the loading picture'); } finally { w.close(); }
});
test('a click goes in front of the waiting reads; a hanging read gives its place back', async () => {
  const kept = await saved(), { w, seen, boot } = page({ profile: FOUNDER, kept });
  try { const real = AbortSignal.timeout; let limit = 0; w.AbortSignal.timeout = ms => { limit = ms; return real(150); };
    const order = []; w.fetch = (u, i) => new Promise((_, no) => { order.push(String(u).split('t=')[1]); i.signal.addEventListener('abort', () => no(new Error('limit'))); });
    boot(); await wait(250); const f = seen.opts.global.fetch, R = 'https://db.test/rest/v1/x?t=';
    const all = Array.from({ length: 10 }, (_, i) => f(R + i).catch(() => 'gone')); await wait(5); assert.equal(order.length, 5);
    w.document.body.dispatchEvent(new w.Event('click', { bubbles: true })); const c = f(R + 'click').catch(() => 'gone'); await wait(5);
    assert.equal(order[5], 'click'); assert.equal(limit, 30000);
    await Promise.all([...all, c]); assert.equal(order.length, 11); } finally { w.close(); }
});

test('a load that ends after sign-out leaves nothing behind', async () => {
  let free, hold = true; const { w, seen, boot } = page({ profile: FOUNDER, pipeline: () => hold ? new Promise(ok => { free = () => ok({ data: [] }); }) : Promise.resolve({ data: [] }) });
  try { boot(); await wait(100); assert.ok(free, 'the load runs'); w.document.querySelector('#wait-out').click(); await wait(30); seen.session = null; free(); await wait(200);
    assert.ok(shown(w, 'gate')); assert.ok(!shown(w, 'app')); assert.equal(w.document.getElementById('grid').innerHTML, '');
    seen.session = true; hold = false; w.document.querySelector('#wait-check').click(); await wait(400); assert.ok(shown(w, 'app')); assert.ok(w.document.getElementById('grid').innerHTML.length > 100, 'signing in again builds Home'); } finally { w.close(); }
});
test('the login server is busy: the saved Home is not thrown away', async () => {
  const kept = await saved(), { w, seen, boot } = page({ profile: FOUNDER, kept });
  try { seen.session = null; seen.authError = { name: 'AuthRetryableFetchError', status: 503, message: 'upstream' }; boot(); await wait(200);
    assert.ok(shown(w, 'gate')); assert.ok(kept.raw); assert.match(w.document.getElementById('gate-msg').textContent, /login server is busy/); } finally { w.close(); }
});
test('live rows on screen are never replaced by the login page', async () => {
  const kept = await saved(); let n = 0; const { w, seen, boot } = page({ profile: () => { n++; return BUSY(); }, kept });
  try { boot(); await wait(1200); assert.ok(n >= 4, n + ' tries'); assert.ok(shown(w, 'app')); assert.ok(!shown(w, 'gate')); } finally { w.close(); }
});
