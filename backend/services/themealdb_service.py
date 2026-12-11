from datetime import datetime, timedelta, timezone
import hashlib
import json
import re
import requests
from flask import current_app
from models import db
from models.recipe_cache import CachedRecipe, CachedSearch

THEMEALDB_BASE = "https://www.themealdb.com/api/json/v1"
REQUEST_TIMEOUT_SECONDS = 8

NON_VEG_KEYWORDS = {
    "chicken", "beef", "pork", "lamb", "mutton", "goat", "fish", "salmon",
    "tuna", "prawn", "shrimp", "crab", "seafood", "bacon", "ham", "turkey",
    "duck", "sausage", "meat", "anchovy", "anchovies", "cod", "tilapia",
}
EGG_KEYWORDS = {"egg", "eggs"}

CATEGORY_MAP = {
    "Breakfast": "Breakfast",
    "Dessert": "Desserts",
    "Starter": "Snacks",
    "Side": "Snacks",
    "Vegetarian": "Dinner",
    "Vegan": "Dinner",
    "Seafood": "Dinner",
    "Chicken": "Dinner",
    "Beef": "Dinner",
    "Pork": "Dinner",
    "Lamb": "Dinner",
    "Pasta": "Dinner",
    "Miscellaneous": "Lunch",
    "Goat": "Dinner",
}


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _get_api_key() -> str:
    return (current_app.config.get("THEMEALDB_API_KEY") or "1").strip()


def _get_cache_ttl() -> timedelta:
    hours = int(current_app.config.get("THEMEALDB_CACHE_TTL_HOURS", 24))
    return timedelta(hours=max(1, hours))


def _call_themealdb(endpoint: str, params: dict) -> list[dict]:
    api_key = _get_api_key()
    url = f"{THEMEALDB_BASE}/{api_key}/{endpoint}"
    try:
        resp = requests.get(url, params=params, timeout=REQUEST_TIMEOUT_SECONDS)
        if resp.status_code != 200:
            current_app.logger.warning(
                "TheMealDB HTTP %s on %s", resp.status_code, endpoint
            )
            return []
        data = resp.json() or {}
        meals = data.get("meals")
        return meals if isinstance(meals, list) else []
    except requests.RequestException as exc:
        current_app.logger.warning("TheMealDB request error on %s: %s", endpoint, exc)
        return []
    except ValueError:
        return []


def _parse_measure(raw_measure: str) -> tuple[float, str]:
    clean = (raw_measure or "").strip()
    if not clean:
        return (1.0, "as needed")

    # Match leading number or fraction like "1/2", "1.5", "2"
    m = re.match(r"^(\d+(?:\.\d+)?(?:\s*/\s*\d+)?)\s*(.*)$", clean)
    if m:
        num_str = m.group(1).replace(" ", "")
        rest = m.group(2).strip() or "unit"
        if "/" in num_str:
            parts = num_str.split("/", 1)
            try:
                val = float(parts[0]) / float(parts[1])
                return (round(val, 2), rest)
            except (ValueError, ZeroDivisionError):
                return (1.0, clean)
        try:
            return (float(num_str), rest)
        except ValueError:
            return (1.0, clean)

    return (1.0, clean)


def _infer_dietary(category: str, ingredients: list[str]) -> str:
    cat_low = (category or "").lower()
    joined = " ".join(ingredients).lower()
    if cat_low in ("chicken", "beef", "pork", "lamb", "seafood", "goat"):
        return "non_veg"
    if any(re.search(rf"\b{kw}\b", joined) for kw in NON_VEG_KEYWORDS):
        return "non_veg"
    if any(re.search(rf"\b{kw}\b", joined) for kw in EGG_KEYWORDS):
        return "egg"
    if cat_low in ("vegetarian", "vegan"):
        return "veg"
    return "veg"


