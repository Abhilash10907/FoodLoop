from collections import defaultdict
from datetime import date, timedelta
from models import db
from models.donation import Donation
from models.food_item import FoodItem
from models.receipt import Receipt, ReceiptItem
from models.user import User
from services.expiry_service import compute_expiry_info
from utils.validators import parse_iso_date


def _resolve_date_range(
    period: str, start_str: str | None = None, end_str: str | None = None
) -> tuple[date, date]:
    today = date.today()
    if period == "week":
        return today - timedelta(days=6), today
    if period == "last_month":
        first_this = today.replace(day=1)
        last_prev = first_this - timedelta(days=1)
        return last_prev.replace(day=1), last_prev
    if period == "year":
        return today.replace(month=1, day=1), today
    if period == "custom" and start_str and end_str:
        s = parse_iso_date(start_str, "start_date")
        e = parse_iso_date(end_str, "end_date")
        if e < s:
            raise ValueError("end_date cannot be earlier than start_date.")
        return s, e
    # Default: this month
    return today.replace(day=1), today


def update_monthly_budget(user_id: int, budget: float) -> float:
    if budget < 0:
        raise ValueError("Monthly budget cannot be negative.")
    user = User.query.get(user_id)
    if not user:
        raise LookupError("User not found.")
    user.monthly_budget = round(float(budget), 2)
    db.session.commit()
    return user.monthly_budget


