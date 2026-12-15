function timeInput(o={}){
 return field('Время','clock',o.clock??(o.id?'':new Date().toTimeString().slice(0,5)),'time');
}
const spendingTypes=[['single','Разовая покупка'],['running','Итог по карте'],['subscription','Подписка'],['credit','Оплата кредитов']];
function spendingType(o){
 if(o.kind==='pay')return 'credit';
 if(o.since)return 'running';
 if(o.mode==='subscription'||o.remind)return 'subscription';
 return o.mode==='credit'?'credit':'single';
}
function runningForm(o={}){
 const start=o.since||month()+'-01';
 show('Итог по карте',(!o.id?select('Вид расхода','spending',spendingTypes,'running'):'')+
 cash('Потрачено всего за период','value',o.total)+select('Карта или счёт','account',db.accounts.filter(a=>!savings(a)||a.id===o.account).map(a=>[a.id,a.name]),o.account||db.ops.find(t=>t.since)?.account)+
 grid(dateField('С начала периода','since',start,true,today()),dateField('По дату','date',o.date||today(),true,today()))+
 timeInput(o)+'<div class="debt-preview" id="difference"></div><small>Остаток счёта не изменится. Указывайте итог с той же начальной даты. Исключите покупки, подписки и платежи по кредитам, записанные отдельно. Для нового периода измените начальную дату.</small>'+
 '<details><summary>Дополнительные данные</summary>'+catInput('out',o.cat||'Расход с кредитки')+field('Заметка','name',o.name)+'</details>'+removeBtn('ops',o.id),
 async f=>{
  const item=entry(f);
  await save(x=>{put(x.ops,item);recount(x.ops)});
 },'Сохранить','out');
 const form=$('dialog form');
 if(!o.id)form.elements.spending.onchange=e=>transaction('out',{},null,{mode:e.target.value});
 function entry(f){
  if(f.since>f.date)throw Error('Проверьте начало периода');
  return {id:o.id||id(),account:f.account,kind:'out',date:f.date,clock:f.clock,since:f.since,total:pos(f.value),cat:f.cat.trim(),name:f.name.trim()||f.cat.trim(),fee:0};
 }
 function preview(){
  const f=Object.fromEntries(new FormData(form)),target=$('#difference');
  const prev=db.ops.reduce((v,t)=>t.id!==o.id&&t.account===f.account&&t.since===f.since&&t.date<=f.date?Math.max(v,t.total):v,0);
  target.innerHTML=line('Уже учтено',money(prev));
  if(!f.value)return;
  try{
   const item=entry(f),ops=db.ops.filter(t=>t.since&&(t.id===o.id||t.account===f.account&&t.since===f.since||t.account===o.account&&t.since===o.since)).map(t=>({...t})),before=sum(ops,t=>t.value);put(ops,item);recount(ops);
   target.innerHTML+=line('Расход за интервал',money(item.value),'good')+line('Изменение расходов',money(sum(ops,t=>t.value)-before));
  }catch(e){target.innerHTML+='<small>'+esc(e.message)+'</small>'}
 }
 form.oninput=preview;preview();
}
function dueAlerts(){
 const now=today();
 return db.ops.filter(o=>o.remind&&o.remind<=now).sort((a,b)=>b.remind.localeCompare(a.remind));
}
function alertCard(o,home){
 const dateLabel=o.remind===today()?'Сегодня':fmt(o.remind);
 const hiddenOnHome=o.hiddenReminder===o.remind;
 return '<article class="notice'+(hiddenOnHome?' muted-notice':'')+'" data-id="'+esc(o.id)+'">'+
  '<div class="notice-icon">'+flower('plan',34)+'</div><div class="grow">'+
  '<div class="notice-heading"><b>Оплата подписки</b><small>'+dateLabel+'</small></div>'+
  '<div class="sub">'+esc(o.name)+' · '+money(o.value)+'</div></div>'+
  '<div class="notice-actions">'+btn('renew:'+o.id,'К оплате ›','notice-link')+
  (home?btn('hideAlert:'+o.id,'Скрыть','notice-hide','Скрыть с главной'):hiddenOnHome?'<small>Скрыто с главной</small>':'')+'</div></article>';
}
function showNotifications(){
 const due=dueAlerts();
 show('Уведомления',due.length?'<div class="inbox">'+due.map(o=>alertCard(o,false)).join('')+'</div>':blank('Новых напоминаний нет'),null,undefined,null,'top');
}
function renderAlerts(){
 const node=$('#alerts'),bell=$('[data-a="notifications"]');
 if(!node||!bell||!Cloud.active)return;
 const visible=dueAlerts().filter(o=>o.hiddenReminder!==o.remind);
 bell.classList.toggle('has-alert',visible.length>0);
 bell.setAttribute('aria-label',visible.length?'Уведомления · '+visible.length:'Уведомления');
 if(page!=='home'||node.querySelector('.dragging'))return;
 const html=visible.map(o=>alertCard(o,true)).join('');
 if(node.innerHTML===html)return;
 node.innerHTML=html;
 node.querySelectorAll('.notice').forEach(bindAlertSwipe);
}
async function hideAlert(o){
 if(!o?.remind||o.hiddenReminder===o.remind)return;
 return save(x=>{by(x.ops,o.id).hiddenReminder=o.remind},'Осталось в уведомлениях');
}
function bindAlertSwipe(card){
 let start,blockClick=false;
 card.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0)return;
  blockClick=false;
  start={x:e.clientX,y:e.clientY,id:e.pointerId};
 };
 card.onpointermove=e=>{
  if(!start||start.id!==e.pointerId)return;
  const dx=e.clientX-start.x,dy=Math.abs(e.clientY-start.y);
  if(!blockClick){
   if(Math.max(Math.abs(dx),dy)<8)return;
   if(dx<=dy){start=null;return}
   blockClick=true;card.setPointerCapture(e.pointerId);card.classList.add('dragging');
  }
  card.style.transform='translateX('+Math.max(0,dx)+'px)';
 };
 card.onclick=e=>{if(blockClick&&e.detail){e.stopPropagation();e.preventDefault()}};
 card.onpointercancel=card.onlostpointercapture=card.onpointerup=async e=>{
  if(!start||start.id!==e.pointerId)return;
  const dx=e.clientX-start.x,dy=Math.abs(e.clientY-start.y);
  start=null;
  card.classList.remove('dragging');
  card.style.transform='';
  if(e.type!=='pointerup'||!blockClick||dx<Math.min(96,card.offsetWidth*.28)||dx<dy*1.3)return;
  const o=by(db.ops,card.dataset.id);
  if(!o)return;
  card.classList.add('leaving');
  try{if(!await hideAlert(o))card.classList.remove('leaving')}
  catch(err){card.classList.remove('leaving');error(err)}
 };
}
function renew(o){
 show('Оплата подписки',line(o.name,money(o.value))+cash('Сумма','value',o.value)+select('Счёт для группировки','account',flowOptions(),o.account)+
 grid(dateField('Дата оплаты','date',today(),true,today()),timeInput())+dateField('Напомнить снова','remind',shift(today()),false)+
 btn('dismiss:'+o.id,'Отключить напоминание','secondary'),f=>{
 if(f.remind&&f.remind<=f.date)throw Error('Выберите дату после оплаты');
 return save(x=>{delete by(x.ops,o.id).remind;put(x.ops,{...o,hiddenReminder:undefined,id:id(),date:f.date,clock:f.clock,value:pos(f.value),account:f.account,remind:f.remind,plan:'',period:''})});
 },'Записать оплату','plan');
}
function rateForm(d){
 const list=d.rates||[];
 show('Ставка по датам',line('Начальная ставка',d.rate+'%')+list.map((r,i)=>row('dropRate:'+d.id+':'+i,'close',fmt(r.date),'Удалить изменение',r.rate+'%')).join('')+
 dateField('Действует с','date',today())+field('Новая ставка, % годовых','rate','','number','required min="0" max="999" step="0.001"')+
 '<p class="hint">Ставка действует с указанной даты. Новая запись на ту же дату заменит старую. Платёж остаётся прежним, меняются проценты и срок. Проведённые операции сохраняются.</p>',
 async f=>{
 if(f.date<d.start)throw Error('Ставка не может измениться до выдачи кредита');
 if(await save(x=>{by(x.debts,d.id).rates=[...list.filter(r=>r.date!==f.date),{date:f.date,rate:+f.rate}].sort((a,b)=>a.date.localeCompare(b.date))}))detail(d.id);
 },'Сохранить ставку','loan');
}
