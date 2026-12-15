const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=file=>fs.readFileSync(__dirname+'/../docs/'+file+'.js','utf8');
function app(){
 const node={innerHTML:'',querySelector:()=>null,querySelectorAll:()=>[],classList:{toggle(){}},setAttribute(){}};
 const ctx=vm.createContext({document:{querySelector:()=>node},node,Cloud:{active:true},structuredClone,crypto:require('node:crypto'),Flora:{img:()=>''}});
 const run=code=>vm.runInContext(code,ctx);
 run(source('ledger'));run(source('entries'));
 const code=source('app');
 run(code.slice(0,code.indexOf('function sample()')));
 run("db=empty();const pageSize=50,flower=Flora.img,btn=()=>'';function show(t,html){node.innerHTML=html} async function save(change){const x=structuredClone(db);change(x);validate(x);db=JSON.parse(JSON.stringify(x));renderAlerts()}");
 run(code.slice(code.indexOf('function operationList()'),code.indexOf('function operations()'))+';function opsList(rows){return rows.map(o=>o.name).join()}');
 run("db.ops=[{id:'one',date:today(),remind:today(),mode:'subscription',kind:'out',name:'Музыка',cat:'Подписка',fee:0,value:19900,account:''}];renderAlerts()");
 return {run,node};
}
test('Only a deliberate right swipe hides the current reminder without posting another expense',async()=>{
 const {run,node}=app();
 assert.match(node.innerHTML,/Музыка/);
 const card={style:{},dataset:{id:'one'},offsetWidth:300,classList:{add(){},remove(){}},setPointerCapture(){}};
 run('bindAlertSwipe')(card);
 for(const [x,y,type] of [[15,0,'pointerup'],[-125,0,'pointerup'],[130,180,'pointerup'],[140,0,'pointercancel'],[135,10,'pointerup']]){
  assert.match(node.innerHTML,/Музыка/);
  card.onpointerdown({isPrimary:true,button:0,clientX:0,clientY:0,pointerId:1});
  const event={clientX:x,clientY:y,type,pointerId:1};
  card.onpointermove(event);await card['on'+type](event);
 }
 assert.equal(node.innerHTML,'');
 assert.equal(run("db.ops.length"),1);
 assert.equal(run("amount(db,db.ops[0],'out')"),19900);
 run("showNotifications()");assert.match(node.innerHTML,/Скрыто с главной/);
 run("db.ops[0].hiddenReminder=shift(today(),-1);renderAlerts()");assert.match(node.innerHTML,/Музыка/);
 run("db.ops[0].remind=shift(today());renderAlerts()");assert.equal(node.innerHTML,'');
});
test('Expense filters support earlier records, totals, subscriptions and credit expenses',()=>{
 const {run}=app();
 run("db.ops.push(...[{name:'Телефон'},{since:today(),name:'Карта'},{name:'Банк',mode:'credit'}].map(o=>({...o,kind:'out',value:10000,date:today()})));filters={kind:'out'}");
 for(const [mode,label] of Object.entries({single:'Телефон',running:'Карта',subscription:'Музыка',credit:'Банк'})){
  assert.equal(run("filters.spending='"+mode+"';operationList()"),label);
 }
 assert.equal(run("filters.q='телефон';operationList()"),'');
});

test('Bell opens a top panel with one close action and restores the standard dialog afterwards',()=>{
 const {run,node}=app();
 const code=source('app');
 run("const resetSheet=()=>{},dialogFlower=new Map(),roundBtn=()=>'<button>×</button>';modal.showModal=()=>{modal.open=true}");
 run(code.slice(code.indexOf('function show('),code.indexOf('const field=')));
 run('showNotifications()');
 assert.match(node.innerHTML,/notification-panel/);
 assert.match(node.innerHTML,/data-a="close" autofocus>Закрыть/);
 assert.doesNotMatch(node.innerHTML,/<header>/);
 assert.match(node.innerHTML,/Музыка/);
 run("show('Операция','Тест')");
 assert.doesNotMatch(node.innerHTML,/notification-panel/);
 assert.match(node.innerHTML,/<header>/);
 run('db.ops=[];const blank=t=>t;showNotifications()');
 assert.match(node.innerHTML,/Новых напоминаний нет/);
 assert.match(node.innerHTML,/notification-close/);
});
