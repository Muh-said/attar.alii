import asyncio
import html
import uuid
from collections.abc import Mapping
from dataclasses import replace
from pathlib import Path
from typing import Any, cast

from aiogram import Bot, F, Router
from aiogram.filters import Command, StateFilter
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import (
    CallbackQuery,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    Message,
    ReplyKeyboardMarkup,
    ReplyKeyboardRemove,
)

from bot.catalog import PRODUCTS
from bot.business_hours import closed_message
from bot.google_sheets import record_order_sales, sync_order_reports
from bot.keyboards import main_menu_keyboard
from bot.notifications import notify_admin
from bot.order_store import (
    get_customer_by_telegram,
    add_saved_address,
    get_saved_address,
    get_products,
    is_admin,
    is_courier,
    is_loyalty_reward_order,
    list_saved_addresses,
    save_order,
)
from bot.orders import InvalidOrder, build_order, format_delivery_address, format_price
from bot.geocoding import reverse_geocode
from bot.telegram_payments import payment_config, send_order_invoice

router = Router()
_carts: dict[int, dict[str, int]] = {}
_shop_gender: dict[int, str] = {}


def set_cart(telegram_id: int, cart: dict[str, int]) -> None:
    _carts[telegram_id] = cart


def normalize_order_phone(phone: str) -> str:
    digits = "".join(character for character in phone if character.isdigit())
    if len(digits) == 9:
        digits = "998" + digits
    if not 9 <= len(digits) <= 15:
        raise ValueError("Telefon raqamni 9 dan 15 tagacha raqam bilan kiriting.")
    return "+" + digits


class CheckoutState(StatesGroup):
    name = State()
    phone = State()
    phone_confirm = State()
    fulfillment = State()
    address = State()
    address_text = State()
    house_number = State()
    note = State()
    payment = State()


@router.message(StateFilter(None), Command("menu"))
@router.message(StateFilter(None), F.text == "🛒 Botda buyurtma")
@router.message(StateFilter(None), F.text == "🛒 Заказать в боте")
async def open_product_menu(message: Message, database_path: Path) -> None:
    customer = message.from_user
    if customer is None:
        return
    profile = get_customer_by_telegram(database_path, customer.id)
    language = str(profile.get("language", "uz")) if profile else "uz"
    products = get_products(database_path)
    cart = _valid_cart(_carts.get(customer.id, {}), products)
    _carts[customer.id] = cart
    gender = _shop_gender.setdefault(customer.id, "all")
    await message.answer(
        "Выберите категорию и аромат. Цены указаны в сумах." if language == "ru" else "Atir turini tanlang, so'ng hajmni belgilang. Narxlar so'mda.",
        reply_markup=product_menu_keyboard(cart, products, language=language, gender=gender),
    )


def product_menu_keyboard(
    cart: dict[str, int],
    products: dict[str, dict[str, Any]] | None = None,
    page: int = 0,
    language: str = "uz",
    gender: str = "all",
) -> InlineKeyboardMarkup:
    catalog = products if products is not None else PRODUCTS
    entries = [
        (product_id, product) for product_id, product in catalog.items()
        if gender == "all" or product.get("gender") == gender
    ]
    start = max(page, 0) * 10
    russian = language == "ru"
    rows: list[list[Any]] = [
        [InlineKeyboardButton(text=("✅ " if gender == "all" else "") + ("Все" if russian else "Barchasi"), callback_data="shop:gender:all"),
         InlineKeyboardButton(text=("✅ " if gender == "men" else "") + ("Мужские" if russian else "Erkaklar"), callback_data="shop:gender:men")],
        [InlineKeyboardButton(text=("✅ " if gender == "women" else "") + ("Женские" if russian else "Ayollar"), callback_data="shop:gender:women"),
         InlineKeyboardButton(text=("✅ " if gender == "unisex" else "") + ("Унисекс" if russian else "Uniseks"), callback_data="shop:gender:unisex")],
    ]
    for product_id, product in entries[start:start + 10]:
        selected_count = sum(quantity for key, quantity in cart.items() if key.rsplit(":", 1)[0] == product_id)
        rows.append([InlineKeyboardButton(
            text=f"{product['name']}" + (f" ({selected_count})" if selected_count else ""),
            callback_data=f"shop:product:{product_id}",
        )])
    navigation: list[InlineKeyboardButton] = []
    if page > 0:
        navigation.append(InlineKeyboardButton(text="⬅️", callback_data=f"shop:products:page:{gender}:{page - 1}"))
    if start + 10 < len(entries):
        navigation.append(InlineKeyboardButton(text="➡️", callback_data=f"shop:products:page:{gender}:{page + 1}"))
    if navigation:
        rows.append(navigation)
    rows.append(
        [
            InlineKeyboardButton(
                text=f"🛒 Корзина ({sum(cart.values())})" if language == "ru" else f"🛒 Savat ({sum(cart.values())} ta)",
                callback_data="shop:cart",
            )
        ]
    )
    return InlineKeyboardMarkup(inline_keyboard=rows)


