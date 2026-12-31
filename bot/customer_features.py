import html
import json
import re
from pathlib import Path
from typing import Any, cast

from aiogram import F, Router
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message

from bot.order_store import (
    add_admin,
    create_product,
    deactivate_product,
    get_customer_by_telegram,
    get_customer_order,
    get_products,
    is_admin,
    list_customer_orders,
    list_removable_admins,
    remove_admin,
    set_product_availability,
    update_product,
)
from bot.languages import normalize_language
from bot.orders import format_price

router = Router()
PAGE_SIZE = 5
PRODUCT_PAGE_SIZE = 10
STATUS_LABELS = {
    "new": "Yangi",
    "confirmed": "Tasdiqlangan",
    "preparing": "Tayyorlanmoqda",
    "ready": "Tayyor",
    "on_the_way": "Yo'lda",
    "delivered": "Yetkazildi",
    "cancelled": "Bekor qilingan",
}
STATUS_LABELS_RU = {
    "new": "Новый", "confirmed": "Подтверждён", "preparing": "Готовится",
    "ready": "Готов", "on_the_way": "В пути", "delivered": "Доставлен",
    "cancelled": "Отменён",
}
EDIT_FIELDS = {
    "name": "Nomi",
    "prices": "Hajm va narxlar",
    "gender": "Jinsi",
    "description": "Tavsifi",
    "photo_file_id": "Rasmi",
}


def _status_label(status: str, language: str) -> str:
    language = normalize_language(language)
    labels = {
        "uz": STATUS_LABELS,
        "uz-Cyrl": {
            "new": "Янги", "confirmed": "Қабул қилинди", "preparing": "Тайёрланмоқда",
            "ready": "Тайёр", "on_the_way": "Йўлда", "delivered": "Етказилди",
            "cancelled": "Бекор қилинди",
        },
        "ru": STATUS_LABELS_RU,
        "en": {
            "new": "New", "confirmed": "Confirmed", "preparing": "Preparing",
            "ready": "Ready", "on_the_way": "On the way", "delivered": "Delivered",
            "cancelled": "Cancelled",
        },
    }.get(language, STATUS_LABELS)
    return labels.get(status, status)


class AddProductState(StatesGroup):
    name = State()
    gender = State()
    sizes = State()
    prices = State()
    description = State()
    photo = State()


class EditProductState(StatesGroup):
    value = State()
    confirm = State()


class AddAdminState(StatesGroup):
    telegram_id = State()


def _admin_menu() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text="Admin qo'shish", callback_data="admin:add_admin")],
        [InlineKeyboardButton(text="Adminni o'chirish", callback_data="admin:remove_admin")],
        [InlineKeyboardButton(text="Mahsulot qo'shish", callback_data="admin:add")],
        [InlineKeyboardButton(text="Mahsulotlar ro'yxati", callback_data="admin:products:0")],
        [InlineKeyboardButton(text="Tahrirlash", callback_data="admin:edit:0")],
        [InlineKeyboardButton(text="O'chirish", callback_data="admin:delete:0")],
        [InlineKeyboardButton(text="Mahsulot mavjudligi", callback_data="admin:stock:0")],
        [InlineKeyboardButton(text="Bugungi statistika", callback_data="admin:stats")],
        [InlineKeyboardButton(text="Mijozlarga xabar", callback_data="admin:broadcast")],
        [InlineKeyboardButton(text="Kuryerlarni boshqarish", callback_data="ops:couriers")],
    ])


def _add_gender_keyboard() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text="Erkaklar", callback_data="admin:add:gender:men"),
         InlineKeyboardButton(text="Ayollar", callback_data="admin:add:gender:women")],
        [InlineKeyboardButton(text="Uniseks", callback_data="admin:add:gender:unisex"),
         InlineKeyboardButton(text="Ko'rsatilmagan", callback_data="admin:add:gender:none")],
    ])


def _add_size_keyboard(selected: set[str]) -> InlineKeyboardMarkup:
    sizes = ("10", "20", "30", "50", "100")
    rows = [[InlineKeyboardButton(
        text=f"{'✅ ' if size in selected else ''}{size} ml",
        callback_data=f"admin:add:size:{size}",
    ) for size in sizes[:3]]]
    rows.append([InlineKeyboardButton(
        text=f"{'✅ ' if size in selected else ''}{size} ml",
        callback_data=f"admin:add:size:{size}",
    ) for size in sizes[3:]])
    rows.append([InlineKeyboardButton(text="Davom etish", callback_data="admin:add:sizes:done")])
    return InlineKeyboardMarkup(inline_keyboard=rows)


