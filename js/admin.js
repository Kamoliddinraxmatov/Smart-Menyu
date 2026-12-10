// Admin panel: restoran brendi, menyu, ofitsiantlar, stollar va hisobot
import { createStore, newId } from "./sync.js";
import { activate, restaurantKey, brokerUrl, brokerOpts, V2 } from "./license.js";
import { newEphemeral, wrapFor, fingerprint } from "./crypto.js";
import {
  getRid, saveFile, esc, money, fullName, initials, clock, orderTotal, applyBrand, logoHtml, brandHero, BRAND_FONTS, itemVisual,
  toast, modal, confirmBox, connBadge, fileToDataUrl, cropImage, link, registerSW,
  ADMIN_PASS_RULE, adminPassOk
} from "./common.js";
import { itemTr, catTr } from "./i18n.js";
import { fixUz, translate } from "./translate.js";
import { has, currentPlan, planOf, needPlan, FEATURES } from "./plan.js";
import { createWinback, WB_DEFAULTS, fmtDay, fmtPhone } from "./winback.js";

const ACT = await activate();
const rid = ACT.rid;
const store = createStore(rid, ACT);
const S = store.state;
const app = document.getElementById("app");
const wb = createWinback(store, ACT);

const ui = { tab: new URLSearchParams(location.search).has("owner") ? "brand" : "menu", unlocked: sessionStorage.getItem(`menyu.admin.${rid}`) === "1", catFilter: "all" };
const cfg = () => S.config;
const cur = () => cfg().restaurant.currency || "so'm";
// Restoran tarifi (egasi imzolagan ruxsatnomadan). Egasi o'zgartirsa, "menyu-lic" hodisasi keladi va oyna qayta chiziladi.
const plan = () => currentPlan(ACT.watcher?.lic || ACT.lic, ACT.demo);
const can = (f) => has(f, plan());

// O'zgarishlar navbati: 0,4 soniyada bir marta saqlanadi. Shu orada boshqa qurilmadan yangi sozlama
// kelsa ham, bizning o'zgarishlarimiz o'sha yangisining ustiga qo'llanadi (hech narsa yo'qolmaydi).
let saveTimer = null;
const pendingFns = [];
let pendingMsg = "Saqlandi";
function save(_c, msg = "Saqlandi") {
  pendingMsg = msg;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!S.configLoaded) return;
    const c = structuredClone(S.config);
    for (const fn of pendingFns.splice(0)) fn(c);
    store.saveConfig(c);
    toast(`✓ ${pendingMsg}`, { kind: "ok", timeout: 1500 });
  }, 400);
}

function mutate(fn, msg) {
  if (!S.configLoaded) { toast("Ma'lumotlar hali yuklanmadi. Internetni tekshiring.", { kind: "error" }); return; }
  const c = structuredClone(cfg());
  fn(c);
  S.config = c;            // darhol ko'rsatish uchun
  pendingFns.push(fn);
  save(c, msg);
}

// "Restoran" (nom, logo, rang, PIN) bo'limi faqat egasi uchun: admin.html?owner=1 bilan ochiladi
const OWNER = new URLSearchParams(location.search).has("owner");
const TABS = [
  ...(OWNER ? [["brand", "🎨", "Restoran"]] : []),
  ["menu", "📋", "Menyu"],
  ["waiters", "🧑‍💼", "Ofitsiantlar"],
  ["tables", "🪑", "Stollar"],
  ["report", "📊", "Hisobot"],
  ["winback", "🎁", "Qayta sotuv", "winback"],
  ["devices", "📱", "Qurilmalar"]
];

const STARTED = Date.now();
let loadTimer = null;

function render() {
  applyBrand(cfg().restaurant);
  document.title = `${cfg().restaurant.name} · Admin`;
  // Restoran sozlamalari serverdan kelmaguncha boshqaruvni ochmaymiz (aks holda namoyish menyusi ustiga yozilib ketishi mumkin)
  if (!S.configLoaded) {
    // Serverga ulangan, lekin ma'lumot 12 soniyada kelmadi: cheksiz kutib qolmasin, sababini va chiqish yo'lini ko'rsatamiz
    const long = S.online && Date.now() - STARTED > 12000;
    app.innerHTML = `<div class="adm-loading">${backLink()}<div class="lic-ico ${long ? "" : "lic-spin"}">${long ? "⚠️" : "⏳"}</div><h2>${long ? "Restoran ma'lumotlari serverdan kelmadi" : "Restoran ma'lumotlari yuklanmoqda..."}</h2><p>${!S.online ? "Internet yo'q. Planshet internetga ulanishi bilan davom etadi." : long ? "Internetni tekshirib, qayta urinib ko'ring. Takrorlansa, Smart Menyu egasiga murojaat qiling." : "Bir oz kuting."}</p>${long ? `<button class="btn btn-primary" id="admRetry">Qayta urinish</button>` : ""}</div>`;
    app.querySelector("#admRetry")?.addEventListener("click", () => location.reload());
    if (!long && !loadTimer) loadTimer = setTimeout(() => { loadTimer = null; render(); }, 12500);
    return;
  }
  if (!ACT.demo) {
    // Haqiqiy restoran: boshqaruv doim parol bilan. Birinchi kirishda parol o'rnatiladi.
    if (!cfg().adminPin) return renderSetPin();
    if (cfg().adminLock) return renderBlocked();
  }
  if (cfg().adminPin && !ui.unlocked) return renderLock();
  const r = cfg().restaurant;
  app.innerHTML = `
  <div class="admin">
    <aside class="side">
      <div class="side-brand">${logoHtml(r)}<div><b>${esc(r.name)}</b><small>Admin panel · ${esc(planOf(plan()).name)}</small></div></div>
      <a class="side-back" href="${link("index.html", rid)}">← Orqaga</a>
      <nav>${TABS.map(([id, ic, name, f]) => `<button class="${ui.tab === id ? "on" : ""} ${f && !can(f) ? "locked" : ""}" data-tab="${id}"><span>${ic}</span>${name}${f && !can(f) ? ` <i class="lock-ic">🔒</i>` : ""}</button>`).join("")}</nav>
      <div class="side-foot">${connBadge(S.online)}<a href="${link("index.html", rid)}">← Bosh sahifa</a></div>
    </aside>
    <main class="content" id="content"></main>
  </div>`;
  app.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { ui.tab = b.dataset.tab; render(); window.scrollTo(0, 0); }));
  const c = app.querySelector("#content");
  ({ brand: tabBrand, menu: tabMenu, waiters: tabWaiters, tables: tabTables, report: tabReport, winback: tabWinback, devices: tabDevices })[ui.tab](c);
}

const MAX_TRIES = 5;
// Noto'g'ri urinishlar shu planshetda sanaladi. Egasi parolni o'zgartirsa yoki blokdan chiqarsa, hisob yangidan boshlanadi.
const triesKey = () => `menyu.adminTries.${rid}.${cfg().adminGen || 0}.${cfg().adminPin}`;
const getTries = () => { try { return Number(localStorage.getItem(triesKey()) || 0); } catch { return 0; } };
const setTries = (n) => { try { n ? localStorage.setItem(triesKey(), String(n)) : localStorage.removeItem(triesKey()); } catch {} };
const ownerPhone = () => (ACT.watcher?.lic || ACT.lic)?.phone || "";
const backLink = () => `<a class="lock-back" href="${link("index.html", rid)}">← Orqaga</a>`;
function unlock() { ui.unlocked = true; try { sessionStorage.setItem(`menyu.admin.${rid}`, "1"); } catch {} render(); }

