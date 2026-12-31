import unittest
import sqlite3
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any, TypedDict, cast
from unittest.mock import patch

from bot.catalog import PRODUCTS
from bot.orders import InvalidOrder, build_order, format_delivery_address
from bot.order_store import (
    TENANT_ID,
    add_courier,
    add_saved_address,
    claim_delivery_order,
    create_product,
    deactivate_product,
    get_customer_by_telegram,
    get_customer_order,
    get_daily_statistics,
    get_saved_address,
    get_latest_customer_order,
    get_invoice_order,
    get_products,
    get_top_viewed_products,
    ensure_schema,
    is_admin,
    is_courier,
    is_loyalty_reward_order,
    link_customer_phone,
    list_customer_orders,
    list_admin_users,
    list_available_delivery_orders,
    list_broadcast_recipients,
    list_courier_delivery_orders,
    list_saved_addresses,
    mark_telegram_payment_paid,
    mark_broadcast_blocked,
    review_click_order,
    record_onboarding_attempt,
    record_product_views,
    register_customer_from_webapp,
    save_order,
    set_click_invoice_id,
    submit_click_order_for_review,
    set_product_availability,
    set_customer_language,
    set_customer_name,
    transition_order_status,
    update_product,
)


class TestItem(TypedDict):
    id: str
    quantity: int


class TestPayload(TypedDict):
    items: list[TestItem]
    name: str
    phone: str
    fulfillment: str
    address: str
    note: str


class BuildOrderTests(unittest.TestCase):
    def valid_payload(self) -> TestPayload:
        return {
            "items": [{"id": "gaba", "quantity": 2}],
            "name": "Ali",
            "phone": "+998 90 123 45 67",
            "fulfillment": "pickup",
            "address": "",
            "note": "",
        }

    def test_total_comes_from_server_catalog(self):
        payload = self.valid_payload()
        cast(Any, payload["items"][0])["price"] = 1
        order = build_order(payload)

        self.assertEqual(order.total, PRODUCTS["gaba"]["prices"]["10"] * 2)
        self.assertEqual(order.lines[0].unit_price, PRODUCTS["gaba"]["prices"]["10"])

    def test_delivery_address_requires_house_number_without_duplicating_saved_suffix(self):
        with self.assertRaises(ValueError):
            format_delivery_address("Toshkent, Chilonzor", "")
        self.assertEqual(
            format_delivery_address("Toshkent, Chilonzor", "17/7"),
            "Toshkent, Chilonzor, uy 17/7",
        )
        self.assertEqual(
            format_delivery_address("Toshkent, Chilonzor, uy 17/7", "17/7"),
            "Toshkent, Chilonzor, uy 17/7",
        )
    def test_selected_size_uses_server_price_and_multiple_sizes_are_allowed(self):
        payload = self.valid_payload()
        payload["items"] = [
            {"id": "gaba", "size_ml": 10, "quantity": 1},
            {"id": "gaba", "size_ml": 20, "quantity": 2},
        ]

        order = build_order(payload)

        self.assertEqual(order.total, 250000 + 2 * 450000)
        self.assertEqual([line.size_ml for line in order.lines], [10, 20])

    def test_duplicate_or_unavailable_size_is_rejected(self):
        payload = self.valid_payload()
        payload["items"] = [
            {"id": "gaba", "size_ml": 20, "quantity": 1},
            {"id": "gaba", "size_ml": 20, "quantity": 1},
        ]
        with self.assertRaises(InvalidOrder):
            build_order(payload)

        payload["items"] = [{"id": "gaba", "size_ml": 15, "quantity": 1}]
        with self.assertRaises(InvalidOrder):
            build_order(payload)

    def test_telegram_name_is_used_when_name_is_blank(self):
        payload = self.valid_payload()
        payload["name"] = ""

        self.assertEqual(build_order(payload, "Telegram User").customer_name, "Telegram User")

    def test_delivery_requires_address(self):
        payload = self.valid_payload()
        payload["fulfillment"] = "delivery"

        with self.assertRaises(InvalidOrder):
            build_order(payload)

    def test_unknown_products_are_rejected(self):
        payload = self.valid_payload()
        payload["items"] = [{"id": "free-samsa", "quantity": 1}]

        with self.assertRaises(InvalidOrder):
            build_order(payload)

    def test_invalid_quantities_are_rejected(self):
        payload = self.valid_payload()
        payload["items"][0]["quantity"] = True

        with self.assertRaises(InvalidOrder):
            build_order(payload)

    def test_duplicate_products_are_rejected(self):
        payload = self.valid_payload()
        payload["items"].append({"id": "gaba", "quantity": 1})

        with self.assertRaises(InvalidOrder):
            build_order(payload)

    def test_unhashable_product_id_and_fulfillment_are_rejected(self):
        payload = self.valid_payload()
        cast(Any, payload["items"][0])["id"] = []

        with self.assertRaises(InvalidOrder):
            build_order(payload)

        payload = self.valid_payload()
        cast(Any, payload)["fulfillment"] = []

        with self.assertRaises(InvalidOrder):
            build_order(payload)


