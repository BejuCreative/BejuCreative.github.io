// 12-19 CRM redesign phase 1: the grouped menu must keep every old page link and badge id, and hub.js must register its pages.
// Run with node --test (jsdom).
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {readFileSync} = require('node:fs');
const html = readFileSync('crm/index.html', 'utf8');

test('every old ?p= page and badge keeps its menu entry', () => {
  const doc = new JSDOM(html).window.document;
  const navs = new Set([...doc.querySelectorAll('#snav a[data-nav]')].map(a => a.dataset.nav));
  // 12-19 SIMAS: Classic pages left the main menu; a page may live in a second sidebar (side.js SUBNAV) instead.
  // Classic home ('dashboard') and Active now ('active') were removed from menus on purpose; their ?p= links still route.
  const side = require('fs').readFileSync(require('path').join(__dirname, '..', 'crm', 'side.js'), 'utf8');
  for (const m of side.matchAll(/\["[^"\]]+", "([a-z]+)", "/g)) navs.add(m[1]);
  for (const p of ['approvals', 'expenses', 'email', 'clients', 'funnel', 'samples', 'perf', 'weekly', 'todos', 'ghl', 'ai', 'slack',
    'overview', 'contacts', 'obligations', 'supervisor', 'automations', 'activity', 'integrations']) assert.ok(navs.has(p), 'menu lost ' + p);
  for (const id of ['sn-approvals-n', 'sn-todo-n', 'sn-talk-li', 'sn-tog', 'sn-menu', 'sn-scrim', 'sn-live']) assert.ok(doc.getElementById(id), 'missing #' + id);
  const scripts = [...doc.querySelectorAll('script[src]')].map(s => s.getAttribute('src').split('?')[0]);
  assert.ok(scripts.indexOf('hub.js') > -1 && scripts.indexOf('hub.js') < scripts.indexOf('side.js'), 'hub.js must load before side.js');
});

test('hub.js registers its pages and never writes', () => {
  const w = new JSDOM('<!doctype html><div id="app" hidden></div>', {runScripts: 'outside-only', url: 'https://local.test/crm/'}).window;
  try {
    w.eval(readFileSync('crm/hub.js', 'utf8'));
    for (const p of ['overview', 'supervisor', 'automations', 'activity', 'obligations', 'integrations']) {
      const x = w.BEJU_SIDE_PAGES[p];
      assert.ok(x && x.title && x.head && typeof x.load === 'function' && typeof x.view === 'function', 'page ' + p);
    }
    assert.equal(typeof w.BEJU_PAL_MORE, 'function');
    assert.deepEqual([...w.BEJU_PAL_MORE('a')], []);   // under 2 characters: no query
  } finally { w.close(); }
  const src = readFileSync('crm/hub.js', 'utf8');
  assert.doesNotMatch(src, /\.(insert|update|upsert|delete)\(/, 'hub.js must stay read-only');
});