// Parol katagi + 👁 tugmasi: bosilsa ✓ bo'lib, yozilayotgan parol ko'rinadi
const EYE = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>`;
const TICK = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
const pwField = (id, ph) => `<div class="pw-wrap"><input type="password" maxlength="30" autocapitalize="off" autocorrect="off" spellcheck="false" id="${id}" placeholder="${ph}" autocomplete="new-password"><button type="button" class="pw-eye" data-eye="${id}" aria-label="Parolni ko'rsatish">${EYE}</button></div>`;
function bindEyes() {
  let show = false;
  app.querySelectorAll("[data-eye]").forEach((b) => b.addEventListener("click", () => {
    show = !show;
    app.querySelectorAll(".pw-wrap input").forEach((i) => { i.type = show ? "text" : "password"; });
    app.querySelectorAll("[data-eye]").forEach((x) => { x.innerHTML = show ? TICK : EYE; x.classList.toggle("on", show); });
  }));
}

// Birinchi kirish: boshqaruvchi o'zi parol o'ylab topadi (parol o'rnatilmaguncha boshqaruv ochilmaydi)
function renderSetPin() {
  app.innerHTML = `
  <div class="lock">
    ${backLink()}
    ${logoHtml(cfg().restaurant, "logo logo-xl")}
    <h2>Boshqaruv uchun parol o'rnating</h2>
    <p class="muted">${ADMIN_PASS_RULE}. Har safar boshqaruvga kirishda shu parol so'raladi.</p>
    ${pwField("p1", "Yangi parol")}
    ${pwField("p2", "Parolni takrorlang")}
    <button class="btn btn-primary btn-block" id="go">Saqlash</button>
  </div>`;
  const go = () => {
    const a = app.querySelector("#p1").value.trim(), b = app.querySelector("#p2").value.trim();
    if (!adminPassOk(a)) return toast(ADMIN_PASS_RULE, { kind: "error", timeout: 6000 });
    if (a !== b) return toast("Parollar bir xil emas", { kind: "error" });
    mutate((x) => { x.adminPin = a; x.adminLock = false; }, "Parol o'rnatildi");
    unlock();
  };
  bindEyes();
  app.querySelector("#go").addEventListener("click", go);
  app.querySelector("#p2").addEventListener("keydown", (e) => e.key === "Enter" && go());
}

// 5 marta noto'g'ri parol: boshqaruv yopiladi, faqat Smart Menyu egasi ochib beradi
function renderBlocked() {
  const ph = ownerPhone();
  app.innerHTML = `
  <div class="lock">
    ${backLink()}
    <div class="lock-ico">⛔</div>
    <h2>Boshqaruv bloklandi</h2>
    <p class="muted">Parol ${MAX_TRIES} marta noto'g'ri kiritildi. Ochish uchun Smart Menyu egasiga murojaat qiling.</p>
    ${ph ? `<a class="btn btn-primary btn-block" href="tel:${esc(ph.replace(/[^\d+]/g, ""))}">📞 ${esc(ph)}</a>` : ""}
  </div>`;
}

function renderLock() {
  const left = MAX_TRIES - getTries();
  app.innerHTML = `
  <div class="lock">
    ${backLink()}
    ${logoHtml(cfg().restaurant, "logo logo-xl")}
    <h2>${esc(cfg().restaurant.name)} · Boshqaruv</h2>
    ${pwField("pin", "Parol")}
    <button class="btn btn-primary btn-block" id="go">Kirish</button>
    ${left < MAX_TRIES ? `<p class="lock-left">Qolgan urinishlar: <b>${left}</b></p>` : ""}
  </div>`;
  const go = () => {
    if (app.querySelector("#pin").value.trim() === String(cfg().adminPin)) { setTries(0); return unlock(); }
    const n = getTries() + 1;
    setTries(n);
    if (n >= MAX_TRIES && !ACT.demo) {
      mutate((x) => { x.adminLock = true; }, "Boshqaruv bloklandi");
      return render();
    }
    toast(`Parol noto'g'ri. Qolgan urinishlar: ${MAX_TRIES - n}`, { kind: "error" });
    renderLock();
  };
  bindEyes();
  app.querySelector("#pin").focus();
  app.querySelector("#go").addEventListener("click", go);
  app.querySelector("#pin").addEventListener("keydown", (e) => e.key === "Enter" && go());
}

// ---------- Restoran (brend) ----------
function tabBrand(c) {
  const r = cfg().restaurant;
  c.innerHTML = `
  <div class="page-head"><h1>Restoran va brend</h1><p>Logo, muqova rasmi, nom shrifti va rang: restoraningizning o'z dizayni. Bosh sahifada, ofitsiant va oshxona ekranlarida, mijoz hisobida ko'rinadi.</p></div>
  <div class="cols">
    <div class="card">
      <div class="logo-edit">
        ${logoHtml(r, "logo logo-xl")}
        <div>
          <label class="btn btn-ghost">📷 Logo yuklash<input type="file" accept="image/*" id="logo" class="file-overlay"></label>
          ${r.logo ? `<button class="btn btn-ghost" id="rmLogo">O'chirish</button>` : ""}
          <p class="hint">Kvadrat PNG yoki JPG, avtomatik kichraytiriladi.</p>
        </div>
      </div>
      <div class="img-edit cover-edit">
        <div class="cover-thumb"${r.cover ? ` style="background-image:url('${esc(r.cover)}')"` : ""}>${r.cover ? "" : "<span>Muqova yo'q</span>"}</div>
        <div>
          <label class="btn btn-ghost">🖼 Muqova rasmi<input type="file" accept="image/*" id="cover" class="file-overlay"></label>
          ${r.cover ? `<button class="btn btn-ghost" id="rmCover">O'chirish</button>` : ""}
          <p class="hint">Restoran zali, fasadi yoki eng mashhur taomi. Yotiq rasm (16:9). Yuklanmasa, menyudagi birinchi bo'lim rasmi ishlatiladi.</p>
        </div>
      </div>
      <label class="field"><span>Restoran nomi</span><input type="text" data-r="name" value="${esc(r.name)}"></label>
      <div class="field"><span>Nom shrifti</span><div class="font-pick">${BRAND_FONTS.map(([k, t]) => `<button class="fp fp-${k} ${(r.font || "classic") === k ? "on" : ""}" data-font="${k}"><b>${esc(r.name || "Restoran")}</b><small>${t}</small></button>`).join("")}</div></div>
      <label class="field"><span>Shior</span><input type="text" data-r="slogan" value="${esc(r.slogan || "")}"></label>
      <div class="row2">
        <label class="field"><span>Brend rangi</span><div class="color-row"><input type="color" data-r="color" value="${esc(r.color)}"><div class="swatches">${["#B4232A", "#0E7C66", "#1F4E8C", "#C26A00", "#6B2FA3", "#1E1B18", "#A3195B", "#2E7D32"].map((x) => `<button style="background:${x}" data-color="${x}"></button>`).join("")}</div></div></label>
        <label class="field"><span>Xizmat haqi, %</span><input type="number" min="0" max="30" data-r="service" value="${esc(r.service)}"></label>
      </div>
      <div class="row2">
        <label class="field"><span>Valyuta</span><input type="text" data-r="currency" value="${esc(r.currency)}"></label>
        <label class="field"><span>Telefon</span><input type="tel" data-r="phone" value="${esc(r.phone || "")}"></label>
      </div>
      <label class="field"><span>Manzil</span><input type="text" data-r="address" value="${esc(r.address || "")}"></label>
      <div class="row2">
        <label class="field"><span>Chek kengligi (termoprinter)</span><select data-r="receiptWidth">${["80", "58"].map((w) => `<option value="${w}" ${String(r.receiptWidth || "80") === w ? "selected" : ""}>${w} mm</option>`).join("")}</select></label>
        <label class="field"><span>Chek pastidagi matn</span><input type="text" data-r="receiptNote" value="${esc(r.receiptNote || "")}" placeholder="Rahmat! Yana kutib qolamiz"></label>
      </div>
      <label class="field"><span>Boshqaruv paroli (bosh harf va raqam, kamida 6 belgi)</span><input type="text" maxlength="30" autocapitalize="off" autocorrect="off" spellcheck="false" id="adminPin" value="${esc(cfg().adminPin || "")}"></label>
    </div>
    <div class="preview">
      <div class="label">Ko'rinishi</div>
      ${brandHero(cfg(), { kicker: "Restoran", cls: "bh-sm pv-hero" })}
      <div class="pv-tablet">
        <div class="pv-bar">${logoHtml(r)}<div><b>${esc(r.name)}</b><small>${esc(r.slogan || "")}</small></div></div>
        <div class="pv-body">
          ${cfg().items.slice(0, 4).map((i) => `<div class="pv-item">${itemVisual(i, "thumb pv-img")}<b>${esc(i.name)}</b><span>${money(i.price, cur())}</span></div>`).join("")}
        </div>
        <div class="pv-btn">Buyurtmani tasdiqlash →</div>
      </div>
    </div>
  </div>`;
  c.querySelectorAll("[data-r]").forEach((inp) => inp.addEventListener(inp.type === "color" ? "input" : "change", () => {
    mutate((x) => { x.restaurant[inp.dataset.r] = inp.type === "number" ? Number(inp.value) : inp.value; });
    if (inp.type === "color" || inp.dataset.r === "name" || inp.dataset.r === "slogan") render();
  }));
  c.querySelectorAll("[data-font]").forEach((b) => b.addEventListener("click", () => { mutate((x) => { x.restaurant.font = b.dataset.font; }); render(); }));
  c.querySelector("#cover").addEventListener("change", async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const url = await cropImage(f, { ratio: 16 / 9, outW: 1280, quality: 0.72, title: "Muqova rasmini qirqish" });
    e.target.value = "";
    if (!url) return;
    mutate((x) => { x.restaurant.cover = url; }, "Muqova saqlandi");
    render();
  });
  c.querySelector("#rmCover")?.addEventListener("click", () => { mutate((x) => { x.restaurant.cover = ""; }); render(); });
  c.querySelectorAll("[data-color]").forEach((b) => b.addEventListener("click", () => { mutate((x) => { x.restaurant.color = b.dataset.color; }); render(); }));
  c.querySelector("#adminPin").addEventListener("change", (e) => {
    const v = e.target.value.trim();
    if (!adminPassOk(v)) { toast(ADMIN_PASS_RULE, { kind: "error", timeout: 6000 }); e.target.value = cfg().adminPin || ""; return; }
    mutate((x) => { x.adminPin = v; x.adminLock = false; }, "Parol saqlandi"); ui.unlocked = true; sessionStorage.setItem(`menyu.admin.${rid}`, "1");
  });
  c.querySelector("#logo").addEventListener("change", async (e) => {
    const f = e.target.files[0]; if (!f) return;
    let url;
    try { url = await fileToDataUrl(f, 320, 0.85); } catch { return toast("Bu rasmni ochib bo'lmadi. JPG yoki PNG tanlang.", { kind: "error" }); }
    mutate((x) => { x.restaurant.logo = url; }, "Logo saqlandi");
    render();
  });
  c.querySelector("#rmLogo")?.addEventListener("click", () => { mutate((x) => { x.restaurant.logo = ""; }); render(); });
}

// ---------- Menyu ----------
function tabMenu(c) {
  const cats = cfg().categories;
  const items = cfg().items.filter((i) => ui.catFilter === "all" || i.cat === ui.catFilter);
  c.innerHTML = `
  <div class="page-head row-between">
    <div><h1>Menyu</h1><p>${cfg().items.length} ta taom, ${cats.length} ta kategoriya</p></div>
    <div class="head-actions"><button class="btn btn-ghost" id="cats">🗂 Bo'limlar va fonlar</button><button class="btn btn-primary" id="add">+ Taom qo'shish</button></div>
  </div>
  <div class="chips-row">
    <button class="chip ${ui.catFilter === "all" ? "on" : ""}" data-f="all">Hammasi</button>
    ${cats.map((x) => `<button class="chip ${ui.catFilter === x.id ? "on" : ""}" data-f="${esc(x.id)}">${esc(x.emoji || "")} ${esc(x.name)}</button>`).join("")}
  </div>
  <div class="card list">
    ${items.map((i) => `
      <div class="li ${i.hidden ? "dim" : ""}" data-edit="${esc(i.id)}">
        ${itemVisual(i, "thumb li-img")}
        <div class="li-main"><b>${esc(i.name)} ${i.popular ? "⭐" : ""} ${i.hidden ? `<span class="badge b-served">yashirin</span>` : ""}</b><small>${esc(cats.find((x) => x.id === i.cat)?.name || "")} · ${esc(i.desc || "")}</small></div>
        <b class="li-price">${money(i.price, cur())}</b>
        <span class="li-arrow">›</span>
      </div>`).join("") || `<div class="empty">Bu kategoriyada taom yo'q</div>`}
  </div>`;
  c.querySelectorAll("[data-f]").forEach((b) => b.addEventListener("click", () => { ui.catFilter = b.dataset.f; render(); }));
  c.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => itemEditor(cfg().items.find((i) => i.id === b.dataset.edit))));
  c.querySelector("#add").addEventListener("click", () => itemEditor(null));
  c.querySelector("#cats").addEventListener("click", catEditor);
}

function itemEditor(item) {
  const isNew = !item;
  const it = item ? structuredClone(item) : { id: "i" + newId(), cat: ui.catFilter !== "all" ? ui.catFilter : cfg().categories[0]?.id, name: "", desc: "", price: 0, emoji: "🍽️", img: "", popular: false, time: 10 };
  modal(`
    <div class="modal-head"><h3>${isNew ? "Yangi taom" : "Taomni tahrirlash"}</h3><button class="icon-btn" data-close>✕</button></div>
    <div class="modal-body">
      <div class="img-edit">
        <div id="vis">${itemVisual(it, "thumb ie-img")}</div>
        <div>
          <label class="btn btn-ghost">📷 Rasm yuklash<input type="file" accept="image/*" id="img" class="file-overlay"></label>
          <button class="btn btn-ghost" id="rmImg" ${it.img ? "" : "hidden"}>Rasmni o'chirish</button>
          <label class="field"><span>Emoji (rasm bo'lmasa)</span><input type="text" id="emoji" value="${esc(it.emoji || "")}" maxlength="4"></label>
        </div>
      </div>
      <label class="field"><span>Nomi (o'zbekcha)</span><input type="text" id="name" value="${esc(it.name)}" placeholder="Masalan: To'y oshi"></label>
      <label class="field"><span>Tavsif (o'zbekcha)</span><input type="text" id="desc" value="${esc(it.desc || "")}"></label>
      <div class="opt-edit">
        <div>
          <div class="oe-head"><b>Porsiya / variantlar</b><small>Mijoz bittasini tanlaydi. Narx shu variant narxi bo'ladi.</small></div>
          <div id="vars"></div>
          <button class="btn btn-ghost btn-sm" id="addVar">+ Variant</button>
        </div>
        <div>
          <div class="oe-head"><b>Qo'shimchalar</b><small>Mijoz bir nechtasini tanlashi mumkin, narxi qo'shiladi.</small></div>
          <div id="exs"></div>
          <button class="btn btn-ghost btn-sm" id="addEx">+ Qo'shimcha</button>
        </div>
      </div>
      <div class="tr-box">
        <div class="tr-head"><b>🌐 Boshqa tillar</b><small>Taomni istalgan tilda yozing va o'sha tildagi tugmani bosing: qolgan ikki til o'zi to'ldiriladi. Kerak bo'lsa qo'lda tuzating.</small></div>
        <div class="tr-row"><b>UZ</b><span class="tr-note">Yuqoridagi nomi va tavsif</span><button class="btn btn-ghost tr-btn" data-tr-from="uz">🌐 Rus va ingliz tiliga</button></div>
        ${[["ru", "Русский", "🌐 O'zbek va ingliz tiliga"], ["en", "English", "🌐 O'zbek va rus tiliga"]].map(([l, label, btn]) => {
          const tr = itemTr(it, l);
          return `<div class="tr-row"><b>${l.toUpperCase()}</b>
            <div class="tr-fields"><input type="text" id="tr-${l}-name" value="${esc(tr.name)}" placeholder="${label}: nomi">
            <input type="text" id="tr-${l}-desc" value="${esc(tr.desc)}" placeholder="${label}: tavsif"></div>
            <button class="btn btn-ghost tr-btn" data-tr-from="${l}">${btn}</button></div>`;
        }).join("")}
        <p class="hint">Bo'sh qoldirilsa, o'zbekcha nomi ko'rinadi.</p>
      </div>
      <div class="row2">
        <label class="field"><span>Narxi (${esc(cur())})</span><input type="number" id="price" min="0" step="500" value="${esc(it.price)}"></label>
        <label class="field"><span>Kategoriya</span><select id="cat">${cfg().categories.map((x) => `<option value="${esc(x.id)}" ${x.id === it.cat ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>
      </div>
      <div class="row2">
        <div>
          <label class="field"><span>Tayyorlash vaqti, daqiqa</span><input type="number" id="time" min="0" value="${esc(it.time || 0)}"></label>
          <label class="field"><span>Hajmi / og'irligi</span><input type="text" id="weight" value="${esc(it.weight || "")}" placeholder="300 g, 0,75 l, 8 dona"></label>
        </div>
        <div class="field checks">
          <label><input type="checkbox" id="popular" ${it.popular ? "checked" : ""}> ⭐ Mashhur</label>
          <label><input type="checkbox" id="hidden" ${it.hidden ? "checked" : ""}> Menyuda yashirish</label>
          <label><input type="checkbox" id="fit" ${it.fit === "contain" ? "checked" : ""}> Rasmni qirqmasdan ko'rsatish (butilka)</label>
        </div>
      </div>
    </div>
    <div class="modal-actions">
      ${isNew ? "" : `<button class="btn btn-danger" id="del">O'chirish</button>`}
      <button class="btn btn-primary" id="ok">Saqlash</button>
    </div>`, {
    wide: true,
    onMount(m, close) {
      const $ = (s) => m.querySelector(s);
      $("#img").addEventListener("change", async (e) => {
        const f = e.target.files[0]; e.target.value = ""; if (!f) return;
        const url = await cropImage(f, { ratio: 4 / 3, outW: 800, quality: 0.74, title: "Taom rasmini qirqish" });
        if (!url) return;
        it.img = url; delete it.fit;
        $("#vis").innerHTML = itemVisual(it, "thumb ie-img"); $("#rmImg").hidden = false;
      });
      const vars = structuredClone(it.variants || []);
      const exs = structuredClone(it.extras || []);
      const drawOpts = (box, list, ph) => {
        $(box).innerHTML = list.map((o, i) => `
          <div class="oe-row">
            <input type="text" data-o="${i}" data-f="name" value="${esc(o.name)}" placeholder="${ph}">
            <input type="number" data-o="${i}" data-f="price" value="${esc(o.price ?? "")}" min="0" step="500" placeholder="Narx">
            <button class="icon-btn" data-rm="${i}">✕</button>
          </div>`).join("");
        $(box).querySelectorAll("[data-o]").forEach((inp) => inp.addEventListener("input", () => {
          const o = list[inp.dataset.o]; o[inp.dataset.f] = inp.dataset.f === "price" ? Number(inp.value) || 0 : inp.value;
        }));
        $(box).querySelectorAll("[data-rm]").forEach((b) => b.addEventListener("click", () => { list.splice(+b.dataset.rm, 1); drawOpts(box, list, ph); }));
      };
      drawOpts("#vars", vars, "Masalan: 0,5 porsiya");
      drawOpts("#exs", exs, "Masalan: Pishloq");
      $("#addVar").addEventListener("click", () => { vars.push({ id: "v" + newId(), name: "", price: Number($("#price").value) || 0 }); drawOpts("#vars", vars, "Masalan: 0,5 porsiya"); });
      $("#addEx").addEventListener("click", () => { exs.push({ id: "e" + newId(), name: "", price: 0 }); drawOpts("#exs", exs, "Masalan: Pishloq"); });
      $("#rmImg").addEventListener("click", () => { it.img = ""; $("#vis").innerHTML = itemVisual(it, "thumb ie-img"); $("#rmImg").hidden = true; });
      // O'zbekcha matnning imlosini avtomatik tuzatish
      const fixField = (sel) => { const el = $(sel); const v = fixUz(el.value); if (v !== el.value) { el.value = v; el.classList.add("fixed"); setTimeout(() => el.classList.remove("fixed"), 1200); } };
      ["#name", "#desc"].forEach((sel) => $(sel).addEventListener("blur", () => fixField(sel)));
      const fld = (l, k) => (l === "uz" ? $(`#${k}`) : $(`#tr-${l}-${k}`));
      m.querySelectorAll("[data-tr-from]").forEach((b) => b.addEventListener("click", async () => {
        const from = b.dataset.trFrom;
        if (from === "uz") { fixField("#name"); fixField("#desc"); }
        if (!fld(from, "name").value.trim()) { toast(from === "uz" ? "Avval taom nomini yozing" : `Avval ${from.toUpperCase()} qatoriga nomini yozing`, { kind: "error" }); return; }
        const txt = b.textContent; b.disabled = true; b.textContent = "⏳ Tarjima qilinmoqda...";
        try {
          for (const to of ["uz", "ru", "en"].filter((x) => x !== from)) {
            const [n, d] = await Promise.all([translate(fld(from, "name").value, to, from), translate(fld(from, "desc").value, to, from)]);
            fld(to, "name").value = to === "uz" ? fixUz(n) : n;
            fld(to, "desc").value = to === "uz" ? fixUz(d) : d;
          }
          b.textContent = "✓ Tayyor";
        } catch {
          toast("Tarjima uchun internet kerak. Keyinroq qayta bosing.", { kind: "error", timeout: 5000 });
          b.textContent = txt;
        }
        b.disabled = false;
        setTimeout(() => { if (b.textContent === "✓ Tayyor") b.textContent = txt; }, 2000);
      }));
      $("#ok").addEventListener("click", () => {
        fixField("#name"); fixField("#desc");
        Object.assign(it, {
          name: $("#name").value.trim(), desc: $("#desc").value.trim(), price: Number($("#price").value) || 0,
          cat: $("#cat").value, time: Number($("#time").value) || 0, weight: $("#weight").value.trim(), emoji: $("#emoji").value.trim(),
          popular: $("#popular").checked, hidden: $("#hidden").checked, fit: $("#fit").checked ? "contain" : ""
        });
        const clean = (l) => l.filter((o) => String(o.name || "").trim()).map((o) => ({ ...o, name: o.name.trim(), price: Number(o.price) || 0 }));
        it.variants = clean(vars);
        it.extras = clean(exs);
        if (!it.variants.length) delete it.variants;
        if (!it.extras.length) delete it.extras;
        if (it.variants) it.price = Math.min(...it.variants.map((v) => v.price));
        it.tr = {};
        for (const l of ["ru", "en"]) {
          const name = $(`#tr-${l}-name`).value.trim(), desc = $(`#tr-${l}-desc`).value.trim();
          if (name || desc) it.tr[l] = { name, desc };
        }
        if (!it.name) { toast("Taom nomini kiriting", { kind: "error" }); return; }
        mutate((x) => {
          const i = x.items.findIndex((y) => y.id === it.id);
          if (i >= 0) x.items[i] = it; else x.items.push(it);
        }, isNew ? "Taom qo'shildi" : "Taom saqlandi");
        close(); render();
      });
      $("#del")?.addEventListener("click", async () => {
        if (!(await confirmBox(`"${esc(it.name)}" menyudan o'chirilsinmi?`, "O'chirish", { danger: true }))) return;
        mutate((x) => { x.items = x.items.filter((y) => y.id !== it.id); }, "Taom o'chirildi");
        close(); render();
      });
    }
  });
}

// Menyu foni uchun xiralashtirilgan kichik nusxa
function blurredDataUrl(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = 420, h = Math.round(img.height * w / img.width);
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const ctx = c.getContext("2d");
      ctx.filter = "blur(14px)";
      ctx.drawImage(img, -20, -20, w + 40, h + 40);
      resolve(c.toDataURL("image/jpeg", 0.6));
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });
}

