from datetime import datetime, timezone
from models import db


VALID_CATEGORIES = [
    "Dairy",
    "Vegetables",
    "Fruits",
    "Grains",
    "Snacks",
    "Beverages",
    "Meat and Seafood",
    "Medicine",
    "Other",
]

VALID_DATE_TYPES = ["Expiry", "Use By", "Best Before"]


class FoodItem(db.Model):
    __tablename__ = "food_items"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer, db.ForeignKey("users.id"), nullable=False, index=True
    )
    name = db.Column(db.String(160), nullable=False)
    category = db.Column(db.String(64), nullable=False, default="Other")
    quantity = db.Column(db.Float, nullable=False, default=1.0)
    unit = db.Column(db.String(32), nullable=False, default="pcs")
    purchase_date = db.Column(db.Date, nullable=False)
    expiry_date = db.Column(db.Date, nullable=False, index=True)
    date_type = db.Column(db.String(32), nullable=False, default="Expiry")
    barcode = db.Column(db.String(64), nullable=True)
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
        data = {
            "id": self.id,
            "user_id": self.user_id,
            "name": self.name,
            "category": self.category,
            "quantity": self.quantity,
            "unit": self.unit,
            "purchase_date": self.purchase_date.isoformat()
            if self.purchase_date
            else None,
            "expiry_date": self.expiry_date.isoformat()
            if self.expiry_date
            else None,
            "date_type": self.date_type,
            "barcode": self.barcode,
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
