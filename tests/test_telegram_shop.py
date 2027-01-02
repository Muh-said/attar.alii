import hashlib
import hmac
from io import BytesIO
import json
import os
import sqlite3
import time
import unittest
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any, cast
from types import SimpleNamespace
from urllib.parse import urlencode
from unittest.mock import AsyncMock, patch
from zoneinfo import ZoneInfo

from bot.catalog import PRODUCTS
from bot.channel_products import parse_channel_product
from bot.business_features import repeat_last_order, send_broadcast
from bot.customer_features import _admin_menu, _parse_price_map, _product_picker, remove_admin_member
from bot.business_hours import closed_message
from bot.greetings import build_greeting_message, greeting_period
from bot.geocoding import reverse_geocode
from bot.keyboards import main_menu_keyboard, start_inline_keyboard
from bot.keyboards import main_menu_keyboard, start_inline_keyboard, support_contact_keyboard
from bot.main import InvalidInitData, api_admin_analytics, api_admin_create_product, api_admin_delete_product, api_admin_send_view_report, api_admin_update_product, api_admin_users, api_config, api_create_order, api_customer_addresses, api_new_products, api_profile, api_product_image, api_products, api_record_product_views, import_channel_product_message, import_forwarded_channel_product, normalize_phone, receive_order, save_and_notify_guest_order, save_and_notify_order, show_menu, validate_telegram_init_data, version_webapp_url
from bot.main import _CHAT_REQUESTS, api_chat
from bot.main import api_admin_settings
from bot.main import api_click_payment_confirmation
from bot.main import api_admin_assign_order, api_admin_orders, api_customer_language, api_customer_order, api_customer_orders, api_courier_claim, api_courier_location, api_courier_orders, api_courier_status
from bot.main import RegistrationState
from bot.notifications import format_customer_order_confirmation, notify_admin
from bot.orders import build_order, format_delivery_address
from bot.operations import notify_customer_order_status
from bot.order_store import add_admin, add_saved_address, create_product, deactivate_product, get_customer_by_telegram, get_products, is_admin, link_customer_phone, list_customer_orders, list_removable_admins, remove_admin, save_order, set_customer_name, set_product_availability, upsert_channel_product
from bot.order_store import add_courier, get_customer_order, get_delivery_order, set_customer_language
from bot.order_store import set_click_invoice_id
from bot.telegram_shop import (
    cart_keyboard,
    cart_message_text,
    normalize_order_phone,
    product_menu_keyboard,
)
from bot.telegram_payments import payment_config


def _signed_init_data(telegram_id: int, token: str) -> str:
    pairs = {
        "auth_date": str(int(time.time())),
        "user": json.dumps({"id": telegram_id, "first_name": "Ali"}),
    }
    check_string = "\n".join(f"{key}={value}" for key, value in sorted(pairs.items()))
    secret = hmac.new(b"WebAppData", token.encode(), hashlib.sha256).digest()
    pairs["hash"] = hmac.new(secret, check_string.encode(), hashlib.sha256).hexdigest()
    return urlencode(pairs)


class ExternalIntegrationConfigTests(unittest.TestCase):
    def test_telegram_payment_is_hidden_without_provider_credentials(self):
        with patch.dict(os.environ, {"PAYMENT_PROVIDER_TOKEN": ""}):
            self.assertIsNone(payment_config())