def _parse_price_map(text: str, sizes: list[str] | None = None) -> dict[str, int] | None:
    allowed_sizes = {"10", "20", "30", "50", "100"}
    prices: dict[str, int] = {}
    entries = list(re.finditer(r"(?<!\d)(10|20|30|50|100)\s*(?:ml|мл)?\s*=", text, re.IGNORECASE))
    if not entries:
        return None
    for index, entry in enumerate(entries):
        size = entry.group(1)
        if size not in allowed_sizes or size in prices:
            return None
        end = entries[index + 1].start() if index + 1 < len(entries) else len(text)
        raw_price = text[entry.end():end].strip().strip(",;")
        normalized_price = re.sub(r"[\s,_]", "", raw_price)
        if not normalized_price.isdigit():
            return None
        prices[size] = int(normalized_price)
    if not prices or any(price <= 0 for price in prices.values()):
        return None
    if sizes is not None and not set(sizes).issubset(prices):
        return None
    return dict(sorted(prices.items(), key=lambda item: int(item[0])))


async def _edit_admin_message(
    callback: CallbackQuery,
    text: str,
    reply_markup: InlineKeyboardMarkup | None = None,
) -> None:
    if not isinstance(callback.message, Message):
        return
    if callback.message.photo:
        await callback.message.edit_caption(
            caption=text, reply_markup=reply_markup, parse_mode="HTML"
        )
    else:
        await callback.message.edit_text(
            text, reply_markup=reply_markup, parse_mode="HTML"
        )


def _product_picker(products: dict[str, dict[str, Any]], action: str, page: int) -> InlineKeyboardMarkup:
    entries = list(products.items())
    start = page * PRODUCT_PAGE_SIZE
    rows = [[InlineKeyboardButton(
        text=("✅ " if item.get("is_available", True) else "⛔ ")
        + f"{item['name']} · {format_price(int(item['price']))} so'm",
        callback_data=f"admin:select:{action}:{product_id}",
    )] for product_id, item in entries[start:start + PRODUCT_PAGE_SIZE]]
    navigation: list[InlineKeyboardButton] = []
    if page > 0:
        navigation.append(InlineKeyboardButton(text="⬅️", callback_data=f"admin:{action}:{page - 1}"))
    if start + PRODUCT_PAGE_SIZE < len(entries):
        navigation.append(InlineKeyboardButton(text="➡️", callback_data=f"admin:{action}:{page + 1}"))
    if navigation:
        rows.append(navigation)
    rows.append([InlineKeyboardButton(text="Menyu", callback_data="admin:menu")])
    return InlineKeyboardMarkup(inline_keyboard=rows)


@router.message(F.text == "📦 Buyurtmalarim")
@router.message(F.text == "📦 Буюртмаларим")
@router.message(F.text == "📦 Мои заказы")
@router.message(F.text == "📦 My orders")
async def show_order_history(message: Message, database_path: Path) -> None:
    customer = message.from_user
    if customer is None:
        return
    profile = get_customer_by_telegram(database_path, customer.id)
    if profile is None:
        await message.answer("Avval /start orqali ro'yxatdan o'ting.")
        return
    language = normalize_language(profile.get("language"))
    orders = list_customer_orders(database_path, cast(int, profile["id"]))
    if not orders:
        empty_copy = {
            "uz": "Hozircha buyurtmalaringiz yo'q.",
            "uz-Cyrl": "Ҳозирча буюртмаларингиз йўқ.",
            "ru": "Пока заказов нет.",
            "en": "You have no orders yet.",
        }
        await message.answer(empty_copy.get(language, empty_copy["uz"]))
        return
    rows = [[InlineKeyboardButton(
        text=f"#{order['order_id']} · {format_price(cast(int, order['total']))} so'm · {_status_label(str(order['status']), language)}",
        callback_data=f"history:show:{order['order_id']}",
    )] for order in orders]
    if len(orders) == PAGE_SIZE:
        next_labels = {"ru": "Далее ➡️", "en": "Next ➡️", "uz-Cyrl": "Кейинги ➡️"}
        rows.append([InlineKeyboardButton(text=next_labels.get(language, "Keyingi ➡️"), callback_data="history:page:1")])
    titles = {"uz": "📦 <b>Buyurtmalaringiz</b>", "uz-Cyrl": "📦 <b>Буюртмаларингиз</b>", "ru": "📦 <b>Ваши заказы</b>", "en": "📦 <b>Your orders</b>"}
    await message.answer(titles.get(language, titles["uz"]), reply_markup=InlineKeyboardMarkup(inline_keyboard=rows), parse_mode="HTML")


