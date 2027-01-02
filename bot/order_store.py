import html
import json
import os
import re
import sqlite3
import threading
import time
import uuid
from contextlib import closing
from datetime import datetime
from pathlib import Path
from typing import Any, cast
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from bot.catalog import PRODUCTS
from bot.orders import Order, format_price

TENANT_ID = os.getenv("TENANT_ID", "default").strip() or "default"
PRODUCT_SEASON_TAGS = frozenset({
    "winter", "spring", "summer", "autumn", "ramadan",
    "new_year", "defenders_day", "womens_day", "navruz",
    "remembrance_day", "independence_day", "teachers_day",
    "constitution_day", "ramadan_hayit", "qurbon_hayit",
})


def ensure_schema(connection: sqlite3.Connection) -> None:
    connection.execute(
        """CREATE TABLE IF NOT EXISTS orders (
            order_id TEXT PRIMARY KEY, telegram_id INTEGER NOT NULL,
            username TEXT NOT NULL, customer_name TEXT NOT NULL, phone TEXT NOT NULL,
            fulfillment TEXT NOT NULL, address TEXT NOT NULL, note TEXT NOT NULL,
            items_json TEXT NOT NULL, total INTEGER NOT NULL,
            sheet_synced INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )"""
    )
    migrations = {
        "user_id": "INTEGER",
        "order_phone": "TEXT NOT NULL DEFAULT ''",
        "status": "TEXT NOT NULL DEFAULT 'new'",
        "tenant_id": "TEXT NOT NULL DEFAULT 'default'",
        "idempotency_key": "TEXT",
        "sheet_synced": "INTEGER NOT NULL DEFAULT 0",
        "payment_method": "TEXT NOT NULL DEFAULT 'on_receipt'",
        "payment_status": "TEXT NOT NULL DEFAULT 'unpaid'",
        "click_invoice_id": "INTEGER",
        "lat": "REAL",
        "lng": "REAL",
        "courier_id": "INTEGER",
        "loyalty_reward": "INTEGER NOT NULL DEFAULT 0",
    }
    columns = {row[1] for row in connection.execute("PRAGMA table_info(orders)")}
    for column, definition in migrations.items():
        if column not in columns:
            connection.execute(f"ALTER TABLE orders ADD COLUMN {column} {definition}")
    connection.execute(
        "UPDATE orders SET tenant_id = ? WHERE tenant_id = 'default'",
        (TENANT_ID,),
    )
    connection.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency ON orders(tenant_id, idempotency_key) WHERE idempotency_key IS NOT NULL"
    )
    connection.executescript(
        """CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            tenant_id TEXT NOT NULL,
            phone TEXT NOT NULL,
            name TEXT NOT NULL DEFAULT '',
            role TEXT NOT NULL DEFAULT 'customer',
            language TEXT NOT NULL DEFAULT 'uz',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(tenant_id, phone)
        );
        CREATE TABLE IF NOT EXISTS telegram_links (
            telegram_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            tenant_id TEXT NOT NULL,
            linked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY(tenant_id, telegram_id)
        );
        CREATE TABLE IF NOT EXISTS products (
            tenant_id TEXT NOT NULL,
            product_id TEXT NOT NULL,
            name TEXT NOT NULL,
            price INTEGER NOT NULL CHECK(price > 0),
            prices_json TEXT NOT NULL DEFAULT '{}',
            gender TEXT NOT NULL DEFAULT '',
            description TEXT NOT NULL DEFAULT '',
            season_tags TEXT NOT NULL DEFAULT '[]',
            photo_file_id TEXT NOT NULL DEFAULT '',
            is_active INTEGER NOT NULL DEFAULT 1,
            is_available INTEGER NOT NULL DEFAULT 1,
            created_by INTEGER,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY(tenant_id, product_id)
        );
        CREATE TABLE IF NOT EXISTS onboarding_attempts (
            tenant_id TEXT NOT NULL, telegram_id INTEGER NOT NULL,
            window_started REAL NOT NULL, attempts INTEGER NOT NULL,
            PRIMARY KEY(tenant_id, telegram_id)
        );
        CREATE TABLE IF NOT EXISTS courier_members (
            tenant_id TEXT NOT NULL, telegram_id INTEGER NOT NULL,
            added_by INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY(tenant_id, telegram_id)
        );
        CREATE TABLE IF NOT EXISTS admin_members (
            tenant_id TEXT NOT NULL, telegram_id INTEGER NOT NULL,
            added_by INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY(tenant_id, telegram_id)
        );
        CREATE TABLE IF NOT EXISTS saved_addresses (
            id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id TEXT NOT NULL,
            user_id INTEGER NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL,
            address_text TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS courier_locations (
            tenant_id TEXT NOT NULL, order_id TEXT NOT NULL, courier_id INTEGER NOT NULL,
            lat REAL NOT NULL, lng REAL NOT NULL,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY(tenant_id, order_id)
        );
        CREATE TABLE IF NOT EXISTS payments (
            id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id TEXT NOT NULL,
            order_id TEXT NOT NULL, provider TEXT NOT NULL, status TEXT NOT NULL,
            amount INTEGER NOT NULL, currency TEXT NOT NULL,
            external_id TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(tenant_id, provider, external_id)
        );
        CREATE TABLE IF NOT EXISTS blocked_broadcast_users (
            tenant_id TEXT NOT NULL, telegram_id INTEGER NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY(tenant_id, telegram_id)
        );
        CREATE TABLE IF NOT EXISTS loyalty_reward_claims (
            tenant_id TEXT NOT NULL, user_id INTEGER NOT NULL,
            milestone INTEGER NOT NULL, order_id TEXT NOT NULL,
            PRIMARY KEY(tenant_id, user_id, milestone),
            UNIQUE(tenant_id, order_id)
        );
        CREATE TABLE IF NOT EXISTS product_views (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            tenant_id TEXT NOT NULL,
            event_key TEXT NOT NULL,
            product_id TEXT NOT NULL,
            telegram_id INTEGER NOT NULL,
            user_id INTEGER,
            viewed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(tenant_id, event_key)
        );"""
    )
    connection.execute(
        "CREATE INDEX IF NOT EXISTS idx_product_views_product_time ON product_views(tenant_id, product_id, viewed_at)"
    )
    connection.execute(
        "CREATE INDEX IF NOT EXISTS idx_product_views_user ON product_views(tenant_id, user_id)"
    )
    connection.execute(
        "CREATE TABLE IF NOT EXISTS app_migrations (migration_id TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
    )
    connection.execute(
        """CREATE TABLE IF NOT EXISTS app_settings (
            tenant_id TEXT NOT NULL,
            key TEXT NOT NULL,
            value TEXT NOT NULL,
            PRIMARY KEY(tenant_id, key)
        )"""
    )
    user_columns = {row[1] for row in connection.execute("PRAGMA table_info(users)")}
    if "language" not in user_columns:
        connection.execute("ALTER TABLE users ADD COLUMN language TEXT NOT NULL DEFAULT 'uz'")
    product_columns = {row[1] for row in connection.execute("PRAGMA table_info(products)")}
    if "is_available" not in product_columns:
        connection.execute(
            "ALTER TABLE products ADD COLUMN is_available INTEGER NOT NULL DEFAULT 1"
        )
    if "prices_json" not in product_columns:
        connection.execute("ALTER TABLE products ADD COLUMN prices_json TEXT NOT NULL DEFAULT '{}'")
    if "gender" not in product_columns:
        connection.execute("ALTER TABLE products ADD COLUMN gender TEXT NOT NULL DEFAULT ''")
    if "light_attar" not in product_columns:
        connection.execute("ALTER TABLE products ADD COLUMN light_attar INTEGER NOT NULL DEFAULT 0")
    if "season_tags" not in product_columns:
        connection.execute("ALTER TABLE products ADD COLUMN season_tags TEXT NOT NULL DEFAULT '[]'")
    catalog_rows = [
        (TENANT_ID, key, value["name"], value["price"], json.dumps(value["prices"]), value["gender"] or "", value["description"], value["image"])
        for key, value in PRODUCTS.items()
    ]
    connection.executemany(
        "INSERT OR IGNORE INTO products (tenant_id, product_id, name, price, prices_json, gender, description, photo_file_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        catalog_rows,
    )
    catalog_migration = "attar_catalog_v1"
    migration_applied = connection.execute(
        "SELECT 1 FROM app_migrations WHERE migration_id = ?",
        (catalog_migration,),
    ).fetchone()
    if migration_applied is None:
        connection.execute(
            "UPDATE products SET is_active = 0 WHERE tenant_id = ?",
            (TENANT_ID,),
        )
        connection.executemany(
            "UPDATE products SET name = ?, price = ?, prices_json = ?, gender = ?, description = ?, photo_file_id = ?, is_active = 1, updated_at = CURRENT_TIMESTAMP WHERE tenant_id = ? AND product_id = ?",
            [(row[2], row[3], row[4], row[5], row[6], row[7], row[0], row[1]) for row in catalog_rows],
        )
        connection.execute(
            "INSERT INTO app_migrations (migration_id) VALUES (?)",
            (catalog_migration,),
        )
    catalog_sync_migration = "attar_catalog_v2"
    sync_applied = connection.execute(
        "SELECT 1 FROM app_migrations WHERE migration_id = ?",
        (catalog_sync_migration,),
    ).fetchone()
    if sync_applied is None:
        connection.executemany(
            """INSERT INTO products (tenant_id, product_id, name, price, prices_json, gender, description, photo_file_id, is_active, is_available)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1)
               ON CONFLICT(tenant_id, product_id) DO UPDATE SET
                   name = excluded.name,
                   price = excluded.price,
                   prices_json = excluded.prices_json,
                   gender = excluded.gender,
                   photo_file_id = excluded.photo_file_id,
                   is_active = 1,
                   is_available = 1,
                   updated_at = CURRENT_TIMESTAMP""",
            catalog_rows,
        )
        connection.execute(
            "INSERT INTO app_migrations (migration_id) VALUES (?)",
            (catalog_sync_migration,),
        )


