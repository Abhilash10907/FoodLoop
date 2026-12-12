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

    # Unlabelled dates: smaller date becomes mfg_date and larger date automatically becomes expiry_date
    unlabelled = parse_ocr_text("Parle G Biscuits\n10/12/2026\n25/12/2026")
    assert unlabelled["mfg_date"] == "2026-12-10"
    assert unlabelled["expiry_date"] == "2026-12-25"
    assert unlabelled["needs_manual_expiry"] is False

    # Space-separated inkjet biscuit packet dates without EXP/MFG words
    inkjet = parse_ocr_text("Britannia Good Day\n12 08 26\n11 05 27")
    assert inkjet["mfg_date"] == "2026-08-12"
    assert inkjet["expiry_date"] == "2027-05-11"
    assert inkjet["needs_manual_expiry"] is False

    # Dropped slashes on colored cream EXP box + padding lines
    dropped = parse_ocr_text("MFG DATE\n08122026\nEXP DATE\n---\n---\n15122026")
    assert dropped["mfg_date"] == "2026-12-08"
    assert dropped["expiry_date"] == "2026-12-15"
    assert dropped["needs_manual_expiry"] is False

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

    # Typo-tolerant search & ask ("panner tikka" -> "Tandoori Paneer Tikka")
    typo_search = client.get(
        "/api/recipes?mode=buy_extra&search=panner%20tikka",
        headers=auth_headers(client.token1),
    )
    assert typo_search.status_code == 200
    assert any("Paneer Tikka" in r["name"] for r in typo_search.get_json()["recipes"])

    typo_ask = client.post(
        "/api/recipes/ask",
        json={"query": "panner tikka", "dietary": "veg"},
        headers=auth_headers(client.token1),
    )
    assert typo_ask.status_code == 200
    assert "Paneer Tikka" in typo_ask.get_json()["recipe"]["name"]

    # Strict 100% inventory filter returns only 0-missing-ingredient recipes
    exact_res = client.get(
        "/api/recipes?mode=exact_pantry",
        headers=auth_headers(client.token1),
    )
    assert exact_res.status_code == 200
    assert all(r["missing_count"] == 0 for r in exact_res.get_json()["recipes"])

    # Cooking assistant text & photo chat endpoint
    chat_res = client.post(
        "/api/recipes/chat",
        json={
            "message": "Can I use oil instead of butter?",
            "recipe_name": "Tandoori Paneer Tikka",
            "current_step": "Pan-sear on a hot greased tawa.",
        },
        headers=auth_headers(client.token1),
    )
    assert chat_res.status_code == 200
    assert "oil" in chat_res.get_json()["reply"].lower()


