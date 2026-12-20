import re
from dataclasses import dataclass


_PRICE_PATTERN = re.compile(
    r"(?<!\d)(?P<size>100|50|30|20|10)[ \t]*(?:ml|мл)(?![A-Za-zА-Яа-яЁё])"
    r"[ \t]*(?:[:\-–—.]?[ \t]*)(?P<price>\d(?:[\d \t.,]*\d)?)",
    re.IGNORECASE,
)
_NAME_PATTERN = re.compile(
    r"^\s*[\W_]*(?:parfum|nomi|aromat|mahsulot(?:\s+nomi)?)"
    r"\s*[:\-–—]\s*(?P<name>.+?)\s*$",
    re.IGNORECASE,
)
_GENDER_PATTERN = re.compile(
    r"\b(?:jins|gender|kimga\s+mo['’`]?ljallangan)\s*:\s*(?P<value>[^\n]+)",
    re.IGNORECASE,
)
_METADATA_PATTERN = re.compile(
    r"^(?:jins|gender|brend|brand|davlat|country|chiqarilgan|parfyumer|"
    r"oilasi|xushbo['’`]?y\s+notalar|hajm|narx|quyib\s+berish|"
    r"yetkazib\s+berish|buyurtma|telefon|instagram|obuna|mu\w+rojat)",
    re.IGNORECASE,
)
_NON_PRODUCT_PATTERN = re.compile(
    r"^(?:attar\s+alii|haqiqiy\s+sifat|siz\s+uchun|har\s+bir\s+mijoz|"
    r"iforning\s+san['’`]?ati|do['’`]?stingizga|obuna\s+bo['’`]?ling)",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class ParsedChannelProduct:
    name: str
    prices: dict[str, int]
    gender: str | None
    description: str


def _clean_line(line: str) -> str:
    line = re.sub(r"https?://\S+", "", line).strip()
    return re.sub(r"^[\W_]+", "", line, flags=re.UNICODE).strip(" \t-–—:·")


def _product_name(text: str) -> str | None:
    lines = text.splitlines()
    for line in lines:
        match = _NAME_PATTERN.match(line.strip())
        if match:
            name = _clean_line(match.group("name"))
            if name and len(name) <= 100:
                return name

    candidates: list[str] = []
    for raw_line in lines:
        line = _clean_line(raw_line)
        if not line:
            continue
        if _PRICE_PATTERN.search(raw_line) or _METADATA_PATTERN.match(line):
            break
        if _NON_PRODUCT_PATTERN.match(line):
            continue
        if len(line) > 90 or len(line.split()) > 9 or re.search(r"[.!?]$", line):
            break
        if re.search(r"[A-Za-zА-Яа-яЁё]", line):
            candidates.append(line)
            if len(candidates) == 2:
                break

    if not candidates:
        return None
    first = candidates[0]
    if len(candidates) > 1 and first.isupper():
        return f"{first} {candidates[1]}"[:100]
    return first[:100]


def _gender(text: str) -> str | None:
    match = _GENDER_PATTERN.search(text)
    value = match.group("value") if match else text
    normalized = value.casefold()
    if re.search(r"unisex|unis[e]?ks|унисекс", normalized) or re.search(
        r"(?:erkaklar?|men|мужчин\w*)\s*(?:va|\/|&|and)\s*"
        r"(?:ayollar?|women|женщин\w*)",
        normalized,
    ):
        return "unisex"
    if re.search(r"erkak(?:lar)?|\bmen\b|мужчин", normalized):
        return "men"
    if re.search(r"ayol(?:lar)?|\bwomen\b|женщин", normalized):
        return "women"
    return None


def parse_channel_product(text: str) -> ParsedChannelProduct | None:
    if not isinstance(text, str) or not text.strip():
        return None

    prices: dict[str, int] = {}
    for match in _PRICE_PATTERN.finditer(text):
        price = int(re.sub(r"\D", "", match.group("price")))
        if 0 < price <= 100_000_000:
            prices[match.group("size")] = price
    if not prices:
        return None

    name = _product_name(text)
    if not name:
        return None

    description_lines = []
    for line in text.splitlines():
        clean = _clean_line(line)
        if not clean or _PRICE_PATTERN.search(line) or _METADATA_PATTERN.match(clean):
            continue
        if clean.casefold() == name.casefold() or _NON_PRODUCT_PATTERN.match(clean):
            continue
        description_lines.append(clean)
    description = "\n".join(description_lines)[:1000]
    return ParsedChannelProduct(name, prices, _gender(text), description)