def _admin_ids() -> set[str]:
    values = [os.getenv("ADMIN_IDS", ""), os.getenv("ADMIN_CHAT_ID", "")]
    return {value.strip() for group in values for value in group.split(",") if value.strip()}


def is_admin(database_path: Path, telegram_id: int) -> bool:
    if str(telegram_id) in _admin_ids():
        return True
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        if connection.execute(
            "SELECT 1 FROM admin_members WHERE tenant_id = ? AND telegram_id = ?",
            (TENANT_ID, telegram_id),
        ).fetchone() is not None:
            return True
    customer = get_customer_by_telegram(database_path, telegram_id)
    return bool(customer and customer["role"] == "admin")


def add_admin(database_path: Path, telegram_id: int, added_by: int) -> bool:
    max_telegram_id = 9_223_372_036_854_775_807
    if not 0 < telegram_id <= max_telegram_id or not 0 < added_by <= max_telegram_id:
        return False
    if str(telegram_id) in _admin_ids():
        return False
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        cursor = connection.execute(
            "INSERT OR IGNORE INTO admin_members (tenant_id, telegram_id, added_by) VALUES (?, ?, ?)",
            (TENANT_ID, telegram_id, added_by),
        )
        return cursor.rowcount == 1


def list_removable_admins(database_path: Path) -> list[int]:
    protected_ids = {int(value) for value in _admin_ids() if value.isdecimal()}
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        rows = connection.execute(
            """SELECT telegram_id FROM admin_members WHERE tenant_id = ?
               UNION
               SELECT l.telegram_id FROM users u
               JOIN telegram_links l ON l.user_id = u.id AND l.tenant_id = u.tenant_id
               WHERE u.tenant_id = ? AND u.role = 'admin'
               ORDER BY 1""",
            (TENANT_ID, TENANT_ID),
        ).fetchall()
    return [int(row[0]) for row in rows if int(row[0]) not in protected_ids]


def remove_admin(database_path: Path, telegram_id: int, removed_by: int) -> bool:
    if telegram_id <= 0 or removed_by <= 0 or telegram_id == removed_by:
        return False
    if str(telegram_id) in _admin_ids():
        return False
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        member_cursor = connection.execute(
            "DELETE FROM admin_members WHERE tenant_id = ? AND telegram_id = ?",
            (TENANT_ID, telegram_id),
        )
        role_cursor = connection.execute(
            """UPDATE users SET role = 'customer' WHERE tenant_id = ? AND role = 'admin'
               AND id IN (SELECT user_id FROM telegram_links WHERE tenant_id = ? AND telegram_id = ?)""",
            (TENANT_ID, TENANT_ID, telegram_id),
        )
        return member_cursor.rowcount > 0 or role_cursor.rowcount > 0


def get_customer_by_telegram(database_path: Path, telegram_id: int) -> dict[str, object] | None:
    database_path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.row_factory = sqlite3.Row
        row = connection.execute(
            """SELECT u.id, u.phone, u.name, u.role, u.language FROM users u
               JOIN telegram_links l ON l.user_id = u.id
               WHERE l.telegram_id = ? AND l.tenant_id = ?""",
            (telegram_id, TENANT_ID),
        ).fetchone()
        return dict(row) if row else None


def link_customer_phone(database_path: Path, telegram_id: int, phone: str) -> dict[str, object]:
    database_path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.row_factory = sqlite3.Row
        row = connection.execute(
            "SELECT id, phone, name, role FROM users WHERE tenant_id = ? AND phone = ?",
            (TENANT_ID, phone),
        ).fetchone()
        if row is None:
            role = "admin" if str(telegram_id) in _admin_ids() else "customer"
            cursor = connection.execute(
                "INSERT INTO users (tenant_id, phone, role) VALUES (?, ?, ?)",
                (TENANT_ID, phone, role),
            )
            user_id = cursor.lastrowid
            if user_id is None:
                raise sqlite3.DatabaseError("Customer ID was not generated.")
            name = ""
        else:
            user_id = int(row["id"])
            name = str(row["name"])
        connection.execute(
            "DELETE FROM telegram_links WHERE tenant_id = ? AND (user_id = ? OR telegram_id = ?)",
            (TENANT_ID, user_id, telegram_id),
        )
        connection.execute(
            "INSERT INTO telegram_links (telegram_id, user_id, tenant_id) VALUES (?, ?, ?)",
            (telegram_id, user_id, TENANT_ID),
        )
        connection.execute(
            "DELETE FROM onboarding_attempts WHERE tenant_id = ? AND telegram_id = ?",
            (TENANT_ID, telegram_id),
        )
        for order_id, previous_phone in connection.execute(
            "SELECT order_id, phone FROM orders WHERE tenant_id = ? AND user_id IS NULL",
            (TENANT_ID,),
        ):
            digits = re.sub(r"\D", "", str(previous_phone))
            normalized = f"+{digits}" if len(digits) == 12 and digits.startswith("998") else ""
            if normalized == phone:
                connection.execute(
                    "UPDATE orders SET user_id = ?, order_phone = ? WHERE order_id = ?",
                    (user_id, normalized, order_id),
                )
        role = "admin" if str(telegram_id) in _admin_ids() else (
            str(row["role"]) if row else "customer"
        )
        return {"id": user_id, "phone": phone, "name": name, "role": role}


