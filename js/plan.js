// Tariflar va ularda ochiladigan funksiyalar.
//
// Tarifni egasi "Smart Menyu Egasi" ilovasida tanlaydi. U imzolangan ruxsatnoma (lic.plan) bilan planshetga
// keladi, shuning uchun restoran uni o'zi o'zgartira olmaydi. Egasi tarifni o'zgartirsa, yangi ruxsatnoma
// darhol keladi va boshqaruv oynasi o'zi yangilanadi (license.js "menyu-lic" hodisasi).
//
// Yangi funksiya qo'shish: FEATURES ga kalit va eng past tarifni yozing, kodda esa has("kalit", lic) bilan tekshiring.

// Narxlar: abonent tariflari, 08.12.2026 (1 $ = 12 101,96 so'm, Markaziy bank kursi).
// setup = boshlang'ich to'lov (qurilmalar bilan), price = oylik obuna.
export const PLANS = [
  { id: "start", name: "Start", note: "Kichik kafe va choyxonalar uchun", tablets: 2, watches: 2, buttons: 2, screen: "Monoblok", setup: 5000000, price: 1210000, usd: 100 },
  { id: "biznes", name: "Biznes", note: "O'rta restoranlar uchun", tablets: 5, watches: 5, buttons: 5, screen: "Monoblok", setup: 8000000, price: 2420000, usd: 200 },
  { id: "premium", name: "Premium", note: "Katta zal va restoranlar uchun", tablets: 10, watches: 10, buttons: 10, screen: "Kompyuter", setup: 12000000, price: 3631000, usd: 300 }
];
export const USD_RATE = 12101.96;
export const RATE_DATE = "08.12.2026";

// Eski tariflar (2026-12 gacha): "standart" endi yo'q, uning funksiyalari Start bilan bir xil edi
const LEGACY = { standart: "start" };
export const planId = (id) => LEGACY[id] || id;

// Funksiya -> u ochiladigan eng past tarif. Bu yerda yo'q funksiyalar hamma tarifda ochiq
// (18 oktabrgacha qilingan hamma narsa: menyu, oshxona, hisobotlar, xizmat haqi va h.k.).
export const FEATURES = {
  winback: { plan: "biznes", name: "Qayta sotuv: mijoz bazasi va QR kupon bilan qaytarish" },
  winbackAuto: { plan: "premium", name: "Qayta tashrif: kupon tugashidan 3 kun oldin avtomatik yuborish" }
};

const rank = (id) => PLANS.findIndex((p) => p.id === planId(id));
export const planOf = (id) => PLANS.find((p) => p.id === planId(id)) || null;

// Restoranning amaldagi tarifi. Tarifi yozilmagan eski ruxsatnoma: hamma funksiya ochiq (avval ishlab turgan
// restoranlardan hech narsa yo'qolmasin, egasi tarifni tanlagach o'zgaradi). Namoyishda ?plan=start bilan ko'rish mumkin.
export function currentPlan(lic, demo = false) {
  if (demo) {
    const q = new URLSearchParams(location.search).get("plan");
    return planOf(q) ? q : "premium";
  }
  return planOf(lic?.plan) ? planId(lic.plan) : "premium";
}

export function has(feature, planId) {
  const f = FEATURES[feature];
  if (!f) return true;
  return rank(planId) >= rank(f.plan);
}

// Funksiya ochiladigan tarif nomi: "Biznes"
export const needPlan = (feature) => planOf(FEATURES[feature]?.plan)?.name || "";
