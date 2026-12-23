// node --test tests/audit-money.test.cjs   No packages, no network. The numbers in the audit report: price keys, one row for low prices, 90 days, no dots, old server.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync: read } = require('node:fs');
const vm = require('node:vm');
const A = read('audit/index.html', 'utf8'), P = read('sample/index.html', 'utf8');
const cut = (s, from, to) => { const i = s.indexOf(from), j = s.indexOf(to, i); assert.ok(i > 0 && j > i, from); return s.slice(i, j); };
const LOW = { 'under150': 'Under $150', '150-299': '$150 to $299', '300-499': '$300 to $499' };
const load = (S = {}) => { const w = vm.createContext({ S, NOTE: '', avatar: () => '', who1: () => '' });
  vm.runInContext(`const isV2 = r => !!(r && r.version === 2 && r.reach && r.total);${cut(A, '  const usd = n', '  const thumb =')}${cut(A, '  const lead = t', '  const isV2')}${cut(A, '  const pct = x', '  const NOTE')}${cut(A, '  function renderTop', '  // v5: the locked part')}
    Object.assign(globalThis, { mathRows, reachRows, renderTop, usd });`, w); return w; };
const side = (l, m) => ({ possible_leads: l, missed_leads: l, calls: 1.2, clients: 0.24, money: m });
const report = (math = {}, channel = {}, o = {}) => ({ version: 2, no_price: false, headline_leak: 'x', channel: { name: 'Chan', long_last_90d: 9, shorts_last_90d: 2, ...channel },
  math: { source: 'channel', views_per_video: 1000, videos_per_month: 4, monthly_views: 4000, price_mid: 225, price_label: '$150–$299', leak_factor: 0.85, low: side(20, 750), high: side(40, 900), assumptions: { captureLow: .006, captureHigh: .012, bookLow: .08, bookHigh: .12, closeLow: .15, closeHigh: .25 }, ...math },
  reach: { shorts_known: true, shorts_last_90d: 2, shorts_per_month_now: 0.7, plan_per_month: 30, extra_shorts_per_month: 29.3, views_per_short: { low: 200, high: 300 }, extra_monthly_views: { low: 5860, high: 8790 }, low: side(9, 300), high: side(20, 500),
    assumptions: { shorts_capture_low: .0015, shorts_capture_high: .004, book_low: .08, book_high: .12, close_low: .15, close_high: .25 } }, total: { low: 1050, high: 1400 }, ...o });

