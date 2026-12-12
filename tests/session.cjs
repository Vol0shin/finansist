// Run only against the isolated local app. All Supabase requests use mocks.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const url=process.env.FINANCE_TEST_URL||'http://127.0.0.1:8274/';
if(new URL(url).hostname!=='127.0.0.1')throw Error('Use a loopback test server');
(async()=>{
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'finansist-session-test-'));
 let ctx,server,session=0,signins=0,renewals=0,revoked=false,failNetwork=false,loseAccess=false,clockOffset=0;
 const user={id:'11111111-2222-4333-8444-555555555555',email:'tester@example.invalid',email_confirmed_at:'2026-01-01'};
 const errors=[];
 function watch(p){p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(9000);return p}
 async function boot(){
  ctx=await chromium.launchPersistentContext(profile,{channel:'chrome',headless:true,viewport:{width:375,height:812}});
  await ctx.route('https://*.supabase.co/**',async route=>{
   const req=route.request(),u=new URL(req.url()),body=req.postDataJSON();
   const send=(json,status=200)=>route.fulfill({json,status,headers:{'Access-Control-Allow-Origin':new URL(url).origin}});
   if(failNetwork)return route.abort();
   const invalid=()=>send({error_code:'bad_jwt'},401);
   if(u.pathname==='/auth/v1/token'){
    if(u.searchParams.get('grant_type')==='refresh_token'){
     if(revoked||body.refresh_token!=='refresh-'+session)return send({error_code:'refresh_token_not_found'},400);
     renewals++;
    }else{
     assert.equal(body.password,'long-test-password');signins++;revoked=false;
    }
    session++;
    return send({user,access_token:'access-'+session,refresh_token:'refresh-'+session,expires_at:Math.floor((Date.now()+clockOffset)/1000)+3600});
   }
   if(u.pathname==='/auth/v1/logout')return send({});
   if(revoked||loseAccess||req.headers().authorization!=='Bearer access-'+session){
    loseAccess=false;return invalid()
   }
   if(u.pathname==='/auth/v1/user')return send(user);
   assert.equal(u.pathname,'/rest/v1/finansist_ledger');
   if(req.method()!=='GET')server={...body,owner_id:user.id};
   return send(server?[server]:[]);
  });
  const p=watch(ctx.pages()[0]||await ctx.newPage());
  await p.goto(url);return p
 }
 const home=async p=>{await p.locator('nav button').first().waitFor();await p.getByText('Синхронизировано',{exact:true}).waitFor()};
 const login=async(p,remember=true)=>{
  await p.locator('[name=email]').fill(user.email);
  const check=p.locator('[name=remember]');assert(await check.isChecked());
  if(!remember)await check.uncheck();
  await p.locator('[name=password]').fill('long-test-password');
  await p.locator('dialog .primary').click();await home(p)
 };
 const gate=async p=>{await p.locator('#loginForm').waitFor();assert.equal(await p.locator('nav button').count(),0)};
 const logout=async p=>{await p.locator('[data-a=settings]').click();await p.locator('[data-a=signout]').click();await gate(p)};
 try{
  let p=await boot();await gate(p);await login(p);
  assert(await p.evaluate(async()=>{
   const saved=await load('finansist-session-v1');
   return saved.key.extractable===false&&saved.cipher instanceof ArrayBuffer&&!('token'in saved)&&!('password'in saved)&&!localStorage.length;
  }));
  await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
  await ctx.close();p=await boot();await home(p);
  assert.equal(signins,1);
  console.log('PASS saved login across full browser restart');
  // Simulate offline changes and close all tabs without a sign-out.
  await ctx.setOffline(true);await p.reload();await p.waitForSelector('nav button');
  await p.locator('.action-out').click();
  await p.locator('dialog [name=cat]').fill('Поездка');await p.locator('dialog [name=value]').fill('243');
  await p.locator('dialog .primary').click();await p.locator('dialog').waitFor({state:'hidden'});
  assert.equal(server.payload.ops.length,0);
  await p.reload();await p.waitForSelector('nav button');
  assert.equal(await p.evaluate(()=>db.ops[0].value),24300);
  await ctx.setOffline(false);await home(p);assert.equal(server.payload.ops[0].value,24300);
  assert.equal(signins,1);
  // A transient network failure should not consume the saved login.
  failNetwork=true;await p.reload();await p.waitForSelector('nav button');failNetwork=false;
  await p.reload();await home(p);
  console.log('PASS offline startup, local changes, reconnect and transient network loss');
  // Force both tabs to renew an expired token at once.
  const second=watch(await ctx.newPage());await second.goto(url);await home(second);
  clockOffset=3700000;
  const time=Date.now()+clockOffset;
  await Promise.all([p,second].map(t=>t.clock.setFixedTime(new Date(time))));
  await Promise.all([p,second].map(t=>t.evaluate(()=>Cloud.sync())));
  assert.equal(renewals,1);await home(p);await home(second);
  await logout(p);await gate(second);await second.close();
  await p.reload();await gate(p);assert(!await p.evaluate(()=>load('finansist-session-v1')));
  console.log('PASS single refresh across tabs and sign-out propagation');
  await login(p,false);await p.reload();await gate(p);
  await login(p);loseAccess=true;await p.reload();await home(p);assert.equal(renewals,2);
  await p.reload();await home(p);assert.equal(renewals,2);
  revoked=true;await p.reload();await gate(p);
  assert(!await p.evaluate(()=>load('finansist-session-v1')));
  assert(await p.evaluate(async()=>!!(await load('finansist-secure-v2'))));
  assert.deepEqual(errors,[]);
  console.log('PASS opt-out, token rotation, invalidated session, intact encrypted copy')
 }finally{
  if(ctx)await ctx.close();
  if(path.dirname(profile)===os.tmpdir()&&path.basename(profile).startsWith('finansist-session-test-'))fs.rmSync(profile,{recursive:true,force:true})
 }
})().catch(err=>{console.error(err);process.exitCode=1});
