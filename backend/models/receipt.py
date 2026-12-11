from datetime import datetime, timezone
from models import db


class Receipt(db.Model):
    __tablename__ = "receipts"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer, db.ForeignKey("users.id"), nullable=False, index=True
    )
    store_name = db.Column(db.String(160), nullable=False, default="Unknown Store")
    store_address = db.Column(db.String(255), nullable=True)
    purchase_date = db.Column(db.Date, nullable=False)
    receipt_number = db.Column(db.String(80), nullable=True)
    subtotal = db.Column(db.Float, nullable=True)
    discount = db.Column(db.Float, nullable=False, default=0.0)
    tax = db.Column(db.Float, nullable=False, default=0.0)
    total_amount = db.Column(db.Float, nullable=False, default=0.0)
    currency = db.Column(db.String(12), nullable=False, default="INR")
    payment_method = db.Column(db.String(48), nullable=True)
    image_path = db.Column(db.String(512), nullable=True)
    status = db.Column(db.String(32), nullable=False, default="pending")
    has_total_mismatch = db.Column(db.Boolean, nullable=False, default=False)
    mismatch_note = db.Column(db.String(255), nullable=True)
    raw_text = db.Column(db.Text, nullable=True)
    created_at = db.Column(
        db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )
    updated_at = db.Column(
        db.DateTime,
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    items = db.relationship(
        "ReceiptItem",
        backref="receipt",
        lazy=True,
        cascade="all, delete-orphan",
    )

    def to_dict(self, include_items=True):
        data = {
            "id": self.id,
            "user_id": self.user_id,
            "store_name": self.store_name,
            "store_address": self.store_address,
            "purchase_date": self.purchase_date.isoformat()
            if self.purchase_date
            else None,
            "receipt_number": self.receipt_number,
            "subtotal": self.subtotal,
            "discount": self.discount,
            "tax": self.tax,
            "total_amount": self.total_amount,
            "currency": self.currency,
            "payment_method": self.payment_method,
            "image_path": self.image_path,
            "status": self.status,
            "has_total_mismatch": self.has_total_mismatch,
            "mismatch_note": self.mismatch_note,
            "items_count": len(self.items),
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
        if include_items:
            data["items"] = [item.to_dict() for item in self.items]
        return data


class ReceiptItem(db.Model):
    __tablename__ = "receipt_items"

    id = db.Column(db.Integer, primary_key=True)
    receipt_id = db.Column(
        db.Integer, db.ForeignKey("receipts.id"), nullable=False, index=True
    )
    user_id = db.Column(
        db.Integer, db.ForeignKey("users.id"), nullable=False, index=True
    )
    name = db.Column(db.String(160), nullable=False)
    brand = db.Column(db.String(120), nullable=True)
    barcode = db.Column(db.String(64), nullable=True)
    category = db.Column(db.String(64), nullable=False, default="Other")
    quantity = db.Column(db.Float, nullable=False, default=1.0)
    unit = db.Column(db.String(32), nullable=False, default="pcs")
    unit_price = db.Column(db.Float, nullable=False, default=0.0)
    total_price = db.Column(db.Float, nullable=False, default=0.0)
    confidence = db.Column(db.String(24), nullable=False, default="medium")
    verified = db.Column(db.Boolean, nullable=False, default=False)
    status = db.Column(db.String(32), nullable=False, default="pending")
    matched_food_item_id = db.Column(
        db.Integer, db.ForeignKey("food_items.id"), nullable=True
    )
    created_at = db.Column(
        db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    def to_dict(self):
        return {
            "id": self.id,
            "receipt_id": self.receipt_id,
            "user_id": self.user_id,
            "name": self.name,
            "brand": self.brand,
            "barcode": self.barcode,
            "category": self.category,
            "quantity": self.quantity,
            "unit": self.unit,
            "unit_price": self.unit_price,
            "total_price": self.total_price,
            "confidence": self.confidence,
            "verified": self.verified,
            "status": self.status,
            "matched_food_item_id": self.matched_food_item_id,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
