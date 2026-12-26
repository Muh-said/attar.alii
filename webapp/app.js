let PRODUCTS = [];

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
  let text = currentStrings()[key]
    ?? localeConfig.sharedStrings?.[currentLocale]?.[key]
    ?? localeConfig.adminStrings?.[currentLocale]?.[key]
    ?? localeConfig.strings.uz[key]
    ?? localeConfig.sharedStrings?.uz?.[key]
    ?? localeConfig.adminStrings?.uz?.[key]
    ?? key;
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
const cartBar = document.querySelector("#cart-bar");
const overlay = document.querySelector("#overlay");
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
const newProductGrid = document.querySelector("#new-product-grid");
const siteNavigationWrap = document.querySelector(".topbar-navigation");
const siteNavigation = document.querySelector("#site-navigation");
const siteMenuToggle = document.querySelector("#site-menu-toggle");
const pageShell = document.querySelector(".page-shell");
const pageViews = document.querySelectorAll("[data-page-view]");
const ordersMessage = document.querySelector("#orders-message");
const trackedOrders = document.querySelector("#tracked-orders");
const refreshOrdersButton = document.querySelector("#refresh-orders");
const chatForm = document.querySelector("#chat-form");
const chatLog = document.querySelector("#chat-log");
const chatInput = document.querySelector("#chat-input");
const chatSendButton = document.querySelector("#chat-send");
const chatStatus = document.querySelector("#chat-status");
let customerOrders = [];
let customerOrdersState = "loading";
let chatStatusKey = "";
const chatConversation = [];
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
let adminProducts = [];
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
    const values = element.dataset.i18nAriaSize ? { size: element.dataset.i18nAriaSize } : {};
    element.setAttribute("aria-label", t(element.dataset.i18nAria, values));
  });
  document.querySelectorAll("[data-i18n-title]").forEach((element) => {
    element.title = t(element.dataset.i18nTitle);
  });
  applyProfileChoiceCopy();
  chatStatus.textContent = chatStatusKey ? t(chatStatusKey) : "";
  const localeInfo = currentLocaleInfo();
  document.querySelector("#language-code").textContent = localeInfo.code;
  document.querySelector("#language-name").textContent = localeInfo.name;
  languageMenu.querySelectorAll("[data-locale]").forEach((button) => {
    const selected = button.dataset.locale === currentLocale;
    button.setAttribute("aria-checked", String(selected));
    button.classList.toggle("selected", selected);
  });
  renderProducts();
  renderNewAttars();
  renderCustomerOrders();
  if (!adminProductOverlay.hidden) {
    adminProductTitle.textContent = t(editingProductId ? "adminEditTitle" : "adminNewTitle");
    adminImageOptional.textContent = t(editingProductId ? "adminImageOptional" : "adminImageRequired");
  }
  renderCart();
  if (!productDetailOverlay.hidden) renderProductDetail(activeProductDetailId);
  if (!naborOverlay.hidden) renderNaborModal();
  applyColorScheme();
}

function setLanguageMenu(open) {
  languageMenu.hidden = !open;
  languageTrigger.setAttribute("aria-expanded", String(open));
  if (open) languageMenu.querySelector(`[data-locale="${currentLocale}"]`)?.focus();
}

