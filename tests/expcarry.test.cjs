const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('../crm/expcarry.js');

const sub = {vendor:'Cloud', item:'Seat', amount:30, currency:'USD', eur_charge:27, due_day:31, cadence:'Monthly'};
const receipt = {vendor:'Host', item:'Plan', date:'2026-11-12', amount:15, currency:'EUR', eur:15, billing:'Monthly'};
const plans = ['A','B'].map((payer,i) => ({
  vendor:'Anthropic', item:'Claude plan (' + payer + ')', payer, amount:100 + 10*i,
  currency:'EUR', due:'2027-01-19', cadence:'Monthly'
}));
const ticks = plans.map(p => ({month:'2026-11', key:'sub:Anthropic|' + p.item, paid:true}));
const fixture = (extra={}) => ({
  first:'2026-09', fx:.9, subs:[sub], rows:[receipt], bills:plans, status:ticks,
  entries:[{id:1, vendor:'Mail', day:'2026-11-30', item:'Tools', amount:20, currency:'USD', recurring:'monthly'}],
  ...extra
});
const board = (ctx,month) => X.monthBoard(ctx,month).items;

test('all November monthly bills keep their identity and amount across years', () => {
  const ctx=fixture(), nov=board(ctx,'2026-11');
  assert.equal(nov.length,5);
  for (const month of ['2026-12','2027-01','2027-02','2027-03','2028-02']) {
    const {items,missing}=X.monthBoard(ctx,month);
    assert.deepEqual(missing,[]);
    assert.equal(items.length,5);
    for(const source of nov) {
      const current=items.find(i=>i.id===source.id);
      assert.ok(current.canStop && current.eur>0 && current.amount>0);
      assert.equal(current.amount,source.amount);
      assert.equal(X.paidDefault(current,null),false);
    }
    assert.deepEqual(items.filter(i=>i.vendor==='Anthropic').map(i=>[i.payer,i.eur]),[['A',100],['B',110]]);
    assert.equal(items.find(i=>i.src==='sub').due,month+'-'+X.dimOf(month));
  }
});

test('each stop applies after that month to one bill only, including regenerated subscriptions', () => {
  for(const stop of board(fixture(),'2026-12')) {
    const ctx=fixture({status:[...ticks,{month:'2026-12',key:'stop:'+stop.id,paid:true}]});
    assert.ok(board(ctx,'2026-12').find(i=>i.id===stop.id).stopped);
    for (const month of ['2027-01','2027-02','2028-03']) {
      const items=board(ctx,month);
      assert.equal(items.length,4);
      assert.ok(!items.some(i=>i.id===stop.id));
    }
  }
});

test('a later logged payment survives a stop without restarting the subscription',()=>{
  const paid={...receipt,vendor:sub.vendor,item:sub.item,date:'2027-01-20',amount:40,eur:36,currency:'USD'};
  const ctx=fixture({rows:[receipt,paid],status:[...ticks,{month:'2026-11',key:'stop:cloud|seat',paid:true}]});
  const cloud=month=>board(ctx,month).filter(i=>i.vendor==='Cloud');
  assert.equal(cloud('2026-12').length,0);
  assert.deepEqual(cloud('2027-01').map(i=>[i.amount,i.logged]),[[40,true]]);
  assert.equal(cloud('2027-02').length,0);
});

test('a new receipt supplies the real price once, even with a subscription tick',()=>{
  const row={...receipt,...plans[0],amount:123,eur:123};
  const ctx=fixture({rows:[row],bills:[]});
  const dec=X.monthBoard(ctx,'2026-12');
  assert.deepEqual(dec.items.filter(i=>i.vendor==='Anthropic').map(i=>[i.eur,!!i.unpriced]),[[123,false],[0,true]]);
  assert.deepEqual(dec.missing,['Anthropic · Claude plan (B)']);
  assert.ok(dec.items.every(i=>i.unpriced || (i.amount>0 && i.eur>0)));
});

test('zero trials and one-off or annual purchases never end a monthly series',()=>{
  const rows=[receipt,{...receipt,date:'2026-12-01',amount:0,eur:0},
    {...receipt,date:'2027-01-03',billing:'One-off'}, {...receipt,date:'2027-02-02',billing:'Annual'}];
  const ctx=fixture({rows});
  for (const m of ['2026-12','2027-01','2027-02','2027-03']) {
    const host=board(ctx,m).filter(i=>i.vendor==='Host');
    assert.equal(host.filter(i=>i.canStop).length,1);
    assert.ok(host.every(i=>i.amount>0));
  }
});

