from aiogram.types import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    ReplyKeyboardMarkup,
    WebAppInfo,
)

from bot.languages import normalize_language


def support_contact_keyboard() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(inline_keyboard=[[
        InlineKeyboardButton(text="Shukurullox", url="https://t.me/httpstmeAttar_sh_uz")
    ]])


def start_inline_keyboard(webapp_url: str, language: str = "uz") -> InlineKeyboardMarkup:
    language = normalize_language(language)
    copy = {
        "uz": ("🛍 Do'konni ochish", "🌐 Tilni o'zgartirish"),
        "uz-Cyrl": ("🛍 Дўконни очиш", "🌐 Тилни ўзгартириш"),
        "ru": ("🛍 Открыть магазин", "🌐 Изменить язык"),
        "en": ("🛍 Open the store", "🌐 Change language"),
    }
    open_label, language_label = copy.get(language, copy["uz"])
    rows = []
    if webapp_url:
        rows.append([InlineKeyboardButton(
            text=open_label,
            web_app=WebAppInfo(url=webapp_url),
        )])
    rows.append([InlineKeyboardButton(
        text=language_label,
        callback_data="language:choose",
    )])
    rows.append(support_contact_keyboard().inline_keyboard[0])
    return InlineKeyboardMarkup(inline_keyboard=rows)


def main_menu_keyboard(
    webapp_url: str, *, is_admin: bool = False, is_courier: bool = False,
    language: str = "uz",
) -> ReplyKeyboardMarkup:
    language = normalize_language(language)
    copy = {
        "uz": ("🛒 Botda buyurtma", "📦 Buyurtmalarim", "🔁 Oxirgi buyurtma", "🌐 Til / Язык", "📞 Aloqa / Yordam"),
        "uz-Cyrl": ("🛒 Ботда буюртма", "📦 Буюртмаларим", "🔁 Охирги буюртма", "🌐 Тил / Язык", "📞 Алоқа / Ёрдам"),
        "ru": ("🛒 Заказать в боте", "📦 Мои заказы", "🔁 Повторить заказ", "🌐 Язык / Til", "📞 Контакты / Помощь"),
        "en": ("🛒 Order in bot", "📦 My orders", "🔁 Repeat last order", "🌐 Change language", "📞 Contact / Help"),
    }
    shop, orders, repeat, language_button, help_button = copy.get(language, copy["uz"])
    rows = [
        [KeyboardButton(text=shop)],
        [KeyboardButton(text=orders)],
        [KeyboardButton(text=repeat)],
        [KeyboardButton(text=language_button)],
        [KeyboardButton(text=help_button)],
    ]
    if is_admin:
        rows.append([KeyboardButton(text="⚙️ Mahsulotlar")])
    if is_courier:
        rows.append([KeyboardButton(text="🚚 Kuryer menyusi")])
    return ReplyKeyboardMarkup(
        keyboard=rows,
        resize_keyboard=True,
        is_persistent=True,
    )