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
function schedule(p,rate,payment,start,limit=1200){
  let rows=[],interest=0;
  if(payment<=round(p*rate/1200)&&p>0)return {error:'Платёж не покрывает проценты и основной долг. Остаток не уменьшится.'};
  for(let n=0;p>0&&n<limit;n++){
    const fee=round(p*rate/1200), principal=Math.min(p,payment-fee);
    interest+=fee;p-=principal;
    rows.push({date:shift(start,n),fee,principal,value:fee+principal,left:p});
  }
  return p>0?{error:'Срок превышает 100 лет. Проверьте сумму платежа.'}:{rows,interest,total:sum(rows,r=>r.value),end:rows.at(-1)?.date};
}
const balance=(db,id)=>db.accounts.find(a=>a.id===id).base+sum(db.ops,o=>(o.account===id?effect(db,o):0)+(o.to===id?o.value:0));
function effect(db,o){
  if(o.kind==='up'||o.kind==='down')return 0;
  if(o.debt)return (db.debts.find(d=>d.id===o.debt).out?-1:1)*(o.kind==='pay'?-1:1)*o.value;
  return o.kind==='in'?o.value:-o.value;
}
function amount(db,o,kind){
  if(o.kind===kind)return o.value;
  return o.kind==='pay' && db.debts.find(d=>d.id===o.debt).out===(kind==='in')?o.fee:0;
}
function delta(o){return ['pay','down'].includes(o.kind)?-(o.value-o.fee):['borrow','up'].includes(o.kind)?o.value:0}
const outstanding=(db,d,until='9999')=>d.base+sum(db.ops.filter(o=>o.debt===d.id&&o.date<=until),delta);
function reserved(db,a){
 return a.reserve+sum(db.plans.filter(b=>b.reserveAccount===a.id),b=>{
   const m=month(b.date);
   const paid=sum(db.ops.filter(o=>o.plan===b.id&&o.period===m),o=>o.value);
   return Math.max(0,b.hold-paid);
 });
}
const available=(db,a)=>balance(db,a.id)-reserved(db,a);
const liquid=db=>sum(db.accounts.filter(a=>!a.goal),a=>available(db,a));
function events(db,m){
  const list=[];
  for(const b of db.plans){
    const n=gap(b.date,m);
    if(n<0||(!b.repeat&&n>0)||(b.end&&m>b.end))continue;
    const paid=sum(db.ops.filter(o=>o.plan===b.id&&o.period===m),o=>o.value);
    list.push({...b,date:shift(b.date,n),period:m,paid,left:Math.max(0,b.value-paid)});
  }
  return list;
}
function budget(db,m,kind){
  const rows=new Map();
  const get=cat=>{if(!rows.has(cat))rows.set(cat,{cat,limit:0,due:0,actual:0,paid:0});return rows.get(cat)};
  for(const e of events(db,m).filter(e=>e.kind===kind)){
    const r=get(e.cat);
    if(e.dated){r.due+=e.value;r.paid+=Math.min(e.paid,e.value)}
    else r.limit+=e.value;
  }
  for(const o of db.ops.filter(o=>month(o.date)===m&&amount(db,o,kind)>0))get(o.cat).actual+=amount(db,o,kind);
  return [...rows.values()].map(r=>({...r,plan:Math.max(r.due,r.limit),remaining:Math.max(0,r.due-r.paid,r.limit-r.actual)}));
}
function debtPlan(db,d){
 let p=outstanding(db,d);
 if(!p)return [];
 let k=Math.max(0,gap(d.due,today()));
 const projected=[];
 const paidThisMonth=db.ops.filter(o=>o.kind==='pay'&&o.debt===d.id&&month(o.date)===month());
 const paid=sum(paidThisMonth,o=>o.value);
 for(let i=0;p>0&&i<14;i++,k++){
   const at=shift(d.due,k),now=month(at)===month(),part=now?paid:0;
   if(part>=d.payment)continue;
   const interest=now&&part?Math.max(0,round((p+sum(paidThisMonth,o=>o.value-o.fee))*d.rate/1200)-sum(paidThisMonth,o=>o.fee)):round(p*d.rate/1200);
   const v=Math.min(d.payment-part,p+interest);
   projected.push({date:at,name:d.name,left:v,kind:d.out?'in':'out',debt:d.id});
   p-=v-interest;
 }
 return projected;
}
function forecast(db,horizon){
  const start=today(),end=shift(month()+'-01',horizon),flows=[];
  const add=(date,v)=>flows.push({date:date<start?start:date,v});
  const first=[month(),...db.plans.filter(b=>b.dated).map(b=>month(b.date))].sort()[0];
  for(let n=gap(start,first);n<horizon;n++){
    const m=month(shift(start,n)),ev=events(db,m);
    for(const e of ev)if(e.dated&&e.left){
      if(e.kind==='in'&&e.date<start)continue;
      const hold=e.reserveAccount&&month(db.plans.find(b=>b.id===e.id).date)===m?Math.max(0,e.hold-e.paid):0;
      add(e.date,e.kind==='in'?e.left:hold-e.left);
    }
    if(n>=0)for(const kind of ['in','out'])for(const r of budget(db,m,kind)){
      const rest=r.remaining-(r.due-r.paid);
      if(rest>0)add(iso(new Date(+m.slice(0,4),+m.slice(5),0,12)),kind==='in'?rest:-rest);
    }
  }
  for(const d of db.debts)for(const e of debtPlan(db,d))if(e.date<end)add(e.date,e.kind==='in'?e.left:-e.left);
  for(const a of db.accounts)if(a.goal&&a.monthly){
    let rest=a.goal-balance(db,a.id);
    for(let n=0;n<horizon&&rest>0;n++){
      const at=month(shift(start,n)),last=iso(new Date(+at.slice(0,4),+at.slice(5),0,12));
      const done=n?0:sum(db.ops.filter(o=>o.to===a.id&&month(o.date)===at),o=>o.value);
      const v=Math.max(0,Math.min(a.monthly-done,rest));
      if(v&&(!a.until||at<=month(a.until))){add(last,-v);rest-=v}
    }
  }
  let v=liquid(db),series=[];
  for(let day=date(start);iso(day)<end;day.setDate(day.getDate()+1)){
    const at=iso(day);v+=sum(flows.filter(f=>f.date===at),f=>f.v);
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
 for(const arr of [db.accounts,db.ops,db.plans,db.debts]){
  ok(Array.isArray(arr));
  for(const x of arr){ok(typeof x.id==='string'&&/^[a-zA-Z0-9-]{1,60}$/.test(x.id)&&!ids.has(x.id)&&title(x.name));ids.add(x.id)}
 }
 ok(db.accounts.some(a=>!a.goal));
 for(const a of db.accounts)ok([a.base,a.reserve,a.goal,a.monthly].every(money)&&a.reserve>=0&&a.goal>=0&&a.monthly>=0&&(!a.until||good(a.until))&&typeof a.bank==='string');
 for(const b of db.plans)ok(good(b.date)&&money(b.value)&&b.value>0&&title(b.cat)&&['in','out'].includes(b.kind)&&typeof b.repeat==='boolean'&&typeof b.dated==='boolean'&&(!b.end||(good(b.end+'-01')&&b.end>=month(b.date))));
 for(const b of db.plans){
  if(b.reserveAccount)ok(b.dated&&b.kind==='out'&&money(b.hold)&&b.hold>=0&&b.hold<=b.value&&db.accounts.some(a=>a.id===b.reserveAccount&&!a.goal));
  if(b.gross)ok(b.kind==='in'&&b.dated&&money(b.gross)&&money(b.withheld)&&b.withheld>=0&&b.value===b.gross-b.withheld);
 }
 for(const d of db.debts){
  ok(good(d.start)&&good(d.due)&&d.due>=d.start&&d.start<=today()&&(!d.goal||good(d.goal))&&money(d.original)&&d.original>0&&money(d.base)&&d.base>=0&&typeof d.out==='boolean'&&typeof d.loan==='boolean'&&Number.isFinite(d.rate)&&d.rate>=0&&d.rate<=999&&Number.isInteger(d.term)&&d.term>0&&d.term<=1200&&money(d.payment)&&d.payment>0);
 }
 for(const o of db.ops){
  ok(good(o.date)&&o.date<=today()&&money(o.value)&&o.value>0&&money(o.fee)&&o.fee>=0&&o.fee<=o.value&&title(o.cat));
  ok(['out','in','move','borrow','pay','up','down'].includes(o.kind));
  ok(['up','down'].includes(o.kind)?!o.account:db.accounts.some(a=>a.id===o.account));
  ok(o.kind==='move'?o.to!==o.account&&db.accounts.some(a=>a.id===o.to):!o.to);
  ok(['borrow','pay','up','down'].includes(o.kind)?db.debts.some(d=>d.id===o.debt&&d.start<=o.date):!o.debt);
  ok(o.kind==='pay'||o.fee===0);
  if(o.debt)ok(typeof o.debt==='string');
  if(o.plan)ok(typeof o.plan==='string'&&typeof o.period==='string');
  if(o.plan)ok(good(o.period+'-01')&&events(db,o.period).some(b=>b.id===o.plan&&b.dated&&b.kind===o.kind&&b.cat===o.cat));
 }
 for(const d of db.debts){
  let p=d.base;
  for(const o of db.ops.filter(o=>o.debt===d.id).sort((a,b)=>a.date.localeCompare(b.date)||delta(b)-delta(a))){
   p+=delta(o);if(p<0)throw Error('Погашение больше остатка долга. Проверьте платёж и проценты.');
  }
 }
 return db;
}
if(typeof module!=='undefined')module.exports={annuity,schedule,shift,events,budget,validate,forecast,balance,amount,outstanding,today,month,liquid,debtPlan,reserved};
