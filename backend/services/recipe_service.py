import json
import requests
from flask import current_app
from models.food_item import FoodItem
from services.expiry_service import compute_expiry_info

STARTER_RECIPES = [
    {
        "id": "veg-sandwich",
        "name": "Grilled Vegetable Sandwich",
        "prep_time": "15 mins",
        "difficulty": "Easy",
        "cuisine": "Everyday",
        "servings": 2,
        "dietary_type": "veg",
        "high_protein": False,
        "protein_grams": 9,
        "emoji": "🥪",
        "color": "from-amber-100 to-emerald-100",
        "ingredients": ["bread", "tomato", "onion", "cucumber", "butter", "cheese", "pepper"],
        "steps": [
            "Slice tomatoes, onions, and cucumbers thinly.",
            "Spread butter or green chutney evenly on bread slices.",
            "Layer the vegetables, sprinkle salt, pepper, and optional grated cheese.",
            "Toast on a tawa or sandwich grill until golden and crisp.",
        ],
    },
    {
        "id": "veg-pulao",
        "name": "Fragrant Vegetable Pulao",
        "prep_time": "25 mins",
        "difficulty": "Easy",
        "cuisine": "Indian",
        "servings": 3,
        "dietary_type": "veg",
        "high_protein": False,
        "protein_grams": 8,
        "emoji": "🍚",
        "color": "from-emerald-100 to-lime-100",
        "ingredients": ["rice", "carrot", "peas", "onion", "tomato", "potato", "oil", "cumin"],
        "steps": [
            "Rinse basmati or regular rice and soak for 15 minutes.",
            "Sauté sliced onions and cumin seeds in oil until translucent.",
            "Add chopped carrots, peas, potatoes, and tomatoes with mild spices.",
            "Add rice and 2x water, cover, and cook until fluffy.",
        ],
    },
    {
        "id": "kanda-poha",
        "name": "Classic Kanda Poha",
        "prep_time": "15 mins",
        "difficulty": "Easy",
        "cuisine": "Indian",
        "servings": 2,
        "dietary_type": "veg",
        "high_protein": False,
        "protein_grams": 7,
        "emoji": "🥣",
        "color": "from-yellow-100 to-amber-100",
        "ingredients": ["poha", "onion", "potato", "peas", "lemon", "mustard seeds", "turmeric", "peanut"],
        "steps": [
            "Rinse flattened rice (poha) gently and drain excess water.",
            "Temper mustard seeds, curry leaves, and peanuts in warm oil.",
            "Sauté finely chopped onions and diced potatoes until tender.",
            "Toss in turmeric, salt, and poha; steam for 2 minutes and finish with fresh lemon juice.",
        ],
    },
    {
        "id": "tomato-rice",
        "name": "Spiced Tomato Rice",
        "prep_time": "20 mins",
        "difficulty": "Easy",
        "cuisine": "South Indian",
        "servings": 2,
        "dietary_type": "veg",
        "high_protein": False,
        "protein_grams": 7,
        "emoji": "🍅",
        "color": "from-rose-100 to-orange-100",
        "ingredients": ["rice", "tomato", "onion", "garlic", "oil", "turmeric", "chili"],
        "steps": [
            "Sauté chopped onions and garlic in oil until fragrant.",
            "Add ripe chopped tomatoes, turmeric, and chili powder; cook until soft.",
            "Fold in cooked rice and mix gently so every grain is coated.",
            "Garnish with fresh coriander and serve warm.",
        ],
    },
    {
        "id": "veg-upma",
        "name": "Savory Vegetable Upma",
        "prep_time": "18 mins",
        "difficulty": "Easy",
        "cuisine": "South Indian",
        "servings": 2,
        "dietary_type": "veg",
        "high_protein": False,
        "protein_grams": 8,
        "emoji": "🥘",
        "color": "from-orange-100 to-yellow-100",
        "ingredients": ["semolina", "rava", "onion", "carrot", "peas", "tomato", "mustard seeds", "oil"],
        "steps": [
            "Dry roast semolina (rava/sooji) until aromatic and set aside.",
            "Temper mustard seeds and sauté chopped onions, carrots, peas, and tomatoes.",
            "Pour in 2.5 cups water and bring to a rolling boil.",
            "Slowly stir in roasted semolina while mixing continuously until soft and fluffy.",
        ],
    },
    {
        "id": "mixed-veg-curry",
        "name": "Homestyle Mixed Vegetable Curry",
        "prep_time": "30 mins",
        "difficulty": "Medium",
        "cuisine": "Indian",
        "servings": 3,
        "dietary_type": "veg",
        "high_protein": False,
        "protein_grams": 9,
        "emoji": "🍲",
        "color": "from-green-100 to-teal-100",
        "ingredients": ["potato", "carrot", "peas", "cauliflower", "tomato", "onion", "garlic", "ginger"],
        "steps": [
            "Prepare an onion-tomato-ginger-garlic masala base in a pan.",
            "Add chopped potatoes, carrots, cauliflower, and peas.",
            "Simmer with turmeric, coriander powder, and garam masala until tender.",
            "Serve hot with roti, chapati, or steamed rice.",
        ],
    },
    {
        "id": "fruit-salad",
        "name": "Honey Mint Fresh Fruit Salad",
        "prep_time": "10 mins",
        "difficulty": "Easy",
        "cuisine": "Healthy",
        "servings": 2,
        "dietary_type": "veg",
        "high_protein": False,
        "protein_grams": 3,
        "emoji": "🍓",
        "color": "from-pink-100 to-rose-100",
        "ingredients": ["apple", "banana", "orange", "grapes", "mango", "lemon", "honey"],
        "steps": [
            "Wash and chop all available fresh fruits into bite-sized cubes.",
            "Drizzle with a teaspoon of honey and a squeeze of fresh lemon juice.",
            "Toss gently with torn mint leaves and chill for 5 minutes before serving.",
        ],
    },
    {
        "id": "masala-khichdi",
        "name": "Comforting Masala Khichdi",
        "prep_time": "25 mins",
        "difficulty": "Easy",
        "cuisine": "Indian",
        "servings": 3,
        "dietary_type": "veg",
        "high_protein": True,
        "protein_grams": 16,
        "emoji": "🍛",
        "color": "from-amber-100 to-yellow-100",
        "ingredients": ["rice", "lentils", "dal", "tomato", "onion", "carrot", "turmeric", "ghee"],
        "steps": [
            "Wash rice and moong dal together and soak for 10 minutes.",
            "Sauté cumin, onions, tomatoes, and chopped vegetables in ghee.",
            "Add rice, dal, turmeric, and 3.5x water; pressure cook for 3 whistles.",
            "Serve warm with yogurt or pickle.",
        ],
    },
    {
        "id": "paneer-wrap",
        "name": "High-Protein Paneer Bhurji Wrap",
        "prep_time": "15 mins",
        "difficulty": "Easy",
        "cuisine": "Indian",
        "servings": 2,
        "dietary_type": "veg",
        "high_protein": True,
        "protein_grams": 24,
        "emoji": "🌯",
        "color": "from-lime-100 to-emerald-100",
        "ingredients": ["paneer", "onion", "tomato", "capsicum", "roti", "bread", "turmeric"],
        "steps": [
            "Sauté chopped onions, capsicum, and tomatoes with turmeric and salt.",
            "Crumble fresh paneer into the pan and cook for 3-4 minutes.",
            "Spoon the warm filling onto a roti or tortilla, roll tightly, and toast lightly.",
        ],
    },
    {
        "id": "banana-oat-smoothie",
        "name": "Creamy Banana Oat Smoothie",
        "prep_time": "5 mins",
        "difficulty": "Easy",
        "cuisine": "Breakfast",
        "servings": 1,
        "dietary_type": "veg",
        "high_protein": True,
        "protein_grams": 15,
        "emoji": "🥤",
        "color": "from-yellow-100 to-lime-100",
        "ingredients": ["banana", "milk", "yogurt", "oats", "honey"],
        "steps": [
            "Slice ripe bananas into a blender.",
            "Add milk (or yogurt), rolled oats, and a drizzle of honey.",
            "Blend until smooth and creamy; serve immediately.",
        ],
    },
    {
        "id": "moong-dal-chilla",
        "name": "Protein-Packed Moong Dal Chilla",
        "prep_time": "20 mins",
        "difficulty": "Easy",
        "cuisine": "Indian",
        "servings": 2,
        "dietary_type": "veg",
        "high_protein": True,
        "protein_grams": 22,
        "emoji": "🥞",
        "color": "from-emerald-100 to-teal-100",
        "ingredients": ["dal", "lentils", "onion", "tomato", "paneer", "ginger", "turmeric"],
        "steps": [
            "Blend soaked moong dal with ginger and green chili into a smooth batter.",
            "Spread a ladle of batter onto a hot greased tawa like a dosa.",
            "Top with finely chopped onions, tomatoes, and crumbled paneer; fold and serve hot.",
        ],
    },
    {
        "id": "soya-masala",
        "name": "Protein Max Soya Chunks Curry",
        "prep_time": "25 mins",
        "difficulty": "Easy",
        "cuisine": "Indian",
        "servings": 2,
        "dietary_type": "veg",
        "high_protein": True,
        "protein_grams": 32,
        "emoji": "💪",
        "color": "from-green-100 to-lime-100",
        "ingredients": ["soya", "onion", "tomato", "garlic", "ginger", "peas", "yogurt", "turmeric"],
        "steps": [
            "Boil soya chunks for 5 minutes, drain, and squeeze out excess water.",
            "Sauté onions, ginger-garlic paste, and tomatoes with spices until oil separates.",
            "Stir in yogurt, green peas, and soya chunks; simmer for 8 minutes.",
        ],
    },
    {
        "id": "egg-bhurji",
        "name": "Street-Style Masala Egg Bhurji",
        "prep_time": "12 mins",
        "difficulty": "Easy",
        "cuisine": "Indian",
        "servings": 2,
        "dietary_type": "egg",
        "high_protein": True,
        "protein_grams": 21,
        "emoji": "🍳",
        "color": "from-amber-100 to-orange-100",
        "ingredients": ["egg", "onion", "tomato", "butter", "bread", "turmeric", "chili"],
        "steps": [
            "Heat butter in a pan and sauté finely chopped onions until translucent.",
            "Add chopped tomatoes, turmeric, and chili powder; cook until soft.",
            "Crack in 4 eggs, scramble gently on medium heat until softly set, and serve with toasted bread.",
        ],
    },
    {
        "id": "egg-fried-rice",
        "name": "Quick High-Protein Egg Fried Rice",
        "prep_time": "15 mins",
        "difficulty": "Easy",
        "cuisine": "Asian-Indian",
        "servings": 2,
        "dietary_type": "egg",
        "high_protein": True,
        "protein_grams": 19,
        "emoji": "🍚",
        "color": "from-yellow-100 to-emerald-100",
        "ingredients": ["egg", "rice", "onion", "carrot", "peas", "garlic", "oil", "pepper"],
        "steps": [
            "Scramble 3 beaten eggs in a hot wok or pan and set aside.",
            "Stir-fry minced garlic, onions, diced carrots, and peas on high heat for 2 minutes.",
            "Toss in cooked rice, soy sauce or salt, black pepper, and scrambled eggs; stir-fry 2 minutes.",
        ],
    },
    {
        "id": "chicken-curry",
        "name": "Homestyle Indian Chicken Curry",
        "prep_time": "35 mins",
        "difficulty": "Medium",
        "cuisine": "Indian",
        "servings": 3,
        "dietary_type": "non_veg",
        "high_protein": True,
        "protein_grams": 34,
        "emoji": "🍗",
        "color": "from-orange-100 to-rose-100",
        "ingredients": ["chicken", "onion", "tomato", "garlic", "ginger", "yogurt", "turmeric", "oil"],
        "steps": [
            "Marinate chicken pieces with yogurt, turmeric, and salt for 15 minutes.",
            "Sauté sliced onions in oil until golden brown, then add ginger-garlic paste and tomatoes.",
            "Add marinated chicken and spices; cover and simmer 20 minutes until tender.",
        ],
    },
    {
        "id": "chicken-rice-bowl",
        "name": "Protein Max Garlic Chicken Rice Bowl",
        "prep_time": "25 mins",
        "difficulty": "Easy",
        "cuisine": "Healthy",
        "servings": 2,
        "dietary_type": "non_veg",
        "high_protein": True,
        "protein_grams": 38,
        "emoji": "🥗",
        "color": "from-emerald-100 to-sky-100",
        "ingredients": ["chicken", "rice", "garlic", "onion", "capsicum", "lemon", "pepper", "oil"],
        "steps": [
            "Dice chicken breast and sear in olive or cooking oil with minced garlic, salt, and pepper.",
            "Toss in sliced capsicum and onions for 3 minutes until crisp-tender.",
            "Serve over steamed rice with a squeeze of fresh lemon juice.",
        ],
    },
    {
        "id": "curd-rice",
        "name": "Cooling Tempered Curd Rice",
        "prep_time": "10 mins",
        "difficulty": "Easy",
        "cuisine": "South Indian",
        "servings": 2,
        "dietary_type": "veg",
        "high_protein": False,
        "protein_grams": 8,
        "emoji": "🥛",
        "color": "from-sky-100 to-emerald-100",
        "ingredients": ["rice", "yogurt", "curd", "cucumber", "mustard seeds", "carrot"],
        "steps": [
            "Mash cooked rice lightly and mix with fresh yogurt/curd and salt.",
            "Fold in grated carrot and finely chopped cucumber.",
            "Top with a quick tempering of mustard seeds and curry leaves.",
        ],
    },
]


