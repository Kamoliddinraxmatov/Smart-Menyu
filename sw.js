// Oddiy offline kesh: ilova fayllari internet sekin bo'lsa ham tez ochiladi
const CACHE = "menyu-v87";
// Rasmlar alohida keshda: ilova yangilanganda o'chmaydi, planshet ularni qayta yuklamaydi
const IMG = "menyu-img-v1";
const FILES = ["./", "index.html", "waiter.html", "kitchen.html", "admin.html", "css/base.css", "css/waiter.css", "css/kitchen.css", "css/admin.css", "css/home.css",
  "js/common.js", "js/sync.js", "js/defaults.js", "js/i18n.js", "js/waiter.js", "js/kitchen.js", "js/admin.js", "js/home.js", "js/license.js", "js/crypto.js", "js/owner-key.js", "js/plan.js", "js/winback.js", "js/translate.js", "js/boot.js", "js/update.js", "js/legacy/home.js", "js/legacy/waiter.js", "js/legacy/kitchen.js", "js/legacy/admin.js", "owner.html", "js/owner.js", "css/owner.css", "vendor/mqtt.min.js", "vendor/qrcode.js", "vendor/jsqr.js", "css/lux.css", "img/icon.svg", "img/logo-192.png", "img/logo-512.png", "img/cloche.png", "img/serve.png", "manifest.webmanifest"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== IMG).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
// Avval tarmoqdan, bo'lmasa keshdan (yangilanishlar darhol ko'rinadi)
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  // Rasmlar: avval planshet xotirasidan (bir zumda, to'liq sifatda), orqada jim tekshirib yangilab qo'yamiz.
  // Oldin har bir rasm har safar internetdan qayta so'ralardi va sekin internetda tepadan pastga asta chizilardi.
  if (/\/img\//.test(u.pathname) && /\.(jpe?g|png|webp|avif|gif|svg)$/i.test(u.pathname)) {
    e.respondWith(caches.open(IMG).then((c) => c.match(e.request).then((hit) => {
      const net = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; });
      if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
      return net;
    })));
    return;
  }
  // cache: "no-cache" — brauzerning 10 daqiqalik HTTP keshini chetlab o'tib, har safar serverdan tekshiradi
  e.respondWith(fetch(new Request(e.request.url, { cache: "no-cache", credentials: "same-origin" })).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
