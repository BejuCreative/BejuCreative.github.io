/* 12-22: all reads of the same moment travel as one request (crm_batch), and anything it can't express goes the old way. */
const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '../crm/crm.js'), 'utf8');
const part = src.slice(src.indexOf('const DB_MAX = 5'), src.indexOf('const must = async p => {'));
const R = 'https://db.test/rest/v1/', wait = n => new Promise(r => setTimeout(r, n));
function line({ search = '', batch, store = {} } = {}) {
  const sent = [], ctx = { Object, Array, localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }, URL, Headers, Response, AbortSignal, Promise, setTimeout, clearTimeout, Date, Math, JSON, Map, Set, Error, String, location: { search }, addEventListener() {}, RAW: null, CFG: { supabaseUrl: 'https://db.test' },
    fetch: async (u, i = {}) => { const x = { url: String(u), m: i.method || 'GET', body: i.body ? JSON.parse(i.body) : null, h: new Headers(i.headers || {}) }; sent.push(x);
      if (x.url.endsWith('/rpc/crm_batch')) return batch ? batch(x) : new Response(JSON.stringify(x.body.p_reads.map(q => ({ d: [{ from: q.t || q.r }] }))), { status: 200 });
      return new Response(JSON.stringify([{ alone: x.url }]), { status: 200 }); } };
  vm.runInNewContext(part + ';this.go = dbFetch; this.parse = btParse; this.watch = btWatch;', ctx); return { ...ctx, sent, store };
}
test('forty reads of one moment travel in two requests, each gets its own rows', async () => {
  const L = line(), out = await Promise.all(Array.from({ length: 40 }, (_, i) => L.go(R + 't' + i + '?select=*&offset=0&limit=1000', { headers: { Authorization: 'Bearer x', apikey: 'k' } }).then(r => r.json())));
  assert.equal(L.sent.length, 2); assert.deepEqual(out.map(x => x[0].from), Array.from({ length: 40 }, (_, i) => 't' + i));
  assert.equal(L.sent[0].h.get('authorization'), 'Bearer x'); assert.equal(L.sent[0].h.get('apikey'), 'k');
});
test('filters, order and pages are passed on exactly', () => {
  const p = q => JSON.parse(JSON.stringify(line().parse(R + q, 'GET', {})));
  assert.deepEqual(p('payments?select=id%2Camount&paid_at=gte.2026-12-01T00%3A00%3A00.000Z&order=paid_at.desc.nullslast%2Cid.asc&offset=1000&limit=1000'),
    { t: 'payments', s: ['id', 'amount'], f: [['paid_at', 'gte', '2026-12-01T00:00:00.000Z']], o: [['paid_at', 'desc', 'last'], ['id', 'asc', null]], l: 1000, k: 1000 });
  assert.deepEqual(p('approvals?select=*&status=in.%28pending%2Cheld%29&done_at=is.null&x=not.is.null&day=eq.2026-12-22'),
    { t: 'approvals', s: null, f: [['status', 'in', ['pending', 'held']], ['done_at', 'null'], ['x', 'notnull'], ['day', 'eq', '2026-12-22']], o: [], l: 1000, k: 0 });
});
test('what it cannot express goes the old way', () => {
  const L = line(), no = (q, m = 'GET', i = {}) => assert.equal(L.parse(R + q, m, i), null, q);
  no('a?select=id,clients(name)'); no('a?or=(and(a.eq.1,b.eq.2),c.eq.3)'); no('a?or=(a.not.eq.1,b.eq.2)'); no('a?meta->>kind=eq.x'); no('a?email=in.("a,b")'); no('a?x=ilike.*b*'); no('a?x=not.eq.1'); no('a?emails=ov.{a}');
  no('a?select=id', 'HEAD'); no('a?select=id', 'GET', { headers: { Prefer: 'count=exact' } }); no('a?select=id', 'GET', { headers: { Accept: 'application/vnd.pgrst.object+json' } });
  no('rpc/crm_order_set', 'POST', { body: '{}' }); no('rpc/crm_push_daily', 'POST', { body: '{"p_days":7}' });
});
test('counts and either-or reads travel along', async () => {
  const L = line({ batch: x => new Response(JSON.stringify(x.body.p_reads.map(q => q.c ? { n: 7 } : { d: [] }))) });
  const [r] = await Promise.all([L.go(R + 'tasks?select=id&or=(status.eq.open,due_at.is.null)', { method: 'HEAD', headers: { Prefer: 'count=exact' } }), L.go(R + 'b?select=*')]);
  assert.equal(r.headers.get('content-range').split('/')[1], '7'); assert.equal(L.sent.length, 1);
  assert.deepEqual(L.sent[0].body.p_reads[0].f, [['or', [['status', 'eq', 'open'], ['due_at', 'null']]]]); assert.equal(L.sent[0].body.p_reads[0].c, true);
});
test('one read that fails in the batch is asked alone; the others keep their rows', async () => {
  const L = line({ batch: x => new Response(JSON.stringify(x.body.p_reads.map(q => q.t === 'b' ? { e: '42703' } : { d: [{ from: q.t }] }))) });
  const [a, b] = await Promise.all(['a', 'b'].map(t => L.go(R + t + '?select=*').then(r => r.json()))); assert.equal(a[0].from, 'a'); assert.match(b[0].alone, /v1\/b/); assert.equal(L.sent.length, 2);
});
test('a busy database: every read gets that answer, not a flood of single reads', async () => {
  const L = line({ batch: () => new Response('{"code":"57014"}', { status: 500 }) }), out = await Promise.all(['a', 'b', 'c'].map(t => L.go(R + t + '?select=*')));
  assert.deepEqual(out.map(r => r.status), [500, 500, 500]); assert.equal(L.sent.length, 1);
});
test('no crm_batch in the database: the old way, and it does not ask for it again', async () => {
  const L = line({ batch: () => new Response('{}', { status: 404 }) }); await Promise.all(['a', 'b'].map(t => L.go(R + t + '?select=*'))); await Promise.all(['c', 'd'].map(t => L.go(R + t + '?select=*')));
  assert.equal(L.sent.filter(x => x.url.endsWith('crm_batch')).length, 1); assert.equal(L.sent.length, 5);
});
test('after a save the tables it touched are read live; ?batch=0 switches it all off', async () => {
  const L = line(); await L.go(R + 'pipeline?email=eq.x', { method: 'PATCH', body: '{}' }); await wait(5); await Promise.all(['lead_stage', 'b'].map(t => L.go(R + t + '?select=*')));
  assert.deepEqual(L.sent[1].body.p_fresh, { pipeline: 0 }); await L.go(R + 'rpc/crm_order_set', { method: 'POST', body: '{}' }); await Promise.all(['lead_stage', 'b'].map(t => L.go(R + t + '?select=*'))); assert.equal(L.sent.at(-1).body.p_fresh['*'], 0);
  const again = line({ store: L.store }); await Promise.all(['lead_stage', 'b'].map(t => again.go(R + t + '?select=*'))); assert.deepEqual(Object.keys(again.sent[0].body.p_fresh).sort(), ['*', 'pipeline']);   // F5 or another tab right after the save
  const off = line({ search: '?p=home&batch=0' }); await Promise.all(['a', 'b'].map(t => off.go(R + t + '?select=*'))); assert.equal(off.sent.length, 2); assert.ok(!off.sent.some(x => x.url.endsWith('crm_batch')));
});