class OrderStoreTests(unittest.TestCase):
    def setUp(self):
        self.temporary_directory = TemporaryDirectory()
        self.database_path = Path(self.temporary_directory.name) / "orders.sqlite3"

    def tearDown(self):
        self.temporary_directory.cleanup()

    def make_order(self):
        return build_order({
            "items": [{"id": "gaba", "quantity": 2}],
            "name": "Ali",
            "phone": "+998901234567",
            "fulfillment": "pickup",
            "address": "",
            "note": "",
        })

    def test_catalog_migration_replaces_coffee_and_hides_samsa(self):
        with closing(sqlite3.connect(self.database_path)) as connection, connection:
            ensure_schema(connection)
            connection.execute(
                "DELETE FROM app_migrations WHERE migration_id = 'attar_catalog_v1'"
            )
            connection.execute(
                "UPDATE products SET is_active = 0 WHERE tenant_id = ? AND product_id = 'gaba'",
                (TENANT_ID,),
            )
            connection.execute(
                "INSERT INTO products (tenant_id, product_id, name, price) VALUES (?, 'go-shtli', 'Somsa', 18000)",
                (TENANT_ID,),
            )

        products = get_products(self.database_path)

        self.assertIn("gaba", products)
        self.assertNotIn("go-shtli", products)

    def test_orders_are_idempotent_and_visible_after_phone_relink(self):
        profile = link_customer_phone(self.database_path, 101, "+998901234567")
        set_customer_name(self.database_path, 101, "Ali")
        order_id = save_order(
            self.make_order(), 101, "ali", self.database_path,
            user_id=int(profile["id"]), idempotency_key="checkout-1",
        )
        repeated_id = save_order(
            self.make_order(), 101, "ali", self.database_path,
            user_id=int(profile["id"]), idempotency_key="checkout-1",
        )
        self.assertEqual(order_id, repeated_id)
        relinked = link_customer_phone(self.database_path, 202, "+998901234567")
        self.assertEqual(relinked["id"], profile["id"])
        self.assertEqual(relinked["name"], "Ali")
        self.assertIsNone(get_customer_by_telegram(self.database_path, 101))
        self.assertEqual(len(list_customer_orders(self.database_path, int(profile["id"]))), 1)
        self.assertEqual(get_customer_order(self.database_path, int(profile["id"]), order_id)["total"], 500000)

    def test_click_order_review_approves_or_rejects_once(self):
        click_order = build_order({
            "items": [{"id": "gaba", "quantity": 1}],
            "name": "Ali", "phone": "+998901234567", "fulfillment": "pickup",
            "address": "", "note": "", "payment_method": "click",
        })
        approved_id = save_order(click_order, 0, "", self.database_path)
        self.assertTrue(set_click_invoice_id(self.database_path, approved_id, 123456))
        self.assertTrue(submit_click_order_for_review(self.database_path, approved_id, 123456))
        self.assertFalse(submit_click_order_for_review(self.database_path, approved_id, 123456))

        approved = review_click_order(self.database_path, approved_id, approved=True)
        self.assertEqual(approved["payment_status"], "paid")
        self.assertEqual(approved["status"], "confirmed")
        self.assertIsNone(review_click_order(self.database_path, approved_id, approved=False))

        rejected_id = save_order(click_order, 0, "", self.database_path)
        self.assertTrue(set_click_invoice_id(self.database_path, rejected_id, 654321))
        self.assertTrue(submit_click_order_for_review(self.database_path, rejected_id, 654321))
        rejected = review_click_order(self.database_path, rejected_id, approved=False)
        self.assertEqual(rejected["payment_status"], "rejected")
        self.assertEqual(rejected["status"], "cancelled")
        self.assertIsNone(submit_click_order_for_review(self.database_path, rejected_id, 654321))

    def test_webapp_registration_persists_profile_and_rejects_linked_phone_claims(self):
        profile = register_customer_from_webapp(
            self.database_path, 12001, "+998901200100", "Said"
        )

        self.assertEqual(profile["name"], "Said")
        self.assertEqual(get_customer_by_telegram(self.database_path, 12001)["phone"], "+998901200100")
        self.assertIsNone(register_customer_from_webapp(
            self.database_path, 12002, "+998901200100", "Other"
        ))
        self.assertEqual(get_customer_by_telegram(self.database_path, 12001)["name"], "Said")

    def test_idempotency_key_cannot_be_reused_for_different_order(self):
        profile = link_customer_phone(self.database_path, 102, "+998901234567")
        save_order(self.make_order(), 102, "ali", self.database_path,
                   user_id=int(profile["id"]), idempotency_key="same-key")
        changed_order = build_order({
            "items": [{"id": "gaba", "quantity": 1}], "name": "Ali",
            "phone": "+998901234567", "fulfillment": "pickup", "address": "", "note": "",
        })

        with self.assertRaises(ValueError):
            save_order(changed_order, 102, "ali", self.database_path,
                       user_id=int(profile["id"]), idempotency_key="same-key")

    def test_product_crud_uses_soft_delete_and_only_active_catalog(self):
        product_id = create_product(self.database_path, "Special", 25000, "Fresh", "file-id", 99)
        self.assertEqual(get_products(self.database_path)[product_id]["price"], 25000)
        self.assertTrue(update_product(self.database_path, product_id, "price", 27000))
        self.assertEqual(get_products(self.database_path)[product_id]["price"], 27000)

    def test_catalog_cache_updates_after_product_mutation(self):
        product_id = create_product(self.database_path, "Cached", 30000, "", "file-id", 99)
        self.assertEqual(get_products(self.database_path)[product_id]["name"], "Cached")
        self.assertTrue(update_product(self.database_path, product_id, "name", "Updated"))
        self.assertEqual(get_products(self.database_path)[product_id]["name"], "Updated")
        self.assertTrue(deactivate_product(self.database_path, product_id))
        self.assertNotIn(product_id, get_products(self.database_path))
        self.assertIn(product_id, get_products(self.database_path, active_only=False))

    def test_product_view_counts_are_deduplicated_and_users_are_searchable(self):
        profile = link_customer_phone(self.database_path, 501, "+998905005005")
        set_customer_name(self.database_path, 501, "Madina")
        product_id = create_product(
            self.database_path, "Amber Bloom", 180000, "", "image-id", 99,
            prices={"10": 180000},
        )

        recorded = record_product_views(
            self.database_path,
            501,
            [("view-one", product_id), ("view-two", product_id), ("view-one", product_id)],
        )
        repeated = record_product_views(
            self.database_path, 501, [("view-one", product_id)]
        )
        top_viewed = get_top_viewed_products(self.database_path)
        users, total = list_admin_users(self.database_path, search="Madina")

        self.assertEqual(recorded, 2)
        self.assertEqual(repeated, 0)
        self.assertEqual(top_viewed[0]["view_count"], 2)
        self.assertEqual(top_viewed[0]["viewer_count"], 1)
        self.assertEqual(total, 1)
        self.assertEqual(users[0]["telegram_id"], 501)
        self.assertEqual(users[0]["view_count"], 2)

    def test_out_of_stock_products_are_hidden_until_restored(self):
        product_id = create_product(self.database_path, "Special", 25000, "Fresh", "file-id", 99)

        self.assertTrue(set_product_availability(self.database_path, product_id, False))
        self.assertNotIn(product_id, get_products(self.database_path))
        self.assertIn(product_id, get_products(self.database_path, available_only=False))
        self.assertTrue(set_product_availability(self.database_path, product_id, True))
        self.assertIn(product_id, get_products(self.database_path))

    def test_customer_language_and_broadcast_block_are_persisted(self):
        profile = link_customer_phone(self.database_path, 1201, "+998901201201")
        self.assertTrue(set_customer_language(self.database_path, 1201, "ru"))
        self.assertEqual(get_customer_by_telegram(self.database_path, 1201)["language"], "ru")
        self.assertFalse(set_customer_language(self.database_path, 1201, "fr"))
        self.assertEqual(list_broadcast_recipients(self.database_path), [1201])

        mark_broadcast_blocked(self.database_path, 1201)

        self.assertEqual(list_broadcast_recipients(self.database_path), [])

    def test_latest_order_and_daily_statistics_use_saved_order_snapshots(self):
        profile = link_customer_phone(self.database_path, 1202, "+998901202202")
        order_id = save_order(
            self.make_order(), 1202, "ali", self.database_path,
            user_id=int(profile["id"]),
        )
        with sqlite3.connect(self.database_path) as connection:
            day = connection.execute(
                "SELECT substr(created_at, 1, 10) FROM orders WHERE order_id = ?",
                (order_id,),
            ).fetchone()[0]
        connection.close()
        transition_order_status(self.database_path, order_id, "confirmed")
        transition_order_status(self.database_path, order_id, "preparing")
        transition_order_status(self.database_path, order_id, "ready")
        transition_order_status(self.database_path, order_id, "delivered")

        latest = get_latest_customer_order(self.database_path, int(profile["id"]))
        stats = get_daily_statistics(self.database_path, day)

        self.assertEqual(latest["order_id"], order_id)
        self.assertEqual(stats["revenue"], self.make_order().total)
        self.assertEqual(stats["orders"], 1)
        self.assertEqual(stats["customers"], 1)
        self.assertEqual(stats["top_product"], self.make_order().lines[0].name)

    def test_tenth_order_is_free_and_cancellation_releases_the_reward(self):
        profile = link_customer_phone(self.database_path, 1210, "+998901210210")
        user_id = int(profile["id"])
        for index in range(9):
            order_id = save_order(
                self.make_order(), 1210, "ali", self.database_path,
                user_id=user_id, idempotency_key=f"loyalty-{index}",
            )
            for status in ("confirmed", "preparing", "ready", "delivered"):
                transition_order_status(self.database_path, order_id, status)

        reward_order_id = save_order(
            self.make_order(), 1210, "ali", self.database_path, user_id=user_id
        )
        reward = get_customer_order(self.database_path, user_id, reward_order_id)
        self.assertEqual(reward["total"], 0)
        self.assertEqual(reward["loyalty_reward"], 1)
        self.assertTrue(is_loyalty_reward_order(self.database_path, reward_order_id))

        transition_order_status(self.database_path, reward_order_id, "cancelled")
        next_reward_id = save_order(
            self.make_order(), 1210, "ali", self.database_path, user_id=user_id
        )
        self.assertEqual(get_customer_order(self.database_path, user_id, next_reward_id)["total"], 0)

    def test_onboarding_attempts_are_rate_limited(self):
        attempts = [record_onboarding_attempt(self.database_path, 303) for _ in range(6)]

        self.assertEqual(attempts, [True, True, True, True, True, False])

    def test_legacy_order_phone_is_normalized_and_added_to_history(self):
        legacy_order_id = save_order(self.make_order(), 404, "ali", self.database_path)

        profile = link_customer_phone(self.database_path, 505, "+998901234567")
        linked_order = get_customer_order(self.database_path, int(profile["id"]), legacy_order_id)

        self.assertIsNotNone(linked_order)
        self.assertEqual(linked_order["order_phone"], "+998901234567")

    def test_telegram_account_can_have_separate_profiles_per_tenant(self):
        with patch("bot.order_store.TENANT_ID", "tenant-a"):
            link_customer_phone(self.database_path, 606, "+998901111111")
            tenant_a_profile = get_customer_by_telegram(self.database_path, 606)
        with patch("bot.order_store.TENANT_ID", "tenant-b"):
            link_customer_phone(self.database_path, 606, "+998902222222")
            tenant_b_profile = get_customer_by_telegram(self.database_path, 606)

        self.assertNotEqual(tenant_a_profile["phone"], tenant_b_profile["phone"])

    def test_delivery_claim_is_atomic_and_status_changes_are_one_way(self):
        profile = link_customer_phone(self.database_path, 707, "+998907070707")
        delivery = build_order({
            "items": [{"id": "gaba", "quantity": 1}], "name": "Ali",
            "phone": "+998907070707", "fulfillment": "delivery",
            "address": "Tashkent", "note": "", "lat": 41.3, "lng": 69.2,
        })
        order_id = save_order(delivery, 707, "ali", self.database_path, user_id=int(profile["id"]))
        add_courier(self.database_path, "808", 900)
        add_courier(self.database_path, "809", 900)
        self.assertTrue(is_courier(self.database_path, 808))
        self.assertFalse(is_courier(self.database_path, 810))

        self.assertIn(order_id, [row["order_id"] for row in list_available_delivery_orders(self.database_path)])
        self.assertTrue(claim_delivery_order(self.database_path, order_id, 808))
        self.assertFalse(claim_delivery_order(self.database_path, order_id, 809))
        self.assertEqual(len(list_courier_delivery_orders(self.database_path, 808)), 1)
        self.assertEqual(transition_order_status(self.database_path, order_id, "confirmed")["status"], "confirmed")
        self.assertEqual(transition_order_status(self.database_path, order_id, "preparing")["status"], "preparing")
        self.assertEqual(transition_order_status(self.database_path, order_id, "ready")["status"], "ready")
        self.assertIsNone(transition_order_status(self.database_path, order_id, "delivered"))
        self.assertEqual(transition_order_status(self.database_path, order_id, "handed_to_courier")["status"], "handed_to_courier")
        self.assertEqual(transition_order_status(self.database_path, order_id, "on_the_way")["status"], "on_the_way")
        self.assertEqual(transition_order_status(self.database_path, order_id, "delivered")["status"], "delivered")

    def test_delivery_handover_and_live_location_are_owner_and_courier_scoped(self):
        from bot.order_store import record_courier_location

        profile = link_customer_phone(self.database_path, 717, "+998907170717")
        other_profile = link_customer_phone(self.database_path, 718, "+998907180718")
        delivery = build_order({
            "items": [{"id": "gaba", "quantity": 1}], "name": "Ali",
            "phone": "+998907170717", "fulfillment": "delivery",
            "address": "Tashkent, 17/7", "note": "Call on arrival", "lat": 41.3, "lng": 69.2,
        })
        order_id = save_order(delivery, 717, "ali", self.database_path, user_id=int(profile["id"]))
        add_courier(self.database_path, "818", 900)
        add_courier(self.database_path, "819", 900)
        self.assertTrue(claim_delivery_order(self.database_path, order_id, 818))
        self.assertEqual(transition_order_status(self.database_path, order_id, "confirmed")["status"], "confirmed")
        self.assertIsNone(transition_order_status(self.database_path, order_id, "on_the_way"))
        self.assertEqual(transition_order_status(self.database_path, order_id, "handed_to_courier")["status"], "handed_to_courier")
        self.assertEqual(transition_order_status(self.database_path, order_id, "on_the_way")["status"], "on_the_way")
        self.assertFalse(record_courier_location(self.database_path, order_id, 819, 41.3, 69.2))
        self.assertTrue(record_courier_location(self.database_path, order_id, 818, 41.3, 69.2))
        self.assertFalse(record_courier_location(self.database_path, order_id, 818, 91, 69.2))
        self.assertEqual(get_customer_order(self.database_path, int(profile["id"]), order_id)["courier_lat"], 41.3)
        self.assertIsNone(get_customer_order(self.database_path, int(other_profile["id"]), order_id))
        connection = sqlite3.connect(self.database_path)
        connection.execute(
            "UPDATE courier_locations SET updated_at = datetime('now', '-2 minutes') WHERE order_id = ?",
            (order_id,),
        )
        connection.commit()
        connection.close()
        self.assertIsNone(get_customer_order(self.database_path, int(profile["id"]), order_id)["courier_lat"])
        self.assertEqual(transition_order_status(self.database_path, order_id, "delivered")["status"], "delivered")
        self.assertIsNone(get_customer_order(self.database_path, int(profile["id"]), order_id)["courier_lat"])

    def test_telegram_payment_checks_owner_amount_and_charge_idempotency(self):
        profile = link_customer_phone(self.database_path, 909, "+998909090909")
        order = build_order({
            "items": [{"id": "gaba", "quantity": 1}], "name": "Ali",
            "phone": "+998909090909", "fulfillment": "pickup", "address": "",
            "note": "", "payment_method": "telegram",
        })
        order_id = save_order(order, 909, "ali", self.database_path, user_id=int(profile["id"]))

        self.assertIsNone(mark_telegram_payment_paid(self.database_path, order_id, 909, 1, "UZS", "UZS", 100, "charge-1"))
        paid = mark_telegram_payment_paid(self.database_path, order_id, 909, order.total * 100, "UZS", "UZS", 100, "charge-1")
        self.assertEqual(paid["payment_status"], "paid")
        self.assertIsNone(mark_telegram_payment_paid(self.database_path, order_id, 909, order.total * 100, "UZS", "UZS", 100, "charge-1"))
        self.assertEqual(get_invoice_order(self.database_path, order_id, 909)["payment_status"], "paid")

    def test_cancelled_order_cannot_be_paid(self):
        profile = link_customer_phone(self.database_path, 919, "+998909090919")
        order = build_order({
            "items": [{"id": "gaba", "quantity": 1}], "name": "Ali",
            "phone": "+998909090919", "fulfillment": "pickup", "address": "",
            "note": "", "payment_method": "telegram",
        })
        order_id = save_order(order, 919, "ali", self.database_path, user_id=int(profile["id"]))
        transition_order_status(self.database_path, order_id, "cancelled")

        self.assertIsNone(mark_telegram_payment_paid(self.database_path, order_id, 919, order.total * 100, "UZS", "UZS", 100, "cancelled-charge"))

    def test_saved_addresses_are_tenant_and_user_scoped(self):
        profile = link_customer_phone(self.database_path, 111, "+998901111111")
        user_id = int(profile["id"])
        add_saved_address(self.database_path, user_id, 41.3, 69.2, "Tashkent")
        add_saved_address(self.database_path, user_id, 41.3, 69.2, "Tashkent")

        self.assertEqual(len(list_saved_addresses(self.database_path, user_id)), 1)
        address_id = int(list_saved_addresses(self.database_path, user_id)[0]["id"])
        self.assertIsNotNone(get_saved_address(self.database_path, user_id, address_id))
        self.assertIsNone(get_saved_address(self.database_path, user_id + 1, address_id))

    def test_admin_role_uses_configured_user_ids(self):
        with patch.dict("os.environ", {"ADMIN_IDS": "900, 901"}):
            self.assertTrue(is_admin(self.database_path, 900))
            self.assertTrue(is_admin(self.database_path, 901))
            self.assertFalse(is_admin(self.database_path, 902))

    def test_parse_price_map_and_update_product_prices_and_gender(self):
        from bot.customer_features import _parse_price_map

        parsed = _parse_price_map("30 ml = 750 000, 10ml=200000")
        self.assertEqual(parsed, {"10": 200000, "30": 750000})
        self.assertEqual(
            _parse_price_map("10=100,000\n20=200,000\n30=300,000\n50=500,000"),
            {"10": 100000, "20": 200000, "30": 300000, "50": 500000},
        )
        self.assertEqual(
            _parse_price_map("10=100,000,20=200,000"),
            {"10": 100000, "20": 200000},
        )
        self.assertIsNone(_parse_price_map("15=100000"))
        self.assertIsNone(_parse_price_map("10=200000", ["10", "20"]))

        product_id = create_product(
            self.database_path, "Test Oud", 200000, "", "photo-1", 900,
            prices={"10": 200000}, gender=None,
        )
        self.assertTrue(update_product(self.database_path, product_id, "prices", parsed))
        self.assertTrue(update_product(self.database_path, product_id, "gender", "unisex"))
        updated = get_products(self.database_path)[product_id]
        self.assertEqual(updated["prices"], {"10": 200000, "30": 750000})
        self.assertEqual(updated["gender"], "unisex")

    def test_nabor_five_plus_one_free_order_pricing_and_validation(self):
        paid_ids = [
            "louis-vuitton-limmensite",
            "louis-vuitton-symphony",
            "malikula-020",
            "louis-vuitton-ombre-nomade",
            "hibiscus-mahajad",
        ]
        order = build_order(
            {
                "items": [],
                "nabors": [{"paid_ids": paid_ids, "free_id": "blue-talisman"}],
                "name": "Ali",
                "phone": "+998 90 123 45 67",
                "fulfillment": "pickup",
                "address": "",
                "note": "",
            }
        )
        self.assertEqual(len(order.lines), 6)
        self.assertEqual(order.total, 200000 + 300000 + 200000 + 300000 + 300000)
        self.assertEqual(order.lines[-1].unit_price, 0)
        self.assertIn("Tekin", order.lines[-1].name)

        with self.assertRaises(InvalidOrder):
            build_order(
                {
                    "items": [],
                    "nabors": [{"paid_ids": paid_ids[:4] + [paid_ids[0]], "free_id": "blue-talisman"}],
                    "name": "Ali",
                    "phone": "+998 90 123 45 67",
                    "fulfillment": "pickup",
                    "address": "",
                }
            )


if __name__ == "__main__":
    unittest.main()