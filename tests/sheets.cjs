const assert=require('node:assert/strict');
module.exports=async({p,go,fill})=>{
 const cd=await p.context().newCDPSession(p);
 const dialog=p.locator('dialog');
 const swipe=async(dy,dyStart=32,dx=0,cancel=false)=>{
  await dialog.evaluate(async el=>Promise.all(el.getAnimations().map(a=>a.finished.catch(()=>{}))));
  const rect=await dialog.boundingBox();
  const x=rect.x+rect.width*.36,y=rect.y+dyStart;
  const send=(type,k)=>cd.send('Input.dispatchTouchEvent',{type,touchPoints:k==null?[]:[{x:x+k*dx,y:y+k*dy}]});
  await send('touchStart',0);
  for(let i=1;i<=6;i++)await send('touchMove',i/6);
  await send(cancel?'touchCancel':'touchEnd');
  await p.waitForTimeout(260);
 };
 const open=async()=>assert.equal(await dialog.isVisible(),true);
 const closed=async()=>assert.equal(await dialog.isVisible(),false);
 const size=await p.evaluate(()=>db.ops.length);
 await go('tx:in');await fill('value','123');await swipe(23);await open();
 assert.equal(await dialog.locator('[name=value]').inputValue(),'123');
 await swipe(120,32,0,true);await open();await swipe(150);await closed();
 await go('tx:out');await swipe(12,40,120);await open();
 await swipe(145,102);await closed();
 await go('add');await swipe(135);await closed();
 await go('newdebt');await p.locator('dialog [name=type]').selectOption('loan');
 await swipe(-175,270);await open();
 assert(await dialog.evaluate(el=>el.scrollTop>0));
 await swipe(130,100);await open();
 await dialog.evaluate(el=>el.scrollTop=0);await swipe(160);await closed();
 await p.emulateMedia({reducedMotion:'reduce'});await go('holding');await swipe(140);await closed();
 await p.emulateMedia({reducedMotion:'no-preference'});
 await p.setViewportSize({width:820,height:900});await go('tx:in');await swipe(170);await open();await go('close');
 await p.setViewportSize({width:375,height:812});
 assert.equal(await p.evaluate(()=>db.ops.length),size);await cd.detach();
 console.log('PASS swipe, short and cancelled drags, horizontal gesture, scroll, reduced motion and desktop');
};

