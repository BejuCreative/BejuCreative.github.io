// Run with node --test and jsdom. Supabase and all asset loads are simulated.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {readFileSync} = require('node:fs');
const source = file => readFileSync('crm/' + file, 'utf8');
const dom = () => new JSDOM(source('index.html'), {
  runScripts: 'outside-only', url: 'https://local.test/crm/', pretendToBeVisual: true
}).window;

test('a failed stylesheet is retryable and shared tab assets load once', async () => {
  const w = dom();
  try {
    w.eval(source('lazy.js'));
    const need = w.BEJU_LAZY.need, doc = w.document;
    const css = doc.querySelector('[data-lz=samples-style]');
    const first = need('samples');
    doc.querySelector('script[src^="samples.js"]').onload();
    css.onerror();
    await assert.rejects(first);
    const retry = need('samples');
    assert.equal(css.rel, 'stylesheet');
    css.onload();
    await retry;
    for (const group of ['clients','funnel','perf','expenses']) {
      const loaded = need(group);
      for (const el of doc.querySelectorAll('link[data-lz],script')) el.onload?.();
      await loaded;
    }
    assert.equal(doc.querySelectorAll('script[src^="samples.js"]').length, 1);
    assert.equal(doc.querySelectorAll('link[data-lz$="-style"][rel=lazy]').length, 0);
  } finally { w.close(); }
});

test('Home keeps all messages in order, limits concurrency and coalesces refresh clicks', async () => {
  const w = dom();
  try {
    const profile = { id: 'founder', email: 'tester@example.test', is_admin: true };
    const threads = Array.from({length:6200}, (_,i) => ({
      lead_email:'lead@example.test', at:new Date(1700000000000 + i*60000).toISOString(), direction:i%2?'out':'in'
    }));
    let light = false, pages = 0, active = 0, peak = 0, loads = 0, renders = 0;
    function from(table) {
      let cols, start, end, single, exact;
      const run = async () => {
        if (table === 'profiles') return {data:single ? profile : [profile]};
        if (table === 'pipeline') loads++;
        if (table !== 'threads' || cols.includes('snippet')) return {data:[]};
        pages++; peak = Math.max(++active, peak);
        await new Promise(resolve => setTimeout(resolve, start===1000 ? 20 : 1));
        active--;
        return {data:threads.slice(start,end+1),count:exact ? threads.length : null};
      };
      const q = new Proxy({}, {get(_, key) {
        if (key === 'then') return (yes,no) => run().then(yes,no);
        return (a,b) => {
          if (key === 'range') { start=a; end=b; }
          if (key === 'select') { cols=a; exact=b?.count==='exact'; }
          if (key === 'maybeSingle') single=true;
          return q;
        };
      }});
      return q;
    }
    const observer = class { observe(){} disconnect(){} };
    const rpc = async f => f === 'crm_threads_light' && light ? {data:threads} : {data:null,error:{message:'missing'}};
    const sb = {from, rpc, channel:()=>({on(){return this},subscribe(){}}),
      auth:{onAuthStateChange(){},getSession:async()=>({data:{session:{user:profile}}}),
        mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:'aal2'}})}}};
    Object.assign(w,{BEJU_CRM:{supabaseUrl:'https://local.test',supabaseAnonKey:'fake'},
      supabase:{createClient:()=>sb}, matchMedia:()=>({matches:false,addEventListener(){}}),
      ResizeObserver:observer, IntersectionObserver:observer, scrollTo(){}});
    w.addEventListener('beju-crm:data',()=>renders++);
    const next = () => new Promise(resolve=>w.addEventListener('beju-crm:data',resolve,{once:true}));
    const first = next();
    for (const file of ['metrics.js','crm.js']) w.eval(source(file));
    await first;
    await new Promise(resolve => setImmediate(resolve));
    const data = w.BEJU_CRM_REPLIES;
    assert.equal(data.raw.tlite.length, threads.length);
    assert.ok(data.raw.tlite.every((r,i) => r.at===threads[i].at));
    assert.equal(data.d.speed.n,3100);
    assert.equal(peak,3);
    light = true; const before = pages;   // the one-read RPC works now: same rows, no pages
    const second = next();
    const btn = w.document.querySelector('[data-act=refresh]');
    btn.click(); btn.click();
    await second;
    assert.equal(pages,before);
    assert.ok(w.BEJU_CRM_REPLIES.raw.tlite.length===6200 && w.BEJU_CRM_REPLIES.raw.tlite.every((r,i) => r.at===threads[i].at));
    assert.equal(loads,2);
    assert.equal(renders,2);
  } finally { w.close(); }
});

test('lazy page styles only target their own page roots', () => {
  // Expenses uses class "pf" for "Profit so far"; samples/perf CSS must not restyle it or hide its title.
  for (const [file, tok] of [['samples.css', 'sm'], ['perf.css', 'pf']]) {
    const sel = source(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{[^{}]*\}/g, '{}');
    assert.doesNotMatch(sel, new RegExp('\\.' + tok + '(?![-\\w]|:where\\(#' + tok + '\\))'), file);
  }
  const side = source('side.js');
  assert.match(side, /class="pf /);
  assert.doesNotMatch(side, /id="pf"|id="sm"/);
});