test('equal-priced Claude subscriptions use the correct founder receipt and stop independently',()=>{
  const subs=plans.map(p=>({...p,amount:110,eur_charge:110,due_day:19}));
  const row={...receipt,...subs[1],date:'2026-12-19',eur:110};
  const ctx=fixture({subs,rows:[row],status:[...ticks,{month:'2026-12', key:'stop:anthropic|claude plan a',paid:true}]});
  const claude=m=>board(ctx,m).filter(i=>i.vendor==='Anthropic');
  assert.deepEqual(claude('2026-12').map(i=>[i.payer,i.logged]),[['A',false],['B',true]]);
  assert.deepEqual(claude('2027-01').map(i=>i.payer),['B']);
});

test('an unpriced bill stays a stoppable tile with eur 0 and leaves the other totals intact',()=>{
  const ctx=fixture({bills:[]});   // no price anywhere for the two Claude ticks
  const {items,missing}=X.monthBoard(ctx,'2026-12');
  const un=items.filter(i=>i.unpriced);
  assert.deepEqual(un.map(i=>i.item).sort(),['Claude plan (A)','Claude plan (B)']);
  assert.deepEqual(missing.sort(),['Anthropic · Claude plan (A)','Anthropic · Claude plan (B)']);
  assert.ok(un.every(i=>i.eur===0 && i.canStop));
  const priced=items.filter(i=>!i.unpriced), total=priced.reduce((a,i)=>a+i.eur,0);
  assert.ok(Number.isFinite(total) && total>0 && priced.every(i=>i.eur>0));
  // stopping one unpriced bill drops it from the next month only
  const id=un[0].id, stopped=fixture({bills:[],status:[...ticks,{month:'2026-12',key:'stop:'+id,paid:true}]});
  assert.ok(X.monthBoard(stopped,'2026-12').items.find(i=>i.id===id).stopped);
  assert.ok(!X.monthBoard(stopped,'2027-01').items.some(i=>i.id===id));
});

test('old Claude ticks merge into the real Subscriptions rows, never a second tile',()=>{
  // finance snapshot shape: both plans are Monthly Subscriptions rows, 220 EUR, payer per founder
  const subs=['Simas','Benas'].map(p=>({vendor:'Anthropic',item:'Claude plan ('+p+')',amount:220,currency:'EUR',eur_charge:220,cadence:'Monthly',due_day:'1',payer:p}));
  const status=[
    {month:'2026-11',key:'sub:Anthropic|Claude plan (Simas)',paid:true},     // same key as the new row
    {month:'2026-11',key:'sub:Anthropic|Claude Plan (Benas) ',paid:true},    // old spelling, same bill
    {month:'2026-12',key:'car:anthropic|claude plan simas',paid:true},       // a tick on last month's carried copy
  ];
  // finance.py writes a monthly "plan price, no receipt" Expenses row per plan: vendor, item, cat, "Monthly"
  const rows=['2026-11-01','2026-12-01'].flatMap(date=>subs.map(s=>({date,vendor:'Anthropic',item:s.item,category:'AI tools',billing:'Monthly',amount:220,currency:'EUR',eur:220,paid_by:s.payer})));
  const bills=subs.map(s=>({vendor:'Anthropic',item:s.item,due:'2027-01-01',amount:220,currency:'EUR',eur:220,payer:s.payer,cadence:'Monthly'}));
  const ctx={first:'2026-09',fx:.9,subs,rows,bills,entries:[],status};
  for(const [m,paidSimas,paidBenas] of [['2026-11',true,true],['2026-12',true,false],['2027-01',false,false]]){
    const {items,missing}=X.monthBoard(ctx,m), claude=items.filter(i=>i.vendor==='Anthropic');
    assert.deepEqual(missing,[]);
    assert.deepEqual(claude.map(i=>[i.payer,i.eur]),[['Simas',220],['Benas',220]],m);
    const paid=i=>X.paidDefault(i,X.rowFor(status,m,i.key));
    assert.deepEqual(claude.map(paid),[paidSimas,paidBenas].map((p,i)=>p||claude[i].logged),m);
    assert.equal(claude.every(i=>i.src==='sub'),true,m);
  }
});
