// 12-22: the names on the left of Promise.all must match the reads on the right (calls15 and callTasks were swapped for two days).
const {test} = require('node:test'); const assert = require('node:assert/strict'); const {readFileSync} = require('node:fs');
test('Today: every read lands in its own name', () => {
  const s = readFileSync('crm/ops.js', 'utf8'), i = s.indexOf('const [clients, orders, payments'), names = s.slice(s.indexOf('[', i) + 1, s.indexOf(']', i)).split(',').map(x => x.trim());
  const j = s.indexOf('Promise.all([', i) + 13, body = s.slice(j, s.indexOf('\n  ]);', j)), reads = [...body.matchAll(/^ {4}(A\.all|sb\.rpc|window\.)[^\n]*/gm)].map(m => m[0]);
  assert.equal(names.length, reads.length);
  for (const [n, re] of [['clients', /"clients"/], ['calls', /"calls"/], ['callTasks', /"call_tasks"/], ['calls15', /"calls".*15 \* DAY/], ['promises', /"promises"/], ['fxCalls', /"fathom_calls"/], ['syncOut', /"sync_status"/], ['readyLeads', /crm_ready_leads/], ['fresh', /crm_fresh_shorts/], ['noResult', /BEJU_CALLS_OPEN/]]) assert.match(reads[names.indexOf(n)], re, n);
});
