// 12-22: unsent report drafts of a client without an open order are hidden, never deleted. Nothing here touches the network.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {readFileSync} = require('node:fs');
async function model(orders) {
  const w = new JSDOM('<main></main>', { runScripts: 'outside-only', url: 'https://local.test/crm/' }).window;
  w.BEJU_REPORT = { isV1: () => true }; const day = new Date().toISOString().slice(0, 10), rep = (id, email, status) => ({ id, email, week: day, status, data: { week_end: day } });
  const T = { v_perf_clients: [{ client_email: 'on@x.test' }, { client_email: 'Off@x.test' }], clients: [{ id: 'a', emails: ['on@x.test'] }, { id: 'b', emails: ['OFF@x.test'] }],
    client_reports: [rep(1, 'on@x.test', 'draft'), rep(2, 'off@x.test', 'draft'), rep(3, 'off@x.test', 'draft'), rep(4, 'off@x.test', 'sent')] };
  const q = new Proxy({}, { get: (_, k) => k === 'then' ? (y, n) => Promise.resolve({ data: [] }).then(y, n) : () => q });
  w.eval(readFileSync('crm/perf.js', 'utf8'));
  const d = await w.BEJU_SIDE_PAGES.perf.load({ lc: s => String(s || '').toLowerCase(), sb: () => ({ rpc: async () => ({ data: [] }), from: () => q }),
    all: async t => { if (t === 'order_progress') { if (!orders) throw new Error('no'); return orders; } return T[t] || []; } });
  return Object.fromEntries((d.clients || (d.d && d.d.clients)).map(c => [c.key, c])); }
test('drafts are hidden only for a client with no open order; a sent report stays', async () => {
  const c = await model([{ id: 'o', client_id: 'a', kind: 'monthly', status: 'open', bought: 30 }]);
  assert.equal(c['on@x.test'].st, 'draft'); assert.equal(c['on@x.test'].hid, 0);
  assert.equal(c['off@x.test'].hid, 2); assert.deepEqual([...c['off@x.test'].all].map(r => r.id), [4]); assert.equal(c['off@x.test'].st, 'sent');
});
test('orders that could not be read hide nothing', async () => { const c = await model(null); assert.equal(c['off@x.test'].hid, 0); assert.equal(c['off@x.test'].all.length, 3); });
