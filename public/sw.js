const version='dompetku-shell-561',assets=['/','/app.js','/icon192.png','/icon512.png','/manifest.webmanifest'];
self.addEventListener('install',e=>e.waitUntil(caches.open(version).then(c=>c.addAll(assets)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('dompetku-shell-')&&k!==version)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(u.origin!==location.origin||e.request.method!=='GET'||!assets.includes(u.pathname)||u.search)return;
 e.respondWith((async()=>{try{const r=await fetch(e.request);if(r.ok&&!r.redirected){const c=await caches.open(version);await c.put(e.request,r.clone()).catch(()=>{})}return r}catch{return await (await caches.open(version)).match(e.request)||Response.error()}})())
});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.openWindow('/'))})
