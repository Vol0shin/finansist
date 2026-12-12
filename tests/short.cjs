// Uses the deployed handler's source with fake Supabase Auth and PostgREST endpoints.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const url=process.env.FINANCE_TEST_URL||'http://127.0.0.1:8274/';
if(new URL(url).hostname!=='127.0.0.1')throw Error('Use a loopback test server');
const endpoint='https://local-test.invalid';
const account='tester@example.invalid';
let handler,credential,registered=false,confirmed=false,attempts=0,requests=0,publicKey,server=null;
const fakeRuntime={
 env:{get:k=>({SUPABASE_URL:endpoint,SUPABASE_SECRET_KEYS:JSON.stringify({default:'test-admin'}),SUPABASE_PUBLISHABLE_KEYS:JSON.stringify({default:publicKey})})[k]},
 serve:cb=>handler=cb
};
async function fakeFetch(address,options){
 const path=address.slice(endpoint.length),body=JSON.parse(options.body);
 if(path==='/rest/v1/rpc/finansist_login_guard'){
  assert.equal(options.headers.apikey,'test-admin');
  if(body.p_email!==account)return Response.json('denied');
  if(body.p_success){attempts=0;return Response.json('ok')}
  return Response.json(++attempts>5?'wait':'ab'.repeat(32))
 }
 assert.equal(options.headers.apikey,publicKey);
 assert.equal(body.email,account);
 assert.equal(body.password.length,48);
 if(path.startsWith('/auth/v1/signup?')){
  assert.equal(body.code_challenge_method,'s256');assert.equal(body.code_challenge.length,43);
  assert.equal(new URL(address).searchParams.get('redirect_to'),'https://vol0shin.github.io/finansist/');
  credential=body.password;registered=true;return Response.json({id:'mock'});
 }
 assert.equal(path,'/auth/v1/token?grant_type=password');
 if(!registered||credential!==body.password)return Response.json({error_code:'invalid_credentials'},{status:400});
 if(!confirmed)return Response.json({error_code:'email_not_confirmed'},{status:400});
 return Response.json({user:{id:'11111111-2222-4333-8444-555555555555',email:account,email_confirmed_at:'2026-01-01'},access_token:'test',refresh_token:'mock',expires_at:Math.floor(Date.now()/1000)+3600});
}
new Function('Deno','fetch',fs.readFileSync('backend/short-login.js','utf8'))(fakeRuntime,fakeFetch);
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 const errors=[];
 async function device(){
  const ctx=await browser.newContext({viewport:{width:360,height:800},isMobile:true,hasTouch:true});
  const p=await ctx.newPage();p.setDefaultTimeout(7500);
  p.on('pageerror',err=>errors.push(err.message));
  await ctx.route('https://*.supabase.co/**',async route=>{
   const req=route.request(),path=new URL(req.url()).pathname;
   const reply=(json,status=200)=>route.fulfill({json,status,headers:{'Access-Control-Allow-Origin':new URL(url).origin}});
   if(path==='/functions/v1/short-login'){
    requests++;publicKey=req.headers().apikey;assert(publicKey);
    const res=await handler(new Request(req.url(),{method:'POST',headers:req.headers(),body:req.postData()}));
    const data=await res.json();
    if(credential)assert(!JSON.stringify(data).includes(credential));
    return reply(data,res.status)
   }
   if(path==='/auth/v1/logout')return reply({});
   assert.equal(path,'/rest/v1/finansist_ledger');
   assert.equal(req.headers().authorization,'Bearer test');
   if(req.method()!=='GET')server={...req.postDataJSON(),owner_id:'11111111-2222-4333-8444-555555555555'};
   return reply(server?[server]:[]);
  });
  const form=p.locator('#loginForm'),submit=async(pass,again,email=account)=>{
   await form.locator('[name=email]').fill(email);
   await form.locator('[name=password]').fill(pass);
   if(again)await form.locator('[name=again]').fill(again);
   await form.locator('button.primary').click();
  };
  await p.goto(url);await form.waitFor();
  return {ctx,p,submit}
 }
 try {
  const {p,ctx,submit}=await device();
  await p.locator('[data-mode=signup]').click();
  const err=p.locator('.error');
  await submit('047','047');
  assert.equal(requests,0);
  await submit('0472','0473');assert.match(await err.innerText(),/не совпадают/);assert.equal(requests,0);
  await submit('0472','0472','other@example.invalid');await err.filter({hasText:'владельца'}).waitFor();
  assert.equal(registered,false);
  await submit('0472','0472');await p.locator('[data-mode=login].on').waitFor();
  assert(registered);assert.notEqual(credential,'0472');
  await submit('0472');await err.filter({hasText:'подтвердите'}).waitFor();confirmed=true;
  await submit('1272');await err.filter({hasText:'Проверьте'}).waitFor();
  attempts=5;await submit('0472');await err.filter({hasText:'15 минут'}).waitFor();attempts=0;
  await submit('0472');await p.getByText('Синхронизировано',{exact:true}).waitFor();assert.equal(attempts,0);
  assert(await p.evaluate(async()=>{const vault=await load('finansist-secure-v2');return vault.deviceKey.extractable===false&&vault.cipher instanceof ArrayBuffer}));
  await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
  const other=await device();await other.submit('0472');await other.p.getByText('Синхронизировано',{exact:true}).waitFor();
  const calls=requests;
  await ctx.setOffline(true);await p.reload();await p.waitForSelector('nav button');
  await p.locator('[data-a=settings]').click();await p.locator('[data-a=signout]').click();
  await p.locator('#loginForm').waitFor();
  await p.reload();await p.locator('#loginForm').waitFor();
  await submit('1222');await err.filter({hasText:'Неверная'}).waitFor();
  await submit('0472');await p.waitForSelector('nav button');
  assert.equal(requests,calls);assert.deepEqual(errors,[]);
  console.log('PASS 3 rejected, 4 accepted, owner, confirmation, incorrect password, throttle, second device, protected offline copy');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
