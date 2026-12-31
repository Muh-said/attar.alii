import asyncio
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
from urllib.parse import unquote
from unittest.mock import Mock, patch

from bot.google_sheets import REPORT_HEADERS, _range_path, build_report_rows, build_sales_rows, record_order_sales, sync_pending_orders
from bot.order_store import save_order
from bot.orders import build_order


class FakeSheetsSession:
    def __init__(self):
        self.tabs = {title: [headers] for title, headers in REPORT_HEADERS.items()}
        self.fail_once_on = "Haftalik hisobot"
        self.failed = False
        self.append_options = []

    def request(self, method, url, json=None, params=None, timeout=None):
        response = Mock()
        response.raise_for_status.return_value = None
        response.json.return_value = {}
        if method == "GET" and "?fields=" in url:
            response.json.return_value = {
                "sheets": [
                    {"properties": {"title": title}} for title in self.tabs
                ]
            }
        elif method == "GET" and "/values/" in url:
            title = unquote(url.split("/values/", 1)[1]).split("!", 1)[0].strip("'")
            response.json.return_value = {"values": self.tabs[title]}
        elif method == "POST" and "/values/" in url:
            title = unquote(url.split("/values/", 1)[1].split(":append", 1)[0]).split("!", 1)[0].strip("'")
            if title == self.fail_once_on and not self.failed:
                self.failed = True
                raise RuntimeError("temporary Sheets failure")
            self.append_options.append(params.get("valueInputOption"))
            self.tabs[title].extend(json["values"])
        return response


class GoogleSheetsSyncTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database_path = Path(self.temp_dir.name) / "orders.sqlite3"
        self.order = build_order(
            {
                "items": [{"id": "gaba", "size_ml": 20, "quantity": 1}],
                "name": "Ali",
                "phone": "+998 90 123 45 67",
                "fulfillment": "pickup",
                "address": "",
                "note": "",
            }
        )
        self.order_id = save_order(self.order, 123, "ali", self.database_path)

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_build_report_rows_includes_customer_and_period_fields(self):
        rows = build_report_rows(
            {
                "order_id": "ORDER1",
                "created_at": "2026-12-12 03:47:00",
                "total": 30000,
                "customer_name": "Ali",
                "phone": "+998 90 123 45 67",
            }
        )

        self.assertEqual(rows["Kunlik hisobot"][0], "ORDER1")
        self.assertEqual(rows["Kunlik hisobot"][1], "12.12.2026 08:47:00")
        self.assertEqual(rows["Kunlik hisobot"][2:], [30000, "Ali", "+998 90 123 45 67"])
        self.assertEqual(rows["Haftalik hisobot"][1], "2026-W50")
        self.assertEqual(rows["Oylik hisobot"][1], "2026-12")

    def test_build_sales_rows_has_one_typed_row_per_product(self):
        rows = build_sales_rows({
            "order_id": "ORDER1",
            "created_at": "2026-12-12 03:47:00",
            "items_json": json.dumps([
                {"name": "Gaba", "size_ml": 10, "quantity": 2, "unit_price": 250000},
                {"name": "Intrigue", "size_ml": 20, "quantity": 1, "unit_price": 400000},
            ]),
            "total": 900000,
            "customer_name": "Ali",
            "phone": "+998 90 123 45 67",
            "payment_method": "click",
            "payment_status": "paid",
        })

        self.assertEqual(rows, [
            ["ORDER1-1", "ORDER1", "12.12.2026 08:47:00", "Gaba", 10, 2, 250000, 500000, 900000, "Ali", "+998 90 123 45 67", "click", "paid"],
            ["ORDER1-2", "ORDER1", "12.12.2026 08:47:00", "Intrigue", 20, 1, 400000, 400000, 900000, "Ali", "+998 90 123 45 67", "click", "paid"],
        ])

    def test_build_sales_rows_marks_loyalty_reward_as_free(self):
        rows = build_sales_rows({
            "order_id": "REWARD1",
            "created_at": "2026-12-12 03:47:00",
            "items_json": json.dumps([
                {"name": "Gaba", "size_ml": 10, "quantity": 1, "unit_price": 250000},
            ]),
            "total": 0,
            "customer_name": "Ali",
            "phone": "+998 90 123 45 67",
            "loyalty_reward": 1,
        })

        self.assertEqual(rows[0][6:9], [0, 0, 0])

    def test_report_ranges_include_every_header_column(self):
        for title, headers in REPORT_HEADERS.items():
            expected_column = chr(ord("A") + len(headers) - 1)
            self.assertTrue(_range_path(title).endswith(f"A%3A{expected_column}"))

    def test_order_sales_webhook_posts_all_lines_in_one_payload(self):
        order = build_order(
            {
                "items": [
                    {"id": "gaba", "size_ml": 10, "quantity": 2},
                    {"id": "intrigue", "size_ml": 20, "quantity": 1},
                ],
                "name": "Ali",
                "phone": "+998 90 123 45 67",
                "fulfillment": "pickup",
                "address": "",
                "note": "",
            }
        )
        response = Mock()
        response.json.return_value = {"status": "ok"}

        with patch("bot.google_sheets.SHEET_WEBHOOK_URL", "https://example.test/sales"), patch(
            "bot.google_sheets.requests.post", return_value=response
        ) as post:
            success = asyncio.run(record_order_sales(order, seller="Telegram bot"))

        self.assertTrue(success)
        self.assertEqual(post.call_count, 1)
        payload = post.call_args.kwargs["json"]
        self.assertEqual(payload, {
            "products": "Gaba — 10 ml, Intrigue — 20 ml",
            "quantities": "2, 1",
            "unit_prices": "250000, 400000",
            "total_price": 900000,
            "telegram_info": "Telegram bot",
        })
        self.assertEqual(post.call_args.kwargs["timeout"], 15)

    def test_loyalty_reward_is_recorded_as_a_free_sale(self):
        order = build_order(
            {
                "items": [{"id": "gaba", "size_ml": 10, "quantity": 1}],
                "name": "Ali",
                "phone": "+998 90 123 45 67",
                "fulfillment": "pickup",
                "address": "",
                "note": "",
            }
        )
        order = order.__class__(**{**order.__dict__, "total": 0, "loyalty_reward": True})
        response = Mock()
        response.json.return_value = {"status": "ok"}

        with patch("bot.google_sheets.SHEET_WEBHOOK_URL", "https://example.test/sales"), patch(
            "bot.google_sheets.requests.post", return_value=response
        ) as post:
            success = asyncio.run(record_order_sales(order, seller="Telegram bot"))

        self.assertTrue(success)
        self.assertEqual(post.call_args.kwargs["json"]["unit_prices"], "0")
        self.assertEqual(post.call_args.kwargs["json"]["total_price"], 0)

    def test_unconfigured_sales_webhook_is_skipped(self):
        order = build_order(
            {
                "items": [{"id": "gaba", "size_ml": 10, "quantity": 1}],
                "name": "Ali",
                "phone": "+998 90 123 45 67",
                "fulfillment": "pickup",
                "address": "",
                "note": "",
            }
        )
        with patch("bot.google_sheets.SHEET_WEBHOOK_URL", ""), patch(
            "bot.google_sheets.requests.post"
        ) as post:
            success = asyncio.run(record_order_sales(order, seller="Telegram bot"))

        self.assertFalse(success)
        post.assert_not_called()

    def test_partial_failure_retries_without_duplicate_rows(self):
        session = FakeSheetsSession()

        with self.assertRaisesRegex(RuntimeError, "temporary Sheets failure"):
            sync_pending_orders(self.database_path, "sheet-id", session=session)

        self.assertEqual(sync_pending_orders(self.database_path, "sheet-id", session=session), 1)
        self.assertEqual(sync_pending_orders(self.database_path, "sheet-id", session=session), 0)
        self.assertTrue(all(len(rows) == 2 for rows in session.tabs.values()))
        self.assertEqual(session.tabs["Sotuvlar"][1][3:9], ["Gaba", 20, 1, 450000, 450000, 450000])
        self.assertIn("RAW", session.append_options)
        connection = sqlite3.connect(self.database_path)
        try:
            synced = connection.execute(
                "SELECT sheet_synced FROM orders WHERE order_id = ?", (self.order_id,)
            ).fetchone()[0]
        finally:
            connection.close()
        self.assertEqual(synced, 1)

    def test_backfills_sales_for_orders_already_synced_to_reports(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.execute(
                "UPDATE orders SET sheet_synced = 1 WHERE order_id = ?",
                (self.order_id,),
            )
        connection.close()
        session = FakeSheetsSession()
        session.fail_once_on = ""

        self.assertEqual(sync_pending_orders(self.database_path, "sheet-id", session=session), 1)
        self.assertEqual(session.tabs["Sotuvlar"][1][1], self.order_id)
        self.assertEqual(sync_pending_orders(self.database_path, "sheet-id", session=session), 0)


if __name__ == "__main__":
    unittest.main()