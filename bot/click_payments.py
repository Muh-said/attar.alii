import hashlib
import os
import re
import time
from dataclasses import dataclass

from aiohttp import ClientError, ClientSession, ClientTimeout

CLICK_API = "https://api.click.uz/v2/merchant"
_PHONE_DIGITS = re.compile(r"^\+?998\d{9}$")


@dataclass(frozen=True)
class ClickMerchantConfig:
    service_id: int
    merchant_user_id: str
    secret_key: str


class ClickPaymentError(RuntimeError):
    pass


def click_merchant_config() -> ClickMerchantConfig | None:
    raw_service_id = os.getenv("CLICK_SERVICE_ID", "").strip()
    merchant_user_id = os.getenv("CLICK_MERCHANT_USER_ID", "").strip()
    secret_key = os.getenv("CLICK_SECRET_KEY", "").strip()
    try:
        service_id = int(raw_service_id)
    except ValueError:
        return None
    if service_id <= 0 or not merchant_user_id or not secret_key:
        return None
    return ClickMerchantConfig(service_id, merchant_user_id, secret_key)


def _auth_header(config: ClickMerchantConfig, timestamp: int) -> str:
    digest = hashlib.sha1(f"{timestamp}{config.secret_key}".encode("utf-8")).hexdigest()
    return f"{config.merchant_user_id}:{digest}:{timestamp}"


def _normalize_phone(phone: str) -> str:
    digits = "".join(character for character in phone if character.isdigit())
    if len(digits) == 9:
        digits = "998" + digits
    if not _PHONE_DIGITS.fullmatch(digits):
        raise ClickPaymentError("Click invoice uchun +998 telefon raqami kerak.")
    return digits.removeprefix("+")


async def create_invoice(merchant_trans_id: str, amount: int, phone: str) -> int:
    config = click_merchant_config()
    if config is None:
        raise ClickPaymentError("Click merchant sozlamalari mavjud emas.")
    if not merchant_trans_id or amount <= 0:
        raise ClickPaymentError("Click invoice ma'lumotlari yaroqsiz.")

    timestamp = int(time.time())
    timeout = ClientTimeout(total=20)
    try:
        async with ClientSession(timeout=timeout) as session:
            async with session.post(
                f"{CLICK_API}/invoice/create",
                headers={
                    "Accept": "application/json",
                    "Content-Type": "application/json",
                    "Auth": _auth_header(config, timestamp),
                },
                json={
                    "service_id": config.service_id,
                    "amount": amount,
                    "phone_number": _normalize_phone(phone),
                    "merchant_trans_id": merchant_trans_id,
                },
            ) as response:
                result = await response.json(content_type=None)
                if response.status >= 400:
                    raise ClickPaymentError("Click invoice yaratilmadi.")
    except (ClientError, TimeoutError, ValueError) as exc:
        if isinstance(exc, ClickPaymentError):
            raise
        raise ClickPaymentError("Click bilan bog'lanib bo'lmadi.") from exc

    invoice_id = result.get("invoice_id") if isinstance(result, dict) else None
    error_code = result.get("error_code") if isinstance(result, dict) else None
    if error_code != 0 or isinstance(invoice_id, bool) or not isinstance(invoice_id, int) or invoice_id <= 0:
        raise ClickPaymentError("Click invoice javobi yaroqsiz.")
    return invoice_id


async def get_invoice_status(invoice_id: int) -> int:
    config = click_merchant_config()
    if config is None or invoice_id <= 0:
        raise ClickPaymentError("Click invoice sozlamasi yoki raqami yaroqsiz.")
    timestamp = int(time.time())
    timeout = ClientTimeout(total=15)
    try:
        async with ClientSession(timeout=timeout) as session:
            async with session.get(
                f"{CLICK_API}/invoice/status/{config.service_id}/{invoice_id}",
                headers={
                    "Accept": "application/json",
                    "Auth": _auth_header(config, timestamp),
                },
            ) as response:
                result = await response.json(content_type=None)
                if response.status >= 400:
                    raise ClickPaymentError("Click invoice holatini tekshirib bo'lmadi.")
    except (ClientError, TimeoutError, ValueError) as exc:
        if isinstance(exc, ClickPaymentError):
            raise
        raise ClickPaymentError("Click bilan bog'lanib bo'lmadi.") from exc

    if not isinstance(result, dict) or result.get("error_code") != 0:
        raise ClickPaymentError("Click invoice holati yaroqsiz.")
    status = result.get("invoice_status")
    if isinstance(status, bool) or not isinstance(status, int):
        raise ClickPaymentError("Click invoice holati topilmadi.")
    return status