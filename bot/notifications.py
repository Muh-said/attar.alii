import html
import json
import logging
from pathlib import Path
from typing import Any
from urllib.parse import urlencode

from aiogram import Bot
from aiogram.types import (
    FSInputFile,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
)

from bot.order_store import format_order
from bot.order_actions import admin_order_keyboard
from bot.languages import normalize_language
from bot.orders import Order, format_price

logger = logging.getLogger("attar_bot.notifications")
WEBAPP_ROOT = Path(__file__).resolve().parents[1] / "webapp"


def format_customer_order_confirmation(
    order_id: str, order: dict[str, Any], language: str
) -> str:
    language = normalize_language(language)
    copy = {
        "uz": {
            "accepted": "✅ Buyurtmangiz qabul qilindi",
            "received": "🕓 Buyurtmangiz ro'yxatga olindi",
            "items": "Mahsulotlar",
            "delivery": "Yetkazib berish",
            "pickup": "Olib ketish",
            "free": "Bepul",
            "payment": "To'lov",
            "customer": "Mijoz",
            "phone": "Telefon",
            "address": "Manzil",
            "note": "Izoh",
            "total": "Jami",
            "receipt": "Qabul qilganda",
            "telegram": "Telegram Payments",
            "click": "Click",
            "pending": "Click to'lovi tasdiqlanishi kutilmoqda.",
            "currency": "so'm",
        },
        "uz-Cyrl": {
            "accepted": "✅ Буюртмангиз қабул қилинди",
            "received": "🕓 Буюртмангиз рўйхатга олинди",
            "items": "Маҳсулотлар",
            "delivery": "Етказиб бериш",
            "pickup": "Олиб кетиш",
            "free": "Бепул",
            "payment": "Тўлов",
            "customer": "Мижоз",
            "phone": "Телефон",
            "address": "Манзил",
            "note": "Изоҳ",
            "total": "Жами",
            "receipt": "Қабул қилганда",
            "telegram": "Telegram Payments",
            "click": "Click",
            "pending": "Click тўлови тасдиқланиши кутилмоқда.",
            "currency": "сўм",
        },
        "ru": {
            "accepted": "✅ Ваш заказ принят",
            "received": "🕓 Ваш заказ зарегистрирован",
            "items": "Товары",
            "delivery": "Доставка",
            "pickup": "Самовывоз",
            "free": "Бесплатно",
            "payment": "Оплата",
            "customer": "Покупатель",
            "phone": "Телефон",
            "address": "Адрес",
            "note": "Комментарий",
            "total": "Итого",
            "receipt": "При получении",
            "telegram": "Telegram Payments",
            "click": "Click",
            "pending": "Ожидается подтверждение оплаты Click.",
            "currency": "сум",
        },
        "en": {
            "accepted": "✅ Your order is confirmed",
            "received": "🕓 Your order has been registered",
            "items": "Items",
            "delivery": "Delivery",
            "pickup": "Pickup",
            "free": "Free",
            "payment": "Payment",
            "customer": "Customer",
            "phone": "Phone",
            "address": "Address",
            "note": "Note",
            "total": "Total",
            "receipt": "On receipt",
            "telegram": "Telegram Payments",
            "click": "Click",
            "pending": "Click payment confirmation is pending.",
            "currency": "UZS",
        },
    }
    labels = copy.get(language, copy["uz"])
    try:
        raw_items = json.loads(str(order.get("items_json", "[]")))
    except (TypeError, json.JSONDecodeError):
        raw_items = []
    item_lines = []
    if isinstance(raw_items, list):
        for item in raw_items:
            if not isinstance(item, dict):
                continue
            try:
                quantity = int(item.get("quantity", 0))
                size_ml = int(item.get("size_ml", 10))
                line_total = int(item.get("unit_price", 0)) * quantity
            except (TypeError, ValueError):
                continue
            if quantity <= 0:
                continue
            item_lines.append(
                f"• {html.escape(str(item.get('name', '')))} · {size_ml} ml × {quantity} = "
                f"{format_price(line_total)} {labels['currency']}"
            )
    if not item_lines:
        item_lines.append("• —")

    payment_labels = {
        "on_receipt": labels["receipt"],
        "telegram": labels["telegram"],
        "click": labels["click"],
    }
    is_delivery = order.get("fulfillment") == "delivery"
    title = labels["received"] if order.get("payment_method") == "click" else labels["accepted"]
    details = [
        f"<b>{title}</b>",
        f"№ <code>{html.escape(order_id)}</code>",
        "",
        f"{labels['customer']}: {html.escape(str(order.get('customer_name', '')))}",
        f"{labels['phone']}: {html.escape(str(order.get('order_phone') or order.get('phone', '')))}",
        f"<b>{labels['items']}:</b>",
        *item_lines,
        f"{labels['payment']}: {payment_labels.get(str(order.get('payment_method')), html.escape(str(order.get('payment_method', ''))))}",
        f"{labels['delivery']}: {labels['free']}" if is_delivery else labels["pickup"],
    ]
    if order.get("address"):
        details.append(f"{labels['address']}: {html.escape(str(order['address']))}")
    if order.get("note"):
        details.append(f"{labels['note']}: {html.escape(str(order['note']))}")
    if order.get("payment_method") == "click":
        details.append(labels["pending"])
    details.extend([
        "",
        f"<b>{labels['total']}: {format_price(int(order.get('total', 0)))} {labels['currency']}</b>",
    ])
    return "\n".join(details)