test('a live change counts like a save', async () => {
  const L = line(); let cb; const sb = { channel: () => ({ on(type, f, c) { cb = c; return this; }, subscribe() {} }) }; L.watch(sb); let got = 0;
  sb.channel('x').on('postgres_changes', { table: 'briefs' }, () => { got++; }).subscribe(); cb({}); assert.equal(got, 1);
  await Promise.all(['form_leads_v2', 'b'].map(t => L.go(R + t + '?select=*'))); assert.deepEqual(L.sent[0].body.p_fresh, { briefs: 0 });
});
test('a save whose answer is lost still counts; two login tokens never share a request; a wrong number of answers is not used; a function with a filter goes the old way', async () => {
  const L = line(), f0 = L.fetch; await L.go(R + 'x', { method: 'POST', body: '{}' }).catch(() => {}); assert.ok(L.store['beju-crm-saved'].includes('"x"'));
  const H = t => ({ headers: { Authorization: t } }); await Promise.all([L.go(R + 'a?select=*', H('1')), L.go(R + 'b?select=*', H('1')), L.go(R + 'c?select=*', H('2')), L.go(R + 'd?select=*', H('2'))]);
  assert.deepEqual(L.sent.slice(1).map(x => [x.h.get('authorization'), x.body.p_reads.length]), [['1', 2], ['2', 2]]);
  const M = line({ batch: () => new Response('[{"d":[]}]') }); await Promise.all(['a', 'b'].map(t => M.go(R + t + '?select=*'))); assert.equal(M.sent.length, 3);
  assert.equal(L.parse(R + 'rpc/crm_client_owed?limit=1', 'POST', {}), null);
});
