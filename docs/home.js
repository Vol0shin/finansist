'use strict';
// A stable top three in a single pass. Equal timestamps keep insertion order.
function recentOperations(ops){
 const recent=[];
 for(const op of ops){
  if(op.separate)continue;
  const i=recent.findIndex(other=>newest(op,other)<0);
  if(i<0){if(recent.length<3)recent.push(op)}
  else{recent.splice(i,0,op);if(recent.length>3)recent.pop()}
 }
 return recent;
}
function homeDebts(){
 let count=0,total=0;
 for(const d of db.debts){
  if(d.out)continue;
  const left=outstanding(db,d);
  if(left>0)count++;
  total+=left;
 }
 return btn('folder',`<span class="bouquet">${flower('debt',45)}${flower('loan',42)}</span><span class="grow"><b>Мои долги</b><small>${count?'Активных · '+count:'Долги, кредиты и Кубышка'}</small></span><b class="end">${money(total)}</b>${icon(opened?'down':'next',17)}`,'tile debt-folder')+
 (opened?box(db.debts.map(debtRow).join('')+btn('newdebt','+ Добавить долг','secondary')+btn('debtstats','Статистика долгов','text wide')):'');
}
function homeOperations(){
 const recent=recentOperations(db.ops);
 return '<section id="recentOps">'+head('Последние операции','goto:ops','Все')+
  (recent.length?opsList(recent):box(row('tx:out','list','Добавить операцию','Доход или расход')+(!demo?row('demo','stats','Посмотреть пример','Демо с вымышленными данными'):''),'tight'))+'</section>';
}
function homeAccounts(){
 return '<div class="cols home-accounts">'+
 '<div id="ordinary">'+head('Обычные счета','account')+box(db.accounts.filter(a=>!savings(a)).map(accountRow).join(''),'tight')+
 '<small>Остатки меняются вручную. Доходы и расходы считаются отдельно.</small></div><div id="savings">'+savingsList()+'</div></div>';
}
function home(){
 const actions=[['in','Доход','tx:in'],['out','Расход','tx:out'],['debt','Долг','newdebt'],['reports','Бумага','holding']];
 return `<div class="cols"><div><section class="hero">
 <div class="monthly-flows">${['in','out'].map(k=>btn('monthly:'+k,metric(`<span class="flex">${flower(k,20)} ${k==='in'?'Доходы':'Расходы'} за месяц</span>`,money(totals(k))),'monthly-flow')).join('')}${portfolioMetric()}</div>
 </section><div class="actions">${actions.map(([k,t,action])=>btn(action,flower(k,44)+t,'action action-'+k,k==='reports'?'Добавить бумагу':t)).join('')}</div>`+
 homeDebts()+'</div><div>'+homeOperations()+homeNotes()+'</div></div>'+
 head('Потоки денег','flows','Подробнее')+box(sankey(month(),true))+homeAccounts();
}
