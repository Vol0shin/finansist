const prefix='finansist-ya-',cacheName=prefix+'5.4.0';
const files=['./','./flora.js','./bloom.css','./lotus.webp','./pair.webp','./duet.webp','./flowers.html','./flowers.zip','./guide.css','./guide.js','./index.html','./ledger.js','./market.js','./entries.js','./home.js','./notes.js','./notes.css','./app.js','./session.js','./cloud.js','./auth.css','./main.css','./icon.svg','./192.png','./512.png','./maskable.png','./apple-touch-icon.png','./app.webmanifest'];
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(files.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==cacheName).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return;
 e.respondWith(caches.open(cacheName).then(async c=>await c.match(e.request,{ignoreSearch:true})||fetch(e.request)));
});