function catEditor() {
  let cats = structuredClone(cfg().categories);
  const draw = (m) => {
    m.querySelector("#cl").innerHTML = cats.map((x, i) => `
      <div class="cat-card">
        <label class="cat-pic" title="Bo'lim rasmi" style="${x.hero || x.bg ? `background-image:url('${esc(x.hero || x.bg)}')` : ""}">
          ${x.hero || x.bg ? "" : "📷"}<input type="file" accept="image/*" data-pic="${i}" class="file-overlay">
        </label>
        <div class="cat-fields">
          <div class="cat-row">
            <input type="text" class="cat-emoji" data-i="${i}" data-k="emoji" value="${esc(x.emoji || "")}" maxlength="4">
            <input type="text" data-i="${i}" data-k="name" value="${esc(x.name)}" placeholder="Nomi">
          </div>
          <input type="text" data-i="${i}" data-k="tagline" value="${esc(x.tagline || "")}" placeholder="Shior, masalan: kechki kayfiyat uchun">
          ${["ru", "en"].map((l) => { const tr = x.tr?.[l] || catTr(x, l); return `<div class="cat-row tr-mini"><b>${l.toUpperCase()}</b>
            <input type="text" data-tr="${i}" data-l="${l}" data-k="name" value="${esc(tr.name || "")}" placeholder="Nomi">
            <input type="text" data-tr="${i}" data-l="${l}" data-k="tagline" value="${esc(tr.tagline || "")}" placeholder="Shior"></div>`; }).join("")}
          <label class="adult-chk"><input type="checkbox" data-adult="${i}" ${x.adult ? "checked" : ""}> 18+ (spirtli ichimliklar)</label>
        </div>
        <div class="cat-btns">
          <button class="icon-btn" data-up="${i}" ${i ? "" : "disabled"}>↑</button>
          <button class="icon-btn" data-del="${i}">🗑</button>
        </div>
      </div>`).join("");
    m.querySelectorAll("[data-i][data-k]").forEach((inp) => inp.addEventListener("input", () => { cats[inp.dataset.i][inp.dataset.k] = inp.value; }));
    m.querySelectorAll("[data-tr]").forEach((inp) => inp.addEventListener("input", () => {
      const x = cats[inp.dataset.tr];
      x.tr = x.tr || { ru: catTr(x, "ru"), en: catTr(x, "en") };
      x.tr[inp.dataset.l] = { ...(x.tr[inp.dataset.l] || {}), [inp.dataset.k]: inp.value.trim() };
    }));
    m.querySelectorAll("[data-adult]").forEach((cb) => cb.addEventListener("change", () => { cats[cb.dataset.adult].adult = cb.checked; }));
    m.querySelectorAll("[data-pic]").forEach((inp) => inp.addEventListener("change", async () => {
      const f = inp.files[0]; inp.value = ""; if (!f) return;
      const x = cats[inp.dataset.pic];
      const url = await cropImage(f, { ratio: 16 / 9, outW: 960, quality: 0.72, title: "Bo'lim rasmini qirqish" });
      if (!url) return;
      x.hero = url;
      x.bg = await blurredDataUrl(x.hero);
      draw(m);
    }));
    m.querySelectorAll("[data-up]").forEach((b) => b.addEventListener("click", () => { const i = +b.dataset.up; [cats[i - 1], cats[i]] = [cats[i], cats[i - 1]]; draw(m); }));
    m.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => {
      const x = cats[+b.dataset.del];
      if (!(await confirmBox(`<b>${esc(x.name)}</b> bo'limi o'chirilsinmi?`, "O'chirish", { danger: true }))) return;
      // Darhol o'chadi: bo'lim ham, uning taomlari ham
      mutate((c) => {
        c.categories = c.categories.filter((y) => y.id !== x.id);
        c.items = c.items.filter((i) => i.cat !== x.id);
      }, "Bo'lim o'chirildi");
      cats = cats.filter((y) => y !== x); draw(m); render();
    }));
  };
  modal(`
    <div class="modal-head"><h3>Bo'limlar</h3><button class="icon-btn" data-close>✕</button></div>
    <div class="modal-body"><p class="muted small">Rasm bo'lim sarlavhasida va menyu fonida (xira holda) ko'rinadi.</p><button class="btn btn-ghost tr-btn cat-trall" id="trall">🌐 Bo'limlarni rus va ingliz tiliga tarjima qilish</button><div id="cl"></div><button class="btn btn-ghost btn-block" id="addc">+ Bo'lim qo'shish</button></div>
    <div class="modal-actions"><button class="btn btn-primary" id="ok">Saqlash</button></div>`, { wide: true,
    onMount(m, close) {
      draw(m);
      m.querySelector("#trall").addEventListener("click", async (e) => {
        const b = e.currentTarget, txt = b.textContent;
        b.disabled = true; b.textContent = "⏳ Tarjima qilinmoqda...";
        try {
          for (const x of cats) {
            x.name = fixUz(x.name); x.tagline = fixUz(x.tagline || "");
            x.tr = x.tr || {};
            for (const l of ["ru", "en"]) x.tr[l] = { name: await translate(x.name, l), tagline: await translate(x.tagline, l) };
          }
          draw(m); toast("Tarjima tayyor. Tekshirib, \"Saqlash\"ni bosing.", { kind: "ok" });
        } catch { toast("Tarjima uchun internet kerak.", { kind: "error" }); }
        b.disabled = false; b.textContent = txt;
      });
      m.querySelector("#addc").addEventListener("click", () => { cats.push({ id: "c" + newId(), name: "Yangi kategoriya", emoji: "🍽️" }); draw(m); });
      m.querySelector("#ok").addEventListener("click", () => {
        mutate((x) => { x.categories = cats.map((y) => ({ ...y, name: y.name.trim() || "Bo'lim" })); }, "Bo'limlar saqlandi");
        close(); render();
      });
    }
  });
}

