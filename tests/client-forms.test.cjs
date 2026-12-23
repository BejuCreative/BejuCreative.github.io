// node --test tests/client-forms.test.cjs (requires jsdom). No external resources.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync: read } = require('node:fs');
const { JSDOM } = require('jsdom');
const tick = () => new Promise(resolve => setImmediate(resolve));
function page(route, draft = {}) {
  const html = read(route.split(/[?#]/)[0] + '/index.html', 'utf8');
  const w = new JSDOM(html, { url: 'https://local.test/' + route, runScripts: 'outside-only' }).window;
  const calls = [];
  w.scrollTo = () => {};
  w.fetch = async (url, opts) => {
    calls.push({ url, ...opts });
    if (w.down) throw new TypeError('network');
    return { ok: w.ok, status: w.code ?? (w.ok ? 200 : 500),
      json: async () => { if (w.receipt === undefined) throw new SyntaxError('html'); return w.receipt; } };
  };
  Object.assign(w.localStorage, draft);
  w.eval(read('client-forms.js', 'utf8'));
  const scripts = w.document.querySelectorAll('script');
  w.eval(scripts[scripts.length - 1].textContent);
  const el = s => w.document.querySelector(s);
  return { w, el, calls, form: el('#f'), btn: el('#next, [type=submit]') };
}
const email = 'tester@example.test';
const intake = c => /brief-intake$/.test(c.url), mirror = c => /formResponse$/.test(c.url);
const FORMS = [
  ['start?n=Test&e=' + email + '&c=youtube.com/@test', 'start', { notes: 'Monday', pick_for_us: true }, 0, false],   // 12-23: email and channel are required
  // 12-21: your-style/ is now a redirect to /sample/ (0e04a36, Benas), so its form cases are gone; /sample/ needs its own test.
  // 12-21: apply/ (and apply/#refer) redirect to /sample/ too (366e45e, Benas), so those cases are gone as well.
];
function opener(route, type, fields, steps) {
  return draft => {
    const p = page(route, draft);
    p.done = () => !!p.el(type === 'start' ? '#done.show' : type === 'your-style' ? '#done:not([hidden])' : '.done.on');
    p.fill = (checkOnly, extra = {}) => {
      for (const [k,v] of Object.entries({ ...fields, ...extra })) {
        const field = p.el('[name="' + k + '"]'), prop = v === true ? 'checked' : 'value';
        if (checkOnly) assert.equal(field[prop], v);
        else field[prop] = v;
      }
      for (let i=0; i<steps; i++) p.btn.click();
    };
    return p;
  };
}

for (const [route, type, fields, steps, crm] of FORMS.filter(f => f[4])) {
  const open = opener(route, type, fields, steps);
  test(type + ': CRM outage mirrors once, keeps the draft, and a dup receipt counts as saved', async () => {
    let p = open();
    p.fill(false);
    p.w.ok = false; p.w.receipt = {ok:false, error:'store'};
    p.btn.click(); p.btn.click(); await tick();
    assert.deepEqual(p.calls.map(c => intake(c) ? 'crm' : mirror(c) ? 'sheet' : '?'), ['crm', 'sheet']);
    assert.equal(p.done(), false);
    assert.match(p.el('#status').textContent, /team@bejucreative.com/);
    const saved = {...p.w.localStorage};
    assert.equal(Object.keys(saved).length, 1);
    p.w.close();
    p = open(saved);
    p.fill(true);
    p.w.ok = true;
    for (const receipt of [{}, {ok:false}, null, undefined]) {   // unconfirmed 200s: still not saved, never a second sheet copy
      p.w.receipt = receipt;
      p.btn.click(); await tick();
      assert.equal(p.done(), false);
      assert.equal(p.w.localStorage.length, 1);
    }
    p.w.down = true;
    p.btn.click(); await tick();
    assert.equal(p.done(), false);
    p.w.down = false;
    p.w.receipt = {ok:true, dup:true};
    p.btn.click(); await tick();
    assert.equal(p.done(), true);
    assert.equal(p.w.localStorage.length, 0);
    assert.equal(p.calls.length, 6);
    assert.ok(p.calls.every(intake));
    for (const c of p.calls) {
      const data = JSON.parse(c.body);
      assert.equal(data.email, email);
      assert.equal(data.form_type, type);
    }
    p.w.close();
  });

  test(type + ': a confirmed save mirrors to the sheet; 4xx and bad emails never do', async () => {
    let p = open();
    p.fill(false);
    p.w.ok = false; p.w.code = 400; p.w.receipt = {ok:false, error:'email'};
    p.btn.click(); await tick();
    assert.equal(p.calls.length, 1);
    assert.match(p.el('#status').textContent, /Check your email address/);
    p.w.code = 403; p.w.receipt = {ok:false, error:'origin'};
    p.btn.click(); await tick();
    assert.equal(p.calls.length, 2);
    p.w.ok = true; p.w.code = 200; p.w.receipt = {ok:true};
    p.btn.click(); await tick();
    assert.equal(p.done(), true);
    assert.deepEqual(p.calls.slice(2).map(c => intake(c) ? 'crm' : 'sheet'), ['crm', 'sheet']);
    p.w.close();
    // a first-try dup receipt (same email < 1 min ago) is a save and feeds the sheet once
    p = open();
    p.fill(false);
    p.w.ok = true; p.w.receipt = {ok:true, dup:true};
    p.btn.click(); await tick();
    assert.equal(p.done(), true);
    assert.deepEqual(p.calls.map(c => intake(c) ? 'crm' : 'sheet'), ['crm', 'sheet']);
    p.w.close();
    // gateway 429 is CRM trouble, not a refusal: the sheet still gets the answers
    p = open();
    p.fill(false);
    p.w.ok = false; p.w.code = 429; p.w.receipt = undefined;
    p.btn.click(); await tick();
    assert.equal(p.done(), false);
    assert.deepEqual(p.calls.map(c => intake(c) ? 'crm' : 'sheet'), ['crm', 'sheet']);
    p.w.close();
    // honeypot filled: nothing sent, answers kept, failure shown
    p = open();
    p.fill(false);
    p.el('[name=website_url]').value = 'x';
    p.btn.click(); await tick();
    assert.equal(p.calls.length, 0);
    assert.equal(p.done(), false);
    assert.equal(p.w.localStorage.length, 1);
    assert.match(p.el('#status').textContent, /didn't send/);
    p.w.close();
    if (type !== 'apply') return;
    p = open();
    p.fill(false, { email: 'name@domain.c' });
    p.btn.click(); await tick();
    assert.equal(p.calls.length, 0);
    assert.match(p.el('#status').textContent, /Check your email address/);
    p.w.close();
  });
}

test.skip('long answers are trimmed for the CRM only and never block the form (your-style/ is a redirect since 0e04a36)', async () => {
  const p = opener('your-style?e=' + email, 'your-style', {}, 0)();
  const long = ('He said "go"\n').repeat(400);
  p.el('[name=goal]').value = long; p.el('[name=brand]').value = long;
  p.el('[name=phone]').value = '+1 555 123 4567';
  const typed = p.el('[name=brand]').value.trim();   // text inputs drop newlines
  assert.ok(typed.length > 1500);
  p.w.ok = true; p.w.receipt = {ok:true};
  p.btn.click(); await tick();
  assert.equal(p.done(), true);
  const [crm, sheet] = p.calls;
  assert.ok(intake(crm) && mirror(sheet));
  const data = JSON.parse(crm.body);
  assert.equal(data.brand, typed.slice(0, 1500));
  assert.equal(data.goal, typed.slice(0, 600));
  assert.equal(new URLSearchParams(sheet.body.toString()).get('entry.426765624'), typed);
  // Escaped quotes and newlines in every mapped answer still fit the server's 12000-char body cap; unmapped keys are dropped.
  const all = Object.fromEntries(['name','phone','channel_url','sells','cadence','need','video','timestamp','goal','captions','graphics','brand','reference','source','notes']
    .map(k => [k, ('"\n\\').repeat(2000)]));
  const body = p.w.BejuForms.crmBody({ ...all, email }, 'apply');
  assert.ok(body.length <= 12000, 'body ' + body.length);
  const parsed = JSON.parse(body);
  assert.equal(parsed.email, email);
  assert.equal(parsed.notes, undefined);
  assert.ok(parsed.brand.length <= 1500 && parsed.goal.length <= 600 && parsed.goal.length > 100);
  p.w.close();
});

for (const [route, type, fields, steps] of FORMS.filter(f => !f[4])) test(type + ' stays Google-Form-only (no CRM brief ping) and keeps answers on failure', async () => {
  const open = opener(route, type, fields, steps);
  let p = open();
  p.fill(false);
  p.w.down = true;
  p.btn.click(); p.btn.click(); await tick();
  assert.equal(p.calls.length, 1);
  assert.equal(p.done(), false);
  assert.match(p.el('#status').textContent, /team@bejucreative.com/);
  const saved = {...p.w.localStorage};
  assert.equal(Object.keys(saved).length, 1);
  p.w.close();
  p = open(saved);
  p.fill(true);
  p.w.down = false;
  p.btn.click(); await tick();
  assert.equal(p.done(), true);
  assert.equal(p.w.localStorage.length, 0);
  assert.equal(p.calls.length, 1);
  assert.ok(mirror(p.calls[0]) && !p.calls.some(intake));
  p.w.close();
});

test('start without an email or a channel stops at the field, says why and sends nothing', async () => {
  for (const [query, says, goes] of [
    ['', /your email and the link to your channel/, 'email'],
    ['?c=youtube.com/@test', /add your email/, 'email'],
    ['?e=name@domain', /doesn't look right.*link to your channel/, 'email'],
    ['?e=name@domain&c=youtube.com/@test', /doesn't look right/, 'email'],
    ['?e=' + email, /link to your channel/, 'client'],
    ['?e=' + email + '&c=%20', /link to your channel/, 'client'],
    ['?e=' + email + '&c=Acme%20Coaching', /link to your channel/, 'client'],   // a link we sent with a name in it: they add the channel
  ]) {
    const p = page('start' + query);
    p.btn.click(); await tick();
    assert.equal(p.calls.length, 0, query);
    assert.equal(p.w.localStorage.length, 0, query);
    assert.equal(p.el('#done.show'), null, query);
    assert.equal(p.el('#need').hidden, false, query);
    assert.match(p.el('#need').textContent, says, query);
    assert.equal(p.w.document.activeElement.name, goes, query);
    p.w.close();
  }
  const p = page('start?n=Test&e=' + email + '&c=youtube.com/@acme');   // the link we email carries the channel: that passes
  p.btn.click(); await tick();
  assert.equal(p.calls.length, 1);
  assert.ok(mirror(p.calls[0]));
  assert.equal(p.calls[0].body.get('entry.477819847'), email);
  assert.equal(p.calls[0].body.get('entry.829587851'), 'youtube.com/@acme');
  assert.ok(p.el('#done.show'));
  assert.equal(p.el('.hero .lede').hidden, true);   // "a few quick questions" is over
  p.w.close();
  for (const [typed, passes] of [['Acme Coaching', false], ['Acme Inc.', false], ['@acme', true], ['acme.com', true], ['youtube.com/@acme', true]]) {   // typed by hand: a link or an @name
    const t = page('start?e=' + email);
    t.el('[name=client]').value = typed;
    t.btn.click(); await tick();
    assert.equal(t.calls.length, passes ? 1 : 0, typed);
    assert.equal(t.el('#need').hidden, passes, typed);
    t.w.close();
  }
});

test('start keeps what they type through a reload and forgets it once it is sent', async () => {
  let p = page('start?e=' + email);
  p.el('[name=client]').value = 'youtube.com/@test'; p.el('[name=notes]').value = 'Monday'; p.el('[name=pick_for_us]').checked = true;
  p.el('[name=notes]').dispatchEvent(new p.w.Event('input', { bubbles: true }));
  const kept = { ...p.w.localStorage };
  assert.equal(Object.keys(kept).length, 1);
  p.w.close();
  p = page('start?e=' + email, kept);
  assert.equal(p.el('[name=client]').value, 'youtube.com/@test');
  assert.equal(p.el('[name=notes]').value, 'Monday');
  assert.equal(p.el('[name=pick_for_us]').checked, true);
  assert.equal(p.el('#status').hidden, true);   // a kept draft is not a failed send
  const other = page('start?n=Test&e=' + email + '&c=youtube.com/@other', kept);   // a newer link: its own name and channel count
  assert.equal(other.el('[name=client]').value, 'youtube.com/@other');
  assert.equal(other.el('[name=name]').value, 'Test');
  other.w.close();
  p.btn.click(); await tick();
  assert.ok(p.el('#done.show'));
  assert.equal(p.w.localStorage.length, 0);
  p.w.close();
});

test('start: answers kept after a failed send show under their own link only, also without an email in it', async () => {
  const link = 'start?n=Test&c=youtube.com/@test';
  let p = page(link);
  p.el('[name=email]').value = email; p.el('[name=phone]').value = '+370123';
  p.w.down = true; p.btn.click(); await tick();
  assert.match(p.el('#status').textContent, /That didn't send/);
  const kept = { ...p.w.localStorage };
  assert.ok(Object.keys(kept).length);
  p.w.close();
  for (const query of ['?n=Other&c=youtube.com/@other', '?paid=1', '']) {
    const other = page('start' + query, kept);
    assert.equal(other.el('[name=email]').value, '', query);
    assert.equal(other.el('[name=phone]').value, '', query);
    assert.equal(other.el('#status').hidden, true, query);
    other.w.close();
  }
  p = page(link, kept);
  assert.equal(p.el('[name=email]').value, email);
  p.btn.click(); await tick();
  assert.ok(p.el('#done.show'));
  assert.equal(p.w.localStorage.length, 0);
  p.w.close();
});

test('portal profile requires a returned row and never stores passwords', async () => {
  const w = new JSDOM(read('portal/index.html', 'utf8'), {
    url: 'https://local.test/portal/#/account', runScripts: 'outside-only', pretendToBeVisual: true
  }).window;
  try {
    w.scrollTo = () => {};
    w.BEJU_PORTAL = {open:true};
    const user = {id:'abc', email, name:'Test', phone:'123456789', channel:'https://example.test'};
    let result = {data:null};
    const query = {
      select(){return this}, eq(){return this}, update(){return this}, abortSignal(){return this},
      maybeSingle: async () => ({data:user}), single: async () => result,
    };
    w.supabase = {createClient: () => ({
      auth: {onAuthStateChange(){}, getSession: async () => ({data:{session:{user}}})},
      channel: () => ({on(){return this}, subscribe(){return this}}), from: () => query
    })};
    for (const f of ['client-forms.js','portal/portal.js']) w.eval(read(f,'utf8'));
    await tick();
    const el = s => w.document.querySelector(s);
    el('#pw1').value = 'unrelated';
    el('[name=sells]').checked = el('[name=frequency]').checked = true;
    const btn = el('#acc button[type=submit]'), label = btn.textContent;
    el('#acc button').click(); await tick();
    assert.match(el('#acc .err').textContent, /Tap to retry/);
    assert.equal(btn.textContent, 'Tap to retry');
    assert.ok(!JSON.stringify(w.localStorage).includes('unrelated'));
    el('#acc button').click(); await tick();   // a second failure keeps the retry label
    assert.equal(btn.textContent, 'Tap to retry');
    result = {data:{id:'abc'}};
    el('#acc button').click(); await tick();
    assert.equal(w.localStorage.length, 0);
    assert.equal(el('#acc .err').textContent, '');
    assert.equal(btn.textContent, label);   // never stuck on "Tap to retry"
    // 23505 = it already exists: clear the draft, say so, and show the fresh page
    result = {error:{code:'23505', message:'duplicate key'}};
    el('#acc button[type=submit]').click(); await tick(); await tick();
    assert.equal(w.localStorage.length, 0);
    assert.match(el('#toast').textContent, /already sent/);
    assert.equal(el('#acc .err').textContent, '');
    assert.equal(el('#acc button[type=submit]').textContent, label);
  } finally { w.close(); }
});

test('email-tap never auto-submits and needs a confirmed upsert', async () => {
  const w = new JSDOM(read('t/index.html','utf8'), {
    url:'https://local.test/t/?k='+'0'.repeat(24)+'&c=prices', runScripts:'outside-only'
  }).window;
  try {
    let calls=0, receipt={}, press, now=0;
    w.Date.now=()=>now;
    w.fetch=async()=>{calls++;return {ok:true,json:async()=>receipt}};
    const btn=w.document.querySelector('#yes');
    btn.addEventListener=(event,listener)=>{if(event==='click')press=listener};
    w.eval(w.document.querySelector('script').textContent);
    now=800;
    await press({isTrusted:false});
    assert.equal(calls,0);
    await press({isTrusted:true});
    assert.equal(btn.textContent,'Tap to retry');
    assert.equal(w.localStorage.length,1);
    receipt={first:'Test',owner:'Team'};
    await press({isTrusted:true});
    assert.ok(btn.hidden);
    assert.equal(w.localStorage.length,0);
  } finally {w.close();}
});