@router.callback_query(F.data.startswith("history:page:"))
async def show_order_history_page(callback: CallbackQuery, database_path: Path) -> None:
    customer = get_customer_by_telegram(database_path, callback.from_user.id)
    if customer is None or callback.data is None or not isinstance(callback.message, Message):
        await callback.answer("Avval /start orqali ro'yxatdan o'ting.", show_alert=True)
        return
    russian = customer.get("language") == "ru"
    page = max(0, int(callback.data.rsplit(":", 1)[-1]))
    orders = list_customer_orders(database_path, cast(int, customer["id"]), page)
    rows = [[InlineKeyboardButton(
        text=f"#{order['order_id']} · {format_price(cast(int, order['total']))} so'm · {_status_label(str(order['status']), 'ru' if russian else 'uz')}",
        callback_data=f"history:show:{order['order_id']}",
    )] for order in orders]
    navigation: list[InlineKeyboardButton] = []
    if page:
        navigation.append(InlineKeyboardButton(text="⬅️ Назад" if russian else "⬅️ Oldingi", callback_data=f"history:page:{page - 1}"))
    if len(orders) == PAGE_SIZE:
        navigation.append(InlineKeyboardButton(text="Далее ➡️" if russian else "Keyingi ➡️", callback_data=f"history:page:{page + 1}"))
    if navigation:
        rows.append(navigation)
    await callback.answer()
    await callback.message.edit_text("📦 <b>Ваши заказы</b>" if russian else "📦 <b>Buyurtmalaringiz</b>", reply_markup=InlineKeyboardMarkup(inline_keyboard=rows), parse_mode="HTML")


@router.callback_query(F.data.startswith("history:show:"))
async def show_order_detail(callback: CallbackQuery, database_path: Path) -> None:
    customer = get_customer_by_telegram(database_path, callback.from_user.id)
    order_id = (callback.data or "").rsplit(":", 1)[-1]
    order = get_customer_order(database_path, cast(int, customer["id"]), order_id) if customer else None
    if order is None or not isinstance(callback.message, Message):
        await callback.answer("Buyurtma topilmadi.", show_alert=True)
        return
    russian = customer.get("language") == "ru" if customer else False
    try:
        parsed_items = json.loads(str(order["items_json"]))
    except (TypeError, json.JSONDecodeError):
        parsed_items = []
    items = cast(list[dict[str, Any]], parsed_items) if isinstance(parsed_items, list) else []
    lines = [f"• {html.escape(str(item['name']))} × {int(item['quantity'])} — {format_price(int(item['unit_price']) * int(item['quantity']))} so'm" for item in items]
    body = [
        f"<b>Buyurtma #{html.escape(order_id)}</b>",
        f"{'Дата' if russian else 'Sana'}: {html.escape(str(order['created_at']))}",
        f"{'Статус' if russian else 'Holati'}: {_status_label(str(order['status']), 'ru' if russian else 'uz')}",
        f"{'Оплата' if russian else 'To\'lov'}: {str(order['payment_method'])} · {str(order['payment_status'])}",
        f"{'Телефон' if russian else 'Telefon'}: {html.escape(str(order['order_phone']))}",
        f"{'Получение' if russian else 'Turi'}: {'Доставка' if russian and order['fulfillment'] == 'delivery' else 'Самовывоз' if russian else 'Yetkazib berish' if order['fulfillment'] == 'delivery' else 'Olib ketish'}",
    ]
    if order["address"]:
        body.append(f"{'Адрес' if russian else 'Manzil'}: {html.escape(str(order['address']))}")
    if order["note"]:
        body.append(f"{'Комментарий' if russian else 'Izoh'}: {html.escape(str(order['note']))}")
    body.extend(["", *lines, "", f"<b>Jami: {format_price(cast(int, order['total']))} so'm</b>"])
    await callback.answer()
    await callback.message.edit_text("\n".join(body), reply_markup=InlineKeyboardMarkup(inline_keyboard=[[
        InlineKeyboardButton(text="⬅️ Заказы" if russian else "⬅️ Buyurtmalar", callback_data="history:page:0")
    ]]), parse_mode="HTML")


@router.message(F.text == "⚙️ Mahsulotlar")
async def open_admin_panel(message: Message, database_path: Path) -> None:
    customer = message.from_user
    if customer is None or not is_admin(database_path, customer.id):
        await message.answer("Bu bo'lim faqat admin uchun.")
        return
    await message.answer("Mahsulotlarni boshqarish:", reply_markup=_admin_menu())


@router.callback_query(F.data == "admin:add_admin")
async def begin_add_admin(callback: CallbackQuery, state: FSMContext, database_path: Path) -> None:
    if not is_admin(database_path, callback.from_user.id):
        await callback.answer("Bu amal faqat admin uchun.", show_alert=True)
        return
    await state.clear()
    await state.set_state(AddAdminState.telegram_id)
    await callback.answer()
    if isinstance(callback.message, Message):
        await callback.message.answer(
            "Yangi adminning Telegram ID raqamini yuboring (faqat raqam).",
            reply_markup=InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(
                text="Bekor qilish", callback_data="admin:add_admin:cancel"
            )]]),
        )


@router.message(AddAdminState.telegram_id, F.text == "/cancel")
async def cancel_add_admin(message: Message, state: FSMContext, database_path: Path) -> None:
    if message.from_user is None or not is_admin(database_path, message.from_user.id):
        await message.answer("Bu amal faqat admin uchun.")
        return
    await state.clear()
    await message.answer("Admin qo'shish bekor qilindi.", reply_markup=_admin_menu())


