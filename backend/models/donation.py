from datetime import datetime, timezone
from models import db

VALID_DONATION_STATUSES = ["available", "reserved", "collected", "cancelled"]
VALID_REQUEST_STATUSES = ["pending", "accepted", "declined", "collected"]


class Donation(db.Model):
    __tablename__ = "donations"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer, db.ForeignKey("users.id"), nullable=False, index=True
    )
    food_item_id = db.Column(
        db.Integer, db.ForeignKey("food_items.id"), nullable=True
    )
    food_name = db.Column(db.String(160), nullable=False)
    category = db.Column(db.String(64), nullable=False, default="Other")
    quantity = db.Column(db.Float, nullable=False, default=1.0)
    unit = db.Column(db.String(32), nullable=False, default="pcs")
    pickup_location = db.Column(db.String(255), nullable=False)
    pickup_notes = db.Column(db.Text, nullable=True)
    availability_date = db.Column(db.Date, nullable=False)
    image_path = db.Column(db.String(512), nullable=True)
    safety_confirmed = db.Column(db.Boolean, nullable=False, default=False)
    status = db.Column(db.String(32), nullable=False, default="available", index=True)
    created_at = db.Column(
        db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )
    updated_at = db.Column(
        db.DateTime,
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    requests = db.relationship(
        "DonationRequest",
        backref="donation",
        lazy=True,
        cascade="all, delete-orphan",
    )

    def to_dict(self, include_requests=False, current_user_id=None):
        data = {
            "id": self.id,
            "user_id": self.user_id,
            "donor_name": self.donor.name if self.donor else "Community Member",
            "donor_image": self.donor.profile_image if self.donor else None,
            "food_item_id": self.food_item_id,
            "food_name": self.food_name,
            "category": self.category,
            "quantity": self.quantity,
            "unit": self.unit,
            "pickup_location": self.pickup_location,
            "pickup_notes": self.pickup_notes,
            "availability_date": self.availability_date.isoformat()
            if self.availability_date
            else None,
            "image_path": self.image_path,
            "safety_confirmed": self.safety_confirmed,
            "status": self.status,
            "requests_count": len(self.requests),
            "is_owner": current_user_id == self.user_id
            if current_user_id is not None
            else False,
            "user_has_requested": any(
                r.requester_id == current_user_id for r in self.requests
            )
            if current_user_id is not None
            else False,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
        if include_requests:
            data["requests"] = [r.to_dict() for r in self.requests]
        return data


class DonationRequest(db.Model):
    __tablename__ = "donation_requests"

    id = db.Column(db.Integer, primary_key=True)
    donation_id = db.Column(
        db.Integer, db.ForeignKey("donations.id"), nullable=False, index=True
    )
    requester_id = db.Column(
        db.Integer, db.ForeignKey("users.id"), nullable=False, index=True
    )
    message = db.Column(db.Text, nullable=True)
    status = db.Column(db.String(32), nullable=False, default="pending")
    created_at = db.Column(
        db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    requester = db.relationship("User", foreign_keys=[requester_id])

    def to_dict(self):
        return {
            "id": self.id,
            "donation_id": self.donation_id,
            "requester_id": self.requester_id,
            "requester_name": self.requester.name
            if self.requester
            else "Community Member",
            "requester_image": self.requester.profile_image
            if self.requester
            else None,
            "message": self.message,
            "status": self.status,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
