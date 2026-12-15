'use strict';

const $=s=>document.querySelector(s),app=$('#app'),modal=$('dialog'),inside=$('#inside');
const id=()=>crypto.randomUUID(), esc=x=>String(x??'').replace(/[&<>"']/g,s=>`&#${s.charCodeAt(0)};`);
const money=v=>hidden?'•••• ₽':(v/100).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽';
const rub=v=>v==null?'':(v/100).toFixed(2).replace(/\.00$/,'');
const read=v=>{const s=String(v).replace(/\s/g,'').replace(',','.');if(!/^-?\d+(\.\d{1,2})?$/.test(s)||Math.abs(+s)>=1e12)throw Error('Введите сумму в рублях, не больше двух знаков после запятой');return round(+s*100)};
const pos=v=>{const n=read(v);if(n<=0)throw Error('Сумма должна быть больше нуля');return n};
const fmt=(s,year=true)=>date(s).toLocaleDateString('ru',{day:'numeric',month:'short',year:year?'numeric':undefined});
const monthName=m=>date(m+'-01').toLocaleDateString('ru',{month:'long',year:'numeric'}).replace(' г.','');
const by=(list,key)=>list.find(x=>x.id===key);
const newest=(a,b)=>b.date.localeCompare(a.date);
const pct=(x,y)=>!y?0:Math.min(100,Math.max(0,round(x/y*100)));
const account=(name,base=0)=>({id:id(),name,bank:'',base,manual:true,reserve:0,goal:0,monthly:0,until:''});
const empty=()=>({schema:1,currency:'RUB',accounts:[account('Наличные')],debts:[],plans:[],ops:[],volume:0});
let db,personal,storage,demo=false,hidden=false,page='home',tab='overview',period=month(),opened=false,focusDebt='',filters={},horizon=3,day='',timer,installed,undo,offline=false;
function sample(){
 const x=empty(),m=month(),a=account('Основная карта',820000),b=account('На поездку',3000000);
 a.bank='Т-Банк';b.savings=true;b.apr=8;
 x.accounts[0].base=320000;x.accounts.unshift(a,b);
 const d={id:id(),name:'Ноутбук',out:false,loan:true,original:12000000,base:8050000,rate:15,term:24,start:shift(today(),-8),due:shift(today(),1),payment:620000,goal:shift(today(),12)};
 x.debts.push(d,{...d,id:id(),name:'Андрей',original:3000000,base:1800000,rate:0,loan:false,payment:600000,goal:shift(today(),3)});
 for(const [name,cat,val,kind='out'] of [['Зарплата','Работа',86000,'in'],['Дизайн','Подработка',12500,'in'],['Квартира','Жильё',24500],['Супермаркет','Продукты',6300],['Кофе','Кафе',720],['Проездной','Транспорт',2500],['Кино','Досуг',1300],['Мобильная связь','Связь',790],['Платёж','Проценты',6200,'pay']]){
 x.ops.unshift({id:id(),name,cat,kind,date:m+'-01',value:val*100,account:a.id,fee:kind==='pay'?106000:0,debt:kind==='pay'?d.id:''})}
 for(const [cat,val,n,kind='out'] of [['Продукты',16000,0],['Транспорт',4000,0],['Интернет',800,24],['Работа',86000,1,'in']]){
 const p={id:id(),name:cat,cat,value:val*100,kind,date:m+'-'+String(n||1).padStart(2,'0'),dated:!!n,repeat:true};
 x.plans.push(p);if(kind==='in')Object.assign(x.ops.find(o=>o.kind==='in'&&o.cat===cat),{plan:p.id,period:m})}
 return validate(x);
}
function connect(){
 return new Promise((resolve,reject)=>{
 const req=indexedDB.open('finansist-ya-v1',1);
 req.onupgradeneeded=()=>req.result.createObjectStore('ledger');
 req.onerror=()=>reject(req.error);req.onsuccess=()=>resolve(req.result);
 });
}
function load(key='current'){return new Promise((resolve,reject)=>{
 const r=storage.transaction('ledger').objectStore('ledger').get(key);
 r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
})}
let busy=false;
async function save(change,msg='Сохранено',backup=false){
 if(busy)return false;
 const next=structuredClone(db);manualAccounts(next);change(next);manualAccounts(next);validate(next);
 if(!backup&&msg==='Сохранено'){
 const exceeded=next.accounts.find(a=>reserved(next,a)>0&&available(next,a)<0&&available(next,a)<(by(db.accounts,a.id)?available(db,by(db.accounts,a.id)):0));
 if(exceeded)throw Error('Не хватает свободных средств на счёте «'+exceeded.name+'». Измените резерв или счёт.');
 }
 busy=true;
 try{
 if(!demo){
 next.revision=id();
 await Cloud.saveLocal(next,backup);
 if(!Cloud.active)return false;
 }
 const background=msg==='Котировки обновлены';
 if(!background)undo=db;
 db=next;if(!background)modal.close();render();if(!background)notify(msg,true);return true;
 }finally{busy=false;if(!demo&&Cloud.pending)Cloud.sync()}
}
function notify(msg,canUndo=false){
 clearTimeout(timer);const t=$('#toast');t.innerHTML=esc(msg)+(canUndo?` <button data-a="undo" style="color:#c31230;margin-left:10px">Отменить</button>`:'');
 t.style.pointerEvents=canUndo?'auto':'none';timer=setTimeout(()=>{t.innerHTML=''},4500)
}
function error(e){const el=$('dialog[open] .error');if(el){el.textContent=e.message;el.scrollIntoView({block:'nearest'})}else notify(e.message)}
const paths={
 bell:'M18 9a6 6 0 0 0-12 0c0 6-2 6-2 8h16c0-2-2-2-2-8M10 20a2.5 2.5 0 0 0 4 0',
 home:'M3 10 12 3 21 10V21H15V14H9V21H3Z',list:'M4 6H20M4 12H20M4 18H15',plus:'M12 4V20M4 12H20',plan:'M3 6H21V21H3ZM7 3V8M17 3V8M3 11H21M8 16H11',stats:'M4 20V12M10 20V4M16 20V9M22 20V15',out:'M5 19 19 5M6 5H19V18',in:'M19 5 5 19M5 6V19H18',move:'M3 7H20L16 3M21 17H4L8 21',
 debt:'M3 7V5Q3 3 5 3H10L13 6H20Q22 6 22 8V18Q22 21 19 21H5Q2 21 2 18V8H20M9 14H15',wallet:'M21 8H5C2 8 2 4 5 4H18V8M3 6V19Q3 21 5 21H21V8M21 12H16V17H21',card:'M3 5H21V19H3ZM3 10H21M7 15H11',
 gear:'M4 6H9M13 6H20M4 12H14M18 12H20M4 18H6M10 18H20M9 4V8H13V4ZM14 10V14H18V10ZM6 16V20H10V16Z',
 next:'M9 5 16 12 9 19',back:'M15 5 8 12 15 19',down:'M5 9 12 16 19 9',close:'M5 5 19 19M5 19 19 5',
 eye:'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12A3 3 0 1 1 9 12 3 3 0 0 1 15 12',hide:'M3 3 21 21M3 10 2 12Q8 21 15 18M9 6Q16 3 22 12L20 15',
 calc:'M5 2H19V22H5ZM9 7H15M9 12H10M14 12H15M9 17H10M14 17H15',
 target:'M21 12A9 9 0 1 1 12 3M16 12A4 4 0 1 1 12 8M12 12 21 3M17 3V7H21',
 edit:'M3 21 4 16 17 3 21 7 8 20ZM14 6 18 10',file:'M5 3H14L19 8V21H5ZM9 12H15M9 16H15',bolt:'M14 2 4 14H11L10 22 20 9H13Z',check:'M4 12 10 18 21 6',clock:'M21 12A9 9 0 1 1 3 12 9 9 0 1 1 21 12M12 7V12L16 14',
};
const flower=Flora.img;
const groupIcon={portfolio:'in',card:'wallet',file:'reports',goals:'target',debts:'debt',overview:'stats',ops:'list'};
const symbol=(k,n)=>Flora.entries[k]?flower(k,n):groupIcon[k]?flower(groupIcon[k],n):icon(k,n);
const icon=(k,n=22)=>`<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
const btn=(a,t,c='',lab='',state='')=>`<button type="button" class="${c}" data-a="${esc(a)}"${state}${lab?` aria-label="${lab}"`:''}>${t}</button>`;
const roundBtn=(a,k,l)=>btn(a,icon(k),'round',l);
const badge=(k,c='')=>`<span class="badge ${c}">${symbol(k,32)}</span>`;
const row=(a,k,t,s='',v='',c='')=>btn(a,`${k?badge(k,c):''}<span class="grow"><b>${esc(t)}</b>${s?`<small>${esc(s)}</small>`:''}</span>${v?`<span class="end ${c}">${esc(v)}</span>`:''}${icon('next',15)}`,'row');
const box=(x,c='')=>`<div class="box ${c}">${x}</div>`;
const head=(title,a='',label='')=>`<div class="head"><h2>${esc(title)}</h2>${a?btn(a,label||icon('plus',18),label?'':'mini-add',label?'':'Добавить'):''}</div>`;
const line=(t,v,c='')=>`<div class="line"><span>${esc(t)}</span><b class="${c}">${esc(v)}</b></div>`;
const metric=(t,v,c='')=>`<div class="metric"><div class="sub">${t}</div><b class="${c}">${esc(v)}</b></div>`;
const grid=(...s)=>`<div class="grid">${s.join('')}</div>`;
const bar=(x,y,over=false)=>`<div class="progress"><i class="${x>=y&&!over?'full':''}" style="width:${pct(x,y)}%"></i></div>`;
const blank=t=>`<div class="empty">${t}</div>`;
const seg=(key,obj,active,c='seg')=>`<div class="${c}">${Object.entries(obj).map(([v,t])=>btn(key+':'+v,(['tab','tx','planKind'].includes(key)?symbol(v,23):'')+t,`${c==='pills'?'pill':''} ${v===active?'on':''}`,'',` aria-pressed="${v===active}"`)).join('')}</div>`;
const months=()=>`<div class="months">${btn('prev',icon('back'),'','Предыдущий месяц')}<b>${monthName(period)}</b>${btn('next',icon('next'),'','Следующий месяц')}</div>`;
const dialogFlower=new Map(Object.entries({
 'Перевод':'move','Доход':'in','Расход':'out','Операция':'list','Накопительный счёт':'target','Новый счёт':'wallet','Изменить счёт':'wallet','Сверить остаток':'wallet',
 'Новый долг':'debt','Изменить долг':'debt','Увеличить долг':'debt','Уточнить остаток':'debt','Записать платёж':'pay','Калькулятор':'calc',
 'Статья плана':'budget','Добавить в план':'plan','Начисление зарплаты':'payin','Связать с планом?':'plan','Синхронизация':'sync','Заменить текущие данные?':'reports','Добавить':'add'
}));
// One gesture handler for every bottom sheet. Leave native scrolling alone
// unless a downward drag starts at the top of every enclosing scroller.
function bindSheetSwipe(){
 const mobile=matchMedia('(max-width:649.98px)');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 let drag=null,motion=null;
 function reset(){
  drag=null;
  motion?.cancel();motion=null;
  modal.style.removeProperty('translate');
 }
 function ready(){
  return mobile.matches&&modal.open&&!inside.querySelector('.notification-panel')&&Cloud.active&&!busy&&!document.body.classList.contains('auth');
 }
 modal.addEventListener('touchstart',e=>{
  if(motion||drag){reset();return}
  if(!ready()||e.touches.length!==1||!inside.contains(e.target)||modal.scrollTop>0)return;
  if(e.target.closest('[data-grip],input[type=range],textarea,input:focus,[contenteditable=true]'))return;
  for(let n=e.target;n&&n!==modal;n=n.parentElement)if(n.scrollTop>0)return;
  const t=e.touches[0];
  drag={x:t.clientX,y:t.clientY,start:e.timeStamp,dy:0,active:false,height:modal.offsetHeight};
 },{passive:true});
 modal.addEventListener('touchmove',e=>{
  if(!drag)return;
  if(!ready()||e.touches.length!==1||modal.scrollTop>0||!e.cancelable)return reset();
  const t=e.touches[0],dy=t.clientY-drag.y,dx=Math.abs(t.clientX-drag.x);
  if(!drag.active){
   if(Math.max(dx,Math.abs(dy))<4)return;
   if(dy<=1.2*dx)return reset();
   drag.active=true;
  }
  e.preventDefault();
  drag.dy=Math.max(0,dy);
  modal.style.translate='0 '+drag.dy+'px';
 },{passive:false});
 modal.addEventListener('touchend',e=>{
  if(!drag?.active)return reset();
  if(e.cancelable)e.preventDefault();
  const {dy,start,height}=drag;
  const close=dy>=Math.min(110,Math.max(60,height*.2))||(dy>=45&&dy/(e.timeStamp-start||1)>.65);
  drag=null;
  const finish=()=>{reset();if(close&&ready())modal.close()};
  if(reduced.matches||!modal.animate)return finish();
  motion=modal.animate([{translate:'0 '+dy+'px'},{translate:'0 '+(close?height:0)+'px'}],
   {duration:close?165:190,easing:'cubic-bezier(.2,.7,.3,1)',fill:'forwards'});
  const current=motion;
  motion.onfinish=()=>{if(current===motion)finish()};
 },{passive:false});
 modal.addEventListener('touchcancel',reset);
 modal.addEventListener('close',reset);
 window.addEventListener('pagehide',reset);
 return reset;
}
const resetSheet=bindSheetSwipe();
function show(title,html,submit,label='Сохранить',floral=dialogFlower.get(title),placement='bottom'){
 resetSheet();
 const art=title==='Добавить'?'duet':title==='Новый долг'?'pair':'';
 const intro=art?'<div class="sheet-art '+art+'" aria-hidden="true"></div>':'';
 inside.oninput=null;
 if(placement==='top'){
  inside.innerHTML=`<section class="notification-panel"><h2>${esc(title)}</h2><div class="notification-scroll">${html}</div><div class="error" role="alert"></div><button type="button" class="notification-close" data-a="close" autofocus>Закрыть</button></section>`;
 }else inside.innerHTML=`<header>${floral?flower(floral,34):''}<h2 class="grow">${esc(title)}</h2>${roundBtn('close','close','Закрыть')}</header>`+intro+(submit?`<form>${html}<div class="error" role="alert"></div><button class="primary">${label}</button></form>`:html+'<div class="error"></div>');
 if(submit)inside.querySelector('form').onsubmit=async e=>{e.preventDefault();try{await submit(Object.fromEntries(new FormData(e.target)))}catch(err){error(err)}};
 if(!modal.open)modal.showModal();modal.scrollTop=0;
}
const field=(label,key,v='',type='text',attrs='')=>`<label>${label}<input type="${type}" name="${key}" value="${esc(v)}" maxlength="120" ${attrs}></label>`;
const cash=(l,k,v,req=true)=>field(l+' · ₽',k,rub(v),'text',`inputmode="decimal" placeholder="0" ${req?'required':''}`);
const dateField=(l,k,v,required=true,max='')=>field(l,k,v,'date',`min="2000-01-01" max="${max||'2099-12-31'}" ${required?'required':''}`);
const check=(l,k,v=false)=>`<label class="check"><input type="checkbox" name="${k}" ${v?'checked':''}>${l}</label>`;
const select=(l,k,items,value)=>`<label>${l}<select name="${k}">${items.map(([v,t])=>`<option value="${esc(v)}" ${v===value?'selected':''}>${esc(t)}</option>`).join('')}</select></label>`;
const opts=(arr)=>arr.map(a=>[a.id,a.name+' · '+money(available(db,a))]);
const flowOptions=()=>[['','Без привязки'],...db.accounts.map(a=>[a.id,a.name])];
const choose=(v=0)=>db.accounts.filter(a=>!savings(a)).sort((a,b)=>available(db,b)-available(db,a)).find(a=>available(db,a)>=v)?.id||db.accounts.find(a=>!savings(a)).id;
const put=(list,x)=>{const i=list.findIndex(y=>y.id===x.id);if(i<0)list.unshift(x);else list[i]=x};
const catInput=(kind,val)=>field(kind==='out'?'На что':'Откуда','cat',val,'text','required list="categories" autocomplete="off"')+`<datalist id="categories">${[...new Set([...(kind==='out'?['Расход с кредитки','Крупная покупка','Подписка','Оплата кредитов','Продукты','Кафе','Транспорт','Жильё','Здоровье','Одежда','Связь','Досуг','Подарки','Другое']:['Зарплата','Подработка','Подарки','Другое']),...[...db.ops,...db.plans].filter(o=>o.kind===kind).map(o=>o.cat)])].map(c=>`<option value="${esc(c)}"></option>`).join('')}</datalist>`;
const removeBtn=(k,v)=>v?btn('delete:'+k+':'+v,'Удалить','danger'):'';
const monthlyIndex=new WeakMap();
function monthlyData(kind,m){
 if(!monthlyIndex.has(db)){
  const index=new Map();
  for(const o of db.ops){
   if(o.separate||!['in','out','pay'].includes(o.kind))continue;
   const k=o.kind==='pay'?(by(db.debts,o.debt).out?'in':'out'):o.kind;
   const v=amount(db,o,k);if(!v)continue;
   const key=month(o.date)+k;
   if(!index.has(key))index.set(key,{total:0,groups:new Map()});
   const data=index.get(key);data.total+=v;
   data.groups.set(o.cat,(data.groups.get(o.cat)||0)+v);
  }
  monthlyIndex.set(db,index);
 }
 return monthlyIndex.get(db).get(m+kind);
}
const totals=(kind,m=month())=>monthlyData(kind,m)?.total||0;
const debtTotal=(out=false)=>sum(db.debts.filter(d=>d.out===out),d=>outstanding(db,d));
const debtFlower=d=>d.kubyshka?'kubyshka':d.loan?'loan':'debt';
const debtType=d=>d.kubyshka?'Кубышка':d.loan?'Кредит':'Личный долг';
const debtRow=d=>row('debt:'+d.id,debtFlower(d),d.name,!outstanding(db,d)?'Погашен':(d.out?'Мне должны':d.loan?debtType(d)+(rateAt(d)?' · '+rateAt(d)+'%':''):'Я должен')+(cadence(d)==='free'?' · без графика':cadence(d)==='once'?' · до '+fmt(d.due):d.goal?' · цель '+fmt(d.goal):''),money(outstanding(db,d)),d.out?'good':'');
const accountRow=a=>row('account:'+a.id,savings(a)?'target':a.bank?'card':'wallet',a.name,[a.bank,reserved(db,a)?'Резерв '+money(reserved(db,a)):''].filter(Boolean).join(' · '),money(balance(db,a.id)));
const operationName=o=>o.commission?'Комиссия':names[o.kind];
const names={in:'Доход',out:'Расход',move:'Перевод',borrow:'Увеличение долга',pay:'Погашение',up:'Увеличение остатка',down:'Уменьшение остатка'};
function opRow(o){
 const v=effect(db,o),t=by(db.debts,o.debt);
 return row('op:'+o.id,o.kind==='pay'?'pay':t?debtFlower(t):o.kind,o.name,[fmt(o.date,false)+(o.clock?' '+o.clock:''),t?t.name:o.cat,o.separate?'Без счёта':by(db.accounts,o.account)?.name,o.to?'→ '+by(db.accounts,o.to).name:''].filter(Boolean).join(' · '),(o.kind==='move'?'':v>0||o.kind==='up'||o.separate&&o.kind==='borrow'?'+':'−')+money(o.value),o.kind==='move'?'':v>0?'good':'');
}
function opsList(list){return box([...list].sort(newest).map(opRow).join('')||blank('Здесь появятся операции'),'tight')}
function savingsList(){
 const list=db.accounts.filter(savings);
 return head('Накопительные счета','goal')+(list.length?
  box(line('Всего накоплено',money(sum(list,a=>balance(db,a.id))),'good')+list.map(a=>row('account:'+a.id,'target',a.name,[a.bank,(a.apr||0)+'% годовых'].filter(Boolean).join(' · '),money(balance(db,a.id)))+
  (a.apr?line('В месяц ≈',money(interestEstimate(balance(db,a.id),a.apr)),'good'):'')).join('')):
  btn('goal',badge('target')+'Добавить счёт','tile'));
}
function home(){
 const list=db.debts.filter(d=>outstanding(db,d)>0);
 const quick=[['in','Доход','tx:in'],['out','Расход','tx:out'],['debt','Долг','newdebt'],['reports','Бумага','holding']];
 return `<div class="cols"><div><section class="hero">
 <div class="monthly-flows">${['in','out'].map(k=>btn('monthly:'+k,metric(`<span class="flex">${flower(k,20)} ${k==='in'?'Доходы':'Расходы'} за месяц</span>`,money(totals(k))),'monthly-flow')).join('')}${portfolioMetric()}</div>
 </section><div class="actions">${quick.map(([k,t,action])=>btn(action,flower(k,44)+t,'action action-'+k,k==='reports'?'Добавить бумагу':t)).join('')}</div>
 <form class="quick" id="quick">${icon('bolt',18)}<input aria-label="Быстрый ввод" placeholder="Кофе 250 или +5000 работа" maxlength="100" required><button aria-label="Ввести">${icon('next',18)}</button></form>`+
 btn('folder',`<span class="bouquet">${flower('debt',45)}${flower('loan',42)}</span><span class="grow"><b>Мои долги</b><small>${list.length?'Активных · '+list.length:'Долги, кредиты и Кубышка'}</small></span><b class="end">${money(debtTotal())}</b>${icon(opened?'down':'next',17)}`,'tile debt-folder')+
 (opened?box(db.debts.map(debtRow).join('')+btn('newdebt','+ Добавить долг','secondary')+btn('debtstats','Статистика долгов','text wide')):'')+
 '<div id="ordinary">'+head('Обычные счета','account')+box(db.accounts.filter(a=>!savings(a)).map(accountRow).join(''),'tight')+
 '<small>Остатки меняются вручную. Доходы и расходы считаются отдельно.</small></div><div id="savings">'+savingsList()+'</div>'+
 `</div><div>`+head('Ближайшие платежи','goto:plan','План')+box(upcoming().slice(0,4).map(eventRow).join('')||row('newplan','plan','Добавить в план','Платежи и поступления'),'tight')+
 head('Последние операции','goto:ops','Все')+(db.ops.some(o=>!o.separate)?opsList(db.ops.filter(o=>!o.separate).sort(newest).slice(0,5)):box(row('tx:out','list','Добавить операцию','Доход или расход')+(!demo?row('demo','stats','Посмотреть пример','Демо с вымышленными данными'):''),'tight'))+
 head('Потоки денег','flows','Подробнее')+box(sankey(month(),true))+`</div></div>`;
}
function accountForm(a,isSaving=a&&savings(a)){
 const amountNow=a?balance(db,a.id):null;
 show(isSaving?'Накопительный счёт':a?'Изменить счёт':'Новый счёт',
 field('Название','name',a?.name,'text',isSaving?'required placeholder="Финансовая подушка"':'required')+
 cash('Текущий остаток','base',amountNow,false)+
 (isSaving?field('Ставка, % годовых','apr',a?.apr??'','text','inputmode="decimal" placeholder="Например, 8"')+
 '<div class="debt-preview" id="interestEstimate" aria-live="polite"></div><small>Оценка при неизменном остатке, без капитализации. Начисления записывайте после выплаты банка.</small>'+
 (a?btn('interest:'+a.id,'Записать проценты в доходы','secondary'):''):
 '<p class="hint">Укажите сумму на карте или наличными. Изменение остатка не создаёт операцию.</p>')+
 '<details><summary>Дополнительные данные</summary>'+field('Банк','bank',a?.bank,'text','placeholder="Название банка"')+
 (isSaving?'':cash('Резерв','reserve',a?.reserve,false))+'</details>'+
 (a?btn('accops:'+a.id,'Операции по счёту','secondary'):'')+removeBtn('accounts',a?.id),
 f=>save(x=>{
  const value=read(f.base||0),item=a?by(x.accounts,a.id):account(f.name);
  if(isSaving&&value<0)throw Error('Остаток накопительного счёта не может быть отрицательным.');
  item.base+=value-(a?balance(x,a.id):0);
  item.name=f.name.trim();item.bank=f.bank.trim();item.savings=!!isSaving;
  if(isSaving)item.apr=parseRate(f.apr);
  else item.reserve=read(f.reserve||0);
  if(!a)x.accounts.unshift(item);
 }));
 function parseRate(v){
  const n=Number((v||'0').trim().replace(',','.'));
  if(!Number.isFinite(n)||n<0||n>999)throw Error('Укажите годовую ставку от 0 до 999%.');
  return n;
 }
 if(isSaving){
  const form=$('dialog form');
  form.oninput=()=>{
   const el=form.elements,preview=$('#interestEstimate');
   try{
    const v=read(el.base.value||0),apr=parseRate(el.apr.value);
    preview.innerHTML=line('За месяц ≈',money(interestEstimate(v,apr)),'good')+line('За год ≈',money(interestEstimate(v,apr,12)));
   }catch(e){preview.textContent=e.message}
  };form.oninput();
 }
}
function recordInterest(a){
 show('Проценты по счёту',line(a.name,money(balance(db,a.id)))+
 cash('Фактически получено','value')+dateField('Дата выплаты','date',today(),true,today())+
 '<p class="hint">Изменится только доход за месяц. Остаток счёта обновляется вручную.</p>',
 f=>save(x=>put(x.ops,{id:id(),kind:'in',name:a.name,cat:'Проценты по счёту',value:pos(f.value),account:a.id,date:f.date,fee:0})),'Записать доход','target');
}
function transaction(kind,o={},event,initial={}){
 const mode=initial.mode||spendingType(o),sub=mode==='subscription',credit=mode==='credit';
 if(o.since||mode==='running')return runningForm(o);
 if(kind==='move')return o.id?show('Перевод из истории',line(o.name,money(o.value))+line('Дата',fmt(o.date))+removeBtn('ops',o.id)):undefined;
 const source=o.account||initial.account||'',cat=event?.cat||o.cat||'';
 show(o.id?'Операция':names[kind],(!o.id&&!event?seg('tx',{in:'Доход',out:'Расход'},kind):'')+
 (kind==='out'&&!event&&!o.plan?select('Вид расхода','spending',spendingTypes.filter(([k])=>!o.id||k!=='running'),mode):'')+
 cash('Сумма','value',event?.left??o.value)+catInput(kind,cat||(sub?'Подписка':credit?'Оплата кредитов':''))+
 (credit?'<small>Вся сумма попадёт в расходы. Остаток долга не изменится. Если уже внесли платёж в «Моих долгах», не добавляйте его повторно.</small>':'')+
 grid(dateField('Дата','date',o.date||today(),true,today()),timeInput(o))+
 (sub?field('Сервис','service',o.name,'text','required placeholder="Например, Яндекс Плюс"')+dateField('Напомнить об оплате (необязательно)','remind',o.remind,false):'')+
 '<details><summary>Дополнительные данные</summary>'+
 select('Счёт для группировки','account',flowOptions(),source)+'<small>Остаток на счёте не изменится.</small>'+
 (sub?'<input type="hidden" name="name">':field(kind==='in'?'Источник дохода':'Название или заметка','name',event?.name||o.name))+
 '<div id="link"></div>'+'</details>'+removeBtn('ops',o.id)+
 (o.id&&kind==='in'?btn('convert:'+o.id,'Оформить как заём','secondary'):''),
 async f=>{
 if(f.remind&&f.remind<f.date)throw Error('Напоминание не может быть раньше оплаты.');
 const v=pos(f.value),[plan,per]=(f.link||'').split('|'),b=by(db.plans,plan);
 if(b&&v>events(db,per).find(e=>e.id===plan).left+(o.plan===plan&&o.period===per?o.value:0))throw Error('Сумма выше остатка по событию. Уберите связь или измените сумму.');
 if(await save(x=>put(x.ops,{id:o.id||id(),kind,account:f.account,to:f.to||'',mode,hiddenReminder:sub&&o.remind===f.remind?o.hiddenReminder:undefined,clock:f.clock,remind:f.remind||'',name:f.service?.trim()||f.name.trim()||b?.name||f.cat.trim(),cat:b?.cat||f.cat.trim(),value:v,date:f.date,fee:0,plan,period:per||''})))sound(kind);
 });
 const f=$('dialog form'),el=f.elements;
 if(el.spending)el.spending.onchange=()=>{
  const mode=el.spending.value,keep=Object.fromEntries(new FormData(f));
  transaction(kind,{...o,account:keep.account,date:keep.date,clock:keep.clock,name:keep.name||keep.service||'',cat:mode==='subscription'?'Подписка':mode==='credit'?'Оплата кредитов':sub||credit?'':keep.cat},event,{mode});
  const input=$('dialog [name=value]');input.value=keep.value;input.dispatchEvent(new Event('input',{bubbles:true}));
 };
 if(kind==='out'&&!event&&!o.plan)el.cat.onchange=()=>{
  if(el.cat.value.trim().toLowerCase()==='подписка'&&!sub){
   const keep=Object.fromEntries(new FormData(f));
   transaction(kind,{...o,cat:'Подписка',account:keep.account,date:keep.date,clock:keep.clock},event,{mode:'subscription'});
   $('dialog [name=value]').value=keep.value;
  }
 };
 let manual=false;
 if(event?.reserveAccount)el.account.value=event.reserveAccount;
 function links(){
 const m=month(el.date.value);if(!m)return;
 const candidates=[...new Set([m,event?.period,o.period].filter(Boolean))].flatMap(m=>events(db,m)).filter(e=>e.kind===kind&&e.dated&&(e.left||e.id===o.plan));
 const hit=candidates.filter(e=>e.left===round(Number(el.value.value.replace(',','.'))*100)&&(e.cat.toLowerCase()===el.cat.value.toLowerCase()||e.name.toLowerCase()===el.name.value.toLowerCase()));
 const b=event||(o.plan?{id:o.plan,period:o.period}:hit.length===1?hit[0]:null);
 if(!manual)$('#link').innerHTML=candidates.length?select('Связь с планом','link',[['','Без связи'],...candidates.map(e=>[e.id+'|'+e.period,e.name+' · '+fmt(e.date)+' · '+money(e.left)])],b?b.id+'|'+b.period:''):'';
 }
 f.addEventListener('input',e=>{if(e.target.name==='link')manual=true;else links()});links();
}

function openingOf(d){
 if(!d)return null;
 if(d.opening)return by(db.ops,d.opening);
 // Prior versions used a zero starting liability and a linked receipt.
 if(d.schedule===undefined&&d.base===0)return db.ops.find(o=>o.debt===d.id&&o.kind==='borrow'&&o.date===d.start&&o.value===d.original);
}
const scheduleName=d=>({free:'Без графика',once:'К одной дате',monthly:'Ежемесячно'})[cadence(d)];
const extraName=d=>'Доплата один раз'+(d.percent!=null?' · '+String(d.percent).replace('.',',')+'%':'');
const scheduleCost=(principal,rate,payment,due,rates)=>schedule(principal,rate,payment,due,1200,rates);
function debtForm(d,converted){
 const editing=!!d,old=d||{},from=converted?.id,opening=openingOf(d);
 const defaultMode=opening?(opening.account?'new':'none'):editing&&d.base!==agreed(d)?'old':'none';
 const modes=[['none','Только долг · без счёта'],['new','Провести по счёту']];
 if(!opening)modes.push(['old','Уже частично погашен']);
 const types=[['none','Без доплаты'],['percent','Разовая доплата, %'],['fixed','Разовая доплата, ₽'],['annual','Годовая ставка']];
 const surcharge=old.rate?'annual':old.percent!=null?'percent':old.extra?'fixed':'none';
 const products=[['simple','Личный долг'],['loan','Кредит']];
 if(!old.out)products.push(['kubyshka','Кубышка']);
 const schedules=[['free','Без графика'],['once','К одной дате'],['monthly','Ежемесячно']];
 show(editing?'Изменить долг':'Новый долг',
 grid(select('Тип','type',products,old.kubyshka?'kubyshka':old.loan?'loan':'simple'),
 '<div id="directionField">'+(!from&&!editing?select('Кто должен','direction',[['me','Я должен'],['other','Мне должны']],'me'):line(old.out?'Мне должны':'Я должен',''))+'</div>'+
 '<div id="kubDirection">'+line('Я должен','')+'</div>')+
 '<div id="creditSchedule">'+check('Без графика платежей','unscheduled',old.loan&&cadence(old)==='free')+'</div>'+
 field('Название','name',old.name||converted?.name,'text','required placeholder="Например, Андрей"')+
 (from?line('Зачислено ранее',money(converted.value)):cash(old.out?'Дал в долг':'Сумма займа','original',old.original))+
 `<div id="surcharge">${select('Условия','charge',types,surcharge)}
 <div id="percentField">${field('Доплата один раз, %','percent',old.percent??'','text','required inputmode="decimal" placeholder="Например, 15"')}</div>
 <div id="fixedField">${cash('Доплата один раз','fixed',old.extra||null)}</div></div>`+
 `<div class="debt-preview" id="agreement" aria-live="polite"></div>`+
 (from?'<p class="hint">Запись будет исключена из доходов. Остатки счетов не изменятся.</p>':
 select('Как учесть деньги','mode',modes,defaultMode)+
 `<div id="existing">${cash('Остаток до платежей в приложении','base',defaultMode==='old'?old.base:null)}<small>Укажите остаток с учётом доплат, если они есть. Уже записанные платежи вычтутся отдельно.</small></div>
 <div id="borrowAccount">${select('Счёт', 'account',opts(db.accounts),opening?.account)}</div><p class="hint" id="cashEffect"></p>`)+
 `<div id="scheduleField">${select('Как возвращать','schedule',schedules,editing?cadence(d):'free')}</div>
 <div id="rate">${field('Годовая ставка, %','rate',old.rate??0,'number','min="0" max="999" step="0.001" required')}<small>При годовой ставке используется ежемесячный график.</small></div>
 <div id="terms">${grid(field('Срок','term',old.term||12,'number','min="1" max="1200" required'),select('Единица','unit',[[1,'Месяцы'],[12,'Годы']],1))}</div>
 <div id="dueDate">${dateField('Ближайший платёж','due',old.due||shift(today()))}</div>
 <div id="installment">${cash('Платёж в месяц','payment',old.payment||null,false)}</div>
 <div id="estimate" class="hint"></div>`+
 '<details><summary>Дополнительные данные</summary>'+
 (from?'':dateField('Дата выдачи','start',old.start||today(),true,today()))+
 '<div id="goalField">'+dateField('Личная цель · закрыть до (необязательно)','goal',old.goal,false)+'</div></details>'+ 
 (editing&&opening?.account?`<div id="detach">${check('Убрать исходную операцию со счёта и пересчитать баланс','detach')}</div>`:'')+removeBtn('debts',old.id),
 async f=>{
 const {original,loan,kubyshka,annual,extra,percent,schedule,total}=terms(f);
 const monthly=schedule==='monthly',rate=annual?Number(f.rate||0):0,term=monthly?+f.term*+f.unit:0;
 const posted=from?!!converted.account:f.mode==='new',linked=!!from||posted||!!opening;
 const base=linked?extra:f.mode==='old'?read(f.base):total;
 const item={id:old.id||id(),name:f.name.trim()||(kubyshka?'Кубышка':''),original,base,term,loan,kubyshka,rate,schedule,extra,percent,
 out:!kubyshka&&(old.out??(f.direction==='other')),start:converted?.date||f.start,due:schedule==='free'?'':f.due,goal:f.goal||'',
 payment:monthly?(f.payment?pos(f.payment):annuity(total,rate,term)):0};
 if(old.rates?.length){
  if(!loan||kubyshka)throw Error('Сначала удалите изменения ставки в карточке кредита.');
  item.rates=old.rates;
 }
 if(!item.name)throw Error('Введите название долга.');
 if(opening?.account&&!posted&&!f.detach)throw Error('Подтвердите изменение баланса по исходной операции.');
 if(base<0)throw Error('Остаток не может быть отрицательным.');
 if(item.goal&&item.goal<item.start)throw Error('Цель должна быть не раньше даты выдачи.');
 if(term>1200)throw Error('Срок до 100 лет.');
 if(item.due&&item.due<item.start)throw Error('Дата возврата не может быть раньше даты выдачи.');
 if(linked)item.opening=from||opening?.id||id();
 opened=true;
 if(await save(x=>{
  put(x.debts,item);
  if(linked)put(x.ops,{id:item.opening,name:item.name,kind:'borrow',recordOnly:!!from||!!opening?.recordOnly,value:original,account:posted?(converted?.account||f.account):'',separate:!posted,date:item.start,fee:0,cat:'Долги',debt:item.id});
 }))detail(item.id);
 },editing?'Сохранить':'Создать долг');
 const form=$('dialog form'),el=form.elements;
 function conditions(){
  const kubyshka=el.type.value==='kubyshka',credit=el.type.value==='loan';
  const loan=credit||kubyshka,annual=credit||!loan&&el.charge.value==='annual';
  const schedule=kubyshka||credit&&el.unscheduled.checked?'free':annual?'monthly':el.schedule.value;
  return {loan,kubyshka,annual,schedule};
 }
 function terms(f){
  const original=converted?.value||pos(f.original),{loan,kubyshka,annual,schedule}=conditions();
  let extra=0,percent=null;
  if(!loan&&f.charge==='percent'){
   const raw=f.percent.trim().replace(',','.');
   if(!/^\d+(\.\d{1,3})?$/.test(raw))throw Error('Укажите процент доплаты, например 15.');
   percent=Number(raw);extra=fixedCharge(original,percent);
  }else if(!loan&&f.charge==='fixed')extra=pos(f.fixed);
  if(original+extra>=1e14)throw Error('Проверьте сумму с доплатой.');
  return {original,loan,kubyshka,annual,schedule,extra,percent,total:original+extra};
 }
 function visible(selector,on){
  const block=$(selector);if(!block)return;
  block.hidden=!on;
  for(const field of block.querySelectorAll('input,select'))field.disabled=!on;
 }
 function estimate(){
  const {loan,kubyshka,annual,schedule}=conditions(),monthly=schedule==='monthly';
  const out=!kubyshka&&(old.out??(el.direction?.value==='other'));
  const mode=el.mode?.value,charge=el.charge.value;
  visible('#creditSchedule',loan&&!kubyshka);
  visible('#directionField',!kubyshka);visible('#kubDirection',kubyshka);
  visible('#goalField',!loan||monthly||!!old.goal);
  el.namedItem('name').required=!kubyshka;
  el.namedItem('name').placeholder=kubyshka?'Кубышка':loan?'Например, Банк':'Например, Андрей';
  const hero=$('dialog header .flower'),key=debtFlower({loan,kubyshka});
  if(hero&&!hero.classList.contains('f-'+key))hero.outerHTML=flower(key,34);
  const banner=$('dialog .sheet-art');
  if(banner&&banner.dataset.key!==key){
   banner.dataset.key=key;banner.classList.toggle('credit',loan);
   banner.innerHTML=loan?flower(key,86):'';
  }
  $('dialog header h2').textContent=kubyshka?(editing?'Изменить Кубышку':'Новая Кубышка'):editing?(loan?'Изменить кредит':'Изменить долг'):(loan?'Новый кредит':'Новый долг');
  if(!editing)$('dialog form .primary').firstChild.textContent=kubyshka?'Создать Кубышку':loan?'Создать кредит':'Создать долг';
  if(!from){
   el.original.parentElement.firstChild.textContent=(kubyshka?(editing?'Начальный долг':'Сумма долга'):out?'Дал в долг':'Получил')+' · ₽';
   el.start.parentElement.firstChild.textContent=kubyshka?'Дата начала учёта':'Дата выдачи';
  }
  visible('#surcharge',!loan);visible('#percentField',!loan&&charge==='percent');visible('#fixedField',!loan&&charge==='fixed');
  visible('#existing',mode==='old');visible('#borrowAccount',mode==='new');visible('#detach',mode!=='new');
  visible('#scheduleField',!loan&&!annual);visible('#rate',annual);visible('#terms',monthly);visible('#installment',monthly);
  el.rate.required=monthly;
  $('#rate small').textContent=!monthly?'Ставка для справки. Проценты по выписке можно внести при оплате.':loan?'Начальная ставка. Изменения можно добавить в карточке кредита по датам.':'При годовой ставке используется ежемесячный график.';
  visible('#dueDate',schedule!=='free');
  el.due.parentElement.firstChild.textContent=monthly?'Ближайший платёж':'Вернуть до';
  const f=Object.fromEntries(new FormData(form));
  if(!from)$('#cashEffect').textContent=mode==='new'?(out?'Со счёта спишется только сумма займа. В расходы она не попадёт.':'На счёт поступит только сумма займа. В доходах её не будет.'):'Баланс счетов, доходы и расходы не изменятся.';
  const hint=$('#estimate'),result=$('#agreement');
  hint.textContent=kubyshka?'Без графика. Остаток меняется вручную. Если появилась комиссия, добавьте её в карточке.':monthly?'Оставьте платёж пустым для автоматического расчёта.':schedule==='once'?'Остаток появится в календаре на эту дату. Можно возвращать частями.':'Любая сумма в любое время. В календаре обязательных платежей не будет.';
  try{
   const {original,extra,total}=terms(f);
   const n=+f.term*+f.unit;
   result.innerHTML=kubyshka?line('Начальный долг',money(original),'good'):annual?line('Основной долг',money(original),'good'):
    line(out?'Выдано':'Получено',money(original))+line('Разовая доплата',money(extra))+line(out?'К получению':'К возврату',money(total),'good');
   if(monthly&&Number.isInteger(n)&&n>=1&&n<=1200){
    const monthlyDefault=annuity(total,annual?+f.rate:0,n);
    hint.textContent='Расчёт на указанный срок ≈ '+money(monthlyDefault)+' в месяц.';
    if(annual&&(+f.rate>0||old.rates?.length)&&+f.rate<=999){
     const estimate=scheduleCost(original,+f.rate,f.payment?pos(f.payment):monthlyDefault,f.due||today(),old.rates||[]);
     if(estimate.error)hint.textContent=estimate.error;
     else result.innerHTML=line('Основной долг',money(original))+line('Проценты за весь срок ≈',money(estimate.interest))+line(out?'К получению ≈':'К возврату ≈',money(estimate.total),'good');
    }
   }
  }catch(e){result.textContent=f.original||from?e.message:kubyshka?'Введите текущий долг.':'Укажите сумму займа для расчёта.'}
 }
 form.oninput=estimate;estimate()
}


function detail(key){
 const d=by(db.debts,key),p=outstanding(db,d),ops=db.ops.filter(o=>o.debt===key).sort(newest);
 const fees=sum(ops,o=>paidFee(db,o)),payments=sum(ops.filter(o=>o.kind==='pay'),o=>o.value);
 const monthly=cadence(d)==='monthly',next=debtPlan(db,d)[0],first=next?.date||d.due;
 const span=monthly&&d.goal?gap(first,d.goal):0;
 const n=monthly&&d.goal?span+(shift(first,span)<=d.goal?1:0):0;
 const init=openingOf(d),start=agreed(d),plus=sum(ops.filter(o=>o.kind==='borrow'&&o.id!==init?.id),o=>o.value);
 const commissions=sum(ops.filter(o=>o.commission&&o.kind==='up'),o=>o.value);
 const total=Math.max(start+plus+commissions,p);
 show(d.name,`<div class="sub">${d.out?'Мне должны':d.kubyshka?'Остаток Кубышки':d.loan?'Остаток кредита':'Осталось вернуть'}</div><div class="big">${money(p)}</div>`+bar(total-p,total)+
 line('Погашено',pct(total-p,total)+'%')+
 (p?btn('pay:'+key,d.out?'Записать возврат':'Внести платёж','primary'):'<p class="good">Долг погашен</p>')+
 grid(btn('borrow:'+key,'Увеличить','secondary'),btn('adjust:'+key,'Уточнить остаток','secondary'))+
 (d.kubyshka?btn('commission:'+key,'Добавить комиссию','secondary commission-action'):'')+
 box(line(d.kubyshka?'Начальный долг':d.out?'Выдано':'Получено',money(d.original))+
 (commissions?line('Комиссии, добавленные к долгу',money(commissions)):'')+
 (d.extra?line(extraName(d),money(d.extra))+line('Всего по договорённости',money(start)):'')+
 (plus?line(d.out?'Выдано дополнительно':'Взято дополнительно',money(plus)):'')+
 line(d.kubyshka?'В начале учёта':'При выдаче',init?.account?by(db.accounts,init.account).name:'Без изменения счетов')+
 line(d.kubyshka?'Начало учёта':'Дата выдачи',fmt(d.start))+line('Возврат',scheduleName(d))+
 (monthly?line('Срок',d.term+' мес.')+((d.loan||d.rate)?line('Ставка',rateAt(d)+'% годовых'):'')+line('Платёж в месяц',money(d.payment)):'')+
 (!monthly&&rateAt(d)?line('Ставка',rateAt(d)+'% годовых'):'')+
 (next?line(monthly?'Ближайший платёж':'Срок возврата',fmt(next.date)):'')+
 (d.goal?line('Личная цель',fmt(d.goal))+(p&&monthly?line('К цели в месяц',n>0?money(annuity(p,rateAt(d),n)):'Срок наступил'):''):'')+
 line('Платежи в приложении',money(payments))+(fees||d.rate||d.extra?line(d.kubyshka||commissions?'Из них комиссии и проценты':d.extra?'Из них доплата':'Из них проценты',money(fees)):'')+
 (d.extra?'<small>Сначала погашается сумма займа, затем доплата. Повторно она не начисляется.</small>':''))+
 (p?btn('calc:'+key,flower('calc',25)+'Калькулятор погашения','secondary'):'')+
 (d.loan&&!d.kubyshka?btn('rates:'+key,'Ставка по датам'+(d.rates?.length?' · '+d.rates.length:''),'secondary'):'')+
 btn('editdebt:'+key,icon('edit')+'Изменить условия','secondary')+head('История')+opsList(ops),null,'',debtFlower(d))
}
function commissionForm(d,o){
 const prior=outstanding(db,d)-(o?delta(o):0);
 show('Комиссия за неделю',line(d.name,money(prior))+
 cash('Сумма комиссии','value',o?.value)+
 select('Как учесть','chargeMode',[['add','Добавить к долгу'],['paid','Уже уплачена']],o?.kind==='pay'?'paid':'add')+
 '<div id="commissionAccount">'+select('Откуда списать','account',[['','Только запись · без счёта'],...opts(db.accounts)],o?.account||'')+'</div>'+
 '<div class="debt-preview" id="chargePreview" aria-live="polite"></div>'+
 dateField('Дата','date',o?.date||today(),true,today())+removeBtn('ops',o?.id),
 async f=>{
  const paid=f.chargeMode==='paid',value=pos(f.value),account=paid?f.account:'';
  if(f.date<d.start)throw Error('Дата не может быть раньше начала учёта.');
  const item={id:o?.id||id(),debt:d.id,name:paid?'Комиссия уплачена':'Комиссия начислена',
   kind:paid?'pay':'up',commission:true,value,fee:paid?value:0,account,separate:paid&&!account,date:f.date,cat:'Комиссии'};
  if(await save(x=>put(x.ops,item)))detail(d.id);
 },'Сохранить','kubyshka');
 const form=$('dialog form');
 function preview(){
  const el=form.elements,paid=el.chargeMode.value==='paid';
  $('#commissionAccount').hidden=el.account.disabled=!paid;
  const hint=paid?(el.account.value?'Комиссия спишется со счёта и попадёт в расходы.':'Остаток и счета не изменятся.'):'Остаток вырастет на сумму комиссии. Деньги со счёта не спишутся.';
  let info='';
  try{info=line('Долг после записи',money(prior+(paid?0:pos(el.value.value))))}catch{}
  $('#chargePreview').innerHTML=info+'<small>'+hint+'</small>';
 }
 form.oninput=preview;preview();
}
function payment(d,kind,o,link=false){
 if(o&&openingOf(d)?.id===o.id)return debtForm(d);
 const p=outstanding(db,d)-(o?delta(o):0),isPay=kind==='pay',adjust=['adjust','up','down'].includes(kind),k=d.out?'in':'out';
 const candidates=db.ops.filter(t=>t.kind===k&&!t.plan&&!t.since&&!t.remind&&t.date>=d.start).sort(newest);
 const estimateFee=day=>isPay&&day&&cadence(d)==='monthly'&&!db.ops.some(t=>t.kind==='pay'&&t.debt===d.id&&month(t.date)===month(day))?round(p*rateAt(d,day)/1200):0;
 const fee=o?.fee??estimateFee(today());
 const monthly=cadence(d)==='monthly',suggested=monthly?Math.min(p+fee,d.payment):undefined;
 const account=o?.account??openingOf(d)?.account??(d.schedule===undefined?choose(d.payment):'');
 show(adjust?'Уточнить остаток':isPay?'Записать платёж':'Увеличить долг',line(d.name,money(p))+
 (isPay&&!o&&candidates.length?seg('paymode:'+d.id,{create:'Новый платёж',link:'Из операций'},link?'link':'create'):'')+
 (link?select('Записанная операция','existing',candidates.map(t=>[t.id,fmt(t.date)+' · '+t.name+' · '+money(t.value)])):
 cash(adjust?'Верный остаток':isPay?'Сумма платежа':'Дополнительная сумма','value',o?(adjust?p+delta(o):o.value):isPay?suggested:adjust?p:undefined))+
 (isPay&&!link?`<div class="payment-choices"><button type="button" id="partPay">Часть суммы</button><button type="button" id="allPay">Весь остаток</button></div>`:'')+
 (isPay&&(!d.kubyshka&&(d.loan||d.rate)||fee)?cash('Из суммы на проценты','fee',fee,false)+
 (monthly?'<p class="hint">Проверьте проценты по выписке. По умолчанию берётся оценка за месяц, при повторном платеже в этом месяце — 0.</p>':'<p class="hint">Укажите проценты по выписке, если они входят в платёж.</p>'):'')+
 (isPay&&d.kubyshka&&!fee?'<p class="hint">Весь платёж уменьшит остаток. Сначала погашаются комиссии, добавленные к долгу.</p>':'')+
 (adjust?'<p class="hint">Корректировка не меняет деньги на счёте.</p>':link?'':select('Учёт денег','account',[['','Только долг · без счёта'],...opts(db.accounts)],account))+
 '<div class="debt-preview" id="payresult" aria-live="polite"></div>'+
 (link?'':dateField('Дата','date',o?.date||today(),true,today())+field('Заметка','name',o?.name))+
 removeBtn('ops',o?.id),
 async f=>{
 const t=by(db.ops,f.existing),v=t?.value??(adjust?read(f.value):pos(f.value)),fee=read(f.fee||0);
 if(fee<0||fee>v)throw Error('Проверьте сумму процентов');
 if(adjust&&v<0)throw Error('Остаток не может быть отрицательным.');
 if(adjust&&v===p)throw Error('Остаток не изменился');
 if(isPay&&v-fee>p)throw Error('Платёж больше остатка. Выберите «Весь остаток» или уменьшите сумму.');
 if(!t&&f.date<d.start)throw Error('Дата не может быть раньше выдачи долга.');
 const account=t?.account||f.account||'';
 const item={id:t?.id||o?.id||id(),kind:adjust?(v>p?'up':'down'):kind,recordOnly:!!t||!!o?.recordOnly,debt:d.id,value:adjust?Math.abs(v-p):v,fee,account,separate:!adjust&&!account,cat:isPay&&d.kubyshka?'Кубышка':fee||d.extra&&isPay?'Проценты':'Долги',name:t?.name||f.name?.trim()|| (adjust?'Корректировка':names[kind]),date:t?.date||f.date};
 if(await save(x=>put(x.ops,item))){sound(k);detail(d.id)}
 });
 const form=$('dialog form');
 function preview(){
 const f=Object.fromEntries(new FormData(form));
 const hint=adjust?'':link?'Операция перейдёт в долги. Второго списания или зачисления не будет.':
 !f.account?'Изменится только долг. Счета, доходы и расходы останутся прежними.':
 !isPay?'Сумма изменит баланс счёта, но не попадёт в доходы или расходы.':
 d.kubyshka?'Платёж спишется со счёта. В расходы попадёт только погашенная комиссия.':
 d.out?'Платёж поступит на счёт. Доходом считается только доплата или проценты.':'Платёж спишется со счёта. В расходы попадёт только доплата или проценты.';
 let info='';
 try{
  const v=by(db.ops,f.existing)?.value??read(f.value),left=adjust?v:isPay?p-v+read(f.fee||0):p+v;
  info=line('Останется',left<0?'Сумма больше долга':money(left),left<0?'bad':'good')
 }catch{}
 $('#payresult').innerHTML=info+(hint?`<small>${hint}</small>`:'')+(!isPay&&!adjust&&d.extra?'<small>Разовая доплата не вырастет.</small>':'');
 }
 if(!o&&form.elements.fee){
  let custom=false;
  form.elements.fee.oninput=()=>{custom=true};
  const source=form.elements.date||form.elements.existing;
  source.onchange=()=>{if(!custom){form.elements.fee.value=rub(estimateFee(link?by(db.ops,source.value)?.date:source.value));preview()}};
  if(link)source.onchange();
 }
 if(isPay&&!link){
  $('#partPay').onclick=()=>{form.elements.value.value='';form.elements.value.focus();preview()};
  $('#allPay').onclick=()=>{try{form.elements.value.value=rub(p+read(form.elements.fee?.value||0));preview()}catch(e){error(e)}};
 }
 form.oninput=preview;preview();
}


function calculator(d){
 if(d&&cadence(d)!=='monthly'){
  const left=outstanding(db,d);
  show('Калькулятор',line('Осталось',money(left))+cash('Сколько верну сейчас','part',null,false)+
   cash('Следующие платежи по','step',null,false)+'<div class="debt-preview" id="scenario"></div><p class="hint">Расчёт не создаёт платежей. Учитывается только текущий остаток.</p>'+btn('debt:'+d.id,'Вернуться к долгу','secondary'));
  inside.oninput=()=>{
   const result=$('#scenario');
   try{
    const part=read($('[name="part"]').value||0),step=read($('[name="step"]').value||0);
    if(part>left||part<0||step<0)throw Error('Проверьте суммы. Нельзя вернуть больше остатка.');
    const rest=left-part,count=step?Math.ceil(rest/step):0;
    result.innerHTML=line('После платежа',money(rest),'good')+(count?line('Ещё платежей',count)+line('Последний платёж',money(rest-step*(count-1))):'');
   }catch(e){result.textContent=e.message}
  };
  inside.oninput();return;
 }
 const p=d?outstanding(db,d):0;
 show('Калькулятор',cash('Остаток долга','principal',p||null)+grid(field('Годовая ставка, %','rate',d?rateAt(d):0,'number','min="0" max="999" step="0.001"'),field('Срок, мес.','term',d?.term||12,'number','min="1" max="1200"'))+
 dateField('Следующий платёж','start',d?debtPlan(db,d)[0]?.date||shift(today()):shift(today()))+
 cash('Если платить каждый месяц','pay',d?.payment,false)+`<div id="calc"></div><p class="hint">Оценка для равных ежемесячных платежей. Проценты за месяц равны остатку × ставке / 1200. Первый период полный. Комиссии, страховки и дневное начисление не учтены. График банка может отличаться.</p>`+
 (d?btn('debt:'+d.id,'Вернуться к долгу','secondary'):''));
 function update(){
 const get=k=>$('dialog [name="'+k+'"]').value,el=$('#calc');
 try{
 const p=pos(get('principal')),rate=+get('rate'),term=+get('term'),start=get('start');
 if(!start||rate<0||rate>999||term<1||term>1200||!Number.isInteger(term))throw Error('Проверьте срок и ставку');
 const base=d?d.payment:annuity(p,rate,term),v=get('pay')?pos(get('pay')):base;
 const rates=d?.rates?.filter(r=>r.date>today())||[];
 const a=schedule(p,rate,base,start,1200,rates),b=schedule(p,rate,v,start,1200,rates);
 function info(t,x,val){return box(`<h3>${t}</h3>`+line('Ежемесячно',money(val))+(x.error?`<p class="bad">${x.error}</p>`:line('Закрытие',fmt(x.end))+line('Срок',x.rows.length+' мес.')+line('Проценты',money(x.interest))+line('Всего к выплате',money(x.total))))}
 el.innerHTML=line('Платёж на указанный срок',money(annuity(p,rate,term)))+info(d?'Текущий план':'По сроку',a,base)+(v!==base?info('Ваш сценарий',b,v)+(!a.error&&!b.error?line('Разница по процентам',(b.interest>a.interest?'+':'')+money(b.interest-a.interest))+line('Разница по сроку',(b.rows.length-a.rows.length)+' мес.'):''):'')+
 (b.rows?`<details><summary>График выплат</summary><div class="scroll"><table><tr><th>Дата</th><th>Платёж</th><th>Проценты</th><th>Основной долг</th><th>Остаток</th></tr>${b.rows.map(r=>`<tr><td>${fmt(r.date)}</td>${[r.value,r.fee,r.principal,r.left].map(v=>`<td>${money(v)}</td>`).join('')}</tr>`).join('')}</table></div></details>`:'')
 }catch(e){el.innerHTML=blank(get('principal')?esc(e.message):'Укажите сумму для расчёта')}
 }
 inside.oninput=update;update()
}


function upcoming(m){
 const list=[];
 const first=[month(),...db.plans.filter(p=>p.dated).map(p=>month(p.date))].sort()[0];
 for(let i=m?0:gap(today(),first);i<=(m?0:2);i++)
 list.push(...events(db,m||month(shift(today(),i))).filter(p=>p.dated&&(m||p.left)));
 for(const d of db.debts)list.push(...debtPlan(db,d).filter(e=>m?month(e.date)===m:gap(today(),e.date)<3));
 return list.sort((a,b)=>a.date.localeCompare(b.date))
}
function eventRow(e){
 const late=e.date<today()&&e.left>0;
 return row(e.debt?'debt:'+e.debt:'event:'+e.id+':'+e.period,e.debt?(by(db.debts,e.debt)?.loan?'loan':'debt'):!e.left?'check':e.gross?'payin':'plan',e.name,fmt(e.date,false)+(late?' · Просрочено':e.paid?' · Учтено '+money(e.paid):''),e.left?(e.kind==='in'?'+':'−')+money(e.left):'Готово',late?'bad':e.kind==='in'?'good':'')
}
function calendar(){
 const at=period+'-01',list=upcoming(period),n=date(shift(at));n.setDate(0);
 return `<details id="calendar" ${day?'open':''}><summary>Календарь · ${list.length}</summary><div class="calendar">${'Пн Вт Ср Чт Пт Сб Вс'.split(' ').map(s=>`<small>${s}</small>`).join('')}${'<span></span>'.repeat((date(at).getDay()+6)%7)}${Array.from({length:n.getDate()},(_,j)=>{
 const s=period+'-'+String(j+1).padStart(2,'0'),arr=list.filter(e=>e.date===s);
 return btn('day:'+s,`${j+1}${arr.length?`<i style="background:${arr.some(e=>e.left)?'var(--red)':'var(--good)'}"></i>`:''}`,day===s?'on':today()===s?'red':'')
 }).join('')}</div>${list.filter(e=>!day||e.date===day).map(eventRow).join('')||blank('Нет событий')}${day?btn('day','Все даты','text wide'):''}</details>`
}
function planForm(b,kind=b?.kind||'out'){
 if(b?.gross)return payroll(b);
 show(b?'Статья плана':'Добавить в план',(!b?seg('planKind',{out:'Расход',in:'Доход'},kind):'')+
 select('Формат','format',[['dated',kind==='in'?'Ожидаемое поступление':'Обязательный платёж'],['limit',kind==='in'?'План на месяц':'Лимит на месяц']],b&&!b.dated?'limit':'dated')+
 field('Название','name',b?.name)+catInput(kind,b?.cat)+cash('Сумма','value',b?.value)+dateField('Дата или начало месяца','date',b?.date||(period===month()?today():period+'-01'))+
 (kind==='out'?'<details><summary>'+flower('reserve',24)+'Резерв на первый платёж</summary>'+select('Счёт','reserveAccount',[['','Не резервировать'],...opts(db.accounts.filter(a=>!savings(a)))],b?.reserveAccount)+cash('Отложить','hold',b?.hold,false)+'<small>Только для платежа с датой. При оплате резерв уменьшится.</small></details>':'')+check('Повторять каждый месяц','repeat',b?.repeat)+field('Последний месяц повторения (если нужен)','end',b?.end||'','month')+
 '<p class="hint">Для одной категории берём большую сумму из лимита и платежей. Отдельные обязательства складываются. В план деньги попадают без списания со счёта.</p>'+removeBtn('plans',b?.id),f=>save(x=>{
 const item={id:b?.id||id(),name:f.name.trim()||f.cat,cat:f.cat,kind,date:f.date,value:pos(f.value),repeat:!!f.repeat,end:f.repeat?f.end:'',dated:f.format==='dated'};
 if(f.reserveAccount&&item.dated){
 item.reserveAccount=f.reserveAccount;item.hold=f.hold?pos(f.hold):item.value;
 if(item.hold>item.value)throw Error('Резерв больше платежа');
 if(item.hold>available(db,by(db.accounts,f.reserveAccount))+(b?.reserveAccount===f.reserveAccount?b.hold:0))throw Error('На счёте недостаточно свободных денег');
 }
 put(x.plans,item);
 for(const o of x.ops.filter(o=>o.plan===item.id))o.cat=item.cat;
 }))
}
function payroll(b){
 show('Начисление зарплаты',field('Работодатель','name',b?.name||'Зарплата','text','required')+cash('Начислено','gross',b?.gross)+cash('Налог и другие удержания','withheld',b?.withheld,false)+dateField('Дата выплаты','date',b?.date||today())+check('Повторять ежемесячно','repeat',b?.repeat)+'<p class="hint">К выплате попадёт сумма после удержаний. В карточке начисления привяжите уже полученный аванс через «Связать».</p>'+removeBtn('plans',b?.id),f=>save(x=>{
 const gross=pos(f.gross),withheld=read(f.withheld||0);
 if(withheld<0||withheld>=gross)throw Error('Проверьте размер удержаний');
 put(x.plans,{id:b?.id||id(),name:f.name,gross,withheld,value:gross-withheld,dated:true,kind:'in',cat:'Зарплата',date:f.date,repeat:!!f.repeat});
 }))
}
function eventDetail(e,mode='create'){
 const candidates=db.ops.filter(o=>o.kind===e.kind&&!o.plan&&o.value<=e.left).sort(newest);
 const linked=db.ops.filter(o=>o.plan===e.id&&o.period===e.period);
 show(e.name,(e.gross?line('Начислено',money(e.gross))+line('Удержания',money(e.withheld)):'')+line(fmt(e.date),money(e.value))+line('Осталось',money(e.left))+
 (e.left?seg('eventmode:'+e.id+':'+e.period,{create:'Новая операция',link:'Связать'},mode)+
 (mode==='create'?btn('record:'+e.id+':'+e.period,e.kind==='in'?'Записать доход':'Записать расход','primary'):
 candidates.map(o=>row('link:'+e.id+':'+e.period+':'+o.id,'list',o.name,fmt(o.date),money(o.value))).join('')||blank('Нет свободных операций на эту сумму или меньше')):'')+
 (linked.length?head('Учтено')+opsList(linked):'')+btn('planedit:'+e.id,'Изменить статью','secondary'))
}
function planGroup(title,rows,kind){
 const actual=sum(rows,r=>r.actual),planned=sum(rows,r=>r.plan);
 return `<details><summary>${title} · ${rows.length}</summary><small>Факт / план</small>${rows.map((r,j)=>btn('category:'+kind+':'+budget(db,period,kind).findIndex(item=>item.cat===r.cat),`<span class="grow">${esc(r.cat)}${bar(r.actual,r.plan,kind==='out')}</span><span class="end ${r.actual>r.plan&&kind==='out'?'bad':''}">${money(r.actual)}<small>${money(r.plan)}</small></span>`,'row')).join('')||blank('Пока нет статей')}</details>`.replace('</summary>',`<div class="sub" style="margin-top:8px">${money(actual)} из ${money(planned)} ${kind==='out'&&actual>planned?'<span class="bad"> · Сверх плана '+money(actual-planned)+'</span>':''}</div>${bar(actual,planned,kind==='out')}</summary>`)
}
function plan(){
 const top=seg('tab',{budget:'Бюджет',forecast:'Прогноз',goals:'Накопления'},tab);
 if(tab==='goals')return top+savingsList();
 if(tab==='forecast'){
 const data=forecast(db,horizon),min=Math.min(...data.map(x=>x.v)),first=data.find(x=>x.v<0),v=data.at(-1).v;
 const safe=Math.max(0,Math.floor(Math.min(...data.map((t,i)=>t.v/(i+1)))));
 return top+seg('range',{1:'1 мес.',3:'3 мес.',6:'6 мес.',12:'12 мес.'},String(horizon))+box(`<div class="sub">Доступно к ${fmt(data.at(-1).date)}</div><div class="big">${money(v)}</div>`+chart(data)+line('Сейчас',money(liquid(db)))+line('Минимум',money(min),min<0?'bad':'')+line('Лимит в день сверх плана',money(safe))+`<p class="hint">${first?'Дефицит с '+fmt(first.date):'По плану денег хватает на весь период.'} Учтены резервы, просроченные события, платежи по графику. Долги без графика не уменьшают прогноз. Остатки месячных лимитов учтены в конце месяца.</p>`)+`<details><summary>Остатки по дням</summary>${data.map(e=>line(fmt(e.date),money(e.v),e.v<0?'bad':'')).join('')}</details>`
 }
 const inc=budget(db,period,'in'),exp=budget(db,period,'out'),pi=sum(inc,r=>r.plan),po=sum(exp,r=>r.plan),ev=upcoming(period);
 return top+months()+box(`<div class="sub">Плановый результат</div><div class="big">${money(pi-po)}</div><hr>`+grid(metric('План доходов',money(pi)),metric('План расходов',money(po)),metric('Получено',money(totals('in',period)),'good'),metric('Потрачено',money(totals('out',period))))+`<small>Основной долг учитывается отдельно в прогнозе.</small>`)+
 grid(btn('newplan',icon('plus',18)+'В план','primary'),btn('payroll',flower('payin',22)+'Начисление','secondary'))+calendar()+
 head('Платежи и поступления')+box(ev.filter(e=>e.left).map(eventRow).join('')||blank('Нет открытых платежей'),'tight')+
 planGroup('Обязательные',exp.filter(r=>r.due),'out')+planGroup('Гибкие',exp.filter(r=>!r.due&&r.plan),'out')+planGroup('Вне плана',exp.filter(r=>!r.plan),'out')+planGroup('Доходы',inc,'in')+
 head('Долги и кредиты','newdebt')+box(db.debts.map(debtRow).join('')||blank('Нет долгов'),'tight')
}
function chart(data,zoom=false){
 const vals=data.map(r=>r.v),max=Math.max(...vals,0),min=zoom?Math.min(...vals):Math.min(...vals,0);
 const y=v=>9+108*(max-v)/(max-min||1),points=data.map((r,i)=>`${4+312*i/Math.max(1,data.length-1)},${y(r.v)}`).join(' ');
 return `<svg class="chart" role="img" aria-label="Изменение остатка" viewBox="0 0 320 130"><defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="#ff3950" stop-opacity=".38"/><stop offset="1" stop-color="#ff3950" stop-opacity="0"/></linearGradient></defs>${[9,63,117].map(n=>`<path d="M4 ${n}H316" stroke="#ffffff18" stroke-dasharray="3 4"/>`).join('')}<polygon points="4,125 ${points} 316,125" fill="url(#fill)"/><polyline points="${points}" fill="none" stroke="#ff4358" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.7"/></svg><div class="between sub"><span>${fmt(data[0].date,false)}</span><span>${fmt(data.at(-1).date,false)}</span></div>`
}
const palette=['#ff3e60','#ff967f','#ac7bff','#f469c4','#f4bdde','#8765fe','#ff798c','#b2a1c8'];
function groups(m,kind){
 const map=monthlyData(kind,m)?.groups||[];
 return [...map].sort((a,b)=>b[1]-a[1])
}
function sankey(m,mini=false){
 const left=groups(m,'in'),right=groups(m,'out'),di=totals('in',m)-totals('out',m);
 if(!left.length&&!right.length)return blank('Добавьте доход или расход, чтобы увидеть потоки');
 if(di>0)right.push(['Разница',di]);if(di<0)left.push(['Разница',-di]);
 const max=mini?5:8,total=sum(left,r=>r[1]);
 const compress=arr=>arr.length<=max?arr:[...arr.slice(0,max-1),['Прочее',sum(arr.slice(max-1),r=>r[1])]];
 const h=Math.max(170,Math.max(compress(left).length,compress(right).length)*55),scale=(h*.4)/total;
 function side(items,from){
 const list=compress(items),gap=(h-total*scale)/list.length;
 let top=gap/2,center=(h-total*scale)/2;
 return list.map(([name,v],i)=>{
 const x=from?6:326,mid=166,a=v*scale,color=from?['#bb89ff','#ff91b6','#ee7bff','#ffb985'][i%4]:name==='Разница'?'#ccadff':palette[i],yy=top+a/2,cy=center+a/2;
 const textX=from?0:332,anchor=from?'start':'end';
 const mark=`<path d="M${x} ${yy} C${(x+mid)/2} ${yy} ${(x+mid)/2} ${cy} ${mid} ${cy}" stroke="${color}" stroke-width="${Math.max(.7,a)}" opacity=".56" fill="none"/><rect x="${x-3}" y="${top}" width="6" height="${Math.max(a,2)}" fill="${color}" rx="2"/>`;
 const text=`<text x="${textX}" y="${yy-2}" text-anchor="${anchor}" fill="#fff" font-size="12" font-weight="600" stroke="#17151e" stroke-width="3" paint-order="stroke">${esc(name.length>15?name.slice(0,14)+'…':name)}<tspan x="${textX}" dy="14" font-size="11">${money(v)}</tspan></text>`;
 top+=a+gap;center+=a;return mark+text
 }).join('')
 }
 return `<div class="between sub"><span>Источники</span><span>Распределение</span></div><svg viewBox="-3 -5 338 ${h+10}" class="chart" aria-label="Денежные потоки" role="img">${side(left,true)}${side(right,false)}<rect x="163" y="${(h-total*scale)/2}" width="6" height="${total*scale}" rx="2" fill="#dbdbe2"/></svg>`
}
function breakdown(kind){
 const arr=groups(period,kind);
 return head(kind==='in'?'Доходы':'Расходы')+box(arr.map(([name,v],i)=>`<div class="line"><span><i class="dot" style="background:${palette[i%8]}"></i> ${esc(name)}</span><b>${money(v)} · ${pct(v,totals(kind,period))}%</b></div>`).join('')||blank('Нет операций'))
}
function stats(){
 const top=seg('tab',{overview:'Обзор',flows:'Потоки',debts:'Долги',reports:'Отчёты'},tab)+months();
 const inc=totals('in',period),out=totals('out',period),net=sum(db.accounts,a=>balance(db,a.id))+debtTotal(true)-debtTotal();
 if(tab==='flows')return top+box(grid(metric('Доходы',money(inc),'good'),metric('Расходы',money(out),'red'))+sankey(period))+breakdown('in')+breakdown('out');
 if(tab==='debts'){
 const all=db.debts.filter(d=>!d.out),paid=db.ops.filter(o=>o.kind==='pay'&&all.some(d=>d.id===o.debt)&&month(o.date)===period);
 const data=Array.from({length:6},(_,i)=>{const end=shift(period+'-01',i-4),dt=date(end);dt.setDate(0);const last=iso(dt);
 return {date:last,v:sum(all.filter(d=>d.start<=last),d=>outstanding(db,d,last))}});
 return top+box(`<div class="sub">Я должен сейчас</div><div class="big">${money(debtTotal())}</div>`+line('Из них без графика',money(sum(all.filter(d=>cadence(d)==='free'),d=>outstanding(db,d))))+line('Мне должны',money(debtTotal(true)))+line('Активные долги',all.filter(d=>outstanding(db,d)).length)+`<hr>`+grid(metric('Платежи за месяц',money(sum(paid,o=>o.value))),metric('Проценты, комиссии и доплаты',money(sum(paid,o=>paidFee(db,o)))))+line('Погашено основного долга',money(sum(paid,o=>o.value-paidFee(db,o)))))+
 box(`<h3>Остаток по месяцам</h3>`+chart(data)+`<small>По внесённой истории. Начальный остаток учитывается с даты выдачи.</small>`+data.map(o=>line(monthName(month(o.date)),money(o.v))).join(''))+
 btn('calc',flower('calc',25)+'Калькулятор','secondary')+head('Все долги','newdebt')+box(db.debts.map(debtRow).join('')||blank('Нет долгов'),'tight')
 }
 const result=box(`<div class="sub">Разница за месяц</div><div class="big">${money(inc-out)}</div><hr>`+grid(metric('Доходы',money(inc),'good'),metric('Расходы',money(out),'red')));
 if(tab==='reports')return top+result+box(Array.from({length:12},(_,i)=>{const m=month(shift(period+'-01',-i));return line(monthName(m),money(totals('in',m)-totals('out',m)))}).join(''))+btn('csv','Скачать операции месяца · CSV','primary')+btn('report','Полный отчёт · JSON','secondary')+btn('print','Печать или PDF','secondary');
 return top+result+box(`<h3>Капитал сейчас</h3>`+line('Все счета',money(sum(db.accounts,a=>balance(db,a.id))))+line('Мои долги',money(debtTotal()))+line('Мне должны',money(debtTotal(true)))+line('Чистый капитал',money(net)))+breakdown('out')+breakdown('in')
}


let pageSize=50,searchTimer;
function operationList(){
 const {kind,account,from,until,q}=filters,financial=kind==='in'||kind==='out';
 // Match the monthly totals. A payment contributes only its interest, but opens the full record.
 const rows=db.ops.filter(o=>{
  if(o.separate&&kind!=='debt')return false;
  if(account&&o.account!==account&&o.to!==account)return false;
  if((from&&o.date<from)||(until&&o.date>until))return false;
  if(kind==='out'&&filters.spending&&spendingType(o)!==filters.spending)return false;
  if(financial)return amount(db,o,kind)>0;
  return !kind||(kind==='debt'?o.debt:o.kind===kind);
 }).map(o=>{
  if(!financial||o.kind!=='pay')return o;
  const label=by(db.debts,o.debt)?.kubyshka&&!o.fee?'Комиссия':o.fee?'Проценты':'Доплата';
  return {...o,name:o.commission?o.name:label+' · '+o.name,value:paidFee(db,o)};
 });
 const query=(q||'').toLowerCase().trim();
 const matches=(query?rows.filter(o=>[o.name,o.cat,by(db.debts,o.debt)?.name,rub(o.value)].join(' ').toLowerCase().includes(query)):rows).sort(newest);
 return opsList(matches.slice(0,pageSize))+(matches.length>pageSize?btn('moreops','Показать ещё · '+(matches.length-pageSize),'secondary'):'');
}
function operations(){
 return `<input type="search" aria-label="Поиск операций" placeholder="Поиск по названию, категории, сумме" value="${esc(filters.q)}" id="search">`+seg('filter',{'':'Все',out:'Расходы',in:'Доходы',debt:'Долги'},filters.kind||'','pills')+
 (filters.kind==='out'?select('Вид расхода','spendingFilter',[['','Все виды'],...spendingTypes],filters.spending):'')+
 btn('filterForm',icon('gear',17)+' '+(by(db.accounts,filters.account)?.name?esc(by(db.accounts,filters.account).name):'Все счета')+' · '+(filters.from||filters.until?`${filters.from||'…'} — ${filters.until||'…'}`:'Всё время'),'secondary')+
 `<div id="results">${operationList()}</div>`
}
function render(){
 indexFees(db);
 const top={portfolio:'Портфель',home:'Мои финансы',ops:'Операции',plan:'План',stats:'Аналитика'};
 $('#demo').innerHTML=demo?btn('demo','Демо · Вернуться к своим данным'):'';
 app.innerHTML=`<header>${page==='home'?'<img src="icon.svg?v=petal" class="brand" alt="Я">':''}<div class="grow"><h1 class="${page==='home'?'logo':''}">${top[page]}</h1>${page==='home'?`<small>${monthName(month())}</small>`:''}</div>${roundBtn('notifications','bell','Уведомления')}${roundBtn('hide',hidden?'hide':'eye','Скрыть или показать суммы')}${roundBtn('settings','gear','Настройки')}</header>`+
 Cloud.statusBar()+'<section id="alerts"></section>'+({home,ops:operations,plan,stats,portfolio})[page]();renderAlerts();
 $('nav').innerHTML=Object.entries({home:'Главная',ops:'Операции',add:'Добавить',portfolio:'Портфель',stats:'Аналитика'}).map(([k,t])=>k==='add'?btn('add',flower('add',54),'add','Добавить'):btn('goto:'+k,symbol(k,27)+t,page===k?'on':'')).join('');
 app.dataset.page=page;app.dataset.section=tab;
 $('nav .on')?.setAttribute('aria-current','page');
 $('[data-a="folder"]')?.setAttribute('aria-expanded',String(opened));
 const spendingFilter=$('[name=spendingFilter]');
 if(spendingFilter)spendingFilter.onchange=()=>{
  filters.spending=spendingFilter.value;pageSize=50;
  $('#results').innerHTML=operationList();
 };
 if($('#search'))$('#search').oninput=e=>{
  const input=e.target;filters.q=input.value;pageSize=50;clearTimeout(searchTimer);
  searchTimer=setTimeout(()=>{if(input.isConnected&&Cloud.active)$('#results').innerHTML=operationList()},130);
 };
 if($('#quick'))$('#quick').onsubmit=e=>{
 e.preventDefault();const s=e.target.querySelector('input').value.trim(),match=s.match(/([+-]?)(\d+(?:[.,]\d{1,2})?)/);
 if(!match)return notify('Например, «Обед 450» или «+5000 работа»');
 const name=s.replace(match[0],'').trim(),kind=match[1]==='+'?'in':'out';
 const cat=db.ops.find(o=>o.kind===kind&&o.name.toLowerCase()===name.toLowerCase())?.cat||(/кофе|обед|ужин/i.test(name)?'Кафе':/такси|проезд/i.test(name)?'Транспорт':name);
 try{transaction(kind,{name,cat,value:pos(match[2])})}catch(err){error(err)}
 }
}
function go(k,section){
 modal.close();pageSize=50;page=k;tab=section||(k==='plan'?'budget':'overview');day='';period=month();if(k!=='ops')filters={};render();if(k==='portfolio'||k==='home')refreshPortfolio();window.scrollTo(0,0)
}
let audio;
function sound(k){
 if(!db.volume)return;
 try{audio??=new AudioContext();audio.resume();const osc=audio.createOscillator(),gain=audio.createGain(),t=audio.currentTime;
 osc.frequency.value=k==='in'?690:k==='move'?510:385;osc.frequency.exponentialRampToValueAtTime(k==='in'?960:275,t+.09);gain.gain.setValueAtTime(.12*db.volume,t);gain.gain.exponentialRampToValueAtTime(.0001,t+.17);osc.connect(gain);gain.connect(audio.destination);osc.start();osc.stop(t+.18)}catch{}
}
function download(file,str,type){
 const url=URL.createObjectURL(new Blob([str],{type})),a=document.createElement('a');a.href=url;a.download=file;a.click();setTimeout(()=>URL.revokeObjectURL(url),20000)
}
function csv(){
 const rows=db.ops.filter(o=>month(o.date)===period).sort(newest).map(o=>[o.date,o.clock,operationName(o),o.name,o.cat,by(db.accounts,o.account)?.name,by(db.accounts,o.to)?.name,rub(o.value),rub(paidFee(db,o)),by(db.debts,o.debt)?.name]);
 rows.unshift(['Дата','Время','Операция','Название','Категория','Счёт','Куда','Рубли','Проценты и доплаты','Долг']);
 download('YA-'+period+'.csv','\uFEFF'+rows.map(r=>r.map(c=>'"'+String(c??'').replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"').join(';')).join('\r\n'),'text/csv')
}
async function settings(){
 const before=!demo&&Cloud.copy;
 show('Настройки',row('calc','calc','Калькулятор кредита','Сравнение платежей')+
 (demo?'<p class="hint">Демо работает в памяти. При выходе примеры сбросятся.</p>':
 Cloud.statusBar()+row('syncinfo','sync','Синхронизация','Supabase и это устройство')+head('Мои данные')+row('export','file','Скачать копию JSON','Все счета, долги и операции')+row('import','reports','Загрузить копию','Из приложения «Я»')+`<input type="file" id="backup" accept="application/json,.json" hidden>`+
 (before?row('restore','reports','Вернуть данные до импорта'):'')+
 `<p class="hint">${Cloud.remembered?'Вход сохранён. Чтобы снова запрашивать пароль, выйдите из аккаунта.':'Вход не сохранён на этом устройстве.'} Перед очисткой браузера проверьте синхронизацию. Храните выгруженный JSON в безопасном месте, он не зашифрован.</p>`+btn('signout','Выйти из аккаунта','secondary')+``)+
 '<a class="guide-link row" href="flowers.html" target="_blank" rel="noopener">'+badge('home')+'<span class="grow"><b>Цветы и их смысл</b><small>Справочник по разделам</small></span>'+icon('next',16)+'</a>'+row('demo','stats',demo?'Выйти из демо':'Открыть демо','Отдельные вымышленные данные')+
 head('Звук операций')+field('Громкость · 0 отключает звук','volume',db.volume,'range','min="0" max="1" step="0.05"')+btn('volume','Сохранить громкость','secondary')+
 head('Установка')+(installed?btn('install','Установить на телефон','primary'):'')+
 `<p class="hint">В Chrome на Android откройте меню ⋮ → «Добавить на главный экран» → «Установить». В Safari выберите «Поделиться» → «На экран Домой». Начните учёт в установленном приложении.</p><p class="sub">${offline?'Готово к работе без сети':'Офлайн-копия ещё не готова. Оставьте страницу открытой при подключении к сети.'}</p>`+
 `<details><summary>Как вести учёт</summary><p class="hint">Указывайте остатки на счетах вручную. В быстром вводе укажите «Метро 65» или «+3000 работа». Категория запомнится после сохранения. Доходы и расходы не меняют указанные остатки. В накопительном счёте можно записать фактически полученные проценты.</p><p class="hint">Личный долг можно возвращать частями без графика. Если взяли 100 000 ₽ с разовой доплатой 15%, к возврату будет 115 000 ₽. В режиме «Только долг» счета не изменятся. При выборе счёта на него поступит 100 000 ₽ без записи в доходы. Уже внесли платёж как расход? Выберите «Из операций», чтобы не списывать деньги дважды.</p><p class="hint">Для кредита можно включить «Без графика платежей». У Кубышки графика нет. Недельную комиссию вносите вручную, когда она появилась. Если уже оплатили её отдельно, выберите «Уже уплачена».</p><p class="hint">Платежи вводятся вручную. Приложение не подключается к банкам. Прогноз и калькулятор показывают модель, не банковскую выписку. Для защиты данных используйте блокировку телефона.</p></details><div class="foot">Я · 5.1 · Только рубли</div>`);
 if($('#backup'))$('#backup').onchange=async e=>{
 const file=e.target.files[0];if(!file)return;
 if(file.size>16*1024*1024)return error(Error('Размер копии больше 16 МБ.'));
 const owner=db;
 try{const raw=await file.text();if(!Cloud.active||demo||owner!==db||!e.target.isConnected)return;confirmRestore(validate(JSON.parse(raw,(key,value)=>{if(['__proto__','prototype','constructor'].includes(key))throw Error();return value})))}catch{error(Error('Неверная копия. Текущие данные сохранены.'))}
 }
}
function confirmRestore(x){
 show('Заменить текущие данные?',line('Счета',x.accounts.length)+line('Операции',x.ops.length)+line('Долги',x.debts.length)+'<p class="hint">Текущая версия останется в настройках до следующего импорта.</p>',async()=>{
 await save(next=>{for(const k of ['debts','accounts','plans','ops','volume','holdings','snapshots'])next[k]=x[k]??[]},'Данные восстановлены',true);go('home')
 },'Восстановить')
}
async function act(action){
 const [a,k,l,z]=action.split(':'),d=by(db.debts,k),o=by(db.ops,k),acc=by(db.accounts,k);
 const ev=()=>events(db,l).find(b=>b.id===k);
 switch(a){
 case 'reorder':return orderHoldings(k);
 case 'holding':return holdingForm(db.holdings?.find(h=>h.id===k));
 case 'quotes':return refreshPortfolio(true);
 case 'pick':{const input=$('dialog [name=ticker]');input.value=k;input.oninput();return}
 case 'notifications':return showNotifications();
 case 'hideAlert':return hideAlert(o);
 case 'renew':return renew(o);
 case 'dismiss':return save(x=>{delete by(x.ops,k).remind});
 case 'rates':return rateForm(d);
 case 'dropRate':if(await save(x=>by(x.debts,k).rates.splice(+l,1)))detail(k);return;
 case 'close':return modal.close();
 case 'syncinfo':return Cloud.info();
 case 'sync':modal.close();await Cloud.sync();return Cloud.info();
 case 'usecloud':case 'uselocal':return Cloud.resolve(a==='usecloud');
 case 'signout':return Cloud.logout();
 case 'undo':if(undo){const v=undo;await save(x=>Object.assign(x,v),'Изменение отменено');undo=null;notify('Изменение отменено')}return;
 case 'hide':hidden=!hidden;try{localStorage.setItem('ya-hide-amounts',hidden?'1':'0')}catch{}break;
 case 'goto':return go(k);
 case 'tab':tab=k;break;
 case 'range':horizon=+k;break;
 case 'day':day=day===k?'':k||'';break;
 case 'prev':case 'next':period=month(shift(period+'-01',a==='prev'?-1:1));day='';break;
 case 'folder':opened=!opened;break;
 case 'debtstats':return go('stats','debts');
 case 'flows':return go('stats','flows');
 case 'jump':return document.getElementById(k)?.scrollIntoView({block:'start'});
 case 'account':return accountForm(acc);
 case 'goal':return accountForm(null,true);
 case 'interest':return recordInterest(acc);
 case 'accops':filters={account:k};return go('ops');
 case 'monthly':filters={kind:k,from:month()+'-01',until:today()};return go('ops');
 case 'moreops':pageSize+=50;$('#results').innerHTML=operationList();return;
 case 'filter':pageSize=50;filters.kind=k;filters.spending='';break;
 case 'filterForm':return show('Фильтры',select('Счёт','account',[['','Все счета'],...opts(db.accounts)],filters.account)+grid(dateField('От','from',filters.from,false),dateField('До','until',filters.until,false))+btn('clear','Сбросить','secondary'),f=>{if(f.from&&f.until&&f.from>f.until)throw Error('Проверьте даты');Object.assign(filters,f);modal.close();render()},'Применить');
 case 'clear':filters={};modal.close();break;
 case 'tx':return transaction(k);
 case 'add':return show('Добавить',Object.entries({in:'Доход',out:'Расход'}).map(([k,v])=>row('tx:'+k,k,v)).join('')+row('newdebt','debt','Долг, кредит или Кубышка')+row('goto:plan','plan','План и календарь')+row('account','wallet','Счёт')+row('goal','target','Накопительный счёт')+row('holding','reports','Добавить бумагу')+row('calc','calc','Калькулятор'));
 case 'commission':return commissionForm(d);
 case 'op':if(o.commission)return commissionForm(by(db.debts,o.debt),o);
 return o.debt?payment(by(db.debts,o.debt),o.kind,o):transaction(o.kind,o);
 case 'convert':return debtForm(null,o);
 case 'newdebt':return debtForm();
 case 'debt':return detail(k);
 case 'editdebt':return debtForm(d);
 case 'pay':case 'borrow':case 'adjust':return payment(d,a);
 case 'paymode':return payment(d,'pay',null,l==='link');
 case 'calc':return calculator(d);
 case 'newplan':return planForm();
 case 'payroll':return payroll();
 case 'reconcile':return show('Сверить остаток',line('Сейчас в приложении',money(balance(db,k)))+cash('Фактически на счёте','real',balance(db,k))+'<p class="hint">Разница изменит начальный остаток. Доходы и расходы сохранятся.</p>',f=>save(x=>{by(x.accounts,k).base+=read(f.real)-balance(db,k)}),'Сверить');
 case 'planKind':return planForm(null,k);
 case 'planedit':return planForm(by(db.plans,k));
 case 'event':case 'eventmode':return eventDetail(ev(),z);
 case 'record':return transaction(ev().kind,{},ev());
 case 'link':{
 const t=by(db.ops,z);
 return show('Связать с планом?',line(t.name,money(t.value))+line('Статья',ev().name)+'<p>Операция перейдёт в выбранную категорию. Баланс останется прежним.</p>',()=>save(x=>Object.assign(by(x.ops,z),{plan:k,period:l,cat:ev().cat})),'Связать')
 }
 case 'category':{
 const r=budget(db,period,k)[+l];
 return show(r.cat,line('План',money(r.plan))+line('Факт',money(r.actual))+events(db,period).filter(e=>e.cat===r.cat&&e.kind===k).map(e=>e.dated?eventRow(e):row('planedit:'+e.id,'edit',e.name,'План на месяц',money(e.value))).join('')+head('Операции')+opsList(db.ops.filter(o=>o.cat===r.cat&&month(o.date)===period&&amount(db,o,k))))
 }
 case 'delete':{
 const item=by(db[k],l);
 if(k==='accounts'&&(db.ops.some(o=>(o.account===l||o.to===l)&&(o.debt||o.since||o.kind==='move'))||db.plans.some(b=>b.reserveAccount===l)))throw Error('Счёт связан с долгом, итогом по карте, старым переводом или резервом. Сначала измените эти записи.');
 if(k==='accounts'&&!db.accounts.some(a=>a.id!==l&&!savings(a)))throw Error('Оставьте хотя бы один обычный счёт.');
 if(k==='debts'&&db.ops.some(o=>o.debt===l))throw Error('Есть связанные операции. Чтобы сохранить историю, погасите долг или уточните остаток.');
 return show('Удалить запись?',`<p>${esc(item.name)}</p><p class="hint">${k==='plans'?'Связанные операции сохранятся. Будет удалена вся серия.':k==='accounts'?'Записи доходов и расходов сохранятся без привязки к счёту.':item.since?'Разница между соседними итогами пересчитается.':item.debt?'Остаток долга пересчитается.':'Запись будет удалена.'}</p>`,()=>save(x=>{x[k]=x[k].filter(v=>v.id!==l);if(k==='accounts')for(const o of x.ops)if(o.account===l)o.account='';if(k==='ops')recount(x.ops);if(k==='holdings'){if(x.holdings.length)snapshot(x);else x.snapshots=[];}if(k==='plans')for(const o of x.ops)if(o.plan===l)o.plan=''},'Запись удалена'),'Удалить')
 }
 case 'demo':if(busy)return;demo=!demo;db=demo?sample():personal;undo=null;opened=false;$('#toast').innerHTML='';return go('home');
 case 'settings':return settings();
 case 'volume':await save(x=>{x.volume=+$('[name=volume]').value});return sound('in');
 case 'export':if(!demo)download('YA-'+today()+'.json',JSON.stringify(db,null,2),'application/json');return;
 case 'import':return $('#backup')?.click();
 case 'restore':if(!demo)confirmRestore(validate(Cloud.copy));return;
 case 'csv':if(!demo)csv();else notify('В демо выгрузка отключена');return;
 case 'report':if(demo)return notify('В демо выгрузка отключена');
 return download('YA-report-'+today()+'.json',JSON.stringify({date:today(),currency:'RUB',unit:'RUB',accounts:db.accounts.map(a=>({name:a.name,savings:savings(a),annualRate:a.apr||0,balance:balance(db,a.id)/100,reserved:reserved(db,a)/100})),debts:db.debts.map(d=>({name:d.name,type:debtType(d),direction:d.out?'Мне должны':'Я должен',principal:d.original/100,extra:(d.extra||0)/100,repayment:scheduleName(d),due:d.due||null,left:outstanding(db,d)/100})),months:[...new Set(db.ops.map(o=>month(o.date)))].sort().map(m=>({month:m,income:totals('in',m)/100,expenses:totals('out',m)/100})),operations:db.ops.map(o=>({name:o.name,date:o.date,time:o.clock,category:o.cat,kind:operationName(o),value:o.value/100,interest:paidFee(db,o)/100,separate:!!o.separate}))},null,2),'application/json');
 case 'print':return window.print();
 case 'install':if(installed){await installed.prompt();installed=null}return;
 }
 render()
}
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-a]');
 if(button&&Cloud.active){e.preventDefault();act(button.dataset.a).catch(error)}
 if(Cloud.active&&e.target===modal){
  const rect=modal.getBoundingClientRect();
  if(e.clientY<rect.top||e.clientY>rect.bottom||e.clientX<rect.left||e.clientX>rect.right)modal.close();
 }
});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installed=e});
async function start(){
 try{
 try{hidden=localStorage.getItem('ya-hide-amounts')==='1'}catch{}
 storage=await connect();
 await Cloud.init();
 if('serviceWorker'in navigator){
 navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>{offline=true}).catch(()=>{offline=false});
 }
 }catch(e){app.innerHTML=box('<h2>Не удалось открыть хранилище</h2><p class="hint">Откройте приложение в обычной вкладке и разрешите хранение данных. '+esc(e.message)+'</p>')}
}
start()


// Keep financial data out of the background view where the browser supports it.
function coverWhenInactive(){
 document.documentElement.classList.toggle('covered',document.hidden&&Cloud.active);
}
document.addEventListener('visibilitychange',coverWhenInactive);
window.addEventListener('pageshow',coverWhenInactive);
