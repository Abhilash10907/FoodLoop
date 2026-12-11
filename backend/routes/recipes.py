import json
from flask import Blueprint, g, jsonify, request
from models import db
from models.recipe_cache import SavedRecipe
from utils.auth import login_required
from services import cooking_service
from services.ai_quota_service import QuotaExceededError
from services.recipe_service import (
    ask_recipe_assistant,
    chat_cooking_assistant,
    get_recipe_by_id,
    recommend_recipes_with_meta,
)

recipes_bp = Blueprint("recipes", __name__, url_prefix="/api/recipes")


@recipes_bp.route("", methods=["GET"])
@login_required
def get_recipes():
    dietary = request.args.get("dietary", "all")
    protein_max = request.args.get("protein_max", "false").lower() == "true"
    mode = request.args.get("mode", "pantry")
    search = request.args.get("search", "")
    category = request.args.get("category", "All")
    categories_raw = request.args.get("categories", "")
    categories = [c.strip() for c in categories_raw.split(",") if c.strip()] or None
    cuisine = request.args.get("cuisine", "All")
    difficulty = request.args.get("difficulty", "All")
    difficulties_raw = request.args.get("difficulties", "")
    difficulties = [d.strip() for d in difficulties_raw.split(",") if d.strip()] or None
    nutrition_raw = request.args.get("nutrition", "")
    nutrition = [n.strip() for n in nutrition_raw.split(",") if n.strip()] or None
    max_prep = request.args.get("max_prep_minutes")
    max_prep_minutes = int(max_prep) if (max_prep and max_prep.isdigit()) else None

    result = recommend_recipes_with_meta(
        g.current_user.id,
        dietary=dietary,
        protein_max=protein_max,
        mode=mode,
        search=search,
        category=category,
        categories=categories,
        cuisine=cuisine,
        difficulty=difficulty,
        difficulties=difficulties,
        nutrition=nutrition,
        max_prep_minutes=max_prep_minutes,
    )
    recipes = result["recipes"]
    return jsonify(
        {
            "recipes": recipes,
            "count": len(recipes),
            "closest_alternatives": result["closest_alternatives"],
            "query_interpretation": result["query_interpretation"],
            "sources_used": result.get("sources_used", []),
            "limited_results_note": result.get("limited_results_note"),
            "ai_fallback_available": result.get("ai_fallback_available", False),
        }
    ), 200


@recipes_bp.route("/<string:recipe_id>", methods=["GET"])
@login_required
def get_recipe_detail(recipe_id):
    try:
        recipe = get_recipe_by_id(g.current_user.id, recipe_id)
        return jsonify({"recipe": recipe}), 200
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404


@recipes_bp.route("/sessions", methods=["GET"])
@login_required
def list_sessions():
    data = cooking_service.get_sessions_overview(g.current_user.id)
    return jsonify(data), 200


@recipes_bp.route("/sessions", methods=["POST"])
@login_required
def create_session():
    data = request.get_json(silent=True) or {}
    try:
        sess = cooking_service.start_or_resume_session(g.current_user.id, data)
        return jsonify({"session": sess}), 201
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@recipes_bp.route("/sessions/<int:session_id>", methods=["PUT"])
@login_required
def patch_session(session_id):
    data = request.get_json(silent=True) or {}
    try:
        sess = cooking_service.update_session(session_id, g.current_user.id, data)
        return jsonify({"session": sess}), 200
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404


@recipes_bp.route("/sessions/<int:session_id>/finish", methods=["POST"])
@login_required
def finish_cooking_session(session_id):
    data = request.get_json(silent=True) or {}
    used_items = data.get("used_items") or []
    try:
        sess = cooking_service.finish_session(session_id, g.current_user.id, used_items)
        return jsonify({"session": sess, "message": "Cooking completed!"}), 200
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404


@recipes_bp.route("/shopping-list", methods=["POST"])
@login_required
def add_to_shopping_list():
    data = request.get_json(silent=True) or {}
    items = data.get("items") or []
    recipe_id = data.get("recipe_id")
    added = cooking_service.add_shopping_items(g.current_user.id, items, recipe_id)
    return jsonify({"items": added, "message": "Added to shopping list."}), 201


