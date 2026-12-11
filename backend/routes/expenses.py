from flask import Blueprint, g, jsonify, request
from utils.auth import login_required
from services import expense_service

expenses_bp = Blueprint("expenses", __name__, url_prefix="/api/expenses")


@expenses_bp.route("", methods=["GET"])
@login_required
def get_expenses():
    period = request.args.get("period", "month")
    start_date = request.args.get("start_date")
    end_date = request.args.get("end_date")
    try:
        data = expense_service.get_expenses_dashboard(
            g.current_user.id,
            period=period,
            start_str=start_date,
            end_str=end_date,
        )
        return jsonify(data), 200
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@expenses_bp.route("/budget", methods=["PUT"])
@login_required
def set_budget():
    data = request.get_json(silent=True) or {}
    try:
        budget = float(data.get("monthly_budget", 0))
        saved = expense_service.update_monthly_budget(g.current_user.id, budget)
        return jsonify({"monthly_budget": saved, "message": "Monthly budget updated."}), 200
    except (TypeError, ValueError) as exc:
        return jsonify({"error": str(exc)}), 400
