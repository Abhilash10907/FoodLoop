from datetime import date, timedelta
from collections import defaultdict
from models.food_item import FoodItem, VALID_CATEGORIES
from models.donation import Donation
from models.activity import ActivityLog
from services.expiry_service import compute_expiry_info


def get_user_stats(user_id: int) -> dict:
    items = FoodItem.query.filter_by(user_id=user_id).all()
    donations = Donation.query.filter_by(user_id=user_id).all()
    activities = (
        ActivityLog.query.filter_by(user_id=user_id)
        .order_by(ActivityLog.created_at.desc())
        .all()
    )

    today = date.today()
    active_count = 0
    fresh_count = 0
    expiring_soon_count = 0
    expired_count = 0
    consumed_count = 0

    category_counts = defaultdict(lambda: {"category": "", "active": 0, "consumed": 0, "expired": 0, "total": 0})
    for cat in VALID_CATEGORIES:
        category_counts[cat]["category"] = cat

    for item in items:
        cat = item.category if item.category in category_counts else "Other"
        category_counts[cat]["total"] += 1

        if item.consumed_at is not None:
            consumed_count += 1
            category_counts[cat]["consumed"] += 1
        else:
            active_count += 1
            info = compute_expiry_info(item.expiry_date, today=today)
            if info["expiry_status"] == "expired":
                expired_count += 1
                category_counts[cat]["expired"] += 1
            elif info["expiry_status"] == "expiring_soon":
                expiring_soon_count += 1
                category_counts[cat]["active"] += 1
            else:
                fresh_count += 1
                category_counts[cat]["active"] += 1

    donated_count = len([d for d in donations if d.status != "cancelled"])
    collected_donations = len([d for d in donations if d.status == "collected"])

    total_tracked = len(items)
    saved_count = consumed_count + donated_count
    outcome_total = saved_count + expired_count
    waste_reduction_pct = (
        round((saved_count / outcome_total) * 100, 1) if outcome_total > 0 else 100.0
    )

    # Weekly activity (last 7 days)
    weekly_map = {}
    for i in range(6, -1, -1):
        d = today - timedelta(days=i)
        weekly_map[d.isoformat()] = {
            "date": d.strftime("%a"),
            "full_date": d.isoformat(),
            "added": 0,
            "consumed": 0,
            "donated": 0,
        }

    # Monthly activity (last 6 months)
    monthly_map = {}
    for i in range(5, -1, -1):
        # approximate month start safely
        m_year = today.year
        m_month = today.month - i
        while m_month <= 0:
            m_month += 12
            m_year -= 1
        key = f"{m_year:04d}-{m_month:02d}"
        label = date(m_year, m_month, 1).strftime("%b")
        monthly_map[key] = {
            "month": label,
            "added": 0,
            "consumed": 0,
            "donated": 0,
            "expired": 0,
        }

    for act in activities:
        if not act.created_at:
            continue
        day_key = act.created_at.date().isoformat()
        month_key = act.created_at.strftime("%Y-%m")
        if day_key in weekly_map and act.action in ("added", "consumed", "donated"):
            weekly_map[day_key][act.action] += 1
        if month_key in monthly_map and act.action in ("added", "consumed", "donated"):
            monthly_map[month_key][act.action] += 1

    for item in items:
        if item.consumed_at is None:
            info = compute_expiry_info(item.expiry_date, today=today)
            if info["expiry_status"] == "expired":
                m_key = item.expiry_date.strftime("%Y-%m")
                if m_key in monthly_map:
                    monthly_map[m_key]["expired"] += 1

    category_breakdown = [
        v for v in category_counts.values() if v["total"] > 0
    ]

    return {
        "summary": {
            "total_items_added": total_tracked,
            "active_items": active_count,
            "fresh_items": fresh_count,
            "expiring_soon": expiring_soon_count,
            "expired_items": expired_count,
            "consumed_items": consumed_count,
            "donated_items": donated_count,
            "collected_donations": collected_donations,
            "waste_reduction_rate": waste_reduction_pct,
        },
        "weekly_activity": list(weekly_map.values()),
        "monthly_activity": list(monthly_map.values()),
        "consumed_vs_expired": [
            {"name": "Consumed", "value": consumed_count, "fill": "#10b981"},
            {"name": "Donated", "value": donated_count, "fill": "#0ea5e9"},
            {"name": "Expired", "value": expired_count, "fill": "#ef4444"},
        ],
        "category_breakdown": category_breakdown,
        "recent_activity": [a.to_dict() for a in activities[:10]],
    }