@recipes_bp.route("/shopping-list/<int:item_id>", methods=["PUT"])
@login_required
def update_shopping_item(item_id):
    data = request.get_json(silent=True) or {}
    try:
        item = cooking_service.toggle_shopping_item(
            item_id, g.current_user.id, bool(data.get("purchased", False))
        )
        return jsonify({"item": item}), 200
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404


@recipes_bp.route("/shopping-list/<int:item_id>", methods=["DELETE"])
@login_required
def remove_shopping_item(item_id):
    try:
        cooking_service.delete_shopping_item(item_id, g.current_user.id)
        return jsonify({"message": "Removed."}), 200
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404


@recipes_bp.route("/saved", methods=["GET"])
@login_required
def list_saved_recipes():
    rows = (
        SavedRecipe.query.filter_by(user_id=g.current_user.id)
        .order_by(SavedRecipe.created_at.desc())
        .all()
    )
    return jsonify({"saved": [r.to_dict() for r in rows]}), 200


@recipes_bp.route("/saved", methods=["POST"])
@login_required
def save_favorite_recipe():
    data = request.get_json(silent=True) or {}
    recipe_id = str(data.get("recipe_id") or "").strip()
    recipe_name = str(data.get("recipe_name") or "").strip()
    if not recipe_id or not recipe_name:
        return jsonify({"error": "recipe_id and recipe_name are required."}), 400

    existing = SavedRecipe.query.filter_by(
        user_id=g.current_user.id, recipe_id=recipe_id
    ).first()
    if existing:
        return jsonify({"saved": existing.to_dict(), "message": "Already saved."}), 200

    snapshot = data.get("recipe_snapshot")
    row = SavedRecipe(
        user_id=g.current_user.id,
        recipe_id=recipe_id,
        source=str(data.get("source") or "FoodLoop Kitchen"),
        recipe_name=recipe_name,
        image_url=data.get("image_url"),
        recipe_snapshot=json.dumps(snapshot) if snapshot else None,
    )
    db.session.add(row)
    db.session.commit()
    return jsonify({"saved": row.to_dict(), "message": "Recipe saved to favourites."}), 201


@recipes_bp.route("/saved/<string:recipe_id>", methods=["DELETE"])
@login_required
def remove_saved_recipe(recipe_id):
    row = SavedRecipe.query.filter_by(
        user_id=g.current_user.id, recipe_id=recipe_id
    ).first()
    if not row:
        return jsonify({"error": "Saved recipe not found."}), 404
    db.session.delete(row)
    db.session.commit()
    return jsonify({"message": "Removed from favourites."}), 200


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
    except QuotaExceededError as exc:
        return jsonify({"error": str(exc), "quota_exceeded": True}), 429
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@recipes_bp.route("/chat", methods=["POST"])
@login_required
def cooking_chat():
    if request.content_type and "multipart/form-data" in request.content_type:
        message = request.form.get("message", "")
        recipe_name = request.form.get("recipe_name", "")
        current_step = request.form.get("current_step", "")
        raw_ings = request.form.get("ingredients", "")
        ingredients = [x.strip() for x in raw_ings.split(",") if x.strip()]
        image_bytes = None
        mime_type = "image/jpeg"
        if "image" in request.files and request.files["image"].filename:
            f = request.files["image"]
            image_bytes = f.read()
            mime_type = f.mimetype or "image/jpeg"
    else:
        data = request.get_json(silent=True) or {}
        message = data.get("message", "")
        recipe_name = data.get("recipe_name", "")
        current_step = data.get("current_step", "")
        ingredients = data.get("ingredients") or []
        image_bytes = None
        mime_type = "image/jpeg"

    try:
        res = chat_cooking_assistant(
            g.current_user.id,
            message=message,
            recipe_name=recipe_name,
            current_step=current_step,
            ingredients=ingredients,
            image_bytes=image_bytes,
            mime_type=mime_type,
        )
        return jsonify(res), 200
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
