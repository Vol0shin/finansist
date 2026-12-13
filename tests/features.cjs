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
 const requests=[];
 await p.route('https://*.supabase.co/functions/v1/market**',r=>{
  const params=new URL(r.request().url()).searchParams;
  if(params.get('board')!=='TQCB')return r.fulfill({json:feed});
  requests.push(params.toString());
  const code='RU000TEST123';
  const rows=params.get('q')==='Компания'||params.get('ids')===code?[[code,'Тест 01','SUR',1000,25]]:[['RU000A108RQ7','SELGOLD003','SUR',10089.56,132.13]];
  return r.fulfill({json:{securities:{columns:feed.securities.columns,data:rows},marketdata:{columns:feed.marketdata.columns,data:[[rows[0][0],95,'12:35','12:20']]}}});
 });
 await go('holding');await choose('board','TQCB');await fill('ticker','Селигдар');
 assert.equal(await p.locator('#seclist button').count(),14);
 await fill('ticker','GOLD03');await p.locator('[data-a="pick:RU000A108RQ7"]').click();
 assert.equal(await p.locator('dialog [name=ticker]').inputValue(),'RU000A108RQ7');
 await fill('ticker','Компания');await p.locator('[data-a="pick:RU000TEST123"]').click();
 await fill('qty',2);await save();
 await p.evaluate(()=>catalog.TQCB.clear());
 await go('quotes');await p.waitForFunction(()=>!updating);
 assert(requests.some(r=>r.includes('ids=RU000TEST123')));
 assert.equal(await p.evaluate(()=>catalog.TQCB.get('RU000TEST123').price),97500);
 console.log('PASS 14 Seligdar issues, issuer search and saved corporate quotes outside default list');
 console.log('PASS running totals, one-offs, reminders, variable rate, portfolio + bonds');
};