def set_customer_name(database_path: Path, telegram_id: int, name: str) -> None:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.execute(
            """UPDATE users SET name = ? WHERE id = (
                 SELECT user_id FROM telegram_links WHERE telegram_id = ? AND tenant_id = ?
               )""",
            (name, telegram_id, TENANT_ID),
        )


def set_customer_profile(database_path: Path, telegram_id: int, name: str, phone: str) -> dict[str, object] | None:
    clean_name = name.strip()
    clean_phone = phone.strip()
    if not 1 <= len(clean_name) <= 100 or len(clean_phone) < 9:
        return None
    profile = get_customer_by_telegram(database_path, telegram_id)
    if profile is None:
        profile = register_customer_from_webapp(
            database_path, telegram_id, clean_phone, clean_name
        )
        if profile is None:
            return None
    try:
        with closing(sqlite3.connect(database_path)) as connection, connection:
            ensure_schema(connection)
            other_owner = connection.execute(
                "SELECT 1 FROM users WHERE tenant_id = ? AND phone = ? AND id != ?",
                (TENANT_ID, clean_phone, int(profile["id"])),
            ).fetchone()
            if other_owner is not None:
                return None
            connection.execute(
                "UPDATE users SET name = ?, phone = ? WHERE id = ? AND tenant_id = ?",
                (clean_name, clean_phone, int(profile["id"]), TENANT_ID),
            )
    except sqlite3.IntegrityError:
        return None
    return get_customer_by_telegram(database_path, telegram_id)


def get_app_setting(database_path: Path, key: str, default: str = "") -> str:
    with closing(sqlite3.connect(database_path)) as connection:
        ensure_schema(connection)
        row = connection.execute(
            "SELECT value FROM app_settings WHERE tenant_id = ? AND key = ?",
            (TENANT_ID, key),
        ).fetchone()
        return str(row[0]) if row else default


def set_app_setting(database_path: Path, key: str, value: str) -> None:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.execute(
            """INSERT INTO app_settings (tenant_id, key, value) VALUES (?, ?, ?)
               ON CONFLICT(tenant_id, key) DO UPDATE SET value = excluded.value""",
            (TENANT_ID, key, value),
        )


def register_customer_from_webapp(
    database_path: Path, telegram_id: int, phone: str, name: str
) -> dict[str, object] | None:
    clean_name = name.strip()
    if not clean_name or len(clean_name) > 100:
        return None
    database_path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(database_path)) as connection:
        ensure_schema(connection)
        connection.commit()
        connection.row_factory = sqlite3.Row
        connection.execute("BEGIN IMMEDIATE")
        try:
            linked = connection.execute(
                "SELECT u.id, u.phone, u.name, u.role, u.language FROM users u JOIN telegram_links l ON l.user_id = u.id WHERE l.telegram_id = ? AND l.tenant_id = ?",
                (telegram_id, TENANT_ID),
            ).fetchone()
            if linked:
                if not str(linked["name"]).strip():
                    connection.execute(
                        "UPDATE users SET name = ? WHERE id = ?",
                        (clean_name, linked["id"]),
                    )
                connection.commit()
                profile = dict(linked)
                profile["name"] = str(linked["name"]).strip() or clean_name
                return profile

            user = connection.execute(
                "SELECT id, role FROM users WHERE tenant_id = ? AND phone = ?",
                (TENANT_ID, phone),
            ).fetchone()
            if user:
                owner = connection.execute(
                    "SELECT 1 FROM telegram_links WHERE tenant_id = ? AND user_id = ? LIMIT 1",
                    (TENANT_ID, user["id"]),
                ).fetchone()
                if owner:
                    connection.rollback()
                    return None
                user_id = int(user["id"])
                role = str(user["role"])
                connection.execute(
                    "UPDATE users SET name = ? WHERE id = ?",
                    (clean_name, user_id),
                )
            else:
                role = "admin" if str(telegram_id) in _admin_ids() else "customer"
                cursor = connection.execute(
                    "INSERT INTO users (tenant_id, phone, name, role) VALUES (?, ?, ?, ?)",
                    (TENANT_ID, phone, clean_name, role),
                )
                inserted_id = cursor.lastrowid
                if inserted_id is None:
                    raise sqlite3.DatabaseError("Customer ID was not generated.")
                user_id = int(inserted_id)
            connection.execute(
                "INSERT INTO telegram_links (telegram_id, user_id, tenant_id) VALUES (?, ?, ?)",
                (telegram_id, user_id, TENANT_ID),
            )
            connection.commit()
            return {
                "id": user_id,
                "phone": phone,
                "name": clean_name,
                "role": role,
                "language": "uz",
            }
        except Exception:
            connection.rollback()
            raise


def set_customer_language(database_path: Path, telegram_id: int, language: str) -> bool:
    if language not in {"uz", "uz-Cyrl", "ru", "en", "zh"}:
        return False
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        cursor = connection.execute(
            "UPDATE users SET language = ? WHERE id = (SELECT user_id FROM telegram_links WHERE telegram_id = ? AND tenant_id = ?)",
            (language, telegram_id, TENANT_ID),
        )
        return cursor.rowcount == 1


def record_onboarding_attempt(database_path: Path, telegram_id: int) -> bool:
    now = time.time()
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        row = connection.execute(
            "SELECT window_started, attempts FROM onboarding_attempts WHERE tenant_id = ? AND telegram_id = ?",
            (TENANT_ID, telegram_id),
        ).fetchone()
        if row is None or now - float(row[0]) >= 600:
            connection.execute(
                "INSERT OR REPLACE INTO onboarding_attempts VALUES (?, ?, ?, 1)",
                (TENANT_ID, telegram_id, now),
            )
            return True
        if int(row[1]) >= 5:
            return False
        connection.execute(
            "UPDATE onboarding_attempts SET attempts = attempts + 1 WHERE tenant_id = ? AND telegram_id = ?",
            (TENANT_ID, telegram_id),
        )
        return True


_PRODUCT_CACHE: dict[tuple[str, bool, bool], dict[str, dict[str, object]]] = {}
_PRODUCT_CACHE_LOCK = threading.Lock()


def invalidate_product_cache(database_path: Path | None = None) -> None:
    with _PRODUCT_CACHE_LOCK:
        _PRODUCT_CACHE.clear()