def _normalize_token(text: str) -> str:
    t = text.lower().strip()
    if t.endswith("es") and len(t) > 4:
        t = t[:-2]
    elif t.endswith("s") and len(t) > 3:
        t = t[:-1]
    return t


def _matches_ingredient(ingredient: str, item_name: str) -> bool:
    ing = _normalize_token(ingredient)
    item = _normalize_token(item_name)
    return ing in item or item in ing


def _get_active_pantry(user_id: int):
    items = (
        FoodItem.query.filter_by(user_id=user_id)
        .filter(FoodItem.consumed_at.is_(None))
        .all()
    )
    active_items = []
    for item in items:
        info = compute_expiry_info(item.expiry_date)
        if info["expiry_status"] != "expired":
            active_items.append((item, info))
    return active_items


def recommend_recipes(
    user_id: int,
    dietary: str = "all",
    protein_max: bool = False,
    mode: str = "pantry",
) -> list[dict]:
    active_items = _get_active_pantry(user_id)

    results = []
    for recipe in STARTER_RECIPES:
        if dietary != "all" and recipe["dietary_type"] != dietary:
            continue
        if protein_max and not recipe["high_protein"]:
            continue

        matched = []
        expiring_matched = []
        missing = []

        for ing in recipe["ingredients"]:
            found_match = None
            is_expiring = False
            for item, info in active_items:
                if _matches_ingredient(ing, item.name):
                    found_match = item.name
                    if info["expiry_status"] == "expiring_soon":
                        is_expiring = True
                        break
            if found_match:
                matched.append(ing)
                if is_expiring:
                    expiring_matched.append(ing)
            else:
                missing.append(ing)

        total_ings = len(recipe["ingredients"])
        match_score = round((len(matched) / total_ings) * 100) if total_ings else 0

        if mode == "buy_extra":
            # Show recipes where user can cook something great by buying a few extra items
            if len(missing) == 0 and len(active_items) > 0:
                continue

        results.append(
            {
                **recipe,
                "matched_ingredients": matched,
                "expiring_ingredients": expiring_matched,
                "missing_ingredients": missing,
                "missing_count": len(missing),
                "match_score": match_score,
                "expiring_count": len(expiring_matched),
            }
        )

    if mode == "buy_extra":
        results.sort(
            key=lambda r: (r["expiring_count"], r["match_score"], -r["missing_count"]),
            reverse=True,
        )
    else:
        results.sort(
            key=lambda r: (r["expiring_count"], r["match_score"]),
            reverse=True,
        )
    return results


