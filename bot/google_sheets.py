import asyncio
import json
import logging
import os
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote
from zoneinfo import ZoneInfo

import requests
from dotenv import load_dotenv
from google.auth.transport.requests import AuthorizedSession
from google.oauth2.service_account import Credentials
from bot.orders import Order

load_dotenv()

SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets"
SHEET_WEBHOOK_URL = os.getenv("GOOGLE_SHEETS_WEBHOOK_URL", "").strip()
SALE_SELLER = os.getenv("SALE_SELLER_NAME", "Telegram bot").strip() or "Telegram bot"
SCOPES = ["https://www.googleapis.com/auth/spreadsheets"]
TASHKENT = ZoneInfo("Asia/Tashkent")
logger = logging.getLogger(__name__)
_sync_lock = asyncio.Lock()
_sheets_config_warning_logged = False
REPORT_HEADERS = {
    "Kunlik hisobot": [
        "Buyurtma ID",
        "Olingan vaqt",
        "Narxi (so'm)",
        "Mijoz ismi",
        "Telefon raqami",
    ],
    "Haftalik hisobot": [
        "Buyurtma ID",
        "Hafta",
        "Olingan vaqt",
        "Narxi (so'm)",
        "Mijoz ismi",
        "Telefon raqami",
    ],
    "Oylik hisobot": [
        "Buyurtma ID",
        "Oy",
        "Olingan vaqt",
        "Narxi (so'm)",
        "Mijoz ismi",
        "Telefon raqami",
    ],
    "Sotuvlar": [
        "Yozuv ID",
        "Buyurtma ID",
        "Olingan vaqt",
        "Mahsulot",
        "Hajm (ml)",
        "Soni",
        "Bir dona narxi (so'm)",
        "Qator jami (so'm)",
        "Buyurtma jami (so'm)",
        "Mijoz ismi",
        "Telefon raqami",
        "To'lov usuli",
        "To'lov holati",
    ],
}


class GoogleSheetsConfigurationError(ValueError):
    pass


def send_sale_to_sheet(items: list[dict[str, Any]], telegram_info: str = "") -> bool:
    if not items:
        return False
    if not SHEET_WEBHOOK_URL:
        logger.debug("Skipping optional sales webhook because it is not configured")
        return False
    try:
        cleaned_items = []
        for item in items:
            name = str(item.get("name", "")).strip()
            quantity = int(item.get("qty", 1))
            price = float(item.get("price", 0))
            if not name or quantity <= 0 or price < 0:
                return False
            cleaned_items.append({"name": name, "qty": quantity, "price": price})
        products_str = ", ".join(item["name"] for item in cleaned_items)
        quantities_str = ", ".join(str(item["qty"]) for item in cleaned_items)
        unit_prices_str = ", ".join(
            str(int(item["price"])) if item["price"].is_integer() else str(item["price"])
            for item in cleaned_items
        )
        total_raw = sum(item["qty"] * item["price"] for item in cleaned_items)
        total_value = int(total_raw) if total_raw.is_integer() else round(total_raw, 2)
        payload = {
            "products": products_str,
            "quantities": quantities_str,
            "unit_prices": unit_prices_str,
            "total_price": total_value,
            "telegram_info": str(telegram_info).strip(),
        }
        response = requests.post(SHEET_WEBHOOK_URL, json=payload, timeout=15)
        response.raise_for_status()
        success = response.json().get("status") == "ok"
        if not success:
            logger.warning("Google Sheets sales webhook returned an unexpected status")
        return success
    except Exception:
        logger.exception("Google Sheets sales webhook request failed")
        return False


async def record_order_sales(order: Order, seller: str = SALE_SELLER) -> bool:
    items = [
        {
            "name": f"{line.name} — {line.size_ml} ml",
            "qty": line.quantity,
            "price": 0 if order.loyalty_reward else line.unit_price,
        }
        for line in order.lines
    ]
    return await asyncio.to_thread(
        send_sale_to_sheet, items, seller
    )