def test_cooking_sessions_and_shopping_list(client):
    # Add an inventory item to test matching and partial deduction
    item_res = client.post(
        "/api/items",
        json={
            "name": "Tomatoes",
            "category": "Vegetables",
            "quantity": 4,
            "unit": "pcs",
            "purchase_date": date.today().isoformat(),
            "expiry_date": (date.today() + timedelta(days=2)).isoformat(),
        },
        headers=auth_headers(client.token1),
    )
    assert item_res.status_code == 201
    tomato_id = item_res.get_json()["item"]["id"]

    # Fetch recipe list and detail
    list_res = client.get("/api/recipes", headers=auth_headers(client.token1))
    assert list_res.status_code == 200
    recipes = list_res.get_json()["recipes"]
    assert len(recipes) > 0
    target_recipe = recipes[0]

    detail_res = client.get(
        f"/api/recipes/{target_recipe['id']}",
        headers=auth_headers(client.token1),
    )
    assert detail_res.status_code == 200
    detail = detail_res.get_json()["recipe"]
    assert detail["id"] == target_recipe["id"]
    assert len(detail["detailed_steps"]) > 0
    assert len(detail["detailed_ingredients"]) > 0

    # Start a cooking session
    start_res = client.post(
        "/api/recipes/sessions",
        json={
            "recipe_id": detail["id"],
            "recipe_name": detail["name"],
            "servings": 4,
            "current_step": 0,
        },
        headers=auth_headers(client.token1),
    )
    assert start_res.status_code in (200, 201)
    session_id = start_res.get_json()["session"]["id"]

    # Update session progress
    upd_res = client.put(
        f"/api/recipes/sessions/{session_id}",
        json={
            "current_step": 1,
            "completed_steps": [0],
            "checked_ingredients": ["Tomatoes"],
            "servings": 4,
        },
        headers=auth_headers(client.token1),
    )
    assert upd_res.status_code == 200
    assert upd_res.get_json()["session"]["current_step"] == 1
    assert upd_res.get_json()["session"]["completed_steps"] == [0]

    # Finish session with partial inventory deduction
    finish_res = client.post(
        f"/api/recipes/sessions/{session_id}/finish",
        json={"used_items": [{"item_id": tomato_id, "quantity_used": 1.5}]},
        headers=auth_headers(client.token1),
    )
    assert finish_res.status_code == 200
    assert finish_res.get_json()["session"]["status"] == "completed"

    # Verify inventory quantity updated (4 - 1.5 = 2.5) and cooking history recorded
    item_after = client.get(f"/api/items/{tomato_id}", headers=auth_headers(client.token1))
    assert item_after.status_code == 200
    assert item_after.get_json()["item"]["quantity"] == 2.5

    sessions_after = client.get("/api/recipes/sessions", headers=auth_headers(client.token1))
    assert sessions_after.status_code == 200
    data = sessions_after.get_json()
    assert data["active_session"] is None
    assert any(h["id"] == session_id for h in data["history"])

    # Shopping list CRUD
    add_shop = client.post(
        "/api/recipes/shopping-list",
        json={
            "recipe_id": detail["id"],
            "items": [{"name": "Garam Masala", "quantity": 1, "unit": "tsp"}],
        },
        headers=auth_headers(client.token1),
    )
    assert add_shop.status_code == 201
    shop_id = add_shop.get_json()["items"][0]["id"]

    toggle_shop = client.put(
        f"/api/recipes/shopping-list/{shop_id}",
        json={"purchased": True},
        headers=auth_headers(client.token1),
    )
    assert toggle_shop.status_code == 200
    assert toggle_shop.get_json()["item"]["purchased"] is True

    del_shop = client.delete(
        f"/api/recipes/shopping-list/{shop_id}",
        headers=auth_headers(client.token1),
    )
    assert del_shop.status_code == 200


def test_intelligent_recipe_search_and_multi_filters(client):
    # Natural language: High protein breakfast
    r1 = client.get(
        "/api/recipes?search=High+protein+breakfast",
        headers=auth_headers(client.token1),
    )
    assert r1.status_code == 200
    d1 = r1.get_json()
    assert len(d1["recipes"]) >= 2
    assert all(r["category"] == "Breakfast" for r in d1["recipes"])
    assert all("high_protein" in r["nutrition_tags"] for r in d1["recipes"])
    assert all(r["image_url"].startswith("https://") for r in d1["recipes"])
    assert all(len(r["equipment"]) > 0 and len(r["prep_requirements"]) > 0 for r in d1["recipes"])

    # Natural language: Something under 15 minutes
    r2 = client.get(
        "/api/recipes?search=Something+under+15+minutes",
        headers=auth_headers(client.token1),
    )
    assert r2.status_code == 200
    d2 = r2.get_json()
    assert len(d2["recipes"]) >= 3
    assert all(r["prep_minutes"] <= 15 for r in d2["recipes"])

    # Natural language: What can I cook with tomatoes and onions?
    r3 = client.get(
        "/api/recipes?search=What+can+I+cook+with+tomatoes+and+onions",
        headers=auth_headers(client.token1),
    )
    assert r3.status_code == 200
    d3 = r3.get_json()
    assert len(d3["recipes"]) >= 3

    # Multi-select filters combined
    r4 = client.get(
        "/api/recipes?categories=Breakfast,Snacks&nutrition=high_protein&max_prep_minutes=25&dietary=veg",
        headers=auth_headers(client.token1),
    )
    assert r4.status_code == 200
    d4 = r4.get_json()
    assert len(d4["recipes"]) >= 1
    for rec in d4["recipes"]:
        assert rec["category"] in ("Breakfast", "Snacks")
        assert rec["dietary_type"] == "veg"
        assert rec["prep_minutes"] <= 25
        assert "high_protein" in rec["nutrition_tags"]