def get_products(
    database_path: Path, *, active_only: bool = True, available_only: bool = True
) -> dict[str, dict[str, object]]:
    cache_key = (str(database_path.resolve()), active_only, available_only)
    with _PRODUCT_CACHE_LOCK:
        cached = _PRODUCT_CACHE.get(cache_key)
    if cached is not None:
        return {product_id: dict(product) for product_id, product in cached.items()}
    database_path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        query = "SELECT product_id, name, price, prices_json, gender, description, photo_file_id, is_available, light_attar, created_by, created_at, season_tags FROM products WHERE tenant_id = ?"
        if active_only:
            query += " AND is_active = 1"
        if available_only:
            query += " AND is_available = 1"
        rows = connection.execute(query + " ORDER BY created_at, product_id", (TENANT_ID,))
        products = {}
        for row in rows:
            try:
                season_tags = json.loads(str(row[11]))
            except (TypeError, json.JSONDecodeError):
                season_tags = []
            if not isinstance(season_tags, list) or any(
                not isinstance(tag, str) or tag not in PRODUCT_SEASON_TAGS
                for tag in season_tags
            ):
                season_tags = []
            products[str(row[0])] = {
                "name": str(row[1]), "price": int(row[2]),
                "prices": _decode_prices(str(row[3]), int(row[2])),
                "gender": str(row[4]) or None, "description": str(row[5]),
                "photo_file_id": str(row[6]), "is_available": bool(row[7]),
                "light_attar": bool(row[8]),
                "created_by": int(row[9]) if row[9] is not None else None,
                "created_at": str(row[10]), "season_tags": season_tags,
            }
        with _PRODUCT_CACHE_LOCK:
            _PRODUCT_CACHE[cache_key] = {product_id: dict(product) for product_id, product in products.items()}
        return {product_id: dict(product) for product_id, product in products.items()}


def get_new_products(database_path: Path) -> dict[str, dict[str, object]]:
    database_path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        rows = connection.execute(
            """SELECT product_id FROM products
               WHERE tenant_id = ? AND is_active = 1 AND created_by IS NOT NULL
                 AND created_at >= datetime('now', '-60 days')
               ORDER BY created_at DESC, product_id""",
            (TENANT_ID,),
        )
        new_ids = {str(row[0]) for row in rows}
    products = get_products(database_path, available_only=False)
    return {product_id: product for product_id, product in products.items() if product_id in new_ids}


def record_product_views(
    database_path: Path,
    telegram_id: int,
    events: list[tuple[str, str]],
) -> int:
    if not events or str(telegram_id) in _admin_ids():
        return 0
    database_path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.row_factory = sqlite3.Row
        user = connection.execute(
            "SELECT u.id, u.role FROM users u JOIN telegram_links l ON l.user_id = u.id AND l.tenant_id = u.tenant_id WHERE l.tenant_id = ? AND l.telegram_id = ?",
            (TENANT_ID, telegram_id),
        ).fetchone()
        if user and str(user["role"]) == "admin":
            return 0
        user_id = int(user["id"]) if user else None
        allowed_products = {
            str(row[0]) for row in connection.execute(
                "SELECT product_id FROM products WHERE tenant_id = ? AND is_active = 1 AND is_available = 1",
                (TENANT_ID,),
            )
        }
        recorded = 0
        for event_key, product_id in events:
            if product_id not in allowed_products:
                continue
            cursor = connection.execute(
                "INSERT OR IGNORE INTO product_views (tenant_id, event_key, product_id, telegram_id, user_id) VALUES (?, ?, ?, ?, ?)",
                (TENANT_ID, event_key, product_id, telegram_id, user_id),
            )
            recorded += cursor.rowcount
        return recorded


def get_top_viewed_products(database_path: Path, limit: int = 20) -> list[dict[str, object]]:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.row_factory = sqlite3.Row
        rows = connection.execute(
            """SELECT p.product_id, p.name, COUNT(v.id) AS view_count,
                      COUNT(DISTINCT v.telegram_id) AS viewer_count,
                      SUM(CASE WHEN v.viewed_at >= datetime('now', '-7 days') THEN 1 ELSE 0 END) AS views_last_7_days
               FROM products p JOIN product_views v
                 ON v.tenant_id = p.tenant_id AND v.product_id = p.product_id
               WHERE p.tenant_id = ? AND p.is_active = 1
               GROUP BY p.product_id, p.name
               ORDER BY view_count DESC, views_last_7_days DESC, p.name COLLATE NOCASE
               LIMIT ?""",
            (TENANT_ID, max(1, min(limit, 100))),
        )
        return [dict(row) for row in rows]


def list_admin_users(
    database_path: Path,
    *,
    page: int = 0,
    page_size: int = 30,
    search: str = "",
) -> tuple[list[dict[str, object]], int]:
    search = search.strip()[:100]
    where = "u.tenant_id = ?"
    params: list[object] = [TENANT_ID]
    if search:
        where += " AND (u.name LIKE ? OR u.phone LIKE ? OR CAST(l.telegram_id AS TEXT) LIKE ?)"
        pattern = f"%{search}%"
        params.extend((pattern, pattern, pattern))
    size = max(1, min(page_size, 100))
    offset = max(page, 0) * size
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.row_factory = sqlite3.Row
        total = int(connection.execute(
            f"SELECT COUNT(*) FROM users u JOIN telegram_links l ON l.user_id = u.id AND l.tenant_id = u.tenant_id WHERE {where}",
            params,
        ).fetchone()[0])
        rows = connection.execute(
            f"""SELECT u.id, l.telegram_id, u.name, u.phone, u.language, u.role, u.created_at,
                       COALESCE(o.order_count, 0) AS order_count,
                       COALESCE(v.view_count, 0) AS view_count
                FROM users u JOIN telegram_links l ON l.user_id = u.id AND l.tenant_id = u.tenant_id
                LEFT JOIN (
                    SELECT tenant_id, user_id, COUNT(*) AS order_count FROM orders
                    WHERE tenant_id = ? GROUP BY tenant_id, user_id
                ) o ON o.tenant_id = u.tenant_id AND o.user_id = u.id
                LEFT JOIN (
                    SELECT tenant_id, user_id, COUNT(*) AS view_count FROM product_views
                    WHERE tenant_id = ? AND user_id IS NOT NULL GROUP BY tenant_id, user_id
                ) v ON v.tenant_id = u.tenant_id AND v.user_id = u.id
                WHERE {where}
                ORDER BY u.created_at DESC, u.id DESC LIMIT ? OFFSET ?""",
            [TENANT_ID, TENANT_ID, *params, size, offset],
        )
        return [dict(row) for row in rows], total


def _decode_prices(prices_json: str, fallback_price: int) -> dict[str, int]:
    try:
        parsed = json.loads(prices_json)
    except (TypeError, json.JSONDecodeError):
        parsed = {}
    if isinstance(parsed, dict):
        prices = {str(size): int(price) for size, price in parsed.items() if str(size) in {"10", "20", "30", "50", "100"} and isinstance(price, int) and not isinstance(price, bool) and price > 0}
        if prices:
            return prices
    return {"10": fallback_price}