def _valid_cart(cart: dict[str, int], products: dict[str, dict[str, Any]]) -> dict[str, int]:
    valid: dict[str, int] = {}
    for key, quantity in cart.items():
        if ":" not in key:
            continue
        product_id, size = key.rsplit(":", 1)
        product = products.get(product_id)
        if product is not None and size in _product_prices(product):
            valid[key] = quantity
    return valid


def _product_prices(product: Mapping[str, Any]) -> dict[str, int]:
    raw_prices = product.get("prices")
    if isinstance(raw_prices, dict):
        decoded_prices = cast(dict[str, object], raw_prices)
        return {
            str(size): price for size, price in decoded_prices.items()
            if str(size) in {"10", "20", "30", "50", "100"}
            and isinstance(price, int) and not isinstance(price, bool) and price > 0
        }
    price = product.get("price")
    return {"10": price} if isinstance(price, int) and not isinstance(price, bool) and price > 0 else {}


def cart_message_text(
    cart: dict[str, int], products: dict[str, dict[str, Any]] | None = None,
    language: str = "uz",
) -> str:
    if not cart:
        return "Корзина пока пуста. Выберите товары в меню." if language == "ru" else "Savat hozircha bo'sh. Menyudan mahsulot tanlang."

    catalog = products if products is not None else PRODUCTS
    lines: list[str] = []
    total = 0
    for variant, quantity in cart.items():
        product_id, size = variant.rsplit(":", 1)
        product = catalog.get(product_id)
        if product is None:
            continue
        unit_price = _product_prices(product).get(size, 0)
        line_total = unit_price * quantity
        total += line_total
        lines.append(f"• {html.escape(str(product['name']), quote=False)} · {size} ml × {quantity} — {format_price(line_total)} so'm")
    title = "🛒 <b>Ваша корзина</b>" if language == "ru" else "🛒 <b>Savatingiz</b>"
    total_label = "Итого" if language == "ru" else "Jami"
    return title + "\n\n" + "\n".join(lines) + f"\n\n<b>{total_label}: {format_price(total)} so'm</b>"


def cart_keyboard(
    cart: dict[str, int], products: dict[str, dict[str, Any]] | None = None,
    language: str = "uz",
) -> InlineKeyboardMarkup:
    catalog = products if products is not None else PRODUCTS
    rows: list[list[Any]] = []
    for variant in cart:
        product_id, size = variant.rsplit(":", 1)
        product = catalog.get(product_id)
        if product is None:
            continue
        name = f"{product['name']} {size} ml"
        rows.append(
            [
                InlineKeyboardButton(
                    text=f"− {name}", callback_data=f"shop:dec:{variant}"
                ),
                InlineKeyboardButton(
                    text=f"+ {name}", callback_data=f"shop:inc:{variant}"
                ),
            ]
        )
    rows.append(
        [
            InlineKeyboardButton(text="⬅️ Меню" if language == "ru" else "⬅️ Menyu", callback_data="shop:menu"),
            InlineKeyboardButton(text="✅ Оформить заказ" if language == "ru" else "✅ Buyurtma berish", callback_data="shop:checkout"),
        ]
    )
    return InlineKeyboardMarkup(inline_keyboard=rows)