def build_report_rows(order: dict[str, Any]) -> dict[str, list[str | int]]:
    created_at = datetime.strptime(
        order["created_at"], "%Y-%m-%d %H:%M:%S"
    ).replace(tzinfo=timezone.utc).astimezone(TASHKENT)
    week = created_at.isocalendar()
    order_id = str(order["order_id"])
    timestamp = created_at.strftime("%d.%m.%Y %H:%M:%S")
    common = [order_id, timestamp, int(order["total"]), order["customer_name"], order["phone"]]
    return {
        "Kunlik hisobot": common,
        "Haftalik hisobot": [order_id, f"{week.year}-W{week.week:02d}", *common[1:]],
        "Oylik hisobot": [order_id, created_at.strftime("%Y-%m"), *common[1:]],
    }


def build_sales_rows(order: dict[str, Any]) -> list[list[str | int]]:
    created_at = datetime.strptime(
        str(order["created_at"]), "%Y-%m-%d %H:%M:%S"
    ).replace(tzinfo=timezone.utc).astimezone(TASHKENT)
    timestamp = created_at.strftime("%d.%m.%Y %H:%M:%S")
    order_id = str(order["order_id"])
    try:
        items = json.loads(str(order.get("items_json", "[]")))
    except (json.JSONDecodeError, TypeError):
        return []
    if not isinstance(items, list):
        return []

    rows: list[list[str | int]] = []
    for index, item in enumerate(items, start=1):
        if not isinstance(item, dict):
            continue
        try:
            quantity = int(item["quantity"])
            unit_price = int(item["unit_price"])
            size_ml = int(item["size_ml"])
        except (KeyError, TypeError, ValueError):
            continue
        if quantity <= 0 or unit_price < 0 or size_ml <= 0:
            continue
        if order.get("loyalty_reward"):
            unit_price = 0
        rows.append([
            f"{order_id}-{index}",
            order_id,
            timestamp,
            str(item.get("name", "")),
            size_ml,
            quantity,
            unit_price,
            quantity * unit_price,
            int(order["total"]),
            str(order["customer_name"]),
            str(order.get("order_phone") or order["phone"]),
            str(order.get("payment_method", "on_receipt")),
            str(order.get("payment_status", "unpaid")),
        ])
    return rows


def _create_session(
    service_account_json: str, credentials_path: str
) -> AuthorizedSession:
    try:
        if service_account_json:
            service_account_info = json.loads(service_account_json)
            credentials = Credentials.from_service_account_info(
                service_account_info, scopes=SCOPES
            )
        elif credentials_path:
            credentials = Credentials.from_service_account_file(
                credentials_path, scopes=SCOPES
            )
        else:
            raise GoogleSheetsConfigurationError(
                "Google service account sozlanmagan; GOOGLE_SERVICE_ACCOUNT_JSON yoki GOOGLE_APPLICATION_CREDENTIALS kerak."
            )
    except (json.JSONDecodeError, TypeError, ValueError) as exc:
        raise GoogleSheetsConfigurationError(
            "Google service account sozlamasi yaroqsiz."
        ) from exc
    return AuthorizedSession(credentials)


def _request(
    session: Any,
    spreadsheet_id: str,
    method: str,
    path: str = "",
    *,
    payload: dict[str, Any] | None = None,
    params: dict[str, str] | None = None,
) -> dict[str, Any]:
    response = session.request(
        method,
        f"{SHEETS_API}/{quote(spreadsheet_id, safe='')}{path}",
        json=payload,
        params=params,
        timeout=15,
    )
    response.raise_for_status()
    return response.json()


def _ensure_report_tabs(session: Any, spreadsheet_id: str) -> None:
    metadata = _request(
        session,
        spreadsheet_id,
        "GET",
        "?fields=sheets.properties.title",
    )
    existing = {
        sheet["properties"]["title"] for sheet in metadata.get("sheets", [])
    }
    missing = [title for title in REPORT_HEADERS if title not in existing]
    if missing:
        _request(
            session,
            spreadsheet_id,
            "POST",
            ":batchUpdate",
            payload={
                "requests": [
                    {
                        "addSheet": {
                            "properties": {
                                "title": title,
                                "gridProperties": {
                                    "rowCount": 1000,
                                    "columnCount": len(REPORT_HEADERS[title]),
                                },
                            }
                        }
                    }
                    for title in missing
                ]
            },
        )


