let PRODUCTS = [];
let NEW_PRODUCTS = [];
let newProductsLoadState = "loading";

const localeConfig = window.APP_LOCALES;
const localeOptions = new Map(localeConfig.locales.map((locale) => [locale.id, locale]));
const supportedLocales = new Set(localeOptions.keys());
const localeStorageKey = "attar-locale";
const customerStorageKey = "attar-customer-profile";

function initialLocale() {
  try {
    const saved = localStorage.getItem(localeStorageKey);
    if (supportedLocales.has(saved)) return saved;
  } catch { /* storage may be unavailable */ }
  return "uz-Cyrl";
}

let currentLocale = initialLocale();
let activeGender = "all";
let searchTerm = "";
let activeProductDetailId = null;
let productDetailReturnFocus = null;
const selectedSizes = {};
const currentLocaleInfo = () => localeOptions.get(currentLocale) || localeOptions.get("uz");
const currentStrings = () => localeConfig.strings[currentLocale] || localeConfig.strings.uz;
const t = (key, values = {}) => {
  let text = currentStrings()[key] ?? localeConfig.strings.uz[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ""));
};
const profileChoiceCopy = {
  "uz-Cyrl": { question: "Ботдаги маълумотлардан фойдаланилсинми?", yes: "Ҳа, ботдаги маълумотлар", custom: "Бошқа исм ёки телефон" },
  uz: { question: "Botdagi ma’lumotlardan foydalanilsinmi?", yes: "Ha, botdagi ma’lumotlar", custom: "Boshqa ism yoki telefon" },
  ru: { question: "Использовать данные из бота?", yes: "Да, данные из бота", custom: "Другое имя или телефон" },
  en: { question: "Use the details saved in the bot?", yes: "Yes, use bot details", custom: "Enter another name or phone" },
  zh: { question: "使用机器人中保存的信息吗？", yes: "是，使用机器人信息", custom: "输入其他姓名或电话" },
};
const adminNotificationCopy = {
  "uz-Cyrl": "Буюртма #{id} сақланди, аммо админга хабар бормади. Сават сақланди. Қайта уриниб кўринг.",
  uz: "Buyurtma #{id} saqlandi, lekin adminga xabar bormadi. Savat saqlandi. Qayta urinib ko‘ring.",
  ru: "Заказ #{id} сохранён, но администратор не получил уведомление. Корзина сохранена. Попробуйте ещё раз.",
  en: "Order #{id} was saved, but no admin was notified. Your cart is preserved. Please retry.",
  zh: "订单 #{id} 已保存，但管理员未收到通知。购物车已保留，请重试。",
};
function applyProfileChoiceCopy() {
  const copy = profileChoiceCopy[currentLocale] || profileChoiceCopy.uz;
  document.querySelectorAll("[data-profile-text]").forEach((element) => {
    element.textContent = copy[element.dataset.profileText] || "";
  });
}
const productText = (product, field) => product[field] || "";
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[character]));
const money = (amount) => `${new Intl.NumberFormat(currentLocaleInfo().number).format(amount)} ${currentLocaleInfo().currency}`;
const grid = document.querySelector("#product-grid");
const heroArt = document.querySelector("#hero-art");
const newProductGrid = document.querySelector("#new-product-grid");
const newProductsStatus = document.querySelector("#new-products-status");
const customerOrdersTrigger = document.querySelector("#customer-orders-trigger");
const customerOrdersPanel = document.querySelector("#customer-orders");
const customerOrdersFeedback = document.querySelector("#customer-orders-feedback");
const customerOrderList = document.querySelector("#customer-order-list");
const customerOrderDetail = document.querySelector("#customer-order-detail");
const courierPanel = document.querySelector("#courier-panel");
const courierFeedback = document.querySelector("#courier-feedback");
const courierOrderList = document.querySelector("#courier-order-list");
const courierRefresh = document.querySelector("#courier-refresh");
const adminOrderList = document.querySelector("#admin-order-list");
const adminOrdersFeedback = document.querySelector("#admin-orders-feedback");
const cartBar = document.querySelector("#cart-bar");
const overlay = document.querySelector("#overlay");
const confirmationOverlay = document.querySelector("#confirmation-overlay");
const confirmationNumber = document.querySelector("#confirmation-number");
const confirmationPayment = document.querySelector("#confirmation-payment");
const productDetailOverlay = document.querySelector("#product-detail-overlay");
const productDetailTitle = document.querySelector("#product-detail-title");
const productDetailImage = document.querySelector("#product-detail-image");
const productDetailDescription = document.querySelector("#product-detail-description");
const productDetailStock = document.querySelector("#product-detail-stock");
const productDetailSizes = document.querySelector("#product-detail-sizes");
const productDetailSizeLabel = document.querySelector("#product-detail-size-label");
const productDetailPrice = document.querySelector("#product-detail-price");
const productDetailAdd = document.querySelector("#product-detail-add");
const naborOverlay = document.querySelector("#nabor-overlay");
const naborSlots = document.querySelector("#nabor-slots");
const naborSelectedProducts = document.querySelector("#nabor-selected-products");
const naborGrid = document.querySelector("#nabor-grid");
const naborStatus = document.querySelector("#nabor-status");
const naborTotalEl = document.querySelector("#nabor-total");
const naborSavingEl = document.querySelector("#nabor-saving");
const naborAddBtn = document.querySelector("#nabor-add-btn");
const naborSearchInput = document.querySelector("#nabor-search");
const form = document.querySelector("#checkout-form");
const profileChoice = document.querySelector("#profile-choice");
const profileFields = document.querySelector("#customer-fields");
const savedProfileSummary = document.querySelector("#saved-profile-summary");
const telegramPaymentChoice = document.querySelector("#telegram-choice");
const themeToggle = document.querySelector("#theme-toggle");
const languageTrigger = document.querySelector("#language-trigger");
const languageMenu = document.querySelector("#language-menu");
const siteMenuTrigger = document.querySelector("#site-menu-trigger");
const siteNav = document.querySelector("#site-nav");
const adminTrigger = document.querySelector("#admin-trigger");
const adminPanel = document.querySelector("#admin-panel");
const adminProductList = document.querySelector("#admin-product-list");
const adminProductSearch = document.querySelector("#admin-product-search");
const adminFeedback = document.querySelector("#admin-feedback");
const adminTopViewed = document.querySelector("#admin-top-viewed");
const adminAnalyticsUserTotal = document.querySelector("#admin-analytics-user-total");
const adminUserList = document.querySelector("#admin-user-list");
const adminUserCount = document.querySelector("#admin-user-count");
const adminUserSearch = document.querySelector("#admin-user-search");
const adminUsersPrev = document.querySelector("#admin-users-prev");
const adminUsersNext = document.querySelector("#admin-users-next");
const adminUsersPage = document.querySelector("#admin-users-page");
const adminProductOverlay = document.querySelector("#admin-product-overlay");
const adminProductForm = document.querySelector("#admin-product-form");
const adminProductTitle = document.querySelector("#admin-product-title");
const adminProductImage = document.querySelector("#admin-product-image");
const adminImageOptional = document.querySelector("#admin-image-optional");
const adminFormError = document.querySelector("#admin-form-error");
const adminSaveButton = document.querySelector("#admin-product-save");
const chatTrigger = document.querySelector("#chat-trigger");
const chatWidget = document.querySelector("#chat-widget");
const chatClose = document.querySelector("#chat-close");
const chatMessages = document.querySelector("#chat-messages");
const chatError = document.querySelector("#chat-error");
const chatForm = document.querySelector("#chat-form");
const chatInput = document.querySelector("#chat-input");
const chatSend = document.querySelector("#chat-send");
const cart = loadCart();
const nabors = loadNabors();
const naborDraft = { paidIds: [], freeId: null, query: "" };
const telegramWebApp = window.Telegram?.WebApp;
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const HERO_IMAGE_ROTATION_MS = 30_000;
const HERO_IMAGE_REFRESH_MS = 5 * 60_000;
const CATALOG_REFRESH_MS = 60_000;
let heroImagePool = [];
let heroImageIndex = -1;
let isAdmin = false;
let isCourier = false;
let adminProducts = [];
let chatSendInProgress = false;
let customerOrderSummaries = [];
let activeCustomerOrderId = "";
let activeCustomerOrder = null;
let customerOrdersLoadState = "idle";
let customerOrdersPollTimer = null;
let courierAvailableOrders = [];
let courierAssignedOrders = [];
let courierLocationWatchId = null;
let sharedCourierOrderIds = new Set();
let lastCourierLocationSentAt = 0;
let adminDeliveryOrders = [];
let adminDeliveryCouriers = [];
let editingProductId = null;
let adminUserPage = 0;
let adminUserTotal = 0;
let adminIdentityChecked = false;
const VIEWED_PRODUCTS_SESSION_KEY = "attar-viewed-products-v1";
const viewedProductIds = loadViewedProductIds();
let pendingProductViewEvents = [];
let productViewSendTimer;
let productViewObserver;
let adminUserSearchTimer;
let toastTimer;
let closeTimer;
let checkoutIdempotencyKey = null;
let checkoutFingerprint = "";
try {
  checkoutIdempotencyKey = sessionStorage.getItem("attar-checkout-key");
  checkoutFingerprint = sessionStorage.getItem("attar-checkout-fingerprint") || "";
} catch { /* storage may be unavailable */ }

const ICONS = {
  plus: [[12, 5, 12, 19], [5, 12, 19, 12]],
  minus: [[9, 12, 15, 12], [5, 12, 19, 12]],
  check: [[5, 12.5, 10, 17.5], [10, 17.5, 19.5, 7]],
};
const MORPH_MS = 90;

function idempotencyKeyFor(payload) {
  const fingerprint = JSON.stringify(payload);
  if (!checkoutIdempotencyKey || checkoutFingerprint !== fingerprint) {
    checkoutIdempotencyKey = crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    checkoutFingerprint = fingerprint;
    try {
      sessionStorage.setItem("attar-checkout-key", checkoutIdempotencyKey);
      sessionStorage.setItem("attar-checkout-fingerprint", checkoutFingerprint);
    } catch { /* storage may be unavailable */ }
  }
  return checkoutIdempotencyKey;
}

function drawIcon(svg, coordinates) {
  svg.querySelectorAll("path").forEach((path, index) => {
    const [x1, y1, x2, y2] = coordinates[index];
    path.setAttribute("d", `M${x1} ${y1}L${x2} ${y2}`);
  });
  svg._coordinates = coordinates;
}

function setIcon(svg, name, animate = true) {
  const target = ICONS[name];
  if (!svg || !target) return;
  const from = svg._coordinates;
  cancelAnimationFrame(svg._animationFrame);
  if (!from || !animate || reduceMotion) return drawIcon(svg, target);
  const start = performance.now();
  const step = (now) => {
    const progress = Math.min((now - start) / MORPH_MS, 1);
    const eased = 1 - (1 - progress) ** 3;
    drawIcon(svg, target.map((segment, index) => segment.map(
      (value, point) => from[index][point] + (value - from[index][point]) * eased,
    )));
    if (progress < 1) svg._animationFrame = requestAnimationFrame(step);
  };
  svg._animationFrame = requestAnimationFrame(step);
}

const iconSvg = (name) => `<svg class="ico" data-icon="${name}" viewBox="0 0 24 24" aria-hidden="true"><path/><path/></svg>`;

