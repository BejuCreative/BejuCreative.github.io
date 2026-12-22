const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '../crm/crm.js'), 'utf8');
const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
test('our own test entries never reach a list, and paging still sees the full page', async () => {
  const rows = [...Array(999)].map((_, i) => ({email: `l${i}@x.example`, name: 'Lead'})).concat([{email: 'BEJUSIPE+hqfull1222s@gmail.com', name: 'HQTest'}, {email: 'last@x.example'}, {email: 'b@x.example', name: 'HQTest 2'}, {email: 'bejusipe@gmail.com', name: 'Us'}, {email: null, name: null}]);
  const reads = [], ctx = {window: {}, must: async q => q.rows, sb: {from: t => ({select: () => ({range: (a, b) => { reads.push(t); return {rows: rows.slice(a, b + 1)}; }})})}};
  vm.runInNewContext(cut('const isTestLead', '// Keep lifetime conversation') + ';this.all = all;', ctx);
  const p = await ctx.all('pipeline');
  assert.equal(reads.length, 2); assert.equal(p.length, 1002); assert.ok(p.some(r => r.email === 'last@x.example') && p.some(r => r.email === 'bejusipe@gmail.com'));
  assert.equal((await ctx.all('payments')).length, 1004);
  assert.equal(ctx.window.BEJU_NO_TESTS('today_items', [{title: 'Sample due: HQTest', lead_email: 'bejusipe+hqfull1222s@gmail.com'}, {title: 'Partner', lead_email: null}]).length, 1);
});
