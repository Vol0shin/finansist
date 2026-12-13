
'use strict';
const groups=[
 ['Главная и операции','home','add','list','in','out','move'],
 ['Счета и накопления','wallet','reserve','target'],
 ['Долги и кредиты','debt','loan','kubyshka','pay','calc'],
 ['Планирование','plan','budget','forecast','payin'],
 ['Аналитика и данные','stats','flows','reports','sync','login']
];
function card(key){
 const [label,name,meaning]=Flora.entries[key];
 return `<article class="specimen" id="flower-${key}">
 <div class="topline">${Flora.img(key,62)}<a href="${Flora.url(key)}" download="${key}.svg" aria-label="Скачать SVG · ${name}">SVG ↓</a></div>
 <h4>${label}</h4><strong>${name}</strong><p>${meaning}</p></article>`;
}
document.querySelector('#catalog').innerHTML=groups.map(([group,...keys])=>`<h3>${group}</h3><div class="collection">${keys.map(card).join('')}</div>`).join('');
document.querySelector('#sample').innerHTML=`<section class="hero">
<div class="monthly-flows">${[['in','98 500'],['out','37 170']].map(([key,value])=>`<div class="monthly-flow"><div class="sub flex">${Flora.img(key,20)} ${Flora.entries[key][0]} за месяц</div><b>${value} ₽</b></div>`).join('')}<div class="monthly-flow"><div class="sub flex">${Flora.img('reports',20)} Стоимость портфеля</div><b>61 950 ₽</b></div></div>
<div class="grid balance-totals"><div class="balance-total"><div class="sub">Обычные счета</div><b>67 590 ₽</b></div><div class="balance-total"><div class="sub">Накопления</div><b>150 000 ₽</b></div></div>
</section>
<div class="actions">${[['in','Доход'],['out','Расход'],['debt','Долг'],['reports','Бумага']].map(([key,label])=>`<a href="#flower-${key}" class="action action-${key}">${Flora.img(key,44)}${label}</a>`).join('')}</div>`;
document.querySelector('#palette').innerHTML=[['Фон','0B0A0E'],['Карточка','19171E'],['Красный','FF3858'],['Фиолетовый','A677FF'],['Светлый','FAF8FF']].map(([name,value])=>`<div><div class="ink" style="background:#${value}"></div>${name}<small>#${value}</small></div>`).join('');

