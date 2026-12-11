from datetime import datetime, timezone
import json
from models import db


VALID_CATEGORIES = [
    "Dairy",
    "Vegetables",
    "Fruits",
    "Grains",
    "Snacks",
    "Beverages",
    "Meat and Seafood",
    "Other",
]

VALID_DATE_TYPES = ["Expiry", "Use By", "Best Before"]
VALID_STORAGE_TYPES = ["Room Temperature", "Refrigerator", "Freezer"]


class FoodItem(db.Model):
    __tablename__ = "food_items"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer, db.ForeignKey("users.id"), nullable=False, index=True
    )
    name = db.Column(db.String(160), nullable=False)
    category = db.Column(db.String(64), nullable=False, default="Other")
    quantity = db.Column(db.Float, nullable=False, default=1.0)
    initial_quantity = db.Column(db.Float, nullable=True)
    unit = db.Column(db.String(32), nullable=False, default="pcs")
    purchase_date = db.Column(db.Date, nullable=False)
    mfg_date = db.Column(db.Date, nullable=True)
    expiry_date = db.Column(db.Date, nullable=True, index=True)
    has_printed_expiry = db.Column(db.Boolean, nullable=False, default=True)
    freshness_reminder_date = db.Column(db.Date, nullable=True, index=True)
    storage_type = db.Column(db.String(32), nullable=False, default="Room Temperature")
    date_type = db.Column(db.String(32), nullable=False, default="Expiry")
    brand = db.Column(db.String(120), nullable=True)
    barcode = db.Column(db.String(64), nullable=True)
    purchase_price = db.Column(db.Float, nullable=True)
    unit_price = db.Column(db.Float, nullable=True)
    receipt_id = db.Column(db.Integer, nullable=True, index=True)
    receipt_item_id = db.Column(db.Integer, nullable=True)
    field_sources = db.Column(db.Text, nullable=True)
    image_path = db.Column(db.String(512), nullable=True)
    consumed_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(
        db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )
    updated_at = db.Column(
        db.DateTime,
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    donations = db.relationship("Donation", backref="food_item", lazy=True)

    def to_dict(self, expiry_info=None):
        sources = {}
        if self.field_sources:
            try:
                sources = json.loads(self.field_sources)
            except ValueError:
                sources = {}

        data = {
            "id": self.id,
            "user_id": self.user_id,
            "name": self.name,
            "category": self.category,
            "quantity": self.quantity,
            "initial_quantity": self.initial_quantity
            if self.initial_quantity is not None
            else self.quantity,
            "unit": self.unit,
            "purchase_date": self.purchase_date.isoformat()
            if self.purchase_date
            else None,
            "mfg_date": self.mfg_date.isoformat() if self.mfg_date else None,
            "expiry_date": self.expiry_date.isoformat()
            if self.expiry_date
            else None,
            "has_printed_expiry": bool(self.has_printed_expiry),
            "freshness_reminder_date": self.freshness_reminder_date.isoformat()
            if self.freshness_reminder_date
            else None,
            "storage_type": self.storage_type or "Room Temperature",
            "date_type": self.date_type,
            "brand": self.brand,
            "barcode": self.barcode,
            "purchase_price": self.purchase_price,
            "unit_price": self.unit_price,
            "receipt_id": self.receipt_id,
            "receipt_item_id": self.receipt_item_id,
            "field_sources": sources,
            "image_path": self.image_path,
            "consumed_at": self.consumed_at.isoformat()
            if self.consumed_at
            else None,
            "is_consumed": self.consumed_at is not None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
        if expiry_info is not None:
            data.update(expiry_info)
        return data
