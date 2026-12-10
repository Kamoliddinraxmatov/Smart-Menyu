// Umumiy yordamchi funksiyalar: format, brend ranglari, ovoz, bildirishnomalar.

// Ofitsiant sahifasidan boshqa sahifaga o'tilsa, kirgan ofitsiant unutiladi: keyingi safar ism va PIN so'raladi
if (!/waiter\.html$/.test(location.pathname)) {
  try { Object.keys(sessionStorage).filter((k) => k.startsWith("menyu.waiter.")).forEach((k) => sessionStorage.removeItem(k)); } catch {}
}
// Boshqaruvdan chiqilsa, keyingi kirishda parol yana so'raladi
if (!/admin\.html$/.test(location.pathname)) {
  try { Object.keys(sessionStorage).filter((k) => k.startsWith("menyu.admin.")).forEach((k) => sessionStorage.removeItem(k)); } catch {}
}

export function getRid() {
  const p = new URLSearchParams(location.search);
  let rid = (p.get("r") || "").trim();
  if (!rid) { try { rid = localStorage.getItem("menyu.rid") || ""; } catch {} }
  rid = (rid || "demo").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40) || "demo";
  try { localStorage.setItem("menyu.rid", rid); } catch {}
  return rid;
}

export function link(page, rid) {
  return `${page}?r=${encodeURIComponent(rid)}`;
}

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function money(n, cur = "so'm") {
  return `${Math.round(n || 0).toLocaleString("ru-RU").replace(/,/g, " ")} ${cur}`;
}

export function fullName(w) {
  return w ? `${w.first || ""} ${w.last || ""}`.trim() : "";
}

export function initials(w) {
  return w ? `${(w.first || "?")[0] || ""}${(w.last || "")[0] || ""}`.toUpperCase() : "?";
}

export function mins(ms) {
  return Math.max(0, Math.floor(ms / 60000));
}

export function ago(ts) {
  const m = mins(Date.now() - ts);
  if (m < 1) return "hozir";
  if (m < 60) return `${m} daq`;
  return `${Math.floor(m / 60)} soat ${m % 60} daq`;
}

export function clock(ts = Date.now()) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function shortNo(order) {
  return (order.no || order.id.slice(-4)).toString().toUpperCase();
}

export function orderTotal(order) {
  return (order.items || []).reduce((s, it) => s + it.price * it.qty, 0);
}

// Hex rangni ochroq/to'qroq qilish
function shade(hex, amt) {
  let c = hex.replace("#", "");
  if (c.length === 3) c = c.split("").map((x) => x + x).join("");
  const n = parseInt(c, 16);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v + (amt < 0 ? v * amt : (255 - v) * amt))));
  const r = f((n >> 16) & 255), g = f((n >> 8) & 255), b = f(n & 255);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