@router.message(Command("cancel"), StateFilter("*"))
async def cancel_checkout(
    message: Message, state: FSMContext, webapp_url: str, database_path: Path
) -> None:
    await state.clear()
    await message.answer(
        "Buyurtma bekor qilindi.",
        reply_markup=main_menu_keyboard(
            webapp_url, is_admin=is_admin(database_path, message.from_user.id)
        ) if message.from_user else main_menu_keyboard(webapp_url),
    )


@router.callback_query(F.data == "shop:menu")
async def show_product_menu(callback: CallbackQuery, database_path: Path) -> None:
    await callback.answer()
    if isinstance(callback.message, Message):
        profile = get_customer_by_telegram(database_path, callback.from_user.id)
        language = str(profile.get("language", "uz")) if profile else "uz"
        products = get_products(database_path)
        cart = _valid_cart(_carts.get(callback.from_user.id, {}), products)
        _carts[callback.from_user.id] = cart
        gender = _shop_gender.setdefault(callback.from_user.id, "all")
        await callback.message.edit_text(
            "<b>Выберите аромат</b>\nСначала категория, затем объём." if language == "ru" else "<b>Atirni tanlang</b>\nAvval turini, keyin hajmini belgilang.",
            reply_markup=product_menu_keyboard(cart, products, language=language, gender=gender),
            parse_mode="HTML",
        )


@router.callback_query(F.data.startswith("shop:gender:"))
async def choose_shop_gender(callback: CallbackQuery, database_path: Path) -> None:
    gender = (callback.data or "").rsplit(":", 1)[-1]
    if gender not in {"all", "men", "women", "unisex"}:
        await callback.answer("Kategoriya topilmadi.", show_alert=True)
        return
    _shop_gender[callback.from_user.id] = gender
    profile = get_customer_by_telegram(database_path, callback.from_user.id)
    language = str(profile.get("language", "uz")) if profile else "uz"
    await callback.answer()
    if isinstance(callback.message, Message):
        await callback.message.edit_reply_markup(reply_markup=product_menu_keyboard(
            _carts.get(callback.from_user.id, {}), get_products(database_path), language=language, gender=gender,
        ))


@router.callback_query(F.data.regexp(r"^shop:products:page:(all|men|women|unisex):\d+$"))
async def show_product_menu_page(callback: CallbackQuery, database_path: Path) -> None:
    if callback.data is None:
        await callback.answer()
        return
    _, _, _, gender, page_value = callback.data.split(":")
    page = int(page_value)
    _shop_gender[callback.from_user.id] = gender
    await callback.answer()
    if isinstance(callback.message, Message):
        profile = get_customer_by_telegram(database_path, callback.from_user.id)
        language = str(profile.get("language", "uz")) if profile else "uz"
        await callback.message.edit_reply_markup(
            reply_markup=product_menu_keyboard(
                _carts.get(callback.from_user.id, {}), get_products(database_path), page, language, gender
            )
        )


@router.callback_query(F.data.startswith("shop:product:"))
async def show_product_sizes(callback: CallbackQuery, database_path: Path) -> None:
    if callback.data is None:
        await callback.answer()
        return
    product_id = callback.data.removeprefix("shop:product:")
    products = get_products(database_path)
    product = products.get(product_id)
    if product is None:
        await callback.answer("Mahsulot topilmadi.", show_alert=True)
        return
    sizes = _product_prices(product)
    rows = [[InlineKeyboardButton(
        text=f"{size} ml · {format_price(int(price))} so'm",
        callback_data=f"shop:size:{product_id}:{size}",
    )] for size, price in sorted(sizes.items(), key=lambda item: int(item[0]))]
    rows.append([InlineKeyboardButton(text="⬅️ Atirlar", callback_data=f"shop:gender:{_shop_gender.get(callback.from_user.id, 'all')}")])
    await callback.answer()
    if isinstance(callback.message, Message):
        await callback.message.edit_text(
            f"<b>{html.escape(str(product['name']))}</b>\nHajmni tanlang:",
            reply_markup=InlineKeyboardMarkup(inline_keyboard=rows), parse_mode="HTML",
        )


