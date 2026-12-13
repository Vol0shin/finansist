'use strict';

/* IndexedDB holds an encrypted snapshot and an unsent revision.
   Remembered sessions use a separate encrypted record. Passwords are never stored. */
const Cloud=(()=>{
 let conflictingRevision,deviceKey=null,remembered=null,needsCheck=false;
 const shortRoute='/functions/v1/short-login';
 // The previous form required 12 UTF-16 code units. Keep existing credentials on the original route.
 const short=pass=>pass.length<12;
 const origin='https://xpucrzqhhuypnwvhhdsv.supabase.co', publicKey='sb_publishable_PcG2sGY0yz4v0WTASipOng__oNacuyE';
 const encoder=new TextEncoder(),decoder=new TextDecoder(),vaultId='finansist-secure-v2';
 const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
 let token=null,key=null,salt,uid,base=null,stamp=null,previous,importCopy,dirty=false,active=false;
 let running,again=false,refreshing,status='',conflict=false,entering=false,legacy=false,onlineNeeded=false;
 const random=n=>crypto.getRandomValues(new Uint8Array(n));
 const localError='В другой вкладке изменились данные. Войдите заново.';
 const setStatus=s=>{status=s;for(const e of document.querySelectorAll('[data-sync]')){e.textContent=s;e.toggleAttribute('data-ok',s==='Синхронизировано')}};
 const statusBar=()=>demo?'':`<button class="cloud-state" type="button" data-a="syncinfo"><i></i><span data-sync ${status==='Синхронизировано'?'data-ok':''}>${esc(status)}</span></button>`;
 async function derive(email,password,s){
  const source=encoder.encode(email+'\n'+password);
  const material=deviceKey?await crypto.subtle.sign('HMAC',deviceKey,source):source;
  const k=await crypto.subtle.importKey('raw',material,'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt:s,iterations:600000,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
 }
 // Reserve a local attempt atomically across tabs. A successful unlock clears this window.
 async function offlineAttempt(reset=false){
  return new Promise((ok,fail)=>{
   const tx=storage.transaction('ledger','readwrite'),s=tx.objectStore('ledger'),prior=s.get(vaultId);
   let message=localError;
   prior.onsuccess=()=>{
    const row=prior.result;
    if(!row||row.stamp!==stamp){tx.abort();return}
    const now=Date.now(),recent=(row.attempts||[]).filter(t=>t>now-900000);
    if(!reset&&recent.length>=5){message='Слишком много попыток. Войдите через интернет или повторите через 15 минут.';tx.abort();return}
    row.attempts=reset?[]:[...recent,now];s.put(row,vaultId)
   };
   tx.oncomplete=()=>ok();tx.onabort=()=>fail(Error(message));
  })
 }
 async function storeCache(state,oldRevision=null){
  const iv=random(12),cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encoder.encode(JSON.stringify(state)));
  const nextStamp=id();
  await new Promise((ok,fail)=>{
   const tx=storage.transaction('ledger','readwrite'),s=tx.objectStore('ledger'),prior=s.get(vaultId),orig=s.get('current');
   let stale=false;
   orig.onsuccess=()=>{
    if((prior.result?.stamp||null)!==stamp||(oldRevision!==null&&orig.result?.revision!==oldRevision)){stale=true;tx.abort();return}
    s.put({iv,salt,cipher,stamp:nextStamp,deviceKey},vaultId);
    if(legacy){for(const k of ['current','previous','beforeImport'])s.delete(k)}
   };
   tx.oncomplete=ok;
   tx.onabort=()=>fail(Error(stale?localError:'Не удалось сохранить данные на устройстве. Проверьте свободное место.'));
  });
  stamp=nextStamp;legacy=false;
 }
 const snapshot=(overrides={})=>({uid,current:personal,base,dirty,previous,importCopy,...overrides});
 async function request(url,method='GET',body,bearer){
  const headers={apikey:publicKey,'Content-Type':'application/json'};
  if(bearer)headers.Authorization='Bearer '+bearer;
  if(url.startsWith('/rest/')&&method!=='GET')headers.Prefer='return=representation';
  const c=new AbortController(),timer=setTimeout(()=>c.abort(),url.startsWith('/functions/v1/market?')?35000:15000);
  try{
   const response=await fetch(origin+url,{method,headers,body:body?JSON.stringify(body):undefined,signal:c.signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
   const data=await response.json().catch(()=>null);
   if(!response.ok){
    const err=Error('Запрос отклонён. Проверьте подключение и повторите.');
    err.code=data?.error_code||data?.code;err.status=response.status;throw err
   }
   return data
  }finally{clearTimeout(timer)}
 }

 const invalidSession=e=>[401,403].includes(e.status)||['refresh_token_not_found','refresh_token_already_used','session_not_found','session_expired','user_not_found','user_banned','invalid_grant','bad_jwt'].includes(e.code);
 async function ensureToken(force=false){
  if(!token)throw Remember.expired();
  if(refreshing)return refreshing;
  if(!force&&!needsCheck&&Date.now()<token.expires_at*1000-60000)return token.access_token;
  const before=token,owner=uid,session=remembered;
  const check=user=>{if(!user?.email_confirmed_at||user.id!==owner)throw Remember.expired()};
  const refresh=async pair=>{
   let next;
   try{next=await request('/auth/v1/token?grant_type=refresh_token','POST',{refresh_token:pair.refresh_token})}
   catch(e){if(e.status===400)throw Remember.expired();throw e}
   check(next?.user);return next;
  };
  const task=(async()=>{
   let renew=force||Date.now()>=before.expires_at*1000-60000;
   if(!renew&&needsCheck){
    try{check(await request('/auth/v1/user','GET',undefined,before.access_token))}
    catch(e){if(e.status===401&&e.code!=='session_missing')renew=true;else throw e}
   }
   const next=renew?(session?await Remember.rotate(session,owner,before,refresh):await refresh(before)):before;
   if(token!==before||uid!==owner||session!==remembered)throw Remember.expired();
   needsCheck=false;token=next;
   return next.access_token;
  })();
  refreshing=task;
  try{return await task}finally{if(refreshing===task)refreshing=null}
 }
 async function rest(query='',method='GET',data){
  const access=await ensureToken();
  const send=bearer=>request('/rest/v1/finansist_ledger?select=revision,payload,updated_at,owner_id'+query,method,data,bearer);
  try{return await send(access)}
  catch(e){
   if(e.status!==401||!token)throw e;
   return send(await ensureToken(true))
  }
 }

 async function pull(){
  const rows=await rest('&limit=1');
  if(!Array.isArray(rows))throw Error('Не удалось получить данные');
  const r=rows[0];if(!r)return null;
  if(!uuid(r.revision)||r.revision!==r.payload?.revision||r.owner_id!==uid)throw Error('Версия данных не совпадает');
  return validate(r.payload)
 }
 function gate(mode='login',message='',email=''){
  const reg=mode==='signup',off=mode==='offline';
  document.body.classList.add('auth');
  app.innerHTML='<div class="auth-bg"></div>';$('nav').innerHTML='';$('#demo').innerHTML='';$('#toast').textContent='';
  inside.oninput=null;
  inside.innerHTML=`<div class="auth-brand"><span class="wordmark"><img src="icon.svg?v=petal" width="32" height="32" alt="Я">Мои финансы</span></div>
  ${off?'':`<div class="seg"><button type="button" data-mode="login" class="${reg?'':'on'}">Вход</button><button type="button" data-mode="signup" class="${reg?'on':''}">Регистрация</button></div>`}
  <h1>${Flora.img('login',29)}${off?'Вход без сети':reg?'Создать аккаунт':'Войти'}</h1>
  <p class="hint">${esc(message||(off?'Введите почту и пароль последнего входа на этом устройстве.':reg?'Подтвердите почту владельца. Для защиты данных лучше выбрать длинный пароль.':'Впервые здесь? Выберите «Регистрация».'))}</p>
  <form id="loginForm"><label>Электронная почта<input type="email" name="email" autocomplete="username" autocapitalize="none" inputmode="email" value="${esc(email)}" required maxlength="254" placeholder="name@example.com"></label>
  <label>Пароль<div class="pass"><input name="password" type="password" autocomplete="${reg?'new-password':'current-password'}" placeholder="${reg?'От 4 символов':'Введите пароль'}" minlength="4" required maxlength="128"><button type="button" class="viewpass" aria-label="Показать пароль">${icon('eye',19)}</button></div></label>
  ${reg?'<label>Повторите пароль<input name="again" type="password" autocomplete="new-password" minlength="4" maxlength="128" required></label>':''}
  ${reg||off?'':'<label class="check remember"><input type="checkbox" name="remember" checked>Запомнить вход на этом устройстве</label>'}
  <div class="error" role="alert"></div><button class="primary" type="submit">${reg?'Зарегистрироваться':off?'Открыть на устройстве':'Войти'} ${icon('next',17)}</button></form>
  ${off?'<button class="text wide" data-mode="login">Вернуться ко входу</button>':!reg&&stamp?'<button class="text wide" data-mode="offline">Войти без сети</button>':''}
  <div class="foot">${off?'После подключения войдите для синхронизации':'Доступ только для владельца'}</div>`;
  if(!modal.open)modal.showModal();modal.scrollTop=0;
  const form=$('#loginForm'),password=form.elements.password;
  for(const b of inside.querySelectorAll('[data-mode]'))b.onclick=()=>{if(!entering)gate(b.dataset.mode,'',form.elements.email.value)};
  $('.viewpass').onclick=e=>{
   e.preventDefault();password.type=password.type==='text'?'password':'text';
   e.currentTarget.setAttribute('aria-label',password.type==='text'?'Скрыть пароль':'Показать пароль');
   e.currentTarget.innerHTML=icon(password.type==='text'?'hide':'eye',19)
  };
  form.onsubmit=async e=>{
   e.preventDefault();if(entering)return;
   const email=form.elements.email.value.trim().toLowerCase(),pass=password.value;
   if(Array.from(pass).length<4||!pass.trim())return error(Error('Введите хотя бы 4 символа. Можно использовать цифры.'));
   if(reg&&pass!==form.elements.again.value)return error(Error('Пароли не совпадают.'));
   if(reg&&encoder.encode(pass).length>72)return error(Error('Сократите пароль до 72 байт.'));
   entering=true;const b=form.querySelector('button.primary'),label=b.innerHTML;
   $('.error').textContent='';b.disabled=true;b.textContent='Подождите…';
   try{
    if(reg){
     // Confirmation is followed by a fresh password login. No bearer token in redirect URLs.
     const challenge=new Uint8Array(await crypto.subtle.digest('SHA-256',random(32)));
     const code_challenge=btoa(String.fromCharCode(...challenge)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
     const result=short(pass)
      ?await request(shortRoute,'POST',{mode:'signup',email,password:pass,code_challenge})
      :await request('/auth/v1/signup?redirect_to='+encodeURIComponent(new URL('./',location.href).href),'POST',{email,password:pass,code_challenge,code_challenge_method:'s256'});
     return gate('login',result?.confirmed||result?.user?.email_confirmed_at?'Аккаунт создан. Введите пароль для входа.':'Подтвердите почту по ссылке из письма. Затем вернитесь сюда и войдите с тем же паролем.',email)
    }
    await unlock(email,pass,off,!!form.elements.remember?.checked);
   }catch(err){
    token=null;key=null;deviceKey=null;active=false;
    const codes={
     limit_wait:'Слишком много попыток. Повторите через 15 минут.',
     limit_daily:'Достигнут лимит попыток за сутки. Повторите через 24 часа.',
     invalid_input:'Проверьте почту и пароль. Введите от 4 символов.',
     invalid_client:'Обновите приложение и попробуйте ещё раз.',
     auth_unavailable:'Сервис входа временно недоступен. Повторите позже.',
     owner_only:'Регистрация доступна только для почты владельца.',
     invalid_credentials:'Проверьте почту и пароль. Если аккаунта ещё нет, выберите «Регистрация».',email_not_confirmed:'Сначала подтвердите почту по ссылке из письма.',user_already_exists:'Аккаунт уже создан. Выберите «Вход».',weak_password:'Используйте более сложный пароль.',email_address_not_authorized:'Для этого адреса недоступна отправка писем.',signup_disabled:'Регистрация отключена в Supabase.'};
    const msg=codes[err.code]||(err.status===429?'Слишком много попыток. Попробуйте позже.':reg&&err.status?'Регистрация недоступна. Проверьте адрес владельца и настройки почты.':err.status?'Не удалось открыть данные в Supabase. Повторите вход.':err.name==='AbortError'||err instanceof TypeError?'Нет связи с сервером. Проверьте сеть.':err.message);
    error(Error(msg));b.disabled=false;b.innerHTML=label
   }finally{entering=false}
  }
 }
 async function openSnapshot(cached){
  const decoded=await crypto.subtle.decrypt({name:'AES-GCM',iv:cached.iv},key,cached.cipher);
  const local=JSON.parse(decoder.decode(decoded));
  validate(local.current);
  return local;
 }
 async function unlock(email,password,off,remember){
  needsCheck=false;remembered=null;
  if(!off){
   token=short(password)
    ?await request(shortRoute,'POST',{mode:'login',email,password})
    :await request('/auth/v1/token?grant_type=password','POST',{email,password});
   if(!token?.user?.email_confirmed_at||!uuid(token.user.id)||token.user.email.toLowerCase()!==email)throw Error('Нужно подтвердить почту.');
  }
  legacy=false;const cached=await load(vaultId);
  stamp=cached?.stamp||null;salt=cached?.salt||random(16);
  deviceKey=cached?.deviceKey||null;
  if(off&&deviceKey)await offlineAttempt();
  if(!off&&!cached&&short(password)){
   deviceKey=await crypto.subtle.generateKey({name:'HMAC',hash:'SHA-256',length:256},false,['sign']);
  }
  key=await derive(email,password,salt);
  let local=null,remote=null,oldRev=null;
  if(cached){
   try{local=await openSnapshot(cached)}
   catch{throw Error(off?'Неверная почта или пароль для этой копии.':'Локальная копия защищена другим паролем. Откройте её без сети со старым паролем и выгрузите JSON.')}
   if(!uuid(local.uid)||(token&&local.uid!==token.user.id))throw Error('Эта копия принадлежит другому аккаунту.');
  }else if(off)throw Error('Для первого входа нужен интернет.');
  if(off&&deviceKey)await offlineAttempt(true);
  uid=token?.user.id||local.uid;
  if(!off)remote=await pull();
  if(!local){
   const old=await load(),prev=await load('previous');
   if(old||prev){
    let current;try{current=validate(old||prev)}catch{if(!prev)throw Error('Не удалось прочитать старые данные. Не очищайте браузер.');current=validate(prev)}
    legacy=true;oldRev=old?.revision??null;
    local={current:{...current,revision:uuid(current.revision)?current.revision:id()},base:null,dirty:true,previous:prev,importCopy:await load('beforeImport')}
   }
  }
  previous=local?.previous;importCopy=local?.importCopy;
  conflict=false;onlineNeeded=off;
  if(local&&(off||local.dirty||!remote)){
   personal=local.current;base=local.base;dirty=local.dirty;
   if(remote?.revision===personal.revision){dirty=false;base=personal.revision}
   else if(!off&&((remote?.revision||null)!==base)){conflict=true;conflictingRevision=remote?.revision||null}
  }else{
   personal=remote||{...empty(),revision:id()};dirty=!remote;base=remote?.revision||null;
  }
  let failed=false;
  if(!off){
   await storeCache(snapshot(),oldRev);
   if(remember){
    try{remembered=await Remember.start(key,token,uid)}
    catch{failed=true;await Remember.remove()}
   }else await Remember.remove()
  }
  openApp(off);
  if(failed)notify('Вход не сохранён. При следующем запуске потребуется пароль.');
 }
 function openApp(off){
  db=personal;active=true;demo=false;document.body.classList.remove('auth');modal.close();inside.replaceChildren();
  setStatus(off?'Локальная копия · войдите для синхронизации':conflict?'Две версии · выберите данные':'Синхронизация…');
  go('home');
  if(conflict)info();else if(!off)sync()
 }
 async function saveLocal(next,backup){
  if(!active||conflict)throw Error('Сначала разрешите конфликт версий в настройках.');
  const startRevision=db.revision,owner=uid;
  if(running)await running;
  if(!active||conflict||personal.revision!==startRevision)throw Error('Данные изменились. Откройте запись заново.');
  const copy=backup?personal:importCopy;
  await storeCache(snapshot({current:next,previous:personal,importCopy:copy,dirty:true}));
  if(!active||owner!==uid)throw Remember.expired();
  previous=personal;importCopy=copy;personal=next;dirty=true;
  setStatus('Сохранено на устройстве');
 }
 async function cycle(){
  if(!active||demo||conflict||busy)return;
  if(!token||!navigator.onLine){setStatus(!token?'Локальная копия · войдите для синхронизации':dirty?'Без сети · изменения на устройстве':'Нет сети · локальная копия');return}
  const owner=uid,session=remembered;
  const valid=()=>active&&owner===uid&&session===remembered;
  try{
   const local=personal;
   let remote;
   if(dirty){
    // Compare-and-swap. Never replace a revision we have not read.
    const body={revision:local.revision,payload:local};
    const rows=await rest(base?'&revision=eq.'+base:'',base?'PATCH':'POST',body).catch(e=>{if(e.status===409)return [];throw e});
    if(!valid())return;
    if(!Array.isArray(rows))throw Error('Некорректный ответ');
    remote=rows.length?validate(rows[0].payload):await pull();
    if(!valid())return;
    if(remote?.revision!==local.revision){conflict=true;conflictingRevision=remote?.revision||null;setStatus('Две версии · выберите данные');return}
    await storeCache(snapshot({base:local.revision,dirty:false}));base=local.revision;dirty=false;
   }else if(!modal.open){
    remote=await pull();
    if(!valid())return;
    if(!remote){conflict=true;conflictingRevision=null;setStatus('Облачная копия недоступна');return}
    if(remote.revision!==base&&!busy&&!modal.open&&!demo){
     await storeCache(snapshot({current:remote,base:remote.revision,previous:local}));
     if(!valid())return;
     previous=local;personal=remote;if(!demo)db=personal;base=remote.revision;undo=null;
     if(!demo)render()
    }
   }
   if(!valid())return;
   onlineNeeded=false;setStatus('Синхронизировано')
  }catch(err){
   if(!valid())return;
   if(invalidSession(err)){await invalidate();return}
   if(err.status===400){onlineNeeded=true;setStatus('Войдите снова для синхронизации')}
   else setStatus(err.message===localError?'Обновите вкладку':dirty?'Сохранено локально · повторить':'Нет связи · повторить')
  }
 }
 function sync(){
  if(running){again=true;return running}
  running=cycle().finally(()=>{running=null;if(again){again=false;queueMicrotask(sync)}});
  return running;
 }
 async function resolve(useRemote){
  if(!active||!conflict||busy||running)return;
  const existingUser=uid;
  const other=await pull();
  if(!active||existingUser!==uid||!conflict)return;
  if(!other&&useRemote)throw Error('Облачная запись не найдена.');
  if((other?.revision||null)!==conflictingRevision){conflictingRevision=other?.revision||null;throw Error('На сервере появилась другая версия. Проверьте выбор ещё раз.')}
  const chosen=useRemote?other:{...personal,revision:id()};
  const otherCopy=useRemote?personal:other;
  await storeCache(snapshot({current:chosen,base:other?.revision||null,dirty:!useRemote,importCopy:otherCopy}));
  if(!active||existingUser!==uid)return;
  importCopy=otherCopy;db=personal=chosen;dirty=!useRemote;base=other?.revision||null;
  conflict=false;undo=null;go('home');sync()
 }
 function info(){
  show('Синхронизация',`<p data-sync>${esc(status)}</p>`+
   (conflict?`<p class="hint">Данные на устройстве и сервере отличаются. Скачайте местную копию перед выбором. Вторая версия останется в настройках как копия до импорта.</p>`+
    btn('export','Скачать местную копию JSON','secondary')+btn('usecloud','Загрузить с сервера','primary')+btn('uselocal','Заменить серверную копию','danger'):
    `<p class="hint">При входе приложение загружает счета, операции, долги и план из Supabase. Изменения сначала сохраняются на устройстве и отправляются при доступе к сети.</p>`+
    (onlineNeeded?btn('signout','Войти заново','primary'):btn('sync','Проверить сейчас','primary'))+btn('export','Скачать копию JSON','secondary')))
 }

 function lock(message){
  active=false;token=null;key=null;deviceKey=null;remembered=null;needsCheck=false;
  db=personal=previous=importCopy=undo=null;
  demo=false;uid=null;filters={};opened=false;conflict=false;day='';
  gate(navigator.onLine||!stamp?'login':'offline',message);
 }
 async function invalidate(){
  const session=remembered;
  lock('Сеанс завершён. Войдите снова. Данные на устройстве сохранены.');
  if(session)await Remember.remove(session);
 }
 async function logout(){
  if(busy)return;
  const session=remembered,access=token?.access_token;
  if(session)await Remember.remove(session);
  if(session!==remembered)return;
  lock(dirty?'Есть изменения на устройстве. Войдите снова, чтобы отправить их на сервер.':'Вы вышли из аккаунта.');
  if(access&&navigator.onLine)request('/auth/v1/logout?scope=local','POST',undefined,access).catch(()=>{})
 }
 async function restore(cached){
  const saved=await Remember.read();
  if(!saved)return false;
  remembered=saved.session;
  if(!cached||!uuid(saved.userId))throw Remember.expired();
  stamp=cached.stamp;salt=cached.salt;deviceKey=cached.deviceKey||null;
  uid=saved.userId;key=saved.key;token=saved.token;needsCheck=true;
  const local=await openSnapshot(cached);
  if(local.uid!==uid)throw Remember.expired();
  if(navigator.onLine){
   try{await ensureToken()}
   catch(e){
    // A temporary outage must not throw away the offline session.
    if(invalidSession(e)||e.status&&e.status<500&&e.status!==429)throw e;
   }
  }
  if(!await Remember.matches(saved.session)||remembered!==saved.session)throw Remember.expired();
  personal=local.current;base=local.base;dirty=local.dirty;
  previous=local.previous;importCopy=local.importCopy;onlineNeeded=false;
  openApp(false);
  return true;
 }
 async function resume(){
  if(!active)return;
  const current=remembered;
  if(current&&!await Remember.matches(current)){
   if(current===remembered)lock('Вход завершён в другой вкладке.');
   return;
  }
  if(active&&!busy&&!demo)sync()
 }
 async function init(){
  const cached=await load(vaultId);
  stamp=cached?.stamp||null;
  modal.addEventListener('cancel',e=>{if(!active)e.preventDefault()});
  Remember.onForget(session=>{
   if(remembered===session)lock('Вход завершён в другой вкладке.')
  });
  try{
   if(!await restore(cached))gate(!navigator.onLine&&stamp?'offline':'login')
  }catch{await invalidate()}
  for(const n of ['online','offline','focus'])window.addEventListener(n,resume);
  window.addEventListener('pageshow',e=>{if(e.persisted)resume()});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)resume()});
  setInterval(()=>{if(active&&!document.hidden&&!busy&&!demo&&!modal.open)resume()},60000)
 }

 return {market:async (b,filter={})=>request('/functions/v1/market?'+new URLSearchParams({board:b,...filter}),'GET',undefined,await ensureToken()),init,saveLocal,sync,info,logout,resolve,statusBar,get remembered(){return !!remembered},get active(){return active},get copy(){return importCopy},get pending(){return dirty}}
})();