function hexRgb(hex) {
  let c = hex.replace("#", "");
  if (c.length === 3) c = c.split("").map((x) => x + x).join("");
  const n = parseInt(c, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const lum = ([r, g, b]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

export function applyBrand(restaurant) {
  const color = /^#[0-9a-f]{3,6}$/i.test(restaurant?.color || "") ? restaurant.color : "#B4232A";
  const root = document.documentElement.style;
  const rgb = hexRgb(color);
  const L = lum(rgb);
  // Qorong'i fonda o'qiladigan ochroq varianti (to'q ranglar ko'proq ochiladi)
  const light = shade(color, L < 0.25 ? 0.55 : L < 0.45 ? 0.35 : 0.12);
  root.setProperty("--brand", color);
  root.setProperty("--brand-dark", shade(color, -0.25));
  root.setProperty("--brand-soft", shade(color, 0.88));
  root.setProperty("--brand-mid", shade(color, 0.6));
  root.setProperty("--brand-light", light);
  root.setProperty("--brand-rgb", rgb.join(","));
  root.setProperty("--brand-light-rgb", hexRgb(light).join(","));
  root.setProperty("--brand-ink", L > 0.6 ? "#1A140C" : "#fff");
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = color;
}

export function logoHtml(restaurant, cls = "logo") {
  if (restaurant?.logo) return `<img class="${cls}" src="${esc(restaurant.logo)}" alt="">`;
  const letter = (restaurant?.name || "M").trim()[0] || "M";
  return `<span class="${cls} logo-letter">${esc(letter.toUpperCase())}</span>`;
}

// Restoranning o'z brendi: muqova rasmi, katta logo, nom shrifti, bezak chizig'i.
// Muqova yuklanmagan bo'lsa, birinchi bo'lim rasmi restoran rangida bo'yaladi.
export const BRAND_FONTS = [
  ["classic", "Klassik"],
  ["modern", "Zamonaviy"],
  ["elegant", "Nafis"]
];
export function brandCover(cfg) {
  const u = cfg?.restaurant?.cover || (cfg?.categories || []).find((c) => c.hero)?.hero || "";
  if (!u) return "";
  try { return u.startsWith("data:") ? u : new URL(u, location.href).href; } catch { return u; }
}
export function brandHero(cfg, { kicker = "", extra = "", cls = "" } = {}) {
  const r = cfg.restaurant || {};
  const font = BRAND_FONTS.some(([k]) => k === r.font) ? r.font : "classic";
  const cover = brandCover(cfg);
  return `<section class="bh bh-${font} ${cls}">
    <div class="bh-cover"${cover ? ` style="background-image:url('${esc(cover)}')"` : ""}></div>
    <div class="bh-in">
      <div class="bh-logo">${logoHtml(r, "bh-l")}</div>
      ${kicker ? `<small class="bh-kicker">${esc(kicker)}</small>` : ""}
      <h1 class="bh-name">${esc(r.name || "")}</h1>
      <div class="bh-orn"><i></i><b></b><i></i></div>
      ${r.slogan ? `<p class="bh-slogan">${esc(r.slogan)}</p>` : ""}
      ${extra}
    </div>
  </section>`;
}
export const poweredBy = () => `<div class="powered">Powered by <b>Smart Menyu</b></div>`;

export function itemVisual(item, cls = "thumb") {
  if (item.img) return `<div class="${cls}" style="background-image:url('${esc(item.img)}')"></div>`;
  return `<div class="${cls} thumb-emoji"><span>${esc(item.emoji || "🍽️")}</span></div>`;
}

// --- Ovoz (Web Audio) ---
let audioCtx = null;
// Boshqaruv paroli: kamida 6 belgi, lotin harflari va raqamlar, kamida 1 ta bosh harf va 1 ta raqam (masalan Kamoliddin1234)
export const ADMIN_PASS_RULE = "Kamida 6 belgi: bosh harf va raqam bo'lsin (masalan Kamoliddin1234)";
export const adminPassOk = (v) => /^[A-Za-z0-9]{6,30}$/.test(v) && /[A-Z]/.test(v) && /\d/.test(v);

export function unlockAudio() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
  } catch {}
}
export const audioReady = () => !!audioCtx && audioCtx.state === "running";
export function chime(kind = "new") {
  // Android ilovada ovoz uchun bosish shart emas: kontekst yo'q bo'lsa yaratamiz, uxlab qolgan bo'lsa uyg'otamiz
  if (!audioCtx || audioCtx.state === "suspended") unlockAudio();
  if (!audioCtx) return;
  const notes = kind === "ready" ? [784, 988, 1319] : kind === "error" ? [300, 200] : [660, 880, 660, 880];
  const step = kind === "ready" ? 0.16 : 0.12;
  const t0 = audioCtx.currentTime;
  notes.forEach((f, i) => {
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = "sine";
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t0 + i * step);
    g.gain.exponentialRampToValueAtTime(0.35, t0 + i * step + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * step + step * 1.6);
    o.connect(g).connect(audioCtx.destination);
    o.start(t0 + i * step);
    o.stop(t0 + i * step + step * 1.8);
  });
}

export function vibrate(pattern = [200, 100, 200]) {
  try { navigator.vibrate?.(pattern); } catch {}
}

// Ekran o'chib qolmasligi uchun (planshet va oshxona ekrani)
let wakeLock = null;
export async function keepAwake() {
  try {
    if ("wakeLock" in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
    }
  } catch {}
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && wakeLock === null) keepAwake(); });

