from datetime import datetime, timezone
from models import db


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    google_id = db.Column(db.String(128), unique=True, nullable=False, index=True)
    name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(255), unique=True, nullable=False, index=True)
    profile_image = db.Column(db.String(512), nullable=True)
    monthly_budget = db.Column(db.Float, nullable=False, default=0.0)
    created_at = db.Column(
        db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    food_items = db.relationship(
        "FoodItem", backref="owner", lazy=True, cascade="all, delete-orphan"
    )
    donations = db.relationship(
        "Donation", backref="donor", lazy=True, cascade="all, delete-orphan"
    )
    activity_logs = db.relationship(
        "ActivityLog", backref="user", lazy=True, cascade="all, delete-orphan"
    )

    def to_dict(self):
        return {
            "id": self.id,
            "google_id": self.google_id,
            "name": self.name,
            "email": self.email,
            "profile_image": self.profile_image,
            "monthly_budget": self.monthly_budget or 0.0,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