def _split_instructions(raw_instructions: str) -> list[dict]:
    text = (raw_instructions or "").replace("\r\n", "\n").strip()
    if not text:
        return []

    # Split by numbered lines or double newlines or single newlines
    lines = [ln.strip() for ln in re.split(r"\n+", text) if ln.strip()]
    cleaned_lines = []
    for ln in lines:
        # Skip standalone "STEP 1" headings if followed by content
        if re.match(r"^(?:STEP\s*\d+|\d+[.)])$", ln, re.IGNORECASE):
            continue
        ln = re.sub(r"^(?:STEP\s*\d+[:.\s-]*|\d+[.)]\s*)", "", ln, flags=re.IGNORECASE).strip()
        if ln:
            cleaned_lines.append(ln)

    if not cleaned_lines:
        cleaned_lines = [text]

    detailed = []
    for idx, step_text in enumerate(cleaned_lines, start=1):
        timer_seconds = None
        timer_label = None
        m_min = re.search(r"(\d+)\s*(?:-\s*\d+\s*)?(minutes?|mins?)\b", step_text, re.IGNORECASE)
        if m_min:
            mins = int(m_min.group(1))
            if 1 <= mins <= 240:
                timer_seconds = mins * 60
                timer_label = f"Step {idx} Timer ({mins}m)"
        detailed.append(
            {
                "step_number": idx,
                "title": f"Step {idx}",
                "instruction": step_text,
                "timer_seconds": timer_seconds,
                "timer_label": timer_label,
            }
        )
    return detailed


def normalize_themealdb_meal(meal: dict) -> dict | None:
    meal_id = str(meal.get("idMeal") or "").strip()
    name = str(meal.get("strMeal") or "").strip()
    instructions = str(meal.get("strInstructions") or "").strip()
    if not meal_id or not name or not instructions:
        return None

    ingredients = []
    detailed_ingredients = []
    for i in range(1, 21):
        ing_name = str(meal.get(f"strIngredient{i}") or "").strip()
        if not ing_name:
            continue
        raw_measure = str(meal.get(f"strMeasure{i}") or "").strip()
        qty, unit = _parse_measure(raw_measure)
        ingredients.append(ing_name)
        detailed_ingredients.append(
            {
                "name": ing_name,
                "quantity": qty,
                "unit": unit,
                "group": "required",
                "in_pantry": False,
                "expiring_soon": False,
                "freshness_due": False,
                "from_staples": False,
            }
        )

    if not ingredients:
        return None

    incomplete_ingredients = any(d["unit"] == "as needed" for d in detailed_ingredients)
    raw_category = str(meal.get("strCategory") or "Miscellaneous").strip()
    area = str(meal.get("strArea") or "International").strip()
    detailed_steps = _split_instructions(instructions)
    dietary_type = _infer_dietary(raw_category, ingredients)

    return {
        "id": f"themealdb-{meal_id}",
        "external_id": meal_id,
        "source": "TheMealDB",
        "source_url": str(meal.get("strSource") or "").strip() or None,
        "youtube_url": str(meal.get("strYoutube") or "").strip() or None,
        "is_ai_generated": False,
        "nutrition_verified": False,
        "incomplete_ingredients": incomplete_ingredients,
        "name": name,
        "description": f"{area} {raw_category.lower()} recipe from TheMealDB.",
        "category": CATEGORY_MAP.get(raw_category, "Dinner"),
        "cuisine": area,
        "prep_time": "Time varies",
        "prep_minutes": None,
        "cook_minutes": None,
        "cook_time": None,
        "total_time": None,
        "difficulty": "Medium",
        "servings": 2,
        "dietary_type": dietary_type,
        "high_protein": False,
        "protein_grams": None,
        "calories": None,
        "carbs_grams": None,
        "fat_grams": None,
        "fiber_grams": None,
        "nutrition_tags": [],
        "image_url": str(meal.get("strMealThumb") or "").strip(),
        "emoji": "🍽️",
        "color": "from-emerald-100 to-teal-100",
        "ingredients": ingredients,
        "detailed_ingredients": detailed_ingredients,
        "steps": [s["instruction"] for s in detailed_steps],
        "detailed_steps": detailed_steps,
        "equipment": [],
        "prep_requirements": [],
        "cooking_tips": [],
        "common_mistakes": [],
        "serving_suggestions": [],
    }


def _upsert_cached_recipe(normalized: dict) -> None:
    ext_id = str(normalized.get("external_id") or normalized["id"])
    expires_at = _now_utc() + _get_cache_ttl()
    existing = CachedRecipe.query.filter_by(
        source="themealdb", external_id=ext_id
    ).first()
    payload = json.dumps(normalized)
    if existing:
        existing.name = normalized["name"]
        existing.category = normalized.get("category")
        existing.cuisine = normalized.get("cuisine")
        existing.dietary_type = normalized.get("dietary_type")
        existing.image_url = normalized.get("image_url")
        existing.source_url = normalized.get("source_url")
        existing.recipe_json = payload
        existing.expires_at = expires_at
    else:
        row = CachedRecipe(
            source="themealdb",
            external_id=ext_id,
            name=normalized["name"],
            category=normalized.get("category"),
            cuisine=normalized.get("cuisine"),
            dietary_type=normalized.get("dietary_type"),
            image_url=normalized.get("image_url"),
            source_url=normalized.get("source_url"),
            recipe_json=payload,
            expires_at=expires_at,
        )
        db.session.add(row)
    db.session.commit()