// QR kod qurilmaning o'zida yasaladi (internet shart emas)
function qrSrc(url) {
  try {
    const q = window.qrcode(0, "M");
    q.addData(url); q.make();
    return q.createDataURL(6, 2);
  } catch {
    return `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=8&data=${encodeURIComponent(url)}`;
  }
}

// ---------- Ofitsiantlar ----------
function tabWaiters(c) {
  c.innerHTML = `
  <div class="page-head row-between">
    <div><h1>Ofitsiantlar</h1><p>Har bir ofitsiant planshetga ismini tanlab, PIN-kod bilan kiradi. Stolga biriktirilgan ofitsiant buyurtmaga avtomatik yoziladi.</p></div>
    <button class="btn btn-primary" id="add">+ Ofitsiant qo'shish</button>
  </div>
  <div class="card svc-card">
    <label class="field"><span>Ofitsiantlar xizmat haqi, %</span><input type="number" id="svc" min="0" max="30" step="1" inputmode="numeric" value="${esc(cfg().restaurant.service ?? 0)}"></label>
    <button class="btn btn-primary" id="svcSave">Saqlash</button>
    <p class="hint">Barcha ofitsiantlarga tegishli. Chek yopilganda summaga shu foiz qo'shiladi.</p>
  </div>
  <div class="card list">
    ${cfg().waiters.map((w) => {
      const tables = cfg().tables.filter((t) => t.waiterId === w.id).map((t) => t.no);
      return `
      <div class="li" data-edit="${esc(w.id)}">
        <span class="avatar">${esc(initials(w))}</span>
        <div class="li-main"><b>${esc(fullName(w))}</b><small>PIN: ${w.pin ? "••••" : "yo'q"} · Stollar: ${tables.length ? tables.map(esc).join(", ") : "biriktirilmagan"}</small></div>
        <span class="li-arrow">›</span>
      </div>`;
    }).join("") || `<div class="empty">Hali ofitsiant yo'q</div>`}
  </div>`;
  c.querySelector("#svcSave").addEventListener("click", () => {
    const v = Math.round(Number(c.querySelector("#svc").value));
    if (!(v >= 0 && v <= 30)) { toast("Xizmat haqi 0 dan 30 % gacha bo'lishi kerak", { kind: "error" }); return; }
    mutate((x) => { x.restaurant.service = v; }, `Xizmat haqi saqlandi: ${v} %`);
  });
  c.querySelector("#add").addEventListener("click", () => waiterEditor(null));
  c.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => waiterEditor(cfg().waiters.find((w) => w.id === b.dataset.edit))));
}

function waiterEditor(w) {
  const isNew = !w;
  const x = w ? structuredClone(w) : { id: "w" + newId(), first: "", last: "", pin: String(Math.floor(1000 + Math.random() * 9000)) };
  modal(`
    <div class="modal-head"><h3>${isNew ? "Yangi ofitsiant" : "Ofitsiant"}</h3><button class="icon-btn" data-close>✕</button></div>
    <div class="modal-body">
      <label class="field"><span>Ismi</span><input type="text" id="first" value="${esc(x.first)}"></label>
      <label class="field"><span>Familiyasi</span><input type="text" id="last" value="${esc(x.last)}"></label>
      <label class="field"><span>PIN-kod (4 raqam)</span><input type="text" inputmode="numeric" maxlength="4" id="pin" value="${esc(x.pin || "")}"></label>
    </div>
    <div class="modal-actions">
      ${isNew ? "" : `<button class="btn btn-danger" id="del">O'chirish</button>`}
      <button class="btn btn-primary" id="ok">Saqlash</button>
    </div>`, {
    onMount(m, close) {
      m.querySelector("#ok").addEventListener("click", () => {
        x.first = m.querySelector("#first").value.trim();
        x.last = m.querySelector("#last").value.trim();
        x.pin = m.querySelector("#pin").value.replace(/\D/g, "").slice(0, 4);
        if (!x.first) { toast("Ismni kiriting", { kind: "error" }); return; }
        if (x.pin && x.pin.length !== 4) { toast("PIN 4 ta raqam bo'lishi kerak", { kind: "error" }); return; }
        mutate((c) => { const i = c.waiters.findIndex((y) => y.id === x.id); if (i >= 0) c.waiters[i] = x; else c.waiters.push(x); }, "Ofitsiant saqlandi");
        close(); render();
      });
      m.querySelector("#del")?.addEventListener("click", async () => {
        if (!(await confirmBox(`${esc(fullName(x))} o'chirilsinmi? Uning stollari biriktirilmagan bo'lib qoladi.`, "O'chirish", { danger: true }))) return;
        mutate((c) => { c.waiters = c.waiters.filter((y) => y.id !== x.id); c.tables.forEach((t) => { if (t.waiterId === x.id) t.waiterId = ""; }); }, "Ofitsiant o'chirildi");
        close(); render();
      });
    }
  });
}

// ---------- Stollar ----------
function tabTables(c) {
  const ws = cfg().waiters;
  c.innerHTML = `
  <div class="page-head row-between">
    <div><h1>Stollar</h1><p>Stol mijozni o'tqazib buyurtma olgan ofitsiantniki bo'ladi. Bu yerda ofitsiantlar qilgan bronlarni ko'rish va bekor qilish mumkin.</p></div>
    <button class="btn btn-primary" id="add">+ Stol qo'shish</button>
  </div>
  <div class="card">
    <table class="tbl">
      <thead><tr><th>Stol</th><th>Joy (zal)</th><th>O'rinlar</th><th>Bron</th><th></th></tr></thead>
      <tbody>
        ${cfg().tables.map((t, i) => `
          <tr>
            <td><input type="text" data-i="${esc(t.id)}" data-k="no" value="${esc(t.no)}" class="in-no"></td>
            <td><input type="text" data-i="${esc(t.id)}" data-k="zone" value="${esc(t.zone || "")}"></td>
            <td><input type="number" data-i="${esc(t.id)}" data-k="seats" value="${esc(t.seats || "")}" class="in-seats"></td>
            <td>${S.reserves?.[t.id] ? `<span class="res-tag">🔖 ${esc(S.reserves[t.id].waiterName || "")} · ${clock(S.reserves[t.id].at)}${S.reserves[t.id].note ? ` · ${esc(S.reserves[t.id].note)}` : ""}</span> <button class="btn btn-ghost btn-sm" data-unres="${esc(t.id)}">Bekor qilish</button>` : `<span class="muted">—</span>`}</td>
            <td><button class="icon-btn" data-del="${esc(t.id)}">🗑</button></td>
          </tr>`).join("")}
      </tbody>
    </table>
  </div>`;
  c.querySelectorAll("[data-k]").forEach((inp) => inp.addEventListener("change", () => {
    mutate((x) => { const t = x.tables.find((y) => y.id === inp.dataset.i); if (t) t[inp.dataset.k] = inp.dataset.k === "seats" ? Number(inp.value) : inp.value; }, "Stol saqlandi");
  }));
  c.querySelectorAll("[data-unres]").forEach((b) => b.addEventListener("click", async () => {
    if (!(await confirmBox("Bron bekor qilinsinmi?", "Bekor qilish", { danger: true }))) return;
    store.setReserve(b.dataset.unres, null); toast("Bron bekor qilindi", { kind: "ok" }); render();
  }));
  c.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => {
    const t = cfg().tables.find((y) => y.id === b.dataset.del);
    if (!t) return;
    if (Object.values(S.orders).some((o) => o.tableId === t.id && o.status !== "closed")) {
      toast(`Stol ${esc(t.no)} hozir band. Avval ofitsiant stolni yopsin.`, { kind: "error", timeout: 5000 }); return;
    }
    if (!(await confirmBox(`Stol ${esc(t.no)} o'chirilsinmi?`, "O'chirish", { danger: true }))) return;
    mutate((x) => { x.tables = x.tables.filter((y) => y.id !== t.id); }, "Stol o'chirildi"); render();
  }));
  c.querySelector("#add").addEventListener("click", () => {
    const nums = cfg().tables.map((t) => parseInt(t.no, 10)).filter((n) => !isNaN(n));
    const last = cfg().tables[cfg().tables.length - 1];
    mutate((x) => { x.tables.push({ id: "t" + newId(), no: String((nums.length ? Math.max(...nums) : 0) + 1), zone: last?.zone || "Zal", seats: 4, waiterId: last?.waiterId || "" }); }, "Stol qo'shildi");
    render();
  });
}

// ---------- Hisobot ----------
// ---------- Hisobot: kun / hafta / oy, Excel (CSV) ----------
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dayStart = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const PERIODS = [["today", "Bugun"], ["yesterday", "Kecha"], ["week", "7 kun"], ["month", "30 kun"], ["thismonth", "Shu oy"], ["custom", "Sana tanlash"]];
ui.period = ui.period || "today";

function periodRange() {
  const now = new Date(), today = dayStart(now);
  const add = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  switch (ui.period) {
    case "yesterday": return [add(today, -1), today];
    case "week": return [add(today, -6), add(today, 1)];
    case "month": return [add(today, -29), add(today, 1)];
    case "thismonth": return [new Date(now.getFullYear(), now.getMonth(), 1), add(today, 1)];
    case "custom": {
      const f = ui.from ? dayStart(new Date(ui.from)) : add(today, -6);
      const t = ui.to ? add(dayStart(new Date(ui.to)), 1) : add(today, 1);
      return [f, t];
    }
    default: return [today, add(today, 1)];
  }
}

// Arxiv (sales) + hali arxivga tushmagan yopilgan cheklar
function salesInRange(from, to) {
  const all = { ...S.sales };
  Object.values(S.orders).forEach((o) => {
    if (o.status !== "closed" || all[o.id]) return;
    const sum = orderTotal(o);
    all[o.id] = { id: o.id, no: o.no, day: ymd(new Date(o.closedAt || o.createdAt)), at: o.closedAt || o.createdAt, createdAt: o.createdAt, tableNo: o.tableNo, zone: o.zone || "",
      waiterId: o.waiterId, waiterName: o.waiterName, guests: o.guests || 0, pay: o.pay || "naqd", sum, svc: Math.round(sum * (o.serviceRate || 0) / 100), disc: o.disc?.amount || 0,
      cook: o.readyAt ? o.readyAt - (o.startedAt || o.createdAt) : 0, byGuest: !!o.byGuest, items: o.items.map((it) => [it.name + (it.opts ? ` (${it.opts})` : ""), it.qty, it.price]) };
  });
  return Object.values(all).filter((x) => x.at >= from.getTime() && x.at < to.getTime()).sort((a, b) => a.at - b.at);
}

// To'langan summa: taomlar + xizmat haqi - "Qayta tashrif" kupon chegirmasi
const paid = (x) => x.sum + x.svc - (x.disc || 0);