test('the price question has the three low answers with their words, and the old key is gone from it', () => {
  const q = cut(A, 'data-key="price"', '</section>'), got = [...q.matchAll(/data-v="([^"]+)"><span class="t num">([^<]+)<\/span><kbd>(\d)/g)].map(m => m.slice(1));
  assert.deepEqual(got.slice(0, 3).map(([k, t]) => [k, t]), Object.entries(LOW)); assert.deepEqual(got.map(x => x[0]).slice(3), ['500-2k', '2k-5k', '5k+']); assert.deepEqual(got.map(x => +x[2]), [1, 2, 3, 4, 5, 6]);
});
test('the sample form knows every price key of the audit, the old one too', () => {
  const PRICE = vm.runInNewContext(`(${cut(P, 'const PRICE = ', ';').slice(14)})`); for (const k of [...Object.keys(LOW), 'under500', '500-2k', '2k-5k', '5k+']) assert.ok(PRICE[k], k); assert.equal(PRICE.under500, 'Under $500');
});
test('low price: one row "Would buy" with its rate; any other price and an old report: the two call rows', () => {
  const w = load(), low = report({ direct: true }), old = report({ price_mid: 300, price_label: 'under $500' });
  assert.match(w.reachRows(old), /0\.15%–0\.4% of new viewers/); assert.match(w.mathRows(old), /0\.6%–1\.2% of viewers/);
  for (const f of [w.mathRows, w.reachRows]) {
    assert.match(f(low), /Would buy<em>1\.2%–3% of new leads, our estimate<\/em><\/span><span>0\.24 – 0\.24/); assert.doesNotMatch(f(low), /call|client/);
    assert.doesNotMatch(f(old), /Would buy/); assert.match(f(old), /Would book a call.*Would become clients/s);
  }
});
test('the 85% is called a guess; a report without the number says nothing about it', () => {
  const w = load(); assert.match(w.mathRows(report()), /our guess: 85% of these/); assert.match(w.mathRows(report({ leak_factor: 1 })), /our guess: all of these/); assert.doesNotMatch(w.mathRows(report({ leak_factor: undefined })), /guess|NaN|undefined/);
});
test('no connection is told apart from our server in every browser, not only in Chrome', async () => {
  const src = cut(A, '  async function call(body, ms) {', '\n  }\n') + '\n  }', says = async f => { const w = vm.createContext({ API: '', AbortController, setTimeout, clearTimeout, fetch: f }); vm.runInContext(src + '; globalThis.call = call', w); return w.call({}, 1000).then(() => 'ok', e => e.message); };
  for (const m of ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.']) assert.equal(await says(async () => { throw new TypeError(m); }), 'network', m);
  assert.equal(await says(async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); }), 'timeout');
  assert.equal(await says(async () => ({ ok: false, json: async () => ({ error: 'busy' }) })), 'busy'); assert.equal(await says(async () => ({ ok: false, json: async () => { throw new SyntaxError('html'); } })), 'server');
});
test('lever 2 says when it is held down', () => { const w = load(), r = report(); assert.doesNotMatch(w.reachRows(r), /Held down/); r.reach.capped = true; assert.match(w.reachRows(r), /Held down on purpose/); });
test('90 days only when 90 days were read', () => {
  const S = {}, w = load(S), top = c => { S.report = report({}, c); const el = { dataset: {} }; w.renderTop(el); return el.innerHTML + w.reachRows(S.report); };
  assert.match(top({}), /in the last 90 days.*in the last 90 days/s); const t = top({ last_uploads: 200 }); assert.match(t, /in your last 200 uploads.*in your last 200 uploads/s); assert.doesNotMatch(t, /90 days/);
});
test('before the email: the low number, words for the rest, no dots', () => {
  const S = { report: { locked: true, top: { kind: 'usd', low: 1050 }, headline_leak: 'x' } }, w = load(S), el = { dataset: {} }; w.renderTop(el);
  assert.match(el.innerHTML, /from<.*\$1,050.*The full range opens with your report/s); assert.doesNotMatch(el.innerHTML, /●|lockd|>to</); assert.doesNotMatch(A, /●|lockd/);
});
test('an old saved report shows its stored total', () => { const S = { report: report({}, {}, { total: { low: 1100, high: 1500 } }) }, w = load(S), el = { dataset: {} }; w.renderTop(el); assert.match(el.innerHTML, /\$1,100 to \$1,500/); });
test('a server that does not know the low prices yet: once more with the old answer; any other error stays an error', async () => {
  const code = cut(A, '      const ask = o =>', '      const minShow'), run = async (price, fail) => { const sent = [];
    const call = async b => { sent.push(b.answers.price); const e = fail(b.answers.price); if (e) throw new Error(e); return { report: 1 }; };
    let err = ''; await vm.runInNewContext(`(async () => { ${code} return d; })()`, { S: { link: 'l', views: '', answers: { price } }, call }).catch(e => { err = e.message; }); return [sent, err]; };
  const OLD = p => LOW[p] ? 'bad_price' : '';
  for (const k of Object.keys(LOW)) { assert.deepEqual(await run(k, OLD), [[k, 'under500'], '']); assert.deepEqual(await run(k, () => ''), [[k], '']); assert.deepEqual(await run(k, () => 'busy'), [[k], 'busy']); }
  assert.deepEqual(await run('under500', () => ''), [['under500'], '']); assert.deepEqual(await run('5k+', () => 'bad_price'), [['5k+'], 'bad_price']);
});
test('no word on the changed lines that we never use', () => {
  const t = cut(A, '<details class="method"', '</details>') + cut(A, 'const NOTE', ';') + cut(A, '$("#howRead").textContent', '$("#howHeld")') + cut(A, 'data-key="price"', '</section>');
  assert.doesNotMatch(t, /\b(free|clips?|moment|winner|promises?|guarantee\w*|AI)\b|—/i);
});