def lookup_themealdb_by_id(meal_id: str) -> dict | None:
    clean_id = meal_id.replace("themealdb-", "").strip()
    if not clean_id:
        return None

    now = _now_utc()
    cached = CachedRecipe.query.filter_by(
        source="themealdb", external_id=clean_id
    ).first()
    if cached:
        exp = _ensure_aware(cached.expires_at)
        if exp is None or exp > now:
            data = cached.get_recipe_dict()
            if data and data.get("detailed_steps"):
                return data

    meals = _call_themealdb("lookup.php", {"i": clean_id})
    if not meals:
        # Return stale cache if upstream is down
        if cached:
            return cached.get_recipe_dict()
        return None

    normalized = normalize_themealdb_meal(meals[0])
    if not normalized:
        return None
    _upsert_cached_recipe(normalized)
    return normalized


def _hydrate_meals_from_summary_or_full(meals: list[dict], limit: int = 8) -> list[dict]:
    results: list[dict] = []
    seen_ids: set[str] = set()
    for m in meals:
        if len(results) >= limit:
            break
        mid = str(m.get("idMeal") or "").strip()
        if not mid or mid in seen_ids:
            continue
        seen_ids.add(mid)

        # If full instructions are already present (e.g., search.php), normalize & cache directly
        if m.get("strInstructions") and m.get("strIngredient1"):
            norm = normalize_themealdb_meal(m)
            if norm:
                _upsert_cached_recipe(norm)
                results.append(norm)
        else:
            # Summary-only response (e.g., filter.php): fetch full recipe via cache or lookup.php
            full = lookup_themealdb_by_id(mid)
            if full:
                results.append(full)
    return results


def search_themealdb(
    query: str = "",
    ingredient: str = "",
    category: str = "",
    area: str = "",
    limit: int = 8,
) -> list[dict]:
    """
    Search TheMealDB using official v1 endpoints with persistent SQLite caching.
    """
    key_raw = f"q={query.lower().strip()}|i={ingredient.lower().strip()}|c={category.lower().strip()}|a={area.lower().strip()}"
    search_key = "tmdb_" + hashlib.sha256(key_raw.encode("utf-8")).hexdigest()[:40]
    now = _now_utc()

    cached_search = CachedSearch.query.filter_by(search_key=search_key).first()
    if cached_search and _ensure_aware(cached_search.expires_at) > now:
        recipe_ids = cached_search.get_recipe_ids()
        hydrated = []
        for rid in recipe_ids[:limit]:
            full = lookup_themealdb_by_id(rid)
            if full:
                hydrated.append(full)
        if hydrated or recipe_ids == []:
            return hydrated

    raw_meals: list[dict] = []
    if query.strip():
        q = query.strip()
        if len(q) == 1 and q.isalpha():
            raw_meals = _call_themealdb("search.php", {"f": q})
        else:
            raw_meals = _call_themealdb("search.php", {"s": q})
        # If name search returns nothing and query looks like an ingredient, try filter by ingredient
        if not raw_meals and " " not in q:
            raw_meals = _call_themealdb("filter.php", {"i": q})
    elif ingredient.strip():
        raw_meals = _call_themealdb("filter.php", {"i": ingredient.strip()})
    elif area.strip():
        raw_meals = _call_themealdb("filter.php", {"a": area.strip()})
    elif category.strip():
        raw_meals = _call_themealdb("filter.php", {"c": category.strip()})

    hydrated = _hydrate_meals_from_summary_or_full(raw_meals, limit=limit)
    stored_ids = [r["external_id"] for r in hydrated]

    expires_at = now + _get_cache_ttl()
    if cached_search:
        cached_search.recipe_ids_json = json.dumps(stored_ids)
        cached_search.expires_at = expires_at
    else:
        db.session.add(
            CachedSearch(
                search_key=search_key,
                source="themealdb",
                recipe_ids_json=json.dumps(stored_ids),
                expires_at=expires_at,
            )
        )
    db.session.commit()
    return hydrated