function tabReport(c) {
  store.loadSales();
  const [from, to] = periodRange();
  const list = salesInRange(from, to);
  const oneDay = to - from <= 86400000 + 3600000;
  const revenue = list.reduce((s, x) => s + paid(x), 0);
  const svc = list.reduce((s, x) => s + x.svc, 0);
  const guests = list.reduce((s, x) => s + (x.guests || 0), 0);
  const cooks = list.filter((x) => x.cook > 0).map((x) => x.cook);
  const avgCook = cooks.length ? Math.round(cooks.reduce((a, b) => a + b, 0) / cooks.length / 60000) : 0;
  const openNow = Object.values(S.orders).filter((o) => o.status !== "closed");
  const openSum = openNow.reduce((s, o) => s + orderTotal(o), 0);

  // Grafik: bir kun bo'lsa soatlar, aks holda kunlar
  const buckets = [];
  if (oneDay) for (let h = 8; h <= 23; h++) buckets.push({ key: h, label: String(h).padStart(2, "0"), v: 0 });
  else for (let d = new Date(from); d < to; d.setDate(d.getDate() + 1)) buckets.push({ key: ymd(d), label: `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, "0")}`, v: 0 });
  list.forEach((x) => {
    const k = oneDay ? Math.min(23, Math.max(8, new Date(x.at).getHours())) : x.day;
    const b = buckets.find((y) => y.key === k); if (b) b.v += paid(x);
  });
  const maxB = Math.max(1, ...buckets.map((b) => b.v));

  const byWaiter = {};
  list.forEach((x) => {
    const k = x.waiterId || "-";
    const w = (byWaiter[k] = byWaiter[k] || { name: x.waiterName || "—", n: 0, sum: 0, svc: 0, guests: 0 });
    w.n++; w.sum += paid(x); w.svc += x.svc; w.guests += x.guests || 0;
  });
  const byItem = {};
  list.forEach((x) => x.items.forEach(([n, q, p]) => { const i = (byItem[n] = byItem[n] || { q: 0, sum: 0 }); i.q += q; i.sum += q * p; }));
  const top = Object.entries(byItem).sort((a, b) => b[1].q - a[1].q).slice(0, 10);
  const maxTop = top[0]?.[1].q || 1;
  const pays = {};
  list.forEach((x) => { pays[x.pay] = (pays[x.pay] || 0) + paid(x); });
  const payName = { naqd: "💵 Naqd", karta: "💳 Karta", click: "📱 Click/Payme" };
  const fmtD = (d) => d.toLocaleDateString("ru-RU");
  const rangeTxt = oneDay ? fmtD(from) : `${fmtD(from)} — ${fmtD(new Date(to - 1))}`;

  c.innerHTML = `
  <div class="page-head row-between">
    <div><h1>Hisobot</h1><p>${rangeTxt} · ${S.salesLoaded ? "real vaqtda yangilanadi" : "arxiv yuklanmoqda…"}</p></div>
    <div class="head-actions">
      <button class="btn btn-ghost" data-csv="checks" ${list.length ? "" : "disabled"}>⬇ Cheklar (Excel)</button>
      <button class="btn btn-ghost" data-csv="items" ${list.length ? "" : "disabled"}>⬇ Taomlar (Excel)</button>
    </div>
  </div>
  <div class="chips-row period-row">
    ${PERIODS.map(([id, name]) => `<button class="chip ${ui.period === id ? "on" : ""}" data-period="${id}">${name}</button>`).join("")}
    ${ui.period === "custom" ? `<span class="range"><input type="date" id="from" value="${ymd(from)}"> — <input type="date" id="to" value="${ymd(new Date(to - 1))}"></span>` : ""}
  </div>
  <div class="kpis">
    <div class="kpi"><small>Tushum</small><b>${money(revenue, cur())}</b><span class="kpi-sub">xizmat haqi: ${money(svc, cur())}</span></div>
    <div class="kpi"><small>Cheklar</small><b>${list.length}</b><span class="kpi-sub">mehmonlar: ${guests}</span></div>
    <div class="kpi"><small>O'rtacha chek</small><b>${money(list.length ? revenue / list.length : 0, cur())}</b><span class="kpi-sub">1 mehmonga: ${money(guests ? revenue / guests : 0, cur())}</span></div>
    <div class="kpi"><small>O'rtacha tayyorlash</small><b>${avgCook} daq</b><span class="kpi-sub">hozir ochiq: ${openNow.length} ta · ${money(openSum, cur())}</span></div>
  </div>
  <div class="card">
    <h3>${oneDay ? "Soatlar bo'yicha tushum" : "Kunlar bo'yicha tushum"}</h3>
    <div class="chart">${buckets.map((b) => `<div class="col" title="${esc(b.label)}: ${money(b.v, cur())}"><i style="height:${Math.round((b.v / maxB) * 100)}%"></i><small>${esc(b.label)}</small></div>`).join("")}</div>
  </div>
  <div class="cols">
    <div class="card">
      <h3>Ofitsiantlar bo'yicha</h3>
      <table class="tbl"><thead><tr><th>Ofitsiant</th><th>Cheklar</th><th>Mehmon</th><th>Savdo</th><th>Xizmat haqi</th></tr></thead>
      <tbody>${Object.values(byWaiter).sort((a, b) => b.sum - a.sum).map((w) => `<tr><td><b>${esc(w.name)}</b></td><td>${w.n}</td><td>${w.guests}</td><td>${money(w.sum, cur())}</td><td>${money(w.svc, cur())}</td></tr>`).join("") || `<tr><td colspan="5" class="muted">Bu davrda yopilgan chek yo'q</td></tr>`}</tbody></table>
      ${Object.keys(pays).length ? `<h3 class="mt">To'lov turlari</h3><div class="pays">${Object.entries(pays).map(([k, v]) => `<span><small>${payName[k] || esc(k)}</small><b>${money(v, cur())}</b></span>`).join("")}</div>` : ""}
    </div>
    <div class="card">
      <h3>Eng ko'p sotilgan taomlar</h3>
      ${top.length ? top.map(([n, i]) => `<div class="bar"><span>${esc(n)}</span><div><i style="width:${(i.q / maxTop) * 100}%"></i></div><b>${i.q}</b></div>`).join("") : `<p class="muted">Ma'lumot yo'q</p>`}
    </div>
  </div>
  <div class="card">
    <h3>Cheklar ro'yxati</h3>
    <table class="tbl"><thead><tr><th>Vaqt</th><th>Chek</th><th>Stol</th><th>Ofitsiant</th><th>Taomlar</th><th>To'lov</th><th>Summa</th></tr></thead>
    <tbody>${list.slice().reverse().slice(0, 100).map((x) => `<tr><td>${oneDay ? clock(x.at) : `${fmtD(new Date(x.at))} ${clock(x.at)}`}</td><td>#${esc(String(x.no || x.id.slice(-4)))}</td><td>${esc(x.tableNo)}</td><td>${esc(x.waiterName || "")}</td><td class="muted">${x.items.reduce((s, i) => s + i[1], 0)} ta</td><td>${payName[x.pay] || esc(x.pay)}</td><td><b>${money(paid(x), cur())}</b></td></tr>`).join("") || `<tr><td colspan="7" class="muted">Bo'sh</td></tr>`}</tbody></table>
    ${list.length > 100 ? `<p class="hint">Oxirgi 100 ta ko'rsatildi. To'liq ro'yxat Excel faylida.</p>` : ""}
  </div>`;

  c.querySelectorAll("[data-period]").forEach((b) => b.addEventListener("click", () => { ui.period = b.dataset.period; render(); }));
  c.querySelector("#from")?.addEventListener("change", (e) => { ui.from = e.target.value; render(); });
  c.querySelector("#to")?.addEventListener("change", (e) => { ui.to = e.target.value; render(); });
  c.querySelectorAll("[data-csv]").forEach((b) => b.addEventListener("click", () => {
    const name = `${cfg().restaurant.name.replace(/[^\w\-]+/g, "_")}_${ymd(from)}_${ymd(new Date(to - 1))}`;
    if (b.dataset.csv === "checks") {
      downloadCsv(`${name}_cheklar.csv`, [["Sana", "Vaqt", "Chek", "Stol", "Zona", "Ofitsiant", "Mehmonlar", "Taomlar", "Summa", "Xizmat haqi", "Chegirma", "Jami", "To'lov turi"],
        ...list.map((x) => [fmtD(new Date(x.at)), clock(x.at), x.no || x.id, x.tableNo, x.zone, x.waiterName, x.guests, x.items.map(([n, q]) => `${q}x ${n}`).join(", "), x.sum, x.svc, x.disc || 0, paid(x), x.pay])]);
    } else {
      downloadCsv(`${name}_taomlar.csv`, [["Taom", "Soni", "Summa"], ...Object.entries(byItem).sort((a, b) => b[1].sum - a[1].sum).map(([n, i]) => [n, i.q, i.sum])]);
    }
  }));
}

// Excel to'g'ri ochishi uchun: UTF-8 BOM va ";" ajratuvchi
function downloadCsv(filename, rows) {
  // Formulaga o'xshagan katakchalar (=, +, -, @) Excel'da formula bo'lib ishlamasin
  const cell = (v) => { let t = String(v ?? ""); if (/^[=+\-@]/.test(t) && typeof v !== "number") t = "'" + t; return /[";\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const csv = "\ufeff" + rows.map((r) => r.map(cell).join(";")).join("\r\n");
  saveFile(filename, csv, "text/csv;charset=utf-8");
}

// ---------- Qurilmalar ----------
function tabDevices(c) {
  c.innerHTML = `
  <div class="page-head"><h1>Yangi planshet qo'shish</h1><p>Har bir planshet (ofitsiant, oshxona yoki boshqaruv) Smart Menyu tomonidan tasdiqlanadi.</p></div>
  <div class="card dev-steps">
    <ol>
      <li>Planshetga <b>Smart Menyu</b> ilovasini o'rnating.</li>
      <li>Ilovani oching va restoran kodini kiriting: <b class="code big-code">${esc(rid)}</b></li>
      <li>Planshet ekranida chiqqan <b>planshet kodini</b> Smart Menyu'ga ayting. Tasdiqlangach ilova o'zi ochiladi.</li>
      <li>Planshetda kerakli bo'limni tanlang: <b>Ofitsiant</b>, <b>Oshxona ekrani</b> yoki <b>Boshqaruv</b>.</li>
    </ol>
    <p class="muted">Bu planshet: <b class="code">${esc(ACT.dev ? ACT.dev.id.slice(0, 4) + "-" + ACT.dev.id.slice(4) : "namoyish")}</b>${ACT.lic ? ` · Obuna: <b>${new Date(ACT.watcher?.lic?.until || ACT.lic.until).toLocaleDateString("ru-RU")}</b> gacha` : ""} · Tarif: <b>${esc(planOf(plan()).name)}</b></p>
  </div>
  ${ACT.demo ? "" : `<div class="card">
    <h3>Egasiga tiklash</h3>
    <p class="muted">Smart Menyu egasi restoranni o'z ilovasida tiklayotgan bo'lsa, u bergan kodni shu yerga kiriting.</p>
    <button class="btn btn-ghost" id="recover">🔑 Egasiga tiklash</button>
  </div>`}`;
  c.querySelector("#recover")?.addEventListener("click", recoverForOwner);
}

// Egasi telefoni restoranlar ro'yxatini yo'qotganda: restoran kalitini faqat egasi ekranidagi kodga mos kalit uchun
// o'rab yuboramiz (kodni bilmagan begona odam kalitni ololmaydi)
function recoverForOwner() {
  modal(`
    <div class="modal-head"><h3>Egasiga tiklash</h3><button class="icon-btn" data-close>✕</button></div>
    <div class="modal-body">
      <p class="muted">Smart Menyu Egasi ilovasida chiqqan 8 belgili kodni kiriting. Egasi ilovasidagi kod oynasini yopmang.</p>
      <label class="field"><span>Kod</span><input id="rc" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="XXXX-XXXX"></label>
      <p class="muted" id="rcSt"></p>
    </div>
    <div class="modal-actions"><button class="btn btn-ghost" data-close>Bekor qilish</button><button class="btn btn-primary" id="ok">Yuborish</button></div>`, {
    onMount(m, close) {
      const st = (t, err = false) => { const el = m.querySelector("#rcSt"); el.textContent = t; el.style.color = err ? "#E8846B" : ""; };
      let cl = null;
      m.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => { try { cl?.end(true); } catch {} }));
      m.querySelector("#ok").addEventListener("click", async (e) => {
        const btn = e.currentTarget;
        const fail = (msg) => { st(msg, true); try { cl?.end(true); } catch {} cl = null; btn.disabled = false; btn.textContent = "Qayta yuborish"; };
        const code = m.querySelector("#rc").value.toUpperCase().replace(/[^0-9A-Z]/g, "");
        if (code.length !== 8) return fail("Kod 8 belgidan iborat bo'lishi kerak.");
        btn.disabled = true; btn.textContent = "Yuborilmoqda...";
        try {
          st("Planshet kaliti o'qilmoqda...");
          const k = await restaurantKey();
          if (!k) return fail("Bu planshetning ruxsatnomasi topilmadi.");
          if (!window.mqtt) return fail("Ilova to'liq yuklanmagan. Ilovani yopib, qayta oching.");
          st("Serverga ulanmoqda...");
          const base = `${V2}/${k.rid}/recover`;
          let sent = false;
          cl = window.mqtt.connect(brokerUrl(), { ...brokerOpts(), clientId: `menyu_rc_${Math.random().toString(16).slice(2, 8)}`, clean: true, reconnectPeriod: 2000, connectTimeout: 10000 });
          const mine = cl;
          const t = setTimeout(() => { if (cl === mine && !sent) fail(`Egasining so'rovi kelmadi (restoran: ${k.rid}). Egasi ilovasida shu restoran kodi bilan kod ochiq turganini tekshiring.`); }, 30000);
          cl.on("error", (er) => st(`Server bilan aloqa: ${er?.message || "xato"}. Qayta urinilmoqda...`, true));
          cl.on("connect", () => { st("Egasining so'rovi kutilmoqda..."); cl.subscribe(`${base}/req`, { qos: 1 }); });
          cl.on("message", async (_, payload) => {
            if (sent || cl !== mine) return;
            let req;
            try { req = JSON.parse(payload.toString()); } catch { return; }
            if (!req?.pub) return;
            if ((await fingerprint(req.pub)) !== code) { st("Serverdagi kod boshqacha. Egasi ilovasidagi eng oxirgi kodni kiriting.", true); return; }
            sent = true;
            clearTimeout(t);
            st("Kalit yuborilmoqda...");
            const eph = await newEphemeral();
            const wrapped = await wrapFor(eph.priv, req.pub, k.raw, `${k.rid}/recover`);
            // Ruxsatnoma ham qo'shiladi: serverdagisi yo'qolgan bo'lsa, egasi uni shundan oladi (egasining imzosi bilan)
            const ans = JSON.stringify({ eph: eph.pub, wrapped, dev: { id: k.dev.id, pub: k.dev.pub, name: k.name }, lic: k.lic, at: Date.now() });
            // Bir necha marta yuboramiz: egasi ilovasi bir lahza uzilib qolgan bo'lsa ham yetib boradi
            let n = 0;
            const push = () => { mine.publish(`${base}/ans`, ans, { qos: 1, retain: true }); if (++n >= 5) { clearInterval(iv); setTimeout(() => mine.end(), 1500); } };
            const iv = setInterval(push, 3000);
            push();
            st("✓ Yuborildi. Egasi ilovasida restoran bir necha soniyada paydo bo'ladi.");
            btn.textContent = "Yuborildi";
            setTimeout(close, 6000);
          });
        } catch (er) {
          fail(`Xato: ${er?.message || er}`);
        }
      });
    }
  });
}

