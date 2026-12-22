// 12-22 (Hub): the "alerts are off" line on Today, the switched-off phone, and the new guide lead switch (crm/push.js).
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {readFileSync} = require('node:fs');
const src = readFileSync('crm/push.js', 'utf8');
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)', MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
const tick = (n = 60) => new Promise(r => setTimeout(r, n));
// one fake device: rows = push_subs of this founder, sub = the browser's subscription
async function device({ua, standalone = true, perm = 'granted', endpoint = null, rows = [], fail = false}) {
  const w = new JSDOM('<!doctype html><div id="app"></div><div id="push-line" hidden></div>', {runScripts: 'outside-only', url: 'https://local.test/crm/'}).window, log = [];
  Object.defineProperty(w.navigator, 'userAgent', {value: ua}); Object.defineProperty(w.navigator, 'standalone', {value: standalone});
  const mk = ep => ({endpoint: ep, toJSON: () => ({endpoint: ep, keys: {p256dh: 'p', auth: 'a'}}), unsubscribe: async () => { log.push('unsubscribe ' + ep); cur = null; }});
  let cur = endpoint ? mk(endpoint) : null, n = 0;
  const reg = {pushManager: {getSubscription: async () => cur, subscribe: async () => { log.push('subscribe'); return cur = mk('https://new/' + ++n); }}};
  Object.defineProperty(w.navigator, 'serviceWorker', {value: {register: async () => reg, ready: Promise.resolve(reg), addEventListener() {}}});
  w.PushManager = function () {}; w.Notification = {permission: perm, requestPermission: async () => perm}; w.matchMedia = () => ({matches: standalone});
  w.BEJU_CRM = {vapidPublicKey: 'AAAA'};
  w.BEJU_CRM_SB = {
    from: () => ({select: () => { const q = {eq: (c, v) => ({maybeSingle: async () => fail ? {error: {message: 'x'}} : {data: rows.find(r => r.endpoint === v) || null}}), limit: async () => ({error: fail ? {message: 'x'} : null}),
      then: f => f(fail ? {error: {message: 'x'}} : {data: rows})}; return q; }}),
    rpc: async (f, a) => { log.push(['save', a.p_endpoint, a.p_events]); const row = {endpoint: a.p_endpoint, user_agent: ua, disabled_at: null, events: a.p_events || ['money', 'guide_lead']}; rows.push(row); return {data: row}; }};
  w.eval(src); w.dispatchEvent(new w.Event('beju-crm:data')); await tick();
  return {w, log, rows, line: w.document.getElementById('push-line')};
}
const OFF = {endpoint: 'https://old/1', user_agent: IPHONE, disabled_at: '2026-12-15T16:05:03Z', events: ['money']}, ON = {endpoint: 'https://ok/1', user_agent: IPHONE, disabled_at: null, events: ['money']};

test('a phone the sender switched off shows the line, is not switched on silently, and Turn on gets a new address', async () => {
  const x = await device({ua: IPHONE, endpoint: 'https://old/1', rows: [{...OFF}]});
  assert.equal(x.line.hidden, false); assert.match(x.line.textContent, /Alerts are off on this phone\.\s*Turn on/);
  assert.deepEqual(x.log, []);   // nothing saved by itself
  x.line.querySelector('[data-push="enable"]').click(); await tick();
  assert.deepEqual(x.log.slice(0, 3), ['unsubscribe https://old/1', 'subscribe', ['save', 'https://new/1', ['money']]]);   // keeps the switches
  assert.equal(x.line.hidden, true);
});
test('Turn on tapped while a status read runs: still a new address, never the old one saved again', async () => {
  const x = await device({ua: IPHONE, endpoint: 'https://old/1', rows: [{...OFF}]});
  x.w.BEJU_PUSH.refresh(); x.line.querySelector('[data-push="enable"]').click(); await tick();
  assert.ok(x.log.some(l => l === 'subscribe')); assert.ok(!x.log.some(l => Array.isArray(l) && l[1] === 'https://old/1'));
});
test('a working phone keeps quiet when a later status read fails', async () => {
  const x = await device({ua: IPHONE, endpoint: 'https://ok/1', rows: [{...ON}]}), from = x.w.BEJU_CRM_SB.from;
  x.w.BEJU_CRM_SB.from = () => { throw new Error('net'); }; await x.w.BEJU_PUSH.refresh(); assert.equal(x.line.hidden, true); x.w.BEJU_CRM_SB.from = from;
});
test('a working phone shows nothing; a phone without a subscription shows the line', async () => {
  assert.equal((await device({ua: IPHONE, endpoint: 'https://ok/1', rows: [{...ON}]})).line.hidden, true);
  assert.equal((await device({ua: IPHONE, rows: []})).line.hidden, false);
});
test('blocked in the phone settings: says where, no button', async () => {
  const x = await device({ua: IPHONE, perm: 'denied', rows: []});
  assert.match(x.line.textContent, /blocked on this phone/); assert.equal(x.line.querySelector('button'), null);
});
test('computer: only when no phone is on, with the date', async () => {
  assert.equal((await device({ua: MAC, rows: [{...OFF}, {...ON}]})).line.hidden, true);
  const x = await device({ua: MAC, rows: [{...OFF}]});
  assert.match(x.line.textContent, /no alerts since 15 December/); assert.equal(x.line.querySelector('button'), null);
});
test('a failed read shows nothing, never a wrong "off"', async () => { assert.equal((await device({ua: MAC, rows: [], fail: true})).line.hidden, true); assert.equal((await device({ua: IPHONE, rows: [], fail: true})).line.hidden, true); });
test('the new switch is in the list', () => { assert.match(src, /\["guide_lead", "New guide lead"/); });
