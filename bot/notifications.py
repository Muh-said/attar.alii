import logging
from pathlib import Path

from aiogram import Bot
from aiogram.types import (
    FSInputFile,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    InputMediaPhoto,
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
    keyboard = admin_order_keyboard(order_id)
    rows = [list(row) for row in keyboard.inline_keyboard]
    if order.fulfillment == "delivery" and order.lat is not None and order.lng is not None:
        rows.append([InlineKeyboardButton(
            text="📍 Google Maps",
            url=f"https://www.google.com/maps/search/?api=1&query={order.lat},{order.lng}",
        )])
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


def _order_photo_sources(order: Order) -> list[FSInputFile | str]:
    sources: list[FSInputFile | str] = []
    seen_product_ids: set[str] = set()
    for line in order.lines:
        if line.product_id in seen_product_ids:
            continue
        seen_product_ids.add(line.product_id)
        source = _photo_source(line.image_ref)
        if source is not None:
            sources.append(source)
    return sources


async def _send_order_photos(bot: Bot, chat_id: int, order_id: str, order: Order) -> bool:
    photos = _order_photo_sources(order)
    if not photos:
        logger.error("No product photos are available for order #%s.", order_id)
        return False

    caption = f"🧴 <b>Маҳсулотлар буюртма #{order_id}</b>"
    if len(photos) == 1:
        await bot.send_photo(
            chat_id,
            photo=photos[0],
            caption=caption,
            parse_mode="HTML",
        )
        return True

    groups = [photos[index:index + 10] for index in range(0, len(photos), 10)]
    for group_index, group in enumerate(groups, start=1):
        group_caption = caption if group_index == 1 else f"{caption} ({group_index}/{len(groups)})"
        media = [
            InputMediaPhoto(
                media=photo,
                caption=group_caption if index == 0 else None,
                parse_mode="HTML" if index == 0 else None,
            )
            for index, photo in enumerate(group)
        ]
        if len(media) == 1:
            await bot.send_photo(
                chat_id,
                photo=media[0].media,
                caption=media[0].caption,
                parse_mode=media[0].parse_mode,
            )
        else:
            await bot.send_media_group(chat_id, media=media)
    return True


async def notify_admin(
    bot: Bot,
    admin_chat_id: str,
    order_id: str,
    order: Order,
    telegram_id: int,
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
        photo_sent = False
        try:
            photo_sent = await _send_order_photos(bot, chat_id, order_id, order)
        except Exception:
            logger.exception("Could not deliver product photos for order #%s.", order_id)
        try:
            await bot.send_message(
                chat_id,
                format_order(order_id, order, telegram_id),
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
            any_notified = photo_sent or any_notified
    return any_notified