// ---------- Tarif: yopiq funksiyalar ----------
function upsellText(f) {
  const ph = ownerPhone();
  return `Bu funksiya <b>${esc(needPlan(f))}</b> tarifida ochiladi. Hozirgi tarif: <b>${esc(planOf(plan()).name)}</b>.${ph ? ` Tarifni oshirish: <a href="tel:${esc(ph.replace(/[^+\d]/g, ""))}"><b>${esc(ph)}</b></a>` : " Tarifni oshirish uchun Smart Menyu bilan bog'laning."}`;
}
function lockedCard(f) {
  return `<div class="card locked-card"><div class="locked-ic">🔒</div><div><h3>${esc(FEATURES[f].name)}</h3><p class="muted">${upsellText(f)}</p></div></div>`;
}

// ---------- Qayta tashrif (mijozni chegirma bilan qaytarish) ----------
const LANG_FLAG = { uz: "🇺🇿", ru: "🇷🇺", en: "🇬🇧" };
const WB_SECTIONS = [["base", "Mijozlar bazasi"], ["waiting", "Kutilayotganlar"], ["returned", "Qaytib kelganlar"], ["expired", "Kelmaganlar"], ["coupons", "QR kuponlar"]];
ui.wbSec = ui.wbSec || "base";
ui.wbQ = ui.wbQ || "";

function botLine() {
  if (wb.demo) return `<p class="wb-bot">🧪 Namoyish rejimi: Telegram bot o'rniga namuna. Mijozlar faqat shu qurilmada saqlanadi.</p>`;
  if (!wb.ready) return `<p class="wb-bot off">🤖 Telegram bot hali ulanmagan. Smart Menyu egasi botni ulaguncha ofitsiantlar mijoz raqamini planshetda yozib qo'shadi, kupon chekda chiqadi.</p>`;
  if (!wb.info) return `<p class="wb-bot">🤖 Bot ulanmoqda...</p>`;
  if (!wb.info.ok) return `<p class="wb-bot off">🤖 Bot ishlamayapti: ${wb.info.err === "token" ? "token noto'g'ri. Smart Menyu egasiga murojaat qiling." : "serverga ulanib bo'lmadi, birozdan keyin o'zi qayta urinadi."}</p>`;
  return `<p class="wb-bot on">🤖 Bot: <a href="https://t.me/${esc(wb.info.user)}" target="_blank" rel="noopener"><b>@${esc(wb.info.user)}</b></a> ishlayapti ✓</p>`;
}

function couponState(c, g = null) {
  if (c.used) return `<span class="wb-st ok">Qaytdi ✓</span>`;
  if (c.until <= Date.now()) return `<span class="wb-st bad">Kuydi</span>`;
  if (c.hold && Date.now() - c.hold.at < 6 * 3600000) return `<span class="wb-st ok">Hozir stolda</span>`;
  if (c.err === "blocked") return `<span class="wb-st bad">Mijoz botni o'chirgan</span>`;
  if (c.err) return `<span class="wb-st bad">Yetkazilmadi</span>`;
  if (c.delivered) return `<span class="wb-st ok">Yuborildi ${fmtDay(c.delivered)}${c.auto ? " · avto" : ""}</span>`;
  if (c.sentAt) return `<span class="wb-st">Yuborilmoqda...</span>`;
  return g?.chat ? `<span class="wb-st new">Telegram'ga yuborilmagan</span>` : `<span class="wb-st new">Chekda berilgan</span>`;
}
const srcIcon = (g) => (g.chat ? `<span class="wb-src" title="Telegram orqali">✈️</span>` : `<span class="wb-src" title="Ofitsiant yozgan">📞</span>`);
function guestHead(g) {
  return `${srcIcon(g)} <b>${esc(g.name || fmtPhone(g.phone))}</b> ${LANG_FLAG[g.lang] || ""}${g.name ? ` <small class="wb-inl">${esc(fmtPhone(g.phone))}</small>` : ""}${g.user ? ` <small class="wb-inl">@${esc(g.user)}</small>` : ""}`;
}
const visitsOf = (g) => Object.values(g.visits || {}).sort((a, b) => b.at - a.at);
const dayWord = (d) => (d === 0 ? "o'sha kuni" : `${d} kunda`);

function tabWinback(c) {
  const head = `<div class="page-head"><h1>Qayta sotuv</h1><p>Mehmon stolga o'tirganda bazaga qo'shiladi (stol QR kodi orqali Telegram'dan yoki ofitsiant raqamini yozadi). Stol yopilganda unga shaxsiy QR kupon beriladi. Mehmon qaytib kelib QR kodni ko'rsatadi, ofitsiant skanerlaydi va chegirma hisobda chiqadi. Bu yerda kim, necha kunda qaytgani ko'rinadi.</p></div>`;
  if (!can("winback")) { c.innerHTML = head + lockedCard("winback"); return; }
  const st = { ...WB_DEFAULTS, ...(cfg().winback || {}) };
  const auto = can("winbackAuto");
  if (!S.guestsLoaded || !wb.lists) {
    c.innerHTML = head + `<div class="card">${botLine()}<p class="muted">Mijozlar ro'yxati yuklanmoqda...</p></div>` + wbSettingsCard(st, auto);
    bindWbSettings(c, st);
    return;
  }
  const L = wb.lists();
  const stt = wb.stats();
  const toSend = wb.toSend();
  const guests = Object.values(S.guests);
  const counts = { base: guests.length, waiting: L.waiting.length, returned: L.returned.length, expired: L.expired.length, coupons: stt.issued };
  const maxB = Math.max(1, ...stt.buckets.map((b) => b.n));
  const waiters = wb.byWaiter();
  c.innerHTML = head + `
  <div class="card">${botLine()}
    <div class="row-between wb-actions">
      <div class="wb-actions">
        <button class="btn btn-ghost" id="wbQr">🔳 Stol QR kartochkalari</button>
        <button class="btn btn-ghost" id="wbSamples">🧾 Kupon namunalari</button>
        ${wb.demo ? (guests.length ? `<button class="btn btn-ghost" id="wbDemoClear">🧹 Namunani tozalash</button>` : `<button class="btn btn-primary" id="wbDemo">🧪 Namuna ma'lumot bilan to'ldirish</button>`) : ""}
      </div>
      ${st.paused ? `<span class="wb-st bad">⏸ Pauzada: yangi kupon va xabar yo'q</span>` : `<span class="wb-st ok">Kupon: ${st.pct}% · ${st.days} kun</span>`}
    </div>
  </div>
  <div class="wb-funnel">
    <div class="wb-step"><small>1. Mijozlar bazasi</small><b>${stt.guests}</b><span>✈️ Telegram ${stt.tg} · 📞 raqam ${stt.manual}${stt.newWeek ? ` · bu hafta +${stt.newWeek}` : ""}</span></div>
    <div class="wb-step"><small>2. QR kupon berildi</small><b>${stt.issued}</b><span>amalda ${stt.active} · Telegram'ga yuborildi ${stt.sent}</span></div>
    <div class="wb-step ok"><small>3. Qaytib keldi</small><b>${stt.returned}</b><span>${stt.rate}% (muddati tugagan kuponlardan) · hamroh ${stt.companions} kishi</span></div>
    <div class="wb-step bad"><small>4. Kelmadi</small><b>${stt.expired}</b><span>kupon kuydi</span></div>
  </div>
  <div class="kpis">
    <div class="kpi"><small>O'rtacha qaytish</small><b>${stt.avgDays ? `${String(stt.avgDays).replace(".", ",")} kun` : "—"}</b><span class="kpi-sub">kupon olgandan keyin</span></div>
    <div class="kpi"><small>Qaytganlar olib kelgan tushum</small><b>${money(stt.net, cur())}</b><span class="kpi-sub">hisob ${money(stt.sum, cur())} · chegirma ${money(stt.disc, cur())}</span></div>
    <div class="kpi"><small>1 so'm chegirmaga</small><b>${stt.perSom ? `${String(stt.perSom).replace(".", ",")} so'm` : "—"}</b><span class="kpi-sub">sof tushum</span></div>
    <div class="kpi"><small>Doimiy mijozlar</small><b>${stt.repeat}</b><span class="kpi-sub">2 va undan ko'p marta kelgan</span></div>
  </div>
  <div class="wb-two">
    <div class="card">
      <h3>Necha kunda qaytdi</h3>
      <p class="muted small">Kupon olgan kunidan kupon bilan qaytgan kunigacha.</p>
      <div class="wb-bars">${stt.buckets.map((b) => `<div class="wb-bar"><span>${b.name}</span><div><i style="width:${Math.round(b.n / maxB * 100)}%"></i></div><b>${b.n}</b><small>${stt.returned ? Math.round(b.n / stt.returned * 100) : 0}%</small></div>`).join("")}</div>
      ${stt.repeats > stt.returned ? `<p class="hint">Kuponsiz ham qaytganlar bilan jami takroriy tashriflar: ${stt.repeats}.</p>` : ""}
    </div>
    <div class="card">
      <h3>Ofitsiantlar: mijoz bazasi</h3>
      <p class="muted small">Kim nechta mehmonni bazaga qo'shdi va ulardan nechtasi qaytdi.</p>
      ${waiters.length ? `<table class="wb-tbl"><tr><th>Ofitsiant</th><th>Bazaga</th><th>Qaytdi</th></tr>${waiters.map((w) => `<tr><td>${esc(w.name)}</td><td>${w.guests}</td><td>${w.back}</td></tr>`).join("")}</table>` : `<p class="muted">Hali ma'lumot yo'q.</p>`}
    </div>
  </div>
  <div class="chips-row">
    ${WB_SECTIONS.map(([id, name]) => `<button class="chip ${ui.wbSec === id ? "on" : ""}" data-wbsec="${id}">${name} <b>${counts[id]}</b></button>`).join("")}
  </div>
  <div class="card" id="wbBody">${wbSection(L, st, auto, toSend)}</div>` + wbSettingsCard(st, auto);
  c.querySelectorAll("[data-wbsec]").forEach((b) => b.addEventListener("click", () => { ui.wbSec = b.dataset.wbsec; render(); }));
  bindWbSection(c, toSend, L, st, auto);
  c.querySelector("#wbQr").addEventListener("click", wbQrModal);
  c.querySelector("#wbSamples").addEventListener("click", () => wbSamplesModal());
  c.querySelector("#wbDemo")?.addEventListener("click", async () => { await wb.seedDemo(); render(); });
  c.querySelector("#wbDemoClear")?.addEventListener("click", () => { wb.clearDemo(); render(); });
  bindWbSettings(c, st);
}

