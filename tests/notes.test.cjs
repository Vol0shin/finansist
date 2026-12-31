const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const code=fs.readFileSync(__dirname+'/../docs/notes.js','utf8');
function fixture(){
 const env=vm.createContext({
  db:{notes:[]},hidden:false,
  esc:s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),
  row:(a,k,t,s)=>t+'|'+s+';',by:(list,id)=>list.find(n=>n.id===id)
 });
 vm.runInContext(code,env);
 return env;
}
test('Markdown headings and bold text cannot inject HTML',()=>{
 const app=fixture();
 const html=app.noteMarkdown('# **План**\n\n## На дом\n<img onerror=alert(1)> **1200**');
 assert.match(html,/<h1><strong>План<\/strong><\/h1>/);
 assert.match(html,/<h2>На дом<\/h2>/);
 assert.match(html,/&lt;img/);
 assert.doesNotMatch(html,/<img/);
});
test('Latest three notes, full list and privacy mode',()=>{
 const app=fixture();
 app.db.notes=[1,4,2,3].map(n=>({title:'Чек'+n,body:'1200',updatedAt:n}));
 assert.equal(app.noteRows(3),'Чек4|1200;Чек3|1200;Чек2|1200;');
 assert.match(app.noteRows(),/Чек1/);
 app.hidden=true;
 assert.doesNotMatch(app.noteRows(3),/Чек|1200/);
});
test('Markdown round trip and bounded text import',async()=>{
 const app=fixture();
 const note={id:'a',title:'Дом',body:'\n**1200**\n# Бюджет\n'};
 app.db.notes=[note];
 app.download=(name,text)=>app.noteFromText(name,text);
 const imported=await app.noteAction('noteDownload',note.id);
 assert.equal(imported.title,note.title);
 assert.equal(imported.body,note.body);
 assert.equal(app.noteFromText('Карта.txt','1200').title,'Карта');
 assert.equal(app.noteFromText('Дом.md','\uFEFF# Тест\r\n\r\nТекст').body,'Текст');
 assert.throws(()=>app.noteFromText('x.txt','а'.repeat(50001)));
 assert.throws(()=>app.noteFromText('x.htm','Hello'));
 assert.throws(()=>app.noteFromText('x.txt','\0'));
});
