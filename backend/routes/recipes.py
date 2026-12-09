from flask import Blueprint, g, jsonify
from utils.auth import login_required
from services.recipe_service import recommend_recipes

recipes_bp = Blueprint("recipes", __name__, url_prefix="/api/recipes")


@recipes_bp.route("", methods=["GET"])
@login_required
def get_recipes():
    recipes = recommend_recipes(g.current_user.id)
    return jsonify({"recipes": recipes, "count": len(recipes)}), 200