@router.callback_query(F.data.startswith("shop:size:"))
async def add_product_size(callback: CallbackQuery, database_path: Path) -> None:
    if callback.data is None:
        await callback.answer()
        return
    product_id, size = callback.data.removeprefix("shop:size:").rsplit(":", 1)
    products = get_products(database_path)
    product = products.get(product_id)
    if product is None or size not in _product_prices(product):
        await callback.answer("Hajm topilmadi.", show_alert=True)
        return
    cart = _carts.setdefault(callback.from_user.id, {})
    cart = _valid_cart(cart, products)
    _carts[callback.from_user.id] = cart
    variant = f"{product_id}:{size}"
    if cart.get(variant, 0) >= 20:
        await callback.answer("Bir mahsulotdan 20 tagacha buyurtma berish mumkin.", show_alert=True)
        return
    cart[variant] = cart.get(variant, 0) + 1
    profile = get_customer_by_telegram(database_path, callback.from_user.id)
    language = str(profile.get("language", "uz")) if profile else "uz"
    await callback.answer("Добавлено в корзину." if language == "ru" else "Savatga qo'shildi.")
    if isinstance(callback.message, Message):
        await callback.message.edit_text(
            "🛒 Savatga qo'shildi. Yana hajm tanlang yoki atirlar ro'yxatiga qayting.",
            reply_markup=InlineKeyboardMarkup(inline_keyboard=[
                [InlineKeyboardButton(text="🛒 Savat", callback_data="shop:cart")],
                [InlineKeyboardButton(text="⬅️ Atirlar", callback_data=f"shop:gender:{_shop_gender.get(callback.from_user.id, 'all')}")],
            ]),
        )


@router.callback_query(F.data == "shop:cart")
async def show_cart(callback: CallbackQuery, database_path: Path) -> None:
    await callback.answer()
    if isinstance(callback.message, Message):
        cart = _carts.get(callback.from_user.id, {})
        products = get_products(database_path)
        profile = get_customer_by_telegram(database_path, callback.from_user.id)
        language = str(profile.get("language", "uz")) if profile else "uz"
        cart = _valid_cart(cart, products)
        _carts[callback.from_user.id] = cart
        await callback.message.edit_text(
            cart_message_text(cart, products, language), reply_markup=cart_keyboard(cart, products, language), parse_mode="HTML"
        )


@router.callback_query(F.data.startswith(("shop:inc:", "shop:dec:")))
async def change_cart_quantity(callback: CallbackQuery, database_path: Path) -> None:
    if callback.data is None:
        await callback.answer()
        return
    _, action, variant = callback.data.split(":", 2)
    product_id, size = variant.rsplit(":", 1)
    cart = _carts.get(callback.from_user.id, {})
    products = get_products(database_path)
    profile = get_customer_by_telegram(database_path, callback.from_user.id)
    language = str(profile.get("language", "uz")) if profile else "uz"
    cart = _valid_cart(cart, products)
    _carts[callback.from_user.id] = cart
    if product_id not in products or variant not in cart or size not in _product_prices(products[product_id]):
        cart.pop(variant, None)
        await callback.answer("Savat yangilandi.")
        return

    if action == "inc" and cart[variant] < 20:
        cart[variant] += 1
    elif action == "dec":
        cart[variant] -= 1
        if cart[variant] == 0:
            del cart[variant]
    await callback.answer()
    if isinstance(callback.message, Message):
        await callback.message.edit_text(
            cart_message_text(cart, products, language), reply_markup=cart_keyboard(cart, products, language), parse_mode="HTML"
        )


