import re
import math
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from bot.catalog import PRODUCTS

PHONE_PATTERN = re.compile(r"^[+0-9()\- ]{9,20}$")
PAYMENT_METHODS = {"on_receipt", "telegram"}


@dataclass(frozen=True)
class OrderLine:
    product_id: str
    name: str
    quantity: int
    unit_price: int
    size_ml: int = 10
    image_ref: str = ""


@dataclass(frozen=True)
class Order:
    customer_name: str
    phone: str
    fulfillment: str
    address: str
    note: str
    lines: tuple[OrderLine, ...]
    total: int
    payment_method: str = "on_receipt"
    lat: float | None = None
    lng: float | None = None
    loyalty_reward: bool = False


class InvalidOrder(ValueError):
    pass


def format_price(amount: int) -> str:
    return f"{amount:,}".replace(",", " ")


def format_delivery_address(address: Any, house_number: Any) -> str:
    if not isinstance(address, str) or not isinstance(house_number, str):
        raise ValueError("Manzil va uy raqamini matn ko'rinishida kiriting.")
    address = address.strip()
    house_number = house_number.strip()
    if not address:
        raise ValueError("Ko'cha, mahalla va mo'ljalni kiriting.")
    if not 1 <= len(house_number) <= 30:
        raise ValueError("Uy raqamini 1 dan 30 belgigacha kiriting.")
    result = f"{address}, uy {house_number}" if address else f"Uy {house_number}"
    if len(result) > 250:
        raise ValueError("Manzil 250 belgidan oshmasligi kerak.")
    return result