def create_product(
    database_path: Path, name: str, price: int, description: str,
    photo_file_id: str, created_by: int,
    prices: dict[str, int] | None = None, gender: str | None = None,
    light_attar: bool = False, season_tags: list[str] | None = None,
) -> str:
    product_id = uuid.uuid4().hex[:12]
    product_prices = prices or {"10": price}
    base_price = product_prices.get("10") or next(iter(product_prices.values()))
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.execute(
                """INSERT INTO products (tenant_id, product_id, name, price, prices_json, gender, description, photo_file_id, created_by, light_attar, season_tags)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (TENANT_ID, product_id, name, base_price, json.dumps(product_prices), gender or "", description, photo_file_id, created_by, int(light_attar), json.dumps(season_tags or [])),
        )
    invalidate_product_cache(database_path)
    return product_id


def upsert_channel_product(
    database_path: Path,
    source_message_id: int,
    name: str,
    prices: dict[str, int],
    description: str,
    photo_file_id: str,
    gender: str | None,
) -> str:
    if source_message_id <= 0 or not name.strip() or not prices:
        raise ValueError("A source message, product name, and at least one price are required.")
    if any(
        size not in {"10", "20", "30", "50", "100"}
        or isinstance(price, bool) or not isinstance(price, int) or price <= 0
        for size, price in prices.items()
    ):
        raise ValueError("Channel product prices are invalid.")

    product_id = f"channel-{source_message_id}"
    base_price = prices.get("10") or next(iter(prices.values()))
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.execute(
            """INSERT INTO products (
                   tenant_id, product_id, name, price, prices_json, gender,
                   description, photo_file_id, is_active, is_available
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1)
               ON CONFLICT(tenant_id, product_id) DO UPDATE SET
                   name = excluded.name,
                   price = excluded.price,
                   prices_json = excluded.prices_json,
                   gender = CASE WHEN excluded.gender != '' THEN excluded.gender ELSE products.gender END,
                   description = CASE WHEN excluded.description != '' THEN excluded.description ELSE products.description END,
                   photo_file_id = CASE WHEN excluded.photo_file_id != '' THEN excluded.photo_file_id ELSE products.photo_file_id END,
                   updated_at = CURRENT_TIMESTAMP""",
            (
                TENANT_ID,
                product_id,
                name.strip(),
                base_price,
                json.dumps(prices),
                gender or "",
                description[:1000],
                photo_file_id,
            ),
        )
    invalidate_product_cache(database_path)
    return product_id


def update_product(database_path: Path, product_id: str, field: str, value: object) -> bool:
    allowed_fields = {"name", "price", "prices", "gender", "description", "photo_file_id", "light_attar", "season_tags"}
    if field not in allowed_fields:
        return False
    if field == "prices":
        if not isinstance(value, dict) or not value or any(
            str(size) not in {"10", "20", "30", "50", "100"}
            or isinstance(price, bool) or not isinstance(price, int) or price <= 0
            for size, price in value.items()
        ):
            return False
        encoded_prices = json.dumps(value)
        base_price = value.get("10") or next(iter(value.values()))
        with closing(sqlite3.connect(database_path)) as connection, connection:
            ensure_schema(connection)
            cursor = connection.execute(
                "UPDATE products SET prices_json = ?, price = ?, updated_at = CURRENT_TIMESTAMP WHERE tenant_id = ? AND product_id = ? AND is_active = 1",
                (encoded_prices, base_price, TENANT_ID, product_id),
            )
            updated = cursor.rowcount == 1
    elif field == "season_tags":
        if not isinstance(value, list) or any(
            not isinstance(tag, str) or tag not in PRODUCT_SEASON_TAGS
            for tag in value
        ):
            return False
        with closing(sqlite3.connect(database_path)) as connection, connection:
            ensure_schema(connection)
            cursor = connection.execute(
                "UPDATE products SET season_tags = ?, updated_at = CURRENT_TIMESTAMP WHERE tenant_id = ? AND product_id = ? AND is_active = 1",
                (json.dumps(list(dict.fromkeys(value))), TENANT_ID, product_id),
            )
            updated = cursor.rowcount == 1
    else:
        if field == "gender" and value not in {"", "men", "women", "unisex"}:
            return False
        with closing(sqlite3.connect(database_path)) as connection, connection:
            ensure_schema(connection)
            cursor = connection.execute(
                f"UPDATE products SET {field} = ?, updated_at = CURRENT_TIMESTAMP WHERE tenant_id = ? AND product_id = ? AND is_active = 1",
                (value, TENANT_ID, product_id),
            )
            updated = cursor.rowcount == 1
    if updated:
        invalidate_product_cache(database_path)
    return updated


def deactivate_product(database_path: Path, product_id: str) -> bool:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        cursor = connection.execute(
            "UPDATE products SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE tenant_id = ? AND product_id = ? AND is_active = 1",
            (TENANT_ID, product_id),
        )
        updated = cursor.rowcount == 1
    if updated:
        invalidate_product_cache(database_path)
    return updated


def set_product_availability(database_path: Path, product_id: str, available: bool) -> bool:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        cursor = connection.execute(
            "UPDATE products SET is_available = ?, updated_at = CURRENT_TIMESTAMP WHERE tenant_id = ? AND product_id = ? AND is_active = 1",
            (int(available), TENANT_ID, product_id),
        )
        updated = cursor.rowcount == 1
    if updated:
        invalidate_product_cache(database_path)
    return updated


def list_customer_orders(database_path: Path, user_id: int, page: int = 0) -> list[dict[str, object]]:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.row_factory = sqlite3.Row
        return [dict(row) for row in connection.execute(
            "SELECT order_id, total, status, created_at FROM orders WHERE tenant_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 5 OFFSET ?",
            (TENANT_ID, user_id, max(page, 0) * 5),
        )]


def get_customer_order(database_path: Path, user_id: int, order_id: str) -> dict[str, object] | None:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.row_factory = sqlite3.Row
        row = connection.execute(
                          """SELECT o.order_id, o.total, o.status, o.created_at, o.items_json,
                                            o.order_phone, o.fulfillment, o.address, o.note, o.payment_method,
                                            o.payment_status, o.loyalty_reward, l.lat AS courier_lat,
                                            l.lng AS courier_lng, l.updated_at AS courier_location_updated_at
                             FROM orders o LEFT JOIN courier_locations l
                                 ON l.tenant_id = o.tenant_id AND l.order_id = o.order_id
                              AND l.courier_id = o.courier_id AND o.status = 'on_the_way'
                              AND l.updated_at >= datetime('now', '-90 seconds')
                             WHERE o.tenant_id = ? AND o.user_id = ? AND o.order_id = ?""",
            (TENANT_ID, user_id, order_id),
        ).fetchone()
        return dict(row) if row else None


def get_latest_customer_order(database_path: Path, user_id: int) -> dict[str, object] | None:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.row_factory = sqlite3.Row
        row = connection.execute(
            "SELECT order_id, items_json, created_at FROM orders WHERE tenant_id = ? AND user_id = ? AND status != 'cancelled' ORDER BY created_at DESC, rowid DESC LIMIT 1",
            (TENANT_ID, user_id),
        ).fetchone()
        return dict(row) if row else None


def is_loyalty_reward_order(database_path: Path, order_id: str) -> bool:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        row = connection.execute(
            "SELECT loyalty_reward FROM orders WHERE tenant_id = ? AND order_id = ?",
            (TENANT_ID, order_id),
        ).fetchone()
        return bool(row and row[0])


def list_broadcast_recipients(database_path: Path) -> list[int]:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        return [int(row[0]) for row in connection.execute(
            """SELECT DISTINCT l.telegram_id FROM telegram_links l
               JOIN users u ON u.id = l.user_id AND u.tenant_id = l.tenant_id
               LEFT JOIN blocked_broadcast_users b
                 ON b.tenant_id = l.tenant_id AND b.telegram_id = l.telegram_id
               WHERE l.tenant_id = ? AND u.role = 'customer' AND b.telegram_id IS NULL
               ORDER BY l.telegram_id""",
            (TENANT_ID,),
        )]


def mark_broadcast_blocked(database_path: Path, telegram_id: int) -> None:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.execute(
            "INSERT OR IGNORE INTO blocked_broadcast_users (tenant_id, telegram_id) VALUES (?, ?)",
            (TENANT_ID, telegram_id),
        )


def get_daily_statistics(database_path: Path, day: str) -> dict[str, object]:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        rows = connection.execute(
            "SELECT total, user_id, telegram_id, items_json FROM orders WHERE tenant_id = ? AND status = 'delivered' AND substr(created_at, 1, 10) = ?",
            (TENANT_ID, day),
        ).fetchall()
    product_totals: dict[str, int] = {}
    customer_ids: set[int] = set()
    revenue = 0
    for total, user_id, telegram_id, items_json in rows:
        revenue += int(total)
        customer_ids.add(int(user_id if user_id is not None else telegram_id))
        try:
            items: object = json.loads(str(items_json))
        except (TypeError, json.JSONDecodeError):
            items = []
        if isinstance(items, list):
            for raw_item in items:
                if not isinstance(raw_item, dict):
                    continue
                item = cast(dict[str, Any], raw_item)
                name = str(item.get("name", ""))
                quantity = item.get("quantity", 0)
                if name and isinstance(quantity, int) and not isinstance(quantity, bool):
                    product_totals[name] = product_totals.get(name, 0) + quantity
    top_product = max(product_totals, key=lambda name: product_totals[name]) if product_totals else ""
    return {
        "revenue": revenue,
        "orders": len(rows),
        "customers": len(customer_ids),
        "top_product": top_product,
        "top_product_quantity": product_totals.get(top_product, 0),
    }


def add_courier(database_path: Path, identifier: str, added_by: int) -> int | None:
    value = identifier.strip()
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        if value.isdecimal():
            telegram_id = int(value)
        else:
            digits = re.sub(r"\D", "", value)
            if len(digits) == 9:
                digits = "998" + digits
            phone = f"+{digits}"
            row = connection.execute(
                "SELECT l.telegram_id FROM users u JOIN telegram_links l ON l.user_id = u.id WHERE u.tenant_id = ? AND u.phone = ? AND l.tenant_id = ?",
                (TENANT_ID, phone, TENANT_ID),
            ).fetchone()
            if row is None:
                return None
            telegram_id = int(row[0])
        connection.execute(
            "INSERT OR IGNORE INTO courier_members (tenant_id, telegram_id, added_by) VALUES (?, ?, ?)",
            (TENANT_ID, telegram_id, added_by),
        )
        connection.execute(
            "UPDATE users SET role = 'courier' WHERE id = (SELECT user_id FROM telegram_links WHERE tenant_id = ? AND telegram_id = ?) AND role != 'admin'",
            (TENANT_ID, telegram_id),
        )
        return telegram_id


def remove_courier(database_path: Path, telegram_id: int) -> bool:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        cursor = connection.execute(
            "DELETE FROM courier_members WHERE tenant_id = ? AND telegram_id = ?",
            (TENANT_ID, telegram_id),
        )
        connection.execute(
            "UPDATE users SET role = 'customer' WHERE id = (SELECT user_id FROM telegram_links WHERE tenant_id = ? AND telegram_id = ?) AND role = 'courier'",
            (TENANT_ID, telegram_id),
        )
        return cursor.rowcount == 1


def is_courier(database_path: Path, telegram_id: int) -> bool:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        return connection.execute(
            "SELECT 1 FROM courier_members WHERE tenant_id = ? AND telegram_id = ?",
            (TENANT_ID, telegram_id),
        ).fetchone() is not None


def list_couriers(database_path: Path) -> list[dict[str, object]]:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.row_factory = sqlite3.Row
        return [dict(row) for row in connection.execute(
            """SELECT c.telegram_id, COALESCE(u.name, '') AS name, COALESCE(u.phone, '') AS phone
               FROM courier_members c
               LEFT JOIN telegram_links l ON l.tenant_id = c.tenant_id AND l.telegram_id = c.telegram_id
               LEFT JOIN users u ON u.id = l.user_id AND u.tenant_id = c.tenant_id
               WHERE c.tenant_id = ? ORDER BY c.created_at""",
            (TENANT_ID,),
        )]


def list_available_delivery_orders(database_path: Path) -> list[dict[str, object]]:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.row_factory = sqlite3.Row
        return [dict(row) for row in connection.execute(
            """SELECT order_id, customer_name, order_phone, address, lat, lng, total,
                      items_json, status, payment_method, payment_status, note
               FROM orders WHERE tenant_id = ? AND fulfillment = 'delivery'
                 AND courier_id IS NULL AND status IN ('new', 'confirmed', 'preparing', 'ready')
               ORDER BY created_at, order_id""",
            (TENANT_ID,),
        )]


def list_courier_delivery_orders(database_path: Path, telegram_id: int) -> list[dict[str, object]]:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.row_factory = sqlite3.Row
        return [dict(row) for row in connection.execute(
            """SELECT order_id, customer_name, order_phone, address, lat, lng, total,
                      items_json, status, payment_method, payment_status, note
               FROM orders WHERE tenant_id = ? AND courier_id = ?
                 AND status NOT IN ('delivered', 'cancelled') ORDER BY created_at""",
            (TENANT_ID, telegram_id),
        )]


def list_admin_delivery_orders(database_path: Path) -> list[dict[str, object]]:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.row_factory = sqlite3.Row
        return [dict(row) for row in connection.execute(
            """SELECT order_id, customer_name, order_phone, address, lat, lng, total,
                      items_json, status, payment_method, payment_status, note, courier_id
               FROM orders WHERE tenant_id = ? AND fulfillment = 'delivery'
                 AND status NOT IN ('delivered', 'cancelled')
               ORDER BY created_at, order_id""",
            (TENANT_ID,),
        )]


def assign_delivery_order(database_path: Path, order_id: str, courier_id: int) -> bool:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        courier_exists = connection.execute(
            "SELECT 1 FROM courier_members WHERE tenant_id = ? AND telegram_id = ?",
            (TENANT_ID, courier_id),
        ).fetchone()
        if courier_exists is None:
            return False
        cursor = connection.execute(
            """UPDATE orders SET courier_id = ?,
                   status = CASE WHEN status = 'new' THEN 'confirmed' ELSE status END
               WHERE tenant_id = ? AND order_id = ?
                 AND fulfillment = 'delivery'
                 AND status IN ('new', 'confirmed', 'preparing', 'ready', 'handed_to_courier')
                 AND (courier_id IS NULL OR status != 'on_the_way')""",
            (courier_id, TENANT_ID, order_id),
        )
        return cursor.rowcount == 1


def claim_delivery_order(database_path: Path, order_id: str, telegram_id: int) -> bool:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        cursor = connection.execute(
            """UPDATE orders SET courier_id = ? WHERE tenant_id = ? AND order_id = ?
                 AND fulfillment = 'delivery' AND courier_id IS NULL
                 AND status IN ('new', 'confirmed', 'preparing', 'ready')""",
            (telegram_id, TENANT_ID, order_id),
        )
        return cursor.rowcount == 1


STATUS_TRANSITIONS = {
    "confirmed": {"new"},
    "preparing": {"confirmed"},
    "ready": {"confirmed", "preparing"},
    "handed_to_courier": {"confirmed", "preparing", "ready"},
    "on_the_way": {"handed_to_courier"},
    "delivered": {"on_the_way", "ready"},
    "cancelled": {"new", "confirmed", "preparing", "ready"},
}


def transition_order_status(database_path: Path, order_id: str, status: str) -> dict[str, object] | None:
    allowed_from = STATUS_TRANSITIONS.get(status)
    if not allowed_from:
        return None
    placeholders = ",".join("?" for _ in allowed_from)
    delivery_completion_guard = (
        " AND (fulfillment != 'delivery' OR status = 'on_the_way')"
        if status == "delivered" else ""
    )
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        cursor = connection.execute(
            f"UPDATE orders SET status = ? WHERE tenant_id = ? AND order_id = ? AND status IN ({placeholders}){delivery_completion_guard}",
            (status, TENANT_ID, order_id, *sorted(allowed_from)),
        )
        if cursor.rowcount != 1:
            return None
        if status == "cancelled":
            connection.execute(
                "DELETE FROM loyalty_reward_claims WHERE tenant_id = ? AND order_id = ?",
                (TENANT_ID, order_id),
            )
        if status == "delivered":
            connection.execute(
                "DELETE FROM courier_locations WHERE tenant_id = ? AND order_id = ?",
                (TENANT_ID, order_id),
            )
        connection.row_factory = sqlite3.Row
        row = connection.execute(
            """SELECT o.order_id, o.user_id, o.telegram_id, o.status, o.fulfillment,
                      o.courier_id, COALESCE(l.telegram_id, o.telegram_id) AS customer_telegram_id
               FROM orders o LEFT JOIN telegram_links l
                 ON l.tenant_id = o.tenant_id AND l.user_id = o.user_id
               WHERE o.tenant_id = ? AND o.order_id = ?""",
            (TENANT_ID, order_id),
        ).fetchone()
        return dict(row) if row else None


def get_delivery_order(database_path: Path, order_id: str) -> dict[str, object] | None:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.row_factory = sqlite3.Row
        row = connection.execute(
            """SELECT o.*, COALESCE(l.telegram_id, o.telegram_id) AS customer_telegram_id
               FROM orders o LEFT JOIN telegram_links l
                 ON l.tenant_id = o.tenant_id AND l.user_id = o.user_id
               WHERE o.tenant_id = ? AND o.order_id = ?""",
            (TENANT_ID, order_id),
        ).fetchone()
        return dict(row) if row else None


def set_click_invoice_id(database_path: Path, order_id: str, invoice_id: int) -> bool:
    if invoice_id <= 0:
        return False
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        cursor = connection.execute(
            """UPDATE orders SET click_invoice_id = ? WHERE tenant_id = ? AND order_id = ?
               AND payment_method = 'click' AND payment_status = 'unpaid'
               AND click_invoice_id IS NULL""",
            (invoice_id, TENANT_ID, order_id),
        )
        return cursor.rowcount == 1


def mark_click_order_paid(database_path: Path, order_id: str, invoice_id: int) -> bool:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        row = connection.execute(
            """SELECT payment_status FROM orders WHERE tenant_id = ? AND order_id = ?
               AND payment_method = 'click' AND click_invoice_id = ?""",
            (TENANT_ID, order_id, invoice_id),
        ).fetchone()
        if row is None:
            return False
        if str(row[0]) == "paid":
            return False
        cursor = connection.execute(
            """UPDATE orders SET payment_status = 'paid' WHERE tenant_id = ? AND order_id = ?
               AND payment_method = 'click' AND click_invoice_id = ? AND payment_status = 'unpaid'""",
            (TENANT_ID, order_id, invoice_id),
        )
        return cursor.rowcount == 1


def submit_click_order_for_review(database_path: Path, order_id: str, invoice_id: int | None) -> bool | None:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        row = connection.execute(
            "SELECT payment_status FROM orders WHERE tenant_id = ? AND order_id = ? "
            "AND payment_method = 'click' AND click_invoice_id IS ?",
            (TENANT_ID, order_id, invoice_id),
        ).fetchone()
        if row is None:
            return None
        if str(row[0]) in {"customer_confirmed", "paid"}:
            return False
        if str(row[0]) != "unpaid":
            return None
        cursor = connection.execute(
            "UPDATE orders SET payment_status = 'customer_confirmed' "
            "WHERE tenant_id = ? AND order_id = ? AND payment_method = 'click' "
            "AND click_invoice_id IS ? AND payment_status = 'unpaid'",
            (TENANT_ID, order_id, invoice_id),
        )
        return cursor.rowcount == 1


def review_click_order(
    database_path: Path, order_id: str, *, approved: bool
) -> dict[str, object] | None:
    payment_status = "paid" if approved else "rejected"
    order_status = "confirmed" if approved else "cancelled"
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        cursor = connection.execute(
            "UPDATE orders SET payment_status = ?, status = ? "
            "WHERE tenant_id = ? AND order_id = ? AND payment_method = 'click' "
            "AND payment_status = 'customer_confirmed' AND status = 'new'",
            (payment_status, order_status, TENANT_ID, order_id),
        )
        if cursor.rowcount != 1:
            return None
    return get_delivery_order(database_path, order_id)


def record_courier_location(
    database_path: Path, order_id: str, courier_id: int, lat: float, lng: float
) -> bool:
    if not (-90 <= lat <= 90 and -180 <= lng <= 180):
        return False
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        assigned = connection.execute(
            """SELECT 1 FROM orders WHERE tenant_id = ? AND order_id = ?
                 AND courier_id = ? AND status = 'on_the_way'""",
            (TENANT_ID, order_id, courier_id),
        ).fetchone()
        if assigned is None:
            return False
        connection.execute(
            """INSERT INTO courier_locations (tenant_id, order_id, courier_id, lat, lng)
               VALUES (?, ?, ?, ?, ?)
               ON CONFLICT(tenant_id, order_id) DO UPDATE SET
                 courier_id = excluded.courier_id, lat = excluded.lat, lng = excluded.lng,
                 updated_at = CURRENT_TIMESTAMP""",
            (TENANT_ID, order_id, courier_id, lat, lng),
        )
        return True


def add_saved_address(
    database_path: Path, user_id: int, lat: float, lng: float, address_text: str, note: str = ""
) -> None:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.execute(
            """INSERT INTO saved_addresses (tenant_id, user_id, lat, lng, address_text, note)
               SELECT ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (
                 SELECT 1 FROM saved_addresses WHERE tenant_id = ? AND user_id = ?
                   AND ABS(lat - ?) < 0.00001 AND ABS(lng - ?) < 0.00001
               )""",
            (TENANT_ID, user_id, lat, lng, address_text, note,
             TENANT_ID, user_id, lat, lng),
        )
        connection.execute(
            """DELETE FROM saved_addresses WHERE tenant_id = ? AND user_id = ?
                 AND id NOT IN (SELECT id FROM saved_addresses WHERE tenant_id = ? AND user_id = ?
                                ORDER BY created_at DESC, id DESC LIMIT 5)""",
            (TENANT_ID, user_id, TENANT_ID, user_id),
        )


def list_saved_addresses(database_path: Path, user_id: int) -> list[dict[str, object]]:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.row_factory = sqlite3.Row
        return [dict(row) for row in connection.execute(
            "SELECT id, lat, lng, address_text, note FROM saved_addresses WHERE tenant_id = ? AND user_id = ? ORDER BY created_at DESC, id DESC LIMIT 5",
            (TENANT_ID, user_id),
        )]


def get_saved_address(database_path: Path, user_id: int, address_id: int) -> dict[str, object] | None:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.row_factory = sqlite3.Row
        row = connection.execute(
            "SELECT id, lat, lng, address_text, note FROM saved_addresses WHERE tenant_id = ? AND user_id = ? AND id = ?",
            (TENANT_ID, user_id, address_id),
        ).fetchone()
        return dict(row) if row else None


def get_invoice_order(database_path: Path, order_id: str, telegram_id: int) -> dict[str, object] | None:
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.row_factory = sqlite3.Row
        row = connection.execute(
            """SELECT o.order_id, o.user_id, o.total, o.payment_method, o.payment_status, o.status,
                      l.telegram_id AS active_telegram_id
               FROM orders o JOIN telegram_links l ON l.user_id = o.user_id AND l.tenant_id = o.tenant_id
               WHERE o.tenant_id = ? AND o.order_id = ? AND l.telegram_id = ?""",
            (TENANT_ID, order_id, telegram_id),
        ).fetchone()
        return dict(row) if row else None


def mark_telegram_payment_paid(
    database_path: Path, order_id: str, telegram_id: int, amount: int,
    currency: str, expected_currency: str, minor_unit: int, external_id: str,
) -> dict[str, object] | None:
    if currency != expected_currency or not external_id or minor_unit <= 0:
        return None
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        connection.row_factory = sqlite3.Row
        order = connection.execute(
            """SELECT o.total FROM orders o JOIN telegram_links l
                 ON l.user_id = o.user_id AND l.tenant_id = o.tenant_id
               WHERE o.tenant_id = ? AND o.order_id = ? AND l.telegram_id = ?
                 AND o.payment_method = 'telegram' AND o.payment_status = 'unpaid'
                 AND o.status != 'cancelled'""",
            (TENANT_ID, order_id, telegram_id),
        ).fetchone()
        if order is None or amount != int(order["total"]) * minor_unit:
            return None
        cursor = connection.execute(
            "UPDATE orders SET payment_status = 'paid' WHERE tenant_id = ? AND order_id = ? AND payment_status = 'unpaid'",
            (TENANT_ID, order_id),
        )
        if cursor.rowcount != 1:
            return None
        try:
            connection.execute(
                "INSERT INTO payments (tenant_id, order_id, provider, status, amount, currency, external_id) VALUES (?, ?, 'telegram', 'paid', ?, ?, ?)",
                (TENANT_ID, order_id, amount, currency, external_id),
            )
        except sqlite3.IntegrityError:
            connection.rollback()
            return None
        result = connection.execute(
            "SELECT order_id, telegram_id, total, payment_status FROM orders WHERE tenant_id = ? AND order_id = ?",
            (TENANT_ID, order_id),
        ).fetchone()
        return dict(result) if result else None


def save_order(
    order: Order,
    telegram_id: int,
    username: str,
    database_path: Path,
    user_id: int | None = None,
    idempotency_key: str | None = None,
) -> str:
    database_path.parent.mkdir(parents=True, exist_ok=True)
    order_id = uuid.uuid4().hex[:8].upper()
    with closing(sqlite3.connect(database_path)) as connection, connection:
        ensure_schema(connection)
        if user_id is None:
            row = connection.execute(
                "SELECT user_id FROM telegram_links WHERE telegram_id = ? AND tenant_id = ?",
                (telegram_id, TENANT_ID),
            ).fetchone()
            user_id = int(row[0]) if row else None
        serialized_items = json.dumps(
            [line.__dict__ for line in order.lines], ensure_ascii=False
        )
        insert_cursor = connection.execute(
            """INSERT OR IGNORE INTO orders (
                order_id, telegram_id, username, customer_name, phone,
                fulfillment, address, note, items_json, total, user_id,
                order_phone, tenant_id, idempotency_key, payment_method,
                payment_status, lat, lng
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                order_id,
                telegram_id,
                username,
                order.customer_name,
                order.phone,
                order.fulfillment,
                order.address,
                order.note,
                serialized_items,
                order.total,
                user_id,
                order.phone,
                TENANT_ID,
                idempotency_key,
                order.payment_method,
                "unpaid",
                order.lat,
                order.lng,
            ),
        )
        if idempotency_key:
            existing = connection.execute(
                """SELECT order_id, customer_name, order_phone, fulfillment, address,
                          note, items_json, total, user_id, payment_method, lat, lng
                   FROM orders WHERE tenant_id = ? AND idempotency_key = ?""",
                (TENANT_ID, idempotency_key),
            ).fetchone()
            if existing:
                actual = tuple(existing[index] for index in range(1, 12))
                expected = (
                    order.customer_name, order.phone, order.fulfillment, order.address,
                    order.note, serialized_items, order.total, user_id,
                    order.payment_method, order.lat, order.lng,
                )
                if actual != expected:
                    raise ValueError("Idempotency key boshqa buyurtma ma'lumotlari bilan ishlatilgan.")
                order_id = str(existing[0])
        if insert_cursor.rowcount == 1 and user_id is not None:
            completed = connection.execute(
                "SELECT COUNT(*) FROM orders WHERE tenant_id = ? AND user_id = ? AND status = 'delivered'",
                (TENANT_ID, user_id),
            ).fetchone()[0]
            if int(completed) % 10 == 9:
                milestone = int(completed) + 1
                claim = connection.execute(
                    "INSERT OR IGNORE INTO loyalty_reward_claims (tenant_id, user_id, milestone, order_id) VALUES (?, ?, ?, ?)",
                    (TENANT_ID, user_id, milestone, order_id),
                )
                if claim.rowcount == 1:
                    connection.execute(
                        "UPDATE orders SET total = 0, payment_method = 'on_receipt', payment_status = 'paid', loyalty_reward = 1 WHERE tenant_id = ? AND order_id = ?",
                        (TENANT_ID, order_id),
                    )
    return order_id