// --- Toast xabarlar ---
export function toast(html, { kind = "info", timeout = 3500, onClick } = {}) {
  let wrap = document.getElementById("toasts");
  if (!wrap) {
    wrap = document.createElement("div");
    wrap.id = "toasts";
    document.body.appendChild(wrap);
  }
  const t = document.createElement("div");
  t.className = `toast toast-${kind}`;
  t.innerHTML = html;
  if (onClick) { t.style.cursor = "pointer"; t.addEventListener("click", () => { onClick(); t.remove(); }); }
  wrap.appendChild(t);
  requestAnimationFrame(() => t.classList.add("show"));
  if (timeout) setTimeout(() => { t.classList.remove("show"); setTimeout(() => t.remove(), 300); }, timeout);
  return t;
}

// --- Modal oyna ---
export function modal(html, { onMount, wide = false, closable = true } = {}) {
  const back = document.createElement("div");
  back.className = "modal-back";
  back.innerHTML = `<div class="modal ${wide ? "modal-wide" : ""}" role="dialog">${html}</div>`;
  document.body.appendChild(back);
  requestAnimationFrame(() => back.classList.add("show"));
  const close = () => { back.classList.remove("show"); setTimeout(() => back.remove(), 200); };
  if (closable) back.addEventListener("click", (e) => { if (e.target === back) close(); });
  back.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", close));
  onMount?.(back.querySelector(".modal"), close);
  return close;
}

export function confirmBox(text, okText = "Ha", { danger = false } = {}) {
  return new Promise((resolve) => {
    modal(`
      <div class="modal-body"><p class="confirm-text">${text}</p></div>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close>Bekor qilish</button>
        <button class="btn ${danger ? "btn-danger" : "btn-primary"}" data-ok>${okText}</button>
      </div>`, {
      onMount(m, close) {
        m.querySelector("[data-ok]").addEventListener("click", () => { resolve(true); close(); });
        m.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => resolve(false)));
      }
    });
  });
}

export function connBadge(online) {
  return `<span class="conn ${online ? "on" : "off"}" title="${online ? "Ulangan" : "Aloqa yo'q, qayta ulanmoqda"}"><i></i>${online ? "Onlayn" : "Aloqa yo'q"}</span>`;
}

// Faylni rasm sifatida o'qish. blob: emas, data: ishlatamiz: ba'zi ilova ichidagi oynalar blob: rasmlarni bloklaydi
export function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(new Error("read"));
    fr.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("decode"));
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

// Rasmni kichraytirib dataURL qilish (logo va bo'lim rasmlari uchun)
export async function fileToDataUrl(file, max = 360, quality = 0.78) {
  const img = await loadImageFile(file);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k);
  c.height = Math.round(img.height * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  const png = file.type === "image/png" || file.type === "image/svg+xml";
  return c.toDataURL(png ? "image/png" : "image/jpeg", quality);
}

