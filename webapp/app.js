(() => {
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  if (tg) {
    tg.ready();
    tg.expand();
  }

  const DEFAULT_PRODUCTS = [
    {
      id: "amber-noir",
      name: "Amber Noir",
      description: "Amber · vanil · sandal. Kechki, iliq va uzoq saqlanadigan hid.",
      category: "men",
      type: "dekant",
      prices: { 10: 120000, 20: 230000, 30: 330000, 50: 520000, 100: 950000 },
      image: "/assets/products/14.webp",
      outOfStock: false,
    },
    {
      id: "oud-royal",
      name: "Oud Royal",
      description: "Ud · za'faron · teri. Chuqur va hashamatli sharqona ifor.",
      category: "men",
      type: "dekant",
      prices: { 10: 150000, 20: 290000, 30: 420000, 50: 650000, 100: 1200000 },
      image: "/assets/products/10.webp",
      outOfStock: false,
    },
    {
      id: "rose-velours",
      name: "Rose Velours",
      description: "Atirgul · mushk · bergamot. Nafis va jozibali gulli kompozitsiya.",
      category: "women",
      type: "dekant",
      prices: { 10: 110000, 20: 210000, 30: 300000, 50: 480000, 100: 880000 },
      image: "/assets/products/11.webp",
      outOfStock: false,
    },
    {
      id: "santal-blanc",
      name: "Santal Blanc",
      description: "Oq sandal · kardamon · iris. Tiniq va zamonaviy uniseks atir.",
      category: "all",
      type: "original",
      prices: { 10: 130000, 20: 250000, 30: 360000, 50: 580000, 100: 1050000 },
      image: "/assets/products/12.webp",
      outOfStock: false,
    },
  ];

  const savedCustomProducts = JSON.parse(localStorage.getItem("ma_custom_products") || "null");

  const state = {
    products: Array.isArray(savedCustomProducts) && savedCustomProducts.length ? savedCustomProducts : [...DEFAULT_PRODUCTS],
    currentScreen: "screen-splash",
    previousScreen: "screen-home",
    selectedProduct: null,
    selectedMl: 10,
    selectedType: "dekant",
    homeCategory: "all",
    catalogFilter: "all",
    searchQuery: "",
    favorites: JSON.parse(localStorage.getItem("ma_favorites") || '["amber-noir","rose-velours","oud-royal"]'),
    cart: JSON.parse(localStorage.getItem("ma_cart") || "[]"),
    user: JSON.parse(localStorage.getItem("ma_user") || '{"name":"Mehmon","phone":""}'),
    theme: localStorage.getItem("ma_theme") || "light",
    lang: localStorage.getItem("ma_lang") || "O'zbekcha",
    seasonMode: localStorage.getItem("ma_season") || "auto",
    deliveryMode: "pickup",
    deliveryLocation: "Olib ketish",
    naborSelection: [],
    isAdmin: false,
    orders: JSON.parse(localStorage.getItem("ma_orders") || "[]"),
  };

  const formatPrice = (num) => `${Number(num || 0).toLocaleString("ru-RU")} so'm`;

  const getMinPrice = (p) => {
    const vals = Object.values(p.prices || {}).filter((v) => Number(v) > 0);
    return vals.length ? Math.min(...vals) : 120000;
  };

  const showToast = (msg) => {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      el.hidden = true;
    }, 2400);
  };

  const applyTheme = (theme) => {
    state.theme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("ma_theme", theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute("content", theme === "dark" ? "#0D0C0A" : "#F7F2E8");
    const label = document.getElementById("theme-menu-label");
    if (label) label.textContent = theme === "dark" ? "Mavzu: tungi" : "Mavzu: yorug'";
  };

  const detectAutoSeason = () => {
    const m = new Date().getMonth() + 1;
    if (m === 3) return "ramazon";
    if (m >= 6 && m <= 8) return "yoz";
    if (m >= 9 && m <= 11) return "kuz";
    return "qish";
  };

  const renderSeasonParticles = () => {
    const activeSeason = state.seasonMode === "auto" ? detectAutoSeason() : state.seasonMode;
    const layer = document.getElementById("snow-layer");
    const garland = document.getElementById("season-garland");
    const splashSub = document.getElementById("splash-season-text");
    const seasonLabel = document.getElementById("season-menu-label");

    if (seasonLabel) {
      const names = { auto: "Avto", qish: "Qish", ramazon: "Ramazon", yoz: "Yoz", kuz: "Kuz" };
      seasonLabel.textContent = `Mavsum: ${names[state.seasonMode] || "Avto"}`;
    }

    if (garland) {
      garland.style.display = "block";
      if (activeSeason === "qish") {
        garland.innerHTML = `<svg viewBox="0 0 390 28" preserveAspectRatio="none" class="garland-svg"><path d="M0,4 Q48,18 97,6 T195,6 T292,6 T390,4" fill="none" stroke="rgba(160,120,55,0.45)" stroke-width="1.5"/><circle cx="24" cy="10" r="4" class="bulb-red"/><circle cx="62" cy="14" r="4" class="bulb-gold"/><circle cx="97" cy="6" r="4" class="bulb-green"/><circle cx="136" cy="12" r="4" class="bulb-red"/><circle cx="172" cy="14" r="4" class="bulb-gold"/><circle cx="212" cy="9" r="4" class="bulb-green"/><circle cx="252" cy="13" r="4" class="bulb-red"/><circle cx="292" cy="6" r="4" class="bulb-gold"/><circle cx="332" cy="12" r="4" class="bulb-green"/><circle cx="368" cy="8" r="4" class="bulb-red"/></svg>`;
      } else if (activeSeason === "ramazon") {
        garland.innerHTML = `<svg viewBox="0 0 390 28" preserveAspectRatio="none" class="garland-svg"><path d="M0,4 Q97,18 195,6 T390,4" fill="none" stroke="rgba(201,158,72,0.5)" stroke-width="1.5"/><text x="40" y="18" font-size="13" fill="#d4af37">☪</text><text x="120" y="15" font-size="11" fill="#eab84d">✦</text><text x="195" y="18" font-size="14" fill="#d4af37">☪</text><text x="275" y="15" font-size="11" fill="#eab84d">✦</text><text x="345" y="18" font-size="13" fill="#d4af37">☪</text></svg>`;
      } else if (activeSeason === "yoz") {
        garland.innerHTML = `<svg viewBox="0 0 390 28" preserveAspectRatio="none" class="garland-svg"><path d="M0,4 Q97,14 195,6 T390,4" fill="none" stroke="rgba(229,169,60,0.4)" stroke-width="1.5"/><text x="45" y="17" font-size="13" fill="#e5a93c">☀</text><text x="145" y="16" font-size="12" fill="#eab84d">☀</text><text x="245" y="16" font-size="12" fill="#eab84d">☀</text><text x="345" y="17" font-size="13" fill="#e5a93c">☀</text></svg>`;
      } else {
        garland.innerHTML = `<svg viewBox="0 0 390 28" preserveAspectRatio="none" class="garland-svg"><path d="M0,4 Q97,16 195,6 T390,4" fill="none" stroke="rgba(200,109,59,0.45)" stroke-width="1.5"/><text x="38" y="17" font-size="13">🍂</text><text x="135" y="15" font-size="12">🍁</text><text x="235" y="16" font-size="13">🍂</text><text x="335" y="15" font-size="12">🍁</text></svg>`;
      }
    }
    if (splashSub) {
      const texts = {
        qish: "Qishki kolleksiya · Extra Original Parfum",
        ramazon: "Ramazon muborak · Extra Original Parfum",
        yoz: "Yozgi tarovat · Extra Original Parfum",
        kuz: "Kuzgi iliqlik · Extra Original Parfum",
      };
      splashSub.textContent = texts[activeSeason] || "Extra Original Parfum";
    }

    if (!layer) return;
    layer.innerHTML = "";
    const charMap = { qish: "❄", ramazon: "✦", yoz: "☀", kuz: "🍂" };
    const colorMap = { qish: "#c99e48", ramazon: "#d4af37", yoz: "#e5a93c", kuz: "#c86d3b" };
    const char = charMap[activeSeason] || "❄";

    for (let i = 0; i < 16; i += 1) {
      const p = document.createElement("span");
      p.className = "particle";
      p.textContent = char;
      p.style.color = colorMap[activeSeason] || "#c99e48";
      p.style.left = `${Math.random() * 100}%`;
      p.style.animationDuration = `${6 + Math.random() * 8}s`;
      p.style.animationDelay = `${Math.random() * 5}s`;
      p.style.opacity = `${0.4 + Math.random() * 0.45}`;
      layer.appendChild(p);
    }
  };

  const navigate = (screenId) => {
    if (state.currentScreen !== screenId) state.previousScreen = state.currentScreen;
    state.currentScreen = screenId;

    document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === screenId));

    const targetEl = document.getElementById(screenId);
    const bottomNav = document.getElementById("bottom-nav");
    if (bottomNav && targetEl) bottomNav.hidden = !targetEl.classList.contains("has-nav");

    document.querySelectorAll(".bottom-nav .nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.target === screenId);
    });

    if (screenId === "screen-favorites") renderFavorites();
    if (screenId === "screen-cart") renderCart();
    if (screenId === "screen-checkout") renderCheckout();
    if (screenId === "screen-profile") renderProfile();
  };

  const saveProducts = () => {
    localStorage.setItem("ma_custom_products", JSON.stringify(state.products));
    renderHome();
    renderCatalog();
  };

  const createProductCard = (product) => {
    const card = document.createElement("article");
    card.className = "product-card";
    const typeLabel = product.type === "original" ? "Original" : "Dekant";
    const firstMl = Object.keys(product.prices || {})[0] || 10;

    card.innerHTML = `
      <div class="product-card-img-wrap">
        <img class="product-card-img" src="${product.image}" alt="${product.name}" loading="lazy">
      </div>
      <h4 class="product-card-title">${product.name}</h4>
      <p class="product-card-meta">${firstMl} ml</p>
      <span class="product-card-price">${formatPrice(getMinPrice(product))}</span>
      ${product.outOfStock ? '<span class="out-of-stock-badge">Qolmadi</span>' : ""}
      ${
        state.isAdmin
          ? `<div class="admin-card-actions">
              <button type="button" class="admin-mini-btn" data-adm="stock">${product.outOfStock ? "Bor" : "Qolmadi"}</button>
              <button type="button" class="admin-mini-btn" data-adm="edit">Tahrir</button>
              <button type="button" class="admin-mini-btn danger" data-adm="del">O'chir</button>
            </div>`
          : ""
      }
    `;

    card.addEventListener("click", (e) => {
      const admBtn = e.target.closest("[data-adm]");
      if (admBtn) {
        e.stopPropagation();
        const act = admBtn.dataset.adm;
        if (act === "stock") {
          product.outOfStock = !product.outOfStock;
          saveProducts();
          showToast(product.outOfStock ? "Qolmadi deb belgilandi" : "Sotuvga qaytarildi");
        } else if (act === "edit") {
          openAdminModal(product);
        } else if (act === "del") {
          state.products = state.products.filter((x) => x.id !== product.id);
          saveProducts();
          showToast("Mahsulot o'chirildi");
        }
        return;
      }
      if (product.outOfStock) {
        showToast("Hozircha bu mahsulot qolmadi");
        return;
      }
      openProductDetail(product);
    });

    return card;
  };

  const renderHome = () => {
    const grid = document.getElementById("home-popular-grid");
    if (!grid) return;
    grid.innerHTML = "";
    const q = state.searchQuery.trim().toLowerCase();
    const filtered = state.products.filter((p) => {
      const matchCat = state.homeCategory === "all" || p.category === state.homeCategory || p.category === "all";
      const matchSearch = !q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
    const list = q ? filtered : filtered.slice(0, 4);
    if (list.length === 0) {
      grid.innerHTML = '<p class="empty-state">Atir topilmadi</p>';
      return;
    }
    list.forEach((p) => grid.appendChild(createProductCard(p)));
  };

  const renderCatalog = () => {
    const grid = document.getElementById("catalog-grid");
    if (!grid) return;
    grid.innerHTML = "";
    const filtered = state.products.filter((p) => state.catalogFilter === "all" || p.type === state.catalogFilter);
    if (filtered.length === 0) {
      grid.innerHTML = '<p class="empty-state">Mahsulotlar topilmadi</p>';
      return;
    }
    filtered.forEach((p) => grid.appendChild(createProductCard(p)));
  };

  const calcDetailPrice = () => {
    if (!state.selectedProduct) return 0;
    return state.selectedProduct.prices?.[state.selectedMl] || getMinPrice(state.selectedProduct);
  };

  const updateDetailUI = () => {
    const p = state.selectedProduct;
    if (!p) return;
    document.getElementById("detail-image").src = p.image;
    document.getElementById("detail-image").alt = p.name;
    document.getElementById("detail-title").textContent = p.name;
    document.getElementById("detail-desc").textContent = p.description;
    document.getElementById("detail-price").textContent = formatPrice(calcDetailPrice());

    const favBtn = document.getElementById("product-fav-btn");
    favBtn.classList.toggle("active", state.favorites.includes(p.id));

    const availableMls = Object.keys(p.prices || {}).map(Number);
    document.querySelectorAll("#detail-volume-chips .chip").forEach((c) => {
      const ml = Number(c.dataset.ml);
      const isAvail = availableMls.includes(ml);
      c.style.display = isAvail ? "inline-flex" : "none";
      c.classList.toggle("active", ml === state.selectedMl);
    });
  };

  const openProductDetail = (product) => {
    state.selectedProduct = product;
    const availableMls = Object.keys(product.prices || {}).map(Number);
    state.selectedMl = availableMls[0] || 10;
    state.selectedType = product.type || "dekant";
    updateDetailUI();
    navigate("screen-product");
  };

  const renderFavorites = () => {
    const list = document.getElementById("favorites-list");
    if (!list) return;
    list.innerHTML = "";
    const favProducts = state.products.filter((p) => state.favorites.includes(p.id));
    if (favProducts.length === 0) {
      list.innerHTML = '<p class="empty-state">Sevimlilar ro\'yxati bo\'sh</p>';
      return;
    }
    favProducts.forEach((p) => {
      const item = document.createElement("div");
      item.className = "list-card";
      item.innerHTML = `
        <img class="list-card-img" src="${p.image}" alt="${p.name}">
        <div class="list-card-body">
          <h4 class="list-card-title">${p.name}</h4>
          <p class="list-card-meta">${p.type === "original" ? "Original" : "Dekant"}</p>
          <span class="list-card-price">${formatPrice(getMinPrice(p))}</span>
        </div>
      `;
      item.addEventListener("click", () => openProductDetail(p));
      list.appendChild(item);
    });
  };

  const saveCart = () => {
    localStorage.setItem("ma_cart", JSON.stringify(state.cart));
    const count = state.cart.reduce((sum, i) => sum + i.qty, 0);
    const badge = document.getElementById("cart-badge");
    if (badge) {
      badge.textContent = String(count);
      badge.hidden = count === 0;
    }
  };

  const getCartTotal = () => state.cart.reduce((sum, i) => sum + i.unitPrice * i.qty, 0);

  const renderCart = () => {
    const list = document.getElementById("cart-list");
    const totalEl = document.getElementById("cart-total-price");
    if (!list) return;
    list.innerHTML = "";
    if (state.cart.length === 0) {
      list.innerHTML = '<p class="empty-state">Savatchangiz bo\'sh</p>';
      if (totalEl) totalEl.textContent = formatPrice(0);
      return;
    }
    state.cart.forEach((item, idx) => {
      const row = document.createElement("div");
      row.className = "list-card";
      row.innerHTML = `
        <img class="list-card-img" src="${item.image}" alt="${item.name}">
        <div class="list-card-body">
          <h4 class="list-card-title">${item.name}</h4>
          <p class="list-card-meta">${item.type === "nabor" ? "Nabor 5+1" : item.type === "original" ? "Original" : "Dekant"} · ${item.ml} ml · ${item.qty} dona</p>
          <span class="list-card-price">${formatPrice(item.unitPrice * item.qty)}</span>
        </div>
        <div class="qty-controls">
          <button type="button" class="qty-btn" data-act="dec">−</button>
          <span>${item.qty}</span>
          <button type="button" class="qty-btn" data-act="inc">+</button>
        </div>
      `;
      row.querySelector('[data-act="dec"]').addEventListener("click", () => {
        if (item.qty > 1) item.qty -= 1;
        else state.cart.splice(idx, 1);
        saveCart();
        renderCart();
      });
      row.querySelector('[data-act="inc"]').addEventListener("click", () => {
        item.qty += 1;
        saveCart();
        renderCart();
      });
      list.appendChild(row);
    });
    if (totalEl) totalEl.textContent = formatPrice(getCartTotal());
  };

  const renderCheckout = () => {
    document.getElementById("checkout-total-price").textContent = formatPrice(getCartTotal());
  };

  const renderProfile = () => {
    const name = state.user.name || "Mehmon";
    document.getElementById("profile-name").textContent = name;
    document.getElementById("profile-avatar").textContent = name.charAt(0).toUpperCase();
    document.getElementById("profile-phone").textContent = state.user.phone || "";
    const langBtn = document.querySelector("#menu-language span");
    if (langBtn) langBtn.textContent = `Til: ${state.lang}`;
  };

  const openModal = (id) => {
    const el = document.getElementById(id);
    if (el) el.hidden = false;
  };
  const closeModal = (id) => {
    const el = document.getElementById(id);
    if (el) el.hidden = true;
  };

  document.querySelectorAll(".modal-close").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.close));
  });

  // Nabor 5+1
  const openNaborModal = () => {
    state.naborSelection = [];
    const grid = document.getElementById("nabor-grid");
    const counter = document.getElementById("nabor-counter");
    grid.innerHTML = "";
    counter.textContent = "5 ta 10 ml tanlang, 6-chisi tekin! (0 / 6)";

    state.products.filter((p) => !p.outOfStock).forEach((p) => {
      const item = document.createElement("div");
      item.className = "nabor-item";
      item.innerHTML = `<img src="${p.image}" alt="${p.name}"><span>${p.name}</span>`;
      item.addEventListener("click", () => {
        if (state.naborSelection.length >= 6) {
          showToast("6 ta atir tanlandi");
          return;
        }
        state.naborSelection.push(p);
        item.classList.add("selected");
        counter.textContent = `5 ta 10 ml tanlang, 6-chisi tekin! (${state.naborSelection.length} / 6)`;
      });
      grid.appendChild(item);
    });
    openModal("modal-nabor");
  };

  document.getElementById("btn-nabor-add")?.addEventListener("click", () => {
    if (state.naborSelection.length < 6) {
      showToast("6 ta atir tanlang (5+1)");
      return;
    }
    const sorted = [...state.naborSelection].map((p) => p.prices?.[10] || getMinPrice(p)).sort((a, b) => a - b);
    const total5 = sorted.slice(1).reduce((s, v) => s + v, 0);
    state.cart.push({
      id: `nabor-${Date.now()}`,
      name: `Nabor 5+1 (${state.naborSelection.map((p) => p.name).join(", ")})`,
      ml: 60,
      type: "nabor",
      unitPrice: total5,
      qty: 1,
      image: "/assets/naborlar.webp",
    });
    saveCart();
    closeModal("modal-nabor");
    showToast("Nabor savatga qo'shildi!");
  });

  // Groq AI Chat
  document.getElementById("btn-open-ai")?.addEventListener("click", () => openModal("modal-ai"));
  document.getElementById("ai-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = document.getElementById("ai-input");
    const box = document.getElementById("ai-messages");
    const q = input.value.trim();
    if (!q) return;
    input.value = "";
    box.innerHTML += `<div class="ai-msg user">${q}</div>`;
    box.scrollTop = box.scrollHeight;

    try {
      const langMap = { "O'zbekcha": "uz", "Кириллча": "uz-Cyrl", "Русский": "ru", "English": "en" };
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Init-Data": tg?.initData || "",
        },
        body: JSON.stringify({ message: q, language: langMap[state.lang] || "uz" }),
      });
      const data = await res.json();
      const reply = data.reply || data.answer || data.message || data.text;
      box.innerHTML += `<div class="ai-msg bot">${reply || "Kechirasiz, javob olishda xatolik yuz berdi."}</div>`;
    } catch {
      box.innerHTML += `<div class="ai-msg bot">Server bilan bog'lanishda xatolik yuz berdi.</div>`;
    }
    box.scrollTop = box.scrollHeight;
  });

  // Admin Modal
  const openAdminModal = (product = null) => {
    document.getElementById("admin-form-title").textContent = product ? "Mahsulotni tahrirlash" : "Mahsulot qo'shish";
    document.getElementById("admin-edit-id").value = product ? product.id : "";
    document.getElementById("admin-prod-name").value = product ? product.name : "";
    if (document.getElementById("admin-prod-category")) {
      document.getElementById("admin-prod-category").value = product ? (product.category || "all") : "all";
    }
    document.getElementById("admin-prod-img").value = product ? product.image : "/assets/products/14.webp";
    document.getElementById("admin-prod-desc").value = product ? product.description : "";

    document.querySelectorAll(".adm-vol-chk").forEach((chk) => {
      const ml = Number(chk.value);
      const priceInput = document.querySelector(`.adm-vol-price[data-ml="${ml}"]`);
      if (product) {
        const has = product.prices && product.prices[ml] > 0;
        chk.checked = !!has;
        if (priceInput) priceInput.value = has ? product.prices[ml] : "";
      } else {
        chk.checked = ml === 10;
        if (priceInput) priceInput.value = ml === 10 ? "120000" : "";
      }
    });
    openModal("modal-admin");
  };

  document.getElementById("admin-prod-file")?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    document.getElementById("admin-file-label").textContent = file.name;
    const reader = new FileReader();
    reader.onload = () => {
      document.getElementById("admin-prod-img").value = String(reader.result || "/assets/products/14.webp");
    };
    reader.readAsDataURL(file);
  });

  document.getElementById("btn-admin-del-img")?.addEventListener("click", () => {
    document.getElementById("admin-prod-img").value = "/assets/products/14.webp";
    document.getElementById("admin-prod-file").value = "";
    document.getElementById("admin-file-label").textContent = "Rasm tanlash (fayldan)";
    showToast("Rasm o'chirildi");
  });

  document.getElementById("admin-product-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const editId = document.getElementById("admin-edit-id").value;
    const name = document.getElementById("admin-prod-name").value.trim();
    const category = document.getElementById("admin-prod-category")?.value || "all";
    const image = document.getElementById("admin-prod-img").value.trim() || "/assets/products/14.webp";
    const description = document.getElementById("admin-prod-desc").value.trim() || "Extra Original Parfum.";

    const prices = {};
    document.querySelectorAll(".adm-vol-chk").forEach((chk) => {
      if (chk.checked) {
        const ml = Number(chk.value);
        const val = Number(document.querySelector(`.adm-vol-price[data-ml="${ml}"]`)?.value || 0);
        if (val > 0) prices[ml] = val;
      }
    });

    if (Object.keys(prices).length === 0) {
      showToast("Kamida 1 ta hajm va narx kiriting");
      return;
    }

    if (editId) {
      const target = state.products.find((p) => p.id === editId);
      if (target) {
        target.name = name;
        target.category = category;
        target.image = image;
        target.description = description;
        target.prices = prices;
      }
      showToast("Mahsulot yangilandi");
    } else {
      state.products.unshift({
        id: `prod-${Date.now()}`,
        name,
        image,
        description,
        category,
        type: "dekant",
        prices,
        outOfStock: false,
      });
      showToast("Yangi mahsulot qo'shildi");
    }
    saveProducts();
    closeModal("modal-admin");
  });

  // Event Listeners
  document.getElementById("btn-splash-start")?.addEventListener("click", () => navigate("screen-login"));
  document.getElementById("login-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = document.getElementById("login-name").value.trim() || "Mehmon";
    const phone = document.getElementById("login-phone").value.trim();
    state.user = { name, phone };
    localStorage.setItem("ma_user", JSON.stringify(state.user));
    navigate("screen-home");
  });

  document.getElementById("btn-telegram-login")?.addEventListener("click", () => {
    const tgUser = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;
    if (tgUser) {
      state.user = { name: tgUser.first_name || "Telegram", phone: "" };
      localStorage.setItem("ma_user", JSON.stringify(state.user));
    }
    navigate("screen-home");
  });

  document.getElementById("home-search")?.addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderHome();
  });

  document.getElementById("hero-banner-cta")?.addEventListener("click", openNaborModal);
  document.getElementById("btn-see-all-popular")?.addEventListener("click", () => navigate("screen-catalog"));

  document.querySelectorAll("#home-category-chips .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.querySelectorAll("#home-category-chips .chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      state.homeCategory = chip.dataset.category;
      renderHome();
    });
  });

  document.querySelectorAll("#catalog-type-chips .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.querySelectorAll("#catalog-type-chips .chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      state.catalogFilter = chip.dataset.filter;
      renderCatalog();
    });
  });

  document.querySelectorAll("#detail-volume-chips .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      state.selectedMl = Number(chip.dataset.ml);
      updateDetailUI();
    });
  });

  document.querySelectorAll("#detail-type-chips .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      state.selectedType = chip.dataset.type;
      updateDetailUI();
    });
  });

  document.getElementById("product-fav-btn")?.addEventListener("click", () => {
    const p = state.selectedProduct;
    if (!p) return;
    const idx = state.favorites.indexOf(p.id);
    if (idx >= 0) state.favorites.splice(idx, 1);
    else state.favorites.push(p.id);
    localStorage.setItem("ma_favorites", JSON.stringify(state.favorites));
    updateDetailUI();
  });

  document.getElementById("btn-add-to-cart")?.addEventListener("click", () => {
    const p = state.selectedProduct;
    if (!p) return;
    const unitPrice = calcDetailPrice();
    const existing = state.cart.find((i) => i.id === p.id && i.ml === state.selectedMl && i.type === state.selectedType);
    if (existing) existing.qty += 1;
    else {
      state.cart.push({ id: p.id, name: p.name, ml: state.selectedMl, type: state.selectedType, unitPrice, qty: 1, image: p.image });
    }
    saveCart();
    showToast("Savatga qo'shildi");
  });

  document.getElementById("btn-go-checkout")?.addEventListener("click", () => {
    if (state.cart.length === 0) return showToast("Savatcha bo'sh");
    navigate("screen-checkout");
  });

  // Delivery Buttons (Olib ketish / Joylashuvni yuborish)
  document.getElementById("btn-delivery-pickup")?.addEventListener("click", () => {
    state.deliveryMode = "pickup";
    state.deliveryLocation = "Olib ketish";
    document.getElementById("btn-delivery-pickup").classList.add("active");
    document.getElementById("btn-delivery-location").classList.remove("active");
    document.getElementById("checkout-address-status").textContent = "Olib ketish tanlandi";
  });

  document.getElementById("btn-delivery-location")?.addEventListener("click", () => {
    state.deliveryMode = "location";
    document.getElementById("btn-delivery-location").classList.add("active");
    document.getElementById("btn-delivery-pickup").classList.remove("active");
    const statusEl = document.getElementById("checkout-address-status");
    statusEl.textContent = "Joylashuv aniqlanmoqda...";

    if (!navigator.geolocation) {
      state.deliveryLocation = "Joylashuv aniqlanmadi";
      statusEl.textContent = "Brauzer geolokatsiyani qo'llamaydi";
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        state.deliveryLocation = `https://maps.google.com/?q=${latitude.toFixed(5)},${longitude.toFixed(5)}`;
        statusEl.textContent = `Manzil aniqlandi: ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
      },
      () => {
        state.deliveryLocation = "Joylashuv ruxsati berilmadi";
        statusEl.textContent = "Joylashuvga ruxsat berilmadi";
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  });

  document.getElementById("checkout-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      customer_name: state.user.name || "Mehmon",
      phone: state.user.phone || "",
      delivery_type: state.deliveryMode === "location" ? "delivery" : "pickup",
      payment_method: "cash",
      address: state.deliveryLocation,
      note: document.getElementById("order-note").value.trim(),
      items: state.cart,
      total: getCartTotal(),
      createdAt: new Date().toLocaleString("uz-UZ"),
    };

    state.orders.unshift(payload);
    localStorage.setItem("ma_orders", JSON.stringify(state.orders));

    try {
      await fetch("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Init-Data": tg?.initData || "",
        },
        body: JSON.stringify(payload),
      });
    } catch {
      // Offline fallback
    }

    if (tg && typeof tg.sendData === "function") {
      try {
        tg.sendData(JSON.stringify(payload));
      } catch {}
    }

    state.cart = [];
    saveCart();
    showToast("Buyurtmangiz qabul qilindi!");
    navigate("screen-home");
  });

  document.querySelectorAll(".back-btn").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.dataset.back || "screen-home"));
  });

  document.querySelectorAll(".bottom-nav .nav-item").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.dataset.target));
  });

  // Profile Menu Actions
  document.getElementById("menu-theme-toggle")?.addEventListener("click", () => {
    applyTheme(state.theme === "light" ? "dark" : "light");
  });

  document.getElementById("menu-season-toggle")?.addEventListener("click", () => {
    const order = ["auto", "qish", "ramazon", "yoz", "kuz"];
    const next = order[(order.indexOf(state.seasonMode) + 1) % order.length];
    state.seasonMode = next;
    localStorage.setItem("ma_season", next);
    renderSeasonParticles();
  });

  const I18N = {
    "O'zbekcha": {
      start: "Boshlash", search: "Atir qidirish...", popular: "Mashhurlar", all: "Barchasi",
      catalog: "Katalog", favs: "Sevimlilar", cart: "Savat", order: "Buyurtma", profile: "Profil",
      addCart: "Savatga qo'shish", checkout: "Rasmiylashtirish", sendOrder: "Telegram orqali buyurtma",
      pickup: "Olib ketish", sendLoc: "Joylashuvni yuborish",
      navHome: "Asosiy", navCat: "Katalog", navFav: "Sevimli", navCart: "Savat", navProf: "Profil",
    },
    "Кириллча": {
      start: "Бошлаш", search: "Атир қидириш...", popular: "Машҳурлар", all: "Барчаси",
      catalog: "Каталог", favs: "Севимлилар", cart: "Сават", order: "Буюртма", profile: "Профил",
      addCart: "Саватга қўшиш", checkout: "Расмийлаштириш", sendOrder: "Telegram орқали буюртма",
      pickup: "Олиб кетиш", sendLoc: "Жойлашувни юбориш",
      navHome: "Асосий", navCat: "Каталог", navFav: "Севимли", navCart: "Сават", navProf: "Профил",
    },
    "Русский": {
      start: "Начать", search: "Поиск аромата...", popular: "Популярные", all: "Все",
      catalog: "Каталог", favs: "Избранное", cart: "Корзина", order: "Заказ", profile: "Профиль",
      addCart: "В корзину", checkout: "Оформить", sendOrder: "Заказать через Telegram",
      pickup: "Самовывоз", sendLoc: "Отправить локацию",
      navHome: "Главная", navCat: "Каталог", navFav: "Избранное", navCart: "Корзина", navProf: "Профиль",
    },
    "English": {
      start: "Get Started", search: "Search perfume...", popular: "Popular", all: "All",
      catalog: "Catalog", favs: "Favorites", cart: "Cart", order: "Order", profile: "Profile",
      addCart: "Add to Cart", checkout: "Checkout", sendOrder: "Order via Telegram",
      pickup: "Pickup", sendLoc: "Send Location",
      navHome: "Home", navCat: "Catalog", navFav: "Favorites", navCart: "Cart", navProf: "Profile",
    },
  };

  const applyTranslations = () => {
    const t = I18N[state.lang] || I18N["O'zbekcha"];
    const set = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
    set("btn-splash-start", t.start);
    const search = document.getElementById("home-search");
    if (search) search.placeholder = t.search;
    const pop = document.querySelector("#screen-home .section-title");
    if (pop) pop.textContent = t.popular;
    set("btn-see-all-popular", t.all);
    set("btn-add-to-cart", t.addCart);
    set("btn-go-checkout", t.checkout);
    set("btn-submit-order", t.sendOrder);
    set("btn-delivery-pickup", t.pickup);
    set("btn-delivery-location", t.sendLoc);
    const navLabels = [t.navHome, t.navCat, t.navFav, t.navCart, t.navProf];
    document.querySelectorAll(".bottom-nav .nav-item span:last-child").forEach((el, i) => {
      if (navLabels[i]) el.textContent = navLabels[i];
    });
  };

  document.getElementById("menu-language")?.addEventListener("click", () => {
    const langs = ["O'zbekcha", "Кириллча", "Русский", "English"];
    state.lang = langs[(langs.indexOf(state.lang) + 1) % langs.length];
    localStorage.setItem("ma_lang", state.lang);
    applyTranslations();
    renderProfile();
    showToast(`Til: ${state.lang}`);
  });

  document.getElementById("menu-my-orders")?.addEventListener("click", () => {
    document.getElementById("modal-info-title").textContent = "Buyurtmalarim";
    const body = document.getElementById("modal-info-body");
    if (state.orders.length === 0) {
      body.innerHTML = '<p class="empty-state">Hozircha buyurtmalar yo\'q</p>';
    } else {
      body.innerHTML = state.orders
        .map(
          (o) => `<div class="list-card"><div class="list-card-body"><h4 class="list-card-title">${formatPrice(o.total)}</h4><p class="list-card-meta">${o.address} · ${o.createdAt || ""}</p></div></div>`
        )
        .join("");
    }
    openModal("modal-info");
  });

  document.getElementById("menu-my-addresses")?.addEventListener("click", () => {
    document.getElementById("modal-info-title").textContent = "Manzillarim";
    document.getElementById("modal-info-body").innerHTML = `<div class="list-card"><div class="list-card-body"><h4 class="list-card-title">Oxirgi manzil</h4><p class="list-card-meta">${state.deliveryLocation}</p></div></div>`;
    openModal("modal-info");
  });

  document.getElementById("profile-edit-trigger")?.addEventListener("click", () => {
    document.getElementById("modal-info-title").textContent = "Profilni tahrirlash";
    const body = document.getElementById("modal-info-body");
    body.innerHTML = `
      <form id="profile-edit-form" class="admin-form">
        <input type="text" id="prof-edit-name" class="pill-input" placeholder="Ismingiz" value="${state.user.name || ""}" required>
        <input type="tel" id="prof-edit-phone" class="pill-input" placeholder="+998 __ ___ __ __" value="${state.user.phone || ""}">
        <button type="submit" class="btn-gold-pill full-width">Saqlash</button>
      </form>
    `;
    openModal("modal-info");
    document.getElementById("profile-edit-form")?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      state.user = {
        name: document.getElementById("prof-edit-name").value.trim() || "Mehmon",
        phone: document.getElementById("prof-edit-phone").value.trim(),
      };
      localStorage.setItem("ma_user", JSON.stringify(state.user));
      renderProfile();
      closeModal("modal-info");
      showToast("Profil saqlandi");
    });
  });

  document.getElementById("menu-admin-panel")?.addEventListener("click", () => {
    if (!state.isAdmin) {
      showToast("Faqat adminlar uchun!");
      return;
    }
    openAdminModal(null);
  });

  const loadBackendProducts = async () => {
    try {
      const res = await fetch("/api/products", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const items = Array.isArray(data) ? data : data.products;
      if (!Array.isArray(items) || items.length === 0) return;

      const mapped = items.map((p, i) => ({
        id: p.id || `prod-${i}`,
        name: p.name || p.title || "Atir",
        description: p.description || p.notes || "Extra Original Parfum.",
        category: p.category || "all",
        type: "dekant",
        prices: p.prices && typeof p.prices === "object" ? p.prices : { 10: Number(p.price10ml || p.price || 120000), 20: Number(p.price10ml || p.price || 120000) * 2, 30: Number(p.price10ml || p.price || 120000) * 3, 50: Number(p.price10ml || p.price || 120000) * 4.5, 100: Number(p.price10ml || p.price || 120000) * 8 },
        image: p.image && (p.image.startsWith("/assets/") || p.image.startsWith("/api/")) ? p.image : "/assets/products/14.webp",
        outOfStock: Boolean(p.out_of_stock || p.outOfStock),
      }));

      const existingIds = new Set(state.products.map((d) => d.id));
      state.products = [...state.products, ...mapped.filter((m) => !existingIds.has(m.id))];
      renderHome();
      renderCatalog();
    } catch {}
  };

  const checkAdminAccess = async () => {
    try {
      const res = await fetch("/api/config", {
        headers: { "X-Telegram-Init-Data": tg?.initData || "" },
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      state.isAdmin = Boolean(data.isAdmin || data.is_admin);
      const adminBtn = document.getElementById("menu-admin-panel");
      if (adminBtn) adminBtn.hidden = !state.isAdmin;
      renderHome();
      renderCatalog();
    } catch {
      state.isAdmin = false;
    }
  };

  // Init & Auto-login
  applyTheme(state.theme);
  applyTranslations();
  saveCart();
  renderHome();
  renderCatalog();
  renderSeasonParticles();
  loadBackendProducts();
  checkAdminAccess();

  const savedUserRaw = localStorage.getItem("ma_user");
  const tgUser = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;
  if (savedUserRaw) {
    navigate("screen-home");
  } else if (tgUser) {
    state.user = { name: tgUser.first_name || "Telegram", phone: "" };
    localStorage.setItem("ma_user", JSON.stringify(state.user));
    navigate("screen-home");
  }
})();