def test_source_priority_caching_and_favourites(client, monkeypatch):
    from models.recipe_cache import CachedRecipe

    get_calls = []
    post_calls = []

    class FakeResp:
        def __init__(self, status_code, payload):
            self.status_code = status_code
            self._payload = payload
            self.text = str(payload)

        def json(self):
            return self._payload

    def fake_get(url, params=None, timeout=8):
        get_calls.append((url, params))
        if "search.php" in url and (params or {}).get("s") == "tacos":
            # Summary-like response missing instructions to verify lookup.php hydration
            return FakeResp(200, {"meals": [{"idMeal": "99001", "strMeal": "Crispy Bean Tacos"}]})
        if "lookup.php" in url and (params or {}).get("i") == "99001":
            return FakeResp(
                200,
                {
                    "meals": [
                        {
                            "idMeal": "99001",
                            "strMeal": "Crispy Bean Tacos",
                            "strCategory": "Vegetarian",
                            "strArea": "Mexican",
                            "strMealThumb": "https://www.themealdb.com/images/media/meals/tacos.jpg",
                            "strSource": "https://example.com/tacos",
                            "strInstructions": "Warm corn tortillas on a skillet for 1 minute.\nFill with spiced black beans and salsa.",
                            "strIngredient1": "Corn Tortillas",
                            "strMeasure1": "4",
                            "strIngredient2": "Black Beans",
                            "strMeasure2": "1 cup",
                        }
                    ]
                },
            )
        return FakeResp(200, {"meals": None})

    def fake_post(url, json=None, timeout=15):
        post_calls.append(url)
        return FakeResp(
            200,
            {
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {
                                    "text": '{"name": "Dragonfruit Coconut Bowl", "description": "Exotic tropical bowl", "cuisine": "Fusion", "category": "Breakfast", "prep_time": "10 mins", "cook_time": "0 mins", "difficulty": "Easy", "servings": 2, "dietary_type": "veg", "ingredients": ["dragonfruit", "coconut milk"], "detailed_ingredients": [{"name": "dragonfruit", "quantity": 1, "unit": "pcs"}], "steps": ["Slice dragonfruit and blend with chilled coconut milk for 1 minute."], "equipment": ["Blender"], "prep_requirements": ["Chill coconut milk"], "cooking_tips": ["Serve cold"], "common_mistakes": ["Over-blending"], "substitutions": ["Use mango instead of dragonfruit"]}'
                                }
                            ]
                        }
                    }
                ]
            },
        )

    monkeypatch.setattr("services.themealdb_service.requests.get", fake_get)
    monkeypatch.setattr("services.recipe_service.requests.post", fake_post)

    # 1. Local DB first: Paneer Tikka must NOT hit TheMealDB or Gemini
    local_res = client.get("/api/recipes?search=Paneer+Tikka", headers=auth_headers(client.token1))
    assert local_res.status_code == 200
    assert len(local_res.get_json()["recipes"]) >= 1
    assert len(get_calls) == 0
    assert len(post_calls) == 0

    # 2. TheMealDB second: "tacos" hits TheMealDB + lookup.php for full instructions
    tmdb_res = client.get("/api/recipes?search=tacos", headers=auth_headers(client.token1))
    assert tmdb_res.status_code == 200
    tmdb_data = tmdb_res.get_json()
    assert len(tmdb_data["recipes"]) == 1
    taco = tmdb_data["recipes"][0]
    assert taco["source"] == "TheMealDB"
    assert taco["nutrition_verified"] is False
    assert len(taco["detailed_steps"]) == 2
    assert len(post_calls) == 0
    initial_get_count = len(get_calls)
    assert initial_get_count >= 2  # search.php + lookup.php

    # 3. Caching: Repeating "tacos" search and opening detail must NOT make new HTTP requests or duplicate DB rows
    tmdb_res2 = client.get("/api/recipes?search=tacos", headers=auth_headers(client.token1))
    assert tmdb_res2.status_code == 200
    assert len(get_calls) == initial_get_count

    detail_res = client.get("/api/recipes/themealdb-99001", headers=auth_headers(client.token1))
    assert detail_res.status_code == 200
    assert detail_res.get_json()["recipe"]["name"] == "Crispy Bean Tacos"
    assert len(get_calls) == initial_get_count
    with client.application.app_context():
        assert CachedRecipe.query.filter_by(source="themealdb", external_id="99001").count() == 1

    # 4. Gemini last: Unavailable locally and on TheMealDB -> uses Gemini when configured
    with client.application.app_context():
        client.application.config["GEMINI_API_KEY"] = "test-gemini-key"
        client.application.config["GEMINI_ENABLED"] = True
        from services.ai_quota_service import reset_circuit_breaker_for_tests
        reset_circuit_breaker_for_tests()

    ai_res = client.post(
        "/api/recipes/ask",
        json={"query": "Dragonfruit Coconut Bowl", "dietary": "veg"},
        headers=auth_headers(client.token1),
    )
    assert ai_res.status_code == 200
    ai_recipe = ai_res.get_json()["recipe"]
    assert ai_recipe["is_ai_generated"] is True
    assert ai_recipe["source"] == "AI-generated recipe"
    assert ai_recipe["nutrition_verified"] is False
    assert len(post_calls) == 1

    # Repeating identical AI query uses cache without calling Gemini again
    ai_res2 = client.post(
        "/api/recipes/ask",
        json={"query": "Dragonfruit Coconut Bowl", "dietary": "veg"},
        headers=auth_headers(client.token1),
    )
    assert ai_res2.status_code == 200
    assert len(post_calls) == 1

    # 5. Favourites + ownership isolation
    save_res = client.post(
        "/api/recipes/saved",
        json={
            "recipe_id": "themealdb-99001",
            "recipe_name": "Crispy Bean Tacos",
            "source": "TheMealDB",
            "recipe_snapshot": taco,
        },
        headers=auth_headers(client.token1),
    )
    assert save_res.status_code == 201
    # User 2 cannot delete User 1's saved recipe
    del_other = client.delete(
        "/api/recipes/saved/themealdb-99001",
        headers=auth_headers(client.token2),
    )
    assert del_other.status_code == 404


