from datetime import datetime, timezone
import json
from models import db
from models.cooking import CookingSession, ShoppingListItem
from services.inventory_service import log_activity, update_item


def get_sessions_overview(user_id: int) -> dict:
    active = (
        CookingSession.query.filter_by(user_id=user_id, status="active")
        .order_by(CookingSession.updated_at.desc())
        .first()
    )
    history = (
        CookingSession.query.filter_by(user_id=user_id, status="completed")
        .order_by(CookingSession.completed_at.desc())
        .limit(20)
        .all()
    )
    shopping = (
        ShoppingListItem.query.filter_by(user_id=user_id)
        .order_by(ShoppingListItem.purchased.asc(), ShoppingListItem.created_at.desc())
        .all()
    )
    return {
        "active_session": active.to_dict() if active else None,
        "history": [h.to_dict() for h in history],
        "shopping_list": [s.to_dict() for s in shopping],
    }


def start_or_resume_session(user_id: int, data: dict) -> dict:
    recipe_id = (data.get("recipe_id") or "").strip()
    recipe_name = (data.get("recipe_name") or "").strip()
    if not recipe_id or not recipe_name:
        raise ValueError("recipe_id and recipe_name are required.")

    existing = CookingSession.query.filter_by(
        user_id=user_id, recipe_id=recipe_id, status="active"
    ).first()
    if existing:
        if data.get("recipe_snapshot"):
            existing.recipe_snapshot = json.dumps(data["recipe_snapshot"])
        db.session.commit()
        return existing.to_dict()

    # Abandon any other older active session so only one active session is highlighted cleanly
    older_active = CookingSession.query.filter_by(
        user_id=user_id, status="active"
    ).all()
    for old in older_active:
        old.status = "abandoned"

    session = CookingSession(
        user_id=user_id,
        recipe_id=recipe_id,
        recipe_name=recipe_name,
        recipe_snapshot=json.dumps(data["recipe_snapshot"])
        if data.get("recipe_snapshot")
        else None,
        current_step=int(data.get("current_step", 0)),
        completed_steps=json.dumps(data.get("completed_steps", [])),
        checked_ingredients=json.dumps(data.get("checked_ingredients", [])),
        servings=max(1, int(data.get("servings", 2))),
        timers_state=json.dumps(data.get("timers_state", [])),
        status="active",
    )
    db.session.add(session)
    db.session.commit()
    return session.to_dict()


def update_session(session_id: int, user_id: int, data: dict) -> dict:
    session = CookingSession.query.filter_by(id=session_id, user_id=user_id).first()
    if not session:
        raise LookupError("Cooking session not found.")

    if "current_step" in data:
        session.current_step = max(0, int(data["current_step"]))
    if "completed_steps" in data:
        session.completed_steps = json.dumps(data["completed_steps"])
    if "checked_ingredients" in data:
        session.checked_ingredients = json.dumps(data["checked_ingredients"])
    if "servings" in data:
        session.servings = max(1, int(data["servings"]))
    if "timers_state" in data:
        session.timers_state = json.dumps(data["timers_state"])
    if "status" in data and data["status"] in ("active", "completed", "abandoned"):
        session.status = data["status"]
        if data["status"] == "completed":
            session.completed_at = datetime.now(timezone.utc)

    db.session.commit()
    return session.to_dict()


def finish_session(session_id: int, user_id: int, used_items: list[dict]) -> dict:
    session = CookingSession.query.filter_by(id=session_id, user_id=user_id).first()
    if not session:
        raise LookupError("Cooking session not found.")

    session.status = "completed"
    session.completed_at = datetime.now(timezone.utc)

    for entry in used_items:
        item_id = entry.get("item_id")
        qty_used = float(entry.get("quantity_used") or 0)
        if item_id and qty_used > 0:
            try:
                update_item(int(item_id), user_id, {"consumed_quantity": qty_used})
            except (LookupError, ValueError):
                pass

    log_activity(
        user_id=user_id,
        action="cooked",
        item_name=session.recipe_name,
        category="Recipe",
        quantity=session.servings,
        details=f"Cooked {session.recipe_name} ({session.servings} servings)",
    )
    db.session.commit()
    return session.to_dict()


def add_shopping_items(user_id: int, items: list[dict], recipe_id: str | None = None) -> list[dict]:
    created = []
    for it in items:
        name = (it.get("name") or "").strip()
        if not name:
            continue
        existing = ShoppingListItem.query.filter_by(
            user_id=user_id, name=name, purchased=False
        ).first()
        if existing:
            existing.quantity = round(existing.quantity + float(it.get("quantity") or 1), 2)
            created.append(existing)
        else:
            obj = ShoppingListItem(
                user_id=user_id,
                name=name,
                quantity=float(it.get("quantity") or 1),
                unit=(it.get("unit") or "pcs").strip() or "pcs",
                recipe_id=recipe_id,
            )
            db.session.add(obj)
            created.append(obj)
    db.session.commit()
    return [c.to_dict() for c in created]


def toggle_shopping_item(item_id: int, user_id: int, purchased: bool) -> dict:
    obj = ShoppingListItem.query.filter_by(id=item_id, user_id=user_id).first()
    if not obj:
        raise LookupError("Shopping list item not found.")
    obj.purchased = bool(purchased)
    db.session.commit()
    return obj.to_dict()


def delete_shopping_item(item_id: int, user_id: int):
    obj = ShoppingListItem.query.filter_by(id=item_id, user_id=user_id).first()
    if not obj:
        raise LookupError("Shopping list item not found.")
    db.session.delete(obj)
    db.session.commit()