function wbSection(L, st, auto, toSend) {
  const sec = ui.wbSec;
  if (sec === "base") {
    const q = ui.wbQ.trim().toLowerCase();
    const list = Object.values(S.guests)
      .filter((g) => !q || [g.name, g.user, g.phone, fmtPhone(g.phone)].some((x) => String(x || "").toLowerCase().replace(/\s/g, "").includes(q.replace(/\s/g, ""))))
      .sort((a, b) => (visitsOf(b)[0]?.at || b.createdAt || 0) - (visitsOf(a)[0]?.at || a.createdAt || 0));
    return `<div class="row-between wb-send-row"><p class="muted">Hamma mehmonlar: oxirgi kelgani tepada. Bosing: tashriflari va kuponlari.</p>
      <input type="search" id="wbQ" class="wb-search" placeholder="Ism, raqam yoki @nik" value="${esc(ui.wbQ)}"></div>
      <div class="list">${list.slice(0, 300).map((g) => {
        const v = visitsOf(g);
        return `<button class="li wb-li" data-g="${esc(g.id)}"><div class="li-main">${guestHead(g)}
          <small>${v.length} marta kelgan${v[0] ? ` · oxirgi ${fmtDay(v[0].at)} · Stol ${esc(v[0].table)}` : " · hali yopilgan tashrifi yo'q"}${g.by ? ` · qo'shgan: ${esc(g.by)}` : ""}</small></div>${g.coupon ? couponState(g.coupon, g) : `<span class="wb-st">Kupon yo'q</span>`}</button>`;
      }).join("") || `<div class="empty">${q ? "Hech kim topilmadi." : "Baza hali bo'sh. Ofitsiantlar stolni bosib \"👤 Mijozni bazaga\" tugmasi bilan qo'shadi yoki mehmon stoldagi QR kodni skanerlaydi."}</div>`}</div>`;
  }
  if (sec === "coupons") {
    const all = wb.coupons().sort((a, b) => (b.c.issuedAt || 0) - (a.c.issuedAt || 0)).slice(0, 120);
    return `<p class="muted">Har bir mehmonga berilgan shaxsiy QR kod. Kod: 1 harf + 5 raqam, bir marta ishlaydi.</p>
      <div class="wb-cps">${all.map(({ g, c: k }) => `<button class="wb-cp ${wb.couponStatus(k)}" data-g="${esc(g.id)}">
        <img src="${qrSrc(k.code)}" alt=""><b class="wb-code">${esc(k.code)}</b><small>${esc(g.name || fmtPhone(g.phone))}</small>
        <small>${k.pct}% · ${fmtDay(k.issuedAt)} → ${k.used ? `qaytdi ${fmtDay(k.used.at)}` : fmtDay(k.until)}</small>${couponState(k, g)}</button>`).join("") || `<div class="empty">Hali kupon berilmagan. Bazadagi mehmonning stoli yopilganda kupon o'zi yaratiladi.</div>`}</div>`;
  }
  const list = L[sec];
  const top = sec === "waiting" ? `<div class="row-between wb-send-row">
      <p class="muted">Kuponi bor, hali qaytmagan mehmonlar. Muddati tugashiga qarab tartiblangan.${auto && st.auto !== false ? " Yuborishni unutsangiz, Telegram'dagilarga kupon tugashidan 3 kun oldin o'zi yuboriladi." : ""}</p>
      ${wb.demo ? "" : `<button class="btn btn-primary" id="wbSend" ${toSend.length && !st.paused && wb.ready ? "" : "disabled"}>📨 Telegram'ga yuborish (${toSend.length})</button>`}
    </div>` : sec === "returned" ? `<p class="muted">Kupon bilan qaytgan mehmonlar: qachon, necha kunda, nechta kishi bilan va qancha savdo qilgani.</p>`
    : `<p class="muted">Kupon olgan, lekin muddati ichida kelmagan mehmonlar. Ularni keyingi tashrifda yana bazaga qo'shsangiz, yangi kupon oladi.</p>`;
  return top + `<div class="list">${list.map(({ g, c: k, days }) => {
    const v = visitsOf(g).find((x) => x.at <= k.issuedAt) || visitsOf(g)[0];
    if (sec === "waiting") return `<button class="li wb-li" data-g="${esc(g.id)}"><div class="li-main">${guestHead(g)}
      <small>${v ? `Tashrif ${fmtDay(v.at)} · Stol ${esc(v.table)} · ${esc((v.items || []).join(", "))}` : ""}</small>
      <small>Kupon <b class="wb-code">${esc(k.code)}</b> · ${k.pct}% · ${fmtDay(k.until)} gacha (${Math.max(0, Math.ceil((k.until - Date.now()) / 86400000))} kun qoldi)</small></div>${couponState(k, g)}</button>`;
    if (sec === "returned") return `<button class="li wb-li" data-g="${esc(g.id)}"><div class="li-main">${guestHead(g)}
      <small>Kupon ${fmtDay(k.issuedAt)} da berildi → <b>${dayWord(days)} qaytdi</b> (${fmtDay(k.used.at)}) · Stol ${esc(k.used.table || "")} · ${k.used.guests || 1} kishi</small>
      <small>Hisob ${money(k.used.sum, cur())} · chegirma ${money(k.used.disc, cur())} (${k.pct}%) · kupon ${esc(k.code)}${k.used.waiter ? ` · ${esc(k.used.waiter)}` : ""}</small></div><span class="wb-days">${days}<small>kun</small></span></button>`;
    return `<button class="li wb-li" data-g="${esc(g.id)}"><div class="li-main">${guestHead(g)}
      <small>Kupon ${esc(k.code)} · ${k.pct}% · ${fmtDay(k.issuedAt)} da berildi, ${fmtDay(k.until)} da kuydi · ${k.sentAt ? "Telegram'ga yuborilgan" : g.chat ? "xabar yuborilmagan" : "chekda berilgan"}</small></div><span class="wb-st bad">Kelmadi</span></button>`;
  }).join("") || `<div class="empty">${{ waiting: "Hozircha kuponi bor mehmon yo'q.", returned: "Hali kupon bilan qaytgan mehmon yo'q.", expired: "Kuponi kuygan mehmon yo'q." }[sec]}</div>`}</div>`;
}

function bindWbSection(c, toSend, L, st, auto) {
  const body = c.querySelector("#wbBody");
  const bind = () => {
    body.querySelectorAll("[data-g]").forEach((b) => b.addEventListener("click", () => wbGuestModal(b.dataset.g)));
    body.querySelector("#wbSend")?.addEventListener("click", () => wbSendModal(toSend));
    const q = body.querySelector("#wbQ");
    q?.addEventListener("input", () => {
      ui.wbQ = q.value;
      const pos = q.selectionStart;
      body.innerHTML = wbSection(L, st, auto, toSend);
      bind();
      const n = body.querySelector("#wbQ"); n.focus(); try { n.setSelectionRange(pos, pos); } catch {}
    });
  };
  bind();
}

