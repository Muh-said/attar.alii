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
      price10ml: 120000,
      image: "/assets/products/14.webp",
      popular: true,
    },
    {
      id: "oud-royal",
      name: "Oud Royal",
      description: "Ud · za'faron · teri. Chuqur va hashamatli sharqona ifor.",
      category: "men",
      type: "dekant",
      price10ml: 150000,
      image: "/assets/products/10.webp",
      popular: true,
    },
    {
      id: "rose-velours",
      name: "Rose Velours",
      description: "Atirgul · mushk · bergamot. Nafis va jozibali gulli kompozitsiya.",
      category: "women",
      type: "dekant",
      price10ml: 110000,
      image: "/assets/products/11.webp",
      popular: false,
    },
    {
      id: "santal-blanc",
      name: "Santal Blanc",
      description: "Oq sandal · kardamon · iris. Tiniq va zamonaviy uniseks atir.",
      category: "all",
      type: "original",
      price10ml: 130000,
      image: "/assets/products/12.webp",
      popular: false,
    },
  ];

  const state = {
    products: [...DEFAULT_PRODUCTS],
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
  };

  if (state.cart.length === 0) {
    state.cart = [
      { id: "amber-noir", name: "Amber Noir", ml: 10, type: "dekant", unitPrice: 120000, qty: 1, image: "/assets/products/14.webp" },
      { id: "oud-royal", name: "Oud Royal", ml: 10, type: "dekant", unitPrice: 150000, qty: 1, image: "/assets/products/10.webp" },
    ];
  }

  const formatPrice = (num) => `${Number(num || 0).toLocaleString("ru-RU")} so'm`;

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

  const navigate = (screenId) => {
    if (state.currentScreen !== screenId) {
      state.previousScreen = state.currentScreen;
    }
    state.currentScreen = screenId;

    document.querySelectorAll(".screen").forEach((s) => {
      s.classList.toggle("active", s.id === screenId);
    });

    const targetEl = document.getElementById(screenId);
    const bottomNav = document.getElementById("bottom-nav");
    if (bottomNav && targetEl) {
      bottomNav.hidden = !targetEl.classList.contains("has-nav");
    }

    document.querySelectorAll(".bottom-nav .nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.target === screenId);
    });

    if (screenId === "screen-favorites") renderFavorites();
    if (screenId === "screen-cart") renderCart();
    if (screenId === "screen-checkout") renderCheckout();
    if (screenId === "screen-profile") renderProfile();
  };

  const createProductCard = (product) => {
    const card = document.createElement("article");
    card.className = "product-card";
    const typeLabel = product.type === "original" ? "Original" : "Dekant";
    card.innerHTML = `
      <div class="product-card-img-wrap">
        <img class="product-card-img" src="${product.image}" alt="${product.name}" loading="lazy">
      </div>
      <h4 class="product-card-title">${product.name}</h4>
      <p class="product-card-meta">${typeLabel} · 10 ml</p>
      <span class="product-card-price">${formatPrice(product.price10ml)}</span>
    `;
    card.addEventListener("click", () => openProductDetail(product));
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
    const filtered = state.products.filter((p) => {
      if (state.catalogFilter === "all") return true;
      return p.type === state.catalogFilter;
    });
    if (filtered.length === 0) {
      grid.innerHTML = '<p class="empty-state">Mahsulotlar topilmadi</p>';
      return;
    }
    filtered.forEach((p) => grid.appendChild(createProductCard(p)));
  };

  const calcDetailPrice = () => {
    if (!state.selectedProduct) return 0;
    const base10 = state.selectedProduct.price10ml || 120000;
    const mlMultiplier = state.selectedMl / 10;
    const typeMultiplier = state.selectedType === "original" ? 1.15 : 1;
    return Math.round((base10 * mlMultiplier * typeMultiplier) / 1000) * 1000;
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

    document.querySelectorAll("#detail-volume-chips .chip").forEach((c) => {
      c.classList.toggle("active", Number(c.dataset.ml) === state.selectedMl);
    });
    document.querySelectorAll("#detail-type-chips .chip").forEach((c) => {
      c.classList.toggle("active", c.dataset.type === state.selectedType);
    });
  };

  const openProductDetail = (product) => {
    state.selectedProduct = product;
    state.selectedMl = 10;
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
          <p class="list-card-meta">${p.type === "original" ? "Original" : "Dekant"} · 10 ml</p>
          <span class="list-card-price">${formatPrice(p.price10ml)}</span>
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
          <p class="list-card-meta">${item.type === "original" ? "Original" : "Dekant"} · ${item.ml} ml · ${item.qty} dona</p>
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
    const nameInput = document.getElementById("order-name");
    const phoneInput = document.getElementById("order-phone");
    if (nameInput && !nameInput.value && state.user.name !== "Mehmon") nameInput.value = state.user.name;
    if (phoneInput && !phoneInput.value && state.user.phone) phoneInput.value = state.user.phone;
  };

  const renderProfile = () => {
    const name = state.user.name || "Mehmon";
    document.getElementById("profile-name").textContent = name;
    document.getElementById("profile-avatar").textContent = name.charAt(0).toUpperCase();
    document.getElementById("profile-phone").textContent = state.user.phone || "";
  };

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
        description: p.description || p.notes || "Original va dekant parfyum.",
        category: p.category || "all",
        type: p.type || "dekant",
        price10ml: Number(p.price10ml || p.price || 120000),
        image: p.image && (p.image.startsWith("/assets/") || p.image.startsWith("/api/")) ? p.image : "/assets/products/14.webp",
        popular: i < 4,
      }));

      const existingIds = new Set(DEFAULT_PRODUCTS.map((d) => d.id));
      state.products = [...DEFAULT_PRODUCTS, ...mapped.filter((m) => !existingIds.has(m.id))];
      renderHome();
      renderCatalog();
    } catch {
      // Keep default Figma products when offline
    }
  };

  const initSnow = () => {
    const layer = document.getElementById("snow-layer");
    if (!layer) return;
    for (let i = 0; i < 18; i += 1) {
      const flake = document.createElement("span");
      flake.className = "snowflake";
      flake.style.left = `${Math.random() * 100}%`;
      flake.style.animationDuration = `${6 + Math.random() * 8}s`;
      flake.style.animationDelay = `${Math.random() * 5}s`;
      flake.style.opacity = `${0.35 + Math.random() * 0.5}`;
      layer.appendChild(flake);
    }
  };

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

  document.getElementById("hero-banner-cta")?.addEventListener("click", () => navigate("screen-catalog"));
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
      state.cart.push({
        id: p.id,
        name: p.name,
        ml: state.selectedMl,
        type: state.selectedType,
        unitPrice,
        qty: 1,
        image: p.image,
      });
    }
    saveCart();
    showToast("Savatga qo'shildi");
  });

  document.getElementById("btn-go-checkout")?.addEventListener("click", () => {
    if (state.cart.length === 0) {
      showToast("Savatcha bo'sh");
      return;
    }
    navigate("screen-checkout");
  });

  document.getElementById("checkout-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      customer_name: document.getElementById("order-name").value.trim(),
      phone: document.getElementById("order-phone").value.trim(),
      city: document.getElementById("order-city").value.trim(),
      address: document.getElementById("order-address").value.trim(),
      note: document.getElementById("order-note").value.trim(),
      items: state.cart,
      total: getCartTotal(),
    };

    try {
      await fetch("/api/customer/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch {
      // Fallback to Telegram WebApp data
    }

    if (tg && typeof tg.sendData === "function") {
      try {
        tg.sendData(JSON.stringify(payload));
      } catch {
        // Ignore if not launched via keyboard button
      }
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

  document.getElementById("menu-theme-toggle")?.addEventListener("click", () => {
    applyTheme(state.theme === "light" ? "dark" : "light");
  });

  document.getElementById("menu-my-orders")?.addEventListener("click", () => showToast("Buyurtmalar tarixi tez kunda"));
  document.getElementById("menu-my-addresses")?.addEventListener("click", () => showToast("Manzil buyurtma vaqtida kiritiladi"));
  document.getElementById("menu-language")?.addEventListener("click", () => showToast("Til: O'zbekcha"));

  // Init
  applyTheme(state.theme);
  saveCart();
  renderHome();
  renderCatalog();
  initSnow();
  loadBackendProducts();
})();