function initIcons(root = document) {
  root.querySelectorAll("svg.ico[data-icon]").forEach((svg) => setIcon(svg, svg.dataset.icon, false));
}

function applyLocale() {
  document.documentElement.lang = currentLocaleInfo().lang;
  const titles = {
    "uz-Cyrl": "Attar Alii | Атирлар", uz: "Attar Alii | Atirlar",
    ru: "Attar Alii | Ароматы", en: "Attar Alii | Fragrances", zh: "Attar Alii | 香水",
  };
  document.title = titles[currentLocale] || titles.uz;
  document.querySelectorAll("[data-i18n]").forEach((element) => {
    element.textContent = t(element.dataset.i18n);
  });
  document.querySelectorAll("[data-i18n-html]").forEach((element) => {
    element.innerHTML = t(element.dataset.i18nHtml);
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((element) => {
    element.placeholder = t(element.dataset.i18nPlaceholder);
  });
  document.querySelectorAll("[data-i18n-aria]").forEach((element) => {
    element.setAttribute("aria-label", t(element.dataset.i18nAria));
  });
  applyProfileChoiceCopy();
  const localeInfo = currentLocaleInfo();
  document.querySelector("#language-code").textContent = localeInfo.code;
  document.querySelector("#language-name").textContent = localeInfo.name;
  languageMenu.querySelectorAll("[data-locale]").forEach((button) => {
    const selected = button.dataset.locale === currentLocale;
    button.setAttribute("aria-checked", String(selected));
    button.classList.toggle("selected", selected);
  });
  renderProducts();
  renderNewProducts();
  renderCustomerOrders();
  renderCourierOrders();
  renderAdminOrders();
  renderCart();
  if (!productDetailOverlay.hidden) renderProductDetail(activeProductDetailId);
  if (!naborOverlay.hidden) renderNaborModal();
  applyColorScheme();
}

function setSiteMenu(open) {
  if (!siteMenuTrigger || !siteNav) return;
  siteNav.hidden = !open;
  siteMenuTrigger.setAttribute("aria-expanded", String(open));
}

if (siteMenuTrigger && siteNav) {
  siteMenuTrigger.addEventListener("click", () => setSiteMenu(siteNav.hidden));
  siteNav.addEventListener("click", (event) => {
    if (event.target.closest("a")) setSiteMenu(false);
  });
}

function setLanguageMenu(open) {
  languageMenu.hidden = !open;
  languageTrigger.setAttribute("aria-expanded", String(open));
  if (open) languageMenu.querySelector(`[data-locale="${currentLocale}"]`)?.focus();
}

function persistLanguagePreference() {
  if (!telegramWebApp?.initData) return;
  fetch("/api/customer/language", {
    method: "POST",
    headers: { ...adminHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({ language: currentLocale === "uz-Cyrl" ? "uz" : currentLocale }),
  }).catch(() => { /* local preference remains available when the profile API is offline */ });
}

languageTrigger.addEventListener("click", () => setLanguageMenu(languageMenu.hidden));
languageMenu.addEventListener("click", (event) => {
  const option = event.target.closest("[data-locale]");
  if (!option) return;
  currentLocale = option.dataset.locale;
  try { localStorage.setItem(localeStorageKey, currentLocale); } catch { /* storage may be unavailable */ }
  setLanguageMenu(false);
  applyLocale();
  persistLanguagePreference();
});
document.addEventListener("click", (event) => {
  if (!event.target.closest(".language-picker")) setLanguageMenu(false);
  if (!event.target.closest(".site-menu")) setSiteMenu(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (!confirmationOverlay.hidden) {
    closeOrderConfirmation();
    return;
  }
  if (!chatWidget.hidden) {
    closeChatWidget();
    return;
  }
  if (!productDetailOverlay.hidden) {
    closeProductDetail();
    return;
  }
  if (siteNav && !siteNav.hidden) {
    setSiteMenu(false);
    siteMenuTrigger?.focus();
    return;
  }
  if (!languageMenu.hidden) {
    setLanguageMenu(false);
    languageTrigger.focus();
  }
});

themeToggle.addEventListener("click", () => {
  const nextTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  try { localStorage.setItem("attar-theme", nextTheme); } catch { /* storage may be unavailable */ }
  applyColorScheme();
});

function loadCart() {
  try {
    const saved = JSON.parse(localStorage.getItem("attar-cart") || "{}");
    return Object.fromEntries(Object.entries(saved).filter(([, quantity]) => Number.isInteger(quantity) && quantity > 0 && quantity <= 20));
  } catch {
    return {};
  }
}

function saveCart() {
  try { localStorage.setItem("attar-cart", JSON.stringify(cart)); } catch { /* storage may be unavailable */ }
}

function loadNabors() {
  try {
    const saved = JSON.parse(localStorage.getItem("attar-nabors") || "[]");
    if (!Array.isArray(saved)) return [];
    return saved.filter((nabor) =>
      nabor && Array.isArray(nabor.paidIds) && nabor.paidIds.length === 5
      && new Set(nabor.paidIds).size === 5
      && typeof nabor.freeId === "string" && !nabor.paidIds.includes(nabor.freeId),
    );
  } catch {
    return [];
  }
}

function saveNabors() {
  try { localStorage.setItem("attar-nabors", JSON.stringify(nabors)); } catch { /* storage may be unavailable */ }
}

function loadViewedProductIds() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(VIEWED_PRODUCTS_SESSION_KEY) || "[]");
    return new Set(Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

function flushProductViewEvents() {
  if (!pendingProductViewEvents.length || !telegramWebApp?.initData) return;
  const events = pendingProductViewEvents.splice(0, 25);
  fetch("/api/product-views", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Telegram-Init-Data": telegramWebApp.initData,
    },
    body: JSON.stringify({ events }),
    keepalive: true,
  }).then((response) => {
    if (!response.ok) throw new Error("View tracking request failed.");
    if (pendingProductViewEvents.length) window.setTimeout(flushProductViewEvents, 0);
  }).catch(() => {
    pendingProductViewEvents.unshift(...events);
    window.setTimeout(flushProductViewEvents, 15000);
  });
}

function observeVisibleProductCards() {
  if (!window.IntersectionObserver || !adminIdentityChecked || isAdmin || !telegramWebApp?.initData) return;
  productViewObserver?.disconnect();
  productViewObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting || entry.intersectionRatio < 0.5) continue;
      const productId = entry.target.dataset.productView;
      if (!productId || viewedProductIds.has(productId)) continue;
      viewedProductIds.add(productId);
      pendingProductViewEvents.push({
        event_id: crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        product_id: productId,
      });
      productViewObserver.unobserve(entry.target);
    }
    try { sessionStorage.setItem(VIEWED_PRODUCTS_SESSION_KEY, JSON.stringify([...viewedProductIds])); } catch { /* session storage may be unavailable */ }
    clearTimeout(productViewSendTimer);
    productViewSendTimer = window.setTimeout(flushProductViewEvents, 400);
  }, { threshold: [0.5] });
  document.querySelectorAll(".product-grid .product-card[data-product-view]").forEach((card) => {
    if (!viewedProductIds.has(card.dataset.productView)) productViewObserver.observe(card);
  });
}

function setHeroImagePool(products) {
  const currentProductId = heroArt.dataset.productId;
  heroImagePool = products
    .filter((product) => product && product.is_available !== false && typeof product.id === "string" && typeof product.name === "string"
      && typeof product.image === "string" && product.image)
    .map(({ id, name, image }) => ({ id, name, image }));
  heroImageIndex = heroImagePool.findIndex((product) => product.id === currentProductId);
}

function rotateHeroImage() {
  if (document.hidden || heroImagePool.length < 2) return;
  heroImageIndex = (heroImageIndex + 1) % heroImagePool.length;
  const product = heroImagePool[heroImageIndex];
  if (product.id === heroArt.dataset.productId) return;

  const preload = new Image();
  preload.onload = () => {
    heroArt.classList.add("is-switching");
    window.setTimeout(() => {
      heroArt.src = product.image;
      heroArt.alt = product.name;
      heroArt.dataset.productId = product.id;
      requestAnimationFrame(() => heroArt.classList.remove("is-switching"));
    }, reduceMotion ? 0 : 160);
  };
  preload.src = product.image;
}

async function refreshHeroImagePool() {
  try {
    const response = await fetch("/api/products", { cache: "no-store" });
    const result = await response.json();
    if (response.ok && Array.isArray(result.products)) {
      const availableProducts = result.products.filter((product) =>
        product && product.is_available !== false && typeof product.id === "string"
        && typeof product.name === "string"
        && typeof product.image === "string"
        && (product.image.startsWith("/api/products/") || product.image.startsWith("/assets/")),
      );
      setHeroImagePool(availableProducts);
    }
  } catch { /* keep the last known image pool while offline */ }
}
async function loadProductCatalog() {
  try {
    const response = await fetch("/api/products", { cache: "no-store" });
    const result = await response.json();
    if (response.ok && Array.isArray(result.products)) {
      const products = result.products.filter((product) =>
        product && /^[a-zA-Z0-9_-]{1,64}$/.test(product.id)
        && typeof product.name === "string" && product.prices && typeof product.prices === "object"
        && Object.entries(product.prices).some(([size, price]) => ["10", "20", "30", "50", "100"].includes(size) && Number.isSafeInteger(price) && price > 0),
      ).map((product) => ({
        ...product,
        gender: ["men", "women", "unisex"].includes(product.gender) ? product.gender : null,
        image: typeof product.image === "string" && (product.image.startsWith("/api/products/") || product.image.startsWith("/assets/")) ? product.image : "",
      }));
      PRODUCTS = products;
      setHeroImagePool(products);
    }
  } catch { /* use the bundled catalog when the API is unavailable */ }
  const availableIds = new Set(PRODUCTS.map((product) => product.id));
  let cartChanged = false;
  Object.keys(cart).forEach((key) => {
    const separator = key.lastIndexOf(":");
    const id = key.slice(0, separator);
    const size = key.slice(separator + 1);
    const product = PRODUCTS.find((item) => item.id === id);
    if (separator < 0 || !availableIds.has(id) || product?.is_available === false || !product?.prices?.[size]) { delete cart[key]; cartChanged = true; }
  });
  if (cartChanged) saveCart();
  let naborsChanged = false;
  for (let index = nabors.length - 1; index >= 0; index -= 1) {
    const nabor = nabors[index];
    const valid = [...nabor.paidIds, nabor.freeId].every((id) => {
      const product = PRODUCTS.find((item) => item.id === id);
      return product?.is_available !== false && product?.prices?.["10"];
    });
    if (!valid) { nabors.splice(index, 1); naborsChanged = true; }
  }
  if (naborsChanged) saveNabors();
  await loadNewProducts();
}

async function loadNewProducts() {
  newProductsLoadState = "loading";
  renderNewProducts();
  try {
    const response = await fetch("/api/products/new", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok || !Array.isArray(result.products)) throw new Error("New products unavailable.");
    const newProductIds = new Set(result.products.map((product) => product?.id).filter((id) => typeof id === "string"));
    NEW_PRODUCTS = PRODUCTS.filter((product) => newProductIds.has(product.id));
    newProductsLoadState = "ready";
  } catch {
    NEW_PRODUCTS = [];
    newProductsLoadState = "error";
  }
  renderNewProducts();
}

