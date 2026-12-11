from datetime import date, datetime, timedelta, timezone
import json
from models import db
from models.food_item import (
    FoodItem,
    VALID_CATEGORIES,
    VALID_DATE_TYPES,
    VALID_STORAGE_TYPES,
)
from models.recipe_cache import UserPantryStaple
from models.activity import ActivityLog
from services.expiry_service import compute_expiry_info, suggest_freshness_reminder
from utils.validators import parse_iso_date, parse_positive_float


def log_activity(
    user_id: int,
    action: str,
    item_name: str,
    category: str | None = None,
    quantity: float | None = None,
    details: str | None = None,
):
    entry = ActivityLog(
        user_id=user_id,
        action=action,
        item_name=item_name,
        category=category,
        quantity=quantity,
        details=details,
    )
    db.session.add(entry)


def list_items(
    user_id: int,
    search: str = "",
    category: str = "",
    status: str = "",
    include_consumed: bool = False,
    sort_by: str = "expiry_asc",
):
    query = FoodItem.query.filter_by(user_id=user_id)
    if not include_consumed:
        query = query.filter(FoodItem.consumed_at.is_(None))
    if category and category != "All":
        query = query.filter(FoodItem.category == category)
    if search:
        like_term = f"%{search.strip()}%"
        query = query.filter(FoodItem.name.ilike(like_term))

    items = query.all()
    enriched = []
    for item in items:
        info = compute_expiry_info(
            item.expiry_date,
            freshness_reminder_date=item.freshness_reminder_date,
            has_printed_expiry=item.has_printed_expiry,
        )
        if status and status != "all":
            if status == "consumed" and item.consumed_at is None:
                continue
            elif status != "consumed" and (
                item.consumed_at is not None or info["expiry_status"] != status
            ):
                continue
        enriched.append(item.to_dict(expiry_info=info))

    if sort_by == "expiry_desc":
        enriched.sort(key=lambda x: x["days_remaining"], reverse=True)
    elif sort_by == "newest":
        enriched.sort(key=lambda x: x["created_at"] or "", reverse=True)
    elif sort_by == "name":
        enriched.sort(key=lambda x: x["name"].lower())
    else:
        enriched.sort(key=lambda x: x["days_remaining"])

    return enriched


def create_item(user_id: int, data: dict) -> dict:
    name = (data.get("name") or "").strip()
    if not name:
        raise ValueError("Food name is required.")

    category = (data.get("category") or "Other").strip()
    if category not in VALID_CATEGORIES:
        raise ValueError(
            f"Invalid category. Choose from: {', '.join(VALID_CATEGORIES)}"
        )

    quantity = parse_positive_float(data.get("quantity", 1), "quantity")
    unit = (data.get("unit") or "pcs").strip() or "pcs"

    purchase_date = (
        parse_iso_date(data.get("purchase_date"), "purchase_date")
        if data.get("purchase_date")
        else date.today()
    )

    has_printed_expiry = bool(data.get("has_printed_expiry", True))
    raw_expiry = data.get("expiry_date")
    if not raw_expiry:
        has_printed_expiry = False
        expiry_date = None
    else:
        expiry_date = parse_iso_date(raw_expiry, "expiry_date")
        if expiry_date < purchase_date:
            raise ValueError("Expiry date cannot be earlier than purchase date.")

    storage_type = (data.get("storage_type") or "Room Temperature").strip()
    if storage_type not in VALID_STORAGE_TYPES:
        storage_type = "Room Temperature"

    raw_reminder = data.get("freshness_reminder_date")
    if raw_reminder:
        freshness_reminder_date = parse_iso_date(raw_reminder, "freshness_reminder_date")
    elif not has_printed_expiry and data.get("auto_suggest_freshness"):
        freshness_reminder_date = suggest_freshness_reminder(
            name=name,
            category=category,
            storage_type=storage_type,
            purchase_date=purchase_date,
        )
    else:
        freshness_reminder_date = None

    date_type = (data.get("date_type") or "Expiry").strip()
    if date_type not in VALID_DATE_TYPES:
        raise ValueError(
            f"Invalid date_type. Choose from: {', '.join(VALID_DATE_TYPES)}"
        )

    barcode = (data.get("barcode") or "").strip() or None
    brand = (data.get("brand") or "").strip() or None
    image_path = (data.get("image_path") or "").strip() or None

    mfg_date = (
        parse_iso_date(data["mfg_date"], "mfg_date")
        if data.get("mfg_date")
        else None
    )

    purchase_price = None
    if data.get("purchase_price") is not None and data.get("purchase_price") != "":
        purchase_price = round(float(data["purchase_price"]), 2)
        if purchase_price < 0:
            raise ValueError("Purchase price cannot be negative.")

    unit_price = None
    if data.get("unit_price") is not None and data.get("unit_price") != "":
        unit_price = round(float(data["unit_price"]), 2)
        if unit_price < 0:
            raise ValueError("Unit price cannot be negative.")
    elif purchase_price is not None and quantity > 0:
        unit_price = round(purchase_price / quantity, 2)

    field_sources = data.get("field_sources")
    field_sources_json = (
        json.dumps(field_sources) if isinstance(field_sources, dict) else None
    )

    item = FoodItem(
        user_id=user_id,
        name=name,
        category=category,
        quantity=quantity,
        initial_quantity=quantity,
        unit=unit,
        purchase_date=purchase_date,
        mfg_date=mfg_date,
        expiry_date=expiry_date,
        has_printed_expiry=has_printed_expiry,
        freshness_reminder_date=freshness_reminder_date,
        storage_type=storage_type,
        date_type=date_type,
        brand=brand,
        barcode=barcode,
        purchase_price=purchase_price,
        unit_price=unit_price,
        receipt_id=data.get("receipt_id"),
        receipt_item_id=data.get("receipt_item_id"),
        field_sources=field_sources_json,
        image_path=image_path,
    )
    db.session.add(item)
    detail_label = (
        f"{date_type}: {expiry_date.isoformat()}"
        if expiry_date
        else (
            f"No Printed Expiry • Check by {freshness_reminder_date.isoformat()}"
            if freshness_reminder_date
            else "No Printed Expiry"
        )
    )
    log_activity(
        user_id=user_id,
        action="added",
        item_name=name,
        category=category,
        quantity=quantity,
        details=f"Added {quantity} {unit} ({detail_label})",
    )
    db.session.commit()
    return item.to_dict(
        expiry_info=compute_expiry_info(
            item.expiry_date,
            freshness_reminder_date=item.freshness_reminder_date,
            has_printed_expiry=item.has_printed_expiry,
        )
    )