@router.callback_query(F.data == "shop:checkout")
async def begin_checkout(
    callback: CallbackQuery, state: FSMContext, database_path: Path
) -> None:
    cart = _carts.get(callback.from_user.id, {})
    if not cart:
        await callback.answer("Avval menyudan mahsulot tanlang.", show_alert=True)
        return
    unavailable_message = closed_message()
    if unavailable_message:
        await callback.answer(unavailable_message, show_alert=True)
        return

    profile = get_customer_by_telegram(database_path, callback.from_user.id)
    if profile is None or not profile["name"]:
        await callback.answer("Avval /start orqali ro'yxatdan o'ting.", show_alert=True)
        return

    await callback.answer()
    await state.update_data(
        name=profile["name"],
        phone=profile["phone"],
        language=profile.get("language", "uz"),
        user_id=profile["id"],
        idempotency_key=uuid.uuid4().hex,
    )
    await state.set_state(CheckoutState.fulfillment)
    if isinstance(callback.message, Message):
        russian = profile.get("language") == "ru"
        await callback.message.answer(
            "Как хотите получить заказ: самовывоз или доставка?" if profile.get("language") == "ru" else "Buyurtmani qanday olasiz?",
            reply_markup=ReplyKeyboardMarkup(
                keyboard=[[KeyboardButton(text="Самовывоз" if russian else "Olib ketaman"), KeyboardButton(text="Доставка" if russian else "Yetkazib berish")]],
                resize_keyboard=True,
                one_time_keyboard=True,
            ),
        )


@router.message(CheckoutState.phone, F.text)
async def receive_alternate_phone(
    message: Message,
    state: FSMContext,
    bot: Bot,
    database_path: Path,
    admin_chat_id: str,
    webapp_url: str,
) -> None:
    if message.text is None:
        return
    try:
        phone = normalize_order_phone(message.text.strip())
    except ValueError as exc:
        await message.answer(str(exc))
        return
    await place_order(
        message, state, bot, database_path, admin_chat_id, webapp_url, phone
    )


@router.callback_query(F.data == "shop:phone:other")
async def request_alternate_phone(callback: CallbackQuery, state: FSMContext) -> None:
    await callback.answer()
    await state.set_state(CheckoutState.phone)
    if isinstance(callback.message, Message):
        data = await state.get_data()
        await callback.message.answer("Отправьте другой номер только для этого заказа." if data.get("language") == "ru" else "Faqat shu buyurtma uchun boshqa raqamni yuboring.")


@router.callback_query(F.data == "shop:phone:yes")
async def confirm_saved_phone(
    callback: CallbackQuery,
    state: FSMContext,
    bot: Bot,
    database_path: Path,
    admin_chat_id: str,
    webapp_url: str,
) -> None:
    data = await state.get_data()
    await callback.answer()
    if isinstance(callback.message, Message):
        await place_order(
            callback.message,
            state,
            bot,
            database_path,
            admin_chat_id,
            webapp_url,
            str(data.get("phone", "")),
        )


@router.message(CheckoutState.fulfillment, F.text)
async def receive_fulfillment(
    message: Message, state: FSMContext, database_path: Path
) -> None:
    data = await state.get_data()
    russian = data.get("language") == "ru"
    if message.text in {"Olib ketaman", "Самовывоз"}:
        await state.update_data(fulfillment="pickup", address="")
        await state.set_state(CheckoutState.note)
        await message.answer(
            "Есть комментарий к заказу? Если нет, нажмите «Без комментария»." if russian else "Buyurtmaga izoh bormi? Bo'lmasa «Izohsiz» tugmasini bosing.",
            reply_markup=ReplyKeyboardMarkup(
                keyboard=[[KeyboardButton(text="Без комментария" if russian else "Izohsiz")]],
                resize_keyboard=True,
                one_time_keyboard=True,
            ),
        )
    elif message.text in {"Yetkazib berish", "Доставка"}:
        await state.update_data(fulfillment="delivery")
        await state.set_state(CheckoutState.address)
        data = await state.get_data()
        addresses = list_saved_addresses(database_path, int(data["user_id"]))
        if addresses:
            rows = [[InlineKeyboardButton(
                text=str(address["address_text"])[:50],
                callback_data=f"shop:address:saved:{address['id']}",
            )] for address in addresses]
            rows.append([InlineKeyboardButton(text="Yangi joylashuv yuborish", callback_data="shop:address:new")])
            await message.answer("Выберите сохранённый адрес или отправьте новую геопозицию:" if russian else "Saqlangan manzilni tanlang yoki yangisini yuboring:", reply_markup=InlineKeyboardMarkup(inline_keyboard=rows))
        else:
            await request_customer_location(message, state)
    else:
        await message.answer("Напишите «Самовывоз» или «Доставка»." if russian else "Tugmalardan birini tanlang: Olib ketaman yoki Yetkazib berish.")