function restoreCustomerProfile() {
  try {
    const profile = JSON.parse(localStorage.getItem(customerStorageKey) || "{}");
    if (!profile || typeof profile !== "object" || Array.isArray(profile)) return;
    form.elements.namedItem("name").value = typeof profile.name === "string" ? profile.name.slice(0, 80) : "";
    form.elements.namedItem("phone").value = typeof profile.phone === "string" ? profile.phone.slice(0, 20) : "";
    form.elements.namedItem("address").value = typeof profile.address === "string" ? profile.address.slice(0, 250) : "";
  } catch { /* saved profile may be unavailable or invalid */ }
}

function saveCustomerProfile() {
  const profile = {
    name: form.elements.namedItem("name").value.trim(),
    phone: form.elements.namedItem("phone").value.trim(),
    address: form.elements.namedItem("address").value.trim(),
  };
  try { localStorage.setItem(customerStorageKey, JSON.stringify(profile)); } catch { /* storage may be unavailable */ }
}

function applyCustomerProfile(profile) {
  if (!profile || typeof profile.name !== "string" || typeof profile.phone !== "string") return;
  document.querySelector("#customer-name").value = profile.name;
  document.querySelector("#customer-phone").value = profile.phone;
  savedProfileSummary.textContent = `${t("yourName")}: ${profile.name} · ${t("yourPhone")}: ${profile.phone}`;
  profileChoice.hidden = false;
  setProfileFieldsVisible(false);
}

function setProfileFieldsVisible(visible) {
  profileFields.hidden = !visible;
  profileFields.querySelectorAll('input[name="name"], input[name="phone"]').forEach((field) => {
    field.required = visible;
  });
}

restoreCustomerProfile();
form.addEventListener("input", saveCustomerProfile);
profileChoice.addEventListener("change", (event) => {
  const input = event.target;
  if (input.name !== "profile_choice") return;
  setProfileFieldsVisible(input.value === "custom");
  profileChoice.querySelectorAll(".fulfillment-option").forEach((label) => {
    label.classList.toggle("selected", label.contains(input) && input.checked);
  });
});

function totalCount() {
  return Object.values(cart).reduce((sum, quantity) => sum + quantity, 0) + nabors.length;
}

function naborPrice(nabor) {
  return nabor.paidIds.reduce((sum, id) => {
    const product = PRODUCTS.find((item) => item.id === id);
    return sum + (Number(product?.prices?.["10"]) || 0);
  }, 0);
}

function totalPrice() {
  const regularTotal = Object.entries(cart).reduce((sum, [key, quantity]) => {
    const separator = key.lastIndexOf(":");
    const product = PRODUCTS.find((item) => item.id === key.slice(0, separator));
    return sum + (Number(product?.prices?.[key.slice(separator + 1)]) || 0) * quantity;
  }, 0);
  const naborsTotal = nabors.reduce((sum, nabor) => sum + naborPrice(nabor), 0);
  return regularTotal + naborsTotal;
}

function productCardsMarkup(products) {
  return products.map((product, index) => {
    const isAvailable = product.is_available !== false;
    const sizes = Object.keys(product.prices).sort((left, right) => Number(left) - Number(right));
    const selectedSize = sizes.includes(String(selectedSizes[product.id])) ? String(selectedSizes[product.id]) : sizes[0];
    selectedSizes[product.id] = selectedSize;
    const genderBadge = product.gender ? `<span class="product-category">${escapeHtml(t(product.gender))}</span>` : "";
    const stockBadge = isAvailable ? "" : `<span class="product-stock-badge">${escapeHtml(t("outOfStock"))}</span>`;
    return `
    <article class="product-card${isAvailable ? "" : " unavailable"}" data-product-id="${escapeHtml(product.id)}" data-product-view="${escapeHtml(product.id)}" style="animation-delay:${index * 45}ms">
      <div class="product-photo"><button class="product-image-open" type="button" data-open-product="${escapeHtml(product.id)}" aria-label="${escapeHtml(productText(product, "name"))}"><img src="${escapeHtml(product.image)}" alt="${escapeHtml(productText(product, "name"))}" loading="lazy" decoding="async"></button>${genderBadge}${stockBadge}</div>
      <div class="product-info"><h3 class="product-title"><button class="product-title-open" type="button" data-open-product="${escapeHtml(product.id)}">${escapeHtml(productText(product, "name"))}</button></h3>
      <div class="size-options" role="group" aria-label="${escapeHtml(t("chooseSize"))}">${sizes.map((size) => `<button class="size-option${size === selectedSize ? " active" : ""}" type="button" data-size="${escapeHtml(product.id)}" data-value="${size}" aria-pressed="${size === selectedSize}"${isAvailable ? "" : " disabled"}>${size} ml</button>`).join("")}</div>
      <div class="product-price-row"><span>${selectedSize} ml</span><strong class="product-price">${money(product.prices[selectedSize])}</strong></div>
      <button class="product-action" type="button" data-add="${escapeHtml(product.id)}" data-size="${selectedSize}" aria-pressed="false"${isAvailable ? "" : " disabled"}>${iconSvg("plus")}<span class="action-label"></span></button></div>
    </article>`;
  }).join("");
}

function renderProducts() {
  const visibleProducts = PRODUCTS.filter((product) =>
    (activeGender === "all" || product.gender === activeGender)
    && product.name.toLocaleLowerCase().includes(searchTerm.toLocaleLowerCase()),
  );
  grid.innerHTML = productCardsMarkup(visibleProducts);
  initIcons(grid);
  visibleProducts.forEach((product) => renderControl(product.id, selectedSizes[product.id], false));
  observeVisibleProductCards();
  if (!visibleProducts.length) grid.innerHTML = `<p class="empty-results">${escapeHtml(t("noResults"))}</p>`;
  document.querySelector(".menu-count").textContent = t("productsCount", { count: visibleProducts.length });
}

function renderNewProducts() {
  if (!newProductGrid || !newProductsStatus) return;
  newProductsStatus.textContent = newProductsLoadState === "loading"
    ? t("newLoading")
    : newProductsLoadState === "error"
      ? t("newError")
      : NEW_PRODUCTS.length ? "" : t("newEmpty");
  newProductGrid.innerHTML = productCardsMarkup(NEW_PRODUCTS);
  initIcons(newProductGrid);
  NEW_PRODUCTS.forEach((product) => renderControl(product.id, selectedSizes[product.id], false));
  observeVisibleProductCards();
}

function renderProductDetail(productId) {
  const product = PRODUCTS.find((item) => item.id === productId);
  if (!product) return;
  const sizes = Object.keys(product.prices).sort((left, right) => Number(left) - Number(right));
  const selectedSize = sizes.includes(String(selectedSizes[product.id])) ? String(selectedSizes[product.id]) : sizes[0];
  selectedSizes[product.id] = selectedSize;
  productDetailTitle.textContent = product.name;
  productDetailImage.src = product.image || "";
  productDetailImage.alt = product.name;
  productDetailDescription.textContent = product.description || "";
  productDetailDescription.hidden = !product.description;
  const isAvailable = product.is_available !== false;
  productDetailStock.textContent = t("outOfStock");
  productDetailStock.hidden = isAvailable;
  productDetailSizes.innerHTML = sizes.map((size) => {
    const selected = size === selectedSize;
    return `<button class="size-option product-detail-size${selected ? " active" : ""}" type="button" data-detail-size="${size}" aria-pressed="${selected}"${isAvailable ? "" : " disabled"}>${size} ml</button>`;
  }).join("");
  productDetailSizeLabel.textContent = `${selectedSize} ml`;
  productDetailPrice.textContent = money(product.prices[selectedSize]);
  productDetailAdd.dataset.add = product.id;
  productDetailAdd.dataset.size = selectedSize;
  productDetailAdd.disabled = !isAvailable;
  const quantity = cart[`${product.id}:${selectedSize}`] || 0;
  productDetailAdd.querySelector(".action-label").textContent = quantity
    ? t("inCart", { count: quantity })
    : t("addToCart");
  productDetailAdd.classList.toggle("in-cart", quantity > 0);
}

function openProductDetail(productId) {
  if (!PRODUCTS.some((product) => product.id === productId)) return;
  productDetailReturnFocus = document.activeElement;
  activeProductDetailId = productId;
  renderProductDetail(productId);
  productDetailOverlay.hidden = false;
  document.body.style.overflow = "hidden";
  document.querySelector("#close-product-detail").focus();
}

function closeProductDetail() {
  if (productDetailOverlay.hidden) return;
  productDetailOverlay.hidden = true;
  activeProductDetailId = null;
  if (overlay.hidden && naborOverlay.hidden && adminProductOverlay.hidden) {
    document.body.style.overflow = "";
  }
  if (productDetailReturnFocus?.isConnected) productDetailReturnFocus.focus();
  productDetailReturnFocus = null;
}

function renderCart() {
  const count = totalCount();
  cartBar.hidden = count === 0 || !overlay.hidden;
  document.querySelector("#cart-count").textContent = count;
  document.querySelector("#cart-total").textContent = money(totalPrice());
  document.querySelector("#checkout-total").textContent = money(totalPrice());
  document.querySelector("#submit-total").textContent = money(totalPrice());
  renderSheetLines();
}

function renderSheetLines() {
  const box = document.querySelector("#checkout-items");
  const entries = Object.entries(cart);
  const keys = entries.map(([key]) => key);
  box.querySelectorAll("[data-line]").forEach((line) => {
    if (!keys.includes(line.dataset.line)) line.remove();
  });
  entries.forEach(([key, quantity]) => {
    const separator = key.lastIndexOf(":");
    const id = key.slice(0, separator);
    const size = key.slice(separator + 1);
    const product = PRODUCTS.find((item) => item.id === id);
    if (!product) return;
    const unitPrice = Number(product.prices[size]);
    let line = [...box.querySelectorAll("[data-line]")].find((item) => item.dataset.line === key);
    if (!line) {
      line = document.createElement("div");
      line.className = "checkout-line";
      line.dataset.line = key;
      line.innerHTML = `<div class="line-name"><span class="line-product-name"></span><small></small></div>
        <div class="stepper"><button type="button" data-dec="${key}" aria-label="${t("decrease")}">${iconSvg("minus")}</button><output></output><button type="button" data-inc="${key}" aria-label="${t("increase")}">${iconSvg("plus")}</button></div>
        <strong class="line-total"></strong>`;
      box.appendChild(line);
      initIcons(line);
    }
    line.querySelector(".line-product-name").textContent = `${productText(product, "name")} · ${size} ml`;
    line.querySelector("small").textContent = money(unitPrice);
    line.querySelector("[data-dec]").setAttribute("aria-label", t("decrease"));
    line.querySelector("[data-inc]").setAttribute("aria-label", t("increase"));
    line.querySelector("output").textContent = quantity;
    line.querySelector(".line-total").textContent = money(unitPrice * quantity);
  });
  box.querySelectorAll("[data-nabor-line]").forEach((line) => line.remove());
  nabors.forEach((nabor, index) => {
    const paidNames = nabor.paidIds
      .map((id) => PRODUCTS.find((item) => item.id === id)?.name)
      .filter(Boolean)
      .join(", ");
    const freeName = PRODUCTS.find((item) => item.id === nabor.freeId)?.name || "";
    const line = document.createElement("div");
    line.className = "checkout-line";
    line.dataset.naborLine = String(index);
    line.innerHTML = `<div class="line-name"><span class="line-product-name">${escapeHtml(t("naborCartTitle"))}</span><small>${escapeHtml(paidNames)} + <b>${escapeHtml(freeName)} (${escapeHtml(t("naborFreeBadge"))})</b></small></div>
      <button class="nabor-remove-btn" type="button" data-remove-nabor="${index}" aria-label="${escapeHtml(t("naborRemove"))}">✕</button>
      <strong class="line-total">${money(naborPrice(nabor))}</strong>`;
    box.appendChild(line);
  });
}