def ask_recipe_assistant(
    user_id: int,
    query: str,
    dietary: str = "all",
    protein_max: bool = False,
) -> dict:
    """
    Generate an authentic, step-by-step recipe based on user's request, dietary preference,
    and current pantry inventory (using Gemini when configured, or smart built-in fallback).
    """
    clean_query = (query or "").strip()
    if not clean_query:
        raise ValueError("Please enter what you would like to cook.")

    active_items = _get_active_pantry(user_id)
    pantry_names = [item.name for item, _ in active_items]
    expiring_names = [
        item.name for item, info in active_items if info["expiry_status"] == "expiring_soon"
    ]

    api_key = current_app.config.get("GEMINI_API_KEY", "")
    if api_key:
        diet_label = (
            "vegetarian (no meat, no fish, no eggs)"
            if dietary == "veg"
            else "eggetarian (eggs allowed, no meat/fish)"
            if dietary == "egg"
            else "non-vegetarian"
            if dietary == "non_veg"
            else "any dietary type"
        )
        protein_note = "Make it high-protein (20g+ protein per serving)." if protein_max else ""
        prompt = (
            f"You are a helpful home-cooking chef. The user wants to cook: '{clean_query}'. "
            f"Dietary preference: {diet_label}. {protein_note} "
            f"Ingredients currently in user's pantry: {', '.join(pantry_names) or 'none listed'}. "
            f"Ingredients expiring soon (prioritize if relevant): {', '.join(expiring_names) or 'none'}. "
            "Return ONLY valid JSON with keys: name (string), prep_time (string), difficulty ('Easy'|'Medium'), "
            "cuisine (string), servings (number), dietary_type ('veg'|'egg'|'non_veg'), high_protein (boolean), "
            "protein_grams (number), ingredients (array of strings), matched_ingredients (array of strings from pantry), "
            "missing_ingredients (array of strings to buy extra), steps (array of clear numbered cooking instructions)."
        )
        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"gemini-2.5-flash:generateContent?key={api_key}"
        )
        try:
            resp = requests.post(
                url,
                json={
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {"responseMimeType": "application/json"},
                },
                timeout=15,
            )
            if resp.status_code == 200:
                raw = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
                parsed = json.loads(raw)
                return {
                    "id": "ai-custom",
                    "emoji": "👨‍🍳",
                    "color": "from-emerald-100 to-amber-100",
                    "source": "AI Chef",
                    "expiring_ingredients": [
                        i for i in (parsed.get("matched_ingredients") or [])
                        if any(_matches_ingredient(i, e) for e in expiring_names)
                    ],
                    "match_score": 100,
                    "expiring_count": 0,
                    **parsed,
                }
        except Exception:
            pass

    # Built-in authentic recipe matcher fallback
    candidates = recommend_recipes(user_id, dietary=dietary, protein_max=protein_max, mode="pantry")
    if not candidates:
        candidates = recommend_recipes(user_id, dietary="all", protein_max=False, mode="pantry")

    q_words = [w for w in clean_query.lower().split() if len(w) > 2]
    best = candidates[0]
    best_hits = -1
    for rec in candidates:
        haystack = f"{rec['name']} {rec['cuisine']} {' '.join(rec['ingredients'])}".lower()
        hits = sum(1 for w in q_words if w in haystack)
        if hits > best_hits:
            best_hits = hits
            best = rec

    return {
        **best,
        "source": "FoodLoop Kitchen Guide",
    }
