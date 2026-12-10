from flask import Blueprint, g, jsonify, request
from utils.auth import login_required
from services import donation_service
from models.donation import Donation

donations_bp = Blueprint("donations", __name__, url_prefix="/api/donations")


@donations_bp.route("/community-feed", methods=["GET"])
@login_required
def community_feed():
    available_others = (
        Donation.query.filter(
            Donation.status == "available",
            Donation.user_id != g.current_user.id,
        )
        .order_by(Donation.created_at.desc())
        .all()
    )
    return (
        jsonify(
            {
                "available_count": len(available_others),
                "latest_donations": [
                    d.to_dict(include_requests=False, current_user_id=g.current_user.id)
                    for d in available_others[:3]
                ],
            }
        ),
        200,
    )


@donations_bp.route("", methods=["GET"])
@login_required
def get_donations():
    search = request.args.get("search", "")
    category = request.args.get("category", "")
    status = request.args.get("status", "")
    mine_only = request.args.get("mine", "false").lower() == "true"

    donations = donation_service.list_donations(
        current_user_id=g.current_user.id,
        search=search,
        category=category,
        status=status,
        mine_only=mine_only,
    )
    return jsonify({"donations": donations, "count": len(donations)}), 200


@donations_bp.route("", methods=["POST"])
@login_required
def create_donation():
    data = request.get_json(silent=True) or {}
    try:
        donation = donation_service.create_donation(g.current_user.id, data)
        return jsonify({"donation": donation, "message": "Donation listed successfully."}), 201
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@donations_bp.route("/<int:donation_id>", methods=["GET"])
@login_required
def get_donation(donation_id):
    try:
        donation = donation_service.get_donation_detail(donation_id, g.current_user.id)
        return jsonify({"donation": donation}), 200
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404


@donations_bp.route("/<int:donation_id>", methods=["PUT"])
@login_required
def edit_donation(donation_id):
    data = request.get_json(silent=True) or {}
    try:
        donation = donation_service.update_donation(donation_id, g.current_user.id, data)
        return jsonify({"donation": donation, "message": "Donation updated."}), 200
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404
    except PermissionError as exc:
        return jsonify({"error": str(exc)}), 403
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@donations_bp.route("/<int:donation_id>/request", methods=["POST"])
@login_required
def express_interest(donation_id):
    data = request.get_json(silent=True) or {}
    try:
        req = donation_service.request_donation(
            donation_id, g.current_user.id, data.get("message", "")
        )
        return jsonify({"request": req, "message": "Request sent to donor."}), 201
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@donations_bp.route("/<int:donation_id>/requests/<int:request_id>", methods=["PUT"])
@login_required
def manage_request(donation_id, request_id):
    data = request.get_json(silent=True) or {}
    new_status = data.get("status", "")
    try:
        donation = donation_service.update_donation_request(
            donation_id, request_id, g.current_user.id, new_status
        )
        return jsonify({"donation": donation, "message": "Request status updated."}), 200
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404
    except PermissionError as exc:
        return jsonify({"error": str(exc)}), 403
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