def get_item_for_user(item_id: int, user_id: int) -> FoodItem:
    item = FoodItem.query.filter_by(id=item_id, user_id=user_id).first()
    if not item:
        raise LookupError("Food item not found.")
    return item


def update_item(item_id: int, user_id: int, data: dict) -> dict:
    item = get_item_for_user(item_id, user_id)

    if "name" in data:
        name = (data.get("name") or "").strip()
        if not name:
            raise ValueError("Food name cannot be empty.")
        item.name = name

    if "category" in data:
        category = (data.get("category") or "").strip()
        if category not in VALID_CATEGORIES:
            raise ValueError("Invalid category.")
        item.category = category

    if "quantity" in data:
        new_qty = parse_positive_float(data.get("quantity"), "quantity")
        if item.initial_quantity is None:
            item.initial_quantity = max(item.quantity, new_qty)
        item.quantity = new_qty

    if "purchase_price" in data:
        if data["purchase_price"] is None or data["purchase_price"] == "":
            item.purchase_price = None
        else:
            p = round(float(data["purchase_price"]), 2)
            if p < 0:
                raise ValueError("Purchase price cannot be negative.")
            item.purchase_price = p

    if "brand" in data:
        item.brand = (data.get("brand") or "").strip() or None

    if "mfg_date" in data:
        item.mfg_date = (
            parse_iso_date(data["mfg_date"], "mfg_date")
            if data.get("mfg_date")
            else None
        )

    if "unit" in data:
        unit = (data.get("unit") or "").strip()
        if not unit:
            raise ValueError("Unit cannot be empty.")
        item.unit = unit

    new_purchase = (
        parse_iso_date(data["purchase_date"], "purchase_date")
        if "purchase_date" in data
        else item.purchase_date
    )
    new_expiry = (
        parse_iso_date(data["expiry_date"], "expiry_date")
        if data.get("expiry_date")
        else (None if "expiry_date" in data else item.expiry_date)
    )
    if new_expiry is not None and new_expiry < new_purchase:
        raise ValueError("Expiry date cannot be earlier than purchase date.")
    item.purchase_date = new_purchase
    item.expiry_date = new_expiry

    if "date_type" in data:
        date_type = (data.get("date_type") or "").strip()
        if date_type not in VALID_DATE_TYPES:
            raise ValueError("Invalid date_type.")
        item.date_type = date_type

    if "barcode" in data:
        item.barcode = (data.get("barcode") or "").strip() or None

    if "image_path" in data:
        item.image_path = (data.get("image_path") or "").strip() or None

    if "consumed_quantity" in data and data["consumed_quantity"] is not None:
        used = parse_positive_float(data["consumed_quantity"], "consumed_quantity")
        if item.initial_quantity is None:
            item.initial_quantity = item.quantity
        if used >= item.quantity:
            actual_used = item.quantity
            item.quantity = 0.0
            item.consumed_at = datetime.now(timezone.utc)
        else:
            actual_used = used
            item.quantity = round(item.quantity - used, 2)
        log_activity(
            user_id=user_id,
            action="consumed",
            item_name=item.name,
            category=item.category,
            quantity=actual_used,
            details=f"Consumed {actual_used} {item.unit} of {item.name}",
        )
    elif data.get("mark_consumed") is True and item.consumed_at is None:
        if item.initial_quantity is None:
            item.initial_quantity = item.quantity
        item.consumed_at = datetime.now(timezone.utc)
        log_activity(
            user_id=user_id,
            action="consumed",
            item_name=item.name,
            category=item.category,
            quantity=item.quantity,
            details=f"Marked {item.quantity} {item.unit} as consumed",
        )
    elif data.get("mark_consumed") is False:
        item.consumed_at = None
    else:
        log_activity(
            user_id=user_id,
            action="updated",
            item_name=item.name,
            category=item.category,
            quantity=item.quantity,
            details=f"Updated {item.name}",
        )

    if "storage_type" in data and data["storage_type"] in VALID_STORAGE_TYPES:
        item.storage_type = data["storage_type"]
    if "has_printed_expiry" in data:
        item.has_printed_expiry = bool(data["has_printed_expiry"])
        if not item.has_printed_expiry and not data.get("expiry_date"):
            item.expiry_date = None
    if "freshness_reminder_date" in data:
        raw_rem = data["freshness_reminder_date"]
        item.freshness_reminder_date = (
            parse_iso_date(raw_rem, "freshness_reminder_date") if raw_rem else None
        )

    db.session.commit()
    return item.to_dict(
        expiry_info=compute_expiry_info(
            item.expiry_date,
            freshness_reminder_date=item.freshness_reminder_date,
            has_printed_expiry=item.has_printed_expiry,
        )
    )