def build_order(
    payload: Any,
    telegram_name: str = "",
    products: Mapping[str, Any] | None = None,
) -> Order:
    if not isinstance(payload, dict):
        raise InvalidOrder("Buyurtma ma'lumotlari noto'g'ri.")

    items = payload.get("items", [])
    nabors = payload.get("nabors", [])
    catalog = products if products is not None else PRODUCTS
    if not isinstance(items, list) or not isinstance(nabors, list):
        raise InvalidOrder("Savat bo'sh yoki mahsulotlar ro'yxati noto'g'ri.")
    if (not items and not nabors) or len(items) > len(catalog) * 5 or len(nabors) > 10:
        raise InvalidOrder("Savat bo'sh yoki mahsulotlar ro'yxati noto'g'ri.")

    lines: list[OrderLine] = []
    seen: set[tuple[str, int]] = set()
    for item in items:
        if not isinstance(item, dict):
            raise InvalidOrder("Mahsulot ma'lumotlari noto'g'ri.")
        product_id = item.get("id")
        quantity = item.get("quantity")
        size_ml = item.get("size_ml", 10)
        if not isinstance(product_id, str) or product_id not in catalog:
            raise InvalidOrder("Savatda noma'lum yoki takrorlangan mahsulot bor.")
        if isinstance(quantity, bool) or not isinstance(quantity, int) or not 1 <= quantity <= 20:
            raise InvalidOrder("Mahsulot soni 1 dan 20 gacha bo'lishi kerak.")
        if isinstance(size_ml, bool) or not isinstance(size_ml, int):
            raise InvalidOrder("Atir hajmini tanlang.")
        variant = (product_id, size_ml)
        if variant in seen:
            raise InvalidOrder("Savatda takrorlangan hajm bor.")
        product = catalog[product_id]
        if product.get("is_available", True) is False:
            raise InvalidOrder("Tanlangan mahsulot hozir mavjud emas.")
        prices = product.get("prices", {})
        if not isinstance(prices, Mapping) or str(size_ml) not in prices:
            raise InvalidOrder("Tanlangan hajm bu mahsulot uchun mavjud emas.")
        price = prices[str(size_ml)]
        if isinstance(price, bool) or not isinstance(price, int) or price <= 0:
            raise InvalidOrder("Tanlangan hajm narxi noto'g'ri.")
        seen.add(variant)
        lines.append(
            OrderLine(
                product_id=product_id,
                name=product["name"],
                quantity=quantity,
                unit_price=price,
                size_ml=size_ml,
                    image_ref=str(
                        product.get("photo_file_id")
                        or product.get("image")
                        or PRODUCTS.get(product_id, {}).get("image", "")
                    ),
            )
        )

    for nabor in nabors:
        if not isinstance(nabor, dict):
            raise InvalidOrder("Nabor ma'lumotlari noto'g'ri.")
        paid_ids = nabor.get("paid_ids")
        free_id = nabor.get("free_id")
        if (
            not isinstance(paid_ids, list)
            or len(paid_ids) != 5
            or any(not isinstance(pid, str) or pid not in catalog for pid in paid_ids)
            or len(set(paid_ids)) != 5
            or not isinstance(free_id, str)
            or free_id not in catalog
            or free_id in paid_ids
        ):
            raise InvalidOrder("Nabor uchun 5 ta har xil 10 ml va 1 ta tekin atir tanlang.")
        if any(
            catalog[product_id].get("is_available", True) is False
            for product_id in [*paid_ids, free_id]
        ):
            raise InvalidOrder("Nabordagi mahsulotlardan biri hozir mavjud emas.")
        for pid in paid_ids:
            product = catalog[pid]
            price_10 = product.get("prices", {}).get("10")
            if isinstance(price_10, bool) or not isinstance(price_10, int) or price_10 <= 0:
                raise InvalidOrder("Nabor atiri uchun 10 ml narxi topilmadi.")
            lines.append(
                OrderLine(
                    product_id=pid,
                    name=f"{product['name']} (Nabor)",
                    quantity=1,
                    unit_price=price_10,
                    size_ml=10,
                            image_ref=str(
                                product.get("photo_file_id")
                                or product.get("image")
                                or PRODUCTS.get(pid, {}).get("image", "")
                            ),
                )
            )
        free_product = catalog[free_id]
        free_price_10 = free_product.get("prices", {}).get("10")
        if isinstance(free_price_10, bool) or not isinstance(free_price_10, int) or free_price_10 <= 0:
            raise InvalidOrder("Tekin atir uchun 10 ml narxi topilmadi.")
        lines.append(
            OrderLine(
                product_id=free_id,
                name=f"{free_product['name']} (Nabor Tekin)",
                quantity=1,
                unit_price=0,
                size_ml=10,
                            image_ref=str(
                                free_product.get("photo_file_id")
                                or free_product.get("image")
                                or PRODUCTS.get(free_id, {}).get("image", "")
                            ),
            )
        )

    customer_name = payload.get("name") or telegram_name
    phone = payload.get("phone")
    fulfillment = payload.get("fulfillment")
    address = payload.get("address", "")
    note = payload.get("note", "")
    payment_method = payload.get("payment_method", "on_receipt")
    lat = payload.get("lat")
    lng = payload.get("lng")
    if not isinstance(payment_method, str) or payment_method not in PAYMENT_METHODS:
        raise InvalidOrder("To'lov usulini tanlang.")
    if not isinstance(customer_name, str) or not customer_name.strip() or len(customer_name) > 80:
        raise InvalidOrder("Ismni to'g'ri kiriting.")
    if not isinstance(phone, str) or not PHONE_PATTERN.fullmatch(phone.strip()):
        raise InvalidOrder("Telefon raqamni to'g'ri kiriting.")
    if not isinstance(fulfillment, str) or fulfillment not in {"pickup", "delivery"}:
        raise InvalidOrder("Olib ketish yoki yetkazib berishni tanlang.")
    if not isinstance(address, str) or len(address) > 250:
        raise InvalidOrder("Manzil juda uzun.")
    if fulfillment == "delivery" and not address.strip():
        raise InvalidOrder("Yetkazib berish manzilini kiriting.")
    if (lat is None) != (lng is None):
        raise InvalidOrder("Joylashuv koordinatalari to'liq emas.")
    if lat is not None and (
        isinstance(lat, bool) or isinstance(lng, bool)
        or not isinstance(lat, (int, float)) or not isinstance(lng, (int, float))
        or not math.isfinite(lat) or not math.isfinite(lng)
        or not -90 <= lat <= 90 or not -180 <= lng <= 180
    ):
        raise InvalidOrder("Joylashuv koordinatalari noto'g'ri.")
    if not isinstance(note, str) or len(note) > 300:
        raise InvalidOrder("Izoh 300 belgidan oshmasligi kerak.")

    total = sum(line.unit_price * line.quantity for line in lines)
    return Order(
        customer_name=customer_name.strip(),
        phone=phone.strip(),
        fulfillment=fulfillment,
        address=address.strip(),
        note=note.strip(),
        lines=tuple(lines),
        total=total,
        payment_method=payment_method,
        lat=float(lat) if lat is not None else None,
        lng=float(lng) if lng is not None else None,
    )