const {test}=require('node:test');
const assert=require('node:assert/strict');
const {annuity,schedule,shift,events,budget,validate,forecast,balance,amount,outstanding,today,month,liquid,debtPlan,reserved}=require('../docs/ledger.js');
const make=()=>({schema:1,currency:'RUB',volume:0,accounts:[{id:'a',name:'Карта',reserve:0,base:100000,goal:0,monthly:0,bank:''}],ops:[],debts:[],plans:[]});
const {agreed,fixedCharge,paidFee}=require('../docs/ledger.js');
const {rateAt,recount}=require('../docs/ledger.js');
const {manualAccounts,savings,interestEstimate,indexFees}=require('../docs/ledger.js');
test('Old backups load and note validation rejects broken text, duplicate IDs and invalid dates',()=>{
 const db=make();
 validate(db);
 const n={id:'n1',title:'Ремонт',body:'# Покупки\n**−1200** ₽ 🌹',updatedAt:Date.now()};
 db.notes=[n];validate(db);
 for(const change of [{id:'a'},{title:' '},{updatedAt:-1},{body:'\0'},{body:'\ud800'},{body:'x'.repeat(50001)}]){
  assert.throws(()=>validate({...db,notes:[{...n,...change}]}));
 }
 assert.throws(()=>validate({...db,notes:[n,n]}));
});
test('Old balances survive transition, corrections and deletion without duplicating transfers',()=>{
 const db=make();
 db.accounts.push({...db.accounts[0],id:'b',base:0,goal:80000,monthly:2000});
 const flow={kind:'in',name:'Оклад',id:'salary',cat:'Работа',account:'a',value:90000,fee:0,date:today()};
 db.ops.push(flow,{...flow,id:'purchase',kind:'out',value:30000},{...flow,id:'transfer',kind:'move',to:'b',value:40000});
 validate(db);assert.equal(balance(db,'a'),120000);assert.equal(balance(db,'b'),40000);
 manualAccounts(db);manualAccounts(db);validate(db);
 assert.equal(liquid(db),120000);assert.equal(balance(db,'b'),40000);assert(savings(db.accounts[1]));
 db.ops.length=0;assert.equal(liquid(db),120000);assert.equal(balance(db,'b'),40000);
 db.ops.push({...flow,value:40000},{...flow,id:'spent',kind:'out',account:'',value:80000});
 validate(db);assert.equal(liquid(db),120000);assert.equal(forecast(db,2).at(-1).v,120000);
 assert.deepEqual(validate(JSON.parse(JSON.stringify(db))),db);
});
test('Interest is an estimate, never an automatic receipt',()=>{
 const db=make();manualAccounts(db);
 db.accounts.push({...db.accounts[0],id:'save',savings:true,apr:8,base:15000000});
 validate(db);assert.equal(liquid(db),100000);assert.equal(interestEstimate(15000000,8),100000);
 assert.equal(interestEstimate(15000000,8,12),1200000);assert.equal(db.ops.length,0);
 for(const apr of [-1,Infinity,'8',null]){db.accounts[1].apr=apr;assert.throws(()=>validate(db))}
});
test('Indexed payment fees match individual calculations',()=>{
 const db=make();db.debts.push(kub);db.ops.push({...op,fee:0},charge);
 const fees=db.ops.map(o=>paidFee(db,o));indexFees(db);assert.deepEqual(db.ops.map(o=>paidFee(db,o)),fees);
});
test('Rate steps apply only from the effective instalment',()=>{
 const rates=[{date:'2027-02-01',rate:24}];
 const s=schedule(100000,12,11000,'2027-01-01',1200,rates);
 assert.equal(s.rows[0].fee,1000);assert.equal(s.rows[1].fee,1800);
 assert.equal(rateAt({rates,rate:12},'2027-02-01'),24);
});
test('Running totals separate cards, periods, and purchases and reflow after corrections',()=>{
 const a={since:'2026-01-01',date:'2026-01-10',account:'a',total:10000};
 const b={...a,date:'2026-01-20',total:15000},other={...a,account:'b'},next={...a,since:'2026-02-01',date:'2026-02-10'},single={value:20000};
 const list=[b,next,single,other,a];recount(list);
 assert.deepEqual(list.map(t=>t.value),[5000,10000,20000,10000,10000]);
 a.total=8000;recount(list);assert.equal(b.value,7000);
 assert.throws(()=>recount([b,b]));
});
const loan={id:'d',name:'Кредит',out:false,loan:true,original:50000,base:50000,rate:12,term:10,payment:6000,start:today(),due:today()};
const op={id:'t',kind:'pay',name:'Платёж',account:'a',debt:'d',cat:'Проценты',date:today(),value:6000,fee:500};
const bill={id:'b',kind:'out',date:today(),name:'Свет',cat:'Дом',dated:true,repeat:false,value:8000};
test('Interest rounds half a kopeck up consistently for savings, schedules and forecasts',()=>{
 assert.equal(interestEstimate(10000,1.14),10);
 assert.equal(interestEstimate(9999,1.14),9);
 assert.equal(interestEstimate(10000,1.139),9);
 assert.equal(interestEstimate(99000000000000,999),82417500000000);
 assert.equal(schedule(10000,1.14,11000,today()).rows[0].fee,10);
 const db=make(),d={...loan,base:10000,original:10000,rate:1.14,payment:11000};
 db.debts.push(d);validate(db);assert.equal(debtPlan(db,d)[0].left,10010);
});
test('Plan links respect occurrence dates, split payments, other plans and repeat end',()=>{
 const db=make(),start=shift(today(),-2),prior=month(shift(today(),-1));
 db.plans=[{...bill,date:start,repeat:true,end:prior},{...bill,id:'c',date:start}];
 const linked={...op,kind:'out',value:1000,fee:0,debt:'',plan:'b',cat:'Дом',period:prior};
 db.ops=[linked,{...linked,id:'u',value:2000},{...linked,id:'v',period:month(start)}];
 validate(db);
 assert.equal(events(db,prior)[0].paid,3000);
 assert.deepEqual(events(db,month(start)).map(e=>e.paid),[1000,0]);
 assert.equal(events(db,month()).length,0);
 for(const patch of [{plan:'c'},{period:month()},{period:month(shift(start,-1))},{plan:'unknown'},{cat:'Еда'}]){
  assert.throws(()=>validate({...db,ops:[{...linked,...patch}]}));
 }
});
test('Forecast accumulates multiple flows on the same day',()=>{
 const db=make();
 db.plans=[bill,{...bill,id:'b2',value:1000},{...bill,id:'salary',kind:'in',value:5000}];
 validate(db);assert.equal(forecast(db,1)[0].v,96000);
});
test('Annuity, final rounding, fixed payment and non-amortizing case',()=>{
 const p=10000000,v=annuity(p,12,12);
 assert.equal(v,888488);
 const s=schedule(p,12,v,'2028-01-31');
 assert.equal(s.rows.length,12);assert.equal(s.rows[1].date,'2028-02-29');assert.equal(s.rows[2].date,'2028-03-31');
 assert.equal(s.total,p+s.interest);assert.equal(s.rows.at(-1).left,0);
 assert.ok(schedule(p,12,100000,today()).error);
 assert.ok(schedule(p,12,v*2,today()).interest<s.interest);
 assert.equal(schedule(10000,0,3000,today()).rows.at(-1).value,1000);
});
test('A payment is only counted once and only interest is an expense',()=>{
 const db=make();db.debts.push(loan);db.ops.push(op);validate(db);
 assert.equal(outstanding(db,loan),44500);assert.equal(balance(db,'a'),94000);
 assert.equal(amount(db,op,'out'),500);assert.equal(amount(db,op,'in'),0);
 assert.equal(debtPlan(db,loan)[0].date,shift(today()));
});
test('Partial payment only forecasts the remaining instalment',()=>{
 const db=make();db.debts.push(loan);db.ops.push({...op,value:3500});validate(db);
 assert.equal(debtPlan(db,loan)[0].left,2500);
 assert.equal(forecast(db,1).at(-1).v,94000);
});
test('An incoming loan raises cash but is not income',()=>{
 const db=make();db.debts.push({...loan,base:0});db.ops.push({...op,kind:'borrow',value:50000,fee:0});validate(db);
 assert.equal(balance(db,'a'),150000);assert.equal(amount(db,db.ops[0],'in'),0);
 assert.equal(outstanding(db,db.debts[0]),50000);
});
test('Linked reserve, manual limit and bill use a single projection',()=>{
 const db=make();db.plans.push({...bill,hold:8000,reserveAccount:'a'},{...bill,id:'limit',dated:false,value:10000});
 db.ops.push({...op,kind:'out',value:3000,fee:0,debt:'',plan:'b',cat:'Дом',period:month()});validate(db);
 assert.equal(reserved(db,db.accounts[0]),5000);assert.equal(liquid(db),92000);
 assert.equal(budget(db,month(),'out')[0].plan,10000);
 assert.equal(forecast(db,1).at(-1).v,90000);
});
test('Recurring events are virtual and retain last day dates',()=>{
 const db=make();db.plans.push({...bill,date:'2027-01-31',repeat:true});const orig=structuredClone(db);
 assert.equal(events(db,'2027-02')[0].date,'2027-02-28');assert.equal(events(db,'2027-03')[0].date,'2027-03-31');assert.deepEqual(orig,db);
});
test('Malformed backups, invalid currency, duplicate entries and overpayment rejected',()=>{
 const db=make();assert.throws(()=>validate({...db,currency:'USD'}));
 db.ops.push(op);assert.throws(()=>validate(db));db.debts.push(loan);validate(db);
 assert.throws(()=>validate({...db,ops:[op,op]}));
 assert.throws(()=>validate({...db,ops:[{...op,value:60000}]}));
});
const privateDebt={...loan,loan:false,original:10000000,base:11500000,extra:1500000,percent:15,rate:0,due:'',term:0,payment:0,schedule:'free'};
const privatePayment={...op,fee:0,account:'',separate:true,value:3000000};
const revolving={...loan,original:2500000,base:2500000,schedule:'free',term:0,payment:0,due:'',start:shift(today(),-2)};
const kub={...revolving,kubyshka:true,rate:0};
const charge={...op,id:'charge',kind:'up',commission:true,value:30000,account:'',fee:0};
test('Unscheduled credit and Кубышка do not accrue or create calendar or forecast payments',()=>{
 for(const d of [revolving,kub]){
  const db=make();db.debts.push(d);validate(db);
  assert.equal(outstanding(db,d,shift(today(),12)),2500000);
  assert.deepEqual(debtPlan(db,d),[]);
  assert(forecast(db,12).every(row=>row.v===100000));
  assert.deepEqual(validate(JSON.parse(JSON.stringify(db))),db);
  for(const changed of [{due:today()},{term:12},{payment:1},{schedule:'once',due:today()}]){
   assert.throws(()=>validate({...db,debts:[{...d,...changed}]}));
  }
 }
 for(const changed of [{rate:1},{out:true},{loan:false},{kubyshka:'1'},{schedule:'monthly',due:today(),term:12,payment:10000}]){
  assert.throws(()=>validate({...make(),debts:[{...kub,...changed}]}));
 }
});
test('A manual charge increases the debt once and only its paid portion is an expense',()=>{
 const db=make();db.debts.push(kub);db.ops.push(charge);validate(db);
 assert.equal(outstanding(db,kub),2530000);assert.equal(liquid(db),100000);
 assert.equal(amount(db,charge,'out'),0);assert.equal(amount(db,charge,'in'),0);
 const a={...op,fee:0,value:10000},b={...op,id:'second',fee:0,value:25000};
 db.ops.unshift(a);db.ops.unshift(b);validate(db);
 assert.equal(outstanding(db,kub),2495000);assert.equal(liquid(db),65000);
 assert.equal(amount(db,a,'out'),10000);assert.equal(amount(db,b,'out'),20000);
 assert.equal(amount(db,b,'in'),0);
 assert.deepEqual(debtPlan(db,kub),[]);
 const close={...privatePayment,id:'end',value:2495000};
 db.ops.unshift(close);validate(db);
 assert.equal(paidFee(db,close),0);assert.equal(outstanding(db,kub),0);
 assert.deepEqual(validate(JSON.parse(JSON.stringify(db))),db);
});
test('An already paid commission never changes the balance owed',()=>{
 for(const separate of [true,false]){
  const db=make(),paid={...op,commission:true,account:separate?'':'a',separate,fee:op.value};
  db.debts.push(kub);db.ops.push(paid);validate(db);
  assert.equal(outstanding(db,kub),2500000);
  assert.equal(liquid(db),separate?100000:94000);
  assert.equal(amount(db,paid,'out'),separate?0:6000);assert.equal(paidFee(db,paid),6000);
  assert.throws(()=>validate({...db,ops:[{...paid,fee:10}]}));
  assert.throws(()=>validate({...db,ops:[{...charge,kind:'down'}]}));
 }
});
test('A later commission does not retroactively reclassify a payment made earlier today',()=>{
 const db=make(),earlier={...op,fee:0};
 db.debts.push(kub);db.ops.push(earlier);db.ops.unshift(charge);validate(db);
 assert.equal(paidFee(db,earlier),0);
 assert.equal(outstanding(db,kub),kub.base-earlier.value+charge.value);
});
test('One-time premium is rounded once, including a half kopeck',()=>{
 assert.equal(fixedCharge(10000000,15),1500000);
 assert.equal(fixedCharge(10,15),2);
 assert.equal(fixedCharge(10000000,1.125),112500);
 assert.throws(()=>fixedCharge(10000,-1));
 assert.throws(()=>fixedCharge(10000,1.1234));
});
test('Standalone debt has no income, calendar or account movement, including settlement',()=>{
 const db=make(),d=privateDebt;db.debts.push(d);validate(db);
 assert.equal(agreed(d),11500000);assert.equal(outstanding(db,d),11500000);
 assert.deepEqual(debtPlan(db,d),[]);assert.equal(forecast(db,3).at(-1).v,100000);
 db.ops.push(privatePayment);validate(db);
 assert.equal(outstanding(db,d),8500000);assert.equal(paidFee(db,privatePayment),0);
 const last={...privatePayment,id:'last',value:8500000};db.ops.unshift(last);validate(db);
 assert.equal(outstanding(db,d),0);assert.equal(paidFee(db,last),1500000);
 assert.equal(balance(db,'a'),100000);assert.equal(amount(db,last,'out'),0);assert.equal(amount(db,last,'in'),0);
 assert.deepEqual(validate(JSON.parse(JSON.stringify(db))),db);
 assert.throws(()=>validate({...db,ops:[{...last,value:8500001},privatePayment]}));
});
test('Posting the principal separately cannot credit the premium, either direction',()=>{
 for(const out of [false,true]){
  const db=make(),d={...privateDebt,opening:'cash',out,base:privateDebt.extra};
  const receipt={...op,id:'cash',kind:'borrow',value:d.original,fee:0};
  db.debts.push(d);db.ops.push(receipt);validate(db);
  assert.equal(outstanding(db,d),11500000);assert.equal(balance(db,'a'),100000+(out?-10000000:10000000));
  assert.equal(amount(db,receipt,'in')+amount(db,receipt,'out'),0);
  assert.throws(()=>validate({...db,ops:[{...receipt,value:11500000}]}));
  const first={...op,fee:0,value:10200000},last={...op,id:'closing',fee:0,value:1300000};
  db.ops.unshift(last,first);validate(db);
  assert.equal(outstanding(db,d),0);assert.equal(balance(db,'a'),100000+(out?1500000:-1500000));
  assert.equal(amount(db,first,out?'in':'out'),200000);
  assert.equal(amount(db,last,out?'in':'out'),1300000);
  assert.equal(amount(db,last,out?'out':'in'),0);
 }
});
test('One maturity date includes only the remaining amount, with no scheduled repeat',()=>{
 const db=make(),d={...privateDebt,schedule:'once',due:today()};db.debts.push(d);
 db.ops.push(privatePayment);validate(db);assert.equal(debtPlan(db,d).length,1);
 assert.equal(debtPlan(db,d)[0].left,8500000);assert.equal(forecast(db,2).at(-1).v,100000-8500000);
 db.ops.unshift({...privatePayment,id:'rest',value:8500000});validate(db);assert.deepEqual(debtPlan(db,d),[]);
});
test('Fixed premium with installments never accrues a second time and old contracts remain monthly',()=>{
 const db=make(),d={...privateDebt,schedule:'monthly',due:today(),term:5,payment:2300000};db.debts.push(d);
 validate(db);assert.equal(debtPlan(db,d).reduce((s,e)=>s+e.left,0),11500000);
 db.debts=[{...loan,loan:false,rate:0}];validate(db);assert.equal(debtPlan(db,db.debts[0])[0].left,6000);
 for(const invalid of [{extra:300},{schedule:'once'},{schedule:'unknown'},{loan:true},{rate:10}]){
  assert.throws(()=>validate({...db,debts:[{...privateDebt,...invalid}]}));
 }
});
