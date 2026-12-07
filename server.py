#!/usr/bin/env python3
"""University Market Stall Booking Prototype Server (Zero external dependencies)."""

from __future__ import annotations

import json
import mimetypes
import os
import sqlite3
import threading
from datetime import datetime
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, urlparse

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
DB_PATH = BASE_DIR / "market_booking.db"

DB_LOCK = threading.Lock()

CATEGORIES = {
    "handmade": {
        "id": "handmade",
        "label": "สินค้าแฮนด์เมด / ของใช้ / เสื้อผ้า",
        "shortLabel": "แฮนด์เมด/ของใช้",
        "description": "ไม่ใช้ความร้อน ไม่ใช้เตา และไม่มีควัน",
        "primaryZone": "pink",
        "overflowZone": "blue",
    },
    "ready_electric": {
        "id": "ready_electric",
        "label": "ของสำเร็จรูป / น้ำดื่ม (ใช้ไฟฟ้าได้ ไม่มีเตา)",
        "shortLabel": "สำเร็จรูป/ไฟฟ้า",
        "description": "ห้ามใช้เตาแก๊สหรือกระทะทอด ใช้ปลั๊กไฟได้",
        "primaryZone": "blue",
        "overflowZone": None,
    },
    "small_stove": {
        "id": "small_stove",
        "label": "อาหารใช้เตาเล็ก-กลาง (ควันไม่เยอะ)",
        "shortLabel": "เตาเล็ก-กลาง",
        "description": "ใช้แก๊สหรือไฟฟ้าได้ พื้นที่ในโดมด้านขวาใกล้ทางออก",
        "primaryZone": "orange",
        "overflowZone": "red",
    },
    "big_fryer": {
        "id": "big_fryer",
        "label": "อาหารกระทะทอดใหญ่ / ควันเยอะ",
        "shortLabel": "กระทะใหญ่/ควันเยอะ",
        "description": "ต้องอยู่โซนนอกโดม พื้นที่กว้างและระบายอากาศดี",
        "primaryZone": "red",
        "overflowZone": None,
    },
}

ZONES = {
    "pink": {
        "id": "pink",
        "name": "โซนชมพู (แฮนด์เมด/ของใช้)",
        "capacity": 10,
        "area": "ในโดมฝั่งซ้าย",
    },
    "blue": {
        "id": "blue",
        "name": "โซนฟ้าอ่อน (ของสำเร็จรูป/ไฟฟ้าไม่มีเตา)",
        "capacity": 12,
        "area": "ในโดม (แถวบนติดตึก ไม่ระบายควัน)",
    },
    "orange": {
        "id": "orange",
        "name": "โซนส้มอ่อน (เตาเล็ก-กลาง)",
        "capacity": 12,
        "area": "ในโดมฝั่งขวา (ใกล้ทางออกโดม)",
    },
    "red": {
        "id": "red",
        "name": "โซนแดง (กระทะใหญ่/ควันเยอะ)",
        "capacity": 9,
        "area": "นอกโดม (ใต้ถนนรถวิ่ง พื้นที่กว้าง)",
    },
}


