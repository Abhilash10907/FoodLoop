from datetime import datetime, timezone
from models import db


class ActivityLog(db.Model):
    __tablename__ = "activity_logs"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer, db.ForeignKey("users.id"), nullable=False, index=True
    )
    action = db.Column(db.String(48), nullable=False, index=True)
    item_name = db.Column(db.String(160), nullable=False)
    category = db.Column(db.String(64), nullable=True)
    quantity = db.Column(db.Float, nullable=True)
    details = db.Column(db.String(255), nullable=True)
    created_at = db.Column(
        db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    def to_dict(self):
        return {
            "id": self.id,
            "user_id": self.user_id,
            "action": self.action,
            "item_name": self.item_name,
            "category": self.category,
            "quantity": self.quantity,
            "details": self.details,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
