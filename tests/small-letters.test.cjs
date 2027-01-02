// node --test tests/small-letters.test.cjs   No packages, no network. The 404 page sends /Sample to /sample, and never off our site.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync: read } = require('node:fs');
const { execFileSync } = require('node:child_process');
const vm = require('node:vm');
const HOME = 'https://bejucreative.digital', page = read('404.html', 'utf8');
const script = page.slice(page.indexOf('<script>') + 8, page.indexOf('</script>'));
// what the browser makes of the address first (new URL), then our script. '' = it stays on the 404 page
const go = typed => { const u = new URL(HOME + typed), to = [];
  vm.runInNewContext(script, { location: { origin: u.origin, pathname: u.pathname, search: u.search, hash: u.hash, replace: x => to.push(x) } }); assert.ok(to.length < 2); return to[0] ?? ''; };

test('a capital goes to the same address in small letters', () => {
  for (const [a, b] of [['/SAMPLE', '/sample'], ['/Sample', '/sample'], ['/Sample/', '/sample/'], ['/AUDIT', '/audit'], ['/Playbook', '/playbook'], ['/YT', '/yt'], ['/TT', '/tt'], ['/Engine/Open/', '/engine/open/'], ['/Terms.HTML', '/terms.html']]) assert.equal(go(a), HOME + b, a);
});
test('the ? and the # stay exactly as typed', () => {
  assert.equal(go('/Sample?src=Apply&n=Ann%20Lee&t=AbC%2FdE'), HOME + '/sample?src=Apply&n=Ann%20Lee&t=AbC%2FdE');
  assert.equal(go('/YT?v=V016#Part-Two'), HOME + '/yt?v=V016#Part-Two');
  assert.equal(go('/Audit#R=AbC'), HOME + '/audit#R=AbC');
});
test('small already: nothing happens, whatever stands in the ? or #', () => {
  for (const a of ['/', '/not-here', '/sample/?src=APPLY#Top', '/caf%C3%A9', '/Ä', '/a%2Fb', '/100%25']) assert.equal(go(a), '', a);
});
test('never twice: the new address is left alone', () => {
  for (const a of ['/SAMPLE', '/Not-Here/', '/Caf%C3%A9', '/%Zz', '/100%AB', '/İ', '//Other.com', '/A%2fB']) { const to = go(a); assert.equal(to && go(to.slice(HOME.length)), '', a); }
});
test('never to another website', () => {
  for (const a of ['//Other.com', '//Other.com/Path', '/\\Other.com', '\\\\Other.com', '/\\/Other.com', '///Other.com', '/%5COther.com', '/%2F%2FOther.com', '/@Other.com', '/.Other.com', '/..//Other.com', '/Https://Other.com', '/JavaScript:alert(1)', '//User:Pass@Other.com', '/\t/Other.com', '//Other.com?x=//Evil.com#//Evil.com'])
    { const to = go(a); assert.ok(to, a); assert.equal(new URL(to).origin, HOME, a); assert.ok(to.startsWith(HOME + '/'), a); }
});
test('it stands before the styles, once, and nothing else in the page changed its place', () => {
  assert.ok(page.indexOf('location.replace(') < page.indexOf('rel="stylesheet"') && page.indexOf('location.replace(') < page.indexOf('<style>') && page.indexOf('location.replace(') < page.indexOf('rel="preload"'));
  assert.equal(page.split('location.replace(').length, 2);
});
test('every folder of ours is in small letters, so nobody is sent past a real page', () => {
  const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter(f => f.endsWith('.html') && !/^(backend|supabase|tests)\//.test(f));
  assert.ok(files.length > 50); assert.deepEqual(files.filter(f => /[A-Z]/.test(f)), []);
});