def test_gemini_quota_limits_and_429_fallback(client, monkeypatch):
    from services.ai_quota_service import reset_circuit_breaker_for_tests

    class FakeResp:
        def __init__(self, status_code, payload):
            self.status_code = status_code
            self._payload = payload
            self.text = str(payload)

        def json(self):
            return self._payload

    def fake_get_empty(url, params=None, timeout=8):
        return FakeResp(200, {"meals": None})

    counter = {"n": 0}

    def fake_post_ok(url, json=None, timeout=15):
        counter["n"] += 1
        return FakeResp(
            200,
            {
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {
                                    "text": f'{{"name": "Custom Dish {counter["n"]}", "cuisine": "Fusion", "category": "Dinner", "prep_time": "15 mins", "cook_time": "15 mins", "difficulty": "Easy", "servings": 2, "dietary_type": "veg", "ingredients": ["tofu"], "detailed_ingredients": [{{"name": "tofu", "quantity": 200, "unit": "g"}}], "steps": ["Cook tofu for 5 minutes."]}}'
                                }
                            ]
                        }
                    }
                ]
            },
        )

    monkeypatch.setattr("services.themealdb_service.requests.get", fake_get_empty)
    monkeypatch.setattr("services.recipe_service.requests.post", fake_post_ok)

    with client.application.app_context():
        client.application.config["GEMINI_API_KEY"] = "test-gemini-key"
        client.application.config["GEMINI_ENABLED"] = True
        client.application.config["GEMINI_RECIPE_DAILY_USER_LIMIT"] = 2
        client.application.config["GEMINI_GLOBAL_DAILY_LIMIT"] = 3
        client.application.config["GEMINI_REQUESTS_PER_MINUTE_LIMIT"] = 10
        reset_circuit_breaker_for_tests()

    # User 1: 2 requests succeed, 3rd hits per-user daily limit (429)
    for idx in range(2):
        r = client.post(
            "/api/recipes/ask",
            json={"query": f"Unique Exotic Dish A{idx}"},
            headers=auth_headers(client.token1),
        )
        assert r.status_code == 200

    r_limit = client.post(
        "/api/recipes/ask",
        json={"query": "Unique Exotic Dish A3"},
        headers=auth_headers(client.token1),
    )
    assert r_limit.status_code == 429
    assert r_limit.get_json()["quota_exceeded"] is True

    # User 2 can still make 1 request (reaches global daily limit = 3), then 2nd fails globally
    r_u2_ok = client.post(
        "/api/recipes/ask",
        json={"query": "Unique Exotic Dish B1"},
        headers=auth_headers(client.token2),
    )
    assert r_u2_ok.status_code == 200

    r_global = client.post(
        "/api/recipes/ask",
        json={"query": "Unique Exotic Dish B2"},
        headers=auth_headers(client.token2),
    )
    assert r_global.status_code == 429

    # Even when Gemini quota is exhausted, local recipe search still works normally
    local_ok = client.get("/api/recipes?search=Poha", headers=auth_headers(client.token1))
    assert local_ok.status_code == 200
    assert len(local_ok.get_json()["recipes"]) >= 1

    # Simulate upstream 429 error tripping circuit breaker
    def fake_post_429(url, json=None, timeout=15):
        return FakeResp(429, {"error": {"message": "Quota exceeded"}})

    monkeypatch.setattr("services.recipe_service.requests.post", fake_post_429)
    with client.application.app_context():
        client.application.config["GEMINI_RECIPE_DAILY_USER_LIMIT"] = 10
        client.application.config["GEMINI_GLOBAL_DAILY_LIMIT"] = 20
        reset_circuit_breaker_for_tests()

    r_429 = client.post(
        "/api/recipes/ask",
        json={"query": "Unique Exotic Dish C1"},
        headers=auth_headers(client.token2),
    )
    assert r_429.status_code == 429

    # Subsequent request immediately blocked by circuit breaker without calling upstream
    called_after_429 = {"flag": False}

    def fail_if_called(*args, **kwargs):
        called_after_429["flag"] = True
        return FakeResp(200, {})

    monkeypatch.setattr("services.recipe_service.requests.post", fail_if_called)
    r_after = client.post(
        "/api/recipes/ask",
        json={"query": "Unique Exotic Dish C2"},
        headers=auth_headers(client.token2),
    )
    assert r_after.status_code == 429
    assert called_after_429["flag"] is False