// Rasmni qirqish oynasi: ramka ichida suring, kattalashtiring (ikki barmoq yoki polzunok), "Qirqish" bosing.
// Natija: ratio nisbatdagi JPEG dataURL; bekor qilinsa null.
export async function cropImage(file, { ratio = 4 / 3, outW = 800, quality = 0.75, title = "Rasmni qirqish" } = {}) {
  let img;
  try { img = await loadImageFile(file); }
  catch { toast("Bu rasmni ochib bo'lmadi. JPG yoki PNG rasm tanlang.", { kind: "error", timeout: 5000 }); return null; }
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    modal(`
      <div class="modal-head"><h3>${title}</h3><button class="icon-btn" data-close>✕</button></div>
      <div class="modal-body">
        <div class="crop-stage" style="aspect-ratio:${ratio}"><img class="crop-img" alt="" draggable="false"><div class="crop-grid"></div></div>
        <div class="crop-zoom"><span>−</span><input type="range" id="cz" min="1" max="4" step="0.01" value="1"><span>+</span></div>
        <p class="muted small center">Rasmni barmoq bilan suring, kattalashtirish uchun polzunokni yoki ikki barmoqni ishlating.</p>
      </div>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close>Bekor qilish</button>
        <button class="btn btn-primary btn-lg" id="cropOk">✂ Qirqish</button>
      </div>`, {
      wide: true,
      onMount(m, close) {
        // Fon bosilib yopilsa ham natija qaytsin
        m.parentElement.addEventListener("click", (e) => { if (e.target === m.parentElement) { window.removeEventListener("resize", layout); finish(null); } });
        const stage = m.querySelector(".crop-stage");
        const el = m.querySelector(".crop-img");
        const zr = m.querySelector("#cz");
        el.src = img.src;
        let W = 0, H = 0, base = 1, z = 1, x = 0, y = 0;
        const s = () => base * z;
        const clamp = () => {
          x = Math.min(0, Math.max(W - img.width * s(), x));
          y = Math.min(0, Math.max(H - img.height * s(), y));
        };
        const paint = () => { clamp(); el.style.width = img.width * s() + "px"; el.style.height = img.height * s() + "px"; el.style.transform = `translate(${x}px, ${y}px)`; };
        const zoomTo = (nz, cx = W / 2, cy = H / 2) => {
          nz = Math.min(4, Math.max(1, nz));
          const px = (cx - x) / s(), py = (cy - y) / s();
          z = nz; x = cx - px * s(); y = cy - py * s();
          zr.value = z; paint();
        };
        const layout = () => {
          const r = stage.getBoundingClientRect();
          const px = W ? (W / 2 - x) / s() : img.width / 2, py = H ? (H / 2 - y) / s() : img.height / 2;
          W = r.width; H = r.height; base = Math.max(W / img.width, H / img.height);
          x = W / 2 - px * s(); y = H / 2 - py * s(); paint();
        };
        requestAnimationFrame(layout);
        window.addEventListener("resize", layout);
        zr.addEventListener("input", () => zoomTo(Number(zr.value)));
        const pts = new Map();
        let pinch = null;
        stage.addEventListener("pointerdown", (e) => { stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); pinch = null; });
        stage.addEventListener("pointermove", (e) => {
          const p = pts.get(e.pointerId); if (!p) return;
          if (pts.size === 1) { x += e.clientX - p.x; y += e.clientY - p.y; pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); paint(); return; }
          pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const [a, b] = [...pts.values()];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          const r = stage.getBoundingClientRect();
          const cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top;
          if (pinch) zoomTo(pinch.z * d / pinch.d, cx, cy); else pinch = { d, z };
        });
        const up = (e) => { pts.delete(e.pointerId); pinch = null; };
        stage.addEventListener("pointerup", up); stage.addEventListener("pointercancel", up);
        stage.addEventListener("wheel", (e) => { e.preventDefault(); const r = stage.getBoundingClientRect(); zoomTo(z * (e.deltaY < 0 ? 1.08 : 0.93), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
        m.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => { window.removeEventListener("resize", layout); finish(null); }));
        m.querySelector("#cropOk").addEventListener("click", () => {
          const outH = Math.round(outW / ratio);
          const c = document.createElement("canvas");
          c.width = outW; c.height = outH;
          const ctx = c.getContext("2d");
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(img, -x / s(), -y / s(), W / s(), H / s(), 0, 0, outW, outH);
          window.removeEventListener("resize", layout);
          finish(c.toDataURL("image/jpeg", quality));
          close();
        });
      }
    });
  });
}

export function registerSW() {
  if (window.MENYU_DEMO) return;
  try {
    if ("serviceWorker" in navigator && location.protocol === "https:") {
      // Sayt yangilansa, ochilgan zahoti bir marta qayta yuklab, yangi versiyani ko'rsatamiz
      const had = !!navigator.serviceWorker.controller, t0 = Date.now();
      navigator.serviceWorker.addEventListener("controllerchange", () => { if (had && Date.now() - t0 < 15000) location.reload(); });
      navigator.serviceWorker.register("sw.js").then((r) => r.update()).catch(() => {});
    }
  } catch {}
}

// Faylni saqlash: brauzerda yuklab olish, Android ilovada esa "Ulashish" oynasi (Telegram, Drive, Fayllar...)
export async function saveFile(name, text, mime = "text/plain") {
  const P = window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins;
  if (P?.Filesystem && P?.Share) {
    try {
      const r = await P.Filesystem.writeFile({ path: name, data: text, directory: "CACHE", encoding: "utf8" });
      await P.Share.share({ title: name, files: [r.uri] });
      return true;
    } catch (e) {
      if (!/cancel/i.test(String(e?.message || e))) toast("Faylni saqlab bo'lmadi", { kind: "error" });
      return false;
    }
  }
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
}