languageTrigger.addEventListener("click", () => setLanguageMenu(languageMenu.hidden));
languageMenu.addEventListener("click", (event) => {
  const option = event.target.closest("[data-locale]");
  if (!option) return;
  const localeChanged = currentLocale !== option.dataset.locale;
  currentLocale = option.dataset.locale;
  try { localStorage.setItem(localeStorageKey, currentLocale); } catch { /* storage may be unavailable */ }
  setLanguageMenu(false);
  applyLocale();
  if (localeChanged) {
    chatConversation.length = 0;
    chatLog.replaceChildren();
    appendChatMessage("assistant", t("chatGreeting"));
    chatStatusKey = "";
    chatStatus.textContent = "";
  }
  if (isAdmin) {
    const activeTab = document.querySelector(".admin-tab.active")?.dataset.adminTab;
    if (activeTab === "products") {
      renderAdminProducts();
      adminFeedback.textContent = t("adminProductCount", { count: adminProducts.length });
    }
    if (activeTab === "popular") loadAdminAnalytics();
    if (activeTab === "users") loadAdminUsers(adminUserPage);
  }
});
document.addEventListener("click", (event) => {
  if (!event.target.closest(".language-picker")) setLanguageMenu(false);
  if (!event.target.closest(".topbar-navigation")) closeSiteNavigation();
  const pageTrigger = event.target.closest("[data-page-target]");
  if (pageTrigger) {
    event.preventDefault();
    navigateToPage(pageTrigger.dataset.pageTarget);
  }
});
function closeSiteNavigation() {
  siteNavigationWrap.classList.remove("is-open");
  siteMenuToggle.setAttribute("aria-expanded", "false");
}
siteMenuToggle.addEventListener("click", () => {
  const isOpen = siteMenuToggle.getAttribute("aria-expanded") === "true";
  siteNavigationWrap.classList.toggle("is-open", !isOpen);
  siteMenuToggle.setAttribute("aria-expanded", String(!isOpen));
});
const pageAliases = { top: "home", "new-attars": "new", menu: "catalog" };
function navigateToPage(page, { updateHistory = true, scroll = true } = {}) {
  if (!["home", "new", "catalog", "orders", "advisor", "contact"].includes(page)) return;
  if (updateHistory && pageShell.dataset.activePage !== page) {
    history.pushState({ page }, "", `#${page}`);
  }
  pageShell.dataset.activePage = page;
  pageViews.forEach((view) => {
    view.hidden = view.dataset.pageView !== page;
  });
  siteNavigation.querySelectorAll("[data-page-target]").forEach((link) => {
    if (link.dataset.pageTarget === page) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  closeSiteNavigation();
  if (scroll) window.scrollTo({ top: 0, behavior: reduceMotion ? "instant" : "smooth" });
  if (page === "orders") loadCustomerOrders();
}

function pageFromHash() {
  const requested = window.location.hash.slice(1);
  return pageAliases[requested] || requested;
}

window.addEventListener("popstate", () => {
  navigateToPage(pageFromHash() || "home", { updateHistory: false });
});
const initialPage = pageFromHash();
navigateToPage(initialPage || "home", { updateHistory: false, scroll: false });
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (!productDetailOverlay.hidden) {
    closeProductDetail();
    return;
  }
  if (!languageMenu.hidden) {
    setLanguageMenu(false);
    languageTrigger.focus();
    return;
  }
  if (siteMenuToggle.getAttribute("aria-expanded") === "true") {
    closeSiteNavigation();
    siteMenuToggle.focus();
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
  grid.querySelectorAll(".product-card[data-product-view]").forEach((card) => {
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

function renderProducts() {
  const visibleProducts = PRODUCTS.filter((product) =>
    (activeGender === "all" || product.gender === activeGender)
    && product.name.toLocaleLowerCase().includes(searchTerm.toLocaleLowerCase()),
  );
  grid.innerHTML = visibleProducts.map((product, index) => {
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
  initIcons(grid);
  visibleProducts.forEach((product) => renderControl(product.id, selectedSizes[product.id], false));
  observeVisibleProductCards();
  if (!visibleProducts.length) grid.innerHTML = `<p class="empty-results">${escapeHtml(t("noResults"))}</p>`;
  document.querySelector(".menu-count").textContent = t("productsCount", { count: visibleProducts.length });
  document.querySelector("#hero-product-count").textContent = String(PRODUCTS.length);
  document.querySelector("#hero-index-product-count").textContent = String(PRODUCTS.length);
}

function parseProductCreatedAt(value) {
  if (typeof value !== "string") return null;
  const normalized = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const createdAt = new Date(normalized);
  return Number.isNaN(createdAt.getTime()) ? null : createdAt;
}

function renderNewAttars() {
  const newAttars = PRODUCTS.filter((product) => product.is_new === true)
    .sort((left, right) => (parseProductCreatedAt(right.created_at)?.getTime() || 0) - (parseProductCreatedAt(left.created_at)?.getTime() || 0))
    .slice(0, 3);
  if (!newAttars.length) {
    newProductGrid.innerHTML = `<p class="new-attar-empty">${escapeHtml(t("noNewAttars"))}</p>`;
    return;
  }
  newProductGrid.innerHTML = newAttars.map((product) => `
    <article class="new-attar-card">
      <button class="new-attar-image" type="button" data-open-product="${escapeHtml(product.id)}" aria-label="${escapeHtml(t("viewDetails"))}: ${escapeHtml(product.name)}">
        <img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}" loading="lazy" decoding="async">
      </button>
      <div class="new-attar-copy">
        <span class="new-attar-badge">${escapeHtml(t("newBadge"))}</span>
        <h3>${escapeHtml(product.name)}</h3>
        ${product.description ? `<p>${escapeHtml(product.description)}</p>` : ""}
        <button class="new-attar-open" type="button" data-open-product="${escapeHtml(product.id)}">${escapeHtml(t("viewDetails"))} →</button>
      </div>
    </article>`).join("");
}

newProductGrid.addEventListener("click", (event) => {
  const trigger = event.target.closest("[data-open-product]");
  if (trigger) openProductDetail(trigger.dataset.openProduct);
});

const orderStatusKeys = {
  new: "statusNew", confirmed: "statusConfirmed", preparing: "statusPreparing",
  ready: "statusReady", on_the_way: "statusOnWay", delivered: "statusDelivered",
  cancelled: "statusCancelled",
};

function renderCustomerOrders() {
  const stateCopy = {
    loading: "ordersLoading", empty: "ordersEmpty", auth: "ordersLogin", error: "ordersFailed",
  };
  ordersMessage.textContent = customerOrdersState === "ready" && customerOrders.length
    ? ""
    : t(stateCopy[customerOrdersState] || "ordersFailed");
  trackedOrders.innerHTML = customerOrders.map((order) => {
    const status = orderStatusKeys[order.status] ? order.status : "new";
    const statusMessageKey = status === "on_the_way" ? "orderOnWayMessage"
      : status === "delivered" ? "orderDeliveredMessage"
        : status === "cancelled" ? "orderCancelledMessage" : "orderPreparingMessage";
    const createdAt = parseProductCreatedAt(order.created_at);
    const dateText = createdAt
      ? new Intl.DateTimeFormat(currentLocaleInfo().number, { dateStyle: "medium", timeStyle: "short" }).format(createdAt)
      : "";
    return `<article class="tracked-order">
      <div class="tracked-order-main"><strong>#${escapeHtml(order.order_id)}</strong><time>${escapeHtml(dateText)}</time></div>
      <span class="order-status" data-status="${escapeHtml(status)}">${escapeHtml(t(orderStatusKeys[status]))}</span>
      <strong class="tracked-order-total">${money(Number(order.total) || 0)}</strong>
      <p class="tracked-order-message">${escapeHtml(t(statusMessageKey))}</p>
    </article>`;
  }).join("");
}

async function loadCustomerOrders() {
  if (!telegramWebApp?.initData) {
    customerOrders = [];
    customerOrdersState = "auth";
    renderCustomerOrders();
    return;
  }
  customerOrdersState = "loading";
  renderCustomerOrders();
  refreshOrdersButton.disabled = true;
  try {
    const response = await fetch("/api/orders", {
      headers: { "X-Telegram-Init-Data": telegramWebApp.initData },
      cache: "no-store",
    });
    const result = await response.json();
    if (response.status === 401) {
      customerOrdersState = "auth";
      customerOrders = [];
    } else if (!response.ok) {
      throw new Error(t("ordersFailed"));
    } else {
      customerOrders = Array.isArray(result.orders) ? result.orders : [];
      customerOrdersState = customerOrders.length ? "ready" : "empty";
    }
  } catch {
    customerOrders = [];
    customerOrdersState = "error";
  } finally {
    refreshOrdersButton.disabled = false;
    renderCustomerOrders();
  }
}

refreshOrdersButton.addEventListener("click", loadCustomerOrders);

function appendChatMessage(role, content) {
  const message = document.createElement("p");
  message.className = `chat-message ${role}`;
  message.textContent = content;
  chatLog.append(message);
  chatLog.scrollTop = chatLog.scrollHeight;
}

chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const content = chatInput.value.trim();
  if (!content || chatSendButton.disabled) return;
  if (!telegramWebApp?.initData) {
    chatStatusKey = "chatLogin";
    chatStatus.textContent = t("chatLogin");
    return;
  }
  chatConversation.push({ role: "user", content });
  appendChatMessage("user", content);
  chatInput.value = "";
  chatInput.disabled = true;
  chatSendButton.disabled = true;
  chatSendButton.textContent = t("chatSending");
  chatStatusKey = "";
  chatStatus.textContent = "";
  const requestLocale = currentLocale;
  let chatErrorKey = "chatFailed";
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Init-Data": telegramWebApp.initData,
      },
      body: JSON.stringify({ locale: currentLocale, messages: chatConversation.slice(-8) }),
    });
    const result = await response.json();
    if (requestLocale !== currentLocale) return;
    if (!response.ok) {
      chatErrorKey = result.error === "chat_unavailable" ? "chatUnavailable" : "chatFailed";
      throw new Error(chatErrorKey);
    }
    if (typeof result.answer !== "string" || !result.answer.trim()) throw new Error("chatFailed");
    chatConversation.push({ role: "assistant", content: result.answer });
    if (chatConversation.length > 12) chatConversation.splice(0, chatConversation.length - 12);
    appendChatMessage("assistant", result.answer);
  } catch {
    chatStatusKey = chatErrorKey;
    chatStatus.textContent = t(chatErrorKey);
  } finally {
    chatInput.disabled = false;
    chatSendButton.disabled = false;
    chatSendButton.textContent = t("chatSend");
    chatInput.blur();
  }
});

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
  const button = grid.querySelector(`[data-add="${id}"]`);
  if (!button) return;
  const product = PRODUCTS.find((item) => item.id === id);
  const unavailable = product?.is_available === false;
  const quantity = cart[`${id}:${size}`] || 0;
  button.disabled = unavailable;
  button.classList.toggle("in-cart", quantity > 0);
  button.setAttribute("aria-pressed", String(!unavailable && quantity > 0));
  button.querySelector(".action-label").textContent = unavailable ? t("outOfStock") : quantity ? t("inCart", { count: quantity }) : t("addToCart");
  setIcon(button.querySelector("svg.ico"), !unavailable && quantity ? "check" : "plus", animate);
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
    adminTrigger.hidden = !isAdmin;
    if (isAdmin) {
      loadAdminProducts();
    } else {
      observeVisibleProductCards();
    }
    applyCustomerProfile(config.profile);
  } catch {
    adminIdentityChecked = false;
    telegramPaymentChoice.hidden = true;
    adminTrigger.hidden = true;
  }
}

