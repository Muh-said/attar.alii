import html
import os
from datetime import datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


def greeting_period(
    now: datetime | None = None,
    timezone_name: str | None = None,
) -> str:
    try:
        timezone = ZoneInfo(timezone_name or os.getenv("BUSINESS_TIMEZONE", "Asia/Tashkent"))
    except ZoneInfoNotFoundError:
        timezone = ZoneInfo("Asia/Tashkent")

    local_now = datetime.now(timezone) if now is None else now
    if local_now.tzinfo is None:
        local_now = local_now.replace(tzinfo=timezone)
    else:
        local_now = local_now.astimezone(timezone)

    if 1 <= local_now.hour < 9:
        return "morning"
    if 9 <= local_now.hour < 13:
        return "day"
    return "night"


def build_greeting_message(
    name: str,
    language: str,
    now: datetime | None = None,
    timezone_name: str | None = None,
) -> str:
    period = greeting_period(now, timezone_name)
    russian = language == "ru"
    greetings = {
        "morning": "Доброе утро" if russian else "Xayrli tong",
        "day": "Добрый день" if russian else "Xayrli kun",
        "night": "Доброй ночи" if russian else "Xayrli kech",
    }
    display_name = html.escape(name.strip(), quote=False)
    salutation = f"{greetings[period]}, {display_name}!" if display_name else f"{greetings[period]}!"

    if russian:
        return (
            f"🌿 <b>{salutation}</b>\n"
            "Добро пожаловать в Attar Alii. Выберите свой аромат в меню.\n\n"
            "<b>Подписывайтесь на нас:</b>\n"
            '📲 Telegram: <a href="https://t.me/Attar_sh_uz">t.me/Attar_sh_uz</a>\n'
            '📸 Instagram: <a href="https://www.instagram.com/attar_alii_uz/">@attar_alii_uz</a>\n\n'
            "<b>Заказы и вопросы:</b>\n"
            "📞 <code>+998 93 199 59 10</code>"
        )

    return (
        f"🌿 <b>{salutation}</b>\n"
        "Attar Alii'ga xush kelibsiz. O'zingizga mos iforni menyudan tanlang.\n\n"
        "<b>Bizni kuzating:</b>\n"
        '📲 Telegram: <a href="https://t.me/Attar_sh_uz">t.me/Attar_sh_uz</a>\n'
        '📸 Instagram: <a href="https://www.instagram.com/attar_alii_uz/">@attar_alii_uz</a>\n\n'
        "<b>Buyurtma va savollar:</b>\n"
        "📞 <code>+998 93 199 59 10</code>"
    )