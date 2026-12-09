from flask import Blueprint, g, jsonify
from utils.auth import login_required
from services import inventory_service
from services.expiry_service import get_soon_threshold
from services.email_service import is_email_configured, send_expiry_alert_email

alerts_bp = Blueprint("alerts", __name__, url_prefix="/api/alerts")


@alerts_bp.route("", methods=["GET"])
@login_required
def get_alerts():
    all_active = inventory_service.list_items(
        user_id=g.current_user.id,
        include_consumed=False,
        sort_by="expiry_asc",
    )
    expired = [i for i in all_active if i["expiry_status"] == "expired"]
    expiring_soon = [i for i in all_active if i["expiry_status"] == "expiring_soon"]
    urgent = expired + expiring_soon

    return (
        jsonify(
            {
                "alerts": urgent,
                "expired": expired,
                "expiring_soon": expiring_soon,
                "counts": {
                    "expired": len(expired),
                    "expiring_soon": len(expiring_soon),
                    "total_urgent": len(urgent),
                },
                "threshold_days": get_soon_threshold(),
            }
        ),
        200,
    )


@alerts_bp.route("/email-status", methods=["GET"])
@login_required
def email_status():
    return (
        jsonify(
            {
                "email_configured": is_email_configured(),
                "recipient": g.current_user.email,
            }
        ),
        200,
    )


@alerts_bp.route("/send-email", methods=["POST"])
@login_required
def send_alerts_email():
    if not is_email_configured():
        return (
            jsonify(
                {
                    "error": "Gmail SMTP is not configured. Add SMTP_USER and a Gmail App Password (SMTP_PASSWORD) in backend/.env."
                }
            ),
            503,
        )

    all_active = inventory_service.list_items(
        user_id=g.current_user.id,
        include_consumed=False,
        sort_by="expiry_asc",
    )
    expired = [i for i in all_active if i["expiry_status"] == "expired"]
    expiring_soon = [i for i in all_active if i["expiry_status"] == "expiring_soon"]

    if not expired and not expiring_soon:
        return (
            jsonify({"error": "No expired or expiring-soon items to send right now."}),
            400,
        )

    try:
        send_expiry_alert_email(
            recipient_email=g.current_user.email,
            recipient_name=g.current_user.name,
            expired_items=expired,
            expiring_soon_items=expiring_soon,
        )
        return (
            jsonify(
                {
                    "message": f"Expiry alert summary sent to {g.current_user.email}.",
                    "recipient": g.current_user.email,
                    "sent_count": len(expired) + len(expiring_soon),
                }
            ),
            200,
        )
    except Exception as exc:
        return jsonify({"error": f"Failed to send email: {str(exc)}"}), 502
