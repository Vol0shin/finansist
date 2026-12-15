const fs=require('node:fs');
const market=fs.readFileSync(__dirname+'/../docs/market.js','utf8');
const source=market.slice(market.indexOf('function applyBoardOrder('),market.indexOf('function snapshot('));
function testOrder(applyBoardOrder,orderHoldings,ui){
 const verify=(ok,msg)=>{if(!ok)throw Error(msg)};
 const list=ui.list,db=ui.db;
 const keys=()=>db.holdings.map(h=>h.id).join('');
 orderHoldings('TQBR');
 const event=(type,el,y)=>list['on'+type]({type,target:{closest:s=>s==='[data-grip]'?true:el},clientY:y,isPrimary:true,pointerId:1,button:0,preventDefault(){}});
 const last=list.children[2];
 event('pointerdown',last,150);event('pointermove',last,12);
 verify(list.children[0]===last&&keys()==='AXBC','Preview');
 event('pointercancel',last,12);
 verify(list.children[2]===last,'Cancel');
 event('pointerdown',last,150);event('pointermove',last,12);event('pointerup',last,12);
 db.holdings[3].price=4000;
 ui.submit();
 verify(keys()==='CXAB'&&db.holdings[0].price===4000,'Move and preserve latest quotes');
 verify(JSON.parse(JSON.stringify(db)).holdings[0].id==='C','Restore');
 let rejected=false;
 try{applyBoardOrder(db.holdings,'TQBR',['A','A','C'])}catch{rejected=true}
 verify(rejected,'Reject duplicate identifiers');
}
function fixture(){
 const ui={db:{holdings:['A','X','B','C'].map(id=>({id,name:id,ticker:id,board:id==='X'?'TQOB':'TQBR'}))}};
 const list=ui.list={children:[],setPointerCapture(){},insertBefore(el,before){
  if(el===before)return;
  this.children.splice(this.children.indexOf(el),1);
  this.children.splice(before?this.children.indexOf(before):this.children.length,0,el);
 }};
 for(const key of ['A','B','C'])list.children.push({dataset:{key},style:{},classList:{add(){},remove(){}},querySelector:()=>({}),offsetHeight:60,
  get nextElementSibling(){return list.children[list.children.indexOf(this)+1]||null},
  getBoundingClientRect(){return {top:list.children.indexOf(this)*60,height:60}}
 });
 return {ui,db:ui.db,boards:{TQBR:'Акции'},esc:s=>s,icon:()=>'',show:(t,h,f)=>{ui.submit=f},save:fn=>fn(ui.db),$:()=>list,requestAnimationFrame:()=>1,cancelAnimationFrame:()=>{}};
}
const env=fixture();
const api=new Function(...Object.keys(env),source+';return [applyBoardOrder,orderHoldings]')(...Object.values(env));
testOrder(...api,env.ui);
