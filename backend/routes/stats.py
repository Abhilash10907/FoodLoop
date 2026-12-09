from flask import Blueprint, g, jsonify
from utils.auth import login_required
from services.stats_service import get_user_stats

stats_bp = Blueprint("stats", __name__, url_prefix="/api/stats")


@stats_bp.route("", methods=["GET"])
@login_required
def stats():
    data = get_user_stats(g.current_user.id)
    return jsonify(data), 200