def build_stall_layout() -> list[dict]:
    """Exact 43 stalls matching the user's market layout diagram."""
    stalls: list[dict] = []

    # Top row (above pedestrian walkway): 4 pink + 8 light blue
    for idx in range(1, 5):
        stalls.append(
            {
                "id": f"P{idx}",
                "code": f"P{idx}",
                "zone": "pink",
                "section": "top_left",
                "rowIndex": 0,
                "colIndex": idx - 1,
                "note": "แฮนด์เมด/ของใช้ ในโดมแถวบน",
                "advantages": ["ใกล้ทางเข้าโซนบน", "มีร่มโดมกันแดดฝน"],
                "disadvantages": ["พื้นที่มาตรฐาน ไม่ใหญ่มาก", "ห้ามใช้เตา/ความร้อน"],
            }
        )
    for idx in range(1, 9):
        stalls.append(
            {
                "id": f"B{idx}",
                "code": f"B{idx}",
                "zone": "blue",
                "section": "top_right",
                "rowIndex": 0,
                "colIndex": idx - 1,
                "note": "ของไม่มีเตา ใช้ไฟฟ้าได้ (ด้านบนติดตึก)",
                "advantages": ["ใช้ไฟฟ้าได้", "ติดทางเดินหลัก"],
                "disadvantages": ["ด้านบนเป็นตึก ไม่มีที่ระบายควัน", "ห้ามตั้งเตาทุกชนิด"],
            }
        )

    # Middle left (inside dome, left of branch walkway): 2 rows x 3 pink (P5-P10)
    for idx in range(5, 8):
        stalls.append(
            {
                "id": f"P{idx}",
                "code": f"P{idx}",
                "zone": "pink",
                "section": "mid_left",
                "rowIndex": 0,
                "colIndex": idx - 5,
                "note": "แฮนด์เมด/ของใช้ ติดถนนคนเดิน",
                "advantages": ["ติดถนนคนเดินผ่าน", "อยู่ในร่มโดม"],
                "disadvantages": ["ห้ามใช้ไฟความร้อน/ควัน"],
            }
        )
    for idx in range(8, 11):
        stalls.append(
            {
                "id": f"P{idx}",
                "code": f"P{idx}",
                "zone": "pink",
                "section": "mid_left",
                "rowIndex": 1,
                "colIndex": idx - 8,
                "note": "แฮนด์เมด/ของใช้ ฝั่งติดถนนรถวิ่ง",
                "advantages": ["ขนของลงรถง่าย", "อยู่ในร่มโดม"],
                "disadvantages": ["อยู่แถวหลัง ห่างถนนคนเดินหลัก"],
            }
        )

    # Middle right row 1 (next to pedestrian street): 4 light blue (B9-B12) + 4 light orange (O1-O4)
    for idx in range(9, 13):
        stalls.append(
            {
                "id": f"B{idx}",
                "code": f"B{idx}",
                "zone": "blue",
                "section": "mid_right",
                "rowIndex": 0,
                "colIndex": idx - 9,
                "note": "ของสำเร็จรูป/ใช้ไฟฟ้า ติดถนนคนเดิน",
                "advantages": ["ติดถนนคนเดิน", "ใช้ไฟฟ้าได้"],
                "disadvantages": ["ห้ามใช้เตาแก๊ส", "พื้นที่ในโดมจำกัด"],
            }
        )
    for idx in range(1, 5):
        stalls.append(
            {
                "id": f"O{idx}",
                "code": f"O{idx}",
                "zone": "orange",
                "section": "mid_right",
                "rowIndex": 0,
                "colIndex": 4 + (idx - 1),
                "note": "เตาเล็ก-กลาง ติดถนนคนเดิน ใกล้ทางออกขวา",
                "advantages": ["ติดถนนคนเดิน", "ขวาสุดใกล้ทางออกโดม ระบายควันได้", "ใช้แก๊ส/ไฟฟ้าได้"],
                "disadvantages": ["พื้นที่น้อยกว่าโซนแดง", "รับเฉพาะเตาเล็ก-กลาง"],
            }
        )

    # Middle right row 2 (next to vehicle road): 8 light orange (O5-O12)
    for idx in range(5, 13):
        stalls.append(
            {
                "id": f"O{idx}",
                "code": f"O{idx}",
                "zone": "orange",
                "section": "mid_right",
                "rowIndex": 1,
                "colIndex": idx - 5,
                "note": "เตาเล็ก-กลาง ใช้แก๊สกับไฟฟ้าได้",
                "advantages": ["ใช้แก๊ส/ไฟฟ้าได้", "ขนของฝั่งถนนรถวิ่งสะดวก", "ด้านขวาใกล้ทางออกโดม"],
                "disadvantages": ["พื้นที่ไม่เยอะ", "อยู่แถวหลังทางเดินคน"],
            }
        )

    # Bottom row (below vehicle road, outside dome): 9 red (R1-R9)
    for idx in range(1, 10):
        stalls.append(
            {
                "id": f"R{idx}",
                "code": f"R{idx}",
                "zone": "red",
                "section": "bottom_open",
                "rowIndex": 0,
                "colIndex": idx - 1,
                "note": "นอกโดม พื้นที่กว้าง ใช้แก๊ส/ไฟฟ้า/กระทะใหญ่ได้",
                "advantages": ["พื้นที่ใหญ่กว่าในโดม", "ระบายควันดีมาก", "ใช้แก๊ส/ไฟฟ้า/กระทะทอดใหญ่ได้"],
                "disadvantages": ["อยู่นอกโดม ต้องเตรียมร่ม/เต็นท์กันแดดฝนเอง", "ต้องข้ามถนนรถวิ่ง"],
            }
        )

    return stalls


