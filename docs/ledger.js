'use strict';
// Integer kopecks, local calendar dates. No balance is stored twice.
const round = Math.round;
const iso = d => [d.getFullYear(), d.getMonth()+1, d.getDate()].map(x=>String(x).padStart(2,'0')).join('-');
const date = s => new Date(s+'T12:00:00');
const today = ()=>iso(new Date());
const month = (s=today())=>s.slice(0,7);
function shift(s,n=1){
  const d=date(s), end=new Date(d.getFullYear(),d.getMonth()+n+1,0,12);
  end.setDate(Math.min(d.getDate(),end.getDate()));return iso(end);
}
const gap=(s,t)=> (Number(t.slice(0,4))-Number(s.slice(0,4)))*12+Number(t.slice(5,7))-Number(s.slice(5,7));
const sum=(list,fn=x=>x)=>list.reduce((v,x)=>v+fn(x),0);
function annuity(p,rate,n){
  const i=rate/1200;
  return Math.ceil(i?p*i/-Math.expm1(-n*Math.log1p(i)):p/n);
}
function rateAt(d,day=today()){
 return (d.rates||[]).reduce((v,r)=>r.date<=day?r.rate:v,d.rate);
}
function recount(ops,check=false){
 const totals=new Map();
 for(const o of ops.filter(o=>o.since).reverse().sort((a,b)=>a.date.localeCompare(b.date))){
  const k=o.account+'|'+o.since,diff=o.total-(totals.get(k)||0);
  if(diff<=0)throw Error('Итог уже учтён или меньше предыдущего. Исправьте прошлую запись или выберите новый период.');
  if(check&&o.value!==diff)throw Error('Неверная разница итогов');
  if(!check)o.value=diff;
  totals.set(k,o.total);
 }
}
function schedule(p,rate,payment,start,limit=1200,rates=[]){
  let rows=[],interest=0;
  const terms={rate,rates};
  for(let n=0;p>0&&n<limit;n++){
    const at=shift(start,n),fee=interestEstimate(p,rateAt(terms,at)),principal=Math.min(p,payment-fee);
    if(principal<=0)return {error:n?'С '+at+' платёж не покрывает проценты. Увеличьте сумму.':'Платёж не покрывает проценты и основной долг. Остаток не уменьшится.'};
    interest+=fee;p-=principal;
    rows.push({date:at,fee,principal,value:fee+principal,left:p});
  }
  return p>0?{error:'Срок превышает 100 лет. Проверьте сумму платежа.'}:{rows,interest,total:sum(rows,r=>r.value),end:rows.at(-1)?.date};
}
const savings=a=>a.savings===true||a.goal>0;
function interestEstimate(principal,rate,months=1){
 // For rates entered with the form's 0.001% step, round half a kopeck up
 // without a floating-point percentage product (e.g. 100 ₽ at 1.14%).
 const p=Math.max(0,principal),milli=round(rate*1000);
 if(!Number.isSafeInteger(p)||!Number.isSafeInteger(months)||milli/1000!==rate||rate<0||rate>999||months<0)
  return round(p*rate*months/1200);
 const numerator=p*milli*months;
 if(Number.isSafeInteger(numerator+600000))return Math.floor((numerator+600000)/1200000);
 return Number((BigInt(p)*BigInt(milli)*BigInt(months)+600000n)/1200000n);
}
// Preserve the last visible balance once, including transfers and ordinary flows.
// Only explicitly posted debt operations remain linked to cash after this step.
function manualAccounts(db){
 const old=new Map(db.accounts.filter(a=>!a.manual).map(a=>[a.id,a]));
 if(!old.size)return;
 for(const o of db.ops){
  if(o.debt)continue;
  const from=old.get(o.account),to=old.get(o.to);
  if(from)from.base+=effect(db,o);
  if(to)to.base+=o.value;
 }
 for(const a of old.values())a.manual=true;
}
function balance(db,id){
 const a=db.accounts.find(a=>a.id===id);
 return a.base+sum(db.ops,o=>a.manual&&!o.debt?0:(o.account===id?effect(db,o):0)+(o.to===id?o.value:0));
}
function effect(db,o){
  if(o.recordOnly||o.separate||o.kind==='up'||o.kind==='down')return 0;
  if(o.debt)return (db.debts.find(d=>d.id===o.debt).out?-1:1)*(o.kind==='pay'?-1:1)*o.value;
  return o.kind==='in'?o.value:-o.value;
}
function amount(db,o,kind){
  if(o.separate)return 0;
  if(o.kind===kind)return o.value;
  return o.kind==='pay' && db.debts.find(d=>d.id===o.debt).out===(kind==='in')?paidFee(db,o):0;
}
function delta(o){return ['pay','down'].includes(o.kind)?-(o.value-o.fee):['borrow','up'].includes(o.kind)?o.value:0}
const outstanding=(db,d,until='9999')=>d.base+sum(db.ops.filter(o=>o.debt===d.id&&o.date<=until),delta);
// Old records always had monthly payments. A fixed surcharge is included in
// the initial liability exactly once. It never increases the cash received.
const cadence=d=>d.schedule??'monthly';
const agreed=d=>d.original+(d.extra||0);
function fixedCharge(principal,percent){
 if(!Number.isFinite(percent)||percent<0||percent>999||Math.abs(percent*1000-round(percent*1000))>1e-7)
  throw Error('Укажите процент от 0 до 999, до трёх знаков после запятой.');
 return Number((BigInt(principal)*BigInt(round(percent*1000))+50000n)/100000n);
}
function debtHistory(db,d){
 // Opening balances precede repayments. For commissions and payments on the
 // same day keep entry order, so a new charge cannot change an earlier payment.
 const opening=o=>Number(delta(o)>0&&!o.commission);
 return db.ops.filter(o=>o.debt===d.id).reverse().sort((a,b)=>a.date.localeCompare(b.date)||opening(b)-opening(a));
}
// Only explicitly recorded commissions increase the debt. Settle them before
// principal. A commission paid separately has value === fee and no debt delta.
// The one-time premium on personal loans is still settled after principal.
// The UI replaces its ledger on save. Index only committed snapshots.
const feeIndexes=new WeakMap();
function indexFees(db){
 if(feeIndexes.has(db))return;
 const groups=new Map(),index=new Map();
 for(const o of db.ops)if(o.debt){
  if(!groups.has(o.debt))groups.set(o.debt,[]);
  groups.get(o.debt).push(o);
 }
 for(const d of db.debts){
  const ops=groups.get(d.id);
  if(!ops)continue;
  if(!d.extra&&!ops.some(t=>t.commission&&t.kind==='up'))continue;
  calculateFees({ops},d,index);
 }
 feeIndexes.set(db,index);
}
function paidFee(db,o){
 if(o.kind!=='pay')return 0;
 const cached=feeIndexes.get(db);
 if(cached)return cached.get(o.id)??o.fee;
 const d=db.debts.find(d=>d.id===o.debt);
 if(!d.extra&&!db.ops.some(t=>t.debt===d.id&&t.commission&&t.kind==='up'))return o.fee;
 const index=new Map();calculateFees(db,d,index);
 return index.get(o.id)??o.fee;
}
function calculateFees(db,d,index){
 let left=d.base,feeLeft=Math.min(left,d.extra||0),commission=0;
 for(const t of debtHistory(db,d)){
  left+=delta(t);
  if(t.commission&&t.kind==='up')commission+=t.value;
  const settled=t.kind==='pay'?Math.min(commission,t.value-t.fee):0;
  commission=Math.min(commission-settled,Math.max(0,left));
  const remaining=Math.max(0,Math.min(feeLeft,left-commission));
  if(t.kind==='pay')index.set(t.id,t.fee+settled+feeLeft-remaining);
  feeLeft=remaining;
 }
 return 0;
}
function reserved(db,a){
 return a.reserve+sum(db.plans.filter(b=>b.reserveAccount===a.id),b=>{
   const m=month(b.date);
   const paid=sum(db.ops.filter(o=>o.plan===b.id&&o.period===m),o=>o.value);
   return Math.max(0,b.hold-paid);
 });
}
const available=(db,a)=>balance(db,a.id)-reserved(db,a);
const liquid=db=>sum(db.accounts.filter(a=>!savings(a)),a=>available(db,a));
function occursIn(b,m){
  const start=month(b.date);
  return m>=start&&(b.repeat||m===start)&&(!b.end||m<=b.end);
}
function events(db,m){
  const list=[];
  const payments=new Map();
  for(const o of db.ops)if(o.plan&&o.period===m)payments.set(o.plan,(payments.get(o.plan)||0)+o.value);
  for(const b of db.plans){
    if(!occursIn(b,m))continue;
    const paid=payments.get(b.id)||0;
    list.push({...b,date:shift(b.date,gap(b.date,m)),period:m,paid,left:Math.max(0,b.value-paid)});
  }
  return list;
}
function budget(db,m,kind,monthlyEvents=events(db,m)){
  const rows=new Map();
  const get=cat=>{if(!rows.has(cat))rows.set(cat,{cat,limit:0,due:0,actual:0,paid:0});return rows.get(cat)};
  for(const e of monthlyEvents)if(e.kind===kind){
    const r=get(e.cat);
    if(e.dated){r.due+=e.value;r.paid+=Math.min(e.paid,e.value)}
    else r.limit+=e.value;
  }
  for(const o of db.ops)if(month(o.date)===m){
    const value=amount(db,o,kind);
    if(value>0)get(o.cat).actual+=value;
  }
  return [...rows.values()].map(r=>({...r,plan:Math.max(r.due,r.limit),remaining:Math.max(0,r.due-r.paid,r.limit-r.actual)}));
}
function debtPlan(db,d){
 let p=outstanding(db,d);
 if(!p||cadence(d)==='free')return [];
 if(cadence(d)==='once')return [{date:d.due,name:d.name,left:p,kind:d.out?'in':'out',debt:d.id}];
 let k=Math.max(0,gap(d.due,today()));
 const projected=[];
 const paidThisMonth=db.ops.filter(o=>o.kind==='pay'&&o.debt===d.id&&month(o.date)===month());
 const paid=sum(paidThisMonth,o=>o.value);
 for(let i=0;p>0&&i<14;i++,k++){
   const at=shift(d.due,k),now=month(at)===month(),part=now?paid:0;
   if(part>=d.payment)continue;
   const fees=part?sum(paidThisMonth,o=>o.fee):0;
   const interest=Math.max(0,interestEstimate(p+part-fees,rateAt(d,at))-fees);
   const v=Math.min(d.payment-part,p+interest);
   projected.push({date:at,name:d.name,left:v,kind:d.out?'in':'out',debt:d.id});
   p-=v-interest;
 }
 return projected;
}
function forecast(db,horizon){
  const start=today(),end=shift(month(start)+'-01',horizon),flows=new Map();
  const add=(date,v)=>{
    const at=date<start?start:date;
    flows.set(at,(flows.get(at)||0)+v);
  };
  const first=[month(),...db.plans.filter(b=>b.dated).map(b=>month(b.date))].sort()[0];
  for(let n=gap(start,first);n<horizon;n++){
    const m=month(shift(start,n)),ev=events(db,m);
    for(const e of ev)if(e.dated&&e.left){
      if(e.kind==='in'&&e.date<start)continue;
      const hold=e.reserveAccount&&month(db.plans.find(b=>b.id===e.id).date)===m?Math.max(0,e.hold-e.paid):0;
      add(e.date,e.kind==='in'?e.left:hold-e.left);
    }
    if(n>=0)for(const kind of ['in','out'])for(const r of budget(db,m,kind,ev)){
      const rest=r.remaining-(r.due-r.paid);
      if(rest>0)add(iso(new Date(+m.slice(0,4),+m.slice(5),0,12)),kind==='in'?rest:-rest);
    }
  }
  for(const d of db.debts)for(const e of debtPlan(db,d))if(e.date<end)add(e.date,e.kind==='in'?e.left:-e.left);
  let v=liquid(db),series=[];
  for(let day=date(start);iso(day)<end;day.setDate(day.getDate()+1)){
    const at=iso(day);v+=flows.get(at)||0;
    series.push({date:at,v});
  }
  return series;
}
function validate(db){
 const ok=x=>{if(!x)throw Error('Проверьте суммы, даты, типы и связи записей')};
 const money=x=>Number.isSafeInteger(x)&&Math.abs(x)<1e14;
 const good=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&iso(date(s))===s;
 const title=s=>typeof s==='string'&&s.trim()&&s.length<=150;
 ok(db?.schema===1&&db.currency==='RUB'&&typeof db.volume==='number'&&db.volume>=0&&db.volume<=1);
 const ids=new Set();
 if(db.notes!==undefined){
  ok(Array.isArray(db.notes)&&db.notes.length<=500);
  let length=0;
  for(const n of db.notes){
   ok(n&&typeof n.id==='string'&&/^[a-zA-Z0-9-]{1,60}$/.test(n.id)&&!ids.has(n.id));
   ok(title(n.title)&&n.title.length<=120&&typeof n.body==='string'&&n.body.length<=50000);
   ok(!/[\0\uD800-\uDFFF]/u.test(n.title)&&!/[\0\uD800-\uDFFF]/u.test(n.body));
   ok(Number.isSafeInteger(n.updatedAt)&&n.updatedAt>=0&&n.updatedAt<=8640000000000000);
   ids.add(n.id);length+=n.title.length+n.body.length;
  }
  if(length>1000000&&new TextEncoder().encode(JSON.stringify(db.notes)).length>8*1024*1024)
   throw Error('Размер заметок превышает 8 МБ. Скачайте часть заметок и освободите место.');
 }
 ok(Array.isArray(db.holdings??[])&&Array.isArray(db.snapshots??[]));
 const tickers=new Set();
 for(const h of db.holdings||[]){
  ok(typeof h.id==='string'&&/^[a-zA-Z0-9-]{1,60}$/.test(h.id)&&!ids.has(h.id)&&title(h.name)&&['TQBR','TQOB','TQCB'].includes(h.board)&&typeof h.ticker==='string'&&/^[A-Z0-9_-]{1,24}$/.test(h.ticker)&&!tickers.has(h.ticker));
  ok(Number.isInteger(h.qty)&&h.qty>0&&h.qty<=1e8&&money(h.cost)&&h.cost>=0&&money(h.cost*h.qty));
  if(h.price!==undefined)ok(money(h.price)&&h.price>0&&money(h.qty*h.price)&&title(h.stamp)&&Number.isSafeInteger(h.at));
  ids.add(h.id);tickers.add(h.ticker);
 }
 for(const p of db.snapshots||[])ok(good(p.date)&&money(p.v)&&p.v>=0);
 for(const arr of [db.accounts,db.ops,db.plans,db.debts]){
  ok(Array.isArray(arr));
  for(const x of arr){ok(typeof x.id==='string'&&/^[a-zA-Z0-9-]{1,60}$/.test(x.id)&&!ids.has(x.id)&&title(x.name));ids.add(x.id)}
 }
 ok(db.accounts.some(a=>!savings(a)));
 for(const a of db.accounts){
  ok((a.manual===undefined||typeof a.manual==='boolean')&&(a.savings===undefined||typeof a.savings==='boolean'));
  if(a.apr!==undefined)ok(savings(a)&&Number.isFinite(a.apr)&&a.apr>=0&&a.apr<=999);
 }
 for(const a of db.accounts)ok([a.base,a.reserve,a.goal,a.monthly].every(money)&&a.reserve>=0&&a.goal>=0&&a.monthly>=0&&(!a.until||good(a.until))&&typeof a.bank==='string');
 for(const b of db.plans)ok(good(b.date)&&money(b.value)&&b.value>0&&title(b.cat)&&['in','out'].includes(b.kind)&&typeof b.repeat==='boolean'&&typeof b.dated==='boolean'&&(!b.end||(good(b.end+'-01')&&b.end>=month(b.date))));
 for(const b of db.plans){
  if(b.reserveAccount)ok(b.dated&&b.kind==='out'&&money(b.hold)&&b.hold>=0&&b.hold<=b.value&&db.accounts.some(a=>a.id===b.reserveAccount&&!savings(a)));
  if(b.gross)ok(b.kind==='in'&&b.dated&&money(b.gross)&&money(b.withheld)&&b.withheld>=0&&b.value===b.gross-b.withheld);
 }
 for(const d of db.debts){
  const mode=cadence(d);
  if(d.rates!==undefined)ok(Array.isArray(d.rates)&&d.rates.every((r,i)=>d.loan&&!d.kubyshka&&good(r.date)&&r.date>=d.start&&(!i||r.date>d.rates[i-1].date)&&Number.isFinite(r.rate)&&r.rate>=0&&r.rate<=999));
  ok(['free','once','monthly'].includes(mode)&&good(d.start)&&d.start<=today()&&(!d.goal||good(d.goal))&&money(d.original)&&d.original>0&&money(d.base)&&d.base>=0&&typeof d.out==='boolean'&&typeof d.loan==='boolean'&&Number.isFinite(d.rate)&&d.rate>=0&&d.rate<=999);
  ok(mode==='free'?d.due==='':good(d.due)&&d.due>=d.start);
  ok(mode==='monthly'?Number.isInteger(d.term)&&d.term>0&&d.term<=1200&&money(d.payment)&&d.payment>0:
   d.term===0&&d.payment===0&&(d.loan?mode==='free':d.rate===0));
  if(d.kubyshka!==undefined)ok(typeof d.kubyshka==='boolean'&&(!d.kubyshka||d.loan&&!d.out&&mode==='free'&&d.rate===0));
  ok(d.extra===undefined||money(d.extra)&&d.extra>=0&&money(agreed(d))&&(!d.extra||!d.loan&&!d.rate));
  if(d.percent!=null)ok(!d.loan&&!d.rate&&d.extra===fixedCharge(d.original,d.percent));
  if(d.opening!=null){
   const initial=db.ops.find(o=>o.id===d.opening);
   ok(initial&&initial.kind==='borrow'&&initial.debt===d.id&&initial.value===d.original&&initial.date===d.start&&d.base===(d.extra||0));
  }
 }
 const plansById=new Map(db.plans.map(b=>[b.id,b]));
 const accountsById=new Set(db.accounts.map(a=>a.id));
 const debtsById=new Map(db.debts.map(d=>[d.id,d]));
 const historyByDebt=new Map(),now=today();
 for(const o of db.ops){
  ok(good(o.date)&&o.date<=now&&money(o.value)&&o.value>0&&money(o.fee)&&o.fee>=0&&o.fee<=o.value&&title(o.cat));
  ok(['out','in','move','borrow','pay','up','down'].includes(o.kind));
  ok(o.separate===undefined||typeof o.separate==='boolean');
  if(o.separate)ok(['borrow','pay'].includes(o.kind)&&!o.account);
  else ok(['up','down'].includes(o.kind)?!o.account:
   (['in','out'].includes(o.kind)&&o.account===''&&!o.since)||accountsById.has(o.account));
  if(o.recordOnly!==undefined)ok(typeof o.recordOnly==='boolean'&&(!o.recordOnly||!!o.debt));
  ok(o.kind==='move'?o.to!==o.account&&accountsById.has(o.to):!o.to);
  if(['borrow','pay','up','down'].includes(o.kind)){
   const debt=debtsById.get(o.debt);
   ok(debt&&debt.start<=o.date);
   if(!historyByDebt.has(o.debt))historyByDebt.set(o.debt,[]);
   historyByDebt.get(o.debt).push(o);
  }else ok(!o.debt);
  ok(o.kind==='pay'||o.fee===0);
  if(o.commission!==undefined)ok(typeof o.commission==='boolean'&&(!o.commission||o.kind==='up'||o.kind==='pay'&&o.fee===o.value));
  if(o.clock)ok(typeof o.clock==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(o.clock));
  if(o.since!==undefined)ok(good(o.since)&&o.since<=o.date&&money(o.total)&&o.total>0&&o.kind==='out'&&!o.plan&&!o.remind);
  if(o.remind)ok(o.kind==='out'&&good(o.remind)&&o.remind>=o.date&&!o.since);
  if(o.debt)ok(typeof o.debt==='string');
  if(o.plan){
   const b=plansById.get(o.plan);
   ok(b&&b.dated&&b.kind===o.kind&&b.cat===o.cat&&typeof o.period==='string'&&good(o.period+'-01')&&occursIn(b,o.period));
  }
 }
 for(const d of db.debts){
  let p=d.base;
  for(const o of debtHistory({ops:historyByDebt.get(d.id)||[]},d)){
   if(d.extra&&o.fee)throw Error('В истории есть платежи с годовыми процентами. Проверьте их перед сменой условий.');
   p+=delta(o);if(p<0)throw Error('Погашение больше остатка долга. Проверьте платёж и проценты.');
  }
 }
 recount(db.ops,true);
 return db;
}
if(typeof module!=='undefined')module.exports={indexFees,manualAccounts,savings,interestEstimate,rateAt,recount,annuity,schedule,shift,events,budget,validate,forecast,balance,amount,outstanding,today,month,liquid,debtPlan,reserved,agreed,fixedCharge,paidFee};
