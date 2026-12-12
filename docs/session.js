'use strict';

// IndexedDB structured-clones non-exportable CryptoKeys. Only a remembered
// session retains the ability to unlock the local snapshot across restarts.
// Use separate authenticated data for this record and the financial snapshot.
const Remember=(()=>{
 const slot='finansist-session-v1',encoder=new TextEncoder(),decoder=new TextDecoder();
 const channel=typeof BroadcastChannel==='function'?new BroadcastChannel(slot):null;
 const params=(session,iv)=>({name:'AES-GCM',iv,additionalData:encoder.encode(slot+':'+session)});
 const expired=()=>Object.assign(Error('Войдите заново.'),{status:401,code:'session_missing'});
 async function encode(session,key,token,userId){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const {access_token,refresh_token,expires_at}=token;
  if(!access_token||!refresh_token||!Number.isFinite(expires_at)||!userId||key.extractable)throw expired();
  const cipher=await crypto.subtle.encrypt(params(session,iv),key,encoder.encode(JSON.stringify({access_token,refresh_token,expires_at,userId})));
  return {session,key,iv,cipher,version:crypto.randomUUID()};
 }
 async function decode(row){
  const data=await crypto.subtle.decrypt(params(row.session,row.iv),row.key,row.cipher);
  const {userId,access_token,refresh_token,expires_at}=JSON.parse(decoder.decode(data));
  if(!userId||!access_token||!refresh_token||!Number.isFinite(expires_at))throw expired();
  return {session:row.session,key:row.key,userId,token:{access_token,refresh_token,expires_at}};
 }
 function write(next,expected,version){
  return new Promise((ok,fail)=>{
   const tx=storage.transaction('ledger','readwrite'),store=tx.objectStore('ledger'),prior=store.get(slot);
   let changed=false,old;
   prior.onsuccess=()=>{
    old=prior.result?.session;
    if(expected&&expected!==old||version&&version!==prior.result?.version){changed=true;return}
    if(next)store.put(next,slot);else store.delete(slot);
   };
   tx.oncomplete=()=>{
    if(!changed&&old&&old!==next?.session)channel?.postMessage(old);
    ok(!changed)
   };
   tx.onabort=()=>fail(tx.error||Error('Не удалось изменить сохранённый вход.'));
  })
 }
 async function read(){
  const row=await load(slot);
  if(!row)return null;
  try{return await decode(row)}
  catch{await write(null,row.session,row.version);throw expired()}
 }
 async function start(key,token,uid){
  const session=crypto.randomUUID();
  await write(await encode(session,key,token,uid));
  return session
 }
 async function rotate(session,uid,previous,renew){
  // Supabase rotates refresh tokens. Re-read inside the lock so other tabs
  // can reuse a newly issued pair instead of spending the same token again.
  const run=async()=>{
   const row=await load(slot);
   if(row?.session!==session)throw expired();
   const saved=await decode(row);
   if(saved.userId!==uid)throw expired();
   if(saved.token.access_token!==previous.access_token&&saved.token.expires_at*1000>Date.now()+60000)return saved.token;
   const fresh=await renew(saved.token);
   const next=await encode(session,row.key,fresh,uid);
   if(await write(next,session,row.version))return fresh;
   const current=await read();
   if(current?.session!==session||current.userId!==uid)throw expired();
   return current.token
  };
  return navigator.locks?navigator.locks.request(slot,run):run()
 }
 return {start,read,rotate,expired,remove:session=>write(null,session),
  matches:async session=>(await load(slot))?.session===session,
  onForget:fn=>{if(channel)channel.onmessage=e=>fn(e.data)}}
})();