async def request_customer_location(message: Message, state: FSMContext) -> None:
    data = await state.get_data()
    russian = data.get("language") == "ru"
    await state.update_data(saved_address_selected=False, house_number="")
    await state.set_state(CheckoutState.address)
    await message.answer(
        "Отправьте геопозицию на карте." if russian else "Xaritada joylashuvingizni yuboring.",
        reply_markup=ReplyKeyboardMarkup(
            keyboard=[[KeyboardButton(text="📍 Отправить геопозицию" if russian else "📍 Joylashuvni yuborish", request_location=True)]],
            resize_keyboard=True,
            one_time_keyboard=True,
        ),
    )


@router.callback_query(F.data == "shop:address:new")
async def request_new_address(callback: CallbackQuery, state: FSMContext) -> None:
    await callback.answer()
    if isinstance(callback.message, Message):
        await request_customer_location(callback.message, state)


@router.callback_query(F.data.startswith("shop:address:saved:"))
async def choose_saved_address(callback: CallbackQuery, state: FSMContext, database_path: Path) -> None:
    address_id = int((callback.data or "").rsplit(":", 1)[-1])
    data = await state.get_data()
    address = get_saved_address(database_path, int(data["user_id"]), address_id)
    if address is None:
        await callback.answer("Saqlangan manzil topilmadi.", show_alert=True)
        return
    await state.update_data(
        address=address["address_text"],
        lat=address["lat"],
        lng=address["lng"],
        saved_address_selected=True,
    )
    await callback.answer()
    if isinstance(callback.message, Message):
        await ask_for_order_note(callback.message, state)


@router.message(CheckoutState.address, F.location)
async def receive_customer_location(message: Message, state: FSMContext) -> None:
    location = message.location
    if location is None:
        return
    latitude, longitude = location.latitude, location.longitude
    data = await state.get_data()
    russian = data.get("language") == "ru"
    address = await reverse_geocode(latitude, longitude)
    await state.update_data(lat=latitude, lng=longitude)
    if not address or len(address) > 215:
        await state.set_state(CheckoutState.address_text)
        await message.answer("Укажите улицу, район и ориентир (до 215 символов)." if russian else "Ko'cha, mahalla va mo'ljalni kiriting (215 belgigacha).", reply_markup=ReplyKeyboardRemove())
        return
    await state.update_data(address=address)
    await message.answer(
        f"Адрес доставки:\n<b>{html.escape(address)}</b>\n\nПодтвердить?" if russian else f"Yetkazish manzili:\n<b>{html.escape(address)}</b>\n\nTasdiqlaysizmi?",
        reply_markup=InlineKeyboardMarkup(inline_keyboard=[[
            InlineKeyboardButton(text="Подтвердить" if russian else "Tasdiqlash", callback_data="shop:location:confirm"),
            InlineKeyboardButton(text="Отправить снова" if russian else "Qayta yuborish", callback_data="shop:location:retry"),
        ]]),
        parse_mode="HTML",
    )


@router.message(CheckoutState.address)
async def require_location(message: Message) -> None:
    await message.answer("Нажмите 📍 Отправить геопозицию, чтобы указать адрес." if (message.from_user and message.from_user.language_code == "ru") else "Manzilni olish uchun 📍 Joylashuvni yuborish tugmasini bosing.")


@router.message(CheckoutState.address_text, F.text)
async def receive_address_text(message: Message, state: FSMContext) -> None:
    address = (message.text or "").strip()
    if not 1 <= len(address) <= 215:
        await message.answer("Manzil 1 dan 215 belgigacha bo'lishi kerak.")
        return
    await state.update_data(address=address)
    await ask_for_house_number(message, state)


@router.callback_query(F.data == "shop:location:confirm")
async def confirm_customer_location(callback: CallbackQuery, state: FSMContext) -> None:
    await callback.answer()
    if isinstance(callback.message, Message):
        await ask_for_order_note(callback.message, state)


