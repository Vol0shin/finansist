// Run against an isolated, local http server. Supabase traffic is simulated.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const url=process.env.FINANCE_TEST_URL||'http://127.0.0.1:8274/';
if(new URL(url).hostname!=='127.0.0.1')throw Error('Use a loopback test server');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 const errors=[];
 let server=null,fail=false,signup=false;
 async function device(){
 const ctx=await browser.newContext({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
 const p=await ctx.newPage();p.setDefaultTimeout(5800);
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
 await ctx.route('https://*.supabase.co/**',async route=>{
 const req=route.request(),path=new URL(req.url()),body=req.postDataJSON();
 if(fail)return route.abort();
 const respond=(json,status=200)=>route.fulfill({status,json,headers:{'Access-Control-Allow-Origin':new URL(url).origin}});
 const uid='11111111-2222-4333-8444-555555555555';
 if(path.pathname.endsWith('/signup')){assert.equal(body.code_challenge_method,'s256');signup=true;return respond({id:uid})}
 if(path.pathname.endsWith('/token'))return body.password==='example-pass-456'?respond({access_token:'demo',refresh_token:'mock',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:uid,email:body.email,email_confirmed_at:'2026-01-01'}}):respond({error_code:'invalid_credentials'},400);
 if(path.pathname.endsWith('/logout'))return respond({});
 assert.equal(req.headers().authorization,'Bearer demo');
 if(req.method()==='POST'&&server)return respond({code:'23505'},409);
 if(req.method()==='PATCH'&&path.searchParams.get('revision')!=='eq.'+server.revision)return respond([]);
 if(req.method()!=='GET')server={...body,owner_id:uid};
 return respond(server?[server]:[]);
 });
 await p.goto(url);await p.waitForSelector('#loginForm');
 const go=a=>p.locator('[data-a="'+a+'"]:visible').first().click(),fill=(k,v)=>p.locator('dialog [name="'+k+'"]').fill(String(v)),submit=()=>p.locator('dialog form button.primary').click();
 const login=async(pass='example-pass-456')=>{await fill('email','example@example.invalid');await fill('password',pass);await submit()};
 const synced=async()=>p.waitForFunction(()=>document.querySelector('[data-sync]')?.textContent==='Синхронизировано');
 return {ctx,p,go,fill,login,synced,submit}
 }
 try{
 let {ctx,p,go,login,fill,synced,submit}=await device();
 if(process.env.SCREENSHOTS)await p.screenshot({path:'work/login.png'});
 await p.keyboard.press('Escape');assert.equal(await p.locator('dialog').isVisible(),true);
 await p.locator('[data-mode=signup]').click();
 await fill('again','example-pass-456');await login();await p.waitForSelector('[data-mode=login].on');assert.ok(signup);
 await login('bad-password');await p.waitForSelector('.error:not(:empty)');assert.equal(await p.locator('nav button').count(),0);
 await p.evaluate(async()=>{let x=empty();x.accounts[0].base=750000;x.revision=id();const t=storage.transaction('ledger','readwrite');t.objectStore('ledger').put(x,'current');return new Promise(ok=>t.oncomplete=()=>ok(true))});
 await login();await synced();assert.equal(server.payload.accounts[0].base,750000);
 assert.ok(await p.evaluate(async()=>!(await load('current'))&&(await load('finansist-secure-v2')).cipher instanceof ArrayBuffer));
 if(process.env.SCREENSHOTS)await p.screenshot({path:'work/cloud-home.png'});
 await require('./home.cjs')({p,go,fill,synced,submit});
 assert.equal(server.payload.notes.length,3);
 await require('./sheets.cjs')({p,go,fill});
 await go('tx:out');await fill('cat','Проезд');await fill('value','80');await submit();await p.waitForSelector('dialog',{state:'hidden'});await synced();assert.equal(server.payload.ops.length,1);
 await go('settings');const download=p.waitForEvent('download');await go('export');const file=await (await download).path();
 const fs=require('node:fs');const copy=JSON.parse(fs.readFileSync(file,'utf8'));assert.equal(copy.ops[0].value,8000);assert.equal(copy.notes.length,3);assert.ok(!copy.access_token);
 await go('signout');await p.waitForSelector('#loginForm');assert.ok(!(await p.locator('body').innerText()).includes('Проезд'));
 await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));await ctx.setOffline(true);await p.reload();await p.waitForSelector('#loginForm');await login('bad-password');await p.waitForSelector('.error:not(:empty)');await login();await p.waitForSelector('nav button');
 await go('tx:in');await fill('cat','Продажа');await fill('value','170');await submit();await p.waitForSelector('dialog',{state:'hidden'});assert.equal(server.payload.ops.length,1);
 await ctx.setOffline(false);await p.reload();await login();await synced();assert.equal(server.payload.ops.length,2);
 const second=await device();await second.login();await second.synced();
 assert.equal(await second.p.evaluate(()=>db.ops.length),2);assert.equal(await second.p.evaluate(()=>db.notes.length),3);
 await go('tx:in');await fill('cat','Другое');await fill('value','400');await submit();await p.waitForSelector('dialog',{state:'hidden'});await synced();
 await second.go('tx:out');await second.fill('cat','Подарок');await second.fill('value','100');await second.submit();await second.p.waitForFunction(()=>document.querySelector('[data-sync]')?.textContent.includes('версии'));
 assert.equal(server.payload.ops[0].value,40000);
 await second.go('syncinfo');await second.go('usecloud');await second.p.waitForSelector('dialog',{state:'hidden'});await second.synced();
 assert.equal(await second.p.evaluate(()=>db.ops[0].value),40000);
 assert.equal(await second.p.evaluate(()=>Cloud.copy.ops[0].value),10000);
 await go('settings');await p.locator('#backup').setInputFiles(file);await submit();await p.waitForSelector('dialog',{state:'hidden'});await synced();assert.equal(server.payload.ops.length,1);
 await go('settings');await go('demo');assert.equal(await p.locator('#recentOps .row').count(),3);await go('monthly:out');
 const feeRow=p.locator('#results .row').filter({hasText:'Проценты · Платёж'});
 assert.match(await feeRow.innerText(),/1\s?060/);
 await go('filter:in');assert.equal(await feeRow.count(),0);
 await go('filter:debt');assert.match(await p.locator('#results').innerText(),/6\s?200/);
 await go('goto:home');await go('newdebt');
 await p.locator('dialog [name=type]').selectOption('loan');
 await p.waitForSelector('.sheet-art.credit .f-loan');
 await go('close');await go('demo');
 await require('./debts.cjs')({p,go,fill,synced,submit},device);
 await require('./features.cjs')({p,go,fill,synced,submit});
 assert.deepEqual(errors,[]);console.log('PASS flowers, monthly interest, auth, migration, encrypted cache, offline, two devices, conflict, JSON import/export');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