function renderControl(id, size, animate = true) {
  const buttons = document.querySelectorAll(`.product-card[data-product-id="${id}"] [data-add]`);
  const product = PRODUCTS.find((item) => item.id === id);
  const unavailable = product?.is_available === false;
  const quantity = cart[`${id}:${size}`] || 0;
  buttons.forEach((button) => {
    button.disabled = unavailable;
    button.classList.toggle("in-cart", quantity > 0);
    button.setAttribute("aria-pressed", String(!unavailable && quantity > 0));
    button.querySelector(".action-label").textContent = unavailable ? t("outOfStock") : quantity ? t("inCart", { count: quantity }) : t("addToCart");
    setIcon(button.querySelector("svg.ico"), !unavailable && quantity ? "check" : "plus", animate);
  });
  if (activeProductDetailId === id && !productDetailOverlay.hidden) renderProductDetail(id);
}

function setQuantity(id, size, quantity) {
  if (PRODUCTS.find((product) => product.id === id)?.is_available === false) return;
  const next = Math.max(0, Math.min(20, quantity));
  const variant = `${id}:${size}`;
  if (next === (cart[variant] || 0)) return;
  if (next) cart[variant] = next; else delete cart[variant];
  saveCart();
  renderControl(id, size);
  renderCart();
  telegramWebApp?.HapticFeedback?.impactOccurred?.("light");
}

function closeChatWidget() {
  if (chatWidget.hidden) return;
  chatWidget.hidden = true;
  chatTrigger.setAttribute("aria-expanded", "false");
  chatTrigger.focus();
}

function addChatMessage(role, text) {
  const message = document.createElement("article");
  message.className = `chat-message ${role}`;
  const speaker = document.createElement("strong");
  speaker.textContent = t(role === "user" ? "chatYou" : "chatAssistant");
  const body = document.createElement("p");
  body.textContent = text;
  message.append(speaker, body);
  chatMessages.append(message);
  while (chatMessages.querySelectorAll(".chat-message").length > 40) {
    chatMessages.querySelector(".chat-message")?.remove();
  }
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

chatTrigger.addEventListener("click", () => {
  const open = chatWidget.hidden;
  chatWidget.hidden = !open;
  chatTrigger.setAttribute("aria-expanded", String(open));
  if (open) chatInput.focus();
});
chatClose.addEventListener("click", closeChatWidget);
chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const message = chatInput.value.trim();
  if (!message || chatSendInProgress) return;
  addChatMessage("user", message);
  chatInput.value = "";
  chatError.hidden = true;
  chatSendInProgress = true;
  chatInput.disabled = true;
  chatSend.disabled = true;
  chatSend.querySelector("span").textContent = t("chatLoading");
  const loadingMessage = document.createElement("p");
  loadingMessage.className = "chat-loading";
  loadingMessage.textContent = t("chatLoading");
  chatMessages.append(loadingMessage);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { ...adminHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ message, language: currentLocale }),
    });
    const result = await response.json();
    loadingMessage.remove();
    if (!response.ok || !result.ok || typeof result.reply !== "string") {
      const errorKey = response.status === 429
        ? "chatRateLimited"
        : response.status === 503
          ? "chatUnavailable" : "chatError";
      throw new Error(t(errorKey));
    }
    addChatMessage("assistant", result.reply);
  } catch (error) {
    loadingMessage.remove();
    chatError.textContent = error.message || t("chatError");
    chatError.hidden = false;
  } finally {
    chatSendInProgress = false;
    chatInput.disabled = false;
    chatSend.disabled = false;
    chatSend.querySelector("span").textContent = t("chatSend");
    chatInput.focus();
  }
});

function showToast(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 2400);
}

document.addEventListener("click", (event) => {
  const detailTrigger = event.target.closest("[data-open-product]");
  if (detailTrigger) {
    openProductDetail(detailTrigger.dataset.openProduct);
    return;
  }
  const detailSizeButton = event.target.closest("[data-detail-size]");
  if (detailSizeButton && activeProductDetailId) {
    selectedSizes[activeProductDetailId] = detailSizeButton.dataset.detailSize;
    renderProductDetail(activeProductDetailId);
    return;
  }
  const productCard = event.target.closest(".product-card");
  if (productCard && !event.target.closest("button, a, input")) {
    openProductDetail(productCard.dataset.productId);
    return;
  }
  const sizeButton = event.target.closest(".size-option");
  if (sizeButton) {
    const { size: id, value } = sizeButton.dataset;
    selectedSizes[id] = value;
    const card = sizeButton.closest(".product-card");
    card.querySelectorAll(".size-option").forEach((button) => {
      const selected = button === sizeButton;
      button.classList.toggle("active", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    card.querySelector(".product-price-row span").textContent = `${value} ml`;
    const product = PRODUCTS.find((item) => item.id === id);
    card.querySelector(".product-price").textContent = money(product.prices[value]);
    const addButton = card.querySelector("[data-add]");
    addButton.dataset.size = value;
    renderControl(id, value, false);
    return;
  }
  const removeNaborBtn = event.target.closest("[data-remove-nabor]");
  if (removeNaborBtn) {
    const index = Number(removeNaborBtn.dataset.removeNabor);
    if (Number.isInteger(index) && index >= 0 && index < nabors.length) {
      nabors.splice(index, 1);
      saveNabors();
      renderCart();
      if (!totalCount() && !overlay.hidden) closeCheckout();
    }
    return;
  }
  const button = event.target.closest("[data-add],[data-inc],[data-dec]");
  if (!button) return;
  event.preventDefault();
  const { add, inc, dec } = button.dataset;
  if (add) {
    const variant = `${add}:${button.dataset.size}`;
    setQuantity(add, button.dataset.size, (cart[variant] || 0) + 1);
  }
  if (inc || dec) {
    const variant = inc || dec;
    const separator = variant.lastIndexOf(":");
    const id = variant.slice(0, separator);
    const size = variant.slice(separator + 1);
    setQuantity(id, size, (cart[variant] || 0) + (inc ? 1 : -1));
    if (dec && !totalCount() && !overlay.hidden) closeCheckout();
  }
});

document.querySelector(".categories").addEventListener("click", (event) => {
  const button = event.target.closest("[data-gender]");
  if (!button) return;
  activeGender = button.dataset.gender;
  document.querySelectorAll(".category").forEach((item) => item.classList.toggle("active", item === button));
  renderProducts();
  telegramWebApp?.HapticFeedback?.impactOccurred?.("light");
});

document.querySelector("#product-search").addEventListener("click", () => {
  searchTerm = document.querySelector("#product-query").value.trim();
  renderProducts();
});
document.querySelector("#product-query").addEventListener("input", (event) => {
  if (!event.target.value.trim() && searchTerm) {
    searchTerm = "";
    renderProducts();
  }
});
document.querySelector("#product-query").addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    document.querySelector("#product-search").click();
  }
});

function renderNaborModal() {
  const tenMlProducts = PRODUCTS.filter((product) => product.is_available !== false && Number(product?.prices?.["10"]) > 0);
  naborDraft.paidIds = naborDraft.paidIds.filter((id) => tenMlProducts.some((product) => product.id === id));
  if (naborDraft.freeId && !tenMlProducts.some((product) => product.id === naborDraft.freeId)) {
    naborDraft.freeId = null;
  }
  if (naborDraft.paidIds.length < 5) {
    naborStatus.textContent = t("naborStepPaid", { count: naborDraft.paidIds.length });
  } else if (!naborDraft.freeId) {
    naborStatus.textContent = t("naborStepFree");
  } else {
    naborStatus.textContent = t("naborStepReady");
  }

  const slotHtml = [];
  for (let idx = 0; idx < 5; idx += 1) {
    const id = naborDraft.paidIds[idx];
    const product = id ? tenMlProducts.find((item) => item.id === id) : null;
    slotHtml.push(
      product
        ? `<button type="button" class="nabor-slot filled" data-nabor-unpick="${escapeHtml(id)}"><img src="${escapeHtml(product.image)}" alt=""><span>${idx + 1}. ${escapeHtml(product.name)}</span></button>`
        : `<div class="nabor-slot"><span>#${idx + 1}</span><small>10 ml</small></div>`,
    );
  }
  const freeProduct = naborDraft.freeId ? tenMlProducts.find((item) => item.id === naborDraft.freeId) : null;
  slotHtml.push(
    freeProduct
      ? `<button type="button" class="nabor-slot free filled" data-nabor-unpick="${escapeHtml(freeProduct.id)}"><img src="${escapeHtml(freeProduct.image)}" alt=""><span>${escapeHtml(freeProduct.name)}</span></button>`
      : `<div class="nabor-slot free"><span>${escapeHtml(t("naborSlotFree"))}</span><small>0</small></div>`,
  );
  naborSlots.innerHTML = slotHtml.join("");

  const selectedProducts = [
    ...naborDraft.paidIds.map((id) => ({
      product: tenMlProducts.find((item) => item.id === id),
      isFree: false,
    })),
    ...(freeProduct ? [{ product: freeProduct, isFree: true }] : []),
  ].filter((item) => item.product);
  naborSelectedProducts.hidden = selectedProducts.length === 0;
  naborSelectedProducts.innerHTML = selectedProducts.map(({ product, isFree }) => `
    <article class="nabor-selected-item">
      <img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}" loading="lazy">
      <div class="nabor-selected-copy">
        <h3>${escapeHtml(product.name)}</h3>
        ${product.description ? `<p>${escapeHtml(product.description)}</p>` : ""}
      </div>
      <span class="nabor-selected-price">10 ml · ${isFree ? escapeHtml(t("naborFreeBadge")) : escapeHtml(money(product.prices["10"]))}</span>
    </article>`).join("");

  const query = naborDraft.query.toLocaleLowerCase();
  const visible = tenMlProducts.filter((product) => product.name.toLocaleLowerCase().includes(query));
  naborGrid.innerHTML = visible.map((product) => {
    const paidIdx = naborDraft.paidIds.indexOf(product.id);
    const isFree = naborDraft.freeId === product.id;
    const isSelected = paidIdx >= 0 || isFree;
    const pickingFree = naborDraft.paidIds.length === 5 && !isSelected;
    const badge = isFree
      ? `<span class="nabor-card-badge">${escapeHtml(t("naborFreeBadge"))}</span>`
      : paidIdx >= 0
        ? `<span class="nabor-card-badge">#${paidIdx + 1}</span>`
        : "";
    const priceText = isFree || pickingFree ? `0 (${t("naborFreeBadge")})` : money(product.prices["10"]);
    return `<button type="button" class="nabor-card${paidIdx >= 0 ? " selected" : ""}${isFree ? " free-picked" : ""}" data-nabor-pick="${escapeHtml(product.id)}" aria-pressed="${isSelected}">
      <div class="nabor-card-img"><img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}" loading="lazy">${badge}</div>
      <div class="nabor-card-name">${escapeHtml(product.name)}</div>
      <div class="nabor-card-price${isFree || pickingFree ? " is-free" : ""}">${escapeHtml(priceText)}</div>
    </button>`;
  }).join("");

  const paidSum = naborDraft.paidIds.reduce((sum, id) => {
    const item = tenMlProducts.find((p) => p.id === id);
    return sum + (Number(item?.prices?.["10"]) || 0);
  }, 0);
  naborTotalEl.textContent = money(paidSum);
  naborSavingEl.textContent = freeProduct ? t("naborSaving", { amount: money(freeProduct.prices["10"]) }) : "";
  naborAddBtn.disabled = !(naborDraft.paidIds.length === 5 && Boolean(naborDraft.freeId));
}

