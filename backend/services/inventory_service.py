from datetime import date, datetime, timedelta, timezone
from models import db
from models.food_item import FoodItem, VALID_CATEGORIES, VALID_DATE_TYPES
from models.activity import ActivityLog
from services.expiry_service import compute_expiry_info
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
        info = compute_expiry_info(item.expiry_date)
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

    purchase_date = parse_iso_date(data.get("purchase_date"), "purchase_date")
    expiry_date = parse_iso_date(data.get("expiry_date"), "expiry_date")

    if expiry_date < purchase_date:
        raise ValueError("Expiry date cannot be earlier than purchase date.")

    date_type = (data.get("date_type") or "Expiry").strip()
    if date_type not in VALID_DATE_TYPES:
        raise ValueError(
            f"Invalid date_type. Choose from: {', '.join(VALID_DATE_TYPES)}"
        )

    barcode = (data.get("barcode") or "").strip() or None
    image_path = (data.get("image_path") or "").strip() or None

    item = FoodItem(
        user_id=user_id,
        name=name,
        category=category,
        quantity=quantity,
        unit=unit,
        purchase_date=purchase_date,
        expiry_date=expiry_date,
        date_type=date_type,
        barcode=barcode,
        image_path=image_path,
    )
    db.session.add(item)
    log_activity(
        user_id=user_id,
        action="added",
        item_name=name,
        category=category,
        quantity=quantity,
        details=f"Added {quantity} {unit} ({date_type}: {expiry_date.isoformat()})",
    )
    db.session.commit()
    return item.to_dict(expiry_info=compute_expiry_info(item.expiry_date))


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
        item.quantity = parse_positive_float(data.get("quantity"), "quantity")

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
        if "expiry_date" in data
        else item.expiry_date
    )
    if new_expiry < new_purchase:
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

    if data.get("mark_consumed") is True and item.consumed_at is None:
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

    db.session.commit()
    return item.to_dict(expiry_info=compute_expiry_info(item.expiry_date))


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
    """Populate realistic starter groceries and sample medicines for testing."""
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
        ("Paracetamol 500mg", "Medicine", 1, "strip", -15, 60, "Expiry"),
        ("Cough Relief Syrup", "Medicine", 100, "ml", -20, 2, "Expiry"),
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