@router.callback_query(F.data == "admin:add_admin:cancel")
async def cancel_add_admin_from_button(
    callback: CallbackQuery, state: FSMContext, database_path: Path
) -> None:
    if not is_admin(database_path, callback.from_user.id):
        await callback.answer("Bu amal faqat admin uchun.", show_alert=True)
        return
    await state.clear()
    await callback.answer("Bekor qilindi.")
    if isinstance(callback.message, Message):
        await _edit_admin_message(callback, "Admin qo'shish bekor qilindi.", _admin_menu())


@router.message(AddAdminState.telegram_id)
async def save_admin_id(message: Message, state: FSMContext, database_path: Path) -> None:
    if message.from_user is None or not is_admin(database_path, message.from_user.id):
        await message.answer("Bu amal faqat admin uchun.")
        return
    raw_telegram_id = (message.text or "").strip()
    if not raw_telegram_id.isdecimal():
        await message.answer("Telegram ID faqat musbat raqamlardan iborat bo'lishi kerak.")
        return
    telegram_id = int(raw_telegram_id)
    if not add_admin(database_path, telegram_id, message.from_user.id):
        await message.answer("Bu ID admin bo'lib qo'shilgan yoki ID noto'g'ri.")
        return
    await state.clear()
    await message.answer(
        f"Admin qo'shildi. Telegram ID: {telegram_id}. Yangi admin menyuni olish uchun botga /start yuborsin.",
        reply_markup=_admin_menu(),
    )


@router.callback_query(F.data == "admin:remove_admin")
async def choose_admin_to_remove(callback: CallbackQuery, database_path: Path) -> None:
    if not is_admin(database_path, callback.from_user.id):
        await callback.answer("Bu amal faqat admin uchun.", show_alert=True)
        return
    admin_ids = list_removable_admins(database_path)
    if not admin_ids:
        await callback.answer("O'chirish mumkin bo'lgan admin topilmadi.", show_alert=True)
        return
    rows = [[InlineKeyboardButton(
        text=f"Admin ID: {telegram_id}",
        callback_data=f"admin:remove_admin:select:{telegram_id}",
    )] for telegram_id in admin_ids]
    rows.append([InlineKeyboardButton(text="Orqaga", callback_data="admin:menu")])
    await callback.answer()
    if isinstance(callback.message, Message):
        await callback.message.edit_text(
            "O'chirish uchun adminni tanlang:",
            reply_markup=InlineKeyboardMarkup(inline_keyboard=rows),
        )


@router.callback_query(F.data.regexp(r"^admin:remove_admin:select:\d+$"))
async def confirm_admin_removal_prompt(callback: CallbackQuery, database_path: Path) -> None:
    if not is_admin(database_path, callback.from_user.id):
        await callback.answer("Bu amal faqat admin uchun.", show_alert=True)
        return
    telegram_id = int((callback.data or "").rsplit(":", 1)[-1])
    if telegram_id == callback.from_user.id:
        await callback.answer("O'zingizni adminlikdan o'chira olmaysiz.", show_alert=True)
        return
    if telegram_id not in list_removable_admins(database_path):
        await callback.answer("Bu adminni o'chirish mumkin emas.", show_alert=True)
        return
    await callback.answer()
    if isinstance(callback.message, Message):
        await _edit_admin_message(
            callback,
            f"Admin ID <b>{telegram_id}</b> o'chirilsinmi?",
            InlineKeyboardMarkup(inline_keyboard=[[
                InlineKeyboardButton(
                    text="Ha, adminni o'chirish",
                    callback_data=f"admin:remove_admin:confirm:{telegram_id}",
                ),
                InlineKeyboardButton(text="Bekor qilish", callback_data="admin:remove_admin"),
            ]]),
        )


@router.callback_query(F.data.regexp(r"^admin:remove_admin:confirm:\d+$"))
async def remove_admin_member(callback: CallbackQuery, database_path: Path) -> None:
    if not is_admin(database_path, callback.from_user.id):
        await callback.answer("Bu amal faqat admin uchun.", show_alert=True)
        return
    telegram_id = int((callback.data or "").rsplit(":", 1)[-1])
    if not remove_admin(database_path, telegram_id, callback.from_user.id):
        await callback.answer("Admin o'chirilmadi.", show_alert=True)
        return
    await callback.answer("Admin o'chirildi.")
    if isinstance(callback.message, Message):
        await _edit_admin_message(callback, "Admin o'chirildi.", _admin_menu())