def delete_item(item_id: int, user_id: int):
    item = get_item_for_user(item_id, user_id)
    log_activity(
        user_id=user_id,
        action="deleted",
        item_name=item.name,
        category=item.category,
        quantity=item.quantity,
        details=f"Removed {item.name} from inventory",
    )
    db.session.delete(item)
    db.session.commit()


def seed_demo_items(user_id: int) -> list[dict]:
    """Populate realistic starter groceries for testing."""
    today = date.today()
    samples = [
        ("Whole Wheat Bread", "Grains", 1, "pack", -2, 1, "Best Before"),
        ("Fresh Farm Milk", "Dairy", 1, "L", -1, 2, "Use By"),
        ("Tomatoes", "Vegetables", 500, "g", -2, 1, "Expiry"),
        ("Onions", "Vegetables", 1, "kg", -3, 6, "Expiry"),
        ("Fresh Paneer", "Dairy", 200, "g", -1, 2, "Use By"),
        ("Ripe Bananas", "Fruits", 6, "pcs", -2, 0, "Expiry"),
        ("Basmati Rice", "Grains", 2, "kg", -10, 45, "Best Before"),
        ("Yogurt / Curd", "Dairy", 400, "g", -1, 2, "Use By"),
    ]
    created = []
    for name, cat, qty, unit, pur_off, exp_off, dtype in samples:
        item = FoodItem(
            user_id=user_id,
            name=name,
            category=cat,
            quantity=qty,
            unit=unit,
            purchase_date=today + timedelta(days=pur_off),
            expiry_date=today + timedelta(days=exp_off),
            date_type=dtype,
        )
        db.session.add(item)
        log_activity(
            user_id=user_id,
            action="added",
            item_name=name,
            category=cat,
            quantity=qty,
            details=f"Added sample {name}",
        )
        created.append(item)
    db.session.commit()
    return [i.to_dict(expiry_info=compute_expiry_info(i.expiry_date)) for i in created]


DEFAULT_HOUSEHOLD_STAPLES = [
    "Salt",
    "Cooking Oil",
    "Turmeric Powder",
    "Red Chilli Powder",
    "Cumin Seeds",
    "Coriander Powder",
    "Garam Masala",
    "Mustard Seeds",
    "Black Pepper",
    "Ghee",
]


def list_staples(user_id: int) -> list[dict]:
    rows = (
        UserPantryStaple.query.filter_by(user_id=user_id)
        .order_by(UserPantryStaple.name.asc())
        .all()
    )
    return [r.to_dict() for r in rows]


def upsert_staple(user_id: int, name: str, is_available: bool = True) -> dict:
    clean = (name or "").strip()
    if not clean:
        raise ValueError("Staple name is required.")
    existing = UserPantryStaple.query.filter(
        UserPantryStaple.user_id == user_id,
        UserPantryStaple.name.ilike(clean),
    ).first()
    if existing:
        existing.is_available = bool(is_available)
        db.session.commit()
        return existing.to_dict()
    row = UserPantryStaple(
        user_id=user_id,
        name=clean,
        is_available=bool(is_available),
    )
    db.session.add(row)
    db.session.commit()
    return row.to_dict()


def toggle_staple(staple_id: int, user_id: int, is_available: bool) -> dict:
    row = UserPantryStaple.query.filter_by(id=staple_id, user_id=user_id).first()
    if not row:
        raise LookupError("Pantry staple not found.")
    row.is_available = bool(is_available)
    db.session.commit()
    return row.to_dict()


def delete_staple(staple_id: int, user_id: int) -> None:
    row = UserPantryStaple.query.filter_by(id=staple_id, user_id=user_id).first()
    if not row:
        raise LookupError("Pantry staple not found.")
    db.session.delete(row)
    db.session.commit()