class AdminMembershipTests(unittest.TestCase):
    def test_admin_can_be_added_by_telegram_id_without_creating_a_customer_or_product(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "admin-members.sqlite3"

            self.assertTrue(add_admin(database_path, 812345678, 9001))
            self.assertFalse(add_admin(database_path, 812345678, 9001))
            self.assertTrue(is_admin(database_path, 812345678))
            self.assertEqual(list_removable_admins(database_path), [812345678])
            self.assertFalse(remove_admin(database_path, 812345678, 812345678))
            self.assertTrue(remove_admin(database_path, 812345678, 9001))
            self.assertFalse(is_admin(database_path, 812345678))
            self.assertIsNone(get_customer_by_telegram(database_path, 812345678))
            self.assertEqual(len(get_products(database_path, available_only=False)), len(PRODUCTS))

    def test_existing_environment_admin_is_not_duplicated(self):
        with TemporaryDirectory() as temp_dir, patch.dict(os.environ, {
            "ADMIN_IDS": "812345678", "ADMIN_CHAT_ID": "",
        }):
            self.assertFalse(add_admin(Path(temp_dir) / "admin-members.sqlite3", 812345678, 9001))

    def test_environment_admin_cannot_be_removed(self):
        with TemporaryDirectory() as temp_dir, patch.dict(os.environ, {
            "ADMIN_IDS": "812345678", "ADMIN_CHAT_ID": "",
        }):
            self.assertFalse(remove_admin(Path(temp_dir) / "admin-members.sqlite3", 812345678, 9001))

    def test_admin_menu_keeps_existing_actions_and_add_admin(self):
        callback_data = {
            button.callback_data
            for row in _admin_menu().inline_keyboard
            for button in row
        }

        self.assertEqual(callback_data, {
            "admin:add_admin", "admin:remove_admin", "admin:add", "admin:products:0", "admin:edit:0",
            "admin:delete:0", "admin:stock:0", "admin:stats", "admin:broadcast",
            "ops:couriers",
        })


class AdminMenuOnboardingTests(unittest.IsolatedAsyncioTestCase):
    async def test_new_admin_is_asked_to_share_phone_before_admin_menu(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "admin-menu.sqlite3"
            telegram_id = 812345678
            self.assertTrue(add_admin(database_path, telegram_id, 9001))
            message = SimpleNamespace(
                from_user=SimpleNamespace(id=telegram_id, first_name="New admin", language_code="uz"),
                answer=AsyncMock(),
            )
            state = SimpleNamespace(clear=AsyncMock(), set_state=AsyncMock())

            with patch("bot.main.WEBAPP_URL", ""):
                await show_menu(message, state, database_path)

        state.clear.assert_not_awaited()
        state.set_state.assert_awaited_once_with(RegistrationState.contact)
        reply_markup = message.answer.await_args.kwargs["reply_markup"]
        self.assertTrue(reply_markup.keyboard[0][0].request_contact)
        self.assertIn("telefon", message.answer.await_args.args[0].lower())

    async def test_admin_with_phone_but_no_name_is_asked_for_name(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "admin-name.sqlite3"
            telegram_id = 812345678
            self.assertTrue(add_admin(database_path, telegram_id, 9001))
            link_customer_phone(database_path, telegram_id, "+998901234567")
            message = SimpleNamespace(
                from_user=SimpleNamespace(id=telegram_id, first_name="New admin", language_code="uz"),
                answer=AsyncMock(),
            )
            state = SimpleNamespace(clear=AsyncMock(), set_state=AsyncMock())

            with patch("bot.main.WEBAPP_URL", ""):
                await show_menu(message, state, database_path)

        state.set_state.assert_awaited_once_with(RegistrationState.name)
        self.assertIn("Ismingizni", message.answer.await_args.args[0])

    async def test_new_courier_is_asked_to_share_phone_before_courier_menu(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "courier-menu.sqlite3"
            telegram_id = 812345678
            message = SimpleNamespace(
                from_user=SimpleNamespace(id=telegram_id, first_name="New courier", language_code="uz"),
                answer=AsyncMock(),
            )
            state = SimpleNamespace(clear=AsyncMock(), set_state=AsyncMock())

            with patch("bot.main.WEBAPP_URL", ""), patch("bot.main.is_courier", return_value=True):
                await show_menu(message, state, database_path)

        state.set_state.assert_awaited_once_with(RegistrationState.contact)
        reply_markup = message.answer.await_args.kwargs["reply_markup"]
        self.assertTrue(reply_markup.keyboard[0][0].request_contact)


class AdminRemovalHandlerTests(unittest.IsolatedAsyncioTestCase):
    async def test_confirmed_admin_removal_revokes_only_admin_access(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "admin-removal.sqlite3"
            admin_id = 812345678
            product_id = create_product(database_path, "Keep this product", 21000, "", "", 9001)
            self.assertTrue(add_admin(database_path, admin_id, 9001))
            callback = SimpleNamespace(
                from_user=SimpleNamespace(id=9001),
                data=f"admin:remove_admin:confirm:{admin_id}",
                message=None,
                answer=AsyncMock(),
            )

            with patch("bot.customer_features.is_admin", return_value=True):
                await remove_admin_member(callback, database_path)

            callback.answer.assert_awaited_once_with("Admin o'chirildi.")
            self.assertFalse(is_admin(database_path, admin_id))
            self.assertIn(product_id, get_products(database_path, available_only=False))


class AdminProductRemovalTests(unittest.TestCase):
    def test_out_of_stock_product_is_offered_in_delete_picker(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "out-of-stock-picker.sqlite3"
            product_id = create_product(database_path, "Sold out perfume", 21000, "", "", 9001)
            self.assertTrue(set_product_availability(database_path, product_id, False))
            products = get_products(database_path, available_only=False)
            keyboard = _product_picker(products, "delete", 0)

        callbacks = {
            button.callback_data
            for row in keyboard.inline_keyboard
            for button in row
        }
        self.assertIn(f"admin:select:delete:{product_id}", callbacks)

    def test_out_of_stock_product_can_still_be_deactivated(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "out-of-stock-delete.sqlite3"
            product_id = create_product(database_path, "Sold out perfume", 21000, "", "", 9001)
            self.assertTrue(set_product_availability(database_path, product_id, False))

            self.assertTrue(deactivate_product(database_path, product_id))
            self.assertNotIn(product_id, get_products(database_path, available_only=False))


class AdminProductPriceParsingTests(unittest.TestCase):
    def test_accepts_extra_explicit_sizes_beyond_the_initial_selection(self):
        prices = _parse_price_map(
            "10=180000\n20=330000\n30=400000 \n50=900000 \n100=1800000",
            ["10", "20"],
        )

        self.assertEqual(prices, {
            "10": 180000, "20": 330000, "30": 400000,
            "50": 900000, "100": 1800000,
        })

    def test_still_requires_a_price_for_each_selected_size(self):
        self.assertIsNone(_parse_price_map("10=180000", ["10", "20"]))


class ChannelProductParsingTests(unittest.TestCase):
    def test_parses_channel_listing_with_uzbek_gender_and_grouped_prices(self):
        product = parse_channel_product("""💎 MAISON CRIVELLI — MUSC NURĀSANA
🌍 Davlat: Fransiya
👥 Jins: Erkaklar va ayollar uchun
💰 Hajm va narxlar:
▪️ 10 ml — 350 000 so‘m
▪️ 20 ml — 650 000 so‘m
▪️ 100 ml — 2.900.000 so‘m""")

        self.assertIsNotNone(product)
        self.assertEqual(product.name, "MAISON CRIVELLI — MUSC NURĀSANA")
        self.assertEqual(product.gender, "unisex")
        self.assertEqual(product.prices, {"10": 350000, "20": 650000, "100": 2900000})

    def test_parses_explicit_name_and_gender(self):
        product = parse_channel_product("""🏆 Parfum: Eagle Sport
👥 Jins: Ayollar uchun
10ml 270.000
20ml 500.000""")

        self.assertIsNotNone(product)
        self.assertEqual(product.name, "Eagle Sport")
        self.assertEqual(product.gender, "women")
        self.assertEqual(product.prices, {"10": 270000, "20": 500000})

    def test_skips_posts_without_a_clear_product_name_or_valid_prices(self):
        self.assertIsNone(parse_channel_product("10 ml — 250 000 so‘m"))
        self.assertIsNone(parse_channel_product("💎 Creed Aventus\nBuyurtma uchun telefon"))


class ChannelProductStorageTests(unittest.TestCase):
    def test_edited_channel_post_updates_the_existing_catalog_product(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "channel-products.sqlite3"
            first_id = upsert_channel_product(
                database_path, 472, "Louis Vuitton", {"10": 300000},
                "Description", "telegram-photo-id", "women",
            )
            second_id = upsert_channel_product(
                database_path, 472, "Louis Vuitton Les Sables Roses",
                {"10": 350000, "20": 650000}, "", "", None,
            )
            products = get_products(database_path, available_only=False)

        self.assertEqual(first_id, second_id)
        imported_products = {
            product_id: product
            for product_id, product in products.items()
            if product_id.startswith("channel-")
        }
        self.assertEqual(len(imported_products), 1)
        self.assertEqual(products[first_id]["name"], "Louis Vuitton Les Sables Roses")
        self.assertEqual(products[first_id]["prices"], {"10": 350000, "20": 650000})
        self.assertEqual(products[first_id]["gender"], "women")
        self.assertEqual(products[first_id]["photo_file_id"], "telegram-photo-id")


class ChannelProductImportTests(unittest.IsolatedAsyncioTestCase):
    async def test_imports_only_valid_products_from_configured_source_channel(self):
        post_text = """🏆 Parfum: Creed Absolu Aventus
👥 Jins: Erkaklar uchun
10ml 280.000
20ml 550.000"""
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "channel-import.sqlite3"
            product_message = SimpleNamespace(
                chat=SimpleNamespace(username="Attar_sh_uz"),
                message_id=460,
                caption=post_text,
                text=None,
                photo=[SimpleNamespace(file_id="channel-photo")],
            )
            other_channel_message = SimpleNamespace(
                chat=SimpleNamespace(username="different_channel"),
                message_id=461,
                caption=post_text,
                text=None,
                photo=[],
            )
            with patch("bot.main.DATABASE_PATH", database_path):
                self.assertTrue(import_channel_product_message(product_message))
                self.assertFalse(import_channel_product_message(other_channel_message))
            imported = get_products(database_path, available_only=False)["channel-460"]
            with patch("bot.main.DATABASE_PATH", database_path):
                website_response = await api_products(SimpleNamespace(headers={}))
            website_products = json.loads(website_response.text)["products"]

        self.assertEqual(imported["name"], "Creed Absolu Aventus")
        self.assertEqual(imported["gender"], "men")
        self.assertEqual(imported["prices"], {"10": 280000, "20": 550000})
        self.assertEqual(imported["photo_file_id"], "channel-photo")
        self.assertIn("channel-460", {product["id"] for product in website_products})


class ChannelProductForwardTests(unittest.IsolatedAsyncioTestCase):
    def forwarded_message(self, user_id: int) -> SimpleNamespace:
        return SimpleNamespace(
            from_user=SimpleNamespace(id=user_id),
            chat=SimpleNamespace(username=None),
            forward_origin=SimpleNamespace(
                type="channel",
                chat=SimpleNamespace(username="Attar_sh_uz"),
                message_id=462,
            ),
            message_id=900,
            caption="🏆 Parfum: Creed Absolu Aventus\n10ml 280.000",
            text=None,
            photo=[SimpleNamespace(file_id="forwarded-photo")],
            answer=AsyncMock(),
        )

    async def test_admin_can_backfill_a_forwarded_channel_post(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "forwarded-channel.sqlite3"
            message = self.forwarded_message(9001)
            with patch("bot.main.DATABASE_PATH", database_path), \
                 patch("bot.main.is_admin", return_value=True):
                await import_forwarded_channel_product(message)
                products = get_products(database_path, available_only=False)

        self.assertIn("channel-462", products)
        self.assertEqual(products["channel-462"]["photo_file_id"], "forwarded-photo")
        message.answer.assert_awaited_once_with("Mahsulot katalogga import qilindi.")

    async def test_non_admin_cannot_backfill_channel_posts(self):
        message = self.forwarded_message(42)
        with patch("bot.main.is_admin", return_value=False):
            await import_forwarded_channel_product(message)

        message.answer.assert_not_awaited()


class BusinessHoursTests(unittest.TestCase):
    def test_schedule_allows_orders_inside_opening_hours(self):
        now = datetime(2026, 12, 14, 12, 0, tzinfo=ZoneInfo("UTC"))

        self.assertIsNone(closed_message(schedule="09:00-17:00", timezone_name="UTC", now=now))

    def test_schedule_rejects_orders_at_closing_time(self):
        now = datetime(2026, 12, 14, 17, 0, tzinfo=ZoneInfo("UTC"))

        closed = closed_message(schedule="09:00-17:00", timezone_name="UTC", now=now)
        self.assertIsNotNone(closed)
        self.assertIn("09:00-17:00", closed or "")

    def test_overnight_schedule_and_disabled_schedule(self):
        late_night = datetime(2026, 12, 14, 23, 0, tzinfo=ZoneInfo("UTC"))
        midday = datetime(2026, 12, 14, 12, 0, tzinfo=ZoneInfo("UTC"))

        self.assertIsNone(closed_message(schedule="22:00-06:00", timezone_name="UTC", now=late_night))
        self.assertIsNone(closed_message(schedule="", timezone_name="UTC", now=midday))


class TimeGreetingTests(unittest.TestCase):
    def test_time_windows_include_exact_boundaries(self):
        cases = [
            (0, 59, "night"),
            (1, 0, "morning"),
            (8, 59, "morning"),
            (9, 0, "day"),
            (12, 59, "day"),
            (13, 0, "night"),
            (23, 59, "night"),
        ]
        for hour, minute, expected in cases:
            with self.subTest(hour=hour, minute=minute):
                now = datetime(2026, 12, 16, hour, minute, tzinfo=ZoneInfo("Asia/Tashkent"))
                self.assertEqual(greeting_period(now, "Asia/Tashkent"), expected)

    def test_greeting_has_formatted_social_links_and_escaped_name(self):
        now = datetime(2026, 12, 16, 9, 0, tzinfo=ZoneInfo("Asia/Tashkent"))

        message = build_greeting_message("<Ali>", "uz", now, "Asia/Tashkent")

        self.assertIn("Xayrli kun, &lt;Ali&gt;!", message)
        self.assertIn("https://t.me/Attar_sh_uz", message)
        self.assertIn("https://www.instagram.com/attar_alii_uz/", message)
        self.assertNotIn("+998 93 199 59 10", message)
        support_button = support_contact_keyboard().inline_keyboard[0][0]
        self.assertEqual(support_button.text, "@Attar_sh_uz")
        self.assertEqual(support_button.url, "https://t.me/Attar_sh_uz")

    def test_greeting_supports_uzbek_cyrillic_and_english(self):
        now = datetime(2026, 12, 16, 9, 0, tzinfo=ZoneInfo("Asia/Tashkent"))

        cyrillic = build_greeting_message("Ali", "uz-Cyrl", now, "Asia/Tashkent")
        english = build_greeting_message("Ali", "en", now, "Asia/Tashkent")

        self.assertIn("Хайрли кун, Ali!", cyrillic)
        self.assertIn("Welcome to Attar Alii", english)


class AdminNotificationTests(unittest.IsolatedAsyncioTestCase):
    async def test_order_is_sent_to_each_configured_admin(self):
        product_id = next(iter(PRODUCTS))
        order = build_order({
            "items": [{"id": product_id, "quantity": 1}],
            "name": "Ali", "phone": "+998901234567", "fulfillment": "pickup",
            "address": "", "note": "",
        }, products=PRODUCTS)
        bot = SimpleNamespace(send_message=AsyncMock())

        notified = await notify_admin(bot, "9001, 9002", "ORDER2", order, 42)

        self.assertTrue(notified)
        self.assertEqual([call.args[0] for call in bot.send_message.await_args_list], [9001, 9002])
        self.assertIn("Sana/vaqt:", bot.send_message.await_args.args[1])
        self.assertIn("To'lov:", bot.send_message.await_args.args[1])


    async def test_delivery_notification_includes_google_maps_link(self):
        order = build_order({
            "items": [{"id": "gaba", "size_ml": 20, "quantity": 1}],
            "name": "Ali", "phone": "+998901234567", "fulfillment": "delivery",
            "address": "Toshkent", "lat": 41.3, "lng": 69.2, "note": "",
        }, products=PRODUCTS)
        bot = SimpleNamespace(send_message=AsyncMock())

        await notify_admin(bot, "9001", "ORDER3", order, 42)

        keyboard = bot.send_message.await_args.kwargs["reply_markup"]
        map_button = next(button for row in keyboard.inline_keyboard for button in row if button.url)
        self.assertEqual(map_button.url, "https://www.google.com/maps/search/?api=1&query=41.3,69.2")

class WebProductApiTests(unittest.IsolatedAsyncioTestCase):
    async def test_new_products_are_server_filtered_for_60_days_and_remain_in_catalog(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "new-products.sqlite3"
            catalog_id = next(iter(PRODUCTS))
            recent_id = create_product(database_path, "Recent perfume", 21000, "Fresh", "", 9001)
            expired_id = create_product(database_path, "Expired perfume", 22000, "Woody", "", 9001)
            with sqlite3.connect(database_path) as connection:
                connection.execute(
                    "UPDATE products SET created_at = datetime('now', '-61 days') WHERE product_id = ?",
                    (expired_id,),
                )
            connection.close()

            with patch("bot.main.DATABASE_PATH", database_path):
                new_response = await api_new_products(SimpleNamespace(headers={}))
                catalog_response = await api_products(SimpleNamespace(headers={}))

        new_ids = {product["id"] for product in json.loads(new_response.text)["products"]}
        catalog_ids = {product["id"] for product in json.loads(catalog_response.text)["products"]}
        self.assertIn(recent_id, new_ids)
        self.assertNotIn(expired_id, new_ids)
        self.assertNotIn(catalog_id, new_ids)
        self.assertIn(expired_id, catalog_ids)

    async def test_admin_product_is_exposed_and_telegram_photo_is_proxied(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "products.sqlite3"
            product_id = create_product(database_path, "New samsa", 21000, "Fresh", "telegram-file", 9001)

            async def download_file(file_path, destination):
                destination.write(b"image-bytes")

            bot = SimpleNamespace(
                get_file=AsyncMock(return_value=SimpleNamespace(file_path="photos/image.jpg")),
                download_file=AsyncMock(side_effect=download_file),
            )
            request = SimpleNamespace(
                app={"bot": bot}, match_info={"product_id": product_id}, headers={}
            )
            with patch("bot.main.DATABASE_PATH", database_path):
                products_response = await api_products(SimpleNamespace(headers={}))
                image_response = await api_product_image(request)

            product = next(item for item in json.loads(products_response.text)["products"] if item["id"] == product_id)
            self.assertEqual(product["image"], f"/api/products/{product_id}/image")
            self.assertEqual(image_response.body, b"image-bytes")

    async def test_unavailable_product_remains_in_public_catalog(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "unavailable-products.sqlite3"
            product_id = create_product(database_path, "Out of stock perfume", 21000, "", "", 9001)
            self.assertTrue(set_product_availability(database_path, product_id, False))

            with patch("bot.main.DATABASE_PATH", database_path):
                response = await api_products(SimpleNamespace(headers={}))

        product = next(item for item in json.loads(response.text)["products"] if item["id"] == product_id)
        self.assertFalse(product["is_available"])


class ChatApiTests(unittest.IsolatedAsyncioTestCase):
    async def test_chat_rejects_unauthenticated_and_oversized_requests(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "chat-validation.sqlite3"
            telegram_id = 5502
            link_customer_phone(database_path, telegram_id, "+998905502502")
            token = "chat-validation-token"
            unauthorized = SimpleNamespace(headers={}, json=AsyncMock(return_value={
                "message": "Recommend an attar", "language": "en",
            }))
            oversized = SimpleNamespace(
                headers={"X-Telegram-Init-Data": _signed_init_data(telegram_id, token)},
                json=AsyncMock(return_value={"message": "x" * 501, "language": "en"}),
            )

            with patch("bot.main.DATABASE_PATH", database_path), patch("bot.main.BOT_TOKEN", token), patch.dict(os.environ, {"GROQ_API_KEY": "server-only-test-key"}), patch("bot.main._complete_groq_chat", new_callable=AsyncMock) as completion:
                unauthorized_response = await api_chat(unauthorized)
                oversized_response = await api_chat(oversized)

        self.assertEqual(unauthorized_response.status, 401)
        self.assertEqual(oversized_response.status, 400)
        completion.assert_not_awaited()

    async def test_chat_key_fallback_catalog_grounding_and_rate_limit(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "chat-api.sqlite3"
            telegram_id = 5501
            link_customer_phone(database_path, telegram_id, "+998905501501")
            create_product(database_path, "Verified attar", 180000, "Catalog description", "", 900)
            token = "chat-api-test-token"
            request = SimpleNamespace(
                headers={"X-Telegram-Init-Data": _signed_init_data(telegram_id, token)},
                json=AsyncMock(return_value={"message": "Recommend an attar", "language": "en"}),
            )
            _CHAT_REQUESTS.pop(telegram_id, None)

            with patch("bot.main.DATABASE_PATH", database_path), patch("bot.main.BOT_TOKEN", token), patch.dict(os.environ, {"GROQ_API_KEY": ""}):
                missing_key = await api_chat(request)
            self.assertEqual(missing_key.status, 503)

            with patch("bot.main.DATABASE_PATH", database_path), patch("bot.main.BOT_TOKEN", token), patch.dict(os.environ, {
                "GROQ_API_KEY": "server-only-test-key", "GROQ_MODEL": "openai/gpt-oss-20b",
            }), patch("bot.main._complete_groq_chat", new_callable=AsyncMock, return_value="Verified attar is available at 180000 UZS.") as completion:
                responses = [await api_chat(request) for _ in range(5)]
                limited = await api_chat(request)

            try:
                self.assertTrue(all(response.status == 200 for response in responses))
                self.assertEqual(json.loads(responses[0].text)["reply"], "Verified attar is available at 180000 UZS.")
                self.assertEqual(limited.status, 429)
                self.assertEqual(completion.await_count, 5)
                prompt = completion.await_args_list[0].args[1]
                self.assertIn("Verified attar", prompt)
                self.assertIn("Catalog description", prompt)
                self.assertIn("180000", prompt)
                self.assertNotIn("server-only-test-key", prompt)
            finally:
                _CHAT_REQUESTS.pop(telegram_id, None)


class ProtectedOrderApiTests(unittest.IsolatedAsyncioTestCase):
    async def test_customer_language_update_requires_signed_owner_and_supported_value(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "customer-language.sqlite3"
            telegram_id = 4401
            link_customer_phone(database_path, telegram_id, "+998904401401")
            token = "language-test-token"
            request = SimpleNamespace(
                headers={"X-Telegram-Init-Data": _signed_init_data(telegram_id, token)},
                json=AsyncMock(return_value={"language": "ru"}),
            )

            with patch("bot.main.DATABASE_PATH", database_path), patch("bot.main.BOT_TOKEN", token):
                response = await api_customer_language(request)
                profile = get_customer_by_telegram(database_path, telegram_id)

        self.assertEqual(response.status, 200)
        self.assertEqual(profile["language"], "ru")

    async def test_courier_and_customer_apis_enforce_roles_ownership_and_handover(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "order-access.sqlite3"
            owner_id, other_id, courier_id, outsider_id = 1101, 1102, 2201, 2202
            owner = link_customer_phone(database_path, owner_id, "+998901101101")
            other = link_customer_phone(database_path, other_id, "+998901102102")
            self.assertTrue(set_customer_language(database_path, owner_id, "ru"))
            product_id = next(iter(PRODUCTS))
            order = build_order({
                "items": [{"id": product_id, "size_ml": 10, "quantity": 1}],
                "name": "Order owner", "phone": "+998901101101",
                "fulfillment": "delivery", "address": "Tashkent, 17/7",
                "note": "Call on arrival", "lat": 41.3, "lng": 69.2,
            }, products=PRODUCTS)
            order_id = save_order(order, owner_id, "owner", database_path, user_id=int(owner["id"]))
            add_courier(database_path, str(courier_id), 900)
            link_customer_phone(database_path, outsider_id, "+998902202202")
            token = "order-api-test-token"
            owner_headers = {"X-Telegram-Init-Data": _signed_init_data(owner_id, token)}
            other_headers = {"X-Telegram-Init-Data": _signed_init_data(other_id, token)}
            courier_headers = {"X-Telegram-Init-Data": _signed_init_data(courier_id, token)}
            outsider_headers = {"X-Telegram-Init-Data": _signed_init_data(outsider_id, token)}

            def request(headers, *, payload=None, app=None):
                return SimpleNamespace(
                    app=app or {},
                    headers=headers,
                    match_info={"order_id": order_id},
                    json=AsyncMock(return_value=payload),
                )

            with patch("bot.main.DATABASE_PATH", database_path), patch("bot.main.BOT_TOKEN", token):
                self.assertEqual((await api_courier_orders(request({}))).status, 401)
                self.assertEqual((await api_courier_orders(request(outsider_headers))).status, 403)
                self.assertEqual((await api_courier_claim(request(courier_headers))).status, 200)
                self.assertEqual((await api_courier_status(request(courier_headers, payload={"status": "on_the_way"}))).status, 409)
                bot = SimpleNamespace(send_message=AsyncMock())
                bot_app = {"bot": bot}
                self.assertEqual((await api_courier_status(request(courier_headers, payload={"status": "handed_to_courier"}, app=bot_app))).status, 200)
                self.assertIn("готовится и передаётся нашему курьеру", bot.send_message.await_args.args[1])
                bot.send_message.reset_mock()
                self.assertEqual((await api_courier_status(request(courier_headers, payload={"status": "on_the_way"}, app=bot_app))).status, 200)
                self.assertIn("Наш курьер выехал", bot.send_message.await_args.args[1])
                self.assertEqual((await api_courier_location(request(courier_headers, payload={"lat": 41.3, "lng": 69.2}))).status, 200)
                self.assertEqual((await api_courier_location(request(courier_headers, payload={"lat": 91, "lng": 69.2}))).status, 400)
                self.assertEqual((await api_customer_orders(request(owner_headers))).status, 200)
                own_order = await api_customer_order(request(owner_headers))
                foreign_order = await api_customer_order(request(other_headers))

                self.assertEqual(own_order.status, 200)
                self.assertEqual(json.loads(own_order.text)["order"]["location"]["lat"], 41.3)
                self.assertEqual(foreign_order.status, 404)
                self.assertEqual((await api_courier_status(request(courier_headers, payload={"status": "delivered"}))).status, 200)
                self.assertIsNone(get_customer_order(database_path, int(owner["id"]), order_id)["courier_lat"])

    async def test_admin_can_assign_only_registered_couriers(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "admin-assignment.sqlite3"
            admin_id, courier_id = 3301, 3302
            add_admin(database_path, admin_id, 900)
            add_courier(database_path, str(courier_id), admin_id)
            profile = link_customer_phone(database_path, 3303, "+998903303303")
            product_id = next(iter(PRODUCTS))
            order = build_order({
                "items": [{"id": product_id, "size_ml": 10, "quantity": 1}],
                "name": "Assignment customer", "phone": "+998903303303",
                "fulfillment": "delivery", "address": "Tashkent, 22/4",
                "note": "", "lat": 41.3, "lng": 69.2,
            }, products=PRODUCTS)
            order_id = save_order(order, 3303, "customer", database_path, user_id=int(profile["id"]))
            token = "assignment-test-token"
            admin_headers = {"X-Telegram-Init-Data": _signed_init_data(admin_id, token)}
            customer_headers = {"X-Telegram-Init-Data": _signed_init_data(3303, token)}
            request = SimpleNamespace(
                headers=admin_headers,
                match_info={"order_id": order_id},
                json=AsyncMock(return_value={"courier_id": courier_id}),
            )

            with patch("bot.main.DATABASE_PATH", database_path), patch("bot.main.BOT_TOKEN", token):
                self.assertEqual((await api_admin_orders(SimpleNamespace(headers=admin_headers))).status, 200)
                self.assertEqual((await api_admin_assign_order(SimpleNamespace(
                    headers=customer_headers,
                    match_info={"order_id": order_id},
                    json=AsyncMock(return_value={"courier_id": courier_id}),
                ))).status, 403)
                assigned = await api_admin_assign_order(request)

            self.assertEqual(assigned.status, 200)
            self.assertEqual(get_delivery_order(database_path, order_id)["courier_id"], courier_id)
            self.assertEqual(get_delivery_order(database_path, order_id)["status"], "confirmed")


class WebAdminProductApiTests(unittest.IsolatedAsyncioTestCase):
    async def test_admin_can_create_update_and_delete_product(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "admin-products.sqlite3"
            image = SimpleNamespace(
                filename="perfume.png",
                content_type="image/png",
                file=BytesIO(b"\x89PNG\r\n\x1a\nimage-bytes"),
            )
            create_request = SimpleNamespace(
                headers={"X-Telegram-Init-Data": "signed-admin"},
                post=AsyncMock(return_value={
                    "name": "New perfume",
                    "description": "Fresh scent",
                    "gender": "unisex",
                    "prices": json.dumps({"10": 100000, "20": 200000}),
                    "season_tags": json.dumps(["womens_day"]),
                    "is_available": "true",
                    "image": image,
                }),
            )
            with patch("bot.main.DATABASE_PATH", database_path), \
                 patch("bot.main.ROOT", Path(temp_dir)), \
                 patch("bot.main.authenticated_admin_id", return_value=9001):
                created = await api_admin_create_product(create_request)
                product_id = json.loads(created.text)["product_id"]
                update_request = SimpleNamespace(
                    headers={"X-Telegram-Init-Data": "signed-admin"},
                    match_info={"product_id": product_id},
                    post=AsyncMock(return_value={
                        "name": "Updated perfume",
                        "description": "Updated details",
                        "gender": "women",
                        "prices": json.dumps({"10": 150000}),
                        "season_tags": json.dumps(["winter", "navruz"]),
                        "is_available": "false",
                        "image": "",
                    }),
                )
                updated = await api_admin_update_product(update_request)
                listed = await api_products(SimpleNamespace(headers={
                    "X-Telegram-Init-Data": "signed-admin"
                }))
                product = next(
                    item for item in json.loads(listed.text)["products"]
                    if item["id"] == product_id
                )
                remove_image_request = SimpleNamespace(
                    headers={"X-Telegram-Init-Data": "signed-admin"},
                    match_info={"product_id": product_id},
                    post=AsyncMock(return_value={
                        "name": "Updated perfume",
                        "description": "Updated details",
                        "gender": "women",
                        "prices": json.dumps({"10": 150000}),
                        "is_available": "false",
                        "image": "",
                        "remove_image": "true",
                    }),
                )
                removed_image_update = await api_admin_update_product(remove_image_request)
                after_image_removal = await api_products(SimpleNamespace(headers={
                    "X-Telegram-Init-Data": "signed-admin"
                }))
                removed_product = next(
                    item for item in json.loads(after_image_removal.text)["products"]
                    if item["id"] == product_id
                )
                deleted = await api_admin_delete_product(SimpleNamespace(
                    headers={"X-Telegram-Init-Data": "signed-admin"},
                    match_info={"product_id": product_id},
                ))

        self.assertEqual(created.status, 201)
        self.assertEqual(updated.status, 200)
        self.assertEqual(product["name"], "Updated perfume")
        self.assertEqual(product["prices"], {"10": 150000})
        self.assertEqual(product["season_tags"], ["winter", "navruz"])
        self.assertFalse(product["is_available"])
        self.assertTrue(product["image"].startswith("/assets/products/admin-"))
        self.assertEqual(removed_image_update.status, 200)
        self.assertEqual(removed_product["image"], "")
        self.assertEqual(deleted.status, 200)

    async def test_non_admin_cannot_create_products(self):
        request = SimpleNamespace(headers={}, post=AsyncMock())
        with patch("bot.main.authenticated_admin_id", return_value=None):
            response = await api_admin_create_product(request)

        self.assertEqual(response.status, 403)
        request.post.assert_not_awaited()

    async def test_admin_can_select_a_holiday_campaign(self):
        with TemporaryDirectory() as temp_dir:
            request = SimpleNamespace(
                headers={"X-Telegram-Init-Data": "signed-admin"},
                json=AsyncMock(return_value={"season": "womens_day"}),
            )
            with patch("bot.main.DATABASE_PATH", Path(temp_dir) / "settings.sqlite3"), \
                 patch("bot.main.authenticated_admin_id", return_value=9001):
                response = await api_admin_settings(request)
            self.assertEqual(response.status, 200)
            self.assertEqual(json.loads(response.text)["season"], "womens_day")

            request.json = AsyncMock(return_value={"season": "not-a-holiday"})
            with patch("bot.main.DATABASE_PATH", Path(temp_dir) / "settings.sqlite3"), \
                 patch("bot.main.authenticated_admin_id", return_value=9001):
                rejected = await api_admin_settings(request)
            self.assertEqual(rejected.status, 400)


class ProductViewAdminApiTests(unittest.IsolatedAsyncioTestCase):
    async def test_signed_user_views_feed_admin_analytics_and_report(self):
        token = "view-test-token"
        telegram_id = 9025
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "views.sqlite3"
            profile = link_customer_phone(database_path, telegram_id, "+998909025025")
            set_customer_name(database_path, telegram_id, "Madina")
            product_id = create_product(
                database_path, "Amber Bloom", 180000, "", "image-id", 9001,
                prices={"10": 180000},
            )
            init_data = _signed_init_data(telegram_id, token)
            view_request = SimpleNamespace(
                headers={"X-Telegram-Init-Data": init_data},
                json=AsyncMock(return_value={"events": [
                    {"event_id": "session-view-1", "product_id": product_id},
                    {"event_id": "session-view-1", "product_id": product_id},
                ]}),
            )
            bot = SimpleNamespace(send_message=AsyncMock())
            with patch("bot.main.DATABASE_PATH", database_path), \
                 patch("bot.main.BOT_TOKEN", token):
                view_response = await api_record_product_views(view_request)
                with patch("bot.main.authenticated_admin_id", return_value=9001):
                    analytics_response = await api_admin_analytics(SimpleNamespace(headers={}))
                    users_response = await api_admin_users(SimpleNamespace(
                        headers={}, query={"page": "0", "q": "Madina"}
                    ))
                    report_response = await api_admin_send_view_report(SimpleNamespace(
                        headers={}, app={"bot": bot}
                    ))

        self.assertEqual(view_response.status, 200)
        self.assertEqual(json.loads(view_response.text)["recorded"], 1)
        analytics = json.loads(analytics_response.text)
        self.assertEqual(analytics["top_viewed"][0]["name"], "Amber Bloom")
        self.assertEqual(analytics["top_viewed"][0]["view_count"], 1)
        self.assertEqual(analytics["total_users"], 1)
        users = json.loads(users_response.text)
        self.assertEqual(users["users"][0]["telegram_id"], telegram_id)
        self.assertEqual(users["users"][0]["view_count"], 1)
        self.assertEqual(report_response.status, 200)
        self.assertIn("Amber Bloom", bot.send_message.await_args.args[1])
        self.assertEqual(bot.send_message.await_args.args[0], 9001)

    async def test_view_events_require_a_valid_telegram_session(self):
        response = await api_record_product_views(SimpleNamespace(
            headers={}, json=AsyncMock(return_value={"events": []})
        ))

        self.assertEqual(response.status, 401)


class WebProfileApiTests(unittest.IsolatedAsyncioTestCase):
    async def test_config_returns_profile_for_valid_telegram_user(self):
        token = "test-bot-token"
        telegram_id = 9011
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "profile.sqlite3"
            link_customer_phone(database_path, telegram_id, "+998901234567")
            set_customer_name(database_path, telegram_id, "Ali")
            request = SimpleNamespace(headers={
                "X-Telegram-Init-Data": _signed_init_data(telegram_id, token)
            })

            with patch("bot.main.DATABASE_PATH", database_path), patch("bot.main.BOT_TOKEN", token):
                response = await api_config(request)

        self.assertEqual(json.loads(response.text)["profile"], {
            "name": "Ali", "phone": "+998901234567"
        })


class ProfileAndAddressApiTests(unittest.IsolatedAsyncioTestCase):
    async def test_profile_requires_valid_init_data_and_rejects_phone_conflict(self):
        token = "profile-api-test"
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "profile.sqlite3"
            link_customer_phone(database_path, 7001, "+998907001001")
            request = SimpleNamespace(
                headers={"X-Telegram-Init-Data": _signed_init_data(7002, token)},
                json=AsyncMock(return_value={"name": "Second", "phone": "+998 90 700 10 01"}),
            )
            invalid_request = SimpleNamespace(headers={}, json=AsyncMock(return_value={}))
            with patch("bot.main.DATABASE_PATH", database_path), patch("bot.main.BOT_TOKEN", token):
                self.assertEqual((await api_profile(invalid_request)).status, 401)
                conflict = await api_profile(request)

            self.assertEqual(conflict.status, 400)
            self.assertIn("linked to another", json.loads(conflict.text)["error"])

    async def test_customer_addresses_are_authenticated_and_scoped(self):
        token = "addresses-api-test"
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "addresses.sqlite3"
            profile = link_customer_phone(database_path, 7101, "+998907101001")
            add_saved_address(database_path, int(profile["id"]), 41.3, 69.2, "Toshkent, uy 17")
            request = SimpleNamespace(
                headers={"X-Telegram-Init-Data": _signed_init_data(7101, token)}
            )
            unauthenticated = SimpleNamespace(headers={})
            with patch("bot.main.DATABASE_PATH", database_path), patch("bot.main.BOT_TOKEN", token):
                self.assertEqual((await api_customer_addresses(unauthenticated)).status, 401)
                response = await api_customer_addresses(request)

            self.assertEqual(response.status, 200)
            addresses = json.loads(response.text)["addresses"]
            self.assertEqual(len(addresses), 1)
            self.assertEqual((addresses[0]["lat"], addresses[0]["lng"]), (41.3, 69.2))


class WebOrderApiTests(unittest.IsolatedAsyncioTestCase):
    async def test_click_confirmation_notifies_admin_once(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "click-order.sqlite3"
            order = build_order({
                "items": [{"id": "gaba", "size_ml": 10, "quantity": 1}],
                "name": "Ali", "phone": "+998901234567", "fulfillment": "pickup",
                "address": "", "note": "", "payment_method": "click",
            }, products=PRODUCTS)
            order_id = save_order(order, 0, "", database_path)
            self.assertTrue(set_click_invoice_id(database_path, order_id, 123456))
            request = SimpleNamespace(
                app={"bot": SimpleNamespace()},
                headers={},
                json=AsyncMock(return_value={"invoice_id": "123456"}),
                match_info={"order_id": order_id},
            )

            with patch("bot.main.DATABASE_PATH", database_path), \
                 patch("bot.main.ADMIN_CHAT_ID", "9001"), \
                 patch("bot.main.notify_admin_reliably", new=AsyncMock(return_value=True)) as notifier:
                response = await api_click_payment_confirmation(request)
                repeated_response = await api_click_payment_confirmation(request)

            self.assertEqual(response.status, 200)
            self.assertEqual(repeated_response.status, 200)
            self.assertEqual(notifier.await_count, 1)
            self.assertEqual(get_delivery_order(database_path, order_id)["payment_status"], "customer_confirmed")

    async def test_manual_card_order_is_sent_for_admin_review_without_invoice(self):
        product_id = next(iter(PRODUCTS))
        payload = {
            "items": [{"id": product_id, "size_ml": 10, "quantity": 1}],
            "name": "Web customer", "phone": "+998901234567",
            "fulfillment": "pickup", "payment_method": "click",
            "manual_card_payment": True, "address": "", "note": "",
        }
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "manual-card.sqlite3"
            with patch("bot.main.DATABASE_PATH", database_path), \
                 patch("bot.main.ADMIN_CHAT_ID", "9001"), \
                 patch("bot.main.get_products", return_value=PRODUCTS), \
                 patch("bot.main.closed_message", return_value=None), \
                 patch("bot.main.click_merchant_config", return_value=None), \
                 patch("bot.main.schedule_post_order_tasks"), \
                 patch("bot.main.notify_admin_reliably", new=AsyncMock(return_value=True)) as notifier:
                order_id, _, notified, _ = await save_and_notify_guest_order(
                    SimpleNamespace(), payload
                )

            stored_order = get_delivery_order(database_path, order_id)
            self.assertTrue(notified)
            self.assertIsNone(stored_order["click_invoice_id"])
            self.assertEqual(stored_order["payment_status"], "customer_confirmed")
            notifier.assert_awaited_once()

    async def test_manual_card_api_skips_click_invoice_creation(self):
        payload = {"payment_method": "click", "manual_card_payment": True}
        request = SimpleNamespace(
            app={"bot": SimpleNamespace()},
            headers={},
            json=AsyncMock(return_value=payload),
        )
        with patch("bot.main.click_merchant_config", return_value=None), \
             patch("bot.main.save_and_notify_guest_order", new=AsyncMock(
                 return_value=("CARD1", 125000, True, False)
             )) as save_order_handler, \
             patch("bot.main.create_invoice", new=AsyncMock()) as invoice_creator:
            response = await api_create_order(request)

        result = json.loads(response.text)
        self.assertEqual(response.status, 200)
        self.assertEqual(result["payment"]["status"], "customer_confirmed")
        self.assertIsNone(result["payment"]["invoice_id"])
        self.assertTrue(save_order_handler.await_args.args[1]["manual_card_payment"])
        invoice_creator.assert_not_awaited()

    async def test_guest_order_status_does_not_message_telegram_id_zero(self):
        bot = SimpleNamespace(send_message=AsyncMock())

        await notify_customer_order_status(
            bot, {"customer_telegram_id": 0, "order_id": "GUEST1"}, "confirmed", Path("unused")
        )

        bot.send_message.assert_not_awaited()

    async def test_unsigned_website_order_uses_guest_order_handler(self):
        request = SimpleNamespace(
            app={"bot": SimpleNamespace()},
            headers={},
            json=AsyncMock(return_value={"items": []}),
        )

        with patch("bot.main.save_and_notify_guest_order", new=AsyncMock(
            return_value=("GUEST1", 250000, True, False)
        )) as guest_handler:
            response = await api_create_order(request)

        self.assertEqual(response.status, 200)
        guest_handler.assert_awaited_once()
        self.assertTrue(json.loads(response.text)["admin_notified"])

    async def test_guest_order_is_server_priced_and_notified(self):
        product_id = next(iter(PRODUCTS))
        payload = {
            "items": [{"id": product_id, "size_ml": 10, "quantity": 1}],
            "name": "Web customer", "phone": "+998901234567",
            "fulfillment": "pickup", "payment_method": "on_receipt",
            "address": "", "note": "", "idempotency_key": "guest-test",
        }
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "guest.sqlite3"
            with patch("bot.main.DATABASE_PATH", database_path), \
                 patch("bot.main.ADMIN_CHAT_ID", "9001"), \
                 patch("bot.main.get_products", return_value=PRODUCTS), \
                 patch("bot.main.closed_message", return_value=None), \
                 patch("bot.main.schedule_post_order_tasks"), \
                 patch("bot.main.notify_admin", new=AsyncMock(return_value=True)) as notifier:
                order_id, total, notified, invoice_sent = await save_and_notify_guest_order(
                    SimpleNamespace(), payload
                )

            self.assertTrue(order_id)
            self.assertEqual(total, PRODUCTS[product_id]["prices"]["10"])
            self.assertTrue(notified)
            self.assertFalse(invoice_sent)
            self.assertIsNone(notifier.await_args.args[4])

    async def test_guest_delivery_requires_and_persists_house_number(self):
        product_id = next(iter(PRODUCTS))
        payload = {
            "items": [{"id": product_id, "size_ml": 10, "quantity": 1}],
            "name": "Web customer", "phone": "+998901234567",
            "fulfillment": "delivery", "payment_method": "on_receipt",
            "address": "https://maps.google.com/?q=41.3,69.2", "lat": 41.3, "lng": 69.2,
            "note": "", "idempotency_key": "guest-delivery-test",
        }
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "guest-delivery.sqlite3"
            dependencies = (
                patch("bot.main.DATABASE_PATH", database_path),
                patch("bot.main.ADMIN_CHAT_ID", "9001"),
                patch("bot.main.get_products", return_value=PRODUCTS),
                patch("bot.main.closed_message", return_value=None),
                patch("bot.main.schedule_post_order_tasks"),
                patch("bot.main.notify_admin", new=AsyncMock(return_value=True)),
            )
            with dependencies[0], dependencies[1], dependencies[2], dependencies[3], dependencies[4], dependencies[5]:
                with self.assertRaises(ValueError):
                    await save_and_notify_guest_order(SimpleNamespace(), dict(payload))

                payload["house_number"] = "17/7"
                order_id, _, notified, _ = await save_and_notify_guest_order(
                    SimpleNamespace(), payload
                )

            stored = get_delivery_order(database_path, order_id)
            self.assertTrue(notified)
            self.assertIn("uy 17/7", stored["address"])

    async def test_unsigned_guest_cannot_request_telegram_payment(self):
        request = SimpleNamespace(
            app={"bot": SimpleNamespace()},
            headers={},
            json=AsyncMock(return_value={"payment_method": "telegram"}),
        )

        with patch("bot.main.save_and_notify_guest_order", new=AsyncMock()) as guest_handler:
            response = await api_create_order(request)

        self.assertEqual(response.status, 400)
        guest_handler.assert_not_awaited()

    async def test_order_notification_failure_is_not_reported_as_success(self):
        request = SimpleNamespace(
            app={"bot": SimpleNamespace()},
            headers={"X-Telegram-Init-Data": "signed-init-data"},
            json=AsyncMock(return_value={"items": []}),
        )

        with patch("bot.main.validate_telegram_init_data", return_value={"id": 123}), \
             patch("bot.main.save_and_notify_order", new=AsyncMock(
                 return_value=("ORDER1", 0, False, False)
             )):
            response = await api_create_order(request)

        self.assertEqual(response.status, 503)
        self.assertEqual(json.loads(response.text), {
            "ok": False,
            "error": "admin_notification_failed",
            "order_id": "ORDER1",
            "admin_notified": False,
        })

    async def test_successful_mini_app_order_sends_customer_confirmation(self):
        telegram_id = 2314
        bot = SimpleNamespace(send_message=AsyncMock())
        request = SimpleNamespace(
            app={"bot": bot},
            headers={"X-Telegram-Init-Data": "signed-init-data"},
            json=AsyncMock(return_value={"payment_method": "on_receipt"}),
        )
        stored_order = {
            "items_json": json.dumps([{
                "name": "A&B", "size_ml": 10, "quantity": 1, "unit_price": 250000,
            }]),
            "customer_name": "Ali",
            "order_phone": "+998901234567",
            "payment_method": "on_receipt",
            "fulfillment": "pickup",
            "address": "",
            "note": "",
            "total": 250000,
        }

        with patch("bot.main.validate_telegram_init_data", return_value={"id": telegram_id, "language_code": "en"}), \
             patch("bot.main.save_and_notify_order", new=AsyncMock(return_value=("ORDER2", 250000, True, False))), \
             patch("bot.main.get_delivery_order", return_value=stored_order), \
             patch("bot.main.get_customer_by_telegram", return_value={"language": "en"}):
            response = await api_create_order(request)

        self.assertEqual(response.status, 200)
        bot.send_message.assert_awaited_once()
        self.assertEqual(bot.send_message.await_args.args[0], telegram_id)
        self.assertIn("Your order is confirmed", bot.send_message.await_args.args[1])
        self.assertIn("ORDER2", bot.send_message.await_args.args[1])
        self.assertIn("Ali", bot.send_message.await_args.args[1])
        self.assertEqual(bot.send_message.await_args.kwargs["parse_mode"], "HTML")

    async def test_confirmation_send_failure_does_not_fail_saved_order(self):
        bot = SimpleNamespace(send_message=AsyncMock(side_effect=RuntimeError("Telegram unavailable")))
        request = SimpleNamespace(
            app={"bot": bot},
            headers={"X-Telegram-Init-Data": "signed-init-data"},
            json=AsyncMock(return_value={"payment_method": "on_receipt"}),
        )
        stored_order = {
            "items_json": "[]", "payment_method": "on_receipt", "fulfillment": "pickup",
            "address": "", "note": "", "total": 0,
        }

        with patch("bot.main.validate_telegram_init_data", return_value={"id": 2314}), \
             patch("bot.main.save_and_notify_order", new=AsyncMock(return_value=("ORDER3", 0, True, False))), \
             patch("bot.main.get_delivery_order", return_value=stored_order), \
             patch("bot.main.get_customer_by_telegram", return_value={"language": "uz"}):
            response = await api_create_order(request)

        self.assertEqual(response.status, 200)
        self.assertTrue(json.loads(response.text)["ok"])


class CustomerOrderConfirmationTests(unittest.TestCase):
    def test_confirmation_has_order_summary_and_escapes_customer_content(self):
        order = {
            "items_json": json.dumps([{
                "name": "A&B", "size_ml": 10, "quantity": 2, "unit_price": 125000,
            }]),
            "customer_name": "Ali",
            "order_phone": "+998901234567",
            "payment_method": "click",
            "fulfillment": "delivery",
            "address": "Tashkent <center>",
            "note": "Call <me>",
            "total": 250000,
        }

        message = format_customer_order_confirmation("ORDER1", order, "en")

        self.assertIn("Your order has been registered", message)
        self.assertIn("ORDER1", message)
        self.assertIn("A&amp;B", message)
        self.assertIn("Tashkent &lt;center&gt;", message)
        self.assertIn("Click payment confirmation is pending", message)
        self.assertIn("Delivery: Free", message)
        self.assertIn("Total: 250 000 UZS", message)


class StartMenuTests(unittest.IsolatedAsyncioTestCase):
    async def test_start_keyboard_opens_mini_app_and_offers_language_fallback(self):
        keyboard = start_inline_keyboard("https://attar.example.uz", "uz-Cyrl")
        buttons = [button for row in keyboard.inline_keyboard for button in row]

        self.assertEqual(buttons[0].text, "🛍 Дўконни очиш")
        self.assertEqual(buttons[0].web_app.url, "https://attar.example.uz")
        self.assertEqual(buttons[1].callback_data, "language:choose")

    async def test_start_uses_telegram_cyrillic_locale_for_inline_and_registration(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "start.sqlite3"
            message = SimpleNamespace(
                from_user=SimpleNamespace(id=12345, first_name="Ali", language_code="uz-Cyrl"),
                answer=AsyncMock(),
            )
            state = SimpleNamespace(clear=AsyncMock(), set_state=AsyncMock())

            with patch("bot.main.WEBAPP_URL", "https://attar.example.uz"):
                await show_menu(message, state, database_path)

        self.assertEqual(message.answer.await_count, 2)
        inline_markup = message.answer.await_args_list[0].kwargs["reply_markup"]
        self.assertEqual(inline_markup.inline_keyboard[0][0].web_app.url, "https://attar.example.uz")
        self.assertIn("Хайрли", message.answer.await_args_list[0].args[0])
        contact_markup = message.answer.await_args_list[1].kwargs["reply_markup"]
        self.assertEqual(contact_markup.keyboard[0][0].text, "📱 Рақамни улашиш")

    def test_customer_language_storage_accepts_uzbek_cyrillic(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "language.sqlite3"
            link_customer_phone(database_path, 3456, "+998903456789")

            self.assertTrue(set_customer_language(database_path, 3456, "uz-Cyrl"))
            self.assertEqual(get_customer_by_telegram(database_path, 3456)["language"], "uz-Cyrl")

    async def test_successful_mini_app_order_sends_customer_confirmation(self):
        telegram_id = 2314
        bot = SimpleNamespace(send_message=AsyncMock())
        request = SimpleNamespace(
            app={"bot": bot},
            headers={"X-Telegram-Init-Data": "signed-init-data"},
            json=AsyncMock(return_value={"payment_method": "on_receipt"}),
        )
        stored_order = {
            "items_json": json.dumps([{
                "name": "A&B", "size_ml": 10, "quantity": 1, "unit_price": 250000,
            }]),
            "payment_method": "on_receipt",
            "fulfillment": "pickup",
            "address": "",
            "note": "",
            "total": 250000,
        }

        with patch("bot.main.validate_telegram_init_data", return_value={"id": telegram_id, "language_code": "en"}), \
             patch("bot.main.save_and_notify_order", new=AsyncMock(return_value=("ORDER2", 250000, True, False))), \
             patch("bot.main.get_delivery_order", return_value=stored_order), \
             patch("bot.main.get_customer_by_telegram", return_value={"language": "en"}):
            response = await api_create_order(request)

        self.assertEqual(response.status, 200)
        bot.send_message.assert_awaited_once()
        self.assertEqual(bot.send_message.await_args.args[0], telegram_id)
        self.assertIn("Your order is confirmed", bot.send_message.await_args.args[1])
        self.assertIn("ORDER2", bot.send_message.await_args.args[1])
        self.assertEqual(bot.send_message.await_args.kwargs["parse_mode"], "HTML")

    async def test_confirmation_send_failure_does_not_fail_saved_order(self):
        bot = SimpleNamespace(send_message=AsyncMock(side_effect=RuntimeError("Telegram unavailable")))
        request = SimpleNamespace(
            app={"bot": bot},
            headers={"X-Telegram-Init-Data": "signed-init-data"},
            json=AsyncMock(return_value={"payment_method": "on_receipt"}),
        )
        stored_order = {
            "items_json": "[]", "payment_method": "on_receipt", "fulfillment": "pickup",
            "address": "", "note": "", "total": 0,
        }

        with patch("bot.main.validate_telegram_init_data", return_value={"id": 2314}), \
             patch("bot.main.save_and_notify_order", new=AsyncMock(return_value=("ORDER3", 0, True, False))), \
             patch("bot.main.get_delivery_order", return_value=stored_order), \
             patch("bot.main.get_customer_by_telegram", return_value={"language": "uz"}):
            response = await api_create_order(request)

        self.assertEqual(response.status, 200)
        self.assertTrue(json.loads(response.text)["ok"])


class CustomerOrderConfirmationTests(unittest.TestCase):
    def test_confirmation_has_order_summary_and_escapes_customer_content(self):
        order = {
            "items_json": json.dumps([{
                "name": "A&B", "size_ml": 10, "quantity": 2, "unit_price": 125000,
            }]),
            "payment_method": "click",
            "fulfillment": "delivery",
            "address": "Tashkent <center>",
            "note": "Call <me>",
            "total": 250000,
        }

        message = format_customer_order_confirmation("ORDER1", order, "en")

        self.assertIn("Your order has been registered", message)
        self.assertIn("ORDER1", message)
        self.assertIn("A&amp;B", message)
        self.assertIn("Tashkent &lt;center&gt;", message)
        self.assertIn("Click payment confirmation is pending", message)
        self.assertIn("Delivery: Free", message)
        self.assertIn("Total: 250 000 UZS", message)


class StartMenuTests(unittest.IsolatedAsyncioTestCase):
    async def test_start_keyboard_opens_mini_app_and_offers_language_fallback(self):
        keyboard = start_inline_keyboard("https://attar.example.uz", "uz-Cyrl")
        buttons = [button for row in keyboard.inline_keyboard for button in row]

        self.assertEqual(buttons[0].text, "🛍 Дўконни очиш")
        self.assertEqual(buttons[0].web_app.url, "https://attar.example.uz")
        self.assertEqual(buttons[1].callback_data, "language:choose")

    async def test_start_uses_telegram_cyrillic_locale_for_inline_and_registration(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "start.sqlite3"
            message = SimpleNamespace(
                from_user=SimpleNamespace(id=12345, first_name="Ali", language_code="uz-Cyrl"),
                answer=AsyncMock(),
            )
            state = SimpleNamespace(clear=AsyncMock(), set_state=AsyncMock())

            with patch("bot.main.WEBAPP_URL", "https://attar.example.uz"):
                await show_menu(message, state, database_path)

        self.assertEqual(message.answer.await_count, 2)
        inline_markup = message.answer.await_args_list[0].kwargs["reply_markup"]
        self.assertEqual(inline_markup.inline_keyboard[0][0].web_app.url, "https://attar.example.uz")
        self.assertIn("Хайрли", message.answer.await_args_list[0].args[0])
        contact_markup = message.answer.await_args_list[1].kwargs["reply_markup"]
        self.assertEqual(contact_markup.keyboard[0][0].text, "📱 Рақамни улашиш")

    def test_customer_language_storage_accepts_uzbek_cyrillic(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "language.sqlite3"
            profile = link_customer_phone(database_path, 3456, "+998903456789")

            self.assertTrue(set_customer_language(database_path, 3456, "uz-Cyrl"))
            self.assertEqual(get_customer_by_telegram(database_path, 3456)["language"], "uz-Cyrl")
            self.assertIsNotNone(profile)


class MiniAppProfileRegistrationTests(unittest.IsolatedAsyncioTestCase):
    async def test_first_mini_app_order_registers_profile_and_persists_order(self):
        telegram_id = 9021
        product_id = next(iter(PRODUCTS))
        payload = {
            "items": [{"id": product_id, "quantity": 1}],
            "name": "Said", "phone": "90 123 45 67", "use_saved_profile": False,
            "fulfillment": "pickup", "payment_method": "on_receipt",
            "address": "", "lat": None, "lng": None, "note": "",
            "idempotency_key": "first-webapp-order",
        }
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "webapp.sqlite3"
            with patch("bot.main.DATABASE_PATH", database_path), \
                 patch("bot.main.closed_message", return_value=None), \
                  patch("bot.main.schedule_post_order_tasks"), \
                 patch("bot.main.notify_admin", new=AsyncMock(return_value=True)):
                order_id, total, _, _ = await save_and_notify_order(
                    SimpleNamespace(), payload,
                    {"id": telegram_id, "first_name": "Said", "username": "said"},
                )

            profile = get_customer_by_telegram(database_path, telegram_id)
            self.assertEqual(profile["name"], "Said")
            self.assertEqual(profile["phone"], "+998901234567")
            self.assertEqual(len(list_customer_orders(database_path, int(profile["id"]))), 1)
            self.assertEqual(total, PRODUCTS[product_id]["price"])


class WebAppDataOrderTests(unittest.IsolatedAsyncioTestCase):
    async def test_malformed_web_app_data_is_rejected_without_raising(self):
        message = SimpleNamespace(
            from_user=SimpleNamespace(id=9022),
            web_app_data=SimpleNamespace(data="{not-json"),
            answer=AsyncMock(),
        )

        await receive_order(message, SimpleNamespace())

        message.answer.assert_awaited_once()
        self.assertIn("Buyurtma", message.answer.await_args.args[0])

    async def test_admin_notification_exception_keeps_saved_order_and_responds(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "web-app-data.sqlite3"
            telegram_id = 9023
            profile = link_customer_phone(database_path, telegram_id, "+998909023023")
            set_customer_name(database_path, telegram_id, "Said")
            product_id = next(iter(PRODUCTS))
            payload = {
                "items": [{"id": product_id, "quantity": 1}],
                "fulfillment": "pickup", "address": "", "note": "",
                "payment_method": "on_receipt", "idempotency_key": "notify-error-test",
            }
            message = SimpleNamespace(
                from_user=SimpleNamespace(
                    id=telegram_id, username="said", full_name="Said",
                ),
                web_app_data=SimpleNamespace(data=json.dumps(payload)),
                answer=AsyncMock(),
            )
            with patch("bot.main.DATABASE_PATH", database_path), \
                 patch("bot.main.get_products", return_value=PRODUCTS), \
                 patch("bot.main.schedule_post_order_tasks"), \
                 patch("bot.main.notify_admin_reliably", new=AsyncMock(side_effect=RuntimeError("Telegram unavailable"))):
                await receive_order(message, SimpleNamespace())

            saved_orders = list_customer_orders(database_path, int(profile["id"]))

        self.assertEqual(len(saved_orders), 1)
        self.assertIn("saqlandi", message.answer.await_args.args[0])


class RepeatOrderTests(unittest.IsolatedAsyncioTestCase):
    async def test_latest_order_is_restored_to_the_cart(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "orders.sqlite3"
            telegram_id = 1301
            profile = link_customer_phone(database_path, telegram_id, "+998901301301")
            product_id = next(iter(PRODUCTS))
            order = build_order({
                "items": [{"id": product_id, "quantity": 2}],
                "name": "Ali", "phone": "+998901301301", "fulfillment": "pickup",
                "address": "", "note": "",
            }, products=get_products(database_path))
            save_order(order, telegram_id, "ali", database_path, user_id=cast(int, profile["id"]))
            message = SimpleNamespace(
                from_user=SimpleNamespace(id=telegram_id), answer=AsyncMock()
            )

            await repeat_last_order(message, database_path)

            message.answer.assert_awaited_once()
            self.assertIn("so'm", message.answer.await_args.args[0])
            self.assertIsNotNone(message.answer.await_args.kwargs["reply_markup"])


class BroadcastHandlerTests(unittest.IsolatedAsyncioTestCase):
    async def test_admin_broadcast_copies_message_to_customers(self):
        with TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "orders.sqlite3"
            customer_id = 1401
            link_customer_phone(database_path, customer_id, "+998901401401")
            state = AsyncMock()
            state.get_data.return_value = {"chat_id": 9001, "message_id": 77}
            callback = SimpleNamespace(
                from_user=SimpleNamespace(id=9001), answer=AsyncMock(), message=None
            )
            bot = SimpleNamespace(copy_message=AsyncMock())

            with patch.dict(os.environ, {"ADMIN_IDS": "9001"}), patch(
                "bot.business_features.asyncio.sleep", new=AsyncMock()
            ):
                await send_broadcast(callback, state, bot, database_path)

            bot.copy_message.assert_awaited_once_with(
                chat_id=customer_id, from_chat_id=9001, message_id=77
            )
            state.clear.assert_awaited_once()


class ReverseGeocodingTests(unittest.IsolatedAsyncioTestCase):
    async def test_google_failure_falls_back_to_nominatim(self):
        with patch.dict(os.environ, {"GOOGLE_GEOCODING_API_KEY": "test-key"}):
            with patch("bot.geocoding._google_reverse_geocode", new=AsyncMock(return_value=None)) as google:
                with patch("bot.geocoding._nominatim_reverse_geocode", new=AsyncMock(return_value="Tashkent")) as nominatim:
                    address = await reverse_geocode(41.3, 69.2)

        self.assertEqual(address, "Tashkent")
        google.assert_awaited_once()
        nominatim.assert_awaited_once()

    async def test_google_success_skips_nominatim(self):
        with patch.dict(os.environ, {"GOOGLE_GEOCODING_API_KEY": "test-key"}):
            with patch("bot.geocoding._google_reverse_geocode", new=AsyncMock(return_value="Tashkent")):
                with patch("bot.geocoding._nominatim_reverse_geocode", new=AsyncMock()) as nominatim:
                    address = await reverse_geocode(41.3, 69.2)

        self.assertEqual(address, "Tashkent")
        nominatim.assert_not_awaited()

    def test_telegram_payment_config_validates_currency_and_minor_unit(self):
        with patch.dict(os.environ, {
            "PAYMENT_PROVIDER_TOKEN": "test-provider-token",
            "PAYMENT_CURRENCY": "UZS",
            "PAYMENT_MINOR_UNIT": "100",
        }):
            self.assertEqual(payment_config(), ("test-provider-token", "UZS", 100))
        with patch.dict(os.environ, {
            "PAYMENT_PROVIDER_TOKEN": "test-provider-token",
            "PAYMENT_CURRENCY": "UZS",
            "PAYMENT_MINOR_UNIT": "0",
        }):
            self.assertIsNone(payment_config())


class TelegramShopKeyboardTests(unittest.TestCase):
    def test_comma_separated_admin_chat_ids_receive_admin_permissions(self):
        with patch.dict(os.environ, {"ADMIN_IDS": "", "ADMIN_CHAT_ID": "9001, 9002"}):
            self.assertTrue(is_admin(Path("unused.sqlite3"), 9002))

    def test_phone_normalization_requires_uzbek_number(self):
        self.assertEqual(normalize_phone("90 123 45 67"), "+998901234567")
        with self.assertRaises(ValueError):
            normalize_phone("+1 202 555 0100")
        self.assertEqual(normalize_order_phone("+1 202 555 0100"), "+12025550100")

    def test_delivery_address_includes_house_number(self):
        self.assertEqual(format_delivery_address("Toshkent, Chilonzor", "17/7"), "Toshkent, Chilonzor, uy 17/7")
        with self.assertRaises(ValueError):
            format_delivery_address("Toshkent", "")
        with self.assertRaises(ValueError):
            format_delivery_address("", "17/7")

    def test_webapp_url_busts_telegram_cache_and_preserves_existing_query(self):
        self.assertEqual(
            version_webapp_url("https://attar.example.uz/?source=bot&ui=old"),
            "https://attar.example.uz/?source=bot&ui=attar-ui-8",
        )

    def test_persistent_main_keyboard_keeps_only_chat_order_button(self):
        keyboard = main_menu_keyboard("https://attar.example.uz")
        buttons = [button for row in keyboard.keyboard for button in row]

        self.assertTrue(keyboard.is_persistent)
        self.assertEqual(
            [button.text for button in buttons],
            ["🛒 Botda buyurtma", "📦 Buyurtmalarim", "🔁 Oxirgi buyurtma", "🌐 Til / Язык", "📞 Aloqa / Yordam"],
        )
        self.assertNotIn("Mini App", [button.text for button in buttons])

    def test_admin_keyboard_exposes_product_management_only_for_admin(self):
        customer = main_menu_keyboard("", is_admin=False)
        admin = main_menu_keyboard("", is_admin=True)

        self.assertNotIn("⚙️ Mahsulotlar", [button.text for row in customer.keyboard for button in row])
        self.assertIn("⚙️ Mahsulotlar", [button.text for row in admin.keyboard for button in row])

    def test_main_keyboard_keeps_chat_order_when_webapp_is_not_configured(self):
        keyboard = main_menu_keyboard("")

        self.assertEqual(
            [button.text for button in keyboard.keyboard[0]],
            ["🛒 Botda buyurtma"],
        )

    def test_russian_menu_uses_russian_customer_actions(self):
        keyboard = main_menu_keyboard("", language="ru")
        buttons = [button.text for row in keyboard.keyboard for button in row]

        self.assertEqual(buttons[:3], ["🛒 Заказать в боте", "📦 Мои заказы", "🔁 Повторить заказ"])

    def test_product_menu_contains_every_catalog_product(self):
        callbacks = []
        for page in range(2):
            keyboard = product_menu_keyboard({}, page=page)
            callbacks.extend(button.callback_data for row in keyboard.inline_keyboard for button in row)

        self.assertEqual(
            {data for data in callbacks if data and data.startswith("shop:product:")},
            {f"shop:product:{product_id}" for product_id in PRODUCTS},
        )
        self.assertIn("shop:cart", callbacks)

    def test_product_menu_is_paginated_for_large_catalogs(self):
        products: dict[str, dict[str, Any]] = {f"product-{index}": {"name": f"Product {index}", "price": 1000} for index in range(12)}

        first_page = product_menu_keyboard({}, products)
        second_page = product_menu_keyboard({}, products, page=1)
        first_callbacks = [button.callback_data for row in first_page.inline_keyboard for button in row]
        second_callbacks = [button.callback_data for row in second_page.inline_keyboard for button in row]

        self.assertIn("shop:products:page:all:1", first_callbacks)
        self.assertIn("shop:products:page:all:0", second_callbacks)
        self.assertEqual(sum(data.startswith("shop:product:") for data in first_callbacks if data), 10)

    def test_cart_summary_uses_catalog_prices(self):
        summary = cart_message_text({"gaba:10": 2})

        self.assertIn(PRODUCTS["gaba"]["name"], summary)
        self.assertIn("10 ml", summary)
        self.assertIn("500 000 so'm", summary)

    def test_russian_cart_uses_russian_labels(self):
        summary = cart_message_text({"gaba:10": 1}, language="ru")
        keyboard = cart_keyboard({"gaba:10": 1}, language="ru")
        labels = [button.text for row in keyboard.inline_keyboard for button in row]

        self.assertIn("Ваша корзина", summary)
        self.assertIn("Итого", summary)
        self.assertIn("✅ Оформить заказ", labels)

    def test_cart_keyboard_exposes_quantity_and_checkout_actions(self):
        keyboard = cart_keyboard({"gaba:10": 1})
        callback_data = [button.callback_data for row in keyboard.inline_keyboard for button in row]

        self.assertIn("shop:inc:gaba:10", callback_data)
        self.assertIn("shop:dec:gaba:10", callback_data)
        self.assertIn("shop:checkout", callback_data)


class TelegramInitDataTests(unittest.TestCase):
    def signed_init_data(self, token: str) -> str:
        pairs = {
            "auth_date": str(int(time.time())),
            "user": '{"id":9001,"first_name":"Admin"}',
        }
        data_check_string = "\n".join(
            f"{key}={value}" for key, value in sorted(pairs.items())
        )
        secret_key = hmac.new(
            b"WebAppData", token.encode("utf-8"), hashlib.sha256
        ).digest()
        pairs["hash"] = hmac.new(
            secret_key,
            data_check_string.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        return "&".join(f"{key}={value}" for key, value in pairs.items())

    def test_valid_init_data_returns_telegram_user(self):
        import bot.main as main_module

        original = main_module.BOT_TOKEN
        main_module.BOT_TOKEN = "123456:test-token"
        try:
            user: dict[str, Any] = validate_telegram_init_data(
                self.signed_init_data("123456:test-token")
            )
        finally:
            main_module.BOT_TOKEN = original

        self.assertEqual(user["id"], 9001)

    def test_rejected_when_hash_is_tampered(self):
        import bot.main as main_module

        original = main_module.BOT_TOKEN
        main_module.BOT_TOKEN = "123456:test-token"
        try:
            init_data = self.signed_init_data("123456:test-token")
            hash_index = init_data.index("hash=") + len("hash=")
            tampered_init_data = init_data[:hash_index] + ("0" if init_data[hash_index] != "0" else "1") + init_data[hash_index + 1:]
            with self.assertRaises(InvalidInitData):
                validate_telegram_init_data(tampered_init_data)
        finally:
            main_module.BOT_TOKEN = original


class MiniAppFrontendTests(unittest.TestCase):
    def test_delivery_selection_requests_location_without_separate_button(self):
        from pathlib import Path

        webapp = Path(__file__).resolve().parents[1] / "webapp"
        app_js = (webapp / "app.js").read_text(encoding="utf-8")
        index_html = (webapp / "index.html").read_text(encoding="utf-8")

        self.assertIn("if (delivery) {", app_js)
        self.assertIn("requestDeliveryLocation();", app_js)
        self.assertIn("function requestDeliveryLocation()", app_js)
        self.assertNotIn("request-location", app_js)
        self.assertNotIn('id="request-location"', index_html)

    def test_product_detail_and_out_of_stock_controls_are_present(self):
        from pathlib import Path

        webapp = Path(__file__).resolve().parents[1] / "webapp"
        app_js = (webapp / "app.js").read_text(encoding="utf-8")
        index_html = (webapp / "index.html").read_text(encoding="utf-8")
        styles_css = (webapp / "styles.css").read_text(encoding="utf-8")

        self.assertIn('id="product-detail-overlay"', index_html)
        self.assertIn("data-open-product", app_js)
        self.assertIn('product.is_available !== false', app_js)
        self.assertIn("productDetailAdd.disabled = !isAvailable", app_js)
        self.assertIn('data-detail-size="${size}"', app_js)
        self.assertIn(".product-card.unavailable .product-photo img", styles_css)

    def test_submit_uses_api_not_send_data(self):
        from pathlib import Path

        app_js = (
            Path(__file__).resolve().parents[1] / "webapp" / "app.js"
        ).read_text(encoding="utf-8")

        self.assertIn('fetch("/api/orders"', app_js)
        self.assertIn("X-Telegram-Init-Data", app_js)
        self.assertNotIn("telegram.sendData", app_js)
        self.assertIn("HERO_IMAGE_ROTATION_MS", app_js)
        self.assertIn("HERO_IMAGE_REFRESH_MS", app_js)
        self.assertIn("setHeroImagePool(availableProducts)", app_js)
        self.assertIn('fetch("/api/product-views"', app_js)
        self.assertIn("IntersectionObserver", app_js)
        self.assertIn("loadAdminAnalytics", app_js)
        self.assertIn("loadAdminUsers", app_js)
        self.assertIn("/api/admin/send-view-report", app_js)

    def test_checkout_has_delivery_pickup_payment_choices_and_success_state(self):
        from pathlib import Path

        webapp = Path(__file__).resolve().parents[1] / "webapp"
        app_js = (webapp / "app.js").read_text(encoding="utf-8")
        index_html = (webapp / "index.html").read_text(encoding="utf-8")

        self.assertIn("paymentCopy().confirm", app_js)
        self.assertIn("/click-confirmation", app_js)
        self.assertIn("restoreSubmittedClickOrder", app_js)
        self.assertIn('state.currentScreen === "screen-checkout"', app_js)
        self.assertNotIn('id="btn-check-click-payment"', index_html)
        self.assertIn('id="btn-delivery-pickup"', index_html)
        self.assertIn('value="on_receipt"', index_html)
        self.assertIn('value="telegram"', index_html)
        self.assertIn('value="click"', index_html)
        self.assertIn('id="checkout-bottom-bar"', index_html)
        self.assertIn('id="checkout-success"', index_html)
        self.assertIn('id="order-name"', index_html)
        self.assertIn('id="order-phone"', index_html)

    def test_delivery_house_saved_addresses_and_auto_seasons_are_wired(self):
        from pathlib import Path

        webapp = Path(__file__).resolve().parents[1] / "webapp"
        app_js = (webapp / "app.js").read_text(encoding="utf-8")
        index_html = (webapp / "index.html").read_text(encoding="utf-8")

        self.assertIn('id="order-house-number"', index_html)
        self.assertIn('house_number: state.deliveryMode === "location" ? houseNumber : ""', app_js)
        self.assertIn("houseInput.required = delivery && !savedHouseNumber", app_js)
        self.assertIn("houseNumberFromAddress(selectedSavedAddress)", app_js)
        self.assertIn('fetch("/api/customer/addresses"', app_js)
        self.assertIn("/maps/dir/?api=1&destination=", app_js)
        self.assertIn('data-advisor-product="${escapeHTML(p.id)}"', app_js)
        self.assertIn('openProductDetail(product)', app_js)
        self.assertIn("islamic-umalqura", app_js)
        self.assertNotIn('id="menu-season-toggle"', index_html)
        self.assertNotIn("Light attars", index_html)


class AdminNotificationTests(unittest.IsolatedAsyncioTestCase):
    def make_order(self):
        return build_order(
            {
                "items": [{"id": "gaba", "size_ml": 10, "quantity": 1}],
                "name": "Ali",
                "phone": "+998 90 123 45 67",
                "fulfillment": "pickup",
                "address": "",
                "note": "",
            }
        )

    async def test_missing_admin_id_does_not_claim_notification_succeeded(self):
        bot = AsyncMock()

        sent = await notify_admin(bot, "", "ORDER1", self.make_order(), 123)

        self.assertFalse(sent)
        bot.send_message.assert_not_awaited()

    async def test_non_numeric_admin_id_is_rejected(self):
        bot = AsyncMock()

        sent = await notify_admin(
            bot, "@attar_admin", "ORDER1", self.make_order(), 123
        )

        self.assertFalse(sent)
        bot.send_message.assert_not_awaited()

    async def test_admin_gets_html_formatted_order(self):
        bot = AsyncMock()

        sent = await notify_admin(bot, "9001", "ORDER1", self.make_order(), 123, "ali_perfume")

        self.assertTrue(sent)
        bot.send_photo.assert_awaited_once()
        self.assertEqual(bot.send_photo.await_args.args[0], 9001)
        self.assertEqual(bot.send_photo.await_args.kwargs["parse_mode"], "HTML")
        caption = bot.send_photo.await_args.kwargs["caption"]
        self.assertIn("ORDER1", caption)
        self.assertIn("Gaba", caption)
        self.assertIn("@ali_perfume", caption)
        self.assertIn("https://t.me/ali_perfume", caption)
        self.assertIn("123", caption)
        self.assertIsNotNone(bot.send_photo.await_args.kwargs["reply_markup"])
        bot.send_message.assert_not_awaited()

    async def test_website_order_notification_has_no_fake_telegram_profile(self):
        bot = AsyncMock()

        sent = await notify_admin(bot, "9001", "WEB1", self.make_order(), None)

        self.assertTrue(sent)
        caption = bot.send_photo.await_args.kwargs["caption"]
        self.assertIn("веб-сайт орқали", caption)
        self.assertNotIn("tg://user?id=None", caption)

    async def test_admin_gets_profile_link_when_user_has_no_username(self):
        bot = AsyncMock()

        await notify_admin(bot, "9001", "ORDER6", self.make_order(), 123)

        caption = bot.send_photo.await_args.kwargs["caption"]
        self.assertIn("tg://user?id=123", caption)
        self.assertIn("ID <code>123</code>", caption)

    async def test_delivery_notification_uses_customer_address_when_coordinates_are_missing(self):
        order = build_order({
            "items": [{"id": "gaba", "size_ml": 20, "quantity": 1}],
            "name": "Ali", "phone": "+998901234567", "fulfillment": "delivery",
            "address": "Toshkent, Chilonzor 10", "note": "",
        }, products=PRODUCTS)
        bot = AsyncMock()

        await notify_admin(bot, "9001", "ORDER4", order, 42)

        keyboard = bot.send_photo.await_args.kwargs["reply_markup"]
        map_button = next(button for row in keyboard.inline_keyboard for button in row if button.url)
        self.assertEqual(
            map_button.url,
            "https://www.google.com/maps/search/?api=1&query=Toshkent%2C+Chilonzor+10",
        )

    async def test_click_order_has_only_payment_review_buttons(self):
        order = build_order({
            "items": [{"id": "gaba", "size_ml": 10, "quantity": 1}],
            "name": "Ali", "phone": "+998 90 123 45 67", "fulfillment": "pickup",
            "address": "", "note": "", "payment_method": "click",
        })
        bot = AsyncMock()

        await notify_admin(bot, "9001", "CLICK1", order, 123)

        keyboard = bot.send_photo.await_args.kwargs["reply_markup"]
        buttons = [button for row in keyboard.inline_keyboard for button in row]
        self.assertEqual([button.callback_data for button in buttons], ["pay:ok:CLICK1", "pay:no:CLICK1"])

    async def test_admin_gets_bundled_product_photo_with_order(self):
        bot = AsyncMock()

        sent = await notify_admin(bot, "9001", "ORDER3", self.make_order(), 123)

        self.assertTrue(sent)
        bot.send_photo.assert_awaited_once()
        self.assertTrue(Path(bot.send_photo.await_args.kwargs["photo"].path).is_file())
        self.assertIn("Yangi buyurtma #ORDER3", bot.send_photo.await_args.kwargs["caption"])
        bot.send_message.assert_not_awaited()

    async def test_admin_gets_uploaded_telegram_product_photo(self):
        products = {
            "gaba": {
                "name": "Gaba",
                "prices": {"10": 250000},
                "photo_file_id": "telegram-photo-file-id",
            }
        }
        order = build_order({
            "items": [{"id": "gaba", "quantity": 1}],
            "name": "Ali", "phone": "+998901234567", "fulfillment": "pickup",
            "address": "", "note": "",
        }, products=products)
        bot = AsyncMock()

        sent = await notify_admin(bot, "9001", "ORDER4", order, 123)

        self.assertTrue(sent)
        self.assertEqual(
            bot.send_photo.await_args.kwargs["photo"], "telegram-photo-file-id"
        )
        self.assertIn("Gaba", bot.send_photo.await_args.kwargs["caption"])

    async def test_multiple_products_and_details_are_one_photo_message(self):
        products = {
            product_id: {
                "name": product["name"],
                "prices": product["prices"],
                "photo_file_id": product["image"],
            }
            for product_id, product in list(PRODUCTS.items())[:2]
        }
        product_ids = list(products)
        order = build_order({
            "items": [{"id": product_id, "quantity": 1} for product_id in product_ids],
            "name": "Ali", "phone": "+998901234567", "fulfillment": "pickup",
            "address": "", "note": "",
        }, products=products)
        bot = AsyncMock()

        sent = await notify_admin(bot, "9001", "ORDER5", order, 123)

        self.assertTrue(sent)
        bot.send_photo.assert_awaited_once()
        caption = bot.send_photo.await_args.kwargs["caption"]
        self.assertIn(products[product_ids[0]]["name"], caption)
        self.assertIn(products[product_ids[1]]["name"], caption)
        bot.send_media_group.assert_not_awaited()
        bot.send_message.assert_not_awaited()

    async def test_partial_admin_delivery_counts_as_notified(self):
        bot = SimpleNamespace(
            send_photo=AsyncMock(side_effect=[None, RuntimeError("second admin unavailable")]),
            send_message=AsyncMock(),
        )

        sent = await notify_admin(bot, "9001, 9002", "ORDER2", self.make_order(), 123)

        self.assertTrue(sent)
        self.assertEqual(bot.send_photo.await_count, 2)
        bot.send_message.assert_awaited_once()


if __name__ == "__main__":
    unittest.main()