// Run in the isolated browser and mock cloud supplied by cloud.cjs.
module.exports=async function checkDebts({p,go,fill,synced,submit},device){
 const assert=require('node:assert/strict');
 const select=(k,v)=>p.locator(`dialog [name="${k}"]`).selectOption(v);
 const click=key=>p.locator(`dialog [data-a^="${key}:"]`).first().click();
 const snap=async key=>{
  if(process.env.SCREENSHOTS)await p.screenshot({path:`work/debts-${key}.png`,animations:'disabled'});
  assert.equal(await p.evaluate(()=>document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth+1),true);
 };
 const state=()=>p.evaluate(()=>{
  const d=db.debts[0];
  return {balance:liquid(db),income:totals('in'),expense:totals('out'),left:outstanding(db,d),events:debtPlan(db,d).length,plan:cadence(d)};
 });
 const saved=async()=>{
  await submit();
  await p.waitForSelector('dialog [data-a^="editdebt:"]');await synced()
 };
 const before=await p.evaluate(()=>({balance:liquid(db),income:totals('in'),expense:totals('out')}));
 await go('newdebt');
 assert.equal(await p.locator('[name=payment]').isVisible(),false);
 await fill('name','Долг другу');await fill('original','100000');
 await select('charge','percent');await fill('percent','15');
 assert.match(await p.locator('#agreement').innerText(),/115\s?000/);
 await snap('form');await saved();await snap('overview');
 assert.deepEqual(await state(),{...before,left:11500000,events:0,plan:'free'});
 await click('pay');await fill('value','30000');await snap('pay');await saved();
 assert.deepEqual(await state(),{...before,left:8500000,events:0,plan:'free'});
 await click('calc');await fill('part','10000');await fill('step','20000');
 assert.match(await p.locator('#scenario').innerText(),/75\s?000/);
 assert.match(await p.locator('#scenario').innerText(),/15\s?000/);
 await click('debt');
 const other=await device();
 await other.login();await other.synced();
 assert.equal(await other.p.evaluate(()=>outstanding(db,db.debts[0])),8500000);
 await other.ctx.close();
 await click('editdebt');await select('schedule','once');await saved();
 assert.deepEqual(await state(),{...before,left:8500000,events:1,plan:'once'});
 await click('pay');await fill('value','90000');await submit();
 await p.locator('dialog .error').filter({hasText:'больше остатка'}).waitFor();
 await p.locator('#allPay').click();await saved();
 assert.deepEqual(await state(),{...before,left:0,events:0,plan:'once'});
 await go('close');await go('newdebt');await fill('name','Заём на карту');await fill('original','100000');
 await select('charge','fixed');await fill('fixed','15000');await select('mode','new');
 await saved();
 assert.deepEqual(await state(),{...before,balance:before.balance+10000000,left:11500000,events:0,plan:'free'});
 await click('editdebt');await fill('original','90000');await saved();
 assert.deepEqual(await state(),{...before,balance:before.balance+9000000,left:10500000,events:0,plan:'free'});
 await click('editdebt');await select('mode','none');await p.locator('[name=detach]').check();await saved();
 assert.deepEqual(await state(),{...before,left:10500000,events:0,plan:'free'});
 await go('close');await p.locator('dialog').waitFor({state:'hidden'});await go('goto:stats');
 await go('tab:debts');
 assert.match(await p.locator('#app').innerText(),/105\s?000/);
 assert.match(await p.locator('#app').innerText(),/15\s?000/);
 await p.setViewportSize({width:320,height:800});
 await go('newdebt');await select('type','loan');await fill('name','Кредит');await fill('original','15000');await fill('rate','12');await snap('loan');await saved();
 const loanState=await state();
 assert.equal(loanState.left,1500000);assert.equal(loanState.plan,'monthly');assert(loanState.events>0);
 assert.equal(loanState.income,before.income);assert.equal(loanState.balance,before.balance);
 const noSchedule=async()=>{
  for(const key of ['payment','due','term','unit']){
   const field=p.locator('dialog [name="'+key+'"]');
   assert(await field.isHidden());assert(await field.isDisabled());
  }
 };
 await click('editdebt');await p.locator('[name=unscheduled]').check();await noSchedule();
 await snap('credit-free');await saved();
 assert.deepEqual(await state(),{...before,left:1500000,events:0,plan:'free'});
 assert.doesNotMatch(await p.locator('dialog').innerText(),/Ближайший платёж|Платёж в месяц/);
 await click('pay');assert.equal(await p.locator('dialog [name=fee]').inputValue(),'0');
 await fill('value','1000');await saved();
 await click('editdebt');assert(await p.locator('[name=unscheduled]').isChecked());
 await noSchedule();await p.locator('[name=unscheduled]').uncheck();
 assert.equal(await p.locator('[name=rate]').inputValue(),'12');
 await saved();assert.equal((await state()).left,1400000);assert((await state()).events>0);
 await go('close');await go('newdebt');
 await select('direction','other');await select('type','loan');await fill('rate','14');
 await select('type','kubyshka');await fill('original','25000');await noSchedule();
 for(const key of ['unscheduled','rate','goal','direction'])assert(await p.locator('dialog [name="'+key+'"]').isDisabled());
 await snap('kub');await saved();await snap('kub-detail');
 const kubState={...before,events:0,plan:'free',left:2500000};
 assert.deepEqual(await state(),kubState);
 assert.match(await p.locator('dialog').innerText(),/Кубышка/);
 assert.doesNotMatch(await p.locator('dialog').innerText(),/Ближайший платёж|Платёж в месяц|Срок возврата/);
 assert(await p.evaluate(()=>{const d=db.debts[0];return d.kubyshka&&!d.out&&!d.rate&&!d.due&&!d.goal&&!d.payment&&!d.term}));
 await click('commission');await fill('value','300');await snap('commission');await saved();
 assert.deepEqual(await state(),{...kubState,left:2530000});
 await click('op');await select('chargeMode','paid');await saved();
 assert.deepEqual(await state(),kubState);
 await click('commission');await fill('value','150');await saved();
 await click('pay');assert.equal(await p.locator('dialog [name=fee]').count(),0);
 await fill('value','150');await saved();assert.deepEqual(await state(),kubState);
 await click('adjust');await fill('value','20000');await saved();
 assert.deepEqual(await state(),{...kubState,left:2000000});
 await click('borrow');await fill('value','5000');await saved();
 assert.deepEqual(await state(),kubState);
 await click('editdebt');assert.equal(await p.locator('[name=type]').inputValue(),'kubyshka');
 await noSchedule();await saved();assert.deepEqual(await state(),kubState);
 const reloaded=await device();await reloaded.login();await reloaded.synced();
 assert(await reloaded.p.evaluate(()=>{const d=db.debts[0];return d.kubyshka&&outstanding(db,d)===2500000&&debtPlan(db,d).length===0&&db.ops.filter(o=>o.commission).length===2}));
 await reloaded.ctx.close();
 await click('pay');await p.locator('#allPay').click();await saved();
 assert.deepEqual(await state(),{...kubState,left:0});
 console.log('PASS unscheduled credit, Кубышка, manual commissions, adjustments, sync and full repayment');
 await go('close');await go('goto:home');
 // Simulate an existing record created by the previous version with an
 // incorrect 115,000 receipt. Work entirely in this isolated mock ledger.
 await p.evaluate(async()=>{
  const key=id();
  await save(x=>{
   x.debts.unshift({id:key,name:'Старый долг',out:false,loan:false,original:11500000,base:0,rate:0,term:12,payment:960000,start:today(),due:shift(today())});
   x.ops.unshift({id:id(),kind:'borrow',value:11500000,account:x.accounts[0].id,date:today(),fee:0,cat:'Долги',debt:key,name:'Старый долг'});
  });
  detail(key);
 });
 await synced();await click('editdebt');await fill('original','100000');
 await select('charge','percent');await fill('percent','15');await select('schedule','free');await saved();
 assert.deepEqual(await state(),{...before,balance:before.balance+10000000,left:11500000,events:0,plan:'free'});
 await click('pay');await p.locator('#allPay').click();await saved();
 assert.deepEqual(await state(),{...before,balance:before.balance-1500000,expense:before.expense+1500000,left:0,events:0,plan:'free'});
 console.log('PASS flexible debt, partial & full settlement, sync, optional receipts, credit');
};
