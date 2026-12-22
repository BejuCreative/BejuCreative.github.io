// 12-22: a busy database must not empty the page. Run with node --test and jsdom; nothing here touches the network.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {readFileSync} = require('node:fs');
const source = f => readFileSync('crm/' + f, 'utf8');
const wait = ms => new Promise(r => setTimeout(r, ms));
function page({ profile, pipeline = async () => ({ data: [] }), session = true }) {
  const w = new JSDOM(source('index.html'), { runScripts: 'outside-only', url: 'https://local.test/crm/', pretendToBeVisual: true }).window;
  const user = { id: 'founder', email: 'tester@example.test' }, seen = { opts: null };
  const from = table => { let single; const q = new Proxy({}, { get: (_, k) => k === 'then'
    ? (y, n) => (table === 'profiles' && single ? profile() : table === 'pipeline' ? pipeline() : Promise.resolve({ data: [] })).then(y, n)
    : () => { if (k === 'maybeSingle') single = true; return q; } }); return q; };
  const sb = { from, rpc: async () => ({ data: null, error: { message: 'missing' } }), channel: () => ({ on() { return this; }, subscribe() {} }), removeChannel() {},
    auth: { onAuthStateChange() {}, getSession: async () => ({ data: { session: session ? { user } : null } }), mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal2' } }) } } };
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