function openNaborModal() {
  naborDraft.query = "";
  naborSearchInput.value = "";
  naborOverlay.hidden = false;
  document.body.style.overflow = "hidden";
  renderNaborModal();
  telegramWebApp?.HapticFeedback?.impactOccurred?.("light");
}

function closeNaborModal() {
  if (naborOverlay.hidden) return;
  naborOverlay.hidden = true;
  if (overlay.hidden) document.body.style.overflow = "";
}

document.querySelector("#open-nabor").addEventListener("click", openNaborModal);
document.querySelector("#close-nabor").addEventListener("click", closeNaborModal);
naborOverlay.addEventListener("click", (event) => { if (event.target === naborOverlay) closeNaborModal(); });
naborSearchInput.addEventListener("input", (event) => {
  naborDraft.query = event.target.value.trim();
  renderNaborModal();
});
naborOverlay.addEventListener("click", (event) => {
  const unpick = event.target.closest("[data-nabor-unpick]");
  if (unpick) {
    const id = unpick.dataset.naborUnpick;
    if (naborDraft.freeId === id) {
      naborDraft.freeId = null;
    } else {
      naborDraft.paidIds = naborDraft.paidIds.filter((item) => item !== id);
    }
    renderNaborModal();
    return;
  }
  const pick = event.target.closest("[data-nabor-pick]");
  if (!pick) return;
  const id = pick.dataset.naborPick;
  if (naborDraft.freeId === id) {
    naborDraft.freeId = null;
  } else if (naborDraft.paidIds.includes(id)) {
    naborDraft.paidIds = naborDraft.paidIds.filter((item) => item !== id);
  } else if (naborDraft.paidIds.length < 5) {
    naborDraft.paidIds.push(id);
  } else if (!naborDraft.freeId) {
    naborDraft.freeId = id;
  } else {
    naborDraft.freeId = id;
  }
  telegramWebApp?.HapticFeedback?.impactOccurred?.("light");
  renderNaborModal();
});
naborAddBtn.addEventListener("click", () => {
  if (naborDraft.paidIds.length !== 5 || !naborDraft.freeId) return;
  const selectedProductIds = [...naborDraft.paidIds, naborDraft.freeId];
  if (selectedProductIds.some((id) => !PRODUCTS.find((product) => product.id === id && product.is_available !== false)?.prices?.["10"])) {
    naborDraft.paidIds = naborDraft.paidIds.filter((id) => PRODUCTS.find((product) => product.id === id && product.is_available !== false)?.prices?.["10"]);
    naborDraft.freeId = null;
    renderNaborModal();
    showToast(t("outOfStock"));
    return;
  }
  nabors.push({ paidIds: [...naborDraft.paidIds], freeId: naborDraft.freeId });
  saveNabors();
  naborDraft.paidIds = [];
  naborDraft.freeId = null;
  closeNaborModal();
  renderCart();
  showToast(t("naborAdded"));
  telegramWebApp?.HapticFeedback?.notificationOccurred?.("success");
});

function openCheckout() {
  if (!totalCount()) return;
  clearTimeout(closeTimer);
  overlay.classList.remove("closing");
  overlay.hidden = false;
  renderCart();
  document.body.style.overflow = "hidden";
  telegramWebApp?.HapticFeedback?.impactOccurred?.("light");
}

function closeCheckout() {
  if (overlay.hidden || overlay.classList.contains("closing")) return;
  overlay.classList.add("closing");
  closeTimer = setTimeout(() => {
    overlay.hidden = true;
    overlay.classList.remove("closing");
    document.body.style.overflow = "";
    renderCart();
  }, reduceMotion ? 0 : 180);
}

cartBar.addEventListener("click", openCheckout);
document.querySelector("#close-product-detail").addEventListener("click", closeProductDetail);
productDetailOverlay.addEventListener("click", (event) => {
  if (event.target === productDetailOverlay) closeProductDetail();
});
document.querySelector("#close-checkout").addEventListener("click", closeCheckout);
overlay.addEventListener("click", (event) => { if (event.target === overlay) closeCheckout(); });

document.querySelectorAll('input[name="fulfillment"]').forEach((input) => {
  input.addEventListener("change", () => {
    const delivery = input.value === "delivery" && input.checked;
    document.querySelector("#address-wrap").hidden = !delivery;
    document.querySelector("#customer-address").required = delivery;
    document.querySelector("#house-number").required = delivery;
    document.querySelectorAll(".fulfillment-option").forEach((label) => label.classList.toggle("selected", label.contains(input) && input.checked));
    if (delivery) {
      requestDeliveryLocation();
    } else {
      document.querySelector("#location-lat").value = "";
      document.querySelector("#location-lng").value = "";
      document.querySelector("#location-map").hidden = true;
      document.querySelector("#location-status").textContent = t("sendLocation");
    }
  });
});

const initialDelivery = form.fulfillment.value === "delivery";
document.querySelector("#address-wrap").hidden = !initialDelivery;
document.querySelector("#customer-address").required = initialDelivery;
document.querySelector("#house-number").required = initialDelivery;

function validateCheckout() {
  const name = document.querySelector("#customer-name");
  const phone = document.querySelector("#customer-phone");
  const address = document.querySelector("#customer-address");
  const houseNumber = document.querySelector("#house-number");
  if (name.required) name.setCustomValidity(name.value.trim() ? "" : t("noName"));
  if (phone.required) phone.setCustomValidity(!phone.value.trim() ? t("noName") : /^[+0-9()\- ]{9,20}$/.test(phone.value.trim()) ? "" : t("badPhone"));
  if (address.required) address.setCustomValidity(address.value.trim() ? "" : t("noName"));
  if (houseNumber.required) houseNumber.setCustomValidity(houseNumber.value.trim() ? "" : t("houseNumberRequired"));
  const valid = form.reportValidity();
  name.setCustomValidity("");
  phone.setCustomValidity("");
  address.setCustomValidity("");
  houseNumber.setCustomValidity("");
  return valid;
}

function requestDeliveryLocation() {
  const status = document.querySelector("#location-status");
  const mapLink = document.querySelector("#location-map");
  document.querySelector("#location-lat").value = "";
  document.querySelector("#location-lng").value = "";
  mapLink.hidden = true;
  if (!navigator.geolocation) {
    status.textContent = t("locationUnsupported");
    return;
  }
  status.textContent = t("locationFinding");
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      if (form.fulfillment.value !== "delivery") return;
      document.querySelector("#location-lat").value = String(coords.latitude);
      document.querySelector("#location-lng").value = String(coords.longitude);
      mapLink.href = `https://www.google.com/maps/search/?api=1&query=${coords.latitude},${coords.longitude}`;
      mapLink.hidden = false;
      status.textContent = t("locationSaved");
    },
    () => {
      if (form.fulfillment.value === "delivery") status.textContent = t("locationFailed");
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
  );
}

async function loadPaymentConfig() {
  try {
    const response = await fetch("/api/config", {
      cache: "no-store",
      headers: telegramWebApp?.initData ? { "X-Telegram-Init-Data": telegramWebApp.initData } : {},
    });
    const config = await response.json();
    adminIdentityChecked = response.ok;
    const enabled = response.ok && Boolean(config.telegram_payment_enabled);
    telegramPaymentChoice.hidden = !enabled;
    telegramPaymentChoice.classList.toggle("unavailable", !enabled);
    telegramPaymentChoice.querySelector("input").disabled = !enabled;
    isAdmin = response.ok && Boolean(config.is_admin);
    isCourier = response.ok && Boolean(config.is_courier);
    adminTrigger.hidden = !isAdmin;
    courierPanel.hidden = !isCourier;
    customerOrdersTrigger.hidden = !(
      telegramWebApp?.initData && config.profile?.name && config.profile?.phone
    );
    if (isAdmin) {
      loadAdminProducts();
    } else {
      observeVisibleProductCards();
    }
    if (isCourier) loadCourierOrders();
    applyCustomerProfile(config.profile);
  } catch {
    adminIdentityChecked = false;
    telegramPaymentChoice.hidden = true;
    adminTrigger.hidden = true;
    courierPanel.hidden = true;
    customerOrdersTrigger.hidden = true;
  }
}

function adminHeaders() {
  return telegramWebApp?.initData
    ? { "X-Telegram-Init-Data": telegramWebApp.initData }
    : {};
}

