const {test}=require('node:test');
const assert=require('node:assert/strict');
const {annuity,schedule,shift,events,budget,validate,forecast,balance,amount,outstanding,today,month,liquid,debtPlan,reserved}=require('../docs/ledger.js');
const make=()=>({schema:1,currency:'RUB',volume:0,accounts:[{id:'a',name:'Карта',reserve:0,base:100000,goal:0,monthly:0,bank:''}],ops:[],debts:[],plans:[]});
const {agreed,fixedCharge,paidFee}=require('../docs/ledger.js');
const loan={id:'d',name:'Кредит',out:false,loan:true,original:50000,base:50000,rate:12,term:10,payment:6000,start:today(),due:today()};
const op={id:'t',kind:'pay',name:'Платёж',account:'a',debt:'d',cat:'Проценты',date:today(),value:6000,fee:500};
const bill={id:'b',kind:'out',date:today(),name:'Свет',cat:'Дом',dated:true,repeat:false,value:8000};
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
