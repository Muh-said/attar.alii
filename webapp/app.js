(() => {
  const HERO_IMAGE_ROTATION_MS = 12000;
  const HERO_IMAGE_REFRESH_MS = 30000;
  const CLICK_CARD_NUMBER = "5614681811148356";
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  if (tg) {
    tg.ready();
    tg.expand();
  }
  const savedPendingClickPayment = JSON.parse(localStorage.getItem("ma_pending_click_payment") || "null");
  const restoreSubmittedClickOrder = Boolean(savedPendingClickPayment?.submitted);
  if (restoreSubmittedClickOrder) {
    localStorage.removeItem("ma_pending_click_payment");
    localStorage.setItem("ma_cart", "[]");
  }

  const state = {
    products: [],
    currentScreen: "screen-splash",
    previousScreen: "screen-home",
    selectedProduct: null,
    selectedMl: 10,
    selectedType: "dekant",
    homeCategory: "all",
    catalogFilter: "all",
    searchQuery: "",
    favorites: JSON.parse(localStorage.getItem("ma_favorites") || "[]"),
    cart: restoreSubmittedClickOrder ? [] : JSON.parse(localStorage.getItem("ma_cart") || "[]"),
    user: JSON.parse(localStorage.getItem("ma_user") || '{"name":"Mehmon","phone":""}'),
    theme: localStorage.getItem("ma_theme") || "light",
    themeMode: localStorage.getItem("ma_theme_mode") || (localStorage.getItem("ma_theme") === "dark" ? "dark" : "light"),
    seasonMode: "auto",
    lang: localStorage.getItem("ma_lang") || "O'zbekcha",
    deliveryMode: "location",
    deliveryLocation: "",
    deliveryCoordinates: null,
    savedAddresses: [],
    checkoutSuccess: null,
    naborSelection: [],
    isAdmin: false,
    clickPaymentEnabled: true,
    telegramPaymentEnabled: false,
    paymentMethod: "click",
    pendingClickPayment: restoreSubmittedClickOrder ? null : savedPendingClickPayment,
    orders: JSON.parse(localStorage.getItem("ma_orders") || "[]"),
  };

  const escapeHTML = (value) => String(value ?? "").replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[char]));
  const SEASON_LABELS = {
    auto: { "O'zbekcha": "Avto", "Кириллча": "Авто", Русский: "Авто", English: "Auto" },
    winter: { "O'zbekcha": "Qish", "Кириллча": "Қиш", Русский: "Зима", English: "Winter" },
    spring: { "O'zbekcha": "Bahor", "Кириллча": "Баҳор", Русский: "Весна", English: "Spring" },
    summer: { "O'zbekcha": "Yoz", "Кириллча": "Ёз", Русский: "Лето", English: "Summer" },
    autumn: { "O'zbekcha": "Kuz", "Кириллча": "Куз", Русский: "Осень", English: "Autumn" },
    ramadan: { "O'zbekcha": "Ramazon", "Кириллча": "Рамазон", Русский: "Рамадан", English: "Ramadan" },
    new_year: { "O'zbekcha": "Yangi yil", "Кириллча": "Янги йил", Русский: "Новый год", English: "New Year" },
    defenders_day: { "O'zbekcha": "Vatan himoyachilari kuni", "Кириллча": "Ватан ҳимоячилари куни", Русский: "День защитников Родины", English: "Defenders of the Motherland Day" },
    womens_day: { "O'zbekcha": "Xotin-qizlar kuni", "Кириллча": "Хотин-қизлар куни", Русский: "Женский день", English: "Women's Day" },
    navruz: { "O'zbekcha": "Navro'z", "Кириллча": "Наврўз", Русский: "Навруз", English: "Navruz" },
    remembrance_day: { "O'zbekcha": "Xotira va qadrlash kuni", "Кириллча": "Хотира ва қадрлаш куни", Русский: "День памяти и почестей", English: "Day of Remembrance and Honor" },
    independence_day: { "O'zbekcha": "Mustaqillik kuni", "Кириллча": "Мустақиллик куни", Русский: "День независимости", English: "Independence Day" },
    teachers_day: { "O'zbekcha": "Ustoz va murabbiylar kuni", "Кириллча": "Устоз ва мураббийлар куни", Русский: "День учителей", English: "Teachers' Day" },
    constitution_day: { "O'zbekcha": "Konstitutsiya kuni", "Кириллча": "Конституция куни", Русский: "День Конституции", English: "Constitution Day" },
    ramadan_hayit: { "O'zbekcha": "Ramazon hayiti", "Кириллча": "Рамазон ҳайити", Русский: "Рамазан-хайит", English: "Eid al-Fitr" },
    qurbon_hayit: { "O'zbekcha": "Qurbon hayiti", "Кириллча": "Қурбон ҳайити", Русский: "Курбан-хайит", English: "Eid al-Adha" },
  };
  const SEASON_KEYS = Object.keys(SEASON_LABELS);
  const seasonLabel = (key) => SEASON_LABELS[key]?.[state.lang] || SEASON_LABELS[key]?.["O'zbekcha"] || key;
  const PAYMENT_COPY = {
    "O'zbekcha": {
      method: "To'lov usuli", receipt: "Qabul qilganda", click: "Click orqali onlayn",
      check: "Click to'lovini tekshirish", pending: "Click ilovasida to'lovni yakunlang, qaytib shu tugmani bosing.",
      waiting: "To'lov hali tasdiqlanmadi. Click ilovasida yakunlab, yana tekshiring.", paid: "To'lov Click tomonidan tasdiqlandi.",
      markPaid: "To'landi", confirm: "To'lovni tekshirish uchun yuborish", submitted: "Buyurtma yuborildi", underReview: "Buyurtma adminga yuborildi. To'lov Click ilovasida tekshirilgach sizga xabar beramiz.",
    },
    "Кириллча": {
      method: "Тўлов усули", receipt: "Қабул қилганда", click: "Click орқали онлайн",
      check: "Click тўловини текшириш", pending: "Click иловасида тўловни якунланг, қайтиб шу тугмани босинг.",
      waiting: "Тўлов ҳали тасдиқланмади. Click иловасида якунлаб, яна текширинг.", paid: "Тўлов Click томонидан тасдиқланди.",
      markPaid: "Тўланди", confirm: "Тўловни текшириш учун юбориш", submitted: "Буюртма юборилди", underReview: "Буюртма админга юборилди. Click иловасида текширилгач хабар берамиз.",
    },
    Русский: {
      method: "Способ оплаты", receipt: "При получении", click: "Онлайн через Click",
      check: "Проверить оплату Click", pending: "Завершите оплату в Click и вернитесь, чтобы нажать эту же кнопку.",
      waiting: "Оплата ещё не подтверждена. Завершите её в Click и проверьте снова.", paid: "Оплата подтверждена Click.",
      markPaid: "Оплачено", confirm: "Отправить оплату на проверку", submitted: "Заказ отправлен", underReview: "Заказ отправлен администратору. Мы сообщим после проверки оплаты в Click.",
    },
    English: {
      method: "Payment method", receipt: "On receipt", click: "Pay online with Click",
      check: "Check Click payment", pending: "Complete payment in Click, then return and press this same button.",
      waiting: "Payment is not confirmed yet. Finish it in Click, then check again.", paid: "Payment confirmed by Click.",
      markPaid: "Paid", confirm: "Send payment for review", submitted: "Order submitted", underReview: "Order sent to the administrator. We will notify you after the payment is checked in Click.",
    },
  };
  const paymentCopy = () => PAYMENT_COPY[state.lang] || PAYMENT_COPY["O'zbekcha"];
  const CHECKOUT_COPY = {
    "O'zbekcha": {
      summary: "Buyurtma tarkibi", products: "Mahsulotlar", delivery: "Yetkazib berish", customer: "Siz haqingizda",
      name: "Ism", phone: "Telefon raqam", address: "Ko'cha, mahalla va mo'ljal", house: "Uy yoki xonadon raqami",
      note: "Izoh (ixtiyoriy)", payment: "To'lov usuli", receipt: "Qabul qilganda to'lash", telegram: "Telegram orqali to'lash",
      click: "Click orqali to'lash", confirm: "Buyurtmani tasdiqlash", bundle: "5 ta 10 ml + 6-chisi bepul",
      successTitle: "Buyurtma qabul qilindi", successMessage: "Buyurtmangiz muvaffaqiyatli yuborildi.", clickSuccessMessage: "Buyurtmangiz qabul qilindi. Click to'lovi tekshirish uchun adminga yuborildi.",
      orderNumber: "Buyurtma raqami", home: "Asosiy", deliveryFree: "Bepul", pickup: "Olib ketish tanlandi",
      locationAction: "Joylashuvni yuborish", pickupAction: "Olib ketish", startOrder: "Buyurtma berish",
    },
    "Кириллча": {
      summary: "Буюртма таркиби", products: "Маҳсулотлар", delivery: "Етказиб бериш", customer: "Сиз ҳақингизда",
      name: "Исм", phone: "Телефон рақам", address: "Кўча, маҳалла ва мўлжал", house: "Уй ёки хонадон рақами",
      note: "Изоҳ (ихтиёрий)", payment: "Тўлов усули", receipt: "Қабул қилганда тўлаш", telegram: "Telegram орқали тўлаш",
      click: "Click орқали онлайн", confirm: "Буюртмани тасдиқлаш", bundle: "5 та 10 мл + 6-чиси бепул",
      successTitle: "Буюртма қабул қилинди", successMessage: "Буюртмангиз муваффақиятли юборилди.", clickSuccessMessage: "Буюртмангиз қабул қилинди. Click тўлови текшириш учун админга юборилди.",
      orderNumber: "Буюртма рақами", home: "Асосий", deliveryFree: "Бепул", pickup: "Олиб кетиш танланди",
      locationAction: "Жойлашувни юбориш", pickupAction: "Олиб кетиш", startOrder: "Буюртма бериш",
    },
    Русский: {
      summary: "Состав заказа", products: "Товары", delivery: "Доставка", customer: "Ваши данные",
      name: "Имя", phone: "Номер телефона", address: "Улица, район и ориентир", house: "Дом или квартира",
      note: "Комментарий (необязательно)", payment: "Способ оплаты", receipt: "Оплата при получении", telegram: "Оплата через Telegram",
      click: "Онлайн через Click", confirm: "Подтвердить заказ", bundle: "5 ароматов по 10 мл + 6-й бесплатно",
      successTitle: "Заказ принят", successMessage: "Ваш заказ успешно отправлен.", clickSuccessMessage: "Заказ принят и отправлен администратору для проверки оплаты в Click.",
      orderNumber: "Номер заказа", home: "Главная", deliveryFree: "Бесплатно", pickup: "Выбран самовывоз",
      locationAction: "Отправить геопозицию", pickupAction: "Самовывоз", startOrder: "Оформить заказ",
    },
    English: {
      summary: "Order summary", products: "Items", delivery: "Delivery", customer: "Your details",
      name: "Name", phone: "Phone number", address: "Street, district and landmark", house: "House or apartment",
      note: "Note (optional)", payment: "Payment method", receipt: "Pay on receipt", telegram: "Pay with Telegram",
      click: "Pay online with Click", confirm: "Confirm order", bundle: "5 × 10 ml + the 6th free",
      successTitle: "Order received", successMessage: "Your order has been submitted successfully.", clickSuccessMessage: "Your order was received and sent to the administrator for Click payment review.",
      orderNumber: "Order reference", home: "Home", deliveryFree: "Free", pickup: "Pickup selected",
      locationAction: "Share location", pickupAction: "Pickup", startOrder: "Place order",
    },
  };
  const checkoutCopy = () => CHECKOUT_COPY[state.lang] || CHECKOUT_COPY["O'zbekcha"];
  const RECEIPT_COPY = {
    "O'zbekcha": { title: "Xarid cheki", date: "Sana", delivery: "Yetkazib berish", payment: "To'lov usuli", total: "Jami", free: "Bepul yetkazib berish", onReceipt: "Qabul qilganda", click: "Click orqali" },
    "Кириллча": { title: "Харид чеки", date: "Сана", delivery: "Етказиб бериш", payment: "Тўлов усули", total: "Жами", free: "Бепул етказиб бериш", onReceipt: "Қабул қилганда", click: "Click орқали" },
    Русский: { title: "Чек заказа", date: "Дата", delivery: "Доставка", payment: "Способ оплаты", total: "Итого", free: "Бесплатная доставка", onReceipt: "При получении", click: "Через Click" },
    English: { title: "Order receipt", date: "Date", delivery: "Delivery", payment: "Payment", total: "Total", free: "Free delivery", onReceipt: "On receipt", click: "Via Click" },
  };

  const productDetailTemplate = (size) => `<button type="button" data-detail-size="${size}">${size} ml</button>`;
  const updateProductDetailAvailability = (isAvailable) => {
    const productDetailAdd = document.getElementById("product-detail-add");
    if (productDetailAdd) productDetailAdd.disabled = !isAvailable;
  };

  const formatPrice = (num) => {
    const numberLocale = { "O'zbekcha": "uz-UZ", "Кириллча": "uz-UZ", "Русский": "ru-RU", English: "en-US" }[state.lang] || "uz-UZ";
    const currencyLabel = { "O'zbekcha": "so'm", "Кириллча": "сўм", "Русский": "сум", English: "UZS" }[state.lang] || "so'm";
    return `${Number(num || 0).toLocaleString(numberLocale)} ${currencyLabel}`;
  };

  const formatUzbekPhone = (value) => {
    let digits = String(value || "").replace(/\D/g, "");
    if (digits.startsWith("998")) digits = digits.slice(3);
    else if (digits.startsWith("0")) digits = digits.slice(1);
    digits = digits.slice(0, 9);
    if (!digits) return "";
    const groups = [digits.slice(0, 2), digits.slice(2, 5), digits.slice(5, 7), digits.slice(7, 9)].filter(Boolean);
    return `+998 ${groups.join(" ")}`;
  };

  const getMinPrice = (p) => {
    const vals = Object.values(p.prices || {}).filter((v) => Number(v) > 0);
    return vals.length ? Math.min(...vals) : 120000;
  };

  const showToast = (msg) => {
    const el = document.getElementById("toast");
    if (!el) return;
    const message = document.getElementById("toast-message");
    if (message) message.textContent = msg;
    else el.textContent = msg;
    const cartAction = document.getElementById("toast-cart-action");
    if (cartAction) cartAction.hidden = true;
    el.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      el.hidden = true;
    }, 2400);
  };

  const showCartToast = (msg) => {
    showToast(msg);
    const action = document.getElementById("toast-cart-action");
    if (!action) return;
    action.textContent = {
      "O'zbekcha": "Savatga o'tish",
      "Кириллча": "Саватга ўтиш",
      Русский: "Перейти в корзину",
      English: "Go to cart",
    }[state.lang] || "Savatga o'tish";
    action.hidden = false;
  };

  const copyText = async (value) => {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      const input = document.createElement("textarea");
      input.value = value;
      input.setAttribute("readonly", "");
      input.style.position = "fixed";
      input.style.opacity = "0";
      document.body.appendChild(input);
      input.select();
      const copied = document.execCommand("copy");
      input.remove();
      return copied;
    }
  };

  const applyTheme = (theme) => {
    state.theme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("ma_theme", theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute("content", theme === "dark" ? "#0D0C0A" : "#F7F2E8");
    document.querySelectorAll("[data-theme-mode]").forEach((button) => {
      button.classList.toggle("active", button.dataset.themeMode === state.themeMode);
      button.setAttribute("aria-pressed", String(button.dataset.themeMode === state.themeMode));
    });
    const themeToggle = document.getElementById("header-theme-toggle");
    if (themeToggle) {
      const label = theme === "dark"
        ? { "O'zbekcha": "Kun rejimini yoqish", "Кириллча": "Кун режимини ёқиш", Русский: "Включить дневную тему", English: "Switch to light theme" }
        : { "O'zbekcha": "Tun rejimini yoqish", "Кириллча": "Тун режимини ёқиш", Русский: "Включить ночную тему", English: "Switch to dark theme" };
      themeToggle.setAttribute("aria-label", label[state.lang] || label["O'zbekcha"]);
      themeToggle.title = label[state.lang] || label["O'zbekcha"];
      themeToggle.dataset.activeTheme = theme;
    }
  };

  const setThemeMode = (mode) => {
    state.themeMode = mode;
    localStorage.setItem("ma_theme_mode", mode);
    const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
    applyTheme(mode === "auto" ? (prefersDark ? "dark" : "light") : mode);
  };

  const SNOWFLAKE_STYLES = [
    { armLength: 1.22, branchAngle: 0.34, branchRatio: 0.16, branchPoints: [0.55], splitTips: false, centerStyle: 0 },
    { armLength: 1.3, branchAngle: 0.42, branchRatio: 0.2, branchPoints: [0.42], splitTips: true, centerStyle: 1 },
    { armLength: 1.15, branchAngle: 0.52, branchRatio: 0.17, branchPoints: [0.38, 0.68], splitTips: false, centerStyle: 2 },
    { armLength: 1.35, branchAngle: 0.3, branchRatio: 0.24, branchPoints: [0.5], splitTips: true, centerStyle: 0 },
    { armLength: 1.18, branchAngle: 0.62, branchRatio: 0.15, branchPoints: [0.33, 0.64], splitTips: true, centerStyle: 1 },
    { armLength: 1.4, branchAngle: 0.4, branchRatio: 0.13, branchPoints: [0.58], splitTips: false, centerStyle: 2 },
    { armLength: 1.25, branchAngle: 0.48, branchRatio: 0.23, branchPoints: [0.3, 0.52, 0.74], splitTips: true, centerStyle: 0 },
    { armLength: 1.32, branchAngle: 0.27, branchRatio: 0.19, branchPoints: [0.46, 0.7], splitTips: false, centerStyle: 1 },
    { armLength: 1.16, branchAngle: 0.57, branchRatio: 0.22, branchPoints: [0.4], splitTips: true, centerStyle: 2 },
    { armLength: 1.38, branchAngle: 0.36, branchRatio: 0.16, branchPoints: [0.34, 0.61, 0.78], splitTips: false, centerStyle: 0 },
    { armLength: 1.2, branchAngle: 0.44, branchRatio: 0.26, branchPoints: [0.5, 0.73], splitTips: true, centerStyle: 1 },
    { armLength: 1.42, branchAngle: 0.66, branchRatio: 0.14, branchPoints: [0.45], splitTips: false, centerStyle: 2 },
    { armLength: 1.28, branchAngle: 0.32, branchRatio: 0.21, branchPoints: [0.28, 0.48, 0.69], splitTips: true, centerStyle: 1 },
    { armLength: 1.17, branchAngle: 0.54, branchRatio: 0.18, branchPoints: [0.62], splitTips: false, centerStyle: 2 },
    { armLength: 1.36, branchAngle: 0.39, branchRatio: 0.25, branchPoints: [0.36, 0.66], splitTips: true, centerStyle: 0 },
  ];

  const detectAutoSeason = () => {
    const now = new Date();
    const hijriParts = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", {
      day: "numeric",
      month: "numeric",
      timeZone: "Asia/Tashkent",
    }).formatToParts(now);
    const hijriMonth = Number(hijriParts.find((part) => part.type === "month")?.value);
    const hijriDay = Number(hijriParts.find((part) => part.type === "day")?.value);
    const localParts = new Intl.DateTimeFormat("en", {
      day: "numeric",
      month: "numeric",
      timeZone: "Asia/Tashkent",
    }).formatToParts(now);
    const month = Number(localParts.find((part) => part.type === "month")?.value);
    const day = Number(localParts.find((part) => part.type === "day")?.value);
    const fixedHolidays = {
      "1-1": "new_year",
      "1-14": "defenders_day",
      "3-8": "womens_day",
      "3-21": "navruz",
      "5-9": "remembrance_day",
      "9-1": "independence_day",
      "10-1": "teachers_day",
      "12-8": "constitution_day",
    };
    if (fixedHolidays[`${month}-${day}`]) return fixedHolidays[`${month}-${day}`];
    if (hijriMonth === 9) return "ramadan";
    if (hijriMonth === 10 && hijriDay <= 3) return "ramadan_hayit";
    if (hijriMonth === 12 && hijriDay >= 10 && hijriDay <= 13) return "qurbon_hayit";
    if (month === 12 || month <= 2) return "winter";
    if (month >= 9 && month <= 11) return "autumn";
    if (month >= 6 && month <= 8) return "summer";
    return "spring";
  };

  let seasonalFrame = 0;
  let favoritesSnowFrame = 0;
  const favoritesSnowPlay = { snowballs: 0, snowmanBuilt: false, flakes: [], balls: [], draggingBall: -1 };
  const renderSeasonParticles = () => {
    const activeSeason = state.seasonMode === "auto" ? detectAutoSeason() : state.seasonMode;
    document.documentElement.dataset.season = activeSeason;
    const canvas = document.getElementById("snow-canvas");
    const splashSub = document.getElementById("splash-season-text");
    if (splashSub) {
      splashSub.textContent = activeSeason === "winter"
        ? "Qishki kolleksiya · Extra Original Parfum"
        : `${seasonLabel(activeSeason)} · Extra Original Parfum`;
    }
    if (seasonalFrame) cancelAnimationFrame(seasonalFrame);
    if (!canvas) return;
    const enabled = true;
    canvas.hidden = !enabled;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (!enabled) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const canvasWidth = canvas.clientWidth || window.innerWidth;
    const canvasHeight = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.floor(canvasWidth * ratio);
    canvas.height = Math.floor(canvasHeight * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const particles = Array.from({ length: reduced ? 30 : 75 }, (_, index) => {
      const style = SNOWFLAKE_STYLES[index % SNOWFLAKE_STYLES.length];
      return {
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        size: 2.4 + Math.random() * 2.1,
        speed: 0.2 + Math.random() * 0.7,
        drift: (Math.random() - 0.5) * 0.45,
        angle: Math.random() * Math.PI * 2,
        shape: Math.random() < 0.42 ? "broad" : "slender",
        hue: Math.random(),
        ...style,
        opacity: 0.58 + Math.random() * 0.36,
      };
    });
    const draw = () => {
      const width = canvas.clientWidth || canvasWidth;
      const height = canvas.clientHeight || canvasHeight;
      const navTop = height - 76;
      ctx.clearRect(0, 0, width, height);
      particles.forEach((particle) => {
        ctx.save();
        ctx.translate(particle.x, particle.y);
        ctx.rotate(particle.angle);
        if (activeSeason === "winter") {
          const radius = particle.size * particle.armLength;
          ctx.strokeStyle = `rgba(255,255,255,${particle.opacity})`;
          ctx.fillStyle = `rgba(255,255,255,${particle.opacity})`;
          ctx.lineWidth = Math.max(0.7, particle.size * 0.24);
          ctx.lineCap = "round";
          for (let arm = 0; arm < 6; arm += 1) {
            ctx.save();
            ctx.rotate((Math.PI / 3) * arm);
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(radius, 0);
            ctx.stroke();
            particle.branchPoints.forEach((point) => {
              const branchStart = radius * point;
              const branchLength = radius * particle.branchRatio * (1 - point * 0.25);
              for (const direction of [-1, 1]) {
                ctx.beginPath();
                ctx.moveTo(branchStart, 0);
                ctx.lineTo(
                  branchStart + branchLength * Math.cos(particle.branchAngle),
                  direction * branchLength * Math.sin(particle.branchAngle)
                );
                ctx.stroke();
              }
            });
            if (particle.splitTips) {
              const tipLength = radius * 0.24;
              for (const direction of [-1, 1]) {
                ctx.beginPath();
                ctx.moveTo(radius * 0.78, 0);
                ctx.lineTo(radius * 0.78 + tipLength * Math.cos(particle.branchAngle * 0.7), direction * tipLength * Math.sin(particle.branchAngle * 0.7));
                ctx.stroke();
              }
            }
            ctx.restore();
          }
          if (particle.centerStyle === 1) {
            ctx.beginPath();
            ctx.arc(0, 0, particle.size * 0.22, 0, Math.PI * 2);
            ctx.fill();
          } else if (particle.centerStyle === 2) {
            ctx.beginPath();
            for (let point = 0; point < 6; point += 1) {
              const angle = (Math.PI / 3) * point;
              const x = Math.cos(angle) * particle.size * 0.3;
              const y = Math.sin(angle) * particle.size * 0.3;
              if (point === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.closePath();
            ctx.fill();
          }
        } else if (activeSeason === "autumn") {
          const leafLength = particle.size * (particle.shape === "broad" ? 2.5 : 2);
          const leafWidth = particle.size * (particle.shape === "broad" ? 1.45 : 0.82);
          const colors = ["194,91,49", "205,131,49", "157,77,53"];
          ctx.fillStyle = `rgba(${colors[Math.floor(particle.hue * colors.length)]},${particle.opacity * 0.86})`;
          ctx.strokeStyle = "rgba(105,65,38,0.55)";
          ctx.lineWidth = Math.max(0.55, particle.size * 0.12);
          ctx.beginPath();
          ctx.moveTo(-leafLength / 2, 0);
          ctx.quadraticCurveTo(-leafLength * 0.18, -leafWidth, leafLength / 2, 0);
          ctx.quadraticCurveTo(-leafLength * 0.18, leafWidth, -leafLength / 2, 0);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(-leafLength / 2, 0);
          ctx.lineTo(leafLength / 2, 0);
          ctx.stroke();
        } else if (activeSeason === "spring") {
          const petalCount = particle.shape === "broad" ? 5 : 4;
          ctx.fillStyle = `rgba(${particle.hue > 0.5 ? "220,151,168" : "244,205,133"},${particle.opacity * 0.72})`;
          for (let petal = 0; petal < petalCount; petal += 1) {
            ctx.save();
            ctx.rotate((Math.PI * 2 * petal) / petalCount);
            ctx.beginPath();
            ctx.ellipse(0, -particle.size * 0.58, particle.size * 0.42, particle.size * 0.82, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        } else if (activeSeason === "summer") {
          const rayCount = particle.shape === "broad" ? 8 : 4;
          ctx.strokeStyle = `rgba(222,166,60,${particle.opacity * 0.76})`;
          ctx.lineWidth = Math.max(0.7, particle.size * 0.22);
          ctx.lineCap = "round";
          for (let ray = 0; ray < rayCount; ray += 1) {
            ctx.save();
            ctx.rotate((Math.PI * 2 * ray) / rayCount);
            ctx.beginPath();
            ctx.moveTo(0, particle.size * 0.38);
            ctx.lineTo(0, particle.size * (particle.shape === "broad" ? 1.05 : 0.82));
            ctx.stroke();
            ctx.restore();
          }
          ctx.fillStyle = `rgba(239,196,94,${particle.opacity})`;
          ctx.beginPath();
          ctx.arc(0, 0, particle.size * 0.34, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const points = activeSeason === "ramadan" ? 8 : 4;
          ctx.fillStyle = `rgba(225,177,74,${particle.opacity * 0.82})`;
          ctx.beginPath();
          for (let point = 0; point < points * 2; point += 1) {
            const radius = particle.size * (point % 2 ? 0.35 : 0.9);
            const angle = (Math.PI * point) / points;
            const x = Math.cos(angle) * radius;
            const y = Math.sin(angle) * radius;
            if (point === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
        if (!reduced) {
          particle.y += particle.speed;
          particle.x += particle.drift;
          particle.angle += 0.003;
          if (particle.y > navTop) {
            particle.y = -6;
            particle.x = Math.random() * width;
          }
        }
      });
      if (activeSeason === "winter") {
        ctx.fillStyle = "rgba(255,255,255,0.78)";
        ctx.beginPath();
        ctx.moveTo(0, navTop);
        ctx.quadraticCurveTo(width * 0.48, navTop - 8, width, navTop);
        ctx.lineTo(width, navTop + 6);
        ctx.lineTo(0, navTop + 6);
        ctx.closePath();
        ctx.fill();
      }
      if (!reduced) seasonalFrame = requestAnimationFrame(draw);
    };
    draw();
  };

  const updateFavoritesSnowControls = () => {
    const status = document.getElementById("favorites-snow-status");
    const countLabels = {
      "O'zbekcha": "qor to'pi", "Кириллча": "қор тўпи",
      Русский: "снежных кома", English: "snowballs",
    };
    if (status) status.textContent = `${favoritesSnowPlay.snowballs} ${countLabels[state.lang] || "snowballs"}`;
  };

  const stopFavoritesSnowPlay = () => {
    if (favoritesSnowFrame) cancelAnimationFrame(favoritesSnowFrame);
    favoritesSnowFrame = 0;
  };

  const startFavoritesSnowPlay = () => {
    stopFavoritesSnowPlay();
    const canvas = document.getElementById("favorites-snow-canvas");
    const rect = canvas?.getBoundingClientRect();
    if (!canvas || !rect?.width) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = rect.width;
    const height = 220;
    canvas.width = Math.floor(width * ratio);
    canvas.height = Math.floor(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    favoritesSnowPlay.flakes = Array.from({ length: 30 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: 1 + Math.random() * 2.2,
      speed: 0.3 + Math.random() * 0.8,
      drift: (Math.random() - 0.5) * 0.6,
      angle: Math.random() * Math.PI,
    }));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const drawSnowman = (x, ground) => {
      ctx.fillStyle = "rgba(255,255,255,0.96)";
      ctx.strokeStyle = "rgba(187,207,220,0.85)";
      ctx.lineWidth = 1.5;
      [[42, ground - 42], [30, ground - 105], [21, ground - 156]].forEach(([radius, y]) => {
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
      ctx.fillStyle = "#292b35";
      ctx.beginPath();
      ctx.arc(x - 7, ground - 162, 2, 0, Math.PI * 2);
      ctx.arc(x + 7, ground - 162, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#d88748";
      ctx.beginPath();
      ctx.moveTo(x, ground - 156);
      ctx.lineTo(x + 16, ground - 151);
      ctx.lineTo(x, ground - 148);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#b94b4b";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(x - 24, ground - 132);
      ctx.lineTo(x + 24, ground - 132);
      ctx.stroke();
      ctx.fillStyle = "#453c37";
      ctx.fillRect(x - 20, ground - 186, 40, 6);
      ctx.fillRect(x - 14, ground - 208, 28, 24);
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      const ground = height - 8;
      favoritesSnowPlay.flakes.forEach((flake) => {
        ctx.save();
        ctx.translate(flake.x, flake.y);
        ctx.rotate(flake.angle);
        ctx.strokeStyle = "rgba(255,255,255,0.92)";
        ctx.lineWidth = Math.max(0.7, flake.size * 0.35);
        for (let arm = 0; arm < 6; arm += 1) {
          ctx.save();
          ctx.rotate((Math.PI / 3) * arm);
          ctx.beginPath();
          ctx.moveTo(-flake.size, 0);
          ctx.lineTo(flake.size, 0);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
        if (!reduced) {
          flake.y += flake.speed;
          flake.x += flake.drift;
          flake.angle += 0.008;
          if (flake.y > ground - 4) {
            flake.y = -4;
            flake.x = Math.random() * width;
          }
        }
      });
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath();
      ctx.moveTo(0, ground);
      ctx.quadraticCurveTo(width * 0.5, ground - 14, width, ground);
      ctx.lineTo(width, height);
      ctx.lineTo(0, height);
      ctx.closePath();
      ctx.fill();
      if (favoritesSnowPlay.snowmanBuilt) drawSnowman(width * 0.5, ground);
      else {
        ctx.strokeStyle = "rgba(255,255,255,0.45)";
        ctx.setLineDash([4, 6]);
        [[42, ground - 42], [30, ground - 105], [21, ground - 156]].forEach(([radius, y]) => {
          ctx.beginPath();
          ctx.arc(width * 0.5, y, radius, 0, Math.PI * 2);
          ctx.stroke();
        });
        ctx.setLineDash([]);
      }
      favoritesSnowPlay.balls.forEach((ball) => {
        const snowmanTarget = [ground - 42, ground - 105, ground - 156].some((targetY) =>
          Math.abs(ball.x - width * 0.5) < 38 && Math.abs(ball.y - targetY) < 25
        );
        if (favoritesSnowPlay.snowmanBuilt && snowmanTarget) return;
        ctx.fillStyle = "rgba(255,255,255,0.98)";
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(187,207,220,0.85)";
        ctx.stroke();
      });
      if (!reduced && state.currentScreen === "screen-favorites") {
        favoritesSnowFrame = requestAnimationFrame(draw);
      } else {
        favoritesSnowFrame = 0;
      }
    };
    draw();
  };

  const favoritesSnowCanvas = document.getElementById("favorites-snow-canvas");
  const getSnowCanvasPoint = (event) => {
    const rect = favoritesSnowCanvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top, width: rect.width };
  };
  favoritesSnowCanvas?.addEventListener("pointerdown", (event) => {
    const point = getSnowCanvasPoint(event);
    const hitIndex = favoritesSnowPlay.balls.findIndex(
      (ball) => Math.hypot(ball.x - point.x, ball.y - point.y) <= 24
    );
    if (hitIndex >= 0) favoritesSnowPlay.draggingBall = hitIndex;
    else {
      favoritesSnowPlay.balls.push({ x: point.x, y: point.y });
      favoritesSnowPlay.snowballs = favoritesSnowPlay.balls.length;
      favoritesSnowPlay.draggingBall = favoritesSnowPlay.balls.length - 1;
    }
    if (favoritesSnowPlay.draggingBall >= 0) {
      favoritesSnowPlay.snowmanBuilt = false;
      favoritesSnowCanvas.setPointerCapture(event.pointerId);
      event.preventDefault();
      favoritesSnowPlay.balls[favoritesSnowPlay.draggingBall] = { x: point.x, y: point.y };
      updateFavoritesSnowControls();
      startFavoritesSnowPlay();
    }
  });
  favoritesSnowCanvas?.addEventListener("pointermove", (event) => {
    if (favoritesSnowPlay.draggingBall < 0) return;
    const point = getSnowCanvasPoint(event);
    favoritesSnowPlay.balls[favoritesSnowPlay.draggingBall] = { x: point.x, y: point.y };
    startFavoritesSnowPlay();
  });
  const finishSnowBallDrag = () => {
    favoritesSnowPlay.draggingBall = -1;
    const canvas = favoritesSnowCanvas?.getBoundingClientRect();
    if (canvas && favoritesSnowPlay.balls.length === 3) {
      const centerX = canvas.width / 2;
      const ground = 212;
      const targets = [ground - 42, ground - 105, ground - 156];
      const usedBalls = new Set();
      favoritesSnowPlay.snowmanBuilt = targets.every((targetY) => {
        const ballIndex = favoritesSnowPlay.balls.findIndex((ball, index) =>
          !usedBalls.has(index)
          && Math.abs(ball.x - centerX) < 38
          && Math.abs(ball.y - targetY) < 25
        );
        if (ballIndex < 0) return false;
        usedBalls.add(ballIndex);
        return true;
      });
    }
    startFavoritesSnowPlay();
  };
  favoritesSnowCanvas?.addEventListener("pointerup", finishSnowBallDrag);
  favoritesSnowCanvas?.addEventListener("pointercancel", finishSnowBallDrag);

  const favoritesSnowIsInSeason = () => {
    const activeSeason = state.seasonMode === "auto" ? detectAutoSeason() : state.seasonMode;
    return ["winter", "new_year", "defenders_day"].includes(activeSeason);
  };
  const syncFavoritesSnowVisibility = () => {
    const section = document.querySelector(".favorites-snow-play");
    if (!section) return;
    section.hidden = !favoritesSnowIsInSeason();
    if (section.hidden) stopFavoritesSnowPlay();
    else if (state.currentScreen === "screen-favorites") startFavoritesSnowPlay();
  };

  const navigate = (screenId) => {
    if (screenId === "screen-checkout" && state.currentScreen !== "screen-checkout") state.checkoutSuccess = null;
    if (state.currentScreen === "screen-checkout" && screenId !== "screen-checkout" && state.pendingClickPayment?.submitted) {
      state.cart = [];
      state.pendingClickPayment = null;
      localStorage.setItem("ma_cart", "[]");
      localStorage.removeItem("ma_pending_click_payment");
    }
    if (state.currentScreen !== screenId) state.previousScreen = state.currentScreen;
    state.currentScreen = screenId;

    document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === screenId));

    const targetEl = document.getElementById(screenId);
    const bottomNav = document.getElementById("bottom-nav");
    if (bottomNav && targetEl) bottomNav.hidden = !targetEl.classList.contains("has-nav");
    const globalHeader = document.getElementById("app-global-header");
    if (globalHeader && targetEl) globalHeader.hidden = !targetEl.classList.contains("has-nav");
    targetEl?.querySelectorAll(".screen-scroll").forEach((scrollArea) => {
      scrollArea.scrollTop = 0;
      scrollArea.scrollLeft = 0;
    });
    window.scrollTo(0, 0);

    document.querySelectorAll(".bottom-nav .nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.target === screenId);
    });

    if (screenId === "screen-favorites") {
      renderFavorites();
    }
    if (screenId === "screen-cart") renderCart();
    if (screenId === "screen-checkout") renderCheckout();
    if (screenId === "screen-profile") renderProfile();
  };

  const saveProducts = () => {
    renderHome();
    renderCatalog();
  };

  const addProductToCart = (product, ml, type = product.type || "dekant") => {
    if (state.pendingClickPayment) {
      showToast(paymentCopy().pending);
      return false;
    }
    if (!product || product.is_available === false || product.outOfStock) {
      showToast(tr("soldOut", "Hozircha bu mahsulot qolmadi"));
      return false;
    }
    const unitPrice = product.prices?.[ml] || getMinPrice(product);
    const existing = state.cart.find((item) => item.id === product.id && item.ml === ml && item.type === type);
    if (existing) existing.qty += 1;
    else state.cart.push({ id: product.id, name: product.name, ml, type, unitPrice, qty: 1, image: product.image });
    saveCart();
    showCartToast(tr("cartAdded", "Savatga qo'shildi"));
    return true;
  };

  const renderHeroProducts = () => {
    const heroProducts = document.getElementById("hero-products");
    if (!heroProducts) return;
    const products = state.products.filter((product) => product.is_available !== false && !product.outOfStock).slice(0, 3);
    heroProducts.replaceChildren(...products.map((product) => {
      const volume = Number(Object.keys(product.prices || {})[0]);
      const sample = document.createElement("button");
      sample.type = "button";
      sample.className = "hero-product";
      sample.innerHTML = `<span class="hero-product-image"><img src="${escapeHTML(product.image)}" alt="" loading="lazy"></span><span class="hero-product-name">${escapeHTML(product.name)}</span><span class="hero-product-price">${formatPrice(product.prices?.[volume] || getMinPrice(product))}</span>`;
      sample.addEventListener("click", () => openProductDetail(product));
      return sample;
    }));
  };

  const createProductCard = (product) => {
    const card = document.createElement("article");
    card.className = "product-card";
    const typeLabel = product.type === "original" ? "Original" : "Dekant";
    const isAvailable = product.is_available !== false;
    card.classList.toggle("unavailable", !isAvailable);
    const firstMl = Object.keys(product.prices || {})[0] || 10;

    card.setAttribute("data-open-product", "true");
    card.innerHTML = `
      <div class="product-card-img-wrap">
        <img class="product-card-img" src="${escapeHTML(product.image)}" alt="${escapeHTML(product.name)}" loading="lazy">
      </div>
      <span class="product-card-category">${escapeHTML(product.type === "original" ? tr("original", "Original") : tr("decant", "Dekant"))}</span>
      <h4 class="product-card-title">${escapeHTML(product.name)}</h4>
      <p class="product-card-note">${escapeHTML(product.description || "")}</p>
      <p class="product-card-meta">${firstMl} ml</p>
      <div class="product-card-bottom"><span class="product-card-price">${formatPrice(getMinPrice(product))}</span><button type="button" class="quick-add-btn" data-quick-add aria-label="${escapeHTML(tr("addCart", "Savatga qo'shish"))}">+</button></div>
      ${product.outOfStock ? `<span class="out-of-stock-badge">${tr("outOfStock", "Qolmadi")}</span>` : ""}
      ${
        state.isAdmin
          ? `<div class="admin-card-actions">
              <button type="button" class="admin-mini-btn" data-adm="stock">${product.outOfStock ? tr("available", "Bor") : tr("outOfStock", "Qolmadi")}</button>
              <button type="button" class="admin-mini-btn" data-adm="edit">${tr("edit", "Tahrir")}</button>
              <button type="button" class="admin-mini-btn danger" data-adm="del">${tr("delete", "O'chir")}</button>
            </div>`
          : ""
      }
    `;

    card.addEventListener("click", (e) => {
      if (e.target.closest("[data-quick-add]")) {
        e.stopPropagation();
        addProductToCart(product, Number(firstMl));
        return;
      }
      const admBtn = e.target.closest("[data-adm]");
      if (admBtn) {
        e.stopPropagation();
        const act = admBtn.dataset.adm;
        if (act === "stock") {
          product.outOfStock = !product.outOfStock;
          const form = new FormData();
          form.set("name", product.name);
          form.set("description", product.description || "");
          form.set("gender", product.category === "men" || product.category === "women" || product.category === "unisex" ? product.category : "");
          form.set("light_attar", String(Boolean(product.lightAttar)));
          form.set("prices", JSON.stringify(product.prices));
          form.set("is_available", String(!product.outOfStock));
          fetch(`/api/admin/products/${encodeURIComponent(product.id)}`, {
            method: "PUT",
            headers: { "X-Telegram-Init-Data": tg?.initData || "" },
            body: form,
          }).then(loadBackendProducts);
          showToast(product.outOfStock ? tr("stockMarked", "Qolmadi deb belgilandi") : tr("stockRestored", "Sotuvga qaytarildi"));
        } else if (act === "edit") {
          openAdminModal(product);
        } else if (act === "del") {
          fetch(`/api/admin/products/${encodeURIComponent(product.id)}`, {
            method: "DELETE",
            headers: { "X-Telegram-Init-Data": tg?.initData || "" },
          }).then(loadBackendProducts);
          showToast(tr("deleted", "Mahsulot o'chirildi"));
        }
        return;
      }
      if (!isAvailable || product.outOfStock) {
        showToast(tr("soldOut", "Hozircha bu mahsulot qolmadi"));
        return;
      }
      openProductDetail(product);
    });

    return card;
  };

  const renderHome = () => {
    renderHeroProducts();
    renderSeasonalProducts();
    const hasSeasonalProducts = !document.getElementById("seasonal-promo")?.hidden;
    const popularIndex = document.getElementById("home-popular-index");
    const collectionIndex = document.getElementById("home-collection-index");
    if (popularIndex) popularIndex.textContent = `№ ${hasSeasonalProducts ? "02" : "01"} · ATTAR ALII TANLOVI`;
    if (collectionIndex) collectionIndex.textContent = `№ ${hasSeasonalProducts ? "03" : "02"} · IFORLAR OLAMI`;
    const grid = document.getElementById("home-popular-grid");
    if (!grid) return;
    grid.innerHTML = "";
    const q = state.searchQuery.trim().toLowerCase();
    const filtered = state.products.filter((p) => {
      const matchCat = state.homeCategory === "all"
        || (state.homeCategory === "light" ? p.lightAttar : (p.category === state.homeCategory || p.category === "all"));
      const matchSearch = !q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
    const list = q ? filtered : filtered.slice(0, 4);
    if (list.length === 0) {
      grid.innerHTML = `<p class="empty-state">${tr("noProducts", "Atir topilmadi")}</p>`;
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
      if (state.catalogFilter === "light") return p.lightAttar;
      return p.type === state.catalogFilter;
    });
    if (filtered.length === 0) {
      grid.innerHTML = `<p class="empty-state">${tr("noProducts", "Mahsulotlar topilmadi")}</p>`;
      return;
    }
    filtered.forEach((p) => grid.appendChild(createProductCard(p)));
  };

  const renderSeasonalProducts = () => {
    const section = document.getElementById("seasonal-promo");
    const grid = document.getElementById("seasonal-product-grid");
    if (!section || !grid) return;
    const activeSeason = state.seasonMode === "auto" ? detectAutoSeason() : state.seasonMode;
    const terms = {
      winter: ["qish", "qishki", "winter", "зим", "қиш"],
      autumn: ["kuz", "kuzgi", "autumn", "осен", "куз"],
      spring: ["bahor", "bahorgi", "spring", "весен", "баҳор"],
      summer: ["yoz", "yozgi", "summer", "лет", "ёз"],
      ramadan: ["ramazon", "ramadan", "ramazan", "рамадан", "рамазон"],
      new_year: ["yangi yil", "new year", "новый год", "янги йил"],
      defenders_day: ["vatan himoyachilari", "defenders", "защитников", "ҳимоячилари"],
      womens_day: ["8-mart", "8 mart", "women's day", "женский день", "хотин-қизлар"],
      navruz: ["navro'z", "navruz", "навруз", "наврўз"],
      remembrance_day: ["xotira va qadrlash", "remembrance", "памяти и почестей", "хотира"],
      independence_day: ["mustaqillik", "independence", "независимости", "мустақиллик"],
      teachers_day: ["ustoz", "teachers", "учителей", "мураббийлар"],
      constitution_day: ["konstitutsiya", "constitution", "конституции", "конституция"],
      ramadan_hayit: ["ramazon hayiti", "eid al-fitr", "рамазан-хайит", "рамазон ҳайити"],
      qurbon_hayit: ["qurbon hayiti", "eid al-adha", "курбан-хайит", "қурбон ҳайити"],
    }[activeSeason] || [];
    const parentSeason = {
      new_year: "winter", defenders_day: "winter", constitution_day: "autumn",
      womens_day: "spring", navruz: "spring", remembrance_day: "spring",
      independence_day: "autumn", teachers_day: "autumn",
      ramadan_hayit: "spring", qurbon_hayit: "summer",
    }[activeSeason];
    const matches = state.products.filter((product) => {
      const searchableText = `${product.name || ""} ${product.description || ""}`.toLocaleLowerCase();
      const tags = Array.isArray(product.season_tags) ? product.season_tags : [];
      return product.is_available !== false && (
        tags.includes(activeSeason) || (parentSeason && tags.includes(parentSeason))
        || terms.some((term) => searchableText.includes(term))
      );
    }).slice(0, 4);
    section.hidden = matches.length === 0;
    section.style.backgroundImage = matches.length
      ? `linear-gradient(90deg, rgba(20, 18, 15, 0.74), rgba(20, 18, 15, 0.22)), url("${matches[0].image}")`
      : "";
    grid.replaceChildren(...matches.map((product) => createProductCard(product)));
    document.getElementById("seasonal-promo-title").textContent = {
      "O'zbekcha": "Bayram va mavsum atirlari",
      "Кириллча": "Байрам ва мавсум атирлари",
      Русский: "Ароматы праздника и сезона",
      English: "Holiday and seasonal fragrances",
    }[state.lang] || "Bayram va mavsum atirlari";
    document.getElementById("seasonal-promo-season").textContent = seasonLabel(activeSeason);
  };

  const calcDetailPrice = () => {
    if (!state.selectedProduct) return 0;
    return state.selectedProduct.prices?.[state.selectedMl] || getMinPrice(state.selectedProduct);
  };

  const updateDetailSuitability = (product) => {
    const tags = Array.isArray(product.season_tags) ? product.season_tags : [];
    const seasonKeys = ["spring", "summer", "autumn", "winter"];
    const seasonSet = new Set(seasonKeys);
    const seasonTags = tags.filter((tag) => seasonSet.has(tag));
    const eventTags = tags.filter((tag) => !seasonSet.has(tag) && SEASON_LABELS[tag]);
    const seasonIcons = { spring: "❧", summer: "☼", autumn: "≋", winter: "❄" };
    const eventIcons = {
      ramadan: "☾", new_year: "✦", defenders_day: "✧", womens_day: "❀",
      navruz: "❧", remembrance_day: "◇", independence_day: "⚑",
      teachers_day: "▤", constitution_day: "§", ramadan_hayit: "☾", qurbon_hayit: "❖",
    };
    const copy = {
      "O'zbekcha": { kicker: "MOS KELADI", title: "Fasl va tadbirlar", seasons: "Fasllar", events: "Tadbirlar" },
      "Кириллча": { kicker: "МОС КЕЛАДИ", title: "Фасл ва тадбирлар", seasons: "Фасллар", events: "Тадбирлар" },
      Русский: { kicker: "ПОДХОДИТ", title: "Сезон и события", seasons: "Сезоны", events: "События" },
      English: { kicker: "SUITABLE FOR", title: "Seasons and occasions", seasons: "Seasons", events: "Occasions" },
      中文: { kicker: "适用场合", title: "季节与场合", seasons: "季节", events: "节日与活动" },
    }[state.lang] || { kicker: "MOS KELADI", title: "Fasl va tadbirlar", seasons: "Fasllar", events: "Tadbirlar" };
    const createCard = (tag, selected, icon) => {
      const card = document.createElement("div");
      card.className = `detail-suitability-card${selected ? " is-suitable" : ""}`;
      const symbol = document.createElement("span");
      symbol.className = "detail-suitability-icon";
      symbol.setAttribute("aria-hidden", "true");
      symbol.textContent = icon;
      const label = document.createElement("span");
      label.className = "detail-suitability-label";
      label.textContent = seasonLabel(tag);
      const meter = document.createElement("span");
      meter.className = "detail-suitability-meter";
      meter.setAttribute("aria-hidden", "true");
      meter.append(document.createElement("span"));
      card.append(symbol, label, meter);
      return card;
    };
    const seasonGroup = document.getElementById("detail-season-group");
    const eventGroup = document.getElementById("detail-event-group");
    document.getElementById("detail-season-tags").replaceChildren(
      ...seasonKeys.map((tag) => createCard(tag, seasonTags.includes(tag), seasonIcons[tag]))
    );
    document.getElementById("detail-event-tags").replaceChildren(
      ...eventTags.map((tag) => createCard(tag, true, eventIcons[tag] || "✦"))
    );
    seasonGroup.hidden = seasonTags.length === 0;
    eventGroup.hidden = eventTags.length === 0;
    document.getElementById("detail-suitability-kicker").textContent = copy.kicker;
    document.getElementById("detail-suitability-title").textContent = copy.title;
    document.getElementById("detail-season-heading").textContent = copy.seasons;
    document.getElementById("detail-event-heading").textContent = copy.events;
    document.getElementById("detail-suitability").hidden = seasonTags.length + eventTags.length === 0;
  };

  const updateDetailUI = () => {
    const p = state.selectedProduct;
    if (!p) return;
    document.getElementById("detail-image").src = p.image;
    document.getElementById("detail-image").alt = p.name;
    document.getElementById("detail-title").textContent = p.name;
    document.getElementById("detail-sticky-title").textContent = p.name;
    document.getElementById("detail-breadcrumb-name").textContent = p.name;
    document.getElementById("detail-desc").textContent = p.description;
    updateDetailSuitability(p);
    document.getElementById("detail-selected-volume").textContent = `${state.selectedMl} ml`;
    document.getElementById("detail-price").textContent = formatPrice(calcDetailPrice());
    document.getElementById("btn-add-to-cart").disabled = Boolean(state.pendingClickPayment);

    const favBtn = document.getElementById("product-fav-btn");
    favBtn.classList.toggle("active", state.favorites.includes(p.id));

    const availableMls = Object.keys(p.prices || {}).map(Number);
    document.querySelectorAll("#detail-volume-chips .chip").forEach((c) => {
      const ml = Number(c.dataset.ml);
      const isAvail = availableMls.includes(ml);
      c.style.display = isAvail ? "inline-flex" : "none";
      c.classList.toggle("active", ml === state.selectedMl);
    });
    const similarSection = document.getElementById("detail-similar-section");
    const similarGrid = document.getElementById("detail-similar-products");
    if (similarSection && similarGrid) {
      const similar = state.products.filter((product) => product.id !== p.id && (!p.category || product.category === p.category)).slice(0, 4);
      similarSection.hidden = similar.length === 0;
      similarGrid.replaceChildren(...similar.map(createProductCard));
    }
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
      list.innerHTML = `<p class="empty-state">${tr("emptyFavorites", "Sevimlilar ro\'yxati bo\'sh")}</p>`;
      return;
    }
    favProducts.forEach((p) => {
      const item = document.createElement("div");
      item.className = "list-card";
      item.innerHTML = `
        <img class="list-card-img" src="${p.image}" alt="${p.name}">
        <div class="list-card-body">
          <h4 class="list-card-title">${p.name}</h4>
          <p class="list-card-meta">${p.type === "original" ? tr("original", "Original") : tr("decant", "Dekant")}</p>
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
      list.innerHTML = `<p class="empty-state">${tr("emptyCart", "Savatchangiz bo\'sh")}</p>`;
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
          <p class="list-card-meta">${item.type === "nabor" ? tr("nabor", "Nabor 5+1") : item.type === "original" ? tr("original", "Original") : tr("decant", "Dekant")} · ${item.ml} ml · ${item.qty} ${tr("countUnit", "dona")}</p>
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
      row.querySelectorAll(".qty-btn").forEach((button) => {
        button.disabled = Boolean(state.pendingClickPayment);
      });
      list.appendChild(row);
    });
    if (totalEl) totalEl.textContent = formatPrice(getCartTotal());
  };

  const renderCheckout = () => {
    const stickyTotal = document.getElementById("checkout-sticky-total");
    if (stickyTotal) stickyTotal.textContent = formatPrice(getCartTotal());

    const submitButton = document.getElementById("btn-submit-order");
    const paymentOptions = {
      click: state.clickPaymentEnabled,
    };
    Object.entries(paymentOptions).forEach(([method, enabled]) => {
      const option = document.getElementById(`payment-option-${method === "on_receipt" ? "receipt" : method}`);
      if (option) option.hidden = !enabled;
    });
    if (!paymentOptions[state.paymentMethod]) state.paymentMethod = "click";
    document.querySelectorAll('input[name="payment-method"]').forEach((radio) => {
      radio.checked = radio.value === state.paymentMethod;
    });
    const clickCardPanel = document.getElementById("click-card-panel");
    if (clickCardPanel) clickCardPanel.hidden = state.paymentMethod !== "click";
    if (submitButton) {
      submitButton.disabled = Boolean(state.pendingClickPayment?.submitted)
        || (state.paymentMethod === "click" && !state.clickPaymentEnabled);
      submitButton.textContent = state.pendingClickPayment
        ? (state.pendingClickPayment.submitted ? paymentCopy().submitted : paymentCopy().confirm)
        : state.paymentMethod === "click" ? paymentCopy().markPaid : checkoutCopy().confirm;
    }
    const paymentStatus = document.getElementById("click-payment-status");
    const invoiceBlock = document.getElementById("click-payment-invoice");
    const invoiceNumber = document.getElementById("click-invoice-number");
    if (invoiceNumber) invoiceNumber.textContent = state.pendingClickPayment ? String(state.pendingClickPayment.invoiceId) : "";
    if (invoiceBlock) invoiceBlock.hidden = !state.pendingClickPayment;
    if (state.pendingClickPayment && paymentStatus) {
      paymentStatus.textContent = state.pendingClickPayment.submitted
        ? paymentCopy().underReview
        : paymentCopy().pending;
      paymentStatus.hidden = false;
    } else if (!state.pendingClickPayment && paymentStatus) {
      paymentStatus.hidden = true;
    }
    const addressStatus = document.getElementById("checkout-address-status");
    if (addressStatus && !state.deliveryCoordinates) {
      addressStatus.textContent = tr("locationRequired", "Yetkazib berish uchun joylashuvni yuboring.");
    }
    const houseGroup = document.getElementById("house-number-group");
    const houseInput = document.getElementById("order-house-number");
    const savedGroup = document.getElementById("saved-address-options");
    const savedSelect = document.getElementById("saved-address-select");
    const delivery = state.deliveryMode === "location";
    const savedAddress = state.savedAddresses.find(
      (address) => String(address.id) === String(state.deliveryCoordinates?.savedId || "")
    );
    const savedHouseNumber = savedAddress ? houseNumberFromAddress(savedAddress) : "";
    if (houseGroup) houseGroup.hidden = !delivery || Boolean(savedHouseNumber);
    if (houseInput) {
      houseInput.required = delivery && !savedHouseNumber;
      if (savedHouseNumber) houseInput.value = savedHouseNumber;
    }
    const addressInput = document.getElementById("order-address-details");
    if (addressInput) addressInput.required = delivery;
    if (savedGroup) savedGroup.hidden = !delivery || state.savedAddresses.length === 0;
    if (savedSelect) {
      const selectedId = state.deliveryCoordinates?.savedId || "";
      savedSelect.innerHTML = `<option value="">${tr("savedAddressChoose", "Saqlangan manzilni tanlang")}</option>` +
        state.savedAddresses.map((address) => `<option value="${escapeHTML(address.id)}" ${String(address.id) === String(selectedId) ? "selected" : ""}>${escapeHTML(readableAddress(address))}</option>`).join("");
    }
    const form = document.getElementById("checkout-form");
    const success = document.getElementById("checkout-success");
    const bottomBar = document.getElementById("checkout-bottom-bar");
    if (form) form.hidden = Boolean(state.checkoutSuccess);
    if (success) success.hidden = !state.checkoutSuccess;
    if (bottomBar) bottomBar.hidden = Boolean(state.checkoutSuccess);
    if (state.checkoutSuccess) {
      document.getElementById("checkout-success-title").textContent = checkoutCopy().successTitle;
      document.getElementById("checkout-success-message").textContent = state.paymentMethod === "click"
        ? checkoutCopy().clickSuccessMessage
        : checkoutCopy().successMessage;
      document.getElementById("checkout-order-reference-label").textContent = checkoutCopy().orderNumber;
      document.getElementById("checkout-order-reference").textContent = state.checkoutSuccess.orderId || "";
      document.getElementById("btn-checkout-home").textContent = checkoutCopy().home;
      renderOrderReceipt(state.checkoutSuccess);
    }
  };

  const completeCheckout = (orderId, receipt = {}) => {
    state.checkoutSuccess = { ...receipt, orderId: String(orderId || ""), completedAt: receipt.completedAt || new Date().toISOString() };
    state.cart = [];
    state.pendingClickPayment = null;
    localStorage.removeItem("ma_pending_click_payment");
    saveCart();
    renderCheckout();
  };

  const renderOrderReceipt = (order) => {
    const copy = RECEIPT_COPY[state.lang] || RECEIPT_COPY["O'zbekcha"];
    document.getElementById("receipt-title").textContent = copy.title;
    document.getElementById("receipt-date-label").textContent = copy.date;
    document.getElementById("receipt-delivery-label").textContent = copy.delivery;
    document.getElementById("receipt-payment-label").textContent = copy.payment;
    document.getElementById("receipt-total-label").textContent = copy.total;
    const completedAt = new Date(order.completedAt || Date.now());
    const months = {
      "O'zbekcha": ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"],
      "Кириллча": ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"],
      Русский: ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"],
      English: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
    };
    const month = months[state.lang]?.[completedAt.getMonth()] || months["O'zbekcha"][completedAt.getMonth()];
    const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(completedAt);
    const day = completedAt.getDate();
    const year = completedAt.getFullYear();
    document.getElementById("receipt-date").textContent = state.lang === "English"
      ? `${month} ${day}, ${year} · ${time}`
      : `${day}-${month} ${year} · ${time}`;
    document.getElementById("receipt-delivery").textContent = order.deliveryAddress || copy.free;
    document.getElementById("receipt-payment").textContent = order.paymentMethod === "click" ? copy.click : copy.onReceipt;
    document.getElementById("receipt-total").textContent = formatPrice(order.total);
    const itemsNode = document.getElementById("receipt-items");
    itemsNode.replaceChildren(...(order.items || []).map((item) => {
      const row = document.createElement("div");
      row.className = "receipt-item";
      const label = document.createElement("span");
      label.textContent = `${item.name} · ${item.ml} ml × ${item.qty}`;
      const price = document.createElement("strong");
      price.textContent = formatPrice(item.unitPrice * item.qty);
      row.append(label, price);
      return row;
    }));
  };

  const loadSavedAddresses = async () => {
    try {
      if (tg?.initData) {
        const response = await fetch("/api/customer/addresses", {
          headers: { "X-Telegram-Init-Data": tg.initData },
          cache: "no-store",
        });
        if (response.ok) {
          const result = await response.json();
          state.savedAddresses = Array.isArray(result.addresses) ? result.addresses : [];
        }
      } else {
        state.savedAddresses = JSON.parse(localStorage.getItem("ma_saved_addresses") || "[]");
      }
    } catch {
      state.savedAddresses = [];
    }
    renderCheckout();
  };

  const mapsDirectionUrl = (address) => {
    const lat = Number(address.lat);
    const lng = Number(address.lng);
    return Number.isFinite(lat) && Number.isFinite(lng)
      ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
      : "#";
  };

  const readableAddress = (address) => {
    const raw = String(address.address_text || "");
    try {
      const parsed = new URL(raw);
      if (parsed.hostname === "maps.google.com" || parsed.hostname === "www.google.com") {
        const house = houseNumberFromAddress(address);
        return `${tr("mapPinAddress", "Xaritadagi manzil")}${house ? `, uy ${house}` : ""}`;
      }
    } catch {}
    return raw;
  };

  const houseNumberFromAddress = (address) =>
    String(address.address_text || "").match(/,\s*uy\s+([^,]+)$/i)?.[1]?.trim() || "";

  const renderProfile = () => {
    const name = state.user.name || "Mehmon";
    document.getElementById("profile-name").textContent = name;
    document.getElementById("profile-avatar").textContent = name.charAt(0).toUpperCase();
    document.getElementById("profile-phone").textContent = state.user.phone || "";
    const langBtn = document.querySelector("#menu-language span");
    if (langBtn) langBtn.textContent = `${tr("language", "Til")}: ${state.lang}`;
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
    counter.textContent = tr("naborCounter", "5 ta 10 ml tanlang, 6-chisi tekin! ({count} / 6)").replace("{count}", "0");
    document.querySelector("#modal-nabor .modal-head h2").textContent = tr("naborModal", "Nabor yig'ish (5+1)");
    document.getElementById("btn-nabor-add").textContent = tr("naborAdd", "Naborni savatga qo'shish");

    state.products.filter((p) => !p.outOfStock).forEach((p) => {
      const item = document.createElement("div");
      item.className = "nabor-item";
      item.innerHTML = `<img src="${p.image}" alt="${p.name}"><span>${p.name}</span>`;
      item.addEventListener("click", () => {
        if (state.naborSelection.length >= 6) {
          showToast(tr("sixSelected", "6 ta atir tanlandi"));
          return;
        }
        state.naborSelection.push(p);
        item.classList.add("selected");
        counter.textContent = tr("naborCounter", "5 ta 10 ml tanlang, 6-chisi tekin! ({count} / 6)").replace("{count}", String(state.naborSelection.length));
      });
      grid.appendChild(item);
    });
    openModal("modal-nabor");
  };

  document.getElementById("btn-nabor-add")?.addEventListener("click", () => {
    if (state.naborSelection.length < 6) {
      showToast(tr("chooseSix", "6 ta atir tanlang (5+1)"));
      return;
    }
    const freeIndex = state.naborSelection.reduce((lowestIndex, product, index, products) => {
      const price = product.prices?.[10] || getMinPrice(product);
      const lowestPrice = products[lowestIndex].prices?.[10] || getMinPrice(products[lowestIndex]);
      return price < lowestPrice ? index : lowestIndex;
    }, 0);
    const freeProduct = state.naborSelection[freeIndex];
    const paidProducts = state.naborSelection.filter((_, index) => index !== freeIndex);
    const total5 = paidProducts.reduce((sum, product) => sum + (product.prices?.[10] || getMinPrice(product)), 0);
    state.cart.push({
      id: `nabor-${Date.now()}`,
      name: `Nabor 5+1 (${state.naborSelection.map((p) => p.name).join(", ")})`,
      ml: 60,
      type: "nabor",
      paidIds: paidProducts.map((product) => product.id),
      freeId: freeProduct.id,
      unitPrice: total5,
      qty: 1,
      image: "/assets/naborlar.webp",
    });
    saveCart();
    closeModal("modal-nabor");
    showCartToast(tr("setAdded", "Nabor savatga qo'shildi!"));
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
    box.innerHTML += `<div class="ai-msg user">${escapeHTML(q)}</div>`;
    box.scrollTop = box.scrollHeight;

    const faq = {
      uz: { delivery: "Yetkazib berish vaqti va holatini administrator tasdiqlaydi.", payment: "To'lov usulini buyurtma qismida tanlang." },
      ru: { delivery: "Срок и статус доставки подтверждает администратор.", payment: "Выберите способ оплаты при оформлении заказа." },
      en: { delivery: "Delivery time and status are confirmed by the administrator.", payment: "Choose the payment method during checkout." },
    };
    const langMap = { "O'zbekcha": "uz", "Кириллча": "uz-Cyrl", "Русский": "ru", "English": "en" };
    const lang = langMap[state.lang] || "uz";
    const faqText = q.toLowerCase().includes("yetkaz") || q.toLowerCase().includes("deliver")
      ? faq[lang === "ru" ? "ru" : lang === "en" ? "en" : "uz"].delivery
      : q.toLowerCase().includes("to'lov") || q.toLowerCase().includes("pay")
        ? faq[lang === "ru" ? "ru" : lang === "en" ? "en" : "uz"].payment
        : null;
    if (faqText) {
      box.innerHTML += `<div class="ai-msg bot">${escapeHTML(faqText)}</div>`;
      box.scrollTop = box.scrollHeight;
      return;
    }
    try {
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
      box.innerHTML += `<div class="ai-msg bot">${escapeHTML(reply || tr("assistantError", "Javob olishda xatolik yuz berdi."))}</div>`;
    } catch {
      box.innerHTML += `<div class="ai-msg bot">${tr("assistantConnectionError", "Server bilan bog'lanishda xatolik yuz berdi.")}</div>`;
    }
    box.scrollTop = box.scrollHeight;
  });

  // Admin Modal
  const renderAdminSeasonTagChoices = () => {
    const container = document.getElementById("admin-product-season-tags");
    if (!container) return;
    const seasons = ["winter", "spring", "summer", "autumn"];
    const events = SEASON_KEYS.filter((key) => key !== "auto" && !seasons.includes(key));
    const groupTitles = {
      "O'zbekcha": ["Fasllar", "Bayram va tadbirlar"],
      "Кириллча": ["Фасллар", "Байрам ва тадбирлар"],
      Русский: ["Сезоны", "Праздники и события"],
      English: ["Seasons", "Occasions"],
      中文: ["季节", "节日与活动"],
    }[state.lang] || ["Fasllar", "Bayram va tadbirlar"];
    const groups = [
      { title: groupTitles[0], tags: seasons },
      { title: groupTitles[1], tags: events },
    ];
    container.replaceChildren(...groups.flatMap(({ title, tags }) => {
      const heading = document.createElement("strong");
      heading.className = "admin-season-group-title";
      heading.textContent = title;
      return [heading, ...tags.map((key) => {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = "checkbox";
        input.value = key;
        label.append(input, document.createTextNode(seasonLabel(key)));
        return label;
      })];
    }));
  };

  const openAdminModal = (product = null) => {
    document.getElementById("admin-form-title").textContent = product ? tr("adminEdit", "Mahsulotni tahrirlash") : tr("adminAdd", "Mahsulot qo'shish");
    document.getElementById("admin-edit-id").value = product ? product.id : "";
    document.getElementById("admin-prod-name").value = product ? product.name : "";
    if (document.getElementById("admin-prod-category")) {
      document.getElementById("admin-prod-category").value = product ? (product.category || "all") : "all";
    }
    const lightInput = document.getElementById("admin-prod-light");
    if (lightInput) lightInput.checked = Boolean(product?.lightAttar);
    document.getElementById("admin-prod-img").value = product ? product.image : "/assets/products/14.webp";
    document.getElementById("admin-prod-desc").value = product ? product.description : "";
    renderAdminSeasonTagChoices();
    document.querySelectorAll("#admin-product-season-tags input").forEach((input) => {
      input.checked = Boolean(product?.season_tags?.includes(input.value));
    });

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
    document.getElementById("admin-file-label").textContent = tr("chooseImage", "Rasm tanlash (fayldan)");
    showToast(tr("imageDeleted", "Rasm o'chirildi"));
  });

  document.getElementById("admin-product-form")?.addEventListener("submit", async (e) => {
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
      showToast(tr("priceRequired", "Kamida 1 ta hajm va narx kiriting"));
      return;
    }

    const lightAttar = document.getElementById("admin-prod-light")?.checked || false;
    const form = new FormData();
    form.set("name", name);
    form.set("description", description);
    form.set("gender", category === "men" || category === "women" || category === "unisex" ? category : "");
    form.set("light_attar", String(lightAttar));
    form.set("prices", JSON.stringify(prices));
    form.set("season_tags", JSON.stringify(
      [...document.querySelectorAll("#admin-product-season-tags input:checked")]
        .map((input) => input.value)
    ));
    form.set("is_available", "true");
    const file = document.getElementById("admin-prod-file")?.files?.[0];
    if (file) form.set("image", file);
    if (!editId && !file) {
      showToast(tr("chooseImage", "Rasm tanlash (fayldan)"));
      return;
    }
    try {
      const res = await fetch(editId ? `/api/admin/products/${encodeURIComponent(editId)}` : "/api/admin/products", {
        method: editId ? "PUT" : "POST",
        headers: { "X-Telegram-Init-Data": tg?.initData || "" },
        body: form,
      });
      if (!res.ok) throw new Error("admin product update failed");
      await loadBackendProducts();
      showToast(editId ? tr("productUpdated", "Mahsulot yangilandi") : tr("productAdded", "Yangi mahsulot qo'shildi"));
      closeModal("modal-admin");
    } catch {
      showToast(tr("serverError", "Server bilan bog'lanishda xatolik yuz berdi."));
    }
  });

  // Event Listeners
  document.getElementById("btn-splash-start")?.addEventListener("click", () => navigate("screen-login"));
  document.getElementById("login-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("login-name").value.trim();
    const phone = document.getElementById("login-phone").value.trim();
    if (!name || !phone) {
      showToast(tr("noName", "Majburiy maydonlarni to'ldiring."));
      return;
    }
    if (tg?.initData) {
      try {
        const response = await fetch("/api/profile", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": tg.initData },
          body: JSON.stringify({ name, phone }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.ok) throw new Error(result.error || tr("profileSaveFailed", "Profil saqlanmadi."));
      } catch (error) {
        showToast(error.message || tr("profileSaveFailed", "Profil saqlanmadi."));
        return;
      }
    }
    state.user = { name, phone };
    localStorage.setItem("ma_user", JSON.stringify(state.user));
    navigate("screen-home");
  });

  document.getElementById("btn-telegram-login")?.addEventListener("click", () => {
    const tgUser = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;
    if (!tgUser) {
      showToast(tr("telegramOnly", "Open this option inside Telegram."));
      return;
    }
    state.user = {
      name: state.user.name || [tgUser.first_name, tgUser.last_name].filter(Boolean).join(" "),
      phone: state.user.phone || "",
    };
    document.getElementById("login-name").value = state.user.name;
    document.getElementById("login-phone").value = state.user.phone;
    if (state.user.phone) {
      document.getElementById("login-form").requestSubmit();
      return;
    }
    document.getElementById("login-phone").focus();
    document.getElementById("login-phone").scrollIntoView({ behavior: "smooth", block: "center" });
    showToast(tr("profileRequired", "Ism va telefon raqamingizni bir marta kiriting."));
  });

  document.getElementById("home-search")?.addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderHome();
  });

  document.getElementById("btn-open-nabor")?.addEventListener("click", openNaborModal);
  document.getElementById("hero-catalog-cta")?.addEventListener("click", () => navigate("screen-catalog"));
  document.querySelectorAll(".global-brand, .product-breadcrumb [data-target]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      navigate(button.dataset.target);
    });
  });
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
    addProductToCart(p, state.selectedMl, state.selectedType);
  });

  document.getElementById("btn-product-order")?.addEventListener("click", () => {
    const p = state.selectedProduct;
    if (p && addProductToCart(p, state.selectedMl, state.selectedType)) {
      state.checkoutSuccess = null;
      navigate("screen-checkout");
    }
  });

  document.getElementById("toast-cart-action")?.addEventListener("click", () => {
    document.getElementById("toast").hidden = true;
    navigate("screen-cart");
  });

  document.getElementById("btn-go-checkout")?.addEventListener("click", () => {
    if (state.cart.length === 0) return showToast(tr("cartEmpty", "Savatcha bo'sh"));
    state.checkoutSuccess = null;
    navigate("screen-checkout");
  });

  document.getElementById("btn-checkout-home")?.addEventListener("click", () => navigate("screen-home"));

  document.getElementById("btn-continue-shopping")?.addEventListener("click", () => navigate("screen-catalog"));
  document.getElementById("btn-clear-cart")?.addEventListener("click", () => {
    if (state.pendingClickPayment) return;
    state.cart = [];
    saveCart();
    renderCart();
  });

  document.querySelectorAll('input[name="payment-method"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      if (radio.checked) {
        state.paymentMethod = radio.value;
        renderCheckout();
      }
    });
  });

  document.getElementById("btn-copy-click-invoice")?.addEventListener("click", async () => {
    const invoiceId = state.pendingClickPayment?.invoiceId;
    if (!invoiceId) return;
    const copied = await copyText(String(invoiceId));
    showToast(copied ? tr("invoiceCopied", "Click raqami nusxalandi") : tr("invoiceCopyFailed", "Raqamni nusxalab bo'lmadi"));
  });

  document.getElementById("btn-copy-click-card")?.addEventListener("click", async () => {
    const copied = await copyText(CLICK_CARD_NUMBER);
    showToast(copied ? tr("cardCopied", "Click karta raqami nusxalandi") : tr("cardCopyFailed", "Karta raqamini nusxalab bo'lmadi"));
  });

  // Delivery location selection
  function requestDeliveryLocation() {
    state.deliveryMode = "location";
    document.getElementById("btn-delivery-location").classList.add("active");
    const statusEl = document.getElementById("checkout-address-status");
    statusEl.textContent = tr("locationFinding", "Joylashuv aniqlanmoqda...");

    if (!navigator.geolocation) {
      state.deliveryLocation = "Joylashuv aniqlanmadi";
      statusEl.textContent = tr("locationUnsupported", "Brauzer geolokatsiyani qo'llamaydi");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        state.deliveryCoordinates = { lat: latitude, lng: longitude };
        state.deliveryLocation = `https://maps.google.com/?q=${latitude.toFixed(5)},${longitude.toFixed(5)}`;
        statusEl.textContent = tr("locationFound", "Manzil aniqlandi: {lat}, {lng}")
          .replace("{lat}", latitude.toFixed(4))
          .replace("{lng}", longitude.toFixed(4));
      },
      () => {
        state.deliveryCoordinates = null;
        state.deliveryLocation = "Joylashuv ruxsati berilmadi";
        statusEl.textContent = tr("locationDenied", "Joylashuvga ruxsat berilmadi");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  document.getElementById("btn-delivery-location")?.addEventListener("click", () => {
    state.deliveryMode = "location";
    state.deliveryCoordinates = null;
    const delivery = state.deliveryMode === "location";
    if (delivery) {
      renderCheckout();
      requestDeliveryLocation();
    }
  });

  document.getElementById("saved-address-select")?.addEventListener("change", (event) => {
    const address = state.savedAddresses.find((item) => String(item.id) === event.target.value);
    if (!address) return;
    state.deliveryCoordinates = { lat: Number(address.lat), lng: Number(address.lng), savedId: address.id };
    state.deliveryLocation = readableAddress(address);
    document.getElementById("order-address-details").value = readableAddress(address);
    document.getElementById("checkout-address-status").textContent = state.deliveryLocation;
    renderCheckout();
  });

  document.getElementById("checkout-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitButton = document.getElementById("btn-submit-order");
    if (submitButton?.disabled) return;
    if (state.pendingClickPayment) {
      const pending = state.pendingClickPayment;
      if (pending.submitted) return;
      const status = document.getElementById("click-payment-status");
      submitButton.disabled = true;
      submitButton.textContent = tr("sending", "Yuborilmoqda...");
      try {
        const response = await fetch(`/api/orders/${encodeURIComponent(pending.orderId)}/click-confirmation`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Telegram-Init-Data": tg?.initData || "",
          },
          body: JSON.stringify({ invoice_id: pending.invoiceId }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.ok) throw new Error(result.error || tr("sendFailed", "Buyurtmani yuborib bo'lmadi."));
        completeCheckout(pending.orderId, pending.receipt);
      } catch (error) {
        showToast(error.message || tr("serverError", "Server bilan bog'lanishda xatolik yuz berdi."));
        submitButton.disabled = false;
        submitButton.textContent = paymentCopy().confirm;
      }
      return;
    }
    const items = state.cart
      .filter((item) => item.type !== "nabor")
      .map((item) => ({ id: item.id, size_ml: Number(item.ml), quantity: Number(item.qty) }));
    const nabors = state.cart
      .filter((item) => item.type === "nabor")
      .flatMap((item) => Array.from({ length: Number(item.qty) }, () => ({
        paid_ids: item.paidIds,
        free_id: item.freeId,
      })));
    const coordinates = state.deliveryMode === "location" ? state.deliveryCoordinates : null;
    const selectedSavedAddress = coordinates?.savedId
      ? state.savedAddresses.find((address) => String(address.id) === String(coordinates.savedId))
      : null;
    const houseNumber = selectedSavedAddress
      ? houseNumberFromAddress(selectedSavedAddress)
      : document.getElementById("order-house-number")?.value.trim() || "";
    if (state.deliveryMode === "location" && !coordinates) {
      showToast(tr("locationRequired", "Yetkazib berish uchun joylashuvni tanlang yoki yuboring."));
      return;
    }
    const payload = {
      name: state.user.name && state.user.name !== "Mehmon"
        ? state.user.name
        : [tg?.initDataUnsafe?.user?.first_name, tg?.initDataUnsafe?.user?.last_name].filter(Boolean).join(" "),
      phone: formatUzbekPhone(state.user.phone || ""),
      fulfillment: "delivery",
      manual_card_payment: state.paymentMethod === "click",
      payment_method: state.paymentMethod,
      address: document.getElementById("order-address-details")?.value.trim() || state.deliveryLocation || tr("mapPinAddress", "Xaritadagi manzil"),
      house_number: houseNumber,
      lat: coordinates?.lat ?? null,
      lng: coordinates?.lng ?? null,
      note: document.getElementById("order-note").value.trim(),
      items,
      nabors,
      idempotency_key: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    };
    const receipt = {
      items: state.cart.map((item) => ({ name: item.name, ml: item.ml, qty: item.qty, unitPrice: item.unitPrice })),
      total: getCartTotal(),
      deliveryAddress: `${payload.address}${houseNumber ? `, ${houseNumber}` : ""}`,
      paymentMethod: payload.payment_method,
      completedAt: new Date().toISOString(),
    };

    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = tr("sending", "Yuborilmoqda...");
    }
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Init-Data": tg?.initData || "",
        },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));
      const invoiceId = result.payment?.invoice_id;
      const validInvoiceId = (typeof invoiceId === "string" && /^\d+$/.test(invoiceId))
        || Number.isSafeInteger(invoiceId);
      const clickPending = payload.payment_method === "click"
        && !payload.manual_card_payment
        && result.payment?.status === "pending"
        && validInvoiceId;
      if (!response.ok || !result.ok || (!result.admin_notified && !clickPending)) {
        throw new Error(result.error === "admin_notification_failed" ? tr("adminNotifyFailed", "Admin bildirishnomasi yuborilmadi. Qayta urinib ko'ring.") : tr("sendFailed", "Buyurtmani yuborib bo'lmadi."));
      }

      if (coordinates && !tg?.initData) {
        state.savedAddresses = [{
          id: `local-${Date.now()}`,
          lat: coordinates.lat,
          lng: coordinates.lng,
          address_text: `${payload.address}, uy ${houseNumber}`,
        }, ...state.savedAddresses].slice(0, 5);
        localStorage.setItem("ma_saved_addresses", JSON.stringify(state.savedAddresses));
      } else if (coordinates) {
        await loadSavedAddresses();
      }
      if (clickPending) {
        state.pendingClickPayment = {
          orderId: result.order_id,
          invoiceId: String(invoiceId),
          payload,
          receipt,
          total: result.total,
        };
        localStorage.setItem("ma_pending_click_payment", JSON.stringify(state.pendingClickPayment));
        const status = document.getElementById("click-payment-status");
        if (status) {
          status.textContent = paymentCopy().pending;
          status.hidden = false;
        }
        renderCheckout();
        showToast(paymentCopy().pending);
        return;
      }
      state.user = { name: payload.name, phone: payload.phone };
      localStorage.setItem("ma_user", JSON.stringify(state.user));
      completeCheckout(result.order_id, receipt);
    } catch (error) {
      showToast(error.message || tr("serverError", "Server bilan bog'lanishda xatolik yuz berdi."));
    } finally {
      if (submitButton && !state.pendingClickPayment) {
        submitButton.disabled = state.paymentMethod === "click" && !state.clickPaymentEnabled;
        applyTranslations();
      }
    }
  });

  document.querySelectorAll(".back-btn").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.dataset.back || "screen-home"));
  });

  document.querySelectorAll(".bottom-nav .nav-item").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.dataset.target));
  });

  // Profile Menu Actions
  document.querySelectorAll("[data-theme-mode]").forEach((button) => {
    button.addEventListener("click", async () => {
      setThemeMode(button.dataset.themeMode);
      if (state.isAdmin) await saveAdminSettings();
    });
  });

  document.getElementById("header-theme-toggle")?.addEventListener("click", async () => {
    setThemeMode(state.theme === "dark" ? "light" : "dark");
    if (state.isAdmin) await saveAdminSettings();
  });

  window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener("change", (event) => {
    if (state.themeMode === "auto") applyTheme(event.matches ? "dark" : "light");
  });

  document.getElementById("admin-season-select")?.addEventListener("change", async (event) => {
    if (!state.isAdmin) return;
    const previousSeason = state.seasonMode;
    state.seasonMode = event.target.value;
    renderSeasonParticles();
    renderHome();
    const seasonalPromo = document.getElementById("seasonal-promo");
    seasonalPromo?.classList.remove("season-change");
    void seasonalPromo?.offsetWidth;
    seasonalPromo?.classList.add("season-change");
    if (!(await saveAdminSettings())) {
      state.seasonMode = previousSeason;
      event.target.value = previousSeason;
      renderSeasonParticles();
      renderHome();
      showToast(tr("settingsSaveFailed", "Mavsum sozlamasi saqlanmadi."));
    }
  });

  const saveAdminSettings = async () => {
    try {
      const response = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": tg?.initData || "" },
        body: JSON.stringify({ theme: state.theme, season: state.seasonMode }),
      });
      return response.ok;
    } catch {
      return false;
    }
  };

  const I18N = {
    "O'zbekcha": {
      start: "Boshlash", search: "Atir qidirish...", popular: "Mashhurlar", all: "Barchasi",
      catalog: "Katalog", favs: "Sevimlilar", cart: "Savat", order: "Buyurtma", profile: "Profil",
      addCart: "Savatga qo'shish", checkout: "Rasmiylashtirish", sendOrder: "Click orqali to'lash",
      clickUnavailable: "Click merchant to'lovi sozlanmagan. Buyurtma berib bo'lmaydi.",
      pickup: "Olib ketish", sendLoc: "Joylashuvni yuborish",
      navHome: "Asosiy", navCat: "Katalog", navFav: "Sevimlilar", navCart: "Savat", navProf: "Profil",
      welcome: "Xush kelibsiz", loginHint: "Telefon raqamingiz bilan kiring", name: "Ismingiz", continue: "Davom etish", telegramLogin: "Telegram orqali kirish", telegramOnly: "Telegram orqali kirish uchun ilovani Telegram ichida oching.",
      adminAdd: "Mahsulot qo'shish", adminEdit: "Mahsulotni tahrirlash", adminProductName: "Mahsulot nomi", category: "Bo'lim", chooseImage: "Rasm tanlash (fayldan)", adminDescription: "Izoh (hid notalari)", adminVolumes: "Mavjud hajmlar va narxlar (so'm):",
      stockMarked: "Qolmadi deb belgilandi", stockRestored: "Sotuvga qaytarildi", deleted: "Mahsulot o'chirildi", soldOut: "Hozircha bu mahsulot qolmadi", sixSelected: "6 ta atir tanlandi", chooseSix: "6 ta atir tanlang (5+1)", setAdded: "Nabor savatga qo'shildi!", imageDeleted: "Rasm o'chirildi", priceRequired: "Kamida 1 ta hajm va narx kiriting", productUpdated: "Mahsulot yangilandi", productAdded: "Yangi mahsulot qo'shildi", cartAdded: "Savatga qo'shildi", cartEmpty: "Savatcha bo'sh", locationFinding: "Joylashuv aniqlanmoqda...", locationUnsupported: "Brauzer geolokatsiyani qo'llamaydi", locationDenied: "Joylashuvga ruxsat berilmadi", locationFound: "Manzil aniqlandi: {lat}, {lng}", assistantError: "Javob olishda xatolik yuz berdi.", assistantConnectionError: "Server bilan bog'lanishda xatolik yuz berdi.", profileSaved: "Profil saqlandi", adminsOnly: "Faqat adminlar uchun!",
      naborModal: "Nabor yig'ish (5+1)", naborCounter: "5 ta 10 ml tanlang, 6-chisi tekin! ({count} / 6)", naborAdd: "Naborni savatga qo'shish", aiGreeting: "Assalomu alaykum! Qanday ifor yoqadi? Sizga mos atirni tanlab beraman.", aiPlaceholder: "Savol yozing...", send: "Yuborish", ordersEmpty: "Hozircha buyurtmalar yo'q", addressesTitle: "Manzillarim", lastAddress: "Oxirgi manzil", editProfile: "Profilni tahrirlash", save: "Saqlash",
      bannerTitle: "Naborlar", bannerSubtitle: "5 ta 10 ml tanlang — 6-chisi tekin!", bannerAction: "Nabor yig'ish →", allCategory: "Hammaga", men: "Erkaklar", women: "Ayollar",
      size: "Hajm", price: "Narxi", total: "Jami", pickupSelected: "Olib ketish tanlandi", note: "Izoh (ixtiyoriy)", edit: "Tahrirlash", orders: "Buyurtmalarim", addresses: "Manzillarim", language: "Til", theme: "Mavzu", season: "Mavsum", admin: "Admin panel", help: "Yordam (Telegram)",
      outOfStock: "Qolmadi", available: "Bor", delete: "O'chir", noProducts: "Atir topilmadi", emptyFavorites: "Sevimlilar ro'yxati bo'sh", emptyCart: "Savatchangiz bo'sh", orderAccepted: "Buyurtma #{id} qabul qilindi!", sending: "Yuborilmoqda...", sendFailed: "Buyurtmani yuborib bo'lmadi. Telegram ilovasida ochib, qayta urinib ko'ring.", adminNotifyFailed: "Admin bildirishnomasi yuborilmadi. Qayta urinib ko'ring.", serverError: "Server bilan bog'lanishda xatolik yuz berdi.", original: "Original", decant: "Dekant", nabor: "Nabor 5+1", countUnit: "dona", theme: "Mavzu", themeLight: "Yorug'", themeDark: "Tungi", season: "Mavsum", seasons: { auto: "Avto", winter: "Qish", autumn: "Kuz", spring: "Bahor" },
    },
    "Кириллча": {
      start: "Бошлаш", search: "Атир қидириш...", popular: "Машҳурлар", all: "Барчаси",
      catalog: "Каталог", favs: "Севимлилар", cart: "Сават", order: "Буюртма", profile: "Профил",
      addCart: "Саватга қўшиш", checkout: "Расмийлаштириш", sendOrder: "Click орқали тўлаш",
      clickUnavailable: "Click merchant тўлови созланмаган. Буюртма бериб бўлмайди.",
      pickup: "Олиб кетиш", sendLoc: "Жойлашувни юбориш",
      navHome: "Асосий", navCat: "Каталог", navFav: "Севимлилар", navCart: "Сават", navProf: "Профил",
      welcome: "Хуш келибсиз", loginHint: "Телефон рақамингиз билан киринг", name: "Исмингиз", continue: "Давом этиш", telegramLogin: "Telegram орқали кириш", telegramOnly: "Telegram орқали кириш учун иловани Telegram ичида очинг.",
      adminAdd: "Маҳсулот қўшиш", adminEdit: "Маҳсулотни таҳрирлаш", adminProductName: "Маҳсулот номи", category: "Бўлим", chooseImage: "Расм танлаш (файлдан)", adminDescription: "Изоҳ (ҳид ноталари)", adminVolumes: "Мавжуд ҳажмлар ва нархлар (сўм):",
      stockMarked: "Қолмади деб белгиланди", stockRestored: "Сотувга қайтарилди", deleted: "Маҳсулот ўчирилди", soldOut: "Ҳозирча бу атир қолмади", sixSelected: "6 та атир танланди", chooseSix: "6 та атир танланг (5+1)", setAdded: "Набор саватга қўшилди!", imageDeleted: "Расм ўчирилди", priceRequired: "Камида 1 та ҳажм ва нарх киритинг", productUpdated: "Маҳсулот янгиланди", productAdded: "Янги маҳсулот қўшилди", cartAdded: "Саватга қўшилди", cartEmpty: "Сават бўш", locationFinding: "Жойлашув аниқланмоқда...", locationUnsupported: "Браузер геолокацияни қўлламайди", locationDenied: "Жойлашувга рухсат берилмади", locationFound: "Манзил аниқланди: {lat}, {lng}", assistantError: "Жавоб олишда хатолик юз берди.", assistantConnectionError: "Сервер билан боғланишда хатолик юз берди.", profileSaved: "Профил сақланди", adminsOnly: "Фақат админлар учун!",
      naborModal: "Набор йиғиш (5+1)", naborCounter: "5 та 10 мл танланг, 6-чиси текин! ({count} / 6)", naborAdd: "Наборни саватга қўшиш", aiGreeting: "Ассалому алайкум! Қандай ифор ёқади? Сизга мос атирни танлаб бераман.", aiPlaceholder: "Савол ёзинг...", send: "Юбориш", ordersEmpty: "Ҳозирча буюртмалар йўқ", addressesTitle: "Манзилларим", lastAddress: "Охирги манзил", editProfile: "Профилни таҳрирлаш", save: "Сақлаш",
      bannerTitle: "Наборлар", bannerSubtitle: "5 та 10 мл танланг — 6-чиси текин!", bannerAction: "Набор йиғиш →", allCategory: "Ҳаммага", men: "Эркаклар", women: "Аёллар",
      size: "Ҳажм", price: "Нархи", total: "Жами", pickupSelected: "Олиб кетиш танланди", note: "Изоҳ (ихтиёрий)", edit: "Таҳрирлаш", orders: "Буюртмаларим", addresses: "Манзилларим", language: "Тил", theme: "Мавзу", season: "Мавсум", admin: "Админ панели", help: "Ёрдам (Telegram)",
      outOfStock: "Қолмади", available: "Бор", delete: "Ўчириш", noProducts: "Атир топилмади", emptyFavorites: "Севимлилар рўйхати бўш", emptyCart: "Саватчангиз бўш", orderAccepted: "Буюртма #{id} қабул қилинди!", sending: "Юборилмоқда...", sendFailed: "Буюртмани юбориб бўлмади. Telegram иловасида очиб, қайта уриниб кўринг.", adminNotifyFailed: "Админга хабар юборилмади. Қайта уриниб кўринг.", serverError: "Сервер билан боғланишда хатолик юз берди.", original: "Оригинал", decant: "Декант", nabor: "Набор 5+1", countUnit: "дона", theme: "Мавзу", themeLight: "Ёруғ", themeDark: "Тунги", season: "Мавсум", seasons: { auto: "Авто", winter: "Қиш", autumn: "Куз", spring: "Баҳор" },
    },
    "Русский": {
      start: "Начать", search: "Поиск аромата...", popular: "Популярные", all: "Все",
      catalog: "Каталог", favs: "Избранное", cart: "Корзина", order: "Заказ", profile: "Профиль",
      addCart: "В корзину", checkout: "Оформить", sendOrder: "Оплатить через Click",
      clickUnavailable: "Оплата Click merchant не настроена. Заказ недоступен.",
      pickup: "Самовывоз", sendLoc: "Отправить локацию",
      navHome: "Главная", navCat: "Каталог", navFav: "Избранное", navCart: "Корзина", navProf: "Профиль",
      welcome: "Добро пожаловать", loginHint: "Войдите по номеру телефона", name: "Ваше имя", continue: "Продолжить", telegramLogin: "Войти через Telegram", telegramOnly: "Откройте приложение в Telegram, чтобы войти через Telegram.",
      adminAdd: "Добавить товар", adminEdit: "Редактировать товар", adminProductName: "Название товара", category: "Категория", chooseImage: "Выбрать изображение", adminDescription: "Описание (ноты аромата)", adminVolumes: "Объёмы и цены (сум):",
      stockMarked: "Отмечено как отсутствующий", stockRestored: "Снова в продаже", deleted: "Товар удалён", soldOut: "Товар временно закончился", sixSelected: "Выбрано 6 ароматов", chooseSix: "Выберите 6 ароматов (5+1)", setAdded: "Набор добавлен в корзину!", imageDeleted: "Изображение удалено", priceRequired: "Укажите хотя бы один объём и цену", productUpdated: "Товар обновлён", productAdded: "Товар добавлен", cartAdded: "Добавлено в корзину", cartEmpty: "Корзина пуста", locationFinding: "Определяем местоположение...", locationUnsupported: "Браузер не поддерживает геолокацию", locationDenied: "Нет разрешения на геолокацию", locationFound: "Место получено: {lat}, {lng}", assistantError: "Не удалось получить ответ.", assistantConnectionError: "Ошибка соединения с сервером.", profileSaved: "Профиль сохранён", adminsOnly: "Только для администраторов!",
      naborModal: "Собрать набор (5+1)", naborCounter: "Выберите 5 ароматов по 10 мл, 6-й бесплатно! ({count} / 6)", naborAdd: "Добавить набор в корзину", aiGreeting: "Здравствуйте! Какие ароматы вам нравятся? Я помогу выбрать подходящий.", aiPlaceholder: "Введите вопрос...", send: "Отправить", ordersEmpty: "Заказов пока нет", addressesTitle: "Мои адреса", lastAddress: "Последний адрес", editProfile: "Редактировать профиль", save: "Сохранить",
      bannerTitle: "Наборы", bannerSubtitle: "Выберите 5 по 10 мл, 6-й бесплатно!", bannerAction: "Собрать набор →", allCategory: "Все", men: "Мужские", women: "Женские",
      size: "Объём", price: "Цена", total: "Итого", pickupSelected: "Выбран самовывоз", note: "Комментарий (необязательно)", edit: "Изменить", orders: "Мои заказы", addresses: "Мои адреса", language: "Язык", theme: "Тема", season: "Сезон", admin: "Панель администратора", help: "Помощь (Telegram)",
      outOfStock: "Нет в наличии", available: "В наличии", delete: "Удалить", noProducts: "Ароматы не найдены", emptyFavorites: "В избранном пока пусто", emptyCart: "Корзина пуста", orderAccepted: "Заказ #{id} принят!", sending: "Отправляем...", sendFailed: "Не удалось отправить заказ. Откройте приложение в Telegram и попробуйте снова.", adminNotifyFailed: "Не удалось уведомить администратора. Попробуйте снова.", serverError: "Ошибка соединения с сервером.", original: "Оригинал", decant: "Декант", nabor: "Набор 5+1", countUnit: "шт.", theme: "Тема", themeLight: "Светлая", themeDark: "Тёмная", season: "Сезон", seasons: { auto: "Авто", winter: "Зима", autumn: "Осень", spring: "Весна" },
    },
    "English": {
      start: "Get Started", search: "Search perfume...", popular: "Popular", all: "All",
      catalog: "Catalog", favs: "Favorites", cart: "Cart", order: "Order", profile: "Profile",
      addCart: "Add to Cart", checkout: "Checkout", sendOrder: "Pay with Click",
      clickUnavailable: "Click merchant payments are not configured. Checkout is unavailable.",
      pickup: "Pickup", sendLoc: "Send Location",
      navHome: "Home", navCat: "Catalog", navFav: "Favorites", navCart: "Cart", navProf: "Profile",
      welcome: "Welcome", loginHint: "Sign in with your phone number", name: "Your name", continue: "Continue", telegramLogin: "Continue with Telegram", telegramOnly: "Open the app in Telegram to use Telegram sign-in.",
      adminAdd: "Add product", adminEdit: "Edit product", adminProductName: "Product name", category: "Category", chooseImage: "Choose image", adminDescription: "Description (fragrance notes)", adminVolumes: "Available sizes and prices (UZS):",
      stockMarked: "Marked as out of stock", stockRestored: "Back in stock", deleted: "Product deleted", soldOut: "This product is temporarily out of stock", sixSelected: "Six fragrances selected", chooseSix: "Choose six fragrances (5+1)", setAdded: "Gift set added to cart!", imageDeleted: "Image removed", priceRequired: "Enter at least one size and price", productUpdated: "Product updated", productAdded: "Product added", cartAdded: "Added to cart", cartEmpty: "Your cart is empty", locationFinding: "Finding your location...", locationUnsupported: "Geolocation is not supported by this browser", locationDenied: "Location permission was denied", locationFound: "Location found: {lat}, {lng}", assistantError: "Could not get a reply.", assistantConnectionError: "Could not connect to the server.", profileSaved: "Profile saved", adminsOnly: "Admins only!",
      naborModal: "Build a gift set (5+1)", naborCounter: "Choose five 10 ml fragrances, get the 6th free! ({count} / 6)", naborAdd: "Add set to cart", aiGreeting: "Hello! What kind of fragrance do you like? I can help you find one.", aiPlaceholder: "Ask a question...", send: "Send", ordersEmpty: "No orders yet", addressesTitle: "My addresses", lastAddress: "Last address", editProfile: "Edit profile", save: "Save",
      bannerTitle: "Gift sets", bannerSubtitle: "Choose five 10 ml fragrances, get the 6th free!", bannerAction: "Build a set →", allCategory: "All", men: "Men", women: "Women",
      size: "Size", price: "Price", total: "Total", pickupSelected: "Pickup selected", note: "Note (optional)", edit: "Edit profile", orders: "My orders", addresses: "My addresses", language: "Language", theme: "Theme", season: "Season", admin: "Admin panel", help: "Help (Telegram)",
      outOfStock: "Out of stock", available: "Available", delete: "Delete", noProducts: "No fragrances found", emptyFavorites: "Your favorites are empty", emptyCart: "Your cart is empty", orderAccepted: "Order #{id} accepted!", sending: "Sending...", sendFailed: "Could not send the order. Open the app in Telegram and try again.", adminNotifyFailed: "The administrator was not notified. Please try again.", serverError: "Could not connect to the server.", original: "Original", decant: "Decant", nabor: "Gift set 5+1", countUnit: "items", theme: "Theme", themeLight: "Light", themeDark: "Dark", season: "Season", seasons: { auto: "Auto", winter: "Winter", autumn: "Autumn", spring: "Spring" },
    },
  };

  const UI_COPY = {
    "O'zbekcha": {
      savedAddressChoose: "Saqlangan manzilni tanlang", houseNumber: "Uy yoki xonadon raqami",
      locationRequired: "Yetkazib berish uchun joylashuvni tanlang yoki yuboring.",
      invoiceLabel: "Click invoice raqami", copyInvoice: "Nusxalash",
      invoiceCopied: "Click raqami nusxalandi", invoiceCopyFailed: "Raqamni nusxalab bo'lmadi",
      cardLabel: "Click karta raqami", copyCard: "Nusxalash",
      cardCopied: "Click karta raqami nusxalandi", cardCopyFailed: "Karta raqamini nusxalab bo'lmadi",
      openMap: "Google Maps’da ochish", noSavedAddresses: "Saqlangan manzillar yo‘q",
      profileRequired: "Ism va telefon raqamingizni bir marta kiriting.", profileSaveFailed: "Profil saqlanmadi.",
      mapPinAddress: "Xaritadagi manzil",
    },
    "Кириллча": {
      savedAddressChoose: "Сақланган манзилни танланг", houseNumber: "Уй ёки хонадон рақами",
      locationRequired: "Етказиб бериш учун жойлашувни танланг ёки юборинг.",
      invoiceLabel: "Click invoice рақами", copyInvoice: "Нусхалаш",
      invoiceCopied: "Click рақами нусхаланди", invoiceCopyFailed: "Рақамни нусхалаб бўлмади",
      cardLabel: "Click карта рақами", copyCard: "Нусхалаш",
      cardCopied: "Click карта рақами нусхаланди", cardCopyFailed: "Карта рақамини нусхалаб бўлмади",
      openMap: "Google Maps’да очиш", noSavedAddresses: "Сақланган манзиллар йўқ",
      profileRequired: "Исм ва телефон рақамингизни бир марта киритинг.", profileSaveFailed: "Профил сақланмади.",
      mapPinAddress: "Харитадаги манзил",
    },
    "Русский": {
      savedAddressChoose: "Выберите сохранённый адрес", houseNumber: "Номер дома или квартиры",
      locationRequired: "Выберите сохранённый адрес или отправьте геопозицию.",
      invoiceLabel: "Номер счёта Click", copyInvoice: "Копировать",
      invoiceCopied: "Номер Click скопирован", invoiceCopyFailed: "Не удалось скопировать номер",
      cardLabel: "Номер карты Click", copyCard: "Копировать",
      cardCopied: "Номер карты Click скопирован", cardCopyFailed: "Не удалось скопировать номер карты",
      openMap: "Открыть в Google Maps", noSavedAddresses: "Сохранённых адресов нет",
      profileRequired: "Один раз укажите имя и номер телефона.", profileSaveFailed: "Не удалось сохранить профиль.",
      mapPinAddress: "Адрес на карте",
    },
    English: {
      savedAddressChoose: "Choose a saved address", houseNumber: "House or apartment number",
      locationRequired: "Choose a saved address or share your location.",
      invoiceLabel: "Click invoice number", copyInvoice: "Copy",
      invoiceCopied: "Click number copied", invoiceCopyFailed: "Could not copy the number",
      cardLabel: "Click card number", copyCard: "Copy",
      cardCopied: "Click card number copied", cardCopyFailed: "Could not copy the card number",
      openMap: "Open in Google Maps", noSavedAddresses: "No saved addresses",
      profileRequired: "Enter your name and phone number once.", profileSaveFailed: "Could not save your profile.",
      mapPinAddress: "Map location",
    },
  };
  const tr = (key, fallback) => UI_COPY[state.lang]?.[key] || (I18N[state.lang] || I18N["O'zbekcha"])[key] || fallback;

  const applyTranslations = () => {
    const t = I18N[state.lang] || I18N["O'zbekcha"];
    const set = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
    document.documentElement.lang = state.lang === "Русский" ? "ru" : state.lang === "English" ? "en" : state.lang === "Кириллча" ? "uz-Cyrl" : "uz";
    const languageSelect = document.getElementById("header-language");
    if (languageSelect) languageSelect.value = state.lang;
    const themeToggle = document.getElementById("header-theme-toggle");
    if (themeToggle) {
      const label = state.theme === "dark"
        ? { "O'zbekcha": "Kun rejimini yoqish", "Кириллча": "Кун режимини ёқиш", Русский: "Включить дневную тему", English: "Switch to light theme" }
        : { "O'zbekcha": "Tun rejimini yoqish", "Кириллча": "Тун режимини ёқиш", Русский: "Включить ночную тему", English: "Switch to dark theme" };
      themeToggle.setAttribute("aria-label", label[state.lang] || label["O'zbekcha"]);
      themeToggle.title = label[state.lang] || label["O'zbekcha"];
    }
    set("btn-splash-start", t.start);
    set("btn-telegram-login", t.telegramLogin);
    const search = document.getElementById("home-search");
    if (search) search.placeholder = t.search;
    const loginTitle = document.querySelector("#screen-login .screen-heading-lg");
    if (loginTitle) loginTitle.textContent = t.welcome;
    const loginHint = document.querySelector("#screen-login .screen-subtext");
    if (loginHint) loginHint.textContent = t.loginHint;
    const loginName = document.getElementById("login-name");
    if (loginName) loginName.placeholder = t.name;
    const houseNumber = document.getElementById("order-house-number");
    if (houseNumber) houseNumber.placeholder = checkoutCopy().house;
    const addressInput = document.getElementById("order-address-details");
    if (addressInput) addressInput.placeholder = checkoutCopy().address;
    const savedAddressOption = document.querySelector("#saved-address-select option:first-child");
    if (savedAddressOption) savedAddressOption.textContent = tr("savedAddressChoose", "Saqlangan manzilni tanlang");
    const loginSubmit = document.querySelector("#login-form button[type='submit']");
    if (loginSubmit) loginSubmit.textContent = t.continue;
    const pop = document.getElementById("home-popular-title");
    if (pop) pop.textContent = t.popular;
    const banner = document.querySelector(".hero-banner");
    if (banner) {
      banner.querySelector(".hero-banner-title").textContent = ({
        "O'zbekcha": "Attarlar nabori", "Кириллча": "Аттарлар набори", Русский: "Набор ароматов", English: "Perfume set",
      })[state.lang];
      banner.querySelector(".hero-banner-sub").textContent = ({
        "O'zbekcha": "O'zingiz yoqtirgan iforlarni tanlang", "Кириллча": "Ўзингиз ёқтирган ифорларни танланг", Русский: "Выберите любимые ароматы", English: "Choose the fragrances you love",
      })[state.lang];
      banner.querySelector(".hero-bundle-summary").textContent = ({
        "O'zbekcha": "5 ta 10 ml + 6-chisi bepul", "Кириллча": "5 та 10 мл + 6-чиси бепул", Русский: "5 ароматов по 10 мл + 6-й бесплатно", English: "5 × 10 ml + the 6th is free",
      })[state.lang];
      set("btn-open-nabor", t.bannerAction.replace(" →", ""));
      set("hero-catalog-cta", ({ "O'zbekcha": "Katalogni ko'rish", "Кириллча": "Каталогни кўриш", Русский: "Открыть каталог", English: "Browse catalog" })[state.lang]);
    }
    set("btn-see-all-popular", t.all);
    const categoryLabels = [t.allCategory, t.men, t.women];
    document.querySelectorAll("#home-category-chips .chip").forEach((el, index) => { if (categoryLabels[index]) el.textContent = categoryLabels[index]; });
    const headers = {
      "screen-catalog": t.catalog, "screen-favorites": t.favs, "screen-cart": t.cart,
      "screen-checkout": t.order, "screen-profile": t.profile,
    };
    Object.entries(headers).forEach(([screen, label]) => {
      const heading = document.querySelector(`#${screen} .sub-header-title`);
      if (heading) heading.textContent = label;
    });
    const selectorLabel = document.querySelector("#screen-product .selector-label");
    if (selectorLabel) selectorLabel.textContent = t.size;
    const priceLabel = document.querySelector("#screen-product .price-label");
    if (priceLabel) priceLabel.textContent = t.price;
    set("btn-add-to-cart", t.addCart);
    set("btn-go-checkout", checkoutCopy().startOrder);
    set("btn-submit-order", state.pendingClickPayment
      ? (state.pendingClickPayment.submitted ? paymentCopy().submitted : paymentCopy().confirm)
      : state.paymentMethod === "click" ? paymentCopy().markPaid : checkoutCopy().confirm);
    set("checkout-sticky-label", t.total);
    set("checkout-customer-title", checkoutCopy().customer);
    set("checkout-delivery-title", checkoutCopy().delivery);
    set("checkout-address-label", checkoutCopy().address);
    set("checkout-house-label", checkoutCopy().house);
    set("checkout-note-label", checkoutCopy().note);
    set("checkout-payment-title", checkoutCopy().payment);
    set("payment-label-receipt", checkoutCopy().receipt);
    set("payment-label-telegram", checkoutCopy().telegram);
    set("payment-label-click", checkoutCopy().click);
    set("checkout-success-title", checkoutCopy().successTitle);
    set("checkout-success-message", checkoutCopy().successMessage);
    set("checkout-order-reference-label", checkoutCopy().orderNumber);
    set("btn-checkout-home", checkoutCopy().home);
    set("click-invoice-label", tr("invoiceLabel", "Click invoice raqami"));
    set("btn-copy-click-invoice", tr("copyInvoice", "Nusxalash"));
    set("click-card-label", tr("cardLabel", "Click karta raqami"));
    set("btn-copy-click-card", tr("copyCard", "Nusxalash"));
    set("btn-delivery-location", checkoutCopy().locationAction);
    const checkoutStatus = document.getElementById("checkout-address-status");
    const note = document.getElementById("order-note");
    if (note) note.placeholder = checkoutCopy().note;
    const aiInput = document.getElementById("ai-input");
    if (aiInput) aiInput.placeholder = t.aiPlaceholder;
    const aiGreeting = document.querySelector("#ai-messages .ai-msg.bot");
    if (aiGreeting) aiGreeting.textContent = t.aiGreeting;
    const aiSend = document.querySelector("#ai-form button[type='submit']");
    if (aiSend) aiSend.textContent = t.send;
    const naborTitle = document.querySelector("#modal-nabor .modal-head h2");
    if (naborTitle) naborTitle.textContent = t.naborModal;
    const naborAdd = document.getElementById("btn-nabor-add");
    if (naborAdd) naborAdd.textContent = t.naborAdd;
    const adminName = document.getElementById("admin-prod-name");
    if (adminName) adminName.placeholder = t.adminProductName;
    const adminCategory = document.getElementById("admin-prod-category");
    if (adminCategory) {
      adminCategory.setAttribute("aria-label", t.category);
      adminCategory.options[0].textContent = t.allCategory;
      adminCategory.options[1].textContent = t.men;
      adminCategory.options[2].textContent = t.women;
    }
    const fileLabel = document.getElementById("admin-file-label");
    if (fileLabel && !document.getElementById("admin-prod-file")?.files?.length) fileLabel.textContent = t.chooseImage;
    const deleteImage = document.getElementById("btn-admin-del-img");
    if (deleteImage) deleteImage.textContent = t.delete;
    const adminDescription = document.getElementById("admin-prod-desc");
    if (adminDescription) adminDescription.placeholder = t.adminDescription;
    const adminVolumeLabel = document.querySelector(".admin-volumes .selector-label");
    if (adminVolumeLabel) adminVolumeLabel.textContent = t.adminVolumes;
    document.querySelectorAll(".adm-vol-price").forEach((input) => { input.placeholder = t.price; });
    const adminSave = document.querySelector("#admin-product-form button[type='submit']");
    if (adminSave) adminSave.textContent = t.save;
    const cartSummaryLabel = document.querySelector("#cart-summary-bar .cart-total-row span");
    if (cartSummaryLabel) cartSummaryLabel.textContent = t.total;
    const checkoutTotalLabel = document.querySelector("#checkout-total-price")?.parentElement;
    if (checkoutTotalLabel) checkoutTotalLabel.firstChild.textContent = `${t.total}: `;
    const profileEdit = document.querySelector("#profile-edit-trigger > span:last-child");
    if (profileEdit) profileEdit.textContent = t.edit;
    const profileLabels = [t.orders, t.addresses, `Til: ${state.lang}`];
    ["menu-my-orders", "menu-my-addresses", "menu-language"].forEach((id, index) => {
      const label = document.querySelector(`#${id} span`);
      if (label) label.textContent = profileLabels[index];
    });
    const themeLabels = {
      "O'zbekcha": ["Kun", "Tun", "Avto"], "Кириллча": ["Кун", "Тун", "Авто"], Русский: ["День", "Ночь", "Авто"], English: ["Day", "Night", "Auto"],
    }[state.lang];
    document.querySelectorAll("[data-theme-mode]").forEach((button, index) => { button.textContent = themeLabels[index]; });
    set("theme-setting-title", t.theme);
    set("btn-continue-shopping", ({ "O'zbekcha": "Yana atir tanlash", "Кириллча": "Яна атир танлаш", Русский: "Выбрать ещё аромат", English: "Continue browsing" })[state.lang]);
    set("btn-clear-cart", ({ "O'zbekcha": "Savatni tozalash", "Кириллча": "Саватни тозалаш", Русский: "Очистить корзину", English: "Clear cart" })[state.lang]);
    set("btn-product-order", ({ "O'zbekcha": "Buyurtma berish", "Кириллча": "Буюртма бериш", Русский: "Заказать", English: "Order now" })[state.lang]);
    const adminLabel = document.querySelector("#menu-admin-panel span");
    if (adminLabel) adminLabel.textContent = t.admin;
    const seasonSettingLabel = document.getElementById("admin-season-label");
    if (seasonSettingLabel) seasonSettingLabel.textContent = t.season;
    document.querySelectorAll("#admin-season-select option").forEach((option) => {
      option.textContent = seasonLabel(option.value);
    });
    document.querySelectorAll("#admin-product-season-tags input").forEach((input) => {
      input.parentElement.lastChild.textContent = seasonLabel(input.value);
    });
    const helpLabel = document.querySelector(".profile-menu a span");
    if (helpLabel) helpLabel.textContent = t.help;
    const navLabels = [t.navHome, t.navCat, t.navFav, t.navCart, t.navProf];
    document.querySelectorAll(".bottom-nav .nav-item > span:last-child").forEach((el, i) => {
      if (navLabels[i]) el.textContent = navLabels[i];
    });
  };

  const setLanguage = (language) => {
    if (!I18N[language]) return;
    state.lang = language;
    localStorage.setItem("ma_lang", state.lang);
    applyTranslations();
    renderHome();
    renderCatalog();
    renderFavorites();
    renderCart();
    renderCheckout();
    renderProfile();
    if (state.selectedProduct) updateDetailUI();
    renderSeasonParticles();
  };

  document.getElementById("header-language")?.addEventListener("change", (event) => setLanguage(event.target.value));

  document.getElementById("menu-language")?.addEventListener("click", () => {
    const langs = ["O'zbekcha", "Кириллча", "Русский", "English"];
    setLanguage(langs[(langs.indexOf(state.lang) + 1) % langs.length]);
    showToast(`${tr("language", "Til")}: ${state.lang}`);
  });

  document.getElementById("btn-open-advisor")?.addEventListener("click", () => openModal("modal-advisor"));
  document.getElementById("advisor-form")?.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const gender = document.getElementById("advisor-gender").value;
    const occasion = document.getElementById("advisor-occasion").value;
    const occasionKeywords = {
      wedding: ["to'y", "to‘yi", "wedding", "свадеб", "тўй"],
      visiting: ["mehmon", "visiting", "tashrif", "гост", "меҳмон"],
      work: ["ish", "work", "office", "офис", "работ", "ишхона"],
      daily: ["kundalik", "daily", "everyday", "повседнев", "ежеднев", "кундалик"],
      gift: ["sovg", "gift", "подар", "туҳфа"],
      light: ["light", "yengil", "fresh", "свеж", "енгил"],
    };
    const eligible = state.products.filter((p) => {
      const category = p.category || "all";
      return category === "all" || category === "unisex" || category === gender;
    }).filter((p) => {
      if (occasion === "light") return p.lightAttar;
      const description = String(p.description || "").toLocaleLowerCase();
      return (occasionKeywords[occasion] || []).some((word) => description.includes(word));
    });
    const result = eligible.slice(0, 5);
    const box = document.getElementById("advisor-result");
    box.innerHTML = result.length
      ? result.map((p) => `<button type="button" class="list-card advisor-product" data-advisor-product="${escapeHTML(p.id)}"><div class="list-card-body"><h4 class="list-card-title">${escapeHTML(p.name)}</h4><p class="list-card-meta">${escapeHTML(p.description || "")}</p></div></button>`).join("")
      : `<p class="empty-state">Katalog tavsiflarida mos atir topilmadi.</p>`;
    box.querySelectorAll("[data-advisor-product]").forEach((button) => {
      button.addEventListener("click", () => {
        const product = state.products.find((item) => item.id === button.dataset.advisorProduct);
        if (product) {
          closeModal("modal-advisor");
          openProductDetail(product);
        }
      });
    });
  });

  document.getElementById("menu-my-orders")?.addEventListener("click", () => {
    document.getElementById("modal-info-title").textContent = tr("orders", "Buyurtmalarim");
    const body = document.getElementById("modal-info-body");
    if (state.orders.length === 0) {
      body.innerHTML = `<p class="empty-state">${tr("ordersEmpty", "Hozircha buyurtmalar yo'q")}</p>`;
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
    document.getElementById("modal-info-title").textContent = tr("addressesTitle", "Manzillarim");
    const addresses = state.savedAddresses;
    document.getElementById("modal-info-body").innerHTML = addresses.length
      ? addresses.map((address) => `<a class="list-card saved-address-card" href="${mapsDirectionUrl(address)}" target="_blank" rel="noopener noreferrer"><div class="list-card-body"><h4 class="list-card-title">${escapeHTML(readableAddress(address))}</h4><p class="list-card-meta">${tr("openMap", "Google Maps’da ochish")}</p></div></a>`).join("")
      : `<p class="empty-state">${tr("noSavedAddresses", "Saqlangan manzillar yo‘q")}</p>`;
    openModal("modal-info");
  });

  document.getElementById("profile-edit-trigger")?.addEventListener("click", () => {
    document.getElementById("modal-info-title").textContent = tr("editProfile", "Profilni tahrirlash");
    const body = document.getElementById("modal-info-body");
    body.innerHTML = `
      <form id="profile-edit-form" class="admin-form">
        <input type="text" id="prof-edit-name" class="pill-input" placeholder="${tr("name", "Ismingiz")}" value="${escapeHTML(state.user.name || "")}" required>
        <input type="tel" id="prof-edit-phone" class="pill-input" placeholder="+998 __ ___ __ __" value="${escapeHTML(state.user.phone || "")}">
        <button type="submit" class="btn-gold-pill full-width">${tr("save", "Saqlash")}</button>
      </form>
    `;
    openModal("modal-info");
    document.getElementById("profile-edit-form")?.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      state.user = {
        name: document.getElementById("prof-edit-name").value.trim() || "Mehmon",
        phone: document.getElementById("prof-edit-phone").value.trim(),
      };
      if (tg?.initData) {
        try {
          const response = await fetch("/api/profile", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": tg.initData },
            body: JSON.stringify(state.user),
          });
          const result = await response.json().catch(() => ({}));
          if (!response.ok || !result.ok) throw new Error(result.error || tr("profileSaveFailed", "Profil saqlanmadi."));
        } catch (error) {
          showToast(error.message || tr("profileSaveFailed", "Profil saqlanmadi."));
          return;
        }
      }
      localStorage.setItem("ma_user", JSON.stringify(state.user));
      renderProfile();
      closeModal("modal-info");
      showToast(tr("profileSaved", "Profil saqlandi"));
    });
  });

  document.getElementById("menu-admin-panel")?.addEventListener("click", () => {
    if (!state.isAdmin) {
      showToast(tr("adminsOnly", "Faqat adminlar uchun!"));
      return;
    }
    openAdminModal(null);
  });

  const availableProducts = [];
  const setHeroImagePool = (products) => {
    availableProducts.splice(0, availableProducts.length, ...products.filter((product) => product.is_available !== false));
  };
  const loadAdminAnalytics = async () => fetch("/api/admin/analytics", { headers: { "X-Telegram-Init-Data": tg?.initData || "" } });
  const loadAdminUsers = async () => fetch("/api/admin/users", { headers: { "X-Telegram-Init-Data": tg?.initData || "" } });
  const sendViewReport = () => fetch("/api/admin/send-view-report", { method: "POST", headers: { "X-Telegram-Init-Data": tg?.initData || "" } });

  const loadBackendProducts = async () => {
    try {
      const res = await fetch("/api/products", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const items = Array.isArray(data) ? data : data.products;
      if (!Array.isArray(items) || items.length === 0) return;

      setHeroImagePool(items);
      const mapped = items.map((p, i) => ({
        id: p.id || `prod-${i}`,
        name: p.name || p.title || "Atir",
        description: p.description || p.notes || "Extra Original Parfum.",
        category: p.gender || p.category || "all",
        lightAttar: Boolean(p.light_attar),
        type: "dekant",
        prices: p.prices && typeof p.prices === "object" ? p.prices : { 10: Number(p.price10ml || p.price || 120000), 20: Number(p.price10ml || p.price || 120000) * 2, 30: Number(p.price10ml || p.price || 120000) * 3, 50: Number(p.price10ml || p.price || 120000) * 4.5, 100: Number(p.price10ml || p.price || 120000) * 8 },
        image: p.image && (p.image.startsWith("/assets/") || p.image.startsWith("/api/")) ? p.image : "/assets/products/14.webp",
        is_available: p.is_available !== false,
        outOfStock: p.is_available === false || Boolean(p.out_of_stock || p.outOfStock),
        season_tags: Array.isArray(p.season_tags) ? p.season_tags : [],
      }));

      state.products = mapped;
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
      const previousSeason = state.seasonMode;
      if (SEASON_KEYS.includes(data.season)) {
        state.seasonMode = data.season;
      }
      state.clickPaymentEnabled = data.click_payment_enabled === true;
      state.telegramPaymentEnabled = data.telegram_payment_enabled === true;
      state.isAdmin = Boolean(data.isAdmin || data.is_admin);
      if (tg?.initData && data.profile?.name && data.profile?.phone) {
        state.user = { name: data.profile.name, phone: data.profile.phone };
        localStorage.setItem("ma_user", JSON.stringify(state.user));
      }
      const adminBtn = document.getElementById("menu-admin-panel");
      const seasonSetting = document.getElementById("admin-season-setting");
      const seasonSelect = document.getElementById("admin-season-select");
      if (adminBtn) adminBtn.hidden = !state.isAdmin;
      if (seasonSetting) seasonSetting.hidden = !state.isAdmin;
      if (seasonSelect) seasonSelect.value = state.seasonMode;
      if (state.isAdmin) {
        if (data.theme === "light" || data.theme === "dark") applyTheme(data.theme);
      }
      if (previousSeason !== state.seasonMode) renderSeasonParticles();
      if (state.currentScreen === "screen-checkout") renderCheckout();
      renderHome();
      renderCatalog();
      return data;
    } catch {
      state.isAdmin = false;
      return null;
    }
  };

  const initialize = async () => {
    setThemeMode(state.themeMode);
    applyTranslations();
    saveCart();
    renderHome();
    renderCatalog();
    renderSeasonParticles();
    loadBackendProducts();
    const config = await checkAdminAccess();
    setHeroImagePool(availableProducts);
    await loadSavedAddresses();

    const tgUser = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;
    if (tgUser && !state.user.name) {
      state.user.name = [tgUser.first_name, tgUser.last_name].filter(Boolean).join(" ");
    }
    if (tgUser && config?.profile?.phone) {
      navigate("screen-home");
    } else if (tgUser) {
      const loginName = document.getElementById("login-name");
      if (loginName && !loginName.value) loginName.value = state.user.name || "";
      navigate("screen-login");
    } else if (state.user.name && state.user.phone) {
      navigate("screen-home");
    } else {
      navigate("screen-login");
    }
  };

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const productId = entry.target.getAttribute("data-product-id") || "";
        if (productId) fetch("/api/product-views", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ product_id: productId }) }).catch(() => {});
        observer.unobserve(entry.target);
      });
    });
  }

  initialize();
  window.setInterval(() => {
    if (!document.hidden) checkAdminAccess();
  }, 60000);
})();
