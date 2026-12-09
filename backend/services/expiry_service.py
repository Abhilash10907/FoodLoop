from datetime import date
from flask import current_app


def get_soon_threshold() -> int:
    try:
        return int(current_app.config.get("EXPIRY_SOON_DAYS", 3))
    except RuntimeError:
        return 3


def compute_expiry_info(
    expiry_date: date, today: date | None = None, soon_days: int | None = None
) -> dict:
    """
    Calculate remaining shelf life using pure calendar dates (no UTC shift).
    - days_remaining < 0 => expired (red)
    - 0 <= days_remaining <= soon_days => expiring_soon (amber)
    - days_remaining > soon_days => fresh (green)
    """
    ref_today = today or date.today()
    threshold = soon_days if soon_days is not None else get_soon_threshold()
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
        "expiry_status": status,
        "expiry_label": label,
        "badge_color": badge_color,
    }
