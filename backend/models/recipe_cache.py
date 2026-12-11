from datetime import datetime, timezone
import json
from models import db


class CachedRecipe(db.Model):
    __tablename__ = "cached_recipes"
    __table_args__ = (
        db.UniqueConstraint("source", "external_id", name="uq_cached_recipe_source_ext"),
    )

    id = db.Column(db.Integer, primary_key=True)
    source = db.Column(db.String(32), nullable=False, index=True)  # "themealdb" | "ai_generated"
    external_id = db.Column(db.String(120), nullable=False, index=True)
    name = db.Column(db.String(200), nullable=False, index=True)
    category = db.Column(db.String(64), nullable=True)
    cuisine = db.Column(db.String(64), nullable=True)
    dietary_type = db.Column(db.String(24), nullable=True)
    image_url = db.Column(db.String(500), nullable=True)
    source_url = db.Column(db.String(500), nullable=True)
    query_hash = db.Column(db.String(64), nullable=True, index=True)
    recipe_json = db.Column(db.Text, nullable=False)
    created_at = db.Column(
        db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )
    expires_at = db.Column(db.DateTime, nullable=True, index=True)

    def get_recipe_dict(self) -> dict:
        try:
            return json.loads(self.recipe_json)
        except ValueError:
            return {}


class CachedSearch(db.Model):
    __tablename__ = "cached_searches"

    id = db.Column(db.Integer, primary_key=True)
    search_key = db.Column(db.String(128), nullable=False, unique=True, index=True)
    source = db.Column(db.String(32), nullable=False)
    recipe_ids_json = db.Column(db.Text, nullable=False, default="[]")
    created_at = db.Column(
        db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )
    expires_at = db.Column(db.DateTime, nullable=False, index=True)

    def get_recipe_ids(self) -> list[str]:
        try:
            return json.loads(self.recipe_ids_json)
        except ValueError:
            return []


class SavedRecipe(db.Model):
    __tablename__ = "saved_recipes"
    __table_args__ = (
        db.UniqueConstraint("user_id", "recipe_id", name="uq_saved_user_recipe"),
    )

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer, db.ForeignKey("users.id"), nullable=False, index=True
    )
    recipe_id = db.Column(db.String(120), nullable=False, index=True)
    source = db.Column(db.String(32), nullable=False, default="FoodLoop Kitchen")
    recipe_name = db.Column(db.String(200), nullable=False)
    image_url = db.Column(db.String(500), nullable=True)
    recipe_snapshot = db.Column(db.Text, nullable=True)
    created_at = db.Column(
        db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    def to_dict(self):
        snapshot = None
        if self.recipe_snapshot:
            try:
                snapshot = json.loads(self.recipe_snapshot)
            except ValueError:
                snapshot = None
        return {
            "id": self.id,
            "user_id": self.user_id,
            "recipe_id": self.recipe_id,
            "source": self.source,
            "recipe_name": self.recipe_name,
            "image_url": self.image_url,
            "recipe_snapshot": snapshot,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class AiUsageRecord(db.Model):
    __tablename__ = "ai_usage_records"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer, db.ForeignKey("users.id"), nullable=False, index=True
    )
    feature = db.Column(db.String(32), nullable=False, index=True)  # recipe | cooking_chat | vision
    usage_date = db.Column(db.String(10), nullable=False, index=True)  # YYYY-MM-DD (UTC)
    status = db.Column(db.String(32), nullable=False, default="success", index=True)
    created_at = db.Column(
        db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc), index=True
    )


class UserPantryStaple(db.Model):
    __tablename__ = "user_pantry_staples"
    __table_args__ = (
        db.UniqueConstraint("user_id", "name", name="uq_user_staple_name"),
    )

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer, db.ForeignKey("users.id"), nullable=False, index=True
    )
    name = db.Column(db.String(100), nullable=False)
    is_available = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(
        db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    def to_dict(self):
        return {
            "id": self.id,
            "user_id": self.user_id,
            "name": self.name,
            "is_available": bool(self.is_available),
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
