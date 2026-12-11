from flask import Blueprint, g, jsonify, request
from utils.auth import login_required
from services import inventory_service

items_bp = Blueprint("items", __name__, url_prefix="/api/items")


@items_bp.route("", methods=["GET"])
@login_required
def get_items():
    search = request.args.get("search", "")
    category = request.args.get("category", "")
    status = request.args.get("status", "")
    sort_by = request.args.get("sort", "expiry_asc")
    include_consumed = request.args.get("include_consumed", "false").lower() == "true"

    items = inventory_service.list_items(
        user_id=g.current_user.id,
        search=search,
        category=category,
        status=status,
        include_consumed=include_consumed,
        sort_by=sort_by,
    )
    return jsonify({"items": items, "count": len(items)}), 200


@items_bp.route("", methods=["POST"])
@login_required
def add_item():
    data = request.get_json(silent=True) or {}
    try:
        item = inventory_service.create_item(g.current_user.id, data)
        return jsonify({"item": item, "message": "Food item added."}), 201
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@items_bp.route("/batch", methods=["POST"])
@login_required
def add_items_batch():
    data = request.get_json(silent=True) or {}
    raw_items = data.get("items")
    if not isinstance(raw_items, list) or not raw_items:
        return jsonify({"error": "items must be a non-empty list."}), 400
    created = []
    try:
        for entry in raw_items:
            created.append(inventory_service.create_item(g.current_user.id, entry))
        return (
            jsonify(
                {
                    "items": created,
                    "count": len(created),
                    "message": f"Added {len(created)} item(s) to inventory.",
                }
            ),
            201,
        )
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@items_bp.route("/seed", methods=["POST"])
@login_required
def seed_items():
    items = inventory_service.seed_demo_items(g.current_user.id)
    return jsonify({"items": items, "count": len(items), "message": "Sample groceries and medicines added."}), 201


@items_bp.route("/<int:item_id>", methods=["GET"])
@login_required
def get_item(item_id):
    try:
        item = inventory_service.get_item_for_user(item_id, g.current_user.id)
        from services.expiry_service import compute_expiry_info
        return jsonify(
            {
                "item": item.to_dict(
                    expiry_info=compute_expiry_info(
                        item.expiry_date,
                        freshness_reminder_date=item.freshness_reminder_date,
                        has_printed_expiry=item.has_printed_expiry,
                    )
                )
            }
        ), 200
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404


@items_bp.route("/suggest-freshness", methods=["GET"])
@login_required
def suggest_freshness():
    from datetime import date
    from services.expiry_service import suggest_freshness_reminder
    from utils.validators import parse_iso_date

    name = request.args.get("name", "")
    category = request.args.get("category", "Vegetables")
    storage_type = request.args.get("storage_type", "Room Temperature")
    raw_p = request.args.get("purchase_date")
    p_date = parse_iso_date(raw_p, "purchase_date") if raw_p else date.today()
    suggested = suggest_freshness_reminder(name, category, storage_type, p_date)
    return jsonify(
        {
            "suggested_date": suggested.isoformat() if suggested else None,
            "is_estimate": True,
        }
    ), 200


@items_bp.route("/staples", methods=["GET"])
@login_required
def get_staples():
    staples = inventory_service.list_staples(g.current_user.id)
    return jsonify(
        {
            "staples": staples,
            "suggested_defaults": inventory_service.DEFAULT_HOUSEHOLD_STAPLES,
        }
    ), 200


@items_bp.route("/staples", methods=["POST"])
@login_required
def add_or_update_staple():
    data = request.get_json(silent=True) or {}
    try:
        staple = inventory_service.upsert_staple(
            g.current_user.id,
            name=data.get("name", ""),
            is_available=bool(data.get("is_available", True)),
        )
        return jsonify({"staple": staple}), 201
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@items_bp.route("/staples/<int:staple_id>", methods=["PUT"])
@login_required
def update_staple(staple_id):
    data = request.get_json(silent=True) or {}
    try:
        staple = inventory_service.toggle_staple(
            staple_id, g.current_user.id, bool(data.get("is_available", True))
        )
        return jsonify({"staple": staple}), 200
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404


@items_bp.route("/staples/<int:staple_id>", methods=["DELETE"])
@login_required
def remove_staple(staple_id):
    try:
        inventory_service.delete_staple(staple_id, g.current_user.id)
        return jsonify({"message": "Staple removed."}), 200
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404


@items_bp.route("/<int:item_id>", methods=["PUT"])
@login_required
def edit_item(item_id):
    data = request.get_json(silent=True) or {}
    try:
        item = inventory_service.update_item(item_id, g.current_user.id, data)
        return jsonify({"item": item, "message": "Food item updated."}), 200
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@items_bp.route("/<int:item_id>", methods=["DELETE"])
@login_required
def remove_item(item_id):
    try:
        inventory_service.delete_item(item_id, g.current_user.id)
        return jsonify({"message": "Food item deleted."}), 200
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404