def get_expenses_dashboard(
    user_id: int,
    period: str = "month",
    start_str: str | None = None,
    end_str: str | None = None,
) -> dict:
    user = User.query.get(user_id)
    today = date.today()
    month_start = today.replace(day=1)
    year_start = today.replace(month=1, day=1)
    range_start, range_end = _resolve_date_range(period, start_str, end_str)

    all_receipts = (
        Receipt.query.filter_by(user_id=user_id)
        .order_by(Receipt.purchase_date.desc(), Receipt.created_at.desc())
        .all()
    )
    all_items = FoodItem.query.filter_by(user_id=user_id).all()
    all_donations = Donation.query.filter_by(user_id=user_id).all()

    spent_this_month = round(
        sum(r.total_amount for r in all_receipts if r.purchase_date >= month_start),
        2,
    )
    spent_this_year = round(
        sum(r.total_amount for r in all_receipts if r.purchase_date >= year_start),
        2,
    )

    period_receipts = [
        r for r in all_receipts if range_start <= r.purchase_date <= range_end
    ]
    spent_in_period = round(sum(r.total_amount for r in period_receipts), 2)
    shopping_trips = len(period_receipts)
    avg_per_trip = (
        round(spent_in_period / shopping_trips, 2) if shopping_trips > 0 else 0.0
    )

    # Category & store breakdowns in selected period
    cat_totals = defaultdict(float)
    store_totals = defaultdict(float)
    latest_purchases = []

    for rec in period_receipts:
        store_totals[rec.store_name] += rec.total_amount
        for r_item in rec.items:
            cat_totals[r_item.category] += r_item.total_price
            latest_purchases.append(
                {
                    **r_item.to_dict(),
                    "store_name": rec.store_name,
                    "purchase_date": rec.purchase_date.isoformat(),
                }
            )

    # Fallback: include priced FoodItems not linked to a receipt
    receipt_linked_ids = {
        r_item.matched_food_item_id
        for rec in all_receipts
        for r_item in rec.items
        if r_item.matched_food_item_id
    }
    for f_item in all_items:
        if (
            f_item.id not in receipt_linked_ids
            and f_item.purchase_price is not None
            and range_start <= f_item.purchase_date <= range_end
        ):
            cat_totals[f_item.category] += f_item.purchase_price
            spent_in_period = round(spent_in_period + f_item.purchase_price, 2)
            if f_item.purchase_date >= month_start:
                spent_this_month = round(spent_this_month + f_item.purchase_price, 2)
            if f_item.purchase_date >= year_start:
                spent_this_year = round(spent_this_year + f_item.purchase_price, 2)

    highest_category = (
        max(cat_totals.items(), key=lambda x: x[1])[0] if cat_totals else "N/A"
    )

    category_expenses = sorted(
        [{"category": k, "amount": round(v, 2)} for k, v in cat_totals.items()],
        key=lambda x: x["amount"],
        reverse=True,
    )
    store_expenses = sorted(
        [{"store": k, "amount": round(v, 2)} for k, v in store_totals.items()],
        key=lambda x: x["amount"],
        reverse=True,
    )

    # Weekly trend (last 7 days)
    weekly_map = {}
    for i in range(6, -1, -1):
        d = today - timedelta(days=i)
        weekly_map[d.isoformat()] = {"date": d.strftime("%a"), "amount": 0.0}
    for rec in all_receipts:
        key = rec.purchase_date.isoformat()
        if key in weekly_map:
            weekly_map[key]["amount"] = round(
                weekly_map[key]["amount"] + rec.total_amount, 2
            )

    # Monthly trend (last 6 months)
    monthly_map = {}
    for i in range(5, -1, -1):
        m_y = today.year
        m_m = today.month - i
        while m_m <= 0:
            m_m += 12
            m_y -= 1
        key = f"{m_y:04d}-{m_m:02d}"
        monthly_map[key] = {"month": date(m_y, m_m, 1).strftime("%b"), "amount": 0.0}
    for rec in all_receipts:
        key = rec.purchase_date.strftime("%Y-%m")
        if key in monthly_map:
            monthly_map[key]["amount"] = round(
                monthly_map[key]["amount"] + rec.total_amount, 2
            )

    # Food Waste & Money Lost calculations (supports partial consumption)
    food_spent_total = 0.0
    consumed_value = 0.0
    expired_waste_value = 0.0
    donated_value = 0.0

    donated_item_ids = {
        d.food_item_id
        for d in all_donations
        if d.food_item_id is not None and d.status != "cancelled"
    }

    for item in all_items:
        init_qty = (
            item.initial_quantity
            if (item.initial_quantity is not None and item.initial_quantity > 0)
            else max(item.quantity, 1.0)
        )
        total_val = item.purchase_price
        if total_val is None and item.unit_price is not None:
            total_val = round(item.unit_price * init_qty, 2)
        if total_val is None or total_val <= 0:
            continue

        food_spent_total += total_val

        if item.id in donated_item_ids:
            donated_value += total_val
            continue

        remaining_ratio = max(0.0, min(1.0, item.quantity / init_qty))
        if item.consumed_at is not None:
            # Fully consumed (or remaining 0)
            consumed_ratio = 1.0 - (remaining_ratio if item.quantity > 0 else 0.0)
            consumed_value += total_val * consumed_ratio
        else:
            # Partial consumption already eaten
            consumed_portion = max(0.0, 1.0 - remaining_ratio)
            consumed_value += total_val * consumed_portion

            info = compute_expiry_info(item.expiry_date, today=today)
            if info["expiry_status"] == "expired" and item.quantity > 0:
                expired_waste_value += total_val * remaining_ratio

    # Budget calculations
    budget_limit = user.monthly_budget if user else 0.0
    remaining_budget = round(budget_limit - spent_this_month, 2) if budget_limit > 0 else 0.0
    percent_used = (
        round((spent_this_month / budget_limit) * 100, 1) if budget_limit > 0 else 0.0
    )
    warning_level = "ok"
    if budget_limit > 0:
        if percent_used >= 100:
            warning_level = "exceeded"
        elif percent_used >= 80:
            warning_level = "approaching"

    return {
        "period": period,
        "range": {"start": range_start.isoformat(), "end": range_end.isoformat()},
        "summary": {
            "spent_this_month": spent_this_month,
            "spent_this_year": spent_this_year,
            "spent_in_period": spent_in_period,
            "shopping_trips": shopping_trips,
            "avg_per_trip": avg_per_trip,
            "highest_spending_category": highest_category,
        },
        "budget": {
            "monthly_budget": budget_limit,
            "amount_spent": spent_this_month,
            "remaining_budget": remaining_budget,
            "percent_used": percent_used,
            "warning_level": warning_level,
        },
        "waste_financials": {
            "money_spent_groceries": round(
                max(spent_this_year, food_spent_total), 2
            ),
            "money_consumed": round(consumed_value, 2),
            "money_lost_expired": round(expired_waste_value, 2),
            "money_donated": round(donated_value, 2),
        },
        "weekly_trend": list(weekly_map.values()),
        "monthly_trend": list(monthly_map.values()),
        "category_expenses": category_expenses,
        "store_expenses": store_expenses,
        "recent_receipts": [r.to_dict(include_items=False) for r in all_receipts[:6]],
        "latest_purchases": latest_purchases[:12],
    }
