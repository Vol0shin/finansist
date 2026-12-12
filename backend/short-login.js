// Pre-login endpoint. Only Supabase Auth issues tokens. The role key is used only
// to call the private rate limiter, never to sign in or to confirm an email.
const site='https://vol0shin.github.io/finansist/';
const headers={
 'Access-Control-Allow-Origin':new URL(site).origin,
 'Access-Control-Allow-Methods':'POST, OPTIONS',
 'Access-Control-Allow-Headers':'apikey, content-type, authorization, x-client-info',
 'Cache-Control':'no-store'
};
const response=(body,status=200)=>Response.json(body,{status,headers});
const error=(error_code,status=400)=>response({error_code},status);
const bytes=new TextEncoder();
const encode=v=>btoa(String.fromCharCode(...new Uint8Array(v)));
function serverKeys(){
 const keys=JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')||'{}');
 const pub=JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')||'{}');
 return {admin:keys.default||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  client:pub.default||Deno.env.get('SUPABASE_ANON_KEY')};
}
async function post(path,key,body){
 const headers={'Content-Type':'application/json',apikey:key};
 if(key.startsWith('eyJ'))headers.Authorization='Bearer '+key;
 return fetch(Deno.env.get('SUPABASE_URL')+path,{method:'POST',headers,
  redirect:'error',signal:AbortSignal.timeout(9000),body:JSON.stringify(body)});
}
async function guard(admin,email,success=false){
 const r=await post('/rest/v1/rpc/finansist_login_guard',admin,{p_email:email,p_success:success});
 if(!r.ok)throw Error('Guard unavailable');
 return await r.json();
}
async function sign(secret,email,pass){
 const key=await crypto.subtle.importKey('raw',bytes.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const mac=await crypto.subtle.sign('HMAC',key,bytes.encode(JSON.stringify(['finansist-v1',email,pass])));
 return 'Ya4!'+encode(mac);
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return error('method_not_allowed',405);
 if(!req.headers.get('content-type')?.startsWith('application/json')||Number(req.headers.get('content-length'))>2048)return error('invalid_input');
 try{
  const {client,admin}=serverKeys();
  if(!admin||!client)return error('auth_unavailable',503);
  if(req.headers.get('apikey')!==client)return error('invalid_client',401);
  const input=await req.json().catch(()=>null);
  if(!input||typeof input.email!=='string'||typeof input.password!=='string')return error('invalid_input');
  const email=input.email.trim().toLowerCase(),pass=input.password,signup=input.mode==='signup';
  if(!email||email.length>254||(!signup&&input.mode!=='login')||Array.from(pass).length<4||pass.length>=12||!pass.trim())return error('invalid_input');
  const challenge=input.code_challenge;
  if(signup&&(typeof challenge!=='string'||!/^[a-zA-Z0-9_-]{43}$/.test(challenge)))return error('invalid_input');
  const secret=await guard(admin,email);
  if(secret==='denied')return error(signup?'owner_only':'invalid_credentials');
  if(secret==='wait'||secret==='daily')return error('limit_'+secret,429);
  if(typeof secret!=='string'||!/^[a-f0-9]{64}$/.test(secret))return error('auth_unavailable',503);
  const password=await sign(secret,email,pass);
  const res=signup
   ?await post('/auth/v1/signup?redirect_to='+encodeURIComponent(site),client,{email,password,code_challenge:challenge,code_challenge_method:'s256'})
   :await post('/auth/v1/token?grant_type=password',client,{email,password});
  const data=await res.json().catch(()=>null);
  if(!res.ok)return error(data?.error_code||'auth_error',res.status);
  if(signup)return response({confirmed:!!data?.user?.email_confirmed_at});
  if(!data?.access_token||!data?.refresh_token||!data?.user?.email_confirmed_at||data.user.email?.toLowerCase()!==email)return error('invalid_credentials');
  await guard(admin,email,true).catch(()=>{});
  return response({access_token:data.access_token,refresh_token:data.refresh_token,expires_at:data.expires_at,
   user:{id:data.user.id,email:data.user.email,email_confirmed_at:data.user.email_confirmed_at}});
 }catch{return error('auth_unavailable',503)}
});