@router.callback_query(F.data == "shop:location:retry")
async def retry_customer_location(callback: CallbackQuery, state: FSMContext) -> None:
    await callback.answer()
    if isinstance(callback.message, Message):
        await request_customer_location(callback.message, state)


async def ask_for_house_number(message: Message, state: FSMContext) -> None:
    data = await state.get_data()
    russian = data.get("language") == "ru"
    await state.set_state(CheckoutState.house_number)
    await message.answer(
        "Введите номер дома или квартиры, например 17/7." if russian else "Uy yoki xonadon raqamini kiriting, masalan: 17/7.",
        reply_markup=ReplyKeyboardRemove(),
    )


@router.message(CheckoutState.house_number, F.text)
async def receive_house_number(message: Message, state: FSMContext) -> None:
    data = await state.get_data()
    try:
        format_delivery_address(str(data.get("address", "")), message.text or "")
    except ValueError as exc:
        await message.answer(str(exc))
        return
    await state.update_data(house_number=(message.text or "").strip())
    await ask_for_order_note(message, state)


async def ask_for_order_note(message: Message | None, state: FSMContext) -> None:
    if not isinstance(message, Message):
        return
    data = await state.get_data()
    russian = data.get("language") == "ru"
    await state.set_state(CheckoutState.note)
    await message.answer(
        "Есть комментарий к заказу? Если нет, нажмите «Без комментария»." if russian else "Buyurtmaga izoh bormi? Bo'lmasa «Izohsiz» tugmasini bosing.",
        reply_markup=ReplyKeyboardMarkup(
            keyboard=[[KeyboardButton(text="Без комментария" if russian else "Izohsiz")]],
            resize_keyboard=True,
            one_time_keyboard=True,
        ),
    )


@router.message(CheckoutState.note, F.text)
async def finish_checkout(
    message: Message,
    state: FSMContext,
    bot: Bot,
    database_path: Path,
    admin_chat_id: str,
    webapp_url: str,
) -> None:
    customer = message.from_user
    if message.text is None or customer is None:
        return
    note = "" if message.text.strip() in {"Izohsiz", "Без комментария"} else message.text.strip()
    await state.update_data(note=note)
    await state.set_state(CheckoutState.payment)
    data = await state.get_data()
    russian = data.get("language") == "ru"
    rows = [[InlineKeyboardButton(text="При получении" if russian else "Qabul qilganda", callback_data="shop:payment:on_receipt")]]
    if payment_config() is not None:
        rows.append([InlineKeyboardButton(text="Onlayn to'lov", callback_data="shop:payment:telegram")])
    await message.answer("Выберите способ оплаты:" if russian else "To'lov usulini tanlang:", reply_markup=InlineKeyboardMarkup(inline_keyboard=rows))


@router.callback_query(F.data.startswith("shop:payment:"))
async def choose_payment_method(callback: CallbackQuery, state: FSMContext) -> None:
    method = (callback.data or "").rsplit(":", 1)[-1]
    if method == "telegram" and payment_config() is None:
        await callback.answer("Onlayn to'lov sozlanmagan.", show_alert=True)
        return
    if method not in {"on_receipt", "telegram"}:
        await callback.answer("To'lov usuli yaroqsiz.", show_alert=True)
        return
    await state.update_data(payment_method=method)
    data = await state.get_data()
    await state.set_state(CheckoutState.phone_confirm)
    phone = str(data.get("phone", ""))
    masked = f"+998 ** *** ** {phone[-2:]}"
    russian = data.get("language") == "ru"
    await callback.answer()
    if isinstance(callback.message, Message):
        await callback.message.answer(
            f"Оформить заказ на номер {masked}?" if russian else f"Buyurtma {masked} raqamiga yozilsinmi?",
            reply_markup=InlineKeyboardMarkup(inline_keyboard=[[
                InlineKeyboardButton(text="Да" if russian else "Ha", callback_data="shop:phone:yes"),
                InlineKeyboardButton(text="Другой номер" if russian else "Boshqa raqam", callback_data="shop:phone:other"),
            ]]),
        )


