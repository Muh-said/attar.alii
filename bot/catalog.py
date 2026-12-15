import json
from pathlib import Path
from typing import TypedDict


class Product(TypedDict):
    name: str
    price: int
    prices: dict[str, int]
    gender: str | None
    description: str
    image: str


_PRODUCT_DATA = json.loads(Path(__file__).with_name("products.json").read_text(encoding="utf-8"))
PRODUCTS: dict[str, Product] = {
    item["id"]: {
        "name": item["name"],
        "price": item["prices"]["10"],
        "prices": item["prices"],
        "gender": item["gender"],
        "description": "",
        "image": item["image"],
    }
    for item in _PRODUCT_DATA
}