const {test}=require('node:test');
const assert=require('node:assert/strict');
const {annuity,schedule,shift,events,budget,validate,forecast,balance,amount,outstanding,today,month,liquid,debtPlan,reserved}=require('../docs/ledger.js');
const make=()=>({schema:1,currency:'RUB',volume:0,accounts:[{id:'a',name:'Карта',reserve:0,base:100000,goal:0,monthly:0,bank:''}],ops:[],debts:[],plans:[]});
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