@router.callback_query(F.data.regexp(r"^admin:products:\d+$"))
async def show_admin_products(callback: CallbackQuery, database_path: Path) -> None:
    if not is_admin(database_path, callback.from_user.id):
        await callback.answer("Bu amal faqat admin uchun.", show_alert=True)
        return
    page = int((callback.data or "admin:products:0").rsplit(":", 1)[-1])
    products = list(get_products(database_path, available_only=False).items())
    page_size = 5
    start = page * page_size
    if start >= len(products) and page:
        page = max(0, (len(products) - 1) // page_size)
        start = page * page_size
    await callback.answer()
    if not isinstance(callback.message, Message):
        return
    for product_id, product in products[start:start + page_size]:
        name = html.escape(str(product["name"]))
        description = html.escape(str(product.get("description", ""))[:500])
        stock = "Mavjud" if product.get("is_available", True) else "Tugagan"
        caption = f"<b>{name}</b> · {format_price(int(product['price']))} so'm\n{description}\n{stock}"
        actions = InlineKeyboardMarkup(inline_keyboard=[[
            InlineKeyboardButton(text="Tahrirlash", callback_data=f"admin:select:edit:{product_id}"),
            InlineKeyboardButton(text="O'chirish", callback_data=f"admin:select:delete:{product_id}"),
        ]])
        photo = str(product.get("photo_file_id", ""))
        if photo:
            await callback.message.answer_photo(
                photo=photo, caption=caption, reply_markup=actions, parse_mode="HTML"
            )
        else:
            await callback.message.answer(
                caption, reply_markup=actions, parse_mode="HTML"
            )
    navigation: list[InlineKeyboardButton] = []
    if page > 0:
        navigation.append(InlineKeyboardButton(text="⬅️", callback_data=f"admin:products:{page - 1}"))
    if start + page_size < len(products):
        navigation.append(InlineKeyboardButton(text="➡️", callback_data=f"admin:products:{page + 1}"))
    rows = [navigation] if navigation else []
    rows.append([InlineKeyboardButton(text="Menyu", callback_data="admin:menu")])
    await _edit_admin_message(
        callback,
        f"Mahsulotlar ro'yxati · {page + 1}/{max(1, (len(products) + page_size - 1) // page_size)}",
        InlineKeyboardMarkup(inline_keyboard=rows),
    )


@router.callback_query(F.data == "admin:menu")
async def return_admin_menu(callback: CallbackQuery, database_path: Path) -> None:
    if not is_admin(database_path, callback.from_user.id):
        await callback.answer("Bu amal faqat admin uchun.", show_alert=True)
        return
    await callback.answer()
    if isinstance(callback.message, Message):
        await _edit_admin_message(callback, "Mahsulotlarni boshqarish:", _admin_menu())


@router.callback_query(F.data == "admin:add")
async def begin_add_product(callback: CallbackQuery, state: FSMContext, database_path: Path) -> None:
    if not is_admin(database_path, callback.from_user.id):
        await callback.answer("Bu amal faqat admin uchun.", show_alert=True)
        return
    await state.clear()
    await state.set_state(AddProductState.name)
    await callback.answer()
    if isinstance(callback.message, Message):
        await callback.message.answer("Mahsulot nomi (1-100 belgi): /cancel")


@router.message(AddProductState.name)
async def add_product_name(message: Message, state: FSMContext, database_path: Path) -> None:
    if message.from_user is None or not is_admin(database_path, message.from_user.id):
        await message.answer("Bu amal faqat admin uchun.")
        return
    name = (message.text or "").strip()
    if not 1 <= len(name) <= 100:
        await message.answer("Nom 1 dan 100 belgigacha bo'lishi kerak.")
        return
    await state.update_data(name=name)
    await state.set_state(AddProductState.gender)
    await message.answer("Jinsi ko'rsatilganmi?", reply_markup=_add_gender_keyboard())


@router.callback_query(F.data.regexp(r"^admin:add:gender:(men|women|unisex|none)$"))
async def add_product_gender(callback: CallbackQuery, state: FSMContext) -> None:
    gender = (callback.data or "").rsplit(":", 1)[-1]
    await state.update_data(gender=None if gender == "none" else gender, sizes=[])
    await state.set_state(AddProductState.sizes)
    await callback.answer()
    if isinstance(callback.message, Message):
        await callback.message.answer(
            "Qaysi hajmlarda sotiladi? Bir nechta hajmni tanlab, davom eting.",
            reply_markup=_add_size_keyboard(set()),
        )


@router.callback_query(F.data.regexp(r"^admin:add:size:(10|20|30|50|100)$"))
async def toggle_add_product_size(callback: CallbackQuery, state: FSMContext) -> None:
    data = await state.get_data()
    selected = set(data.get("sizes", []))
    size = (callback.data or "").rsplit(":", 1)[-1]
    if size in selected:
        selected.remove(size)
    else:
        selected.add(size)
    await state.update_data(sizes=sorted(selected, key=int))
    await callback.answer()
    if isinstance(callback.message, Message):
        await callback.message.edit_reply_markup(reply_markup=_add_size_keyboard(selected))


@router.callback_query(F.data == "admin:add:sizes:done")
async def finish_add_product_sizes(callback: CallbackQuery, state: FSMContext) -> None:
    data = await state.get_data()
    sizes = list(data.get("sizes", []))
    if not sizes:
        await callback.answer("Kamida bitta hajm tanlang.", show_alert=True)
        return
    await state.set_state(AddProductState.prices)
    await callback.answer()
    if isinstance(callback.message, Message):
        await callback.message.answer(
            "Tanlangan hajmlar tartibida narxlarni yuboring: "
            + ", ".join(f"{size}=narx" for size in sizes)
            + " (so'm). Masalan: 10=200000,20=400000"
        )


@router.message(AddProductState.prices)
async def add_product_prices(message: Message, state: FSMContext, database_path: Path) -> None:
    if message.from_user is None or not is_admin(database_path, message.from_user.id):
        await message.answer("Bu amal faqat admin uchun.")
        return
    try:
        data = await state.get_data()
        prices = _parse_price_map(message.text or "", list(data.get("sizes", [])))
    except (TypeError, ValueError):
        prices = None
    if prices is None:
        await message.answer("Har bir tanlangan hajm uchun musbat narx yuboring: 10=200000,20=400000")
        return
    await state.update_data(prices=prices)
    await state.set_state(AddProductState.description)
    await message.answer("Tavsifini yuboring (maksimum 1000 belgi, bo'lmasa -).")


@router.message(AddProductState.description)
async def add_product_description(message: Message, state: FSMContext, database_path: Path) -> None:
    if message.from_user is None or not is_admin(database_path, message.from_user.id):
        await message.answer("Bu amal faqat admin uchun.")
        return
    description = (message.text or "").strip()
    if len(description) > 1000:
        await message.answer("Tavsif 1000 belgidan oshmasligi kerak.")
        return
    await state.update_data(description="" if description == "-" else description)
    await state.set_state(AddProductState.photo)
    await message.answer("Mahsulot rasmini yuboring.")


@router.message(AddProductState.photo)
async def add_product_photo(message: Message, state: FSMContext, database_path: Path) -> None:
    if message.from_user is None or not is_admin(database_path, message.from_user.id):
        await message.answer("Bu amal faqat admin uchun.")
        return
    if not message.photo:
        await message.answer("Telegram orqali rasm yuboring.")
        return
    data = await state.get_data()
    await state.update_data(photo_file_id=message.photo[-1].file_id)
    await state.set_state(AddProductState.photo)
    prices = data.get("prices", {})
    price_summary = ", ".join(f"{size} ml: {format_price(price)}" for size, price in prices.items())
    await message.answer_photo(
        photo=message.photo[-1].file_id,
        caption=f"<b>{html.escape(str(data['name']))}</b>\n{html.escape(price_summary)} so'm\n{html.escape(str(data['description']))}",
        reply_markup=InlineKeyboardMarkup(inline_keyboard=[[
            InlineKeyboardButton(text="Tasdiqlash", callback_data="admin:add:confirm"),
            InlineKeyboardButton(text="Bekor qilish", callback_data="admin:cancel"),
        ]]),
        parse_mode="HTML",
    )


@router.callback_query(F.data == "admin:add:confirm")
async def confirm_add_product(callback: CallbackQuery, state: FSMContext, database_path: Path) -> None:
    if not is_admin(database_path, callback.from_user.id):
        await callback.answer("Bu amal faqat admin uchun.", show_alert=True)
        return
    data = await state.get_data()
    if not data.get("photo_file_id") or not data.get("name") or not data.get("prices"):
        await callback.answer("Mahsulot ma'lumotlari to'liq emas.", show_alert=True)
        return
    prices = cast(dict[str, int], data["prices"])
    base_price = prices.get("10") or next(iter(prices.values()))
    create_product(
        database_path, str(data["name"]), base_price, str(data["description"]),
        str(data["photo_file_id"]), callback.from_user.id,
        prices=prices, gender=cast(str | None, data.get("gender")),
    )
    await state.clear()
    await callback.answer("Mahsulot qo'shildi.")
    if isinstance(callback.message, Message):
        await callback.message.edit_text("Mahsulot qo'shildi.", reply_markup=_admin_menu())


@router.callback_query(F.data.regexp(r"^admin:edit:\d+$"))
async def choose_product_to_edit(callback: CallbackQuery, database_path: Path) -> None:
    if not is_admin(database_path, callback.from_user.id):
        await callback.answer("Bu amal faqat admin uchun.", show_alert=True)
        return
    page = int((callback.data or "admin:edit:0").rsplit(":", 1)[-1])
    await callback.answer()
    if isinstance(callback.message, Message):
        await callback.message.edit_text("Tahrirlash uchun mahsulotni tanlang:", reply_markup=_product_picker(get_products(database_path, available_only=False), "edit", page))


@router.callback_query(F.data.regexp(r"^admin:delete:\d+$"))
async def choose_product_to_delete(callback: CallbackQuery, database_path: Path) -> None:
    if not is_admin(database_path, callback.from_user.id):
        await callback.answer("Bu amal faqat admin uchun.", show_alert=True)
        return
    page = int((callback.data or "admin:delete:0").rsplit(":", 1)[-1])
    await callback.answer()
    if isinstance(callback.message, Message):
        await callback.message.edit_text("O'chirish uchun mahsulotni tanlang:", reply_markup=_product_picker(get_products(database_path, available_only=False), "delete", page))


@router.callback_query(F.data.regexp(r"^admin:stock:\d+$"))
async def choose_product_stock_page(callback: CallbackQuery, database_path: Path) -> None:
    if not is_admin(database_path, callback.from_user.id):
        await callback.answer("Bu amal faqat admin uchun.", show_alert=True)
        return
    page = int((callback.data or "admin:stock:0").rsplit(":", 1)[-1])
    products = get_products(database_path, available_only=False)
    await callback.answer()
    if isinstance(callback.message, Message):
        await callback.message.edit_text(
            "Mavjudligi o'zgartiriladigan mahsulotni tanlang:",
            reply_markup=_product_picker(products, "stock", page),
        )


@router.callback_query(F.data.startswith("admin:select:stock:"))
async def toggle_product_stock(callback: CallbackQuery, database_path: Path) -> None:
    if not is_admin(database_path, callback.from_user.id):
        await callback.answer("Bu amal faqat admin uchun.", show_alert=True)
        return
    product_id = (callback.data or "").rsplit(":", 1)[-1]
    products = get_products(database_path, available_only=False)
    product = products.get(product_id)
    if product is None:
        await callback.answer("Mahsulot topilmadi.", show_alert=True)
        return
    available = not bool(product.get("is_available", True))
    if not set_product_availability(database_path, product_id, available):
        await callback.answer("Mahsulot holati o'zgartirilmadi.", show_alert=True)
        return
    await callback.answer("Mavjud" if available else "Tugagan")
    if isinstance(callback.message, Message):
        await callback.message.edit_text(
            "Mahsulot holati yangilandi:",
            reply_markup=_product_picker(
                get_products(database_path, available_only=False), "stock", 0
            ),
        )


@router.callback_query(F.data.startswith("admin:select:edit:"))
async def choose_edit_field(callback: CallbackQuery, state: FSMContext, database_path: Path) -> None:
    if not is_admin(database_path, callback.from_user.id):
        await callback.answer("Bu amal faqat admin uchun.", show_alert=True)
        return
    product_id = (callback.data or "").rsplit(":", 1)[-1]
    product = get_products(database_path, available_only=False).get(product_id)
    if product is None:
        await callback.answer("Mahsulot topilmadi.", show_alert=True)
        return
    await state.update_data(product_id=product_id)
    rows = [[InlineKeyboardButton(text=label, callback_data=f"admin:field:{field}:{product_id}")] for field, label in EDIT_FIELDS.items()]
    await callback.answer()
    if isinstance(callback.message, Message):
        await _edit_admin_message(callback, f"{html.escape(str(product['name']))}: qaysi maydonni tahrirlaymiz?", InlineKeyboardMarkup(inline_keyboard=rows))


@router.callback_query(F.data.startswith("admin:field:"))
async def request_product_field(callback: CallbackQuery, state: FSMContext, database_path: Path) -> None:
    if not is_admin(database_path, callback.from_user.id):
        await callback.answer("Bu amal faqat admin uchun.", show_alert=True)
        return
    _, _, field, product_id = (callback.data or "").split(":", 3)
    if field not in EDIT_FIELDS or product_id not in get_products(database_path, available_only=False):
        await callback.answer("Mahsulot yoki maydon topilmadi.", show_alert=True)
        return
    await state.update_data(product_id=product_id, field=field)
    await state.set_state(EditProductState.value)
    await callback.answer()
    if isinstance(callback.message, Message):
        prompts = {
            "photo_file_id": "Yangi rasm yuboring.",
            "prices": "Hajm va narxlarni yuboring (10, 20, 30, 50, 100 ml). Masalan: 10=200000, 20=400000",
            "gender": "Jinsini yuboring: Erkaklar, Ayollar, Uniseks yoki - (ko'rsatilmagan).",
        }
        await callback.message.answer(
            prompts.get(field, f"Yangi {EDIT_FIELDS[field].lower()} qiymatini yuboring.")
        )


@router.message(EditProductState.value)
async def receive_product_field(message: Message, state: FSMContext, database_path: Path) -> None:
    if message.from_user is None or not is_admin(database_path, message.from_user.id):
        await message.answer("Bu amal faqat admin uchun.")
        return
    data = await state.get_data()
    field = str(data.get("field", ""))
    value: str | int | dict[str, int]
    if field == "photo_file_id":
        if not message.photo:
            await message.answer("Telegram orqali rasm yuboring.")
            return
        value = message.photo[-1].file_id
    else:
        text = (message.text or "").strip()
        if field == "name" and not 1 <= len(text) <= 100:
            await message.answer("Nom 1 dan 100 belgigacha bo'lishi kerak.")
            return
        if field == "description" and len(text) > 1000:
            await message.answer("Tavsif 1000 belgidan oshmasligi kerak.")
            return
        if field == "prices":
            parsed_prices = _parse_price_map(text)
            if parsed_prices is None:
                await message.answer("Hajm va narxlarni to'g'ri kiriting. Masalan: 10=200000, 20=400000")
                return
            value = parsed_prices
        elif field == "gender":
            gender_map = {
                "men": "men", "erkaklar": "men", "erkak": "men",
                "women": "women", "ayollar": "women", "ayol": "women",
                "unisex": "unisex", "uniseks": "unisex",
                "-": "", "none": "", "yo'q": "", "ko'rsatilmagan": "",
            }
            normalized_gender = gender_map.get(text.lower())
            if normalized_gender is None:
                await message.answer("Jinsini to'g'ri kiriting: Erkaklar, Ayollar, Uniseks yoki -")
                return
            value = normalized_gender
        elif field == "price":
            try:
                value = int(text.replace(" ", ""))
            except ValueError:
                value = 0
            if value <= 0:
                await message.answer("Narx musbat butun son bo'lishi kerak.")
                return
        else:
            value = text
    await state.update_data(value=value)
    await state.set_state(EditProductState.confirm)
    await message.answer("O'zgarishni tasdiqlaysizmi?", reply_markup=InlineKeyboardMarkup(inline_keyboard=[[
        InlineKeyboardButton(text="Tasdiqlash", callback_data="admin:edit:confirm"),
        InlineKeyboardButton(text="Bekor qilish", callback_data="admin:cancel"),
    ]]))


@router.callback_query(F.data == "admin:edit:confirm")
async def confirm_product_edit(callback: CallbackQuery, state: FSMContext, database_path: Path) -> None:
    if not is_admin(database_path, callback.from_user.id):
        await callback.answer("Bu amal faqat admin uchun.", show_alert=True)
        return
    data = await state.get_data()
    if not update_product(database_path, str(data.get("product_id", "")), str(data.get("field", "")), data.get("value", "")):
        await callback.answer("Mahsulot yangilanmadi.", show_alert=True)
        return
    await state.clear()
    await callback.answer("Mahsulot yangilandi.")
    if isinstance(callback.message, Message):
        await callback.message.edit_text("Mahsulot yangilandi.", reply_markup=_admin_menu())


@router.callback_query(F.data.startswith("admin:select:delete:"))
async def confirm_product_delete_prompt(callback: CallbackQuery, database_path: Path) -> None:
    if not is_admin(database_path, callback.from_user.id):
        await callback.answer("Bu amal faqat admin uchun.", show_alert=True)
        return
    product_id = (callback.data or "").rsplit(":", 1)[-1]
    product = get_products(database_path, available_only=False).get(product_id)
    if product is None:
        await callback.answer("Mahsulot topilmadi.", show_alert=True)
        return
    await callback.answer()
    if isinstance(callback.message, Message):
        await _edit_admin_message(
            callback,
            f"Aniq o'chirilsinmi: <b>{html.escape(str(product['name']))}</b>?",
            InlineKeyboardMarkup(inline_keyboard=[[
                InlineKeyboardButton(text="Ha, o'chirish", callback_data=f"admin:delete:confirm:{product_id}"),
                InlineKeyboardButton(text="Bekor qilish", callback_data="admin:menu"),
            ]]),
        )


@router.callback_query(F.data.startswith("admin:delete:confirm:"))
async def soft_delete_product(callback: CallbackQuery, database_path: Path) -> None:
    if not is_admin(database_path, callback.from_user.id):
        await callback.answer("Bu amal faqat admin uchun.", show_alert=True)
        return
    product_id = (callback.data or "").rsplit(":", 1)[-1]
    if not deactivate_product(database_path, product_id):
        await callback.answer("Mahsulot o'chirilmadi.", show_alert=True)
        return
    await callback.answer("Mahsulot o'chirildi.")
    if isinstance(callback.message, Message):
        await _edit_admin_message(callback, "Mahsulot o'chirildi.", _admin_menu())


@router.callback_query(F.data == "admin:cancel")
async def cancel_admin_action(callback: CallbackQuery, state: FSMContext, database_path: Path) -> None:
    if not is_admin(database_path, callback.from_user.id):
        await callback.answer("Bu amal faqat admin uchun.", show_alert=True)
        return
    await state.clear()
    await callback.answer("Bekor qilindi.")
    if isinstance(callback.message, Message):
        await _edit_admin_message(callback, "Mahsulotlarni boshqarish:", _admin_menu())