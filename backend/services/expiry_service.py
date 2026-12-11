from datetime import date, timedelta
from flask import current_app


def get_soon_threshold() -> int:
    try:
        return int(current_app.config.get("EXPIRY_SOON_DAYS", 3))
    except RuntimeError:
        return 3


def compute_expiry_info(
    expiry_date: date | None,
    today: date | None = None,
    soon_days: int | None = None,
    freshness_reminder_date: date | None = None,
    has_printed_expiry: bool = True,
) -> dict:
    """
    Calculate shelf-life status using pure calendar dates (no UTC shift).
    Separates official printed expiry dates from estimated freshness reminders:
    - With printed expiry: expired | expiring_soon | fresh
    - Without printed expiry: freshness_check_due (if reminder <= today) | no_printed_expiry
      (never automatically marked as 'expired').
    """
    ref_today = today or date.today()
    threshold = soon_days if soon_days is not None else get_soon_threshold()

    if expiry_date is None or not has_printed_expiry:
        if freshness_reminder_date is not None:
            f_days = (freshness_reminder_date - ref_today).days
            if f_days <= 0:
                return {
                    "days_remaining": 999,
                    "freshness_days_remaining": f_days,
                    "freshness_due": True,
                    "expiry_status": "freshness_check_due",
                    "expiry_label": "Freshness Check Due (Est.)",
                    "badge_color": "amber",
                }
            return {
                "days_remaining": 999,
                "freshness_days_remaining": f_days,
                "freshness_due": f_days <= threshold,
                "expiry_status": "no_printed_expiry",
                "expiry_label": f"No Printed Expiry • Check in {f_days}d (Est.)",
                "badge_color": "blue",
            }
        return {
            "days_remaining": 999,
            "freshness_days_remaining": None,
            "freshness_due": False,
            "expiry_status": "no_printed_expiry",
            "expiry_label": "No Printed Expiry",
            "badge_color": "slate",
        }

    days_remaining = (expiry_date - ref_today).days

    if days_remaining < 0:
        status = "expired"
        badge_color = "red"
        abs_days = abs(days_remaining)
        label = (
            "Expired yesterday"
            if abs_days == 1
            else f"Expired {abs_days} days ago"
        )
    elif days_remaining <= threshold:
        status = "expiring_soon"
        badge_color = "amber"
        if days_remaining == 0:
            label = "Expires today"
        elif days_remaining == 1:
            label = "Expires tomorrow"
        else:
            label = f"Expires in {days_remaining} days"
    else:
        status = "fresh"
        badge_color = "green"
        label = f"Expires in {days_remaining} days"

    return {
        "days_remaining": days_remaining,
        "freshness_days_remaining": None,
        "freshness_due": False,
        "expiry_status": status,
        "expiry_label": label,
        "badge_color": badge_color,
    }


def suggest_freshness_reminder(
    name: str,
    category: str = "Vegetables",
    storage_type: str = "Room Temperature",
    purchase_date: date | None = None,
) -> date | None:
    """
    Suggest a reasonable estimated freshness reminder date (not an official expiry date)
    based on food type and storage condition. Returns None for shelf-stable dry staples.
    """
    ref = purchase_date or date.today()
    low = (name or "").lower()
    storage = (storage_type or "Room Temperature").lower()

    # Shelf-stable dry pantry staples do not need short freshness reminders
    if any(
        w in low
        for w in (
            "salt", "rice", "sugar", "dal", "lentil", "turmeric", "chilli", "chili",
            "cumin", "coriander powder", "garam masala", "oil", "ghee", "pepper", "flour", "atta",
        )
    ):
        return None

    if any(w in low for w in ("coriander", "cilantro", "spinach", "mint", "lettuce", "curry leaves", "methi")):
        days_map = {"room temperature": 2, "refrigerator": 5, "freezer": 30}
    elif any(w in low for w in ("tomato", "berry", "berries", "strawberry", "mushroom", "banana", "grapes")):
        days_map = {"room temperature": 4, "refrigerator": 8, "freezer": 45}
    elif any(w in low for w in ("potato", "onion", "garlic", "ginger", "carrot")):
        days_map = {"room temperature": 14, "refrigerator": 25, "freezer": 60}
    elif category in ("Dairy", "Meat and Seafood"):
        days_map = {"room temperature": 1, "refrigerator": 4, "freezer": 30}
    elif category in ("Vegetables", "Fruits"):
        days_map = {"room temperature": 4, "refrigerator": 7, "freezer": 30}
    else:
        return None

    days = days_map.get(storage, days_map["room temperature"])
    return ref + timedelta(days=days)
