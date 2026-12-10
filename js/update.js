// Avtomatik yangilanish (oddiy JavaScript ES5 — eski WebView ham tushunadi). boot.js ilova ochilgach yuklaydi.
//
// 1) Veb qism (menyu ekranlari, dizayn, funksiyalar): har 5 daqiqada version.json tekshiriladi. Saytda yangi
//    versiya bo'lsa, planshet 2 daqiqa hech kim tegmay turganda sahifani o'zi qayta yuklaydi. Savat va
//    buyurtmalar saqlanadi. Internet bo'lmasa eski (keshdagi) versiya ishlayveradi.
// 2) APK (faqat native qism o'zgarganda): jimgina yuklab olinadi, imzosi tekshiriladi va planshet 3 daqiqa
//    bo'sh turganda o'rnatiladi. Android 12+ da hech narsa bosilmaydi; eski Android'da "Yangilash" oynasi chiqadi.
(function () {
  if (window.__menyuUpdate || window.MENYU_DEMO) return;
  window.__menyuUpdate = true;

  var C = window.Capacitor;
  var U = C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.Updater;

  // ---- Planshet bo'sh turibdimi (oxirgi tegilgan vaqt)
  var lastAct = Date.now();
  function act() { lastAct = Date.now(); }
  var evs = ["pointerdown", "touchstart", "mousedown", "keydown", "wheel", "scroll"];
  for (var k = 0; k < evs.length; k++) {
    try { window.addEventListener(evs[k], act, { capture: true, passive: true }); } catch (e) { window.addEventListener(evs[k], act, true); }
  }
  function idle(ms) {
    var a = document.activeElement;
    if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA") && Date.now() - lastAct < 10 * 60e3) return false;
    return Date.now() - lastAct >= ms;
  }
  function online() { return navigator.onLine !== false; }

  // ---- Oyna (faqat kerak bo'lganda)
  var box = null;
  var st = document.createElement("style");
  st.textContent =
    "#upd{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:2147482000;width:calc(100% - 32px);max-width:460px;box-sizing:border-box;" +
    "background:#1A1613;color:#F5EFE6;border:1px solid #D6B370;border-radius:18px;padding:16px;font:16px/1.4 system-ui,Roboto,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.6)}" +
    "#upd b{display:block;font-size:18px;margin:0 0 4px;color:#D6B370}" +
    "#upd p{margin:0 0 12px;color:#C9BFB3}" +
    "#upd .u-row{display:flex;gap:10px}" +
    "#upd button{flex:1;padding:14px;border:0;border-radius:12px;font:700 17px system-ui,sans-serif;background:#D6B370;color:#1A140C}" +
    "#upd button.g{flex:0 0 auto;background:transparent;color:#D6B370;border:2px solid #D6B370}" +
    "#upd .u-bar{height:8px;border-radius:4px;background:rgba(214,179,112,.2);overflow:hidden;margin:4px 0 0}" +
    "#upd .u-bar i{display:block;height:100%;width:0;background:#D6B370}";
  document.head.appendChild(st);
  function show(html) {
    if (!box) { box = document.createElement("div"); box.id = "upd"; document.body.appendChild(box); }
    box.innerHTML = html;
  }
  function hide() { if (box && box.parentNode) box.parentNode.removeChild(box); box = null; }
  function on(id, fn) { var el = document.getElementById(id); if (el) el.onclick = fn; }
  function getN(key) { try { return +localStorage.getItem(key) || 0; } catch (e) { return 0; } }
  function setN(key, v) { try { localStorage.setItem(key, String(v)); } catch (e) {} }

  // ---- Versiya yozuvi (bosh sahifa va boshqaruvda, pastki o'ng burchakda): qaysi ilova va sayt versiyasi turgani ko'rinadi
  var appVer = !U ? (C && C.isNativePlatform && C.isNativePlatform() ? "eski 1.0 (o'zi yangilanmaydi)" : "brauzer") : "…", siteVer = "…";
  var page = (location.pathname.split("/").pop() || "index.html").replace(".html", "");
  var label = null;
  function drawVer() {
    if (page !== "index" && page !== "admin") return;
    if (!label) {
      label = document.createElement("div");
      label.style.cssText = "position:fixed;right:8px;bottom:4px;z-index:2147481000;font:11px/1.3 system-ui,sans-serif;color:#A69C91;opacity:.55;pointer-events:none";
      document.body.appendChild(label);
    }
    label.textContent = "Ilova: " + appVer + " · Sayt: " + siteVer;
  }
  setTimeout(drawVer, 500);
  if (U) {
    var setApp = function (n, auto) { appVer = n > 1 ? "1.0." + n + (auto ? " (avto)" : "") : "1.0"; drawVer(); };
    var oldVer = function () { U.check().then(function (r) { setApp(r.current, false); }, function () { appVer = "?"; drawVer(); }); };
    try {
      if (typeof U.info === "function") U.info().then(function (i) { if (i && "silent" in i) setApp(i.current, true); else oldVer(); }, oldVer);
      else oldVer();
    } catch (e) { oldVer(); }
  }

  // ================= 1) Veb qism =================
  var webBase = null, webNew = false;
  // Internetsiz ochilgan bo'lsa, sahifa keshdan (eski bo'lishi mumkin) — internet qaytgach bir marta yangilab olamiz
  var startedOffline = !online();
  function webCheck() {
    if (!online() || !window.fetch) return;
    fetch("version.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.v) return;
      if (webBase === null) { webBase = j.v; siteVer = j.v.slice(0, 7); drawVer(); if (startedOffline) webNew = true; }
      else if (j.v !== webBase) webNew = true;
    }, function () {});
  }
  function webTick() {
    if (webNew && !busy && online() && idle(2 * 60e3)) {
      webNew = false;
      try { if (navigator.serviceWorker) navigator.serviceWorker.getRegistration().then(function (r) { if (r) r.update(); }); } catch (e) {}
      setTimeout(function () { location.reload(); }, 1500);
    }
  }
  setTimeout(webCheck, 3000);
  setInterval(webCheck, 5 * 60e3);
  setInterval(webTick, 20e3);
  window.addEventListener("online", function () { setTimeout(webCheck, 5000); if (U && nCheck) setTimeout(nCheck, 8000); });

  // ================= 2) APK =================
  var busy = false, nCheck = null;
  if (!U) return;

  try {
    U.addListener("progress", function (d) {
      var p = document.getElementById("u-p"), i = document.getElementById("u-i");
      if (p) p.textContent = d.percent + "%";
      if (i) i.style.width = d.percent + "%";
    });
  } catch (e) {}

  // Eski APK'da "info" yo'q: undefined yoki "not implemented" xatosi qaytadi
  try {
    if (typeof U.info === "function") U.info().then(function (i) { if (i && "silent" in i) auto(i); else oldApk(); }, oldApk);
    else oldApk();
  } catch (e) { oldApk(); }

  // ---- Yangi APK (avtomatik)
  function auto(inf) {
    var upd = null, ready = false, downloading = false;
    var SKIP = "menyu.updSetupLater";

    // Bir martalik sozlash: "noma'lum ilovalarni o'rnatish" va (Android 10+) "boshqa ilovalar ustidan ko'rsatish"
    function setup() {
      if (Date.now() < getN(SKIP)) return;
      U.info().then(function (i) {
        inf = i;
        if (!i.owner && !i.canInstall) {
          show('<b>Avtomatik yangilanishni yoqing (1-qadam)</b><p>Bir marta: ochilgan oynada "Smart Menyu" uchun <b style="display:inline;font-size:16px">Ruxsat berish</b> ni yoqing, keyin orqaga qayting.</p>' +
            '<div class="u-row"><button id="u-go">Sozlash</button><button class="g" id="u-later">Keyinroq</button></div>');
          on("u-go", function () { U.openSetting({ what: "install" }); });
        } else if (!i.canReopen) {
          show('<b>Avtomatik yangilanishni yoqing (2-qadam)</b><p>Bir marta: ochilgan oynada "Smart Menyu" uchun <b style="display:inline;font-size:16px">Boshqa ilovalar ustidan ko\'rsatish</b> ni yoqing. Shunda yangilangach ilova o\'zi qayta ochiladi.</p>' +
            '<div class="u-row"><button id="u-go">Sozlash</button><button class="g" id="u-later">Keyinroq</button></div>');
          on("u-go", function () { U.openSetting({ what: "overlay" }); });
        } else if (i.pauseIfUnused) {
          show('<b>Avtomatik yangilanishni yoqing (3-qadam)</b><p>Bir marta: ochilgan oynada <b style="display:inline;font-size:16px">"Ishlatilmasa to\'xtatish"</b> (Приостановить работу, если не используется) ni <b style="display:inline;font-size:16px">o\'chiring</b>. Aks holda Android ruxsatlarni olib qo\'yadi va oshxona signali to\'xtaydi.</p>' +
            '<div class="u-row"><button id="u-go">Sozlash</button><button class="g" id="u-later">Keyinroq</button></div>');
          on("u-go", function () { U.openSetting({ what: "unused" }); });
        } else {
          if (box && /u-later/.test(box.innerHTML)) hide();
          return;
        }
        on("u-later", function () { setN(SKIP, Date.now() + 24 * 3600e3); hide(); });
      }, function () {});
    }
    document.addEventListener("visibilitychange", function () { if (!document.hidden) setTimeout(setup, 800); });
    setTimeout(setup, 4000);

    nCheck = function () {
      if (downloading || ready || !online()) return;
      U.check().then(function (r) {
        if (!r || !r.update) return;
        upd = r; downloading = true;
        U.download({ tag: r.tag, sha256: r.sha256 || "" }).then(function () { downloading = false; ready = true; }, function () { downloading = false; });
      }, function () {});
    };
    setTimeout(nCheck, 15000);
    setInterval(nCheck, 3 * 3600e3);

    // Yuklab olingan bo'lsa, planshet 3 daqiqa bo'sh turganda o'rnatamiz (ilova ~10 soniya yopilib, o'zi qayta ochiladi)
    var tries = 0;
    setInterval(function () {
      if (!ready || busy || !idle(3 * 60e3)) return;
      if (tries >= 3 && Date.now() - lastTry < 6 * 3600e3) return;
      busy = true; tries++; lastTry = Date.now();
      show('<b>Smart Menyu yangilanmoqda…</b><p>Bir daqiqa kuting, ilova o\'zi qayta ochiladi. Buyurtmalar saqlanadi.</p>');
      U.install().then(function (res) {
        if (res && res.needPermission) { busy = false; hide(); setN(SKIP, 0); setup(); return; }
        if (res && !res.silent) {
          show('<b>Yangi versiya tayyor</b><p>Ochilgan oynada "Yangilash" (yoki "O\'rnatish") ni bosing.</p><div class="u-row"><button class="g" id="u-x">Yopish</button></div>');
          on("u-x", hide);
        }
        // Jimgina o'rnatilsa ilova yopilib qayta ochiladi. Yopilmasa (xato), keyinroq qayta urinamiz.
        setTimeout(function () { busy = false; hide(); }, 90e3);
      }, function () { busy = false; hide(); ready = false; });
    }, 30e3);
    var lastTry = 0;
  }

  // ---- Eski APK (yangi avtomatik qism yo'q): bir marta qo'lda yangilash kerak, keyin hammasi o'zi bo'ladi
  function oldApk() {
    var info = null, LATER = "menyu.updateLater";
    function offer() {
      show('<b>Yangi versiya bor</b><p>Bir marta yangilang: shundan keyin Smart Menyu o\'zi avtomatik yangilanadi. Ma\'lumotlar o\'chmaydi.</p>' +
        '<div class="u-row"><button id="u-go">Yangilash</button><button class="g" id="u-later">Keyinroq</button></div>');
      on("u-go", install);
      on("u-later", function () { setN(LATER, Date.now() + 6 * 3600e3); hide(); });
    }
    function install() {
      if (busy) return;
      busy = true;
      show('<b>Yuklanmoqda…</b><p id="u-p">0%</p><div class="u-bar"><i id="u-i"></i></div>');
      U.install({ tag: info.tag }).then(function (r) {
        busy = false;
        if (r && r.needPermission) {
          show('<b>Bir marta ruxsat bering</b><p>Ochilgan oynada "Smart Menyu" uchun ruxsatni yoqing, keyin orqaga qaytib "Yangilash" ni bosing.</p><div class="u-row"><button id="u-go">Yangilash</button></div>');
          on("u-go", install);
          return;
        }
        show('<b>O\'rnatish oynasi ochildi</b><p>Unda "Yangilash" (yoki "O\'rnatish") ni bosing.</p><div class="u-row"><button id="u-go">Qayta ochish</button><button class="g" id="u-x">Yopish</button></div>');
        on("u-go", install);
        on("u-x", hide);
      }, function () {
        busy = false;
        show('<b>Yuklab bo\'lmadi</b><p>Internetni tekshirib, qayta urinib ko\'ring.</p><div class="u-row"><button id="u-go">Qayta urinish</button><button class="g" id="u-x">Yopish</button></div>');
        on("u-go", install);
        on("u-x", hide);
      });
    }
    nCheck = function () {
      if (busy || box || Date.now() < getN(LATER)) return;
      U.check().then(function (r) { if (r && r.update) { info = r; offer(); } }, function () {});
    };
    setTimeout(nCheck, 8000);
    setInterval(nCheck, 3 * 3600e3);
  }
})();
