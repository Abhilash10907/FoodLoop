from datetime import datetime, timezone
import json
from models import db


class CookingSession(db.Model):
    __tablename__ = "cooking_sessions"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer, db.ForeignKey("users.id"), nullable=False, index=True
    )
    recipe_id = db.Column(db.String(80), nullable=False, index=True)
    recipe_name = db.Column(db.String(160), nullable=False)
    recipe_snapshot = db.Column(db.Text, nullable=True)
    current_step = db.Column(db.Integer, nullable=False, default=0)
    completed_steps = db.Column(db.Text, nullable=False, default="[]")
    checked_ingredients = db.Column(db.Text, nullable=False, default="[]")
    servings = db.Column(db.Integer, nullable=False, default=2)
    timers_state = db.Column(db.Text, nullable=False, default="[]")
    status = db.Column(db.String(24), nullable=False, default="active", index=True)
    started_at = db.Column(
        db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )
    completed_at = db.Column(db.DateTime, nullable=True)
    updated_at = db.Column(
        db.DateTime,
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    def to_dict(self):
        def _loads(raw, default):
            if not raw:
                return default
            try:
                return json.loads(raw)
            except ValueError:
                return default

        return {
            "id": self.id,
            "user_id": self.user_id,
            "recipe_id": self.recipe_id,
            "recipe_name": self.recipe_name,
            "recipe_snapshot": _loads(self.recipe_snapshot, None),
            "current_step": self.current_step,
            "completed_steps": _loads(self.completed_steps, []),
            "checked_ingredients": _loads(self.checked_ingredients, []),
            "servings": self.servings,
            "timers_state": _loads(self.timers_state, []),
            "status": self.status,
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "completed_at": self.completed_at.isoformat() if self.completed_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


class ShoppingListItem(db.Model):
    __tablename__ = "shopping_list_items"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer, db.ForeignKey("users.id"), nullable=False, index=True
    )
    name = db.Column(db.String(160), nullable=False)
    quantity = db.Column(db.Float, nullable=False, default=1.0)
    unit = db.Column(db.String(32), nullable=False, default="pcs")
    recipe_id = db.Column(db.String(80), nullable=True)
    purchased = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(
        db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    def to_dict(self):
        return {
            "id": self.id,
            "user_id": self.user_id,
            "name": self.name,
            "quantity": self.quantity,
            "unit": self.unit,
            "recipe_id": self.recipe_id,
            "purchased": self.purchased,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