STALLS = build_stall_layout()
STALL_BY_ID = {s["id"]: s for s in STALLS}


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db(force_reset: bool = False) -> None:
    with DB_LOCK:
        if force_reset and DB_PATH.exists():
            DB_PATH.unlink()

        conn = get_conn()
        try:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS rounds (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    event_date TEXT NOT NULL,
                    is_open INTEGER NOT NULL DEFAULT 1
                );

                CREATE TABLE IF NOT EXISTS vendors (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    phone TEXT NOT NULL UNIQUE,
                    shop_name TEXT NOT NULL,
                    owner_name TEXT NOT NULL,
                    product_detail TEXT NOT NULL,
                    category TEXT NOT NULL,
                    stove_image TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'pending',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS bookings (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    round_id INTEGER NOT NULL,
                    stall_id TEXT NOT NULL,
                    vendor_id INTEGER NOT NULL,
                    booked_by TEXT NOT NULL DEFAULT 'vendor',
                    checked_in INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (round_id) REFERENCES rounds(id),
                    FOREIGN KEY (vendor_id) REFERENCES vendors(id),
                    UNIQUE(round_id, stall_id),
                    UNIQUE(round_id, vendor_id)
                );
                """
            )

            # Ensure stove_image column exists for older DB files
            cols = {r["name"] for r in conn.execute("PRAGMA table_info(vendors)").fetchall()}
            if "stove_image" not in cols:
                conn.execute("ALTER TABLE vendors ADD COLUMN stove_image TEXT NOT NULL DEFAULT ''")

            existing_round = conn.execute("SELECT COUNT(*) AS c FROM rounds").fetchone()["c"]
            if existing_round == 0:
                seed_data(conn)
            conn.commit()
        finally:
            conn.close()


def seed_data(conn: sqlite3.Connection) -> None:
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    conn.execute(
        "INSERT INTO rounds (title, event_date, is_open) VALUES (?, ?, ?)",
        ("ตลาดนัดมหาลัย ประจำเดือนธันวาคม", "2026-12-20", 1),
    )
    round_id = conn.execute("SELECT id FROM rounds LIMIT 1").fetchone()["id"]

    sample_stove_svg = (
        "data:image/svg+xml;utf8,"
        + quote(
            '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="260" viewBox="0 0 400 260">'
            '<rect width="400" height="260" fill="#fef2f2"/>'
            '<rect x="30" y="150" width="340" height="75" rx="12" fill="#475569"/>'
            '<ellipse cx="200" cy="120" rx="135" ry="42" fill="#1e293b"/>'
            '<ellipse cx="200" cy="112" rx="115" ry="28" fill="#fbbf24"/>'
            '<path d="M55 112 Q35 90 65 88" stroke="#0f172a" stroke-width="10" fill="none" stroke-linecap="round"/>'
            '<path d="M345 112 Q365 90 335 88" stroke="#0f172a" stroke-width="10" fill="none" stroke-linecap="round"/>'
            '<text x="200" y="248" font-size="16" font-family="sans-serif" font-weight="bold" text-anchor="middle" fill="#991b1b">'
            'ตัวอย่างรูปหลักฐาน: กระทะทอดใหญ่ + หัวเตาแก๊ส</text></svg>'
        )
    )

    seed_vendors = [
        ("0811111111", "ป้าสมศรี ไก่ทอดหาดใหญ่", "ป้าสมศรี", "ไก่ทอดกระทะใหญ่", "big_fryer", sample_stove_svg, "approved"),
        ("0822222222", "ลูกชิ้นทอดลุงพล", "ลุงพล", "ลูกชิ้นทอดกระทะใหญ่", "big_fryer", sample_stove_svg, "approved"),
        ("0833333333", "โตเกียวเนยกรอบ ลุงชัย", "ลุงชัย", "ขนมโตเกียว เตาเล็ก", "small_stove", "", "approved"),
        ("0844444444", "ยำแซ่บหม้อไฟ", "พี่นก", "ยำ/มาม่าต้ม เตาไฟฟ้า", "small_stove", "", "approved"),
        ("0855555555", "น้ำปั่นป้าพร", "ป้าพร", "น้ำผลไม้ปั่น", "ready_electric", "", "approved"),
        ("0866666666", "บ้านถักไหมพรม น้องมายด์", "น้องมายด์", "กระเป๋าผ้าแฮนด์เมด", "handmade", "", "approved"),
        ("0877777777", "หมูกรอบทอดเตาใหญ่", "ลุงบัติ", "หมูกรอบกระทะใหญ่", "big_fryer", sample_stove_svg, "pending"),
        ("0888888888", "กำไลลูกปัดแฮนด์เมด", "น้องฟ้า", "สร้อยข้อมือทำมือ", "handmade", "", "pending"),
    ]

    for phone, shop_name, owner_name, detail, cat, stove_img, status in seed_vendors:
        conn.execute(
            """
            INSERT INTO vendors (phone, shop_name, owner_name, product_detail, category, stove_image, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (phone, shop_name, owner_name, detail, cat, stove_img, status, now),
        )

    # Pre-book a few stalls so the map looks alive on first load
    pre_bookings = [
        ("R1", "0822222222", "vendor", 1),
        ("O5", "0844444444", "vendor", 0),
        ("B2", "0855555555", "staff", 0),
    ]
    for stall_id, phone, booked_by, checked_in in pre_bookings:
        vendor = conn.execute("SELECT id FROM vendors WHERE phone = ?", (phone,)).fetchone()
        if vendor:
            conn.execute(
                """
                INSERT INTO bookings (round_id, stall_id, vendor_id, booked_by, checked_in, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (round_id, stall_id, vendor["id"], booked_by, checked_in, now),
            )


def normalize_phone(raw: str) -> str:
    digits = "".join(ch for ch in (raw or "") if ch.isdigit())
    return digits


def compute_zone_stats(bookings: list[dict]) -> dict:
    occupied_by_zone = {z: 0 for z in ZONES}
    for b in bookings:
        stall = STALL_BY_ID.get(b["stall_id"])
        if stall:
            occupied_by_zone[stall["zone"]] += 1

    stats = {}
    for zid, zinfo in ZONES.items():
        cap = zinfo["capacity"]
        occ = occupied_by_zone[zid]
        stats[zid] = {
            **zinfo,
            "occupied": occ,
            "available": max(0, cap - occ),
            "isFull": occ >= cap,
        }
    return stats


def get_allowed_zones_for_category(category: str, zone_stats: dict) -> tuple[list[str], str]:
    cat_info = CATEGORIES.get(category)
    if not cat_info:
        return [], "ไม่พบประเภทสินค้าของร้าน"

    primary = cat_info["primaryZone"]
    overflow = cat_info["overflowZone"]
    allowed = [primary]

    if overflow:
        if zone_stats[primary]["isFull"]:
            allowed.append(overflow)
            msg = (
                f"โซนหลัก ({ZONES[primary]['name']}) เต็มครบแล้ว "
                f"ระบบปลดล็อคให้จอง {ZONES[overflow]['name']} เพิ่มได้"
            )
        else:
            rem = zone_stats[primary]["available"]
            msg = (
                f"จองได้เฉพาะ {ZONES[primary]['name']} "
                f"(เหลือ {rem} ล็อค — จะปลดล็อคโซนสำรองเมื่อโซนนี้เต็ม)"
            )
    else:
        msg = f"จองได้เฉพาะ {ZONES[primary]['name']} เท่านั้น"

    return allowed, msg


def fetch_state(conn: sqlite3.Connection) -> dict:
    round_row = conn.execute("SELECT * FROM rounds ORDER BY id DESC LIMIT 1").fetchone()
    round_data = dict(round_row) if round_row else None

    vendors = [
        dict(r)
        for r in conn.execute("SELECT * FROM vendors ORDER BY id ASC").fetchall()
    ]

    bookings = []
    if round_data:
        rows = conn.execute(
            """
            SELECT b.*, v.phone, v.shop_name, v.owner_name, v.product_detail, v.category
            FROM bookings b
            JOIN vendors v ON v.id = b.vendor_id
            WHERE b.round_id = ?
            ORDER BY b.created_at ASC
            """,
            (round_data["id"],),
        ).fetchall()
        bookings = [dict(r) for r in rows]

    zone_stats = compute_zone_stats(bookings)
    booking_by_stall = {b["stall_id"]: b for b in bookings}

    stalls_enriched = []
    for stall in STALLS:
        b = booking_by_stall.get(stall["id"])
        stalls_enriched.append({**stall, "booking": b})

    return {
        "round": round_data,
        "categories": CATEGORIES,
        "zones": zone_stats,
        "stalls": stalls_enriched,
        "vendors": vendors,
        "bookings": bookings,
    }


def can_vendor_book_stall(vendor: dict, stall: dict, zone_stats: dict) -> tuple[bool, str]:
    if vendor["status"] != "approved":
        return False, "บัญชีร้านค้านี้ยังรอสตาฟอนุมัติประเภทสินค้าก่อนจึงจะจองได้"

    cat = vendor["category"]
    allowed_zones, _ = get_allowed_zones_for_category(cat, zone_stats)
    target_zone = stall["zone"]

    if target_zone in allowed_zones:
        return True, "OK"

    cat_info = CATEGORIES[cat]
    if cat_info["overflowZone"] == target_zone:
        primary_name = ZONES[cat_info["primaryZone"]]["name"]
        rem = zone_stats[cat_info["primaryZone"]]["available"]
        return False, f"โซนนี้เป็นโซนสำรอง ต้องรอให้ {primary_name} เต็มก่อน (ตอนนี้ยังว่าง {rem} ล็อค)"

    return False, f"ประเภทสินค้าของคุณ ({cat_info['shortLabel']}) ไม่สามารถจองใน {ZONES[target_zone]['name']} ได้"


class MarketHandler(BaseHTTPRequestHandler):
    server_version = "MarketBookingPrototype/1.0"

    def log_message(self, format: str, *args) -> None:  # noqa: A002
        return  # Keep console clean

    def send_json(self, status: int, payload: dict) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return {}
        body = self.rfile.read(length).decode("utf-8")
        return json.loads(body)

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/state":
            with DB_LOCK:
                conn = get_conn()
                try:
                    self.send_json(HTTPStatus.OK, fetch_state(conn))
                finally:
                    conn.close()
            return

        # Serve static files from public/
        if path in ("/admin", "/admin/"):
            rel = "admin.html"
        else:
            rel = "index.html" if path == "/" else path.lstrip("/")
        target = (PUBLIC_DIR / rel).resolve()
        if not str(target).startswith(str(PUBLIC_DIR.resolve())) or not target.is_file():
            self.send_error(HTTPStatus.NOT_FOUND, "Not Found")
            return

        ext_types = {
            ".html": "text/html",
            ".css": "text/css",
            ".js": "application/javascript",
            ".json": "application/manifest+json" if target.name == "manifest.json" else "application/json",
            ".webmanifest": "application/manifest+json",
            ".svg": "image/svg+xml",
            ".png": "image/png",
        }
        ctype = ext_types.get(target.suffix.lower()) or mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        content = target.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", f"{ctype}; charset=utf-8" if ctype.startswith("text/") or "json" in ctype or "javascript" in ctype else ctype)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(content)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        try:
            data = self.read_json()
        except json.JSONDecodeError:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "ข้อมูล JSON ไม่ถูกต้อง"})
            return

        with DB_LOCK:
            conn = get_conn()
            try:
                if path == "/api/auth/login":
                    phone = normalize_phone(data.get("phone", ""))
                    if len(phone) < 9:
                        self.send_json(HTTPStatus.BAD_REQUEST, {"error": "กรุณากรอกเบอร์โทรศัพท์ให้ถูกต้อง (9-10 หลัก)"})
                        return
                    row = conn.execute("SELECT * FROM vendors WHERE phone = ?", (phone,)).fetchone()
                    if not row:
                        self.send_json(
                            HTTPStatus.NOT_FOUND,
                            {"error": "ยังไม่พบเบอร์นี้ในระบบ กรุณาลงทะเบียนร้านค้าใหม่", "needRegister": True, "phone": phone},
                        )
                        return
                    self.send_json(HTTPStatus.OK, {"vendor": dict(row), "state": fetch_state(conn)})
                    return

                if path == "/api/auth/register":
                    phone = normalize_phone(data.get("phone", ""))
                    shop_name = (data.get("shopName") or "").strip()
                    owner_name = (data.get("ownerName") or "").strip()
                    product_detail = (data.get("productDetail") or "").strip()
                    category = (data.get("category") or "").strip()
                    stove_image = (data.get("stoveImage") or "").strip()
                    auto_approve = bool(data.get("autoApprove", False))

                    if len(phone) < 9:
                        self.send_json(HTTPStatus.BAD_REQUEST, {"error": "กรุณากรอกเบอร์โทรศัพท์ให้ถูกต้อง"})
                        return
                    if not shop_name or not owner_name or not product_detail:
                        self.send_json(HTTPStatus.BAD_REQUEST, {"error": "กรุณากรอกชื่อร้าน ชื่อผู้ขาย และสินค้าที่ขายให้ครบ"})
                        return
                    if category not in CATEGORIES:
                        self.send_json(HTTPStatus.BAD_REQUEST, {"error": "กรุณาเลือกประเภทสินค้าให้ถูกต้อง"})
                        return
                    if category == "big_fryer":
                        if not stove_image or not stove_image.startswith("data:image/"):
                            self.send_json(
                                HTTPStatus.BAD_REQUEST,
                                {"error": "โซนแดงต้องแนบรูปถ่ายเตา/กระทะใหญ่ เพื่อส่งให้สตาฟตรวจสอบก่อนครับ"},
                            )
                            return
                        if len(stove_image) > 2_000_000:
                            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "ไฟล์รูปภาพใหญ่เกินไป กรุณาเลือกรูปใหม่อีกครั้ง"})
                            return
                        # Red zone must be reviewed by staff when stove photo is attached
                        auto_approve = False

                    existing = conn.execute("SELECT id FROM vendors WHERE phone = ?", (phone,)).fetchone()
                    if existing:
                        self.send_json(HTTPStatus.CONFLICT, {"error": "เบอร์โทรนี้ลงทะเบียนร้านค้าไปแล้ว (1 เบอร์ ต่อ 1 ร้าน)"})
                        return

                    status = "approved" if auto_approve else "pending"
                    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                    conn.execute(
                        """
                        INSERT INTO vendors (phone, shop_name, owner_name, product_detail, category, stove_image, status, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (phone, shop_name, owner_name, product_detail, category, stove_image, status, now),
                    )
                    conn.commit()
                    vendor = dict(conn.execute("SELECT * FROM vendors WHERE phone = ?", (phone,)).fetchone())
                    self.send_json(HTTPStatus.CREATED, {"vendor": vendor, "state": fetch_state(conn)})
                    return

                if path in ("/api/bookings", "/api/staff/bookings/assist"):
                    is_staff = path == "/api/staff/bookings/assist"
                    vendor_id = data.get("vendorId")
                    stall_id = (data.get("stallId") or "").strip()

                    if stall_id not in STALL_BY_ID:
                        self.send_json(HTTPStatus.BAD_REQUEST, {"error": "ไม่พบรหัสล็อคที่เลือก"})
                        return
                    vendor_row = conn.execute("SELECT * FROM vendors WHERE id = ?", (vendor_id,)).fetchone()
                    if not vendor_row:
                        self.send_json(HTTPStatus.NOT_FOUND, {"error": "ไม่พบข้อมูลร้านค้า"})
                        return
                    vendor = dict(vendor_row)

                    state = fetch_state(conn)
                    round_data = state["round"]
                    if not round_data:
                        self.send_json(HTTPStatus.BAD_REQUEST, {"error": "ไม่พบรอบการจอง"})
                        return
                    if not round_data["is_open"] and not is_staff:
                        self.send_json(HTTPStatus.FORBIDDEN, {"error": "ขณะนี้ระบบปิดรับจองแล้ว"})
                        return

                    existing_vendor_booking = conn.execute(
                        "SELECT stall_id FROM bookings WHERE round_id = ? AND vendor_id = ?",
                        (round_data["id"], vendor["id"]),
                    ).fetchone()
                    if existing_vendor_booking:
                        self.send_json(
                            HTTPStatus.CONFLICT,
                            {"error": f"ร้านนี้จองล็อค {existing_vendor_booking['stall_id']} ไปแล้ว (1 ร้าน จองได้ 1 ล็อคต่อเดือน)"},
                        )
                        return

                    existing_stall_booking = conn.execute(
                        "SELECT id FROM bookings WHERE round_id = ? AND stall_id = ?",
                        (round_data["id"], stall_id),
                    ).fetchone()
                    if existing_stall_booking:
                        self.send_json(HTTPStatus.CONFLICT, {"error": f"ล็อค {stall_id} มีร้านอื่นจองไปแล้ว"})
                        return

                    allowed, reason = can_vendor_book_stall(vendor, STALL_BY_ID[stall_id], state["zones"])
                    if not allowed:
                        self.send_json(HTTPStatus.FORBIDDEN, {"error": reason})
                        return

                    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                    conn.execute(
                        """
                        INSERT INTO bookings (round_id, stall_id, vendor_id, booked_by, checked_in, created_at)
                        VALUES (?, ?, ?, ?, 0, ?)
                        """,
                        (round_data["id"], stall_id, vendor["id"], "staff" if is_staff else "vendor", now),
                    )
                    conn.commit()
                    self.send_json(HTTPStatus.CREATED, {"message": f"จองล็อค {stall_id} สำเร็จ!", "state": fetch_state(conn)})
                    return

                if path.startswith("/api/staff/vendors/") and path.endswith("/update"):
                    parts = path.strip("/").split("/")
                    vendor_id = int(parts[3])
                    new_status = data.get("status")
                    new_category = data.get("category")

                    vendor_row = conn.execute("SELECT * FROM vendors WHERE id = ?", (vendor_id,)).fetchone()
                    if not vendor_row:
                        self.send_json(HTTPStatus.NOT_FOUND, {"error": "ไม่พบร้านค้า"})
                        return

                    status_to_save = new_status if new_status in ("approved", "pending", "rejected") else vendor_row["status"]
                    cat_to_save = new_category if new_category in CATEGORIES else vendor_row["category"]

                    conn.execute(
                        "UPDATE vendors SET status = ?, category = ? WHERE id = ?",
                        (status_to_save, cat_to_save, vendor_id),
                    )
                    conn.commit()
                    self.send_json(HTTPStatus.OK, {"state": fetch_state(conn)})
                    return

                if path.startswith("/api/staff/bookings/") and path.endswith("/checkin"):
                    parts = path.strip("/").split("/")
                    booking_id = int(parts[3])
                    checked_in = 1 if data.get("checkedIn") else 0
                    conn.execute("UPDATE bookings SET checked_in = ? WHERE id = ?", (checked_in, booking_id))
                    conn.commit()
                    self.send_json(HTTPStatus.OK, {"state": fetch_state(conn)})
                    return

                if path == "/api/staff/auth":
                    pin = str(data.get("pin") or "").strip()
                    if pin != "9999":
                        self.send_json(HTTPStatus.UNAUTHORIZED, {"error": "รหัสผ่านหลังบ้านไม่ถูกต้อง (รหัสทดลองคือ 9999)"})
                        return
                    self.send_json(HTTPStatus.OK, {"ok": True})
                    return

                if path == "/api/staff/round":
                    round_row = conn.execute("SELECT * FROM rounds ORDER BY id DESC LIMIT 1").fetchone()
                    if round_row:
                        is_open = 1 if data.get("isOpen", bool(round_row["is_open"])) else 0
                        title = (data.get("title") or round_row["title"]).strip()
                        event_date = (data.get("eventDate") or round_row["event_date"]).strip()
                        conn.execute(
                            "UPDATE rounds SET is_open = ?, title = ?, event_date = ? WHERE id = ?",
                            (is_open, title, event_date, round_row["id"]),
                        )
                        conn.commit()
                    self.send_json(HTTPStatus.OK, {"state": fetch_state(conn)})
                    return

                if path == "/api/demo/fill-zone":
                    zone = data.get("zone")
                    if zone not in ZONES:
                        self.send_json(HTTPStatus.BAD_REQUEST, {"error": "ไม่พบโซนที่ระบุ"})
                        return
                    state = fetch_state(conn)
                    round_id = state["round"]["id"]
                    zone_to_cat = {"pink": "handmade", "blue": "ready_electric", "orange": "small_stove", "red": "big_fryer"}
                    cat = zone_to_cat[zone]
                    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                    added = 0
                    for stall in STALLS:
                        if stall["zone"] != zone:
                            continue
                        already = conn.execute(
                            "SELECT id FROM bookings WHERE round_id = ? AND stall_id = ?",
                            (round_id, stall["id"]),
                        ).fetchone()
                        if already:
                            continue
                        added += 1
                        dummy_phone = f"099{zone[0].upper()}{stall['id']}".replace("P", "1").replace("B", "2").replace("O", "3").replace("R", "4")
                        dummy_phone = ("".join(c for c in dummy_phone if c.isdigit()) + "0000000000")[:10]
                        vrow = conn.execute("SELECT id FROM vendors WHERE phone = ?", (dummy_phone,)).fetchone()
                        if not vrow:
                            conn.execute(
                                """
                                INSERT INTO vendors (phone, shop_name, owner_name, product_detail, category, status, created_at)
                                VALUES (?, ?, ?, ?, ?, 'approved', ?)
                                """,
                                (dummy_phone, f"ร้านจำลอง {stall['id']}", "ผู้ขายจำลอง", f"สินค้าจำลอง ({ZONES[zone]['name']})", cat, now),
                            )
                            vrow = conn.execute("SELECT id FROM vendors WHERE phone = ?", (dummy_phone,)).fetchone()
                        conn.execute(
                            """
                            INSERT OR IGNORE INTO bookings (round_id, stall_id, vendor_id, booked_by, checked_in, created_at)
                            VALUES (?, ?, ?, 'staff', 0, ?)
                            """,
                            (round_id, stall["id"], vrow["id"], now),
                        )
                    conn.commit()
                    self.send_json(HTTPStatus.OK, {"filled": added, "state": fetch_state(conn)})
                    return

                if path == "/api/demo/reset":
                    conn.close()
                    init_db(force_reset=True)
                    conn = get_conn()
                    self.send_json(HTTPStatus.OK, {"state": fetch_state(conn)})
                    return

                self.send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found"})
            finally:
                conn.close()

    def do_DELETE(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        if path.startswith("/api/bookings/"):
            booking_id = int(path.strip("/").split("/")[-1])
            with DB_LOCK:
                conn = get_conn()
                try:
                    conn.execute("DELETE FROM bookings WHERE id = ?", (booking_id,))
                    conn.commit()
                    self.send_json(HTTPStatus.OK, {"state": fetch_state(conn)})
                finally:
                    conn.close()
            return
        self.send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found"})


def main() -> None:
    init_db()
    port = int(os.environ.get("PORT", "8080"))
    server = ThreadingHTTPServer(("0.0.0.0", port), MarketHandler)
    print(f"Market Booking Prototype running at http://localhost:{port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