async def place_order(
    message: Message,
    state: FSMContext,
    bot: Bot,
    database_path: Path,
    admin_chat_id: str,
    webapp_url: str,
    order_phone: str,
) -> None:
    unavailable_message = closed_message()
    if unavailable_message:
        await message.answer(unavailable_message, reply_markup=ReplyKeyboardRemove())
        return
    customer = message.from_user
    if customer is None:
        return
    cart = _carts.get(customer.id, {})
    data = await state.get_data()
    order_address = ""
    if data.get("fulfillment") == "delivery":
        if data.get("lat") is not None and data.get("lng") is not None:
            order_address = str(data.get("address", "")).strip()
        else:
            order_address = (
                str(data.get("address", ""))
                if data.get("saved_address_selected")
                else format_delivery_address(
                    str(data.get("address", "")), str(data.get("house_number", ""))
                )
            )
    payload: dict[str, Any] = {
        "items": [
            {"id": variant.rsplit(":", 1)[0], "size_ml": int(variant.rsplit(":", 1)[1]), "quantity": quantity}
            for variant, quantity in cart.items()
        ],
        "name": data.get("name", ""),
        "phone": order_phone,
        "fulfillment": data.get("fulfillment", ""),
        "address": order_address,
        "note": data.get("note", ""),
        "payment_method": data.get("payment_method", "on_receipt"),
        "lat": data.get("lat"),
        "lng": data.get("lng"),
    }
    try:
        products = get_products(database_path)
        order = build_order(payload, telegram_name=customer.full_name, products=products)
    except InvalidOrder as exc:
        await state.clear()
        await message.answer(
            f"Buyurtmani tekshirishda muammo: {exc} Qaytadan boshlash uchun /menu yuboring.",
            reply_markup=ReplyKeyboardRemove(),
        )
        return

    order_id = save_order(
        order,
        customer.id,
        customer.username or "",
        database_path,
        user_id=int(data["user_id"]),
        idempotency_key=str(data["idempotency_key"]),
    )
    if is_loyalty_reward_order(database_path, order_id):
        order = replace(order, total=0, payment_method="on_receipt", loyalty_reward=True)
    if order.lat is not None and order.lng is not None:
        add_saved_address(
            database_path,
            int(data["user_id"]),
            order.lat,
            order.lng,
            order.address,
        )
    asyncio.create_task(sync_order_reports(database_path))
    asyncio.create_task(record_order_sales(order, f"ID: {customer.id} ({order.customer_name})"))
    admin_notified = await notify_admin(
        bot, admin_chat_id, order_id, order, customer.id, customer.username or ""
    )

    _carts.pop(customer.id, None)
    await state.clear()
    payment_sent = False
    if order.payment_method == "telegram":
        try:
            payment_sent = await send_order_invoice(
                bot, database_path, order_id, customer.id, order.total
            )
        except Exception:
            payment_sent = False
    if payment_sent:
        response = f"Buyurtma #{order_id} saqlandi. Telegram to'lov oynasini to'ldiring."
    elif order.payment_method == "telegram":
        response = f"Buyurtma #{order_id} saqlandi, ammo invoice yuborilmadi. Admin bilan bog'laning."
    elif admin_notified:
        response = (
            f"Buyurtmangiz qabul qilindi! Raqami: #{order_id}. "
            f"Jami: {format_price(order.total)} so'm. Tez orada siz bilan bog'lanamiz."
        )
    else:
        response = (
            f"Buyurtma #{order_id} saqlandi, ammo admin'ga xabar yetkazilmadi. "
            "Iltimos, do'kon bilan boshqa usulda bog'laning."
        )
    await message.answer(
        response,
        reply_markup=main_menu_keyboard(
            webapp_url,
            is_admin=is_admin(database_path, customer.id),
            is_courier=is_courier(database_path, customer.id),
            language=str(data.get("language", "uz")),
        ),
    )
    if order.payment_method == "telegram" and not payment_sent:
        await message.answer(
            "To'lov invoice'ini qayta yuborish:",
            reply_markup=InlineKeyboardMarkup(inline_keyboard=[[
                InlineKeyboardButton(text="Invoice qayta yuborish", callback_data=f"payment:invoice:{order_id}")
            ]]),
        )