// Bitta mehmon: tashriflari va kuponlari (QR kod rasmi bilan)
function wbGuestModal(id) {
  const g = S.guests[id];
  if (!g) return;
  const v = visitsOf(g);
  const cps = [g.coupon, ...(g.past || [])].filter(Boolean);
  modal(`
    <div class="modal-head"><h3>${esc(g.name || fmtPhone(g.phone))}</h3><button class="icon-btn" data-close>✕</button></div>
    <div class="modal-body">
      <p>${srcIcon(g)} <b>${esc(fmtPhone(g.phone))}</b>${g.user ? ` · <a href="https://t.me/${esc(g.user)}" target="_blank" rel="noopener">@${esc(g.user)}</a>` : ""} ${LANG_FLAG[g.lang] || ""}</p>
      <p class="muted small">${g.chat ? "Telegram orqali o'zi qo'shilgan" : `Ofitsiant yozgan${g.by ? `: ${esc(g.by)}` : ""} (mijoz roziligi bilan)`} · bazada ${fmtDay(g.createdAt || Date.now())} dan</p>
      <h4>Tashriflar (${v.length})</h4>
      <div class="list">${v.map((x, i) => {
        const gap = v[i + 1] ? Math.max(0, Math.round((x.at - v[i + 1].at) / 86400000)) : null;
        return `<div class="li"><div class="li-main"><b>${fmtDay(x.at)}</b> · Stol ${esc(x.table)} · ${x.guests || 1} kishi${x.coupon ? ` · 🎟 ${esc(x.coupon)}` : ""}
          <small>${money(x.sum || 0, cur())}${x.items?.length ? ` · ${esc(x.items.join(", "))}` : ""}${x.waiter ? ` · ${esc(x.waiter)}` : ""}</small></div>${gap !== null ? `<span class="wb-st">${dayWord(gap)} qaytdi</span>` : `<span class="wb-st">birinchi</span>`}</div>`;
      }).join("") || `<p class="muted">Hali yopilgan tashrif yo'q.</p>`}</div>
      <h4>Kuponlar (${cps.length})</h4>
      <div class="wb-cps">${cps.map((k) => `<div class="wb-cp ${wb.couponStatus(k)}"><img src="${qrSrc(k.code)}" alt=""><b class="wb-code">${esc(k.code)}</b><small>${k.pct}% · ${fmtDay(k.issuedAt)} → ${fmtDay(k.until)}</small>${couponState(k, g)}<button class="btn btn-ghost" data-img="${esc(k.code)}">🖼 Rasm</button></div>`).join("") || `<p class="muted">Kupon yo'q.</p>`}</div>
    </div>`, {
    wide: true,
    onMount(m) {
      m.querySelectorAll("[data-img]").forEach((b) => b.addEventListener("click", async () => {
        const k = cps.find((x) => x.code === b.dataset.img);
        const src = await wb.image(g, k);
        if (src) imageModal(src, `kupon-${k.code}.jpg`, wb.message(g, g.lang, k));
      }));
    }
  });
}

function imageModal(src, name, caption = "") {
  modal(`
    <div class="modal-head"><h3>Kupon rasmi</h3><button class="icon-btn" data-close>✕</button></div>
    <div class="modal-body wb-imgbox"><img src="${src}" alt="">${caption ? `<pre class="wb-preview">${esc(caption)}</pre>` : ""}</div>
    <div class="modal-actions"><a class="btn btn-primary" href="${src}" download="${esc(name)}">⬇ Yuklab olish</a></div>`);
}

function wbSettingsCard(st, auto) {
  return `<div class="card">
    <h3>Sozlamalar</h3>
    <div class="row2">
      <label class="field"><span>Chegirma, %</span><input type="number" id="wbPct" min="1" max="90" inputmode="numeric" value="${esc(st.pct)}"></label>
      <label class="field"><span>Kupon muddati, kun</span><input type="number" id="wbDays" min="1" max="90" inputmode="numeric" value="${esc(st.days)}"></label>
    </div>
    <button class="btn btn-primary" id="wbSave">Saqlash</button>
    <p class="hint">Yangi foiz va muddat bundan keyin beriladigan kuponlarga qo'llanadi.</p>
    <div class="wb-toggles">
      <button class="btn ${st.paused ? "btn-primary" : "btn-ghost"}" id="wbPause">${st.paused ? "▶ Davom ettirish" : "⏸ Pauza"}</button>
      ${auto ? `<button class="btn btn-ghost" id="wbAuto">${st.auto !== false ? "✓ Avtomatik yuborish yoqilgan" : "Avtomatik yuborish o'chiq"}</button>`
        : `<span class="muted">🔒 Avtomatik yuborish: ${esc(needPlan("winbackAuto"))} tarifida</span>`}
    </div>
    <p class="hint">Pauzada yangi kupon berilmaydi va xabar yuborilmaydi. Berilgan kuponlar muddati tugaguncha amal qiladi.</p>
  </div>`;
}

function bindWbSettings(c, st) {
  c.querySelector("#wbSave").addEventListener("click", () => {
    const pct = Math.round(Number(c.querySelector("#wbPct").value)), days = Math.round(Number(c.querySelector("#wbDays").value));
    if (!(pct >= 1 && pct <= 90)) return toast("Chegirma 1 dan 90 % gacha bo'lsin", { kind: "error" });
    if (!(days >= 1 && days <= 90)) return toast("Muddat 1 dan 90 kungacha bo'lsin", { kind: "error" });
    mutate((x) => { x.winback = { ...WB_DEFAULTS, ...(x.winback || {}), pct, days }; }, `Kupon: ${pct}%, ${days} kun`);
  });
  c.querySelector("#wbPause").addEventListener("click", () => {
    mutate((x) => { x.winback = { ...WB_DEFAULTS, ...(x.winback || {}), paused: !st.paused }; }, st.paused ? "Qayta tashrif davom etmoqda" : "Qayta tashrif pauzada");
    render();
  });
  c.querySelector("#wbAuto")?.addEventListener("click", () => {
    mutate((x) => { x.winback = { ...WB_DEFAULTS, ...(x.winback || {}), auto: st.auto === false }; }, st.auto === false ? "Avtomatik yuborish yoqildi" : "Avtomatik yuborish o'chirildi");
    render();
  });
}

function wbSendModal(list) {
  const by = { uz: 0, ru: 0, en: 0 };
  list.forEach((g) => { by[g.lang || "uz"] = (by[g.lang || "uz"] || 0) + 1; });
  let lang = list[0]?.lang || "uz";
  modal(`
    <div class="modal-head"><h3>Xabarni yuborish</h3><button class="icon-btn" data-close>✕</button></div>
    <div class="modal-body">
      <p class="muted">${list.length} ta mijozga, har biriga o'z tilida va o'z kupon kodi bilan. Xabar bilan birga kupon QR kodi rasmi boradi.</p>
      <div class="chips-row">${[["uz", "UZ"], ["ru", "RU"], ["en", "EN"]].map(([l, n]) => `<button class="chip ${l === lang ? "on" : ""}" data-l="${l}">${n} <b>${by[l]}</b></button>`).join("")}</div>
      <pre class="wb-preview" id="pv"></pre>
    </div>
    <div class="modal-actions">
      <button class="btn btn-ghost" data-close>Bekor qilish</button>
      <button class="btn btn-primary" id="go">📨 Yuborish (${list.length})</button>
    </div>`, {
    onMount(m, close) {
      const sample = (l) => list.find((g) => (g.lang || "uz") === l) || list[0];
      const draw = () => {
        m.querySelector("#pv").textContent = wb.message(sample(lang), lang);
        m.querySelectorAll("[data-l]").forEach((b) => b.classList.toggle("on", b.dataset.l === lang));
      };
      m.querySelectorAll("[data-l]").forEach((b) => b.addEventListener("click", () => { lang = b.dataset.l; draw(); }));
      draw();
      m.querySelector("#go").addEventListener("click", async () => {
        m.querySelector("#go").disabled = true;
        const n = await wb.send(list);
        close();
        toast(`✓ ${n} ta xabar yuborildi`, { kind: "ok" });
        render();
      });
    }
  });
}

// Stol QR kartochkasi (chop etish uchun, A6: 4 tasi bitta A4 varaqqa). Ko'rinish namunasi ham shu.
const TENT_CSS = `
  .tent{width:105mm;height:148mm;box-sizing:border-box;padding:9mm 8mm;border:1px dashed #bbb;display:flex;flex-direction:column;align-items:center;text-align:center;font-family:Inter,system-ui,Arial,sans-serif;color:#1b1714;background:#fff;page-break-inside:avoid;position:relative}
  .tent:before{content:"";position:absolute;inset:4mm;border:1.2mm solid #c9a45c;border-radius:5mm;pointer-events:none}
  .tent .tl{max-height:14mm;max-width:40mm;margin-bottom:2mm}
  .tent h2{font-family:"Playfair Display",Georgia,serif;font-size:7mm;margin:0 0 1.5mm;line-height:1.1}
  .tent .gift{font-weight:800;font-size:5.2mm;color:#9a7330;margin:1mm 0 .5mm}
  .tent .gift2{font-size:3.3mm;color:#6b6258;margin:0 0 2.5mm}
  .tent img.q{width:46mm;height:46mm;image-rendering:pixelated;border:1.5mm solid #fff;outline:.4mm solid #ddd;border-radius:2mm}
  .tent ol{margin:3mm 0 0;padding:0 0 0 5mm;text-align:left;font-size:3.1mm;line-height:1.35}
  .tent .ru{color:#6b6258;font-size:2.8mm;display:block}
  .tent .tno{margin-top:auto;font-weight:800;font-size:5mm;letter-spacing:.06em}
  .tent .tg{font-size:2.6mm;color:#8a8178}`;
function tentHtml(t, url, r, pct) {
  return `<div class="tent">${r.logo ? `<img class="tl" src="${esc(r.logo)}" alt="">` : ""}<h2>${esc(r.name)}</h2>
    <div class="gift">🎁 Keyingi tashrifga ${pct}% chegirma</div><div class="gift2">Скидка ${pct}% на следующий визит</div>
    <img class="q" src="${qrSrc(url)}" alt="">
    <ol><li>Telefon kamerasini QR kodga qarating<span class="ru">Наведите камеру телефона на QR-код</span></li>
      <li>Telegram'da tilni tanlang<span class="ru">Выберите язык в Telegram</span></li>
      <li>«📱 Raqamni yuborish» ni bosing<span class="ru">Нажмите «📱 Отправить номер»</span></li></ol>
    <div class="tno">STOL ${esc(t.no)}</div><div class="tg">Kupon shu Telegram botga keladi · Купон придёт в этот бот</div></div>`;
}

function wbQrModal() {
  const tables = cfg().tables;
  if (!wb.botLink("x")) return toast("Telegram bot hali ulanmagan: stol QR kodi bot orqali ishlaydi. Hozircha ofitsiantlar raqamni planshetda yozib qo'shadi.", { kind: "error", timeout: 7000 });
  const r = cfg().restaurant, pct = wb.settings().pct;
  const cards = tables.map((t) => ({ t, url: wb.botLink(t.id) }));
  modal(`
    <div class="modal-head"><h3>Stol QR kartochkalari</h3><button class="icon-btn" data-close>✕</button></div>
    <div class="modal-body">
      <p class="muted">Har stolga o'z kartochkasini qo'ying (stol tablichkasi yoki menyu ichiga). Mehmon skanerlasa, bot qaysi stoldan kelganini biladi va mehmon shu stolning chekiga yoziladi.${wb.demo ? " <b>Namoyishda QR namuna (haqiqiy bot emas).</b>" : ""}</p>
      <style>${TENT_CSS}.wb-tents{display:flex;gap:12px;flex-wrap:wrap;justify-content:center}.wb-tents .tent{transform:scale(.62);transform-origin:top left;margin:0 -40mm -56mm 0}</style>
      <div class="wb-tents">${cards.map(({ t, url }) => tentHtml(t, url, r, pct)).join("")}</div>
    </div>
    <div class="modal-actions"><button class="btn btn-primary" id="save">⬇ Chop etish uchun faylga saqlash</button></div>`, {
    wide: true,
    onMount(m) {
      m.querySelector("#save").addEventListener("click", () => {
        const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(r.name)}: stol QR kartochkalari</title>
          <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;800&family=Playfair+Display:wght@600&display=swap" rel="stylesheet">
          <style>@page{size:A4;margin:0}body{margin:0;display:grid;grid-template-columns:105mm 105mm;justify-content:center}${TENT_CSS}</style></head>
          <body>${cards.map(({ t, url }) => tentHtml(t, url, r, pct)).join("")}</body></html>`;
        saveFile(`stol-qr-${rid}.html`, html, "text/html");
      });
    }
  });
}

// Namunalar: mehmon qo'liga nima borishini ko'rsatish (Telegram'dagi kupon, chekdagi kupon, stol kartochkasi)
function wbSamplesModal() {
  const r = cfg().restaurant, st = wb.settings();
  const real = Object.values(S.guests).find((g) => g.coupon && !g.coupon.used);
  const sample = real ? { ...real } : { name: "Aziz", phone: "998901234567", lang: "uz", coupon: { code: "K73049", pct: st.pct, until: Date.now() + st.days * 86400000 } };
  let lang = sample.lang || "uz";
  const link = wb.botLink(cfg().tables[0]?.id || "1") || "https://t.me/restoran_bot?start=t_1";
  const k = sample.coupon;
  modal(`
    <div class="modal-head"><h3>Kupon namunalari</h3><button class="icon-btn" data-close>✕</button></div>
    <div class="modal-body">
      <p class="muted">Mehmon qo'liga shular boradi. ${real ? "Bazangizdagi haqiqiy kupon asosida." : "Namuna kod bilan."}</p>
      <style>${TENT_CSS}.wb-smp .tent{transform:scale(.7);transform-origin:top left;margin:0 -31.5mm -44mm 0}</style>
      <div class="wb-smp">
        <section><h4>1. Telegram'dagi kupon</h4>
          <div class="chips-row">${[["uz", "UZ"], ["ru", "RU"], ["en", "EN"]].map(([l, n]) => `<button class="chip ${l === lang ? "on" : ""}" data-l="${l}">${n}</button>`).join("")}</div>
          <div class="wb-phone"><div class="wb-msg"><img id="smpImg" alt=""><pre id="smpTxt"></pre></div><div class="wb-kb">🎟 ${lang === "ru" ? "Мой купон" : lang === "en" ? "My coupon" : "Mening kuponim"}</div></div>
          <a class="btn btn-ghost" id="smpDl" download="kupon-namuna.jpg">⬇ Rasmni yuklab olish</a>
          <p class="hint">Mehmon "🎟 Mening kuponim" tugmasini bosib kuponini istalgan payt qayta ochadi.</p></section>
        <section><h4>2. Chekdagi kupon</h4>
          <div class="wb-rc"><div>${esc(r.name)}</div><div>- - - - - - - - - - - - -</div><div>TO'LOV ........ 245 000</div><div>- - - - - - - - - - - - -</div>
            <div class="wb-rc-cp"><b>🎁 KEYINGI TASHRIFGA ${k.pct}% CHEGIRMA</b><small>Скидка ${k.pct}% на следующий визит</small><img src="${qrSrc(k.code)}" alt=""><b class="wb-rc-code">${esc(k.code)}</b><small>${fmtDay(k.until)} gacha</small><small>Buyurtmadan oldin ofitsiantga ko'rsating</small></div></div>
          <p class="hint">Telegram'i yo'q mehmon (raqamini ofitsiant yozgan) kuponni chekda oladi. Telegram'dagilarning chekida ham chiqadi.</p></section>
        <section><h4>3. Stol kartochkasi</h4>${tentHtml(cfg().tables[0] || { no: "1" }, link, r, st.pct)}
          <p class="hint">"Stol QR kartochkalari" tugmasidan hamma stollar uchun chop eting.</p></section>
      </div>
    </div>`, {
    wide: true,
    onMount(m) {
      const draw = async () => {
        m.querySelectorAll("[data-l]").forEach((b) => b.classList.toggle("on", b.dataset.l === lang));
        m.querySelector(".wb-kb").textContent = `🎟 ${lang === "ru" ? "Мой купон" : lang === "en" ? "My coupon" : "Mening kuponim"}`;
        m.querySelector("#smpTxt").textContent = wb.message(sample, lang, k);
        const src = await wb.image(sample, k, lang);
        m.querySelector("#smpImg").src = src;
        m.querySelector("#smpDl").href = src;
      };
      m.querySelectorAll("[data-l]").forEach((b) => b.addEventListener("click", () => { lang = b.dataset.l; draw(); }));
      draw();
    }
  });
}

// Egasi tarifni o'zgartirdi: oyna darhol yangi tarifga moslanadi
window.addEventListener("menyu-lic", () => {
  if (document.querySelector(".modal-back")) return;
  const a = document.activeElement;
  if (a && ["INPUT", "SELECT", "TEXTAREA"].includes(a.tagName)) { setTimeout(render, 1500); return; }
  render();
});

// Ma'lumot o'zgardi: oyna ochiq bo'lsa, yopilgach qayta chizamiz (aks holda o'zgarish ko'rinmay qoladi)
function softRender() {
  if (document.querySelector(".modal-back")) { clearTimeout(softRender.t); softRender.t = setTimeout(softRender, 400); return; }
  const a = document.activeElement;
  if (a && ["INPUT", "SELECT", "TEXTAREA"].includes(a.tagName)) return;
  render();
}
wb.on(() => { if (ui.tab === "winback") softRender(); });

store.on((evt) => {
  if (evt.type === "render") softRender();
});

render();
registerSW();
