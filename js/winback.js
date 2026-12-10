// "Qayta sotuv" (qayta tashrif): mijozni shaxsiy QR kupon bilan qaytarish (Biznes va Premium tariflarida).
//
// 1. Mijoz bazasi. Mehmon stolga o'tirishi bilan (buyurtmadan oldin ham) bazaga qo'shiladi:
//    a) stoldagi QR kartochka yoki ofitsiant planshetidagi QR kod -> restoranning Telegram boti -> til -> telefon raqami
//       (bot ism va @nikni ham yuboradi, wb/in). Stolda bir necha kishi bo'lsa, har biri skanerlaydi;
//    b) Telegram'i yo'q mehmon: ofitsiant raqamini planshetda yozadi (mijoz roziligi bilan).
//    Stolda chek hali ochilmagan bo'lsa, mehmon kutib turadi (g.scan) va chek ochilishi bilan unga bog'lanadi.
// 2. Stol yopilganda bazadagi har bir mehmonga tashrif yoziladi va shaxsiy kupon beriladi: 1 harf + 5 raqam (K73049),
//    foiz va muddat restoran sozlamasidan (standart 10%, 15 kun). Kupon QR kodi bilan chekda ham chiqadi.
// 3. Menejer "Yuborish" tugmasini bosadi (Premium'da unutilsa kupon tugashidan 3 kun oldin o'zi ketadi):
//    xabar mijozning tilida, kupon kartochkasi rasmi bilan bot orqali boradi (wb/out -> wb/done).
//    Botda "🎟 Mening kuponim" tugmasi kuponni istalgan payt qayta ko'rsatadi.
// 4. Mijoz qaytib kelib QR kodni ko'rsatadi: ofitsiant stol oynasidagi "🎟 Kupon" tugmasi bilan skanerlaydi yoki
//    kodni yozadi (buyurtmadan oldin ham), chegirma hisobda chiqadi, yopilganda kupon "ishlatildi" bo'ladi.
// 5. Boshqaruv panelida: baza, berilgan QR kuponlar, kim necha kunda qaytgani, kelmaganlar, ofitsiantlar reytingi.
//
// Ma'lumotlar: mijozlar <base>/guests/<id> (restoran kaliti bilan shifrlangan, sync.js). Bot bilan almashinuv
// restoranning bot kaliti bilan shifrlangan: uni egasi ruxsatnomada beradi (lic.wb.k, restoran kaliti bilan o'ralgan).
// Namoyishda (demo) mijozlar umumiy serverga chiqmaydi, faqat shu qurilmada saqlanadi.
import { importDataKey, seal, open } from "./crypto.js";
import { orderTotal } from "./common.js";
import { has, currentPlan } from "./plan.js";

const DAY = 86400000;
export const WB_DEFAULTS = { pct: 10, days: 15, paused: false, auto: true };
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // I va O yo'q: 1 va 0 bilan adashmasin

export const fmtDay = (ts) => { const d = new Date(ts); return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`; };
export const normCode = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const CODE_RE = /^[A-Z]\d{5}$/;

// Kupon xabari (kelishilgan matn). Tugmalar yo'q, QR kod rasm sifatida birga boradi.
export const MESSAGES = {
  uz: (v) => `Assalomu alaykum, ${v.kafe}ning hurmatli mijozi!\nOshpazimiz sevimli taomingizni yana siz uchun tayyorlashga tayyor.\nSizga atalgan ${v.pct}% chegirma ${v.days} kundan keyin kuyib ketadi ⏳\nKod: ${v.code} · ${v.date} gacha\n${v.kafe} sizni kutmoqda!\n📌 Chegirmadan foydalanish uchun buyurtma berishdan oldin ushbu QR kodni ofitsiantga ko'rsating.`,
  ru: (v) => `Здравствуйте, уважаемый гость ${v.kafe}!\nНаш шеф-повар готов снова приготовить ваше любимое блюдо.\nВаша персональная скидка ${v.pct}% сгорит через ${v.days} дн. ⏳\nКод: ${v.code} · до ${v.date}\n${v.kafe} ждёт вас!\n📌 Чтобы воспользоваться скидкой, покажите этот QR-код официанту до оформления заказа.`,
  en: (v) => `Hello, valued guest of ${v.kafe}!\nOur chef is ready to cook your favourite dish for you again.\nYour personal ${v.pct}% discount expires in ${v.days} days ⏳\nCode: ${v.code} · valid until ${v.date}\n${v.kafe} is waiting for you!\n📌 To use the discount, show this QR code to your waiter before ordering.`
};

export const couponActive = (c, now = Date.now()) => !!c && !c.used && (c.until || 0) > now;