def test_manual_pantry_freshness_staples_and_indian_ingredients(client):
    # 1. Suggest freshness estimate for unpackaged tomatoes
    sug_res = client.get(
        "/api/items/suggest-freshness?name=Tomatoes&category=Vegetables&storage_type=Refrigerator",
        headers=auth_headers(client.token1),
    )
    assert sug_res.status_code == 200
    sug_data = sug_res.get_json()
    assert sug_data["is_estimate"] is True
    assert sug_data["suggested_date"] is not None

    # 2. Add tomatoes without barcode or printed expiry date
    add_res = client.post(
        "/api/items",
        json={
            "name": "Fresh Tomatoes",
            "category": "Vegetables",
            "quantity": 6,
            "unit": "pcs",
            "purchase_date": date.today().isoformat(),
            "has_printed_expiry": False,
            "storage_type": "Room Temperature",
            "freshness_reminder_date": (date.today() + timedelta(days=4)).isoformat(),
        },
        headers=auth_headers(client.token1),
    )
    assert add_res.status_code == 201
    tomato = add_res.get_json()["item"]
    assert tomato["expiry_date"] is None
    assert tomato["has_printed_expiry"] is False
    assert tomato["expiry_status"] == "no_printed_expiry"

    # 3. Passed freshness reminder must NOT mark food as actually expired
    upd_res = client.put(
        f"/api/items/{tomato['id']}",
        json={"freshness_reminder_date": (date.today() - timedelta(days=1)).isoformat()},
        headers=auth_headers(client.token1),
    )
    assert upd_res.status_code == 200
    upd_tomato = upd_res.get_json()["item"]
    assert upd_tomato["expiry_status"] == "freshness_check_due"
    assert upd_tomato["expiry_status"] != "expired"
    assert upd_tomato["freshness_due"] is True

    # 4. Add household pantry staples (salt, cooking oil, turmeric powder, red chilli powder)
    for staple_name in ("Salt", "Cooking Oil", "Turmeric Powder", "Red Chilli Powder"):
        st_res = client.post(
            "/api/items/staples",
            json={"name": staple_name, "is_available": True},
            headers=auth_headers(client.token1),
        )
        assert st_res.status_code == 201

    # 5. Verify Indian recipe includes required spices, salt 'to taste', and recognises pantry staples
    tikka_res = client.get("/api/recipes/paneer-tikka", headers=auth_headers(client.token1))
    assert tikka_res.status_code == 200
    tikka = tikka_res.get_json()["recipe"]
    det = tikka["detailed_ingredients"]
    groups = {d["name"]: d for d in det}
    assert "salt" in groups
    assert groups["salt"]["unit"] == "to taste"
    assert groups["salt"]["group"] == "staple"
    assert groups["salt"]["in_pantry"] is True
    assert groups["salt"]["from_staples"] is True
    assert groups["turmeric powder"]["in_pantry"] is True
    assert groups["garam masala"]["group"] == "staple"
    assert groups["paneer"]["group"] == "required"
    assert groups["lemon"]["group"] == "optional"

    # 6. Finish cooking without entering ingredient quantities (Skip inventory update)
    start_res = client.post(
        "/api/recipes/sessions",
        json={"recipe_id": "paneer-tikka", "recipe_name": tikka["name"], "servings": 2},
        headers=auth_headers(client.token1),
    )
    assert start_res.status_code in (200, 201)
    sid = start_res.get_json()["session"]["id"]

    finish_res = client.post(
        f"/api/recipes/sessions/{sid}/finish",
        json={"used_items": []},
        headers=auth_headers(client.token1),
    )
    assert finish_res.status_code == 200
    assert finish_res.get_json()["session"]["status"] == "completed"

    # Tomato quantity untouched
    t_after = client.get(f"/api/items/{tomato['id']}", headers=auth_headers(client.token1))
    assert t_after.get_json()["item"]["quantity"] == 6


