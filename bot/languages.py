LANGUAGE_LABELS = {
    "uz": "O'zbekcha",
    "uz-Cyrl": "Кириллча",
    "ru": "Русский",
    "en": "English",
}


def normalize_language(language: object, default: str = "uz") -> str:
    value = str(language or "").strip().replace("_", "-").casefold()
    normalized = {
        "uz": "uz",
        "uz-latn": "uz",
        "uz-cyrl": "uz-Cyrl",
        "ru": "ru",
        "ru-ru": "ru",
        "en": "en",
        "en-us": "en",
        "en-gb": "en",
        "zh": "zh",
    }.get(value)
    return normalized or default