def _range_path(title: str) -> str:
    last_column = chr(ord("A") + len(REPORT_HEADERS[title]) - 1)
    cell_range = f"'{title}'!A:{last_column}"
    return f"/values/{quote(cell_range, safe='')}"


def _append_row(
    session: Any,
    spreadsheet_id: str,
    title: str,
    row: list[str | int],
    *,
    value_input_option: str = "USER_ENTERED",
) -> None:
    _request(
        session,
        spreadsheet_id,
        "POST",
        f"{_range_path(title)}:append",
        payload={"values": [row]},
        params={"valueInputOption": value_input_option, "insertDataOption": "INSERT_ROWS"},
    )


def _mark_synced(database_path: Path, order_id: str) -> None:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        connection.execute(
            "UPDATE orders SET sheet_synced = 1 WHERE order_id = ?", (order_id,)
        )


def sync_pending_orders(
    database_path: Path,
    spreadsheet_id: str,
    service_account_json: str = "",
    credentials_path: str = "",
    session: Any | None = None,
) -> int:
    if not spreadsheet_id:
        return 0
    with closing(sqlite3.connect(database_path)) as connection, connection:
        connection.row_factory = sqlite3.Row
        pending = [dict(row) for row in connection.execute(
            "SELECT order_id, customer_name, phone, order_phone, total, created_at, "
            "items_json, payment_method, payment_status, loyalty_reward, sheet_synced "
            "FROM orders WHERE payment_method != 'click' OR payment_status = 'paid' "
            "ORDER BY created_at, order_id"
        )]
    if not pending:
        return 0

    active_session = session or _create_session(service_account_json, credentials_path)
    _ensure_report_tabs(active_session, spreadsheet_id)
    existing_ids: dict[str, set[str]] = {}
    for title, headers in REPORT_HEADERS.items():
        values = _request(
            active_session,
            spreadsheet_id,
            "GET",
            _range_path(title),
        ).get("values", [])
        if not values:
            _append_row(active_session, spreadsheet_id, title, headers)
            values = [headers]
        existing_ids[title] = {
            str(row[0]) for row in values[1:] if row and row[0]
        }

    synced = 0
    for order in pending:
        added_rows = False
        rows = build_report_rows(order)
        for title, row in rows.items():
            order_id = str(order["order_id"])
            if order_id not in existing_ids[title]:
                _append_row(active_session, spreadsheet_id, title, row)
                existing_ids[title].add(order_id)
                added_rows = True
        for row in build_sales_rows(order):
            record_id = str(row[0])
            if record_id not in existing_ids["Sotuvlar"]:
                _append_row(
                    active_session,
                    spreadsheet_id,
                    "Sotuvlar",
                    row,
                    value_input_option="RAW",
                )
                existing_ids["Sotuvlar"].add(record_id)
                added_rows = True
        if added_rows or not bool(order["sheet_synced"]):
            _mark_synced(database_path, str(order["order_id"]))
            synced += 1
    return synced


async def sync_order_reports(database_path: Path) -> int:
    global _sheets_config_warning_logged
    spreadsheet_id = os.getenv("SHEET_ID", "").strip()
    service_account_json = os.getenv("GOOGLE_SERVICE_ACCOUNT_JSON", "").strip()
    credentials_path = os.getenv("GOOGLE_APPLICATION_CREDENTIALS", "").strip()
    if not spreadsheet_id or (not service_account_json and not credentials_path):
        if not _sheets_config_warning_logged:
            missing = []
            if not spreadsheet_id:
                missing.append("SHEET_ID")
            if not service_account_json and not credentials_path:
                missing.append("GOOGLE_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS")
            logger.warning(
                "Google Sheets sync skipped; configure %s and share the spreadsheet with the service account",
                ", ".join(missing),
            )
            _sheets_config_warning_logged = True
        return 0
    async with _sync_lock:
        try:
            return await asyncio.to_thread(
                sync_pending_orders,
                database_path,
                spreadsheet_id,
                service_account_json,
                credentials_path,
            )
        except Exception:
            logger.exception(
                "Google Sheets hisobotiga buyurtma yozilmadi; keyin qayta uriniladi"
            )
            return 0


async def retry_pending_order_reports(database_path: Path) -> None:
    while True:
        if database_path.exists():
            await sync_order_reports(database_path)
        await asyncio.sleep(60)