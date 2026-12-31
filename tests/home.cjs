const assert=require('node:assert/strict');
module.exports=async({p,go,fill,synced,submit})=>{
 const save=async()=>{await submit();await p.locator('dialog').waitFor({state:'hidden'});await synced()};
 const totalsNow=()=>p.evaluate(()=>[totals('in'),totals('out'),db.ops.length]);
 const before=await totalsNow();
 assert.equal(await p.locator('#quick').count(),0);
 assert.deepEqual(await p.locator('main h2').allTextContents(),['Последние операции','Заметки','Потоки денег','Обычные счета','Накопительные счета']);
 assert.deepEqual(await p.evaluate(()=>recentOperations(['11:00','16:00','09:00','13:00'].map(clock=>({date:today(),clock}))).map(o=>o.clock)),['16:00','13:00','11:00']);
 for(let i=1;i<=4;i++){
  await go('noteNew');await fill('title','Запись '+i);await fill('body','# Траты\n**−1200** <script>');await save();
 }
 const notes=p.locator('.note-list .row');
 assert.equal(await notes.count(),3);
 assert.match(await notes.first().innerText(),/Запись 4/);
 await go('hide');assert.doesNotMatch(await p.locator('.note-list').innerText(),/1200|Запись/);await go('hide');
 await go('goto:notes');assert.equal(await notes.count(),4);
 await notes.last().click();
 assert.equal(await p.locator('article h1').innerText(),'Траты');
 assert.equal(await p.locator('article strong').innerText(),'−1200');
 assert.equal(await p.locator('article script').count(),0);
 await p.locator('[data-a^="noteEdit:"]').click();await fill('title','Исправлено');await save();
 assert.match(await notes.first().innerText(),/Исправлено/);
 await notes.first().click();
 const download=p.waitForEvent('download');await p.locator('[data-a^="noteDownload:"]').click();
 const path=await (await download).path();await go('close');
 const picker=p.waitForEvent('filechooser');await go('noteImport');
 await (await picker).setFiles({name:'copy.md',mimeType:'text/markdown',buffer:require('node:fs').readFileSync(path)});
 await p.waitForSelector('#noteBody');assert.equal(await p.inputValue('#noteBody'),'# Траты\n**−1200** <script>');await go('close');
 await notes.first().click();await p.locator('[data-a^="noteDelete:"]').click();await save();
 assert.equal(await notes.count(),3);
 await go('goto:home');assert.deepEqual(await totalsNow(),before);
 if(process.env.SCREENSHOTS)await p.screenshot({path:'work/notes-home.png',fullPage:true});
 console.log('PASS home layout, latest operations, notes, Markdown round trip, privacy and totals');
};
