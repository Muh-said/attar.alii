import logging
from pathlib import Path

from aiogram import Bot
from aiogram.types import (
    FSInputFile,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
)

from bot.order_store import format_order
from bot.order_actions import admin_order_keyboard
from bot.orders import Order

logger = logging.getLogger("attar_bot.notifications")
WEBAPP_ROOT = Path(__file__).resolve().parents[1] / "webapp"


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