const assert=require('node:assert/strict');
module.exports=async({p,go,fill,synced,submit})=>{
 const choose=(name,v)=>p.locator('dialog [name='+name+']').selectOption(v);
 const save=async()=>{await submit();await p.locator('dialog').waitFor({state:'hidden'});await synced()};
 const spent=()=>p.evaluate(()=>totals('out'));
 const initial=await spent();
 await go('close');await go('goto:home');
 for(const [mode,amount,total] of [['running',10000,10000],['single',20000,30000],['running',15000,35000],['running',20000,40000]]){
  await go('tx:out');
  if(mode==='single')await fill('cat','Крупная покупка');else await choose('spending',mode);
  await fill('clock','13:25');await fill('value',amount);await save();assert.equal(await p.evaluate(()=>db.ops[0].clock),'13:25');assert.equal(await spent(),initial+total*100);
 }
 await go('tx:out');await choose('spending','subscription');await fill('service','Музыка');await fill('value','199');await fill('remind',await p.evaluate(()=>today()));await save();
 assert.match(await p.locator('#alerts').innerText(),/Музыка/);
 await p.locator('#alerts button').click();await save();assert.equal(await p.locator('#alerts').innerText(),'');
 await p.evaluate(()=>detail(db.debts.find(d=>d.loan&&!d.kubyshka).id));
 await p.locator('dialog [data-a^="rates:"]').click();await fill('rate',17);await submit();await p.waitForSelector('dialog [data-a^="rates:"]');await synced();await go('close');
 assert.equal(await p.evaluate(()=>rateAt(db.debts.find(d=>d.loan&&!d.kubyshka))),17);
 const feed={securities:{columns:['SECID','SHORTNAME','FACEUNIT','FACEVALUE','ACCRUEDINT'],data:[['LKOH','ЛУКОЙЛ','SUR',1000,25]]},marketdata:{columns:['SECID','LAST','SYSTIME','UPDATETIME'],data:[['LKOH',6000,'12:35','12:20']]}};
 let direct=0,viaServer=0;
 await p.route('https://iss.moex.com/**',r=>{direct++;return r.fulfill({json:feed})});
 await p.route('https://*.supabase.co/functions/v1/market**',r=>{
  assert.equal(r.request().headers().authorization,'Bearer demo');
  viaServer++;
  return r.fulfill({status:viaServer===1?200:502,json:feed});
 });
 await go('goto:portfolio');await go('holding');await fill('ticker','лукойл');await fill('qty',10);await fill('cost',5000);
 await p.locator('#quoteHint').filter({hasText:'12:20'}).waitFor();await save();
 assert.equal(await p.evaluate(()=>db.snapshots.at(-1).v),6000000);
 assert.equal(viaServer,1);assert.equal(direct,0);
 await go('quotes');await p.waitForFunction(()=>!updating);
 assert.equal(viaServer,2);assert.equal(direct,1);
 assert.equal(await p.evaluate(()=>parseBoard('TQOB',{securities:{columns:['SECID','SHORTNAME','FACEUNIT','FACEVALUE','ACCRUEDINT'],data:[['SU','ОФЗ','SUR',1000,25]]},marketdata:{columns:['SECID','LAST'],data:[['SU',95]]}})[0].price),97500);
 await p.screenshot({path:'work/portfolio.png'});
 console.log('PASS running totals, one-offs, reminders, variable rate, portfolio + bonds');
};
