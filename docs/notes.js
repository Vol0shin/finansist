'use strict';

// Keep the original text. Only generate markup for headings and bold text.
function noteMarkdown(text){
 const result=[];
 for(const line of text.split(/\r?\n/)){
  const heading=/^(#{1,6})[ \t]+/.exec(line);
  const value=heading?line.slice(heading[0].length):line;
  const html=esc(value).replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>');
  const tag=heading?'h'+heading[1].length:'div';
  result.push('<'+tag+'>'+(html||'<br>')+'</'+tag+'>');
 }
 return result.join('');
}

function noteFromText(name,text){
 if(!/\.(md|txt)$/i.test(name))throw Error('Выберите файл .md или .txt');
 const source=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
 if(source.includes('\0'))throw Error('Выберите текстовый файл в кодировке UTF-8');
 const heading=/^#[ \t]+([^\n]+)(?:\n\n?|$)/.exec(source);
 const title=(heading?.[1]||name.replace(/\.[^.]+$/,'')).trim();
 const body=heading?source.slice(heading[0].length):source;
 if(title.length>120||body.length>50000)throw Error('Максимум 120 символов в заголовке и 50 000 в тексте.');
 return {title,body};
}

function noteRows(limit){
 const notes=[...(db.notes||[])].sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,limit);
 if(!notes.length)return row('noteNew','file','Создать заметку','Без изменения сумм');
 return notes.map(n=>{
  const title=hidden?'Заметка':n.title;
  const preview=hidden?'Текст скрыт':n.body.slice(0,160).replace(/^#{1,6}\s+/,'').replaceAll('**','').trim();
  return row('noteView:'+n.id,'file',title,preview||new Date(n.updatedAt).toLocaleDateString('ru-RU'));
 }).join('');
}
function homeNotes(){
 return '<div class="head"><h2 class="grow">Заметки</h2>'+btn('goto:notes','Все','notes-all','Все заметки')+
  btn('noteNew',icon('plus',18),'mini-add','Создать заметку')+'</div>'+box(noteRows(3),'tight note-list');
}
function notesPage(){
 return '<div class="between notes-tools">'+btn('goto:home',icon('back',16)+'Главная','text')+
  btn('noteImport',icon('file',16)+'Загрузить файл','text')+'</div>'+
  btn('noteNew',icon('plus',18)+'Создать заметку','primary notes-create')+
  (db.notes?.length?box(noteRows(),'tight note-list'):blank('Создайте первую заметку или загрузите файл .md или .txt'));
}
function viewNote(note){
 const stamp=new Date(note.updatedAt).toLocaleString('ru-RU',{dateStyle:'long',timeStyle:'short'});
 show(note.title,'<small>'+esc(stamp)+'</small><article class="note-text">'+noteMarkdown(note.body)+'</article>'+
  btn('noteEdit:'+note.id,'Редактировать','primary')+
  grid(btn('noteDownload:'+note.id,'Скачать .md','secondary'),btn('noteDelete:'+note.id,'Удалить','danger')),null,null,'reports');
}
function editNote(note={}){
 if(!note.id&&db.notes?.length>=500)throw Error('В списке уже 500 заметок. Удалите ненужную перед добавлением.');
 show(note.id?'Изменить заметку':'Новая заметка',
  field('Заголовок','title',note.title,'text','required placeholder="Например, ремонт"')+
  '<div class="between"><label for="noteBody">Текст</label><div class="note-format">'+
  '<button type="button" data-mark="heading" aria-label="Заголовок">#</button>'+
  '<button type="button" data-mark="bold" aria-label="Жирный текст"><b>Ж</b></button></div></div>'+
  '<textarea id="noteBody" name="body" maxlength="50000" rows="8" placeholder="−1 200 ₽ на материалы"></textarea>'+
  '<small># Заголовок · **жирный текст**</small>',
  f=>{
   const title=f.title.trim();
   if(!title)throw Error('Введите заголовок заметки.');
   if(/[\0\uD800-\uDFFF]/u.test(title+f.body))throw Error('Проверьте текст. В нём есть повреждённые символы.');
   return save(x=>put(x.notes??=[],{id:note.id||id(),title,body:f.body,updatedAt:Date.now()}),'Заметка сохранена');
  },'Сохранить','reports');
 const area=$('#noteBody');
 area.value=note.body||'';
 inside.querySelector('.note-format').onclick=e=>{
  const mark=e.target.closest('[data-mark]')?.dataset.mark;
  if(!mark)return;
  const {selectionStart:start,selectionEnd:end,value}=area;
  const heading=mark==='heading';
  const a=heading?value.slice(0,start).lastIndexOf('\n')+1:start;
  const text=heading?'# ':'**'+value.slice(start,end)+'**';
  const b=heading?a:end;
  if(value.length+text.length-(b-a)>area.maxLength)return error(Error('Достигнут предел длины заметки.'));
  area.setRangeText(text,a,b);
  area.focus();
  area.setSelectionRange(start+2,end+2);
 };
}
function importNote(){
 const input=document.createElement('input');
 input.type='file';input.accept='.md,.txt';
 input.onchange=async()=>{
  const file=input.files[0],source=db;
  if(!file)return;
  try{
   if(file.size>210000)throw Error('Файл слишком большой. В заметке может быть до 50 000 символов.');
   const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
   if(Cloud.active&&source===db&&page==='notes'&&!modal.open)editNote(noteFromText(file.name,text));
  }catch(e){error(e instanceof TypeError?Error('Выберите текстовый файл UTF-8.'):e)}
 };
 input.click();
}
async function noteAction(a,k){
 if(a==='noteNew')return editNote();
 if(a==='noteImport')return importNote();
 const note=by(db.notes||[],k);
 if(!note)throw Error('Заметка не найдена.');
 switch(a){
  case 'noteView':return viewNote(note);
  case 'noteEdit':return editNote(note);
  case 'noteDelete':return show('Удалить заметку?', '<p class="note-confirm">'+esc(note.title)+'</p>'+
   btn('noteView:'+k,'Отмена','secondary'),()=>save(x=>{x.notes=x.notes.filter(n=>n.id!==k)},'Заметка удалена'),'Удалить');
  case 'noteDownload':return download(note.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'-')+'.md','# '+note.title+'\n\n'+note.body,'text/markdown;charset=utf-8');
 }
}