async function sha(text) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

// Telefon raqami: faqat raqamlar, O'zbekiston raqami 9 xonali yozilsa oldiga 998 qo'shiladi (bot ham, ofitsiant ham bir xil kalit oladi)
export const normPhone = (s) => { let d = String(s || "").replace(/\D/g, ""); if (d.length === 9) d = "998" + d; return d; };
export const phoneOk = (s) => { const d = normPhone(s); return d.length >= 11 && d.length <= 15; };
export const fmtPhone = (s) => {
  const d = normPhone(s);
  if (d.length === 12 && d.startsWith("998")) return `+998 ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8, 10)} ${d.slice(10)}`;
  return d ? "+" + d : "";
};
// Kupon olingan tashrifdan necha kunda qaytdi
export const RETURN_BUCKETS = [[0, 4, "1–4 kun"], [5, 7, "5–7 kun"], [8, 15, "8–15 kun"], [16, 30, "16–30 kun"], [31, 1e9, "30+ kun"]];
const daysBetween = (a, b) => Math.max(0, Math.round((b - a) / DAY));
const PENDING_MS = 4 * 3600000; // stol QR kodini skanerlagan mijoz 4 soat ichida ochilgan chekka bog'lanadi

// QR kod kutubxonasi (vendor/qrcode.js) kerak bo'lganda yuklanadi
let qrLib = null;
export function loadQrLib() {
  if (window.qrcode) return Promise.resolve(true);
  if (!qrLib) qrLib = new Promise((r) => { const sc = document.createElement("script"); sc.src = "vendor/qrcode.js"; sc.onload = () => r(!!window.qrcode); sc.onerror = () => r(false); document.head.appendChild(sc); });
  return qrLib;
}
export function qrData(text, cell = 6, margin = 2) {
  try { const q = window.qrcode(0, "M"); q.addData(String(text)); q.make(); return q.createDataURL(cell, margin); } catch { return ""; }
}
function qrMatrix(text) {
  const q = window.qrcode(0, "M"); q.addData(String(text)); q.make();
  return q;
}

// Kupon kartochkasi rasmi (Telegram'ga shu rasm boradi, admin "Namunalar"da ham shu ko'rinadi)
const CARD_TXT = {
  uz: { t: "SHAXSIY CHEGIRMA", s: "keyingi tashrifingiz uchun", u: (d) => `${d} gacha amal qiladi`, f: "Buyurtma berishdan oldin ofitsiantga ko'rsating", c: "Kod" },
  ru: { t: "ПЕРСОНАЛЬНАЯ СКИДКА", s: "на ваш следующий визит", u: (d) => `действует до ${d}`, f: "Покажите официанту до оформления заказа", c: "Код" },
  en: { t: "PERSONAL DISCOUNT", s: "for your next visit", u: (d) => `valid until ${d}`, f: "Show it to your waiter before ordering", c: "Code" }
};
export async function couponImage({ kafe, pct, code, until, lang = "uz" }, type = "image/jpeg") {
  if (!(await loadQrLib())) return "";
  const W = 720, H = 1000;
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const x = cv.getContext("2d");
  if (!x) return "";
  const T = CARD_TXT[lang] || CARD_TXT.uz;
  const gold = "#D8B26E", font = (w, s, f = "Inter, 'Segoe UI', Roboto, Arial, sans-serif") => `${w} ${s}px ${f}`;
  const serif = "'Playfair Display', Georgia, 'Times New Roman', serif";
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#1c1713"); g.addColorStop(1, "#0d0b0a");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.strokeStyle = gold; x.lineWidth = 3; x.strokeRect(22, 22, W - 44, H - 44);
  x.lineWidth = 1; x.strokeRect(34, 34, W - 68, H - 68);
  x.textAlign = "center"; x.textBaseline = "alphabetic";
  const fit = (text, w, size, f) => { let s = size; do { x.font = f(s); s -= 2; } while (x.measureText(text).width > w && s > 12); };
  x.fillStyle = "#f4ede3"; fit(kafe || "Restoran", W - 140, 46, (s) => font("600", s, serif)); x.fillText(kafe || "Restoran", W / 2, 110);
  x.fillStyle = gold; x.font = font("700", 22); x.fillText(T.t.split("").join(String.fromCharCode(8202)), W / 2, 160);
  x.fillStyle = gold; x.font = font("700", 150, serif); x.fillText(`${pct}%`, W / 2, 315);
  x.fillStyle = "#cfc6ba"; x.font = font("500", 28); x.fillText(T.s, W / 2, 365);
  // QR kod oq maydonda
  const q = qrMatrix(code), n = q.getModuleCount(), box = 330, cell = Math.floor((box - 40) / n), qs = cell * n;
  const bx = (W - box) / 2, by = 400;
  x.fillStyle = "#fff"; x.beginPath();
  if (x.roundRect) x.roundRect(bx, by, box, box, 22); else x.rect(bx, by, box, box);
  x.fill();
  x.fillStyle = "#111"; const ox = bx + (box - qs) / 2, oy = by + (box - qs) / 2;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) x.fillRect(ox + c * cell, oy + r * cell, cell, cell);
  x.fillStyle = "#cfc6ba"; x.font = font("600", 22); x.fillText(T.c, W / 2, 790);
  x.fillStyle = "#fff"; x.font = font("800", 64, "ui-monospace, 'Courier New', monospace"); x.fillText(String(code).replace(/^(.)(.*)$/, "$1 $2"), W / 2, 855);
  x.fillStyle = gold; x.font = font("600", 26); x.fillText(T.u(fmtDay(until)), W / 2, 902);
  x.fillStyle = "#9d9387"; fit(T.f, W - 120, 22, (s) => font("500", s)); x.fillText(T.f, W / 2, 945);
  try { return cv.toDataURL(type, 0.9); } catch { return ""; }
}

