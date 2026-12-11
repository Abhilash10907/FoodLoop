from datetime import date, timedelta
import pytest
from app import create_app
from config import TestConfig
from models import db
from models.user import User
from utils.auth import create_session_token
from services.expiry_service import compute_expiry_info
from services.scan_service import parse_ocr_text, parse_barcode


@pytest.fixture()
def client():
    app = create_app(TestConfig)
    with app.app_context():
        db.create_all()
        u1 = User(
            google_id="g-user-1",
            name="Aarav Sharma",
            email="aarav@example.com",
        )
        u2 = User(
            google_id="g-user-2",
            name="Diya Patel",
            email="diya@example.com",
        )
        db.session.add_all([u1, u2])
        db.session.commit()
        token1 = create_session_token(u1.id)
        token2 = create_session_token(u2.id)

    test_client = app.test_client()
    test_client.token1 = token1
    test_client.token2 = token2
    yield test_client

    with app.app_context():
        db.session.remove()
        db.drop_all()


def auth_headers(token: str):
    return {"Authorization": f"Bearer {token}"}


def test_health(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.get_json()["status"] == "ok"


def test_expiry_classification():
    today = date(2026, 5, 10)
    assert compute_expiry_info(date(2026, 5, 8), today=today)["expiry_status"] == "expired"
    assert compute_expiry_info(date(2026, 5, 8), today=today)["expiry_label"] == "Expired 2 days ago"
    assert compute_expiry_info(date(2026, 5, 10), today=today)["expiry_status"] == "expiring_soon"
    assert compute_expiry_info(date(2026, 5, 10), today=today)["expiry_label"] == "Expires today"
    assert compute_expiry_info(date(2026, 5, 11), today=today)["expiry_label"] == "Expires tomorrow"
    assert compute_expiry_info(date(2026, 5, 13), today=today)["expiry_status"] == "expiring_soon"
    assert compute_expiry_info(date(2026, 5, 14), today=today)["expiry_status"] == "fresh"


def test_ocr_never_confuses_mfg_with_expiry():
    sample = """
    FRESH FARM MILK
    500 ml
    MFG: 01/05/2026
    EXP: 18/05/2026
    """
    res = parse_ocr_text(sample)
    assert res["mfg_date"] == "2026-05-01"
    assert res["expiry_date"] == "2026-05-18"
    assert res["date_type"] == "Expiry"
    assert res["quantity"] == 500.0
    assert res["unit"] == "ml"
    assert res["needs_manual_expiry"] is False

    use_before = parse_ocr_text("Organic Curd\nUSE BEFORE: 25-12-26")
    assert use_before["expiry_date"] == "2026-12-25"
    assert use_before["date_type"] == "Use By"
    assert use_before["needs_manual_expiry"] is False

    consume_before = parse_ocr_text("Whole Wheat Bread\nConsume before 15 AUG 26")
    assert consume_before["expiry_date"] == "2026-08-15"
    assert consume_before["date_type"] == "Use By"

    rel_bb = parse_ocr_text("Spices Pack\nPKD: 01/05/2026\nBest before 6 months from manufacture")
    assert rel_bb["mfg_date"] == "2026-05-01"
    assert rel_bb["expiry_date"] == "2026-10-28"
    assert rel_bb["date_type"] == "Best Before"

    unaligned = parse_ocr_text("Paneer\nUSE BEFORE\nBATCH 42\n01 / 12 / 2026\n20 / 12 / 2026")
    assert unaligned["mfg_date"] == "2026-12-01"
    assert unaligned["expiry_date"] == "2026-12-20"
    assert unaligned["needs_manual_expiry"] is False

    # Multiple unlabelled dates must NOT blindly select the latest date
    unlabelled = parse_ocr_text("Fresh Paneer\n10/12/2026\n25/12/2026")
    assert unlabelled["expiry_date"] is None
    assert unlabelled["needs_manual_expiry"] is True
    assert unlabelled["candidate_dates"] == ["2026-12-10", "2026-12-25"]

    # Preserves Best Before vs Use By vs Expiry and rejects batch codes as confident names
    bb = parse_ocr_text("B Pk18H60086\nBEST BEFORE 28/12/2026")
    assert bb["date_type"] == "Best Before"
    assert bb["expiry_date"] == "2026-12-28"
    assert bb["name_confidence"] in ("none", "low")


def test_barcode_gs1_vs_ean13():
    ean = parse_barcode("8901234567890", lookup_product=False)
    assert ean["format"] == "EAN-13"
    assert ean["has_expiry"] is False
    assert ean["expiry_date"] is None

    gs1 = parse_barcode("(01)08901234567890(11)260110(17)261225", lookup_product=False)
    assert gs1["has_expiry"] is True
    assert gs1["mfg_date"] == "2026-01-10"
    assert gs1["expiry_date"] == "2026-12-25"
    assert gs1["date_type"] == "Expiry"


def test_inventory_crud_and_ownership(client):
    today = date.today()
    res = client.post(
        "/api/items",
        json={
            "name": "Tomatoes",
            "category": "Vegetables",
            "quantity": 4,
            "unit": "pcs",
            "purchase_date": today.isoformat(),
            "expiry_date": (today + timedelta(days=2)).isoformat(),
            "date_type": "Best Before",
        },
        headers=auth_headers(client.token1),
    )
    assert res.status_code == 201
    item_id = res.get_json()["item"]["id"]

    # Other user cannot access or delete user 1's item
    res_other = client.get(f"/api/items/{item_id}", headers=auth_headers(client.token2))
    assert res_other.status_code == 404

    # Validation: expiry before purchase rejected
    res_bad = client.post(
        "/api/items",
        json={
            "name": "Bad Milk",
            "category": "Dairy",
            "quantity": 1,
            "unit": "L",
            "purchase_date": today.isoformat(),
            "expiry_date": (today - timedelta(days=1)).isoformat(),
        },
        headers=auth_headers(client.token1),
    )
    assert res_bad.status_code == 400


def test_recipes_and_donations_and_stats(client):
    today = date.today()
    # Add expiring soon tomatoes & bread
    r1 = client.post(
        "/api/items",
        json={
            "name": "Tomato",
            "category": "Vegetables",
            "quantity": 3,
            "unit": "pcs",
            "purchase_date": today.isoformat(),
            "expiry_date": (today + timedelta(days=1)).isoformat(),
        },
        headers=auth_headers(client.token1),
    )
    item_id = r1.get_json()["item"]["id"]

    # Add expired item
    r_exp = client.post(
        "/api/items",
        json={
            "name": "Old Yogurt",
            "category": "Dairy",
            "quantity": 1,
            "unit": "pack",
            "purchase_date": (today - timedelta(days=10)).isoformat(),
            "expiry_date": (today - timedelta(days=2)).isoformat(),
        },
        headers=auth_headers(client.token1),
    )
    exp_id = r_exp.get_json()["item"]["id"]

    # Recipes should prioritise Tomato
    recipes_res = client.get("/api/recipes", headers=auth_headers(client.token1))
    assert recipes_res.status_code == 200
    recipes = recipes_res.get_json()["recipes"]
    assert len(recipes) > 0
    assert any("tomato" in r["expiring_ingredients"] for r in recipes)

    # Expired item cannot be donated
    bad_don = client.post(
        "/api/donations",
        json={
            "food_item_id": exp_id,
            "pickup_location": "Block A Gate",
            "safety_confirmed": True,
        },
        headers=auth_headers(client.token1),
    )
    assert bad_don.status_code == 400

    # Valid donation
    good_don = client.post(
        "/api/donations",
        json={
            "food_item_id": item_id,
            "pickup_location": "Hostel B Lobby",
            "safety_confirmed": True,
        },
        headers=auth_headers(client.token1),
    )
    assert good_don.status_code == 201

    # Other community members see available donation in community-feed, donor does not
    feed_other = client.get("/api/donations/community-feed", headers=auth_headers(client.token2))
    assert feed_other.status_code == 200
    assert feed_other.get_json()["available_count"] == 1
    feed_self = client.get("/api/donations/community-feed", headers=auth_headers(client.token1))
    assert feed_self.get_json()["available_count"] == 0

    # Stats reflect real records
    stats_res = client.get("/api/stats", headers=auth_headers(client.token1))
    assert stats_res.status_code == 200
    summary = stats_res.get_json()["summary"]
    assert summary["total_items_added"] == 2
    assert summary["expired_items"] == 1
    assert summary["donated_items"] == 1

    # Seed sample groceries
    seed_res = client.post("/api/items/seed", headers=auth_headers(client.token2))
    assert seed_res.status_code == 201
    seeded = seed_res.get_json()["items"]
    assert len(seeded) == 8

    # Email alert status and unconfigured SMTP guard
    email_status_res = client.get("/api/alerts/email-status", headers=auth_headers(client.token2))
    assert email_status_res.status_code == 200
    assert email_status_res.get_json()["recipient"] == "diya@example.com"
    send_email_res = client.post("/api/alerts/send-email", headers=auth_headers(client.token2))
    assert send_email_res.status_code == 503


def test_receipts_reconciliation_and_expenses_waste_loss(client):
    today = date.today()
    # 1. Scan Indian receipt text with mismatch check
    scan_res = client.post(
        "/api/receipts/scan",
        data={
            "ocr_text": (
                "DMART SUPERMARKET\n"
                f"Date: {today.isoformat()}\n"
                "Amul Milk 2 x 30.00 60.00\n"
                "Britannia Bread ₹45.00\n"
                "Total: 105.00\n"
            )
        },
        headers=auth_headers(client.token1),
    )
    assert scan_res.status_code == 200
    extracted = scan_res.get_json()["extracted"]
    assert extracted["store_name"] == "Dmart Supermarket"
    assert len(extracted["items"]) == 2
    assert extracted["total_amount"] == 105.0
    assert extracted["has_total_mismatch"] is False

    # 2. Save receipt
    save_res = client.post(
        "/api/receipts",
        json=extracted,
        headers=auth_headers(client.token1),
    )
    assert save_res.status_code == 201
    receipt = save_res.get_json()["receipt"]
    milk_r_item = next(i for i in receipt["items"] if "Milk" in i["name"])

    # 3. Cross-verify LiveScan detection against pending receipt
    match_res = client.post(
        "/api/receipts/match-candidates",
        json={"detections": [{"id": "det-1", "name": "Amul Milk"}]},
        headers=auth_headers(client.token1),
    )
    assert match_res.status_code == 200
    matches = match_res.get_json()["matches"]
    assert matches[0]["matched_receipt_item"]["id"] == milk_r_item["id"]

    # 4. Reconcile into inventory (expired yesterday to test waste loss)
    rec_res = client.post(
        f"/api/receipts/{receipt['id']}/reconcile",
        json={
            "entries": [
                {
                    "receipt_item_id": milk_r_item["id"],
                    "name": "Amul Milk",
                    "category": "Dairy",
                    "quantity": 2,
                    "unit": "pack",
                    "purchase_date": (today - timedelta(days=5)).isoformat(),
                    "expiry_date": (today - timedelta(days=1)).isoformat(),
                    "purchase_price": 60.0,
                }
            ]
        },
        headers=auth_headers(client.token1),
    )
    assert rec_res.status_code == 200
    milk_food_id = rec_res.get_json()["created_items"][0]["id"]

    # 5. Consume 1 of the 2 milk packets (partial consumption)
    part_res = client.put(
        f"/api/items/{milk_food_id}",
        json={"consumed_quantity": 1},
        headers=auth_headers(client.token1),
    )
    assert part_res.status_code == 200
    assert part_res.get_json()["item"]["quantity"] == 1.0

    # 6. Set monthly budget & verify My Expenses calculates ₹30 consumed and ₹30 lost
    bud_res = client.put(
        "/api/expenses/budget",
        json={"monthly_budget": 500.0},
        headers=auth_headers(client.token1),
    )
    assert bud_res.status_code == 200

    exp_res = client.get("/api/expenses?period=month", headers=auth_headers(client.token1))
    assert exp_res.status_code == 200
    exp_data = exp_res.get_json()
    assert exp_data["summary"]["spent_this_month"] == 105.0
    assert exp_data["budget"]["monthly_budget"] == 500.0
    assert exp_data["waste_financials"]["money_consumed"] == 30.0
    assert exp_data["waste_financials"]["money_lost_expired"] == 30.0


def test_dmart_receipt_cleaning_and_recipes_filters(client):
    today = date.today()
    dmart_bill = (
        "AVENUE SUPERMARTS LTD (DMART)\n"
        "Bill No: DM-99281\n"
        f"Date: {today.isoformat()}\n"
        "1. 8901234567890 Amul Taaza Milk 2 27.00 54.00\n"
        "02) HSN 1905 Britannia Whole Wheat Bread 1 45.00 45.00\n"
        "3. Tata Sampann Moong Dal 1kg 146.00\n"
        "Total Qty: 4\n"
        "Total Savings: 15.00\n"
        "Net Payable: 245.00\n"
    )
    res = client.post(
        "/api/receipts/scan",
        data={"ocr_text": dmart_bill},
        headers=auth_headers(client.token1),
    )
    assert res.status_code == 200
    ext = res.get_json()["extracted"]
    assert ext["total_amount"] == 245.0
    names = [i["name"] for i in ext["items"]]
    assert "Amul Taaza Milk" in names
    assert "Britannia Whole Wheat Bread" in names
    assert all(not n[0].isdigit() for n in names)

    # Test Veg, Egg, Non-Veg, Protein Max, and Recipe Assistant
    veg_res = client.get("/api/recipes?dietary=veg&protein_max=true", headers=auth_headers(client.token1))
    assert veg_res.status_code == 200
    veg_list = veg_res.get_json()["recipes"]
    assert len(veg_list) > 0
    assert all(r["dietary_type"] == "veg" and r["high_protein"] is True for r in veg_list)

    egg_res = client.get("/api/recipes?dietary=egg", headers=auth_headers(client.token1))
    assert egg_res.status_code == 200
    assert all(r["dietary_type"] == "egg" for r in egg_res.get_json()["recipes"])

    ask_res = client.post(
        "/api/recipes/ask",
        json={"query": "egg bhurji", "dietary": "egg", "protein_max": True},
        headers=auth_headers(client.token1),
    )
    assert ask_res.status_code == 200
    assert "Egg" in ask_res.get_json()["recipe"]["name"]