function adminHeaders() {
  return telegramWebApp?.initData
    ? { "X-Telegram-Init-Data": telegramWebApp.initData }
    : {};
}

async function loadAdminProducts() {
  if (!isAdmin) return;
  adminFeedback.textContent = t("adminLoading");
  try {
    const response = await fetch("/api/products", {
      cache: "no-store",
      headers: adminHeaders(),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(t("adminLoadFailed"));
    adminProducts = Array.isArray(result.products) ? result.products : [];
    renderAdminProducts();
    adminFeedback.textContent = t("adminProductCount", { count: adminProducts.length });
  } catch {
    adminFeedback.textContent = t("adminLoadFailed");
  }
}

async function loadAdminAnalytics() {
  if (!isAdmin) return;
  adminTopViewed.innerHTML = `<p class="admin-empty">${escapeHtml(t("adminLoading"))}</p>`;
  try {
    const response = await fetch("/api/admin/analytics", {
      headers: adminHeaders(),
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) throw new Error(t("adminLoadFailed"));
    adminAnalyticsUserTotal.textContent = t("adminCustomersTotal", { count: Number(result.total_users).toLocaleString(currentLocaleInfo().number) });
    if (!result.top_viewed?.length) {
      adminTopViewed.innerHTML = `<p class="admin-empty">${escapeHtml(t("adminNoViews"))}</p>`;
      return;
    }
    adminTopViewed.innerHTML = result.top_viewed.map((product, index) => `
      <article class="admin-insight-row">
        <span class="admin-rank">${index + 1}</span>
        <div class="admin-insight-name"><strong>${escapeHtml(product.name)}</strong><small>${escapeHtml(t("adminViewerCount", { count: Number(product.viewer_count) }))}</small></div>
        <div class="admin-insight-count"><strong>${Number(product.view_count).toLocaleString(currentLocaleInfo().number)}</strong><small>${escapeHtml(t("adminTotalViews"))}</small></div>
        <div class="admin-insight-count recent"><strong>${Number(product.views_last_7_days).toLocaleString(currentLocaleInfo().number)}</strong><small>${escapeHtml(t("adminRecentViews"))}</small></div>
      </article>`).join("");
  } catch {
    adminTopViewed.innerHTML = `<p class="admin-empty">${escapeHtml(t("adminLoadFailed"))}</p>`;
  }
}

async function loadAdminUsers(page = 0) {
  if (!isAdmin) return;
  adminUserPage = Math.max(0, page);
  const query = adminUserSearch.value.trim();
  adminUserList.innerHTML = `<p class="admin-empty">${escapeHtml(t("adminLoading"))}</p>`;
  try {
    const params = new URLSearchParams({ page: String(adminUserPage), q: query });
    const response = await fetch(`/api/admin/users?${params}`, {
      headers: adminHeaders(),
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) throw new Error(t("adminLoadFailed"));
    adminUserTotal = Number(result.total) || 0;
    adminUserCount.textContent = t("adminCustomerCount", { count: adminUserTotal.toLocaleString(currentLocaleInfo().number) });
    adminUsersPage.textContent = `${adminUserTotal ? adminUserPage + 1 : 0} / ${Math.max(1, Math.ceil(adminUserTotal / result.page_size))}`;
    adminUsersPrev.disabled = adminUserPage <= 0;
    adminUsersNext.disabled = (adminUserPage + 1) * result.page_size >= adminUserTotal;
    if (!result.users?.length) {
      adminUserList.innerHTML = `<p class="admin-empty">${escapeHtml(t("adminNoUserMatches"))}</p>`;
      return;
    }
    adminUserList.innerHTML = result.users.map((user) => `
      <article class="admin-user-row">
        <div class="admin-user-main"><strong>${escapeHtml(user.name || t("adminMissingName"))}</strong><span>${escapeHtml(user.phone || t("adminMissingPhone"))}</span></div>
        <div class="admin-user-id"><span>${escapeHtml(t("adminTelegramId"))}</span><strong>${Number(user.telegram_id)}</strong></div>
        <div class="admin-user-stats"><span>${escapeHtml(t("adminOrderCount", { count: Number(user.order_count) }))}</span><span>${escapeHtml(t("adminViewCount", { count: Number(user.view_count) }))}</span></div>
        <time>${escapeHtml(String(user.created_at || "").slice(0, 10))}</time>
      </article>`).join("");
  } catch {
    adminUserList.innerHTML = `<p class="admin-empty">${escapeHtml(t("adminLoadFailed"))}</p>`;
  }
}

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
}

async function refreshAdminDashboard() {
  await Promise.all([loadAdminProducts(), loadAdminAnalytics(), loadAdminUsers(adminUserPage)]);
}

function renderAdminProducts() {
  const query = adminProductSearch.value.trim().toLocaleLowerCase(currentLocaleInfo().lang);
  const visibleProducts = adminProducts.filter((product) =>
    product.name.toLocaleLowerCase(currentLocaleInfo().lang).includes(query),
  );
  if (!adminProducts.length) {
    adminProductList.innerHTML = `<p class="admin-empty">${escapeHtml(t("adminNoProducts"))}</p>`;
    return;
  }
  if (!visibleProducts.length) {
    adminProductList.innerHTML = `<p class="admin-empty">${escapeHtml(t("adminNoProductMatches"))}</p>`;
    return;
  }
  adminProductList.innerHTML = visibleProducts.map((product) => {
    const prices = Object.entries(product.prices || {})
      .sort(([left], [right]) => Number(left) - Number(right))
      .map(([size, price]) => `${size} ml · ${money(price)}`)
      .join("　/　");
    const availability = product.is_available
      ? `<span class="admin-status available">${escapeHtml(t("adminAvailableStatus"))}</span>`
      : `<span class="admin-status unavailable">${escapeHtml(t("adminUnavailableStatus"))}</span>`;
    return `<article class="admin-product-row" data-product-id="${escapeHtml(product.id)}">
      <img class="admin-product-image" src="${escapeHtml(product.image || "")}" alt="${escapeHtml(product.name)}" loading="lazy">
      <div class="admin-product-copy"><h3>${escapeHtml(product.name)}</h3><p>${escapeHtml(prices)}</p></div>
      ${availability}
      <div class="admin-product-actions">
        <button class="admin-secondary-button" type="button" data-admin-edit="${escapeHtml(product.id)}" aria-label="${escapeHtml(t("adminEdit"))}: ${escapeHtml(product.name)}" title="${escapeHtml(t("adminEdit"))}">✎</button>
        <button class="admin-secondary-button danger" type="button" data-admin-delete="${escapeHtml(product.id)}" aria-label="${escapeHtml(t("adminDelete"))}: ${escapeHtml(product.name)}" title="${escapeHtml(t("adminDelete"))}">×</button>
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
  adminImageOptional.textContent = t(product ? "adminImageOptional" : "adminImageRequired");
  adminProductTitle.textContent = t(product ? "adminEditTitle" : "adminNewTitle");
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
  navigateToPage("catalog");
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
    if (!response.ok) throw new Error(t("adminReportFailed"));
    showToast(t("adminReportSent"));
  } catch {
    showToast(t("adminReportFailed"));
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
  if (!product || !window.confirm(t("adminConfirmDelete", { name: product.name }))) return;
  try {
    const response = await fetch(`/api/admin/products/${encodeURIComponent(product.id)}`, {
      method: "DELETE",
      headers: adminHeaders(),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(t("adminDeleteFailed"));
    await Promise.all([loadAdminProducts(), loadProductCatalog()]);
    applyLocale();
    showToast(t("adminDeleteSuccess"));
  } catch {
    showToast(t("adminDeleteFailed"));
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
      adminFormError.textContent = t("adminPriceInvalid", { size: checkbox.value });
      return;
    }
    prices[checkbox.value] = price;
  }
  if (!Object.keys(prices).length) {
    adminFormError.textContent = t("adminPriceRequired");
    return;
  }
  if (!editingProductId && !adminProductImage.files.length) {
    adminFormError.textContent = t("adminImageRequiredError");
    return;
  }
  const payload = new FormData(adminProductForm);
  payload.set("prices", JSON.stringify(prices));
  payload.set("is_available", String(document.querySelector("#admin-product-available").checked));
  payload.set("remove_image", String(document.querySelector("#admin-remove-image").checked));
  const endpoint = editingProductId
    ? `/api/admin/products/${encodeURIComponent(editingProductId)}`
    : "/api/admin/products";
  adminSaveButton.disabled = true;
  adminSaveButton.querySelector("span").textContent = t("adminSaving");
  adminFormError.textContent = "";
  try {
    const response = await fetch(endpoint, {
      method: editingProductId ? "PUT" : "POST",
      headers: adminHeaders(),
      body: payload,
    });
    const result = await response.json();
    if (!response.ok) throw new Error(t("adminSaveFailed"));
    closeAdminProductForm();
    await Promise.all([loadAdminProducts(), loadProductCatalog()]);
    applyLocale();
    showToast(t(editingProductId ? "adminProductUpdated" : "adminProductAdded"));
  } catch {
    adminFormError.textContent = t("adminSaveFailed");
  } finally {
    adminSaveButton.disabled = false;
    adminSaveButton.querySelector("span").textContent = t("adminSave");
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
    await loadCustomerOrders();
    PRODUCTS.forEach((product) => renderControl(product.id, selectedSizes[product.id]));
    renderCart();
    closeCheckout();
    telegram.HapticFeedback?.notificationOccurred("success");
    const paymentMessage = result.payment?.method === "telegram"
      ? (result.payment.invoice_sent ? t("invoiceSent") : t("invoiceMissing"))
      : "";
    telegram.showAlert?.(
      t("orderNumber", { id: result.order_id, total: money(result.total) }) + paymentMessage,
      () => telegram.close?.(),
    );
    if (!telegram.showAlert) {
      showToast(t("orderNumber", { id: result.order_id, total: money(result.total) }) + paymentMessage);
      telegram.close?.();
    }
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
loadCustomerOrders();
window.setInterval(rotateHeroImage, HERO_IMAGE_ROTATION_MS);
window.setInterval(() => {
  if (!document.hidden) loadProductCatalog().finally(applyLocale);
}, CATALOG_REFRESH_MS);
window.setInterval(() => {
  if (!document.hidden) refreshHeroImagePool();
}, HERO_IMAGE_REFRESH_MS);
window.setInterval(() => {
  if (!document.hidden) loadCustomerOrders();
}, 30_000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) loadProductCatalog().finally(applyLocale);
  if (!document.hidden) refreshHeroImagePool();
  if (!document.hidden) loadCustomerOrders();
});
telegramWebApp?.onEvent?.("themeChanged", applyColorScheme);
systemColorScheme.addEventListener?.("change", applyColorScheme);
telegramWebApp?.ready();
telegramWebApp?.expand();
loadPaymentConfig();