// act: activate() natijasi ({ rid, key, lic, watcher, demo })
export function createWinback(store, act) {
  const S = store.state;
  const listeners = new Set();
  const wb = {
    ready: false,      // bot kaliti bor (egasi bot ulagan)
    info: null,        // bot holati: { ok, user, err }
    demo: !!act.demo,
    settled: Promise.resolve(),
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); }
  };
  const emit = () => { for (const fn of listeners) { try { fn(); } catch (e) { console.warn(e); } } };
  if (!act.demo && !act.key) return wb;

  const lic = () => act.watcher?.lic || act.lic;
  const can = (f) => has(f, currentPlan(lic(), act.demo));
  const base = store.conn.base;
  let kbot = null, kraw = act.demo ? "demo" : "", kfor = "";
  const queue = [];

  wb.settings = () => ({ ...WB_DEFAULTS, ...(S.config.winback || {}) });
  wb.can = can;
  // Kupon va mijoz bazasi bot ulanmagan bo'lsa ham ishlaydi (raqamni ofitsiant yozadi, kupon chekda chiqadi)
  wb.active = () => can("winback");

  // Namoyishda mijozlar umumiy serverga chiqmaydi: faqat shu qurilmada saqlanadi
  const DEMO_KEY = "menyu.demo.guests";
  const put = (g) => {
    if (!act.demo) return store.putGuest(g);
    g.updatedAt = Date.now();
    S.guests[g.id] = g;
    try { localStorage.setItem(DEMO_KEY, JSON.stringify(S.guests)); } catch {}
    emit();
  };
  if (act.demo) {
    try { S.guests = JSON.parse(localStorage.getItem(DEMO_KEY) || "{}"); } catch { S.guests = {}; }
    S.guestsLoaded = true;
    window.addEventListener("storage", (e) => { if (e.key === DEMO_KEY) { try { S.guests = JSON.parse(e.newValue || "{}"); } catch {} emit(); } });
  }

  // Bot kaliti ruxsatnomadan (egasi tokenni almashtirsa, yangisi keladi)
  async function loadKey() {
    const sealed = lic()?.wb?.k || "";
    if (sealed === kfor) return;
    kfor = sealed;
    kbot = null; kraw = ""; wb.ready = false;
    if (sealed) {
      try { kraw = await open(act.key, sealed, `${act.rid}/wbk`); kbot = await importDataKey(kraw); wb.ready = true; } catch (e) { console.warn("bot kaliti:", e); }
    }
    emit();
    drain();
  }
  if (!act.demo) {
    window.addEventListener("menyu-lic", () => loadKey());
    store.loadGuests();
    store.watchRaw(["wb/in/+", "wb/done/+", "wb/info"], (topic, raw) => { queue.push([topic, raw]); drain(); });
  }
  store.on((evt) => {
    if (evt.type === "guests") { drain(); emit(); }
    if (evt.type === "guest") emit();
    if (evt.type !== "order" || !evt.local || !evt.order) return;
    if (evt.order.status === "closed" && evt.prev && evt.prev.status !== "closed") {
      const o = evt.order;
      wb.settled = wb.settled.then(() => onClosed(o)).catch((e) => console.warn("qayta tashrif:", e));
    }
    // Stolga birinchi chek ochildi: oldinroq skanerlagan / ofitsiant qo'shgan mijozlar va ushlab turilgan kupon shu chekka
    if (!evt.prev && evt.order.status !== "closed") setTimeout(() => attachPending(evt.order.tableId), 0);
  });

  let draining = false;
  async function drain() {
    if (draining || !kbot || !S.guestsLoaded) return;
    draining = true;
    try {
      while (queue.length) {
        const [topic, raw] = queue.shift();
        if (!raw) continue;
        let rec;
        try { rec = JSON.parse(await open(kbot, raw, topic)); } catch { continue; } // eski kalit yoki begona xabar
        const rel = topic.slice(base.length + 1);
        if (rel === "wb/info") { wb.info = rec; emit(); continue; }
        if (rel.startsWith("wb/in/")) await onScan(rec, rel);
        else if (rel.startsWith("wb/done/")) onDone(rec, rel);
      }
    } finally { draining = false; }
  }

  async function gidOf(phone) {
    const h = await sha(`${act.rid}|${normPhone(phone)}`);
    return Array.from(h.slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  const guest = (id) => (S.guests[id] ? structuredClone(S.guests[id]) : null);
  const openOrders = (tid) => Object.values(S.orders).filter((o) => o.tableId === tid && o.status !== "closed").sort((a, b) => a.createdAt - b.createdAt);

  // Mijozni stolga bog'lash: ochiq chek bo'lsa unga, bo'lmasa kutib turadi (chek ochilganda bog'lanadi)
  async function seat(g, tableId) {
    g.scan = { table: String(tableId), at: Date.now() };
    const t = S.config.tables.find((x) => x.id === g.scan.table);
    if (!t) return;
    const open = openOrders(t.id);
    if (open.length) {
      if (!open.some((o) => (o.wb || []).includes(g.id))) store.updateOrder(open[0].id, (o) => ({ wb: [...(o.wb || []), g.id] }));
      return;
    }
    // Stol endi yopilgan (mijoz hisobni to'lab bo'lgach skanerladi): oxirgi 1 soatdagi chekka bog'laymiz
    const closed = Object.values(S.orders).filter((o) => o.tableId === t.id && o.status === "closed" && Date.now() - (o.closedAt || 0) < 3600000);
    const last = Math.max(0, ...closed.map((o) => o.closedAt));
    if (last) { await linkVisit(g, closed.filter((o) => o.closedAt === last)); delete g.scan; }
  }

  // Mijoz raqamini yubordi yoki stol QR kodini qayta skanerladi
  async function onScan(rec, rel) {
    const phone = normPhone(rec.phone);
    if (!phone || !rec.chat) { store.publishRaw(rel, ""); return; }
    const id = await gidOf(phone);
    const g = guest(id) || { id, visits: {}, past: [], createdAt: Date.now(), src: "tg" };
    Object.assign(g, { phone, chat: rec.chat, lang: ["uz", "ru", "en"].includes(rec.lang) ? rec.lang : (g.lang || "uz") });
    if (rec.name) g.name = String(rec.name).slice(0, 60);
    if (rec.user) g.user = String(rec.user).replace(/[^A-Za-z0-9_]/g, "").slice(0, 40);
    if (!g.tgAt) g.tgAt = Date.now();
    if (rec.table) await seat(g, rec.table);
    put(g);
    store.publishRaw(rel, "");
  }

  async function attachPending(tid) {
    const open = openOrders(tid);
    if (!open.length) return;
    const now = Date.now();
    const ids = Object.values(S.guests).filter((g) => g.scan?.table === tid && now - g.scan.at < PENDING_MS && !open.some((o) => (o.wb || []).includes(g.id))).map((g) => g.id);
    if (ids.length) store.updateOrder(open[0].id, (o) => ({ wb: [...new Set([...(o.wb || []), ...ids])] }));
    const held = wb.heldFor(tid);
    if (held && !openOrders(tid).some((o) => o.disc)) store.updateOrder(open[0].id, { disc: { code: held.c.code, pct: held.c.pct, gid: held.g.id } });
  }

  // Stol yopildi (shu planshetda): kupon ishlatilgan bo'lsa yakunlanadi, stoldagi mijozlarga tashrif va yangi kupon
  async function onClosed(o) {
    const bill = Object.values(S.orders).filter((x) => x.tableId === o.tableId && x.status === "closed" && x.closedAt === o.closedAt).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
    if (bill[0] && bill[0].id !== o.id) return; // bitta stolning bir necha cheki: faqat birinchisida ishlaymiz
    const ids = [...new Set(bill.flatMap((x) => x.wb || []))];
    const dO = bill.find((x) => x.disc?.gid);
    if (dO) {
      const g = guest(dO.disc.gid);
      if (g?.coupon?.code === dO.disc.code && !g.coupon.used) {
        g.coupon.used = { at: o.closedAt, sum: bill.reduce((s, x) => s + orderTotal(x), 0), disc: dO.disc.amount || 0, guests: Math.max(1, ...bill.map((x) => x.guests || 1)), table: o.tableNo, waiter: o.waiterName || "" };
        delete g.coupon.hold;
        await linkVisit(g, bill, g.coupon.code);
        put(g);
      }
    }
    for (const id of ids) {
      if (dO && id === dO.disc.gid) continue;
      const g = guest(id);
      if (g && await linkVisit(g, bill)) put(g);
    }
  }

  // Tashrifni yozish va kupon berish. O'zgarish bo'lsa true.
  async function linkVisit(g, bill, viaCoupon = "") {
    if (!bill.length) return false;
    const o = bill[0];
    const vid = `${o.tableId}-${o.closedAt}`;
    g.visits = g.visits || {};
    if (g.scan?.table === o.tableId) delete g.scan;
    if (g.visits[vid]) return false;
    const names = {};
    bill.forEach((x) => (x.items || []).forEach((it) => { names[it.name] = (names[it.name] || 0) + it.qty; }));
    g.visits[vid] = {
      at: o.closedAt, table: o.tableNo, sum: bill.reduce((s, x) => s + orderTotal(x), 0),
      guests: Math.max(1, ...bill.map((x) => x.guests || 1)), waiter: o.waiterName || "",
      items: Object.entries(names).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n),
      ...(viaCoupon ? { coupon: viaCoupon } : {})
    };
    const keep = Object.entries(g.visits).sort((a, b) => b[1].at - a[1].at).slice(0, 20);
    g.visits = Object.fromEntries(keep);
    const st = wb.settings();
    if (st.paused || !can("winback") || couponActive(g.coupon)) return true;
    if (g.coupon) g.past = [g.coupon, ...(g.past || [])].slice(0, 20);
    g.coupon = { code: await newCode(g.id, vid), pct: st.pct, days: st.days, issuedAt: o.closedAt, until: o.closedAt + st.days * DAY, visit: vid };
    return true;
  }

  // Kod: 1 harf + 5 raqam. Har planshetda bir xil chiqadi (bir vaqtda ikki planshet yozsa ham kod bitta bo'ladi)
  async function newCode(gid, vid) {
    const used = new Set();
    for (const g of Object.values(S.guests)) for (const c of [g.coupon, ...(g.past || [])]) if (c) used.add(c.code);
    for (let n = 0; ; n++) {
      const h = await sha(`${kraw}|${gid}|${vid}|${n}`);
      const code = LETTERS[h[0] % LETTERS.length] + String(((h[1] << 16) | (h[2] << 8) | h[3]) % 100000).padStart(5, "0");
      if (!used.has(code)) return code;
    }
  }

  function onDone(rec, rel) {
    const g = Object.values(S.guests).find((x) => x.coupon?.code === rec.code);
    store.publishRaw(rel, "");
    if (!g) return;
    const n = structuredClone(g);
    if (rec.ok) { n.coupon.delivered = rec.at || Date.now(); delete n.coupon.err; } else n.coupon.err = rec.err || "err";
    put(n);
  }

  // ---------- Ofitsiant: mijozni bazaga qo'shish ----------
  // Telegram'i yo'q mijoz: raqamini ofitsiant yozadi (mijoz roziligi bilan). Kupon chekda chiqadi.
  wb.addManual = async ({ phone, name = "", tableId = "", by = "" }) => {
    const d = normPhone(phone);
    if (!phoneOk(d)) return { err: "phone" };
    const id = await gidOf(d);
    const g = guest(id) || { id, phone: d, visits: {}, past: [], createdAt: Date.now(), src: "ofitsiant", lang: "uz" };
    if (name) g.name = String(name).slice(0, 60);
    if (!g.by && by) g.by = by;
    g.consentAt = Date.now();
    if (tableId) await seat(g, tableId);
    put(g);
    return { ok: true, g, known: !!S.guests[id] && Object.keys(g.visits || {}).length > 0 };
  };
  // Stoldagi mijozlar: ochiq chekka bog'langanlar va chek ochilishini kutayotganlar
  wb.tableGuests = (tid) => {
    const now = Date.now();
    const ids = new Set(openOrders(tid).flatMap((o) => o.wb || []));
    return Object.values(S.guests).filter((g) => ids.has(g.id) || (g.scan?.table === tid && now - g.scan.at < PENDING_MS));
  };
  wb.unlink = (tid, gid) => {
    for (const o of openOrders(tid)) if ((o.wb || []).includes(gid)) store.updateOrder(o.id, (x) => ({ wb: (x.wb || []).filter((i) => i !== gid) }));
    const g = guest(gid);
    if (g?.scan?.table === tid) { delete g.scan; put(g); }
  };
  // Stolga ushlab turilgan (chek hali ochilmagan) kupon
  wb.heldFor = (tid) => {
    for (const g of Object.values(S.guests)) {
      const c = g.coupon;
      if (couponActive(c) && c.hold?.table === tid && Date.now() - c.hold.at < 6 * 3600000) return { g, c };
    }
    return null;
  };

  // ---------- Menejer ----------
  wb.message = (g, lang = g?.lang || "uz", c = g?.coupon) => {
    const days = Math.max(1, Math.ceil(((c?.until || 0) - Date.now()) / DAY));
    return (MESSAGES[lang] || MESSAGES.uz)({ kafe: S.config.restaurant.name, pct: c?.pct ?? wb.settings().pct, days, code: c?.code || "K73049", date: fmtDay(c?.until || Date.now() + wb.settings().days * DAY) });
  };
  wb.image = (g, c = g?.coupon, lang = g?.lang || "uz") => couponImage({ kafe: S.config.restaurant.name, pct: c?.pct ?? wb.settings().pct, code: c?.code || "K73049", until: c?.until || Date.now() + wb.settings().days * DAY, lang });
  // Kupon yuborilishi kerak bo'lganlar (hali yuborilmagan yoki yetmagan)
  wb.toSend = () => Object.values(S.guests).filter((g) => g.chat && couponActive(g.coupon) && (!g.coupon.sentAt || g.coupon.err === "net"));

  wb.send = async (guests, auto = false) => {
    if (!kbot) return 0;
    let n = 0;
    for (const g0 of guests) {
      const g = guest(g0.id);
      if (!g?.chat || !couponActive(g.coupon)) continue;
      const id = g.coupon.code;
      const topic = `wb/out/${id}`;
      const body = { chat: g.chat, lang: g.lang || "uz", code: id, until: g.coupon.until, text: wb.message(g) };
      try { const img = await wb.image(g); if (img) body.img = img.split(",")[1]; } catch {}
      const sealed = await seal(kbot, JSON.stringify(body), `${base}/${topic}`);
      // Avval belgilaymiz, keyin yuboramiz: bot javobi (wb/done) bu yozuvdan keyin kelsin
      g.coupon.sentAt = Date.now();
      g.coupon.auto = auto;
      delete g.coupon.err;
      delete g.coupon.delivered;
      put(g);
      await store.publishRaw(topic, sealed);
      n++;
    }
    return n;
  };

  // Barcha kuponlar (amaldagi va eskilari) egasi bilan
  wb.coupons = () => Object.values(S.guests).flatMap((g) => [g.coupon, ...(g.past || [])].filter(Boolean).map((c) => ({ g, c })));
  wb.couponStatus = (c, now = Date.now()) => (c.used ? "used" : c.until <= now ? "expired" : "active");

  wb.lists = () => {
    const now = Date.now();
    const waiting = [], returned = [], expired = [];
    for (const { g, c } of wb.coupons()) {
      const s = wb.couponStatus(c, now);
      if (s === "active" && c === g.coupon) waiting.push({ g, c });
      else if (s === "used") returned.push({ g, c, days: daysBetween(c.issuedAt, c.used.at) });
      else if (s === "expired") expired.push({ g, c });
    }
    waiting.sort((a, b) => a.c.until - b.c.until);
    returned.sort((a, b) => b.c.used.at - a.c.used.at);
    expired.sort((a, b) => b.c.until - a.c.until);
    return { waiting, returned, expired };
  };

  // Har bir qaytish (ketma-ket ikki tashrif orasidagi kunlar): kupon bilan yoki kuponsiz
  wb.repeats = () => {
    const out = [];
    for (const g of Object.values(S.guests)) {
      const v = Object.values(g.visits || {}).sort((a, b) => a.at - b.at);
      for (let i = 1; i < v.length; i++) out.push({ g, at: v[i].at, days: daysBetween(v[i - 1].at, v[i].at), coupon: v[i].coupon || "", sum: v[i].sum || 0 });
    }
    return out.sort((a, b) => b.at - a.at);
  };

  wb.stats = () => {
    const now = Date.now();
    const guests = Object.values(S.guests);
    const all = wb.coupons().map((x) => x.c);
    const sent = all.filter((c) => c.sentAt);
    const used = all.filter((c) => c.used);
    const finished = all.filter((c) => c.used || c.until <= now); // natijasi ma'lum kuponlar
    const sum = used.reduce((s, c) => s + (c.used.sum || 0), 0);
    const disc = used.reduce((s, c) => s + (c.used.disc || 0), 0);
    const days = used.map((c) => daysBetween(c.issuedAt, c.used.at));
    const reps = wb.repeats();
    const week = now - 7 * DAY;
    return {
      guests: guests.length, tg: guests.filter((g) => g.chat).length, manual: guests.filter((g) => !g.chat).length,
      newWeek: guests.filter((g) => (g.createdAt || 0) >= week).length,
      issued: all.length, active: all.filter((c) => !c.used && c.until > now).length,
      sent: sent.length, returned: used.length, expired: all.filter((c) => !c.used && c.until <= now).length,
      rate: finished.length ? Math.round(used.length / finished.length * 100) : 0,
      sentRate: sent.length ? Math.round(sent.filter((c) => c.used).length / sent.length * 100) : 0,
      avgDays: days.length ? Math.round(days.reduce((s, d) => s + d, 0) / days.length * 10) / 10 : 0,
      buckets: RETURN_BUCKETS.map(([a, b, name]) => ({ name, n: days.filter((d) => d >= a && d <= b).length, all: reps.filter((r) => r.days >= a && r.days <= b).length })),
      repeat: guests.filter((g) => Object.keys(g.visits || {}).length >= 2).length, repeats: reps.length,
      companions: used.reduce((s, c) => s + Math.max(0, (c.used.guests || 1) - 1), 0),
      sum, disc, net: sum - disc, perSom: disc ? Math.round((sum - disc) / disc * 10) / 10 : 0
    };
  };

  // Ofitsiantlar: kim nechta mijozni bazaga qo'shdi va ularning nechtasi qaytdi
  wb.byWaiter = () => {
    const m = {};
    for (const g of Object.values(S.guests)) {
      const first = Object.values(g.visits || {}).sort((a, b) => a.at - b.at)[0];
      const name = g.by || first?.waiter || "";
      if (!name) continue;
      const r = (m[name] = m[name] || { name, guests: 0, back: 0 });
      r.guests++;
      if ([g.coupon, ...(g.past || [])].some((c) => c?.used)) r.back++;
    }
    return Object.values(m).sort((a, b) => b.guests - a.guests);
  };

  wb.botLink = (tableId) => {
    if (wb.info?.ok && wb.info.user) return `https://t.me/${wb.info.user}?start=t_${tableId}`;
    return act.demo ? `https://t.me/restoran_bot?start=t_${tableId}` : "";
  };

  // ---------- Ofitsiant: kuponni chekka qo'llash ----------
  // Natija: { ok, g, c } yoki { err }
  wb.check = (raw, tableId) => {
    const code = normCode(raw);
    if (!CODE_RE.test(code)) return { err: "format" };
    const g = Object.values(S.guests).find((x) => x.coupon?.code === code);
    if (!g) {
      const old = Object.values(S.guests).find((x) => (x.past || []).some((c) => c.code === code));
      return { err: old && old.past.find((c) => c.code === code).used ? "used" : old ? "expired" : "notfound", c: old?.past.find((c) => c.code === code) };
    }
    const c = g.coupon;
    if (c.used) return { err: "used", c };
    if (c.until <= Date.now()) return { err: "expired", c };
    if (c.hold && c.hold.table !== tableId && Date.now() - c.hold.at < 6 * 3600000) return { err: "busy", c };
    return { ok: true, g, c };
  };
  wb.hold = (g, tableId) => { const n = guest(g.id); if (!n?.coupon) return; n.coupon.hold = { table: tableId, at: Date.now() }; if (!openOrders(tableId).some((o) => (o.wb || []).includes(n.id))) n.scan = { table: tableId, at: Date.now() }; put(n); };
  wb.release = (gid, code) => { const n = guest(gid); if (n?.coupon?.code !== code || !n.coupon.hold) return; delete n.coupon.hold; put(n); };

  // ---------- Premium: unutilgan kuponlar tugashidan 3 kun oldin o'zi ketadi ----------
  async function autoSend() {
    const st = wb.settings();
    if (!kbot || !S.guestsLoaded || st.paused || st.auto === false || !can("winbackAuto")) return;
    const due = Object.values(S.guests).filter((g) => g.chat && couponActive(g.coupon) && !g.coupon.sentAt && g.coupon.until - Date.now() <= 3 * DAY);
    if (!due.length) return;
    // Bir nechta planshet bir vaqtda yubormasin: tasodifiy kutish va qayta tekshirish (bot ham bir kodni ikki marta yubormaydi)
    await new Promise((r) => setTimeout(r, Math.random() * 60000));
    await wb.send(due.filter((g) => !S.guests[g.id]?.coupon?.sentAt), true);
  }
  if (!act.demo) {
    setTimeout(autoSend, 20000);
    setInterval(autoSend, 30 * 60000);
    loadKey();
  }

  // ---------- Namoyish: boshqaruv paneli qanday ko'rinishini ko'rsatish uchun namuna mijozlar ----------
  wb.seedDemo = async () => {
    const now = Date.now();
    const names = ["Aziz Karimov", "Dilnoza R.", "Sardor", "Malika Yusupova", "Jasur T.", "Nodira", "Bekzod A.", "Gulnora", "Otabek", "Kamola S.", "Rustam", "Shahnoza", "Timur K.", "Zarina", "Sherzod", "Madina", "Ulugbek", "Feruza", "Anvar", "Lola"];
    const tables = S.config.tables.length ? S.config.tables : [{ id: "t1", no: "1" }];
    const dishes = (S.config.items || []).map((i) => i.name).slice(0, 12);
    const waiters = (S.config.waiters || []).map((w) => [w.first, w.last].filter(Boolean).join(" ")).filter(Boolean);
    const st = wb.settings();
    const pick = (a, i) => a[i % a.length];
    // [kun oldin tashrif, natija: "used"/"wait"/"exp", necha kunda qaytdi, telegram?]
    const plan = [[3, "used", 3, 1], [20, "used", 4, 1], [25, "used", 9, 1], [9, "used", 6, 0], [30, "used", 14, 1], [16, "used", 12, 1], [12, "used", 2, 1], [40, "used", 15, 0],
      [2, "wait", 0, 1], [5, "wait", 0, 1], [8, "wait", 0, 0], [11, "wait", 0, 1], [1, "wait", 0, 1], [13, "wait", 0, 0],
      [22, "exp", 0, 1], [28, "exp", 0, 1], [35, "exp", 0, 0], [19, "exp", 0, 1], [45, "exp", 0, 1], [17, "exp", 0, 0]];
    let i = 0;
    for (const [ago, res, back, tg] of plan) {
      const phone = `9989${pick([0, 1, 3, 7, 9], i)}${String(1000000 + ((i * 7919) % 8999999)).slice(-7)}`;
      const id = await gidOf(phone);
      const t = pick(tables, i), w = pick(waiters.length ? waiters : ["Ofitsiant"], i);
      const at = now - ago * DAY - (i % 5) * 3600000;
      const sum = 180000 + ((i * 37) % 9) * 45000;
      const g = { id, phone, name: names[i], lang: pick(["uz", "uz", "ru", "uz", "en"], i), src: tg ? "tg" : "ofitsiant", createdAt: at, visits: {}, past: [], sample: true };
      if (tg) { g.chat = 1000 + i; g.user = names[i].split(" ")[0].toLowerCase() + (i + 10); } else { g.by = w; g.consentAt = at; }
      const vid = `${t.id}-${at}`;
      g.visits[vid] = { at, table: t.no, sum, guests: 1 + (i % 4), waiter: w, items: [pick(dishes.length ? dishes : ["Osh"], i), pick(dishes.length ? dishes : ["Choy"], i + 3)] };
      const c = { code: await newCode(id, vid), pct: st.pct, days: st.days, issuedAt: at, until: at + st.days * DAY, visit: vid };
      if (tg && res !== "wait") { c.sentAt = at + Math.max(1, st.days - 3) * DAY; c.delivered = c.sentAt; }
      if (res === "exp") { c.until = Math.min(c.until, now - DAY); }
      if (res === "used") {
        const uat = at + back * DAY;
        c.used = { at: uat, sum: Math.round(sum * 1.15), disc: Math.round(sum * 1.15 * c.pct / 100), guests: 2 + (i % 3), table: pick(tables, i + 2).no, waiter: w };
        g.visits[`${t.id}-${uat}`] = { at: uat, table: pick(tables, i + 2).no, sum: c.used.sum, guests: c.used.guests, waiter: w, items: [pick(dishes.length ? dishes : ["Osh"], i + 1)], coupon: c.code };
        g.past = [c];
        g.coupon = { code: await newCode(id, `${t.id}-${uat}`), pct: st.pct, days: st.days, issuedAt: uat, until: uat + st.days * DAY, visit: `${t.id}-${uat}` };
        if (g.coupon.until <= now) g.coupon.until = now + 2 * DAY;
      } else g.coupon = c;
      S.guests[id] = g;
      i++;
    }
    try { localStorage.setItem(DEMO_KEY, JSON.stringify(S.guests)); } catch {}
    emit();
  };
  wb.clearDemo = () => { S.guests = {}; try { localStorage.removeItem(DEMO_KEY); } catch {} emit(); };

  return wb;
}