async function loadAdminProducts() {
  if (!isAdmin) return;
  adminFeedback.textContent = "Yuklanmoqda…";
  try {
    const response = await fetch("/api/products", {
      cache: "no-store",
      headers: adminHeaders(),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Mahsulotlarni yuklab bo‘lmadi.");
    adminProducts = Array.isArray(result.products) ? result.products : [];
    renderAdminProducts();
    adminFeedback.textContent = `${adminProducts.length} ta mahsulot`;
  } catch (error) {
    adminFeedback.textContent = error.message || "Mahsulotlarni yuklab bo‘lmadi.";
  }
}

async function loadAdminAnalytics() {
  if (!isAdmin) return;
  adminTopViewed.innerHTML = '<p class="admin-empty">Yuklanmoqda…</p>';
  try {
    const response = await fetch("/api/admin/analytics", {
      headers: adminHeaders(),
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Hisobotni yuklab bo‘lmadi.");
    adminAnalyticsUserTotal.textContent = `Jami mijozlar: ${Number(result.total_users).toLocaleString(currentLocaleInfo().number)}`;
    if (!result.top_viewed?.length) {
      adminTopViewed.innerHTML = '<p class="admin-empty">Hozircha ko‘rishlar qayd etilmagan.</p>';
      return;
    }
    adminTopViewed.innerHTML = result.top_viewed.map((product, index) => `
      <article class="admin-insight-row">
        <span class="admin-rank">${index + 1}</span>
        <div class="admin-insight-name"><strong>${escapeHtml(product.name)}</strong><small>${Number(product.viewer_count)} ta foydalanuvchi ko‘rgan</small></div>
        <div class="admin-insight-count"><strong>${Number(product.view_count).toLocaleString(currentLocaleInfo().number)}</strong><small>jami ko‘rish</small></div>
        <div class="admin-insight-count recent"><strong>${Number(product.views_last_7_days).toLocaleString(currentLocaleInfo().number)}</strong><small>so‘nggi 7 kun</small></div>
      </article>`).join("");
  } catch (error) {
    adminTopViewed.innerHTML = `<p class="admin-empty">${escapeHtml(error.message || "Hisobotni yuklab bo‘lmadi.")}</p>`;
  }
}

async function loadAdminUsers(page = 0) {
  if (!isAdmin) return;
  adminUserPage = Math.max(0, page);
  const query = adminUserSearch.value.trim();
  adminUserList.innerHTML = '<p class="admin-empty">Yuklanmoqda…</p>';
  try {
    const params = new URLSearchParams({ page: String(adminUserPage), q: query });
    const response = await fetch(`/api/admin/users?${params}`, {
      headers: adminHeaders(),
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Foydalanuvchilarni yuklab bo‘lmadi.");
    adminUserTotal = Number(result.total) || 0;
    adminUserCount.textContent = `${adminUserTotal.toLocaleString(currentLocaleInfo().number)} ta ro‘yxatdan o‘tgan foydalanuvchi`;
    adminUsersPage.textContent = `${adminUserTotal ? adminUserPage + 1 : 0} / ${Math.max(1, Math.ceil(adminUserTotal / result.page_size))}`;
    adminUsersPrev.disabled = adminUserPage <= 0;
    adminUsersNext.disabled = (adminUserPage + 1) * result.page_size >= adminUserTotal;
    if (!result.users?.length) {
      adminUserList.innerHTML = '<p class="admin-empty">Mos foydalanuvchi topilmadi.</p>';
      return;
    }
    adminUserList.innerHTML = result.users.map((user) => `
      <article class="admin-user-row">
        <div class="admin-user-main"><strong>${escapeHtml(user.name || "Ism kiritilmagan")}</strong><span>${escapeHtml(user.phone || "Telefon yo‘q")}</span></div>
        <div class="admin-user-id"><span>Telegram ID</span><strong>${Number(user.telegram_id)}</strong></div>
        <div class="admin-user-stats"><span>${Number(user.order_count)} buyurtma</span><span>${Number(user.view_count)} ko‘rish</span></div>
        <time>${escapeHtml(String(user.created_at || "").slice(0, 10))}</time>
      </article>`).join("");
  } catch (error) {
    adminUserList.innerHTML = `<p class="admin-empty">${escapeHtml(error.message || "Foydalanuvchilarni yuklab bo‘lmadi.")}</p>`;
  }
}

function orderStatusLabel(status) {
  return t(`status_${status}`);
}

function renderCustomerOrderDetail(order = activeCustomerOrder) {
  if (!order) {
    customerOrderDetail.innerHTML = "";
    return;
  }
  const items = Array.isArray(order.items) ? order.items : [];
  const location = order.location;
  const locationLink = location
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${location.lat},${location.lng}`)}`
    : "";
  const mapFrame = location
    ? (() => {
      const lat = Number(location.lat);
      const lng = Number(location.lng);
      const bbox = [lng - 0.01, lat - 0.01, lng + 0.01, lat + 0.01].join(",");
      const src = `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${lat}%2C${lng}`;
      return `<iframe class="order-live-map" src="${src}" title="${escapeHtml(t("courierNavigate"))}" loading="lazy" referrerpolicy="no-referrer"></iframe>`;
    })()
    : "";
  const handoffMessage = order.fulfillment === "delivery"
    && !["on_the_way", "delivered", "cancelled"].includes(order.status)
    ? `<p class="order-handoff-message">${escapeHtml(t("statusMessageHanded"))}</p>`
    : "";
  customerOrderDetail.innerHTML = `
    <header><span>#${escapeHtml(order.order_id)}</span><strong>${escapeHtml(orderStatusLabel(order.status))}</strong></header>
    ${handoffMessage}
    <h3>${escapeHtml(t("orderItems"))}</h3>
    <ul>${items.map((item) => {
      const lineTotal = Number(item.unit_price || 0) * Number(item.quantity || 0);
      return `<li><span>${escapeHtml(item.name || "")} · ${Number(item.size_ml || 0)} ml × ${Number(item.quantity || 0)}</span><strong>${money(lineTotal)}</strong></li>`;
    }).join("")}</ul>
    <div class="customer-order-total"><span>${escapeHtml(t("total"))}</span><strong>${money(Number(order.total || 0))}</strong></div>
    ${order.address ? `<p class="customer-order-address">${escapeHtml(t("deliveryAddress"))}: ${escapeHtml(order.address)}</p>` : ""}
    ${order.note ? `<p class="customer-order-note">${escapeHtml(t("orderNote"))}: ${escapeHtml(order.note)}</p>` : ""}
    ${mapFrame}
    ${locationLink ? `<a class="order-live-location" href="${locationLink}" target="_blank" rel="noopener noreferrer">${escapeHtml(t("courierNavigate"))}</a>` : ""}`;
}

function renderCustomerOrders() {
  if (!customerOrdersPanel) return;
  customerOrdersFeedback.textContent = customerOrdersLoadState === "loading"
    ? t("ordersLoading")
    : customerOrdersLoadState === "error"
      ? t("ordersError")
      : customerOrdersLoadState === "ready" && !customerOrderSummaries.length
        ? t("ordersEmpty") : "";
  customerOrderList.innerHTML = customerOrderSummaries.map((order) => `
    <button class="customer-order-row${order.order_id === activeCustomerOrderId ? " active" : ""}" type="button" data-customer-order="${escapeHtml(order.order_id)}" aria-pressed="${order.order_id === activeCustomerOrderId}">
      <span><strong>#${escapeHtml(order.order_id)}</strong><small>${escapeHtml(String(order.created_at || "").slice(0, 10))}</small></span>
      <span><strong>${money(Number(order.total || 0))}</strong><small>${escapeHtml(orderStatusLabel(order.status))}</small></span>
    </button>`).join("");
  renderCustomerOrderDetail();
}

async function loadCustomerOrderDetail(orderId) {
  activeCustomerOrderId = orderId;
  activeCustomerOrder = null;
  renderCustomerOrders();
  try {
    const response = await fetch(`/api/customer/orders/${encodeURIComponent(orderId)}`, {
      headers: adminHeaders(), cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok || !result.order) throw new Error(t("ordersError"));
    activeCustomerOrder = result.order;
  } catch {
    activeCustomerOrder = null;
    customerOrderDetail.innerHTML = `<p>${escapeHtml(t("ordersError"))}</p>`;
  }
  renderCustomerOrders();
}

async function loadCustomerOrders() {
  if (!telegramWebApp?.initData) return;
  customerOrdersLoadState = "loading";
  renderCustomerOrders();
  try {
    const response = await fetch("/api/customer/orders", {
      headers: adminHeaders(), cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok || !Array.isArray(result.orders)) throw new Error(t("ordersError"));
    customerOrderSummaries = result.orders;
    customerOrdersLoadState = "ready";
    if (activeCustomerOrderId && customerOrderSummaries.some((order) => order.order_id === activeCustomerOrderId)) {
      await loadCustomerOrderDetail(activeCustomerOrderId);
    }
  } catch {
    customerOrderSummaries = [];
    customerOrdersLoadState = "error";
  }
  renderCustomerOrders();
}

function openCustomerOrders() {
  customerOrdersPanel.hidden = false;
  customerOrdersPanel.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  loadCustomerOrders();
  clearInterval(customerOrdersPollTimer);
  customerOrdersPollTimer = window.setInterval(() => {
    if (!customerOrdersPanel.hidden) loadCustomerOrders();
  }, 15000);
}

function showOrderConfirmation(orderId, total, paymentMessage) {
  confirmationNumber.textContent = t("orderNumber", { id: orderId, total: money(total) });
  confirmationPayment.textContent = paymentMessage;
  confirmationOverlay.hidden = false;
  document.body.style.overflow = "hidden";
  document.querySelector("#confirmation-close").focus();
}

function closeOrderConfirmation() {
  if (confirmationOverlay.hidden) return;
  confirmationOverlay.hidden = true;
  if (overlay.hidden && productDetailOverlay.hidden && naborOverlay.hidden && adminProductOverlay.hidden) {
    document.body.style.overflow = "";
  }
}

function orderItemsHtml(order) {
  let items = [];
  try {
    const parsed = JSON.parse(String(order.items_json || "[]"));
    if (Array.isArray(parsed)) items = parsed;
  } catch { /* malformed legacy snapshots are omitted */ }
  return items.map((item) => `<li>${escapeHtml(item.name || "")} · ${Number(item.size_ml || 0)} ml × ${Number(item.quantity || 0)}</li>`).join("");
}

function courierOrderCard(order, assigned) {
  const orderId = escapeHtml(order.order_id);
  const phone = String(order.order_phone || "");
  const phoneLink = phone ? `tel:${phone.replace(/[^\d+]/g, "")}` : "";
  const mapLink = order.lat !== null && order.lat !== undefined && order.lng !== null && order.lng !== undefined
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${order.lat},${order.lng}`)}`
    : "";
  const status = String(order.status || "new");
  let action = `<button class="admin-primary-button" type="button" data-courier-claim="${orderId}">${escapeHtml(t("courierClaim"))}</button>`;
  if (assigned && status === "handed_to_courier") {
    action = `<button class="admin-primary-button" type="button" data-courier-status="on_the_way" data-order-id="${orderId}">${escapeHtml(t("courierDepart"))}</button>`;
  } else if (assigned && status === "on_the_way") {
    action = `<button class="admin-secondary-button" type="button" data-courier-share="${orderId}">${escapeHtml(t("courierResume"))}</button><button class="admin-primary-button" type="button" data-courier-status="delivered" data-order-id="${orderId}">${escapeHtml(t("courierDelivered"))}</button>`;
  } else if (assigned && !["delivered", "cancelled"].includes(status)) {
    action = `<button class="admin-primary-button" type="button" data-courier-status="handed_to_courier" data-order-id="${orderId}">${escapeHtml(t("courierHandOff"))}</button>`;
  }
  return `<article class="courier-order-card">
    <header><h3>#${orderId} · ${escapeHtml(orderStatusLabel(status))}</h3><strong>${money(Number(order.total || 0))}</strong></header>
    <p class="courier-customer-name">${escapeHtml(order.customer_name || "")}</p>
    <div class="courier-order-links">${phoneLink ? `<a href="${escapeHtml(phoneLink)}">${escapeHtml(t("courierCall"))} · ${escapeHtml(phone)}</a>` : ""}${mapLink ? `<a href="${mapLink}" target="_blank" rel="noopener noreferrer">${escapeHtml(t("courierNavigate"))}</a>` : ""}</div>
    <p class="courier-order-address">${escapeHtml(order.address || "")}</p>
    <ul>${orderItemsHtml(order)}</ul>
    <p class="courier-order-meta">${escapeHtml(t("courierPayment"))}: ${escapeHtml(String(order.payment_method || ""))} · ${escapeHtml(String(order.payment_status || ""))}</p>
    ${order.note ? `<p class="courier-order-note">${escapeHtml(t("courierNote"))}: ${escapeHtml(order.note)}</p>` : ""}
    <div class="courier-order-actions">${action}</div>
  </article>`;
}

function renderCourierOrders() {
  if (!courierOrderList || courierPanel.hidden) return;
  const available = courierAvailableOrders.map((order) => courierOrderCard(order, false)).join("");
  const assigned = courierAssignedOrders.map((order) => courierOrderCard(order, true)).join("");
  if (!available && !assigned) {
    courierOrderList.innerHTML = `<p class="admin-empty">${escapeHtml(t("courierEmpty"))}</p>`;
    return;
  }
  courierOrderList.innerHTML = `${available ? `<section><h3>${escapeHtml(t("courierAvailable"))}</h3>${available}</section>` : ""}${assigned ? `<section><h3>${escapeHtml(t("courierAssigned"))}</h3>${assigned}</section>` : ""}`;
}

async function loadCourierOrders() {
  if (!isCourier) return;
  courierFeedback.textContent = t("courierLoading");
  try {
    const response = await fetch("/api/courier/orders", { headers: adminHeaders(), cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(t("courierError"));
    courierAvailableOrders = Array.isArray(result.available) ? result.available : [];
    courierAssignedOrders = Array.isArray(result.assigned) ? result.assigned : [];
    courierFeedback.textContent = "";
  } catch {
    courierAvailableOrders = [];
    courierAssignedOrders = [];
    courierFeedback.textContent = t("courierError");
  }
  renderCourierOrders();
}

function startCourierLocationTracking(orderId) {
  sharedCourierOrderIds.add(orderId);
  if (!navigator.geolocation) {
    courierFeedback.textContent = t("courierLocationUnavailable");
    return;
  }
  if (courierLocationWatchId !== null) return;
  courierFeedback.textContent = t("courierLocationSharing");
  courierLocationWatchId = navigator.geolocation.watchPosition(({ coords }) => {
    const now = Date.now();
    if (now - lastCourierLocationSentAt < 5000) return;
    lastCourierLocationSentAt = now;
    for (const activeOrderId of sharedCourierOrderIds) {
      fetch(`/api/courier/orders/${encodeURIComponent(activeOrderId)}/location`, {
        method: "POST",
        headers: { ...adminHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ lat: coords.latitude, lng: coords.longitude }),
      }).then((response) => {
        if (!response.ok) courierFeedback.textContent = t("courierLocationFailed");
      }).catch(() => { courierFeedback.textContent = t("courierLocationFailed"); });
    }
  }, () => {
    courierFeedback.textContent = t("courierLocationFailed");
    if (courierLocationWatchId !== null) navigator.geolocation.clearWatch(courierLocationWatchId);
    courierLocationWatchId = null;
    sharedCourierOrderIds.clear();
  }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 });
}

function stopCourierLocationTracking(orderId) {
  sharedCourierOrderIds.delete(orderId);
  if (!sharedCourierOrderIds.size && courierLocationWatchId !== null) {
    navigator.geolocation?.clearWatch(courierLocationWatchId);
    courierLocationWatchId = null;
  }
}

async function setCourierOrderStatus(orderId, status) {
  if (status === "on_the_way") startCourierLocationTracking(orderId);
  try {
    const response = await fetch(`/api/courier/orders/${encodeURIComponent(orderId)}/status`, {
      method: "POST",
      headers: { ...adminHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (!response.ok) throw new Error(t("courierError"));
    if (status === "delivered") stopCourierLocationTracking(orderId);
    await loadCourierOrders();
  } catch {
    if (status === "on_the_way") stopCourierLocationTracking(orderId);
    courierFeedback.textContent = t("courierError");
  }
}

async function loadAdminOrders() {
  if (!isAdmin) return;
  adminOrdersFeedback.textContent = t("adminOrdersLoading");
  try {
    const response = await fetch("/api/admin/orders", { headers: adminHeaders(), cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(t("adminOrdersError"));
    adminDeliveryOrders = Array.isArray(result.orders) ? result.orders : [];
    adminDeliveryCouriers = Array.isArray(result.couriers) ? result.couriers : [];
    adminOrdersFeedback.textContent = "";
  } catch {
    adminDeliveryOrders = [];
    adminDeliveryCouriers = [];
    adminOrdersFeedback.textContent = t("adminOrdersError");
  }
  renderAdminOrders();
}

function renderAdminOrders() {
  if (!adminOrderList || !isAdmin) return;
  if (!adminDeliveryOrders.length) {
    adminOrderList.innerHTML = `<p class="admin-empty">${escapeHtml(t("adminOrdersEmpty"))}</p>`;
    return;
  }
  adminOrderList.innerHTML = adminDeliveryOrders.map((order) => {
    const selectedCourier = Number(order.courier_id) || 0;
    const courierOptions = adminDeliveryCouriers.map((courier) => `
      <option value="${Number(courier.telegram_id)}"${Number(courier.telegram_id) === selectedCourier ? " selected" : ""}>${escapeHtml(courier.name || courier.phone || String(courier.telegram_id))}</option>`).join("");
    return `<article class="admin-order-row" data-order-id="${escapeHtml(order.order_id)}">
      <div class="admin-order-main"><strong>#${escapeHtml(order.order_id)} · ${escapeHtml(order.customer_name || "")}</strong><span>${escapeHtml(order.order_phone || "")} · ${escapeHtml(order.address || "")}</span><small>${escapeHtml(orderStatusLabel(order.status))} · ${money(Number(order.total || 0))}</small></div>
      <label class="visually-hidden" for="assign-${escapeHtml(order.order_id)}">${escapeHtml(t("adminAssignCourier"))}</label>
      <select id="assign-${escapeHtml(order.order_id)}" data-assign-courier><option value="">${escapeHtml(t("adminUnassigned"))}</option>${courierOptions}</select>
      <button class="admin-primary-button" type="button" data-admin-assign="${escapeHtml(order.order_id)}">${escapeHtml(t("adminAssign"))}</button>
    </article>`;
  }).join("");
}

async function assignAdminOrder(orderId) {
  const row = adminOrderList.querySelector(`[data-order-id="${orderId}"]`);
  const courierId = Number(row?.querySelector("[data-assign-courier]")?.value);
  if (!courierId) {
    adminOrdersFeedback.textContent = t("adminSelectCourier");
    return;
  }
  try {
    const response = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/assign`, {
      method: "POST",
      headers: { ...adminHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ courier_id: courierId }),
    });
    if (!response.ok) throw new Error(t("adminOrdersError"));
    adminOrdersFeedback.textContent = t("adminAssignmentSaved");
    await loadAdminOrders();
  } catch {
    adminOrdersFeedback.textContent = t("adminOrdersError");
  }
}

customerOrdersTrigger.addEventListener("click", openCustomerOrders);
document.querySelector("#customer-orders-refresh").addEventListener("click", loadCustomerOrders);
document.querySelector("#confirmation-close").addEventListener("click", closeOrderConfirmation);
document.querySelector("#confirmation-done").addEventListener("click", closeOrderConfirmation);
document.querySelector("#confirmation-view-orders").addEventListener("click", () => {
  closeOrderConfirmation();
  openCustomerOrders();
});
customerOrderList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-customer-order]");
  if (button) loadCustomerOrderDetail(button.dataset.customerOrder);
});
courierRefresh.addEventListener("click", loadCourierOrders);
courierOrderList.addEventListener("click", async (event) => {
  const claim = event.target.closest("[data-courier-claim]");
  if (claim) {
    const response = await fetch(`/api/courier/orders/${encodeURIComponent(claim.dataset.courierClaim)}/claim`, {
      method: "POST", headers: adminHeaders(),
    });
    if (!response.ok) courierFeedback.textContent = t("courierError");
    await loadCourierOrders();
    return;
  }
  const statusButton = event.target.closest("[data-courier-status]");
  if (statusButton) {
    await setCourierOrderStatus(statusButton.dataset.orderId, statusButton.dataset.courierStatus);
    return;
  }
  const share = event.target.closest("[data-courier-share]");
  if (share) startCourierLocationTracking(share.dataset.courierShare);
});
adminOrderList.addEventListener("click", (event) => {
  const assign = event.target.closest("[data-admin-assign]");
  if (assign) assignAdminOrder(assign.dataset.adminAssign);
});

function showAdminTab(name) {
  document.querySelectorAll("[data-admin-tab]").forEach((button) => {
    const selected = button.dataset.adminTab === name;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-selected", String(selected));
  });
  document.querySelectorAll(".admin-view").forEach((view) => {
    view.hidden = view.id !== `admin-view-${name}`;
  });
  if (name === "popular") loadAdminAnalytics();
  if (name === "users") loadAdminUsers(0);
  if (name === "orders") loadAdminOrders();
}

async function refreshAdminDashboard() {
  await Promise.all([loadAdminProducts(), loadAdminAnalytics(), loadAdminUsers(adminUserPage), loadAdminOrders()]);
}

function renderAdminProducts() {
  const query = adminProductSearch.value.trim().toLocaleLowerCase(currentLocaleInfo().lang);
  const visibleProducts = adminProducts.filter((product) =>
    product.name.toLocaleLowerCase(currentLocaleInfo().lang).includes(query),
  );
  if (!adminProducts.length) {
    adminProductList.innerHTML = '<p class="admin-empty">Hozircha mahsulot yo‘q. Birinchi mahsulotni qo‘shing.</p>';
    return;
  }
  if (!visibleProducts.length) {
    adminProductList.innerHTML = '<p class="admin-empty">Mos mahsulot topilmadi.</p>';
    return;
  }
  adminProductList.innerHTML = visibleProducts.map((product) => {
    const prices = Object.entries(product.prices || {})
      .sort(([left], [right]) => Number(left) - Number(right))
      .map(([size, price]) => `${size} ml · ${money(price)}`)
      .join("　/　");
    const availability = product.is_available
      ? '<span class="admin-status available">Mavjud</span>'
      : '<span class="admin-status unavailable">Tugagan</span>';
    return `<article class="admin-product-row" data-product-id="${escapeHtml(product.id)}">
      <img class="admin-product-image" src="${escapeHtml(product.image || "")}" alt="${escapeHtml(product.name)}" loading="lazy">
      <div class="admin-product-copy"><h3>${escapeHtml(product.name)}</h3><p>${escapeHtml(prices)}</p></div>
      ${availability}
      <div class="admin-product-actions">
        <button class="admin-secondary-button" type="button" data-admin-edit="${escapeHtml(product.id)}" aria-label="Tahrirlash: ${escapeHtml(product.name)}" title="Tahrirlash">✎</button>
        <button class="admin-secondary-button danger" type="button" data-admin-delete="${escapeHtml(product.id)}" aria-label="O‘chirish: ${escapeHtml(product.name)}" title="O‘chirish">×</button>
      </div>
    </article>`;
  }).join("");
}

function openAdminProductForm(product = null) {
  editingProductId = product?.id || null;
  adminProductForm.reset();
  adminProductForm.elements.namedItem("name").value = product?.name || "";
  adminProductForm.elements.namedItem("description").value = product?.description || "";
  adminProductForm.elements.namedItem("gender").value = product?.gender || "";
  document.querySelector("#admin-product-available").checked = product?.is_available !== false;
  adminImageOptional.textContent = product ? "(rasmni almashtirish ixtiyoriy)" : "(majburiy)";
  adminProductTitle.textContent = product ? "Mahsulotni tahrirlash" : "Yangi mahsulot";
  adminProductImage.required = !product;
    document.querySelector("#admin-remove-image").checked = false;
    document.querySelector("#admin-remove-image-wrap").hidden = !product?.image;
  for (const option of adminProductForm.querySelectorAll(".admin-size-price")) {
    const checkbox = option.querySelector('input[type="checkbox"]');
    const priceInput = option.querySelector("[data-admin-price]");
    const existingPrice = product?.prices?.[checkbox.value];
    checkbox.checked = existingPrice !== undefined;
    priceInput.disabled = !checkbox.checked;
    priceInput.value = existingPrice ? new Intl.NumberFormat("en-US").format(existingPrice) : "";
  }
  adminFormError.textContent = "";
  adminProductOverlay.hidden = false;
  document.body.style.overflow = "hidden";
  adminProductForm.elements.namedItem("name").focus();
}

function closeAdminProductForm() {
  adminProductOverlay.hidden = true;
  document.body.style.overflow = "";
}

adminTrigger.addEventListener("click", async () => {
  if (!isAdmin) return;
  adminPanel.hidden = false;
  adminPanel.scrollIntoView({ behavior: reduceMotion ? "instant" : "smooth", block: "start" });
  await refreshAdminDashboard();
});
document.querySelector("#admin-close").addEventListener("click", () => {
  adminPanel.hidden = true;
  document.querySelector("#menu").scrollIntoView({ behavior: "smooth", block: "start" });
});
document.querySelector("#admin-refresh").addEventListener("click", refreshAdminDashboard);
document.querySelector("#admin-add-product").addEventListener("click", () => openAdminProductForm());
document.querySelectorAll("[data-admin-tab]").forEach((button) => {
  button.addEventListener("click", () => showAdminTab(button.dataset.adminTab));
});
adminUserSearch.addEventListener("input", () => {
  clearTimeout(adminUserSearchTimer);
  adminUserSearchTimer = window.setTimeout(() => loadAdminUsers(0), 250);
});
adminProductSearch.addEventListener("input", renderAdminProducts);
adminUsersPrev.addEventListener("click", () => loadAdminUsers(adminUserPage - 1));
adminUsersNext.addEventListener("click", () => loadAdminUsers(adminUserPage + 1));
document.querySelector("#admin-send-report").addEventListener("click", async () => {
  const button = document.querySelector("#admin-send-report");
  button.disabled = true;
  try {
    const response = await fetch("/api/admin/send-view-report", {
      method: "POST",
      headers: adminHeaders(),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Hisobot yuborilmadi.");
    showToast("Hisobot Telegram’ga yuborildi.");
  } catch (error) {
    showToast(error.message || "Hisobot yuborilmadi.");
  } finally {
    button.disabled = false;
  }
});
document.querySelector("#admin-product-cancel").addEventListener("click", closeAdminProductForm);
adminProductOverlay.addEventListener("click", (event) => {
  if (event.target === adminProductOverlay) closeAdminProductForm();
});
adminProductForm.addEventListener("change", (event) => {
  const checkbox = event.target.closest('.admin-size-price input[type="checkbox"]');
  if (!checkbox) return;
  const priceInput = checkbox.closest(".admin-size-price").querySelector("[data-admin-price]");
  priceInput.disabled = !checkbox.checked;
  if (!checkbox.checked) priceInput.value = "";
  if (checkbox.checked) priceInput.focus();
});
adminProductList.addEventListener("click", async (event) => {
  const editButton = event.target.closest("[data-admin-edit]");
  if (editButton) {
    const product = adminProducts.find((item) => item.id === editButton.dataset.adminEdit);
    if (product) openAdminProductForm(product);
    return;
  }
  const deleteButton = event.target.closest("[data-admin-delete]");
  if (!deleteButton) return;
  const product = adminProducts.find((item) => item.id === deleteButton.dataset.adminDelete);
  if (!product || !window.confirm(`“${product.name}” mahsuloti o‘chirilsinmi?`)) return;
  try {
    const response = await fetch(`/api/admin/products/${encodeURIComponent(product.id)}`, {
      method: "DELETE",
      headers: adminHeaders(),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Mahsulot o‘chirilmadi.");
    await Promise.all([loadAdminProducts(), loadProductCatalog()]);
    applyLocale();
    showToast("Mahsulot o‘chirildi.");
  } catch (error) {
    showToast(error.message || "Mahsulot o‘chirilmadi.");
  }
});

adminProductForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!isAdmin) return;
  const prices = {};
  for (const option of adminProductForm.querySelectorAll(".admin-size-price")) {
    const checkbox = option.querySelector('input[type="checkbox"]');
    if (!checkbox.checked) continue;
    const rawPrice = option.querySelector("[data-admin-price]").value.trim();
    const normalized = rawPrice.replace(/[\s,_]/g, "");
    const price = Number(normalized);
    if (!/^\d+$/.test(normalized) || !Number.isSafeInteger(price) || price <= 0) {
      adminFormError.textContent = `${checkbox.value} ml uchun musbat narx kiriting.`;
      return;
    }
    prices[checkbox.value] = price;
  }
  if (!Object.keys(prices).length) {
    adminFormError.textContent = "Kamida bitta hajm va narx tanlang.";
    return;
  }
  if (!editingProductId && !adminProductImage.files.length) {
    adminFormError.textContent = "Mahsulot rasmini yuklang.";
    return;
  }
  const payload = new FormData(adminProductForm);
  payload.set("prices", JSON.stringify(prices));
  payload.set("is_available", String(document.querySelector("#admin-product-available").checked));
  payload.set("remove_image", String(document.querySelector("#admin-remove-image").checked));
  const endpoint = editingProductId
    ? `/api/admin/products/${encodeURIComponent(editingProductId)}`
    : "/api/admin/products";
  const originalLabel = adminSaveButton.querySelector("span").textContent;
  adminSaveButton.disabled = true;
  adminSaveButton.querySelector("span").textContent = "Saqlanmoqda…";
  adminFormError.textContent = "";
  try {
    const response = await fetch(endpoint, {
      method: editingProductId ? "PUT" : "POST",
      headers: adminHeaders(),
      body: payload,
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Mahsulot saqlanmadi.");
    closeAdminProductForm();
    await Promise.all([loadAdminProducts(), loadProductCatalog()]);
    applyLocale();
    showToast(editingProductId ? "Mahsulot yangilandi." : "Mahsulot qo‘shildi.");
  } catch (error) {
    adminFormError.textContent = error.message || "Mahsulot saqlanmadi.";
  } finally {
    adminSaveButton.disabled = false;
    adminSaveButton.querySelector("span").textContent = originalLabel;
  }
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!validateCheckout() || !totalCount()) return;
  const data = new FormData(form);
  const streetAddress = data.get("address").trim();
  const houseNumber = data.get("house_number").trim();
  const deliveryAddress = `${streetAddress}, ${t("housePrefix")} ${houseNumber}`;
  if (data.get("fulfillment") === "delivery" && deliveryAddress.length > 250) {
    showToast(t("addressTooLong"));
    return;
  }
  const payload = {
    items: Object.entries(cart).map(([key, quantity]) => {
      const separator = key.lastIndexOf(":");
      return { id: key.slice(0, separator), size_ml: Number(key.slice(separator + 1)), quantity };
    }),
    nabors: nabors.map((nabor) => ({ paid_ids: nabor.paidIds, free_id: nabor.freeId })),
    name: data.get("name").trim(),
    phone: data.get("phone").trim(),
    use_saved_profile: !profileChoice.hidden && data.get("profile_choice") === "saved",
    fulfillment: data.get("fulfillment"),
    payment_method: data.get("payment_method"),
    address: data.get("fulfillment") === "delivery" ? streetAddress : "",
    house_number: data.get("fulfillment") === "delivery" ? houseNumber : "",
    lat: data.get("lat") ? Number(data.get("lat")) : null,
    lng: data.get("lng") ? Number(data.get("lng")) : null,
    note: data.get("note").trim(),
  };
  payload.idempotency_key = idempotencyKeyFor(payload);
  const telegram = window.Telegram?.WebApp;
  if (!telegram?.initData) {
    showToast(t("telegramOnly"));
    return;
  }
  if (payload.fulfillment === "delivery" && (payload.lat === null || payload.lng === null)) {
    showToast(t("locationRequired"));
    return;
  }
  if (new Blob([JSON.stringify(payload)]).size > 4000) {
    showToast(t("orderTooLarge"));
    return;
  }
  const submit = form.querySelector(".submit-order");
  submit.disabled = true;
  submit.querySelector("span").textContent = t("sending");

  try {
    const response = await fetch("/api/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Init-Data": telegram.initData,
      },
      body: JSON.stringify(payload),
    });
    const result = await response.json();

    if (!response.ok || !result.ok) {
      if (result.error === "admin_notification_failed") {
        const message = adminNotificationCopy[currentLocale] || adminNotificationCopy.uz;
        throw new Error(message.replace("{id}", String(result.order_id || "")));
      }
      throw new Error(result.error || t("sendFailed"));
    }

    Object.keys(cart).forEach((id) => delete cart[id]);
    nabors.length = 0;
    checkoutIdempotencyKey = null;
    checkoutFingerprint = "";
    try {
      sessionStorage.removeItem("attar-checkout-key");
      sessionStorage.removeItem("attar-checkout-fingerprint");
    } catch { /* storage may be unavailable */ }
    saveCart();
    saveNabors();
    PRODUCTS.forEach((product) => renderControl(product.id, selectedSizes[product.id]));
    renderCart();
    closeCheckout();
    telegram.HapticFeedback?.notificationOccurred("success");
    const paymentMessage = result.payment?.method === "telegram"
      ? (result.payment.invoice_sent ? t("invoiceSent") : t("invoiceMissing"))
      : "";
    customerOrdersTrigger.hidden = false;
    showOrderConfirmation(result.order_id, result.total, paymentMessage);
    loadCustomerOrders();
  } catch (error) {
    telegram.HapticFeedback?.notificationOccurred("error");
    showToast(error.message || t("submitFailed"));
  } finally {
    submit.disabled = false;
    submit.querySelector("span").textContent = t("placeOrder");
  }
});

const systemColorScheme = window.matchMedia("(prefers-color-scheme: dark)");

function applyColorScheme() {
  let savedTheme = "";
  try { savedTheme = localStorage.getItem("attar-theme") || ""; } catch { /* storage may be unavailable */ }
  const scheme = savedTheme || telegramWebApp?.colorScheme || (systemColorScheme.matches ? "dark" : "light");
  document.documentElement.dataset.theme = scheme;
  const background = scheme === "dark" ? "#191c19" : "#f6f3eb";
  themeToggle.setAttribute("aria-pressed", String(scheme === "dark"));
  themeToggle.setAttribute("aria-label", t(scheme === "dark" ? "switchToLight" : "switchToDark"));
  document.querySelector('meta[name="theme-color"]').content = background;
  try {
    telegramWebApp?.setHeaderColor?.(background);
    telegramWebApp?.setBackgroundColor?.(background);
    telegramWebApp?.setBottomBarColor?.(background);
  } catch { /* older Telegram clients */ }
}

loadProductCatalog().finally(applyLocale);
window.setInterval(rotateHeroImage, HERO_IMAGE_ROTATION_MS);
window.setInterval(() => {
  if (!document.hidden) loadProductCatalog().finally(applyLocale);
}, CATALOG_REFRESH_MS);
window.setInterval(() => {
  if (!document.hidden) refreshHeroImagePool();
}, HERO_IMAGE_REFRESH_MS);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) loadProductCatalog().finally(applyLocale);
  if (!document.hidden) refreshHeroImagePool();
});
telegramWebApp?.onEvent?.("themeChanged", applyColorScheme);
systemColorScheme.addEventListener?.("change", applyColorScheme);
telegramWebApp?.ready();
telegramWebApp?.expand();
loadPaymentConfig();