def parse_admin_chat_ids(admin_chat_ids: str) -> list[int]:
    parsed: list[int] = []
    for value in admin_chat_ids.split(","):
        value = value.strip()
        if not value:
            continue
        try:
            chat_id = int(value)
        except ValueError:
            logger.error("Ignoring non-numeric ADMIN_CHAT_ID entry.")
            continue
        if chat_id not in parsed:
            parsed.append(chat_id)
    return parsed


def _order_keyboard(order_id: str, order: Order) -> InlineKeyboardMarkup:
    if order.payment_method == "click":
        return InlineKeyboardMarkup(inline_keyboard=[[
            InlineKeyboardButton(text="✅ To'lov tasdiqlandi", callback_data=f"pay:ok:{order_id}"),
            InlineKeyboardButton(text="❌ To'lov qilinmadi", callback_data=f"pay:no:{order_id}"),
        ]])
    rows = [[InlineKeyboardButton(text="Yetkazib berildi", callback_data=f"delivery:delivered:{order_id}")]]
    if order.fulfillment == "delivery":
        rows.append([InlineKeyboardButton(text="Manzilni so'rash", callback_data=f"delivery:location:{order_id}")])
        if order.lat is not None and order.lng is not None:
            rows.append([InlineKeyboardButton(
                text="Google Maps'da ochish",
                url=f"https://www.google.com/maps/dir/?api=1&destination={order.lat},{order.lng}",
            )])
        elif order.address:
            rows.append([InlineKeyboardButton(
                text="Google Maps'da ochish",
                url=f"https://www.google.com/maps/search/?{urlencode({'api': '1', 'query': order.address})}",
            )])
    rows.append([InlineKeyboardButton(text="Bekor qilish", callback_data=f"delivery:cancel:{order_id}")])
    return InlineKeyboardMarkup(inline_keyboard=rows)


def _photo_source(image_ref: str) -> FSInputFile | str | None:
    reference = image_ref.strip()
    if not reference:
        return None
    if reference.startswith("/assets/"):
        webapp_root = WEBAPP_ROOT.resolve()
        image_path = (webapp_root / reference.removeprefix("/assets/")).resolve()
        try:
            image_path.relative_to(webapp_root)
        except ValueError:
            return None
        return FSInputFile(image_path) if image_path.is_file() else None
    return reference


def _order_photo_source(order: Order) -> FSInputFile | str | None:
    seen_product_ids: set[str] = set()
    for line in order.lines:
        if line.product_id in seen_product_ids:
            continue
        seen_product_ids.add(line.product_id)
        source = _photo_source(line.image_ref)
        if source is not None:
            return source
    return None


async def notify_admin(
    bot: Bot,
    admin_chat_id: str,
    order_id: str,
    order: Order,
    telegram_id: int | None,
    telegram_username: str = "",
) -> bool:
    chat_ids = parse_admin_chat_ids(admin_chat_id)
    if not chat_ids:
        logger.error(
            "ADMIN_CHAT_ID has no valid entries; order #%s was saved but not sent to an admin.",
            order_id,
        )
        return False

    any_notified = False
    for chat_id in chat_ids:
        order_text = format_order(order_id, order, telegram_id, telegram_username)
        try:
            photo = _order_photo_source(order)
            if photo is None:
                raise ValueError("No product photo is available for this order.")
            if len(order_text) <= 1024:
                await bot.send_photo(
                    chat_id,
                    photo=photo,
                    caption=order_text,
                    parse_mode="HTML",
                    reply_markup=_order_keyboard(order_id, order),
                )
            else:
                await bot.send_photo(chat_id, photo=photo)
                await bot.send_message(
                    chat_id,
                    order_text,
                    parse_mode="HTML",
                    reply_markup=_order_keyboard(order_id, order),
                )
        except Exception:
            logger.exception(
                "Could not deliver the consolidated photo notification for order #%s; "
                "falling back to a text notification.",
                order_id,
            )
            try:
                await bot.send_message(
                    chat_id,
                    order_text,
                    parse_mode="HTML",
                    reply_markup=_order_keyboard(order_id, order),
                )
            except Exception:
                logger.exception(
                    "Could not deliver order #%s to one configured admin chat. "
                    "Ensure the admin has started this bot and the ID is correct.",
                    order_id,
                )
            else:
                any_notified = True
        else:
            any_notified = True
    return any_notified