'use strict';
const boards={TQBR:'Акции',TQOB:'ОФЗ',TQCB:'Корпоративные облигации'};
const favorites={TQBR:'LKOH:ЛУКОЙЛ,SBER:Сбербанк,SBERP:Сбербанк-п,GAZP:Газпром,ROSN:Роснефть,YDEX:Яндекс,T:Т-Технологии,GMKN:Норникель,NVTK:НОВАТЭК,PLZL:Полюс,MTSS:МТС,VTBR:ВТБ,MOEX:Мосбиржа,TATN:Татнефть,CHMF:Северсталь,ALRS:АЛРОСА,MGNT:Магнит,SNGS:Сургутнефтегаз,X5:Х5',TQOB:'SU26238RMFS4:ОФЗ 26238,SU26240RMFS0:ОФЗ 26240,SU26243RMFS4:ОФЗ 26243,SU26244RMFS2:ОФЗ 26244,SU26245RMFS9:ОФЗ 26245,SU26246RMFS7:ОФЗ 26246,SU26247RMFS5:ОФЗ 26247,SU26248RMFS3:ОФЗ 26248',TQCB:''};
const seligdar={
 "RU000A1062M5": "GOLD01",
 "RU000A106XD7": "GOLD02",
 "RU000A108RQ7": "GOLD03",
 "RU000A10ABK5": "SILV01",
 "RU000A10B1X2": "001P-02",
 "RU000A10B933": "001P-03",
 "RU000A10C5L7": "001P-04",
 "RU000A10D3S6": "001P-06",
 "RU000A10DTF1": "001P-08",
 "RU000A10EC22": "001P-10",
 "RU000A10EXW6": "001P-11",
 "RU000A10C5K9": "001P-05",
 "RU000A10D3X6": "001P-07",
 "RU000A10DTA2": "001P-09"
};
const bondName=(ticker,name)=>seligdar[ticker]?'Селигдар · '+seligdar[ticker]:name;
const normalizeBond=s=>s.toUpperCase().replaceAll('Р','P').replace(/[^A-ZА-ЯЁ0-9]/g,'');
const catalog={},loading={},lastAttempt={};
for(const [board,str] of Object.entries(favorites)){
 catalog[board]=new Map(str.split(',').filter(Boolean).map(pair=>{const [ticker,name]=pair.split(':');return [ticker,{ticker,name,board}]}));
}
for(const ticker of Object.keys(seligdar))catalog.TQCB.set(ticker,{ticker,board:'TQCB',name:bondName(ticker)});
function unpack(table){
 return table.data.map(row=>Object.fromEntries(table.columns.map((k,i)=>[k,row[i]])));
}
function parseBoard(board,json){
 const data=new Map(unpack(json.marketdata).map(m=>[m.SECID,m])),list=[];
 for(const s of unpack(json.securities)){
  if(!/^[A-Z0-9_-]{1,24}$/.test(s.SECID))continue;
  const bond=board!=='TQBR',m=data.get(s.SECID),prev=!(m?.LAST>0);
  if(bond&&(!['SUR','RUB'].includes(s.FACEUNIT)||!(s.FACEVALUE>0)))continue;
  const raw=prev?s.PREVPRICE:m.LAST;
  const price=raw>0&&(!bond||s.ACCRUEDINT!=null)?round(bond?raw*s.FACEVALUE+100*s.ACCRUEDINT:raw*100):0;
  const time=m?.UPDATETIME||m?.SYSTIME||'';
  list.push({ticker:s.SECID,board,name:bondName(s.SECID,s.SHORTNAME||s.SECID),short:s.SHORTNAME,price,stamp:prev?'Пред. торги · '+(s.PREVDATE||''):'Биржа · '+time,at:Date.now()});
 }
 if(!list.length)throw Error('Нет данных');
 return list;
}
async function heldBonds(items){
 const ids=items.map(h=>h.ticker);
 for(let i=0;i<ids.length;i+=40){
  const codes=ids.slice(i,i+40).join(',');
  const json=await Cloud.market('TQCB',{ids:codes});
  if(json.empty)throw Error('Нет котировок');
  for(const q of parseBoard('TQCB',json))catalog.TQCB.set(q.ticker,q);
 }
}
async function loadBoard(board,force=false){
 if(loading[board])return loading[board];
 if(!force&&Date.now()-(lastAttempt[board]||0)<300000)return;
 lastAttempt[board]=Date.now();
 loading[board]=(async()=>{
  const market=board==='TQBR'?'shares':'bonds';
  const url='https://iss.moex.com/iss/engines/stock/markets/'+market+'/boards/'+board+'/securities.json?iss.meta=off&iss.only=securities,marketdata&securities.columns=SECID,SHORTNAME,PREVPRICE,PREVDATE,FACEVALUE,FACEUNIT,ACCRUEDINT&marketdata.columns=SECID,LAST,SYSTIME,UPDATETIME';
  let list;
  try{
   if(demo||!Cloud.active)throw Error('Демо');
   list=parseBoard(board,await Cloud.market(board));
  }catch{
   const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)});
   if(!response.ok)throw Error('Биржа недоступна');
   list=parseBoard(board,await response.json());
  }
  for(const q of list)catalog[board].set(q.ticker,q);
 })().catch(e=>{lastAttempt[board]=0;throw e}).finally(()=>delete loading[board]);
 return loading[board];
}
function quote(h){
 const q=catalog[h.board].get(h.ticker);
 return q?.price&&q.at>=(h.at||0)?q:h;
}
const worth=h=>h.qty*quote(h).price;
const fresh=h=>quote(h).price&&Date.now()-quote(h).at<300000;
let updating=false;
function portfolioSummary(list=db.holdings||[]){
 const priced=list.filter(h=>quote(h).price),full=list.length&&priced.length===list.length;
 return {list,priced,full,total:sum(priced,worth)};
}
function portfolioMetric(){
 return btn('goto:portfolio',portfolioContent(db.holdings||[]),'monthly-flow portfolio-value');
}
function portfolioContent(list){
 const {priced,full,total}=portfolioSummary(list);
 const value=full||!list.length?money(total):'—';
 const note=hidden||!list.length?'':!full?'Есть цены для '+priced.length+' из '+list.length:
  !list.every(fresh)?'По сохранённым ценам':'';
 return metric('<span class="flex">'+flower('reports',20)+' Стоимость портфеля</span>',value)+
  (note?'<small class="sub">'+note+'</small>':'');
}
function portfolio(){
 const {list,priced,full,total}=portfolioSummary();
 const basis=sum(list,h=>h.qty*(h.cost||0)),diff=total-basis;
 const history=(db.snapshots||[]).slice(-90);
 const pnl=full&&list.every(h=>h.cost);
 return '<div class="portfolio-grid"><div><section class="hero"><div class="sub">'+(full?'Стоимость портфеля':list.length?'Оценено позиций · '+priced.length+' из '+list.length:'Стоимость портфеля')+'</div><div class="big">'+(priced.length?money(total):'—')+'</div>'+
 (pnl?grid(metric('Вложено',money(basis)),metric('Изменение',money(diff)+(hidden?'':' · '+(100*diff/basis).toFixed(1)+'%'),diff<0?'red':'good')):'')+'</section>'+
 btn('holding','Добавить бумагу','primary')+
 (list.length?btn('quotes',updating?'Получаю цены…':'Обновить котировки','secondary'):'')+
 '<p class="hint">Мосбиржа · данные с задержкой. Обновление каждые 5 минут на главной и в портфеле. Облигации учитываются с НКД.</p>'+
 (list.some(h=>!fresh(h))?'<p class="hint">Часть котировок недоступна. Сохранённые цены отмечены в списке.</p>':'')+
 '</div><div class="portfolio-chart">'+head('Динамика портфеля')+box((history.length>1?chart(history,true):blank(history.length?'Первая оценка сохранена. График появится со второй даты.':'Для графика нужны котировки всех бумаг.'))+
 '<small>До 90 последних дней наблюдений. Пополнения и изменения количества влияют на стоимость.</small>'+
 (history.length?'<details><summary>Оценки по дням</summary>'+history.slice().reverse().map(p=>line(fmt(p.date),money(p.v))).join('')+'</details>':''))+
 '</div><div class="positions">'+head('Мои бумаги','holding')+(list.length?Object.keys(boards).map(b=>{
  const items=list.filter(h=>h.board===b);
  return items.length?box('<div class="board-title"><h3>'+boards[b]+'</h3>'+(items.length>1?btn('reorder:'+b,'Изменить порядок','text'):'')+'</div>'+items.map(h=>{
   const q=quote(h);
   return row('holding:'+h.id,b==='TQBR'?'in':'reserve',h.name,(hidden?'••':h.qty)+' шт. × '+(q.price?money(q.price):'—'),q.price?money(worth(h)):'—')+'<small>'+esc(h.ticker+' · '+(q.price?(fresh(h)?'':'Сохранено · ')+q.stamp:'Нет цены'))+'</small>';
  }).join('')):'';
 }).join(''):box(blank('Добавьте акцию или облигацию. Например, ЛУКОЙЛ · LKOH.')))+'</div></div>';
}
// Preserve the other boards' slots and use the latest quote objects on save.
function applyBoardOrder(list,board,ids){
 const group=list.filter(h=>h.board===board);
 const byId=new Map(group.map(h=>[h.id,h]));
 if(ids.length!==group.length||new Set(ids).size!==ids.length||ids.some(id=>!byId.has(id)))
  throw Error('Список бумаг изменился. Откройте порядок заново.');
 let i=0;
 return list.map(h=>h.board===board?byId.get(ids[i++]):h);
}
function orderHoldings(board){
 const group=db.holdings.filter(h=>h.board===board);
 const markup=group.map(h=>`<div class="order-item" data-key="${esc(h.id)}">
  <span data-grip aria-hidden="true"><svg width="20" height="24" fill="currentColor">${[5,12,19].map(y=>'<circle cx="6" cy="'+y+'" r="1.7"/><circle cx="14" cy="'+y+'" r="1.7"/>').join('')}</svg></span>
  <div class="grow"><b>${esc(h.name)}</b><small>${esc(h.ticker)}</small></div>
  <button type="button" data-step="-1" aria-label="${esc(h.name)} выше">${icon('down',18)}</button>
  <button type="button" data-step="1" aria-label="${esc(h.name)} ниже">${icon('down',18)}</button>
 </div>`).join('');
 show('Порядок бумаг','<p class="hint">'+boards[board]+' · Перетяните строку за точки или нажмите стрелку.</p><div id="orderList">'+markup+'</div>',()=>{
  if(drag)return;
  const ids=rows().map(el=>el.dataset.key);
  if(ids.every((id,i)=>group[i].id===id))return modal.close();
  return save(x=>{x.holdings=applyBoardOrder(x.holdings,board,ids)},'Порядок сохранён');
 },'Сохранить порядок');
 const list=$('#orderList'),rows=()=>Array.from(list.children);
 let drag=null,frame=0;
 function limits(){
  rows().forEach((el,i)=>{
   el.querySelector('[data-step="-1"]').disabled=i===0;
   el.querySelector('[data-step="1"]').disabled=i===group.length-1;
  });
 }
 limits();
 list.onclick=e=>{
  const button=e.target.closest('[data-step]');
  if(!button||drag)return;
  const el=button.closest('.order-item'),step=Number(button.dataset.step);
  const target=rows()[rows().indexOf(el)+step];
  if(!target)return;
  if(step<0)target.before(el);else target.after(el);
  limits();
  (button.disabled?el.querySelector('[data-step]:not(:disabled)'):button).focus({preventScroll:true});
  el.scrollIntoView({block:'nearest'});
 };
 function position(){
  const {el,y,offset}=drag,center=y-offset+el.offsetHeight/2;
  const others=rows().filter(r=>r!==el);
  const before=others.find(r=>{const box=r.getBoundingClientRect();return center<box.top+box.height/2});
  if(el.nextElementSibling!==(before||null))list.insertBefore(el,before||null);
  el.style.transform='';
  el.style.transform='translateY('+(y-offset-el.getBoundingClientRect().top)+'px)';
 }
 function scroll(){
  if(!drag||!list.isConnected||!modal.open)return;
  const rect=modal.getBoundingClientRect(),top=inside.querySelector('header').getBoundingClientRect().bottom;
  const speed=Math.max(-12,Math.min(12,Math.min(0,drag.y-top-38)+Math.max(0,drag.y-rect.bottom+48)));
  if(speed){modal.scrollTop+=speed;position()}
  frame=requestAnimationFrame(scroll);
 }
 list.onpointerdown=e=>{
  if(drag||!e.isPrimary||e.button!==0||!e.target.closest('[data-grip]'))return;
  e.preventDefault();
  const el=e.target.closest('.order-item');
  list.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,el,y:e.clientY,offset:e.clientY-el.getBoundingClientRect().top,next:el.nextElementSibling};
  el.classList.add('lifted');
  frame=requestAnimationFrame(scroll);
 };
 list.onpointermove=e=>{
  if(drag?.id!==e.pointerId)return;
  drag.y=e.clientY;position();
 };
 list.onpointerup=list.onpointercancel=list.onlostpointercapture=e=>{
  if(drag?.id!==e.pointerId)return;
  cancelAnimationFrame(frame);
  const {el,next}=drag;
  if(e.type!=='pointerup')list.insertBefore(el,next);
  el.style.transform='';el.classList.remove('lifted');drag=null;limits();
 };
}
function snapshot(x){
 if(!x.holdings?.length||!x.holdings.every(fresh))return;
 for(const h of x.holdings){
  const q=quote(h);Object.assign(h,{price:q.price,stamp:q.stamp,at:q.at});
 }
 x.snapshots=[...(x.snapshots||[]).filter(p=>p.date!==today()),{date:today(),v:sum(x.holdings,worth)}].slice(-366);
}
async function refreshPortfolio(force=false){
 if(updating||!Cloud.active||!['home','portfolio'].includes(page)||document.hidden||modal.open)return;
 const original=db,list=db.holdings||[];
 if(!list.length||!force&&list.every(h=>fresh(h)&&h.price===quote(h).price)&&db.snapshots?.at(-1)?.date===today())return;
 if(page==='home'&&list.every(fresh))return;
 updating=true;if(page==='portfolio')render();
 try{
  const results=await Promise.allSettled([...new Set(list.map(h=>h.board))].map(b=>b==='TQCB'&&!demo?heldBonds(list.filter(h=>h.board===b)):loadBoard(b,force)));
  if(db!==original||!Cloud.active||modal.open||page!=='portfolio')return;
  if(results.some(r=>r.status==='rejected')){
   const missing=[...new Set(list.map(h=>h.board))].filter((b,i)=>results[i].status==='rejected');
   notify('Нет свежих цен · '+missing.map(b=>boards[b]).join(', '));
   return;
  }
  if(list.every(fresh)&&(list.some(h=>quote(h).price!==h.price||quote(h).stamp!==h.stamp)||db.snapshots?.at(-1)?.date!==today())){
   await save(snapshot,'Котировки обновлены');
  }else if(force)notify(list.every(fresh)?'Цены проверены':'Не все цены доступны');
 }catch(e){error(e)}finally{updating=false;if(page==='portfolio'&&Cloud.active)render();
  else if(page==='home'&&Cloud.active){
   const card=document.querySelector('.portfolio-value');
   if(card)card.innerHTML=portfolioContent(db.holdings||[]);
  }
 }
}
function holdingForm(h){
 show(h?'Изменить позицию':'Добавить в портфель',select('Вид бумаги','board',Object.entries(boards),h?.board)+
 field('Название, тикер или ISIN','ticker',h?.ticker,'text','required placeholder="Например, ЛУКОЙЛ" autocomplete="off"')+
 '<div id="seclist" class="seclist"></div><div id="quoteHint" class="hint"></div>'+
 field('Количество, шт.','qty',h?.qty,'number','min="1" max="100000000" required')+
 cash('Средняя цена покупки за штуку','cost',h?.cost||null,false)+
 '<p class="hint">Цена покупки необязательна. Для облигаций укажите сумму с НКД в рублях. Счета и расходы не изменятся.</p>'+removeBtn('holdings',h?.id),
 async f=>{
  const q=find(f.board,f.ticker);
  if(!q)throw Error('Выберите бумагу из списка. Если она не найдена, дождитесь загрузки биржи.');
  if(db.holdings?.some(x=>x.ticker===q.ticker&&x.id!==h?.id))throw Error('Бумага уже есть. Измените количество в её карточке.');
  const item={id:h?.id||id(),name:q.name,board:q.board,ticker:q.ticker,qty:+f.qty,cost:f.cost?pos(f.cost):0};
  const source=quote(h?.ticker===q.ticker?h:item);
  if(source.price)Object.assign(item,{price:source.price,stamp:source.stamp,at:source.at});
  await save(x=>{if(h)put(x.holdings,item);else (x.holdings??=[]).push(item);snapshot(x)});
  refreshPortfolio();
 },'Сохранить','in');
 const el=$('dialog form').elements;
 let timer,version=0,remote=[],status='';
 function search(){
  clearTimeout(timer);
  const token=++version,s=el.ticker.value.trim();
  remote=[];status='';
  if(el.board.value==='TQCB'&&!demo&&s.length>=2&&s.length<=64&&!catalog.TQCB.get(s.toUpperCase())?.price){
   status='Ищу на Мосбирже…';
   timer=setTimeout(async()=>{
    if(!el.ticker.isConnected||token!==version)return;
    try{
     const code=s.toUpperCase();
     const filter=/^[A-Z0-9]{12}$/.test(code)?{ids:code}:{q:s};
     const data=await Cloud.market('TQCB',filter);
     if(!el.ticker.isConnected||version!==token)return;
     status='';
     if(!data.empty){
      if(data.securities.data.every(row=>!['SUR','RUB'].includes(row[data.securities.columns.indexOf('FACEUNIT')])))status='Выпуск не в рублях';
      else remote=parseBoard('TQCB',data);
      for(const q of remote)catalog.TQCB.set(q.ticker,q);
     }
    }catch{if(token!==version)return;status='Поиск на бирже недоступен. Попробуйте ещё раз.'}
    results();
   },400);
  }
  results();
 }
 function find(b,s){
  const v=s.trim().toUpperCase();
  return catalog[b].get(v)||[...catalog[b].values()].find(q=>q.name.toUpperCase()===v)||(h?.board===b&&h.ticker===v?h:null);
 }
 function results(){
  if(!el.board.isConnected)return;
  const b=el.board.value,s=el.ticker.value.trim().toUpperCase(),q=find(b,s);
  const needle=normalizeBond(s);
  const matches=[...catalog[b].values()].filter(t=>[t.ticker,t.name,t.short||'',seligdar[t.ticker]?'SELIGDAR':''].some(v=>normalizeBond(v).includes(needle)));
  const items=q?[q]:[...new Map([...remote,...matches].map(t=>[t.ticker,t])).values()].slice(0,60);
  $('#seclist').innerHTML=items.map(t=>btn('pick:'+t.ticker,esc(t.name)+' <small>'+esc(t.ticker)+'</small>')).join('');
  $('#quoteHint').textContent=q?.price?money(q.price)+' · '+q.stamp:status||(loading[b]?'Загрузка с биржи…':items.length?'Выберите выпуск из списка. Если цены нет, она появится после обновления.':b==='TQCB'?'Нет рублёвых выпусков на TQCB. Попробуйте ISIN или название эмитента.':'Нет совпадений или биржа недоступна.');
 }
 function open(){
  el.ticker.placeholder=el.board.value==='TQCB'?'Селигдар или RU000A108RQ7':'Например, ЛУКОЙЛ';
  loadBoard(el.board.value).catch(()=>{}).finally(results);search();
 }
 el.board.onchange=()=>{el.ticker.value='';open()};el.ticker.oninput=search;open();
}
setInterval(()=>{if(Cloud.active&&!modal.open&&!document.hidden){refreshPortfolio();renderAlerts()}},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Cloud.active){refreshPortfolio();renderAlerts()}});