def format_order(
    order_id: str,
    order: Order,
    telegram_id: int | None,
    telegram_username: str = "",
) -> str:
    items = "\n".join(
        f"• {html.escape(line.name)} · {line.size_ml} ml × {line.quantity} = "
        f"{format_price(line.unit_price * line.quantity)} so'm"
        for line in order.lines
    )
    fulfillment = "Yetkazib berish" if order.fulfillment == "delivery" else "Olib ketish"
    try:
        timezone = ZoneInfo(os.getenv("BUSINESS_TIMEZONE", "Asia/Tashkent"))
    except ZoneInfoNotFoundError:
        timezone = ZoneInfo("Asia/Tashkent")
    payment = {"on_receipt": "Qabul qilganda", "telegram": "Telegram", "click": "Click"}.get(
        order.payment_method, order.payment_method
    )
    clean_username = telegram_username.strip().lstrip("@")
    details = [
        f"🧴 <b>Mahsulot sotildi · Yangi buyurtma #{order_id}</b>",
        f"Sana/vaqt: {datetime.now(timezone).strftime('%Y-%m-%d %H:%M:%S %Z')}",
        f"Mijoz: {html.escape(order.customer_name)}",
        f"Telefon: {html.escape(order.phone)}",
        (
            f"Telegram: <a href=\"https://t.me/{html.escape(clean_username, quote=True)}\">"
            f"@{html.escape(clean_username)}</a> · ID <code>{telegram_id}</code>"
            if telegram_id is not None and clean_username
            else f"Telegram: <a href=\"tg://user?id={telegram_id}\">Telegram profilini ochish</a> · ID <code>{telegram_id}</code>"
            if telegram_id is not None
            else "Telegram: веб-сайт орқали"
        ),
        f"Turi: {fulfillment}",
        f"To'lov: {payment}",
    ]
    if order.address:
        details.append(f"Manzil: {html.escape(order.address)}")
    if order.note:
        details.append(f"Izoh: {html.escape(order.note)}")
    details.extend(["", items, "", f"<b>Jami: {format_price(order.total)} so'm</b>"])
    if order.loyalty_reward:
        details.append("🎁 Har 10-buyurtma bonusi: bepul")
    return "\n".join(details)