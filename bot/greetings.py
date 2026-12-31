import html
import os
from datetime import datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from bot.languages import normalize_language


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
    language = normalize_language(language)
    greetings = {
        "uz": {"morning": "Xayrli tong", "day": "Xayrli kun", "night": "Xayrli kech"},
        "uz-Cyrl": {"morning": "Хайрли тонг", "day": "Хайрли кун", "night": "Хайрли кеч"},
        "ru": {"morning": "Доброе утро", "day": "Добрый день", "night": "Доброй ночи"},
        "en": {"morning": "Good morning", "day": "Good afternoon", "night": "Good evening"},
    }
    display_name = html.escape(name.strip(), quote=False)
    salutation = f"{greetings[language if language != 'zh' else 'uz'][period]}, {display_name}!" if display_name else f"{greetings[language if language != 'zh' else 'uz'][period]}!"

    copy = {
        "uz": ("Attar Alii'ga xush kelibsiz. O'zingizga mos iforni tanlang.", "Bizni kuzating:", "Buyurtma va savollar:"),
        "uz-Cyrl": ("Attar Alii'га хуш келибсиз. Ўзингизга мос ифорни танланг.", "Бизни кузатинг:", "Буюртма ва саволлар:"),
        "ru": ("Добро пожаловать в Attar Alii. Выберите аромат, который вам близок.", "Следите за нами:", "Заказы и вопросы:"),
        "en": ("Welcome to Attar Alii. Discover a fragrance that feels like yours.", "Follow us:", "Orders and support:"),
    }
    welcome, follow_label, contact_label = copy[language if language != "zh" else "uz"]
    return (
        f"🌿 <b>{salutation}</b>\n"
        f"{welcome}\n\n"
        f"<b>{follow_label}</b>\n"
        '📲 Telegram: <a href="https://t.me/Attar_sh_uz">t.me/Attar_sh_uz</a>\n'
        '📸 Instagram: <a href="https://www.instagram.com/attar_alii_uz/">@attar_alii_uz</a>\n\n'
        f"<b>{contact_label}</b>\n"
        "📞 <code>+998 93 199 59 10</code>"
    )