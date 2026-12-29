import html
import sqlite3
from contextlib import closing
from pathlib import Path

from aiogram import Bot, F, Router
from aiogram.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, KeyboardButton, Message, ReplyKeyboardMarkup

from bot.order_store import get_customer_by_telegram, get_delivery_order, is_admin, TENANT_ID, ensure_schema

router = Router(name="delivery")
_location_requests: dict[int, tuple[str, int]] = {}


async def _mark_delivered(database_path: Path, order_id: str) -> dict[str, object] | None:
    with closing(sqlite3.connect(database_path)) as connection:
        ensure_schema(connection)
        row = connection.execute(
            "SELECT status, telegram_id, user_id FROM orders WHERE tenant_id = ? AND order_id = ?",
            (TENANT_ID, order_id),
        ).fetchone()
        if row is None or row[0] in {"delivered", "cancelled"}:
            return None
        connection.execute(
            "UPDATE orders SET status = 'delivered' WHERE tenant_id = ? AND order_id = ?",
            (TENANT_ID, order_id),
        )
        connection.commit()
    return get_delivery_order(database_path, order_id)


@router.callback_query(F.data.startswith("delivery:"))
async def handle_delivery_action(callback: CallbackQuery, bot: Bot, database_path: Path) -> None:
    if not is_admin(database_path, callback.from_user.id):
        await callback.answer("Bu amal faqat admin uchun.", show_alert=True)
        return
    if callback.data is None:
        return
    parts = callback.data.split(":", 2)
    if len(parts) != 3:
        return
    _, action, order_id = parts
    order = get_delivery_order(database_path, order_id)
    if order is None:
        await callback.answer("Buyurtma topilmadi.", show_alert=True)
        return

    if action == "delivered":
        changed = await _mark_delivered(database_path, order_id)
        if changed is None:
            await callback.answer("Buyurtma allaqachon yakunlangan.", show_alert=True)
            return
        telegram_id = int(changed.get("customer_telegram_id") or 0)
        if telegram_id:
            profile = get_customer_by_telegram(database_path, telegram_id)
            language = str(profile.get("language", "uz") if profile else "uz")
            text = (
                "Ваш заказ доставлен. Заберите его, пожалуйста." if language == "ru"
                else "Buyurtmangiz yetkazildi. Iltimos, buyurtmangizni oling."
            )
            try:
                await bot.send_message(telegram_id, text)
            except Exception:
                pass
        await callback.answer("Buyurtma yetkazildi deb belgilandi.", show_alert=True)

    elif action == "location":
        telegram_id = int(order.get("customer_telegram_id") or 0)
        if not telegram_id:
            phone = str(order.get("phone") or "")
            await callback.answer(f"Website mijoz. Telefon: {phone}", show_alert=True)
            return
        _location_requests[telegram_id] = (order_id, callback.from_user.id)
        await bot.send_message(
            telegram_id,
            "Manzilingizni yuboring.",
            reply_markup=ReplyKeyboardMarkup(
                keyboard=[[KeyboardButton(text="Manzilni yuborish", request_location=True)]],
                resize_keyboard=True,
                one_time_keyboard=True,
            ),
        )
        await callback.answer("Mijozga manzil so'rovi yuborildi.")

    elif action == "cancel":
        with closing(sqlite3.connect(database_path)) as connection:
            ensure_schema(connection)
            connection.execute(
                "UPDATE orders SET status = 'cancelled' WHERE tenant_id = ? AND order_id = ? AND status != 'cancelled'",
                (TENANT_ID, order_id),
            )
            connection.commit()
        await callback.answer("Buyurtma bekor qilindi.", show_alert=True)


@router.message(F.location)
async def receive_requested_location(message: Message, bot: Bot, database_path: Path) -> None:
    telegram_id = message.from_user.id if message.from_user else 0
    request = _location_requests.pop(telegram_id, None)
    if request is None:
        return
    order_id, admin_id = request
    location = message.location
    if location is None:
        return
    lat = location.latitude
    lng = location.longitude
    with closing(sqlite3.connect(database_path)) as connection:
        ensure_schema(connection)
        connection.execute(
            "UPDATE orders SET lat = ?, lng = ? WHERE tenant_id = ? AND order_id = ?",
            (lat, lng, TENANT_ID, order_id),
        )
        connection.commit()
    await bot.send_location(admin_id, latitude=lat, longitude=lng)
    await bot.send_message(admin_id, f"Buyurtma #{html.escape(order_id)} manzili")
