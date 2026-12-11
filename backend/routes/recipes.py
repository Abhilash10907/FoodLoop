from flask import Blueprint, g, jsonify, request
from utils.auth import login_required
from services.recipe_service import ask_recipe_assistant, recommend_recipes

recipes_bp = Blueprint("recipes", __name__, url_prefix="/api/recipes")


@recipes_bp.route("", methods=["GET"])
@login_required
def get_recipes():
    dietary = request.args.get("dietary", "all")
    protein_max = request.args.get("protein_max", "false").lower() == "true"
    mode = request.args.get("mode", "pantry")
    recipes = recommend_recipes(
        g.current_user.id, dietary=dietary, protein_max=protein_max, mode=mode
    )
    return jsonify({"recipes": recipes, "count": len(recipes)}), 200


@recipes_bp.route("/ask", methods=["POST"])
@login_required
def ask_recipes():
    data = request.get_json(silent=True) or {}
    query = data.get("query", "")
    dietary = data.get("dietary", "all")
    protein_max = bool(data.get("protein_max", False))
    try:
        recipe = ask_recipe_assistant(
            g.current_user.id, query=query, dietary=dietary, protein_max=protein_max
        )
        return jsonify({"recipe": recipe}), 200
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