def test_code128_barcodes_and_demo_pdf_label_sheet(client):
    import io
    import zlib

    # 1. Code 128 text barcode decoding (product name embedded directly in barcode)
    bc_res = client.post(
        "/api/scan/barcode",
        json={"code": "AMUL TONED MILK"},
        headers=auth_headers(client.token1),
    )
    assert bc_res.status_code == 200
    bc_data = bc_res.get_json()
    assert bc_data["format"] == "CODE_128"
    assert bc_data["product_name"] == "Amul Toned Milk"
    assert bc_data["name_confidence"] == "high"
    assert bc_data["brand"] == "Amul"
    assert bc_data["category"] == "Dairy"

    # 2. Single label OCR matching the attached PDF layout
    ocr_res = client.post(
        "/api/scan/ocr-text",
        json={
            "text": (
                "01 Amul Toned Milk\n"
                "PACK SIZE: 1 L | BATCH: FL-MK-2608\n"
                "MFG DATE\n08/12/2026\n"
                "EXP DATE\n15/12/2026\n"
                "PRODUCT NAME BARCODE CODE 128\n"
                "DECODED TEXT: AMUL TONED MILK"
            )
        },
        headers=auth_headers(client.token1),
    )
    assert ocr_res.status_code == 200
    ocr_data = ocr_res.get_json()
    assert ocr_data["product_name"] == "Amul Toned Milk"
    assert ocr_data["mfg_date"] == "2026-12-08"
    assert ocr_data["expiry_date"] == "2026-12-15"
    assert ocr_data["quantity"] == 1.0
    assert ocr_data["unit"] == "L"

    # 3. Full 12-label FlateDecode PDF matching the attached FoodLoop Demo Labels PDF
    demo_lines = [
        "FOODLOOP | LIVESCAN DEMO LABELS",
        "01 Amul Toned Milk", "PACK SIZE: 1 L | BATCH: FL-MK-2608", "MFG DATE", "08/12/2026", "EXP DATE", "15/12/2026", "DECODED TEXT: AMUL TONED MILK",
        "02 Britannia Brown Bread", "PACK SIZE: 400 g | BATCH: FL-BR-2610", "MFG DATE", "10/12/2026", "EXP DATE", "14/12/2026", "DECODED TEXT: BRITANNIA BROWN BREAD",
        "03 Aashirvaad Whole Wheat Atta", "PACK SIZE: 5 kg | BATCH: FL-AT-2601", "MFG DATE", "01/12/2026", "EXP DATE", "30/05/2027", "DECODED TEXT: AASHIRVAAD ATTA",
        "04 Tata Iodized Salt", "PACK SIZE: 1 kg | BATCH: FL-SA-2611", "MFG DATE", "15/11/2026", "EXP DATE", "14/11/2028", "DECODED TEXT: TATA SALT",
        "05 MDH Garam Masala", "PACK SIZE: 100 g | BATCH: FL-GM-2620", "MFG DATE", "20/10/2026", "EXP DATE", "19/10/2027", "DECODED TEXT: MDH GARAM MASALA",
        "06 MAGGI 2-Minute Noodles", "PACK SIZE: 70 g | BATCH: FL-MN-2605", "MFG DATE", "05/12/2026", "EXP DATE", "04/09/2027", "DECODED TEXT: MAGGI 2 MINUTE NOODLES",
        "07 Mother Dairy Paneer", "PACK SIZE: 200 g | BATCH: FL-PN-2609", "MFG DATE", "09/12/2026", "EXP DATE", "16/12/2026", "DECODED TEXT: MOTHER DAIRY PANEER",
        "08 Parle-G Biscuits", "PACK SIZE: 200 g | BATCH: FL-PG-2625", "MFG DATE", "25/11/2026", "EXP DATE", "24/08/2027", "DECODED TEXT: PARLE G BISCUITS",
        "09 Fortune Sunflower Oil", "PACK SIZE: 1 L | BATCH: FL-OI-2618", "MFG DATE", "18/11/2026", "EXP DATE", "17/11/2027", "DECODED TEXT: FORTUNE SUNFLOWER OIL",
        "10 Tata Sampann Toor Dal", "PACK SIZE: 1 kg | BATCH: FL-TD-2602", "MFG DATE", "02/12/2026", "EXP DATE", "01/12/2027", "DECODED TEXT: TATA SAMPANN TOOR DAL",
        "11 Kissan Mixed Fruit Jam", "PACK SIZE: 500 g | BATCH: FL-JM-2612", "MFG DATE", "12/10/2026", "EXP DATE", "11/10/2027", "DECODED TEXT: KISSAN MIXED FRUIT JAM",
        "12 Haldiram's Aloo Bhujia", "PACK SIZE: 200 g | BATCH: FL-BH-2628", "MFG DATE", "28/11/2026", "EXP DATE", "27/05/2027", "DECODED TEXT: HALDIRAMS ALOO BHUJIA",
    ]
    ops = "\n".join(f"({ln.replace('(', '').replace(')', '')}) Tj" for ln in demo_lines)
    compressed = zlib.compress(f"BT\n{ops}\nET".encode("latin-1"))
    fake_pdf = b"%PDF-1.4\n1 0 obj\n<< /Length " + str(len(compressed)).encode() + b" /Filter /FlateDecode >>\nstream\n" + compressed + b"\nendstream\nendobj\n%%EOF"

    sheet_res = client.post(
        "/api/scan/label-sheet",
        data={"file": (io.BytesIO(fake_pdf), "demo_labels.pdf", "application/pdf")},
        content_type="multipart/form-data",
        headers=auth_headers(client.token1),
    )
    assert sheet_res.status_code == 200
    items = sheet_res.get_json()["items"]
    assert len(items) == 12
    by_name = {it["product_name"]: it for it in items}
    assert by_name["Amul Toned Milk"]["mfg_date"] == "2026-12-08"
    assert by_name["Amul Toned Milk"]["expiry_date"] == "2026-12-15"
    assert by_name["Amul Toned Milk"]["quantity"] == 1.0
    assert by_name["Amul Toned Milk"]["unit"] == "L"
    assert by_name["Britannia Brown Bread"]["expiry_date"] == "2026-12-14"
    assert by_name["Aashirvaad Whole Wheat Atta"]["expiry_date"] == "2027-05-30"
    assert by_name["Tata Iodized Salt"]["expiry_date"] == "2028-11-14"
    assert by_name["Mother Dairy Paneer"]["expiry_date"] == "2026-12-16"
    assert by_name["Haldiram's Aloo Bhujia"]["expiry_date"] == "2027-05-27"
