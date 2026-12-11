from datetime import datetime, timedelta, timezone
import difflib
import hashlib
import json
import re
import requests
from flask import current_app
from models import db
from models.food_item import FoodItem
from models.recipe_cache import CachedRecipe, SavedRecipe, UserPantryStaple
from services.ai_quota_service import (
    QuotaExceededError,
    check_and_consume_quota,
    is_gemini_configured,
    record_upstream_quota_error,
)
from services.expiry_service import compute_expiry_info
from services.themealdb_service import lookup_themealdb_by_id, search_themealdb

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
        "ingredients": ["bread", "tomato", "onion", "cucumber", "butter", "salt", "black pepper", "cheese"],
        "optional_ingredients": ["cheese"],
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
        "ingredients": ["rice", "carrot", "peas", "onion", "tomato", "potato", "cooking oil", "cumin seeds", "garam masala", "salt"],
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
        "ingredients": ["poha", "onion", "potato", "peas", "cooking oil", "mustard seeds", "curry leaves", "turmeric powder", "peanut", "salt", "lemon"],
        "optional_ingredients": ["peanut", "lemon"],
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
        "ingredients": ["rice", "tomato", "onion", "garlic", "cooking oil", "mustard seeds", "curry leaves", "turmeric powder", "red chilli powder", "salt"],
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
        "ingredients": ["semolina", "onion", "carrot", "peas", "tomato", "cooking oil", "mustard seeds", "curry leaves", "ginger", "salt"],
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
        "ingredients": ["potato", "carrot", "peas", "cauliflower", "tomato", "onion", "garlic", "ginger", "cooking oil", "cumin seeds", "turmeric powder", "red chilli powder", "coriander powder", "garam masala", "salt"],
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
        "optional_ingredients": ["honey"],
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
        "ingredients": ["rice", "lentils", "tomato", "onion", "carrot", "ghee", "cumin seeds", "turmeric powder", "ginger", "salt"],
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
        "ingredients": ["paneer", "onion", "tomato", "capsicum", "roti", "cooking oil", "cumin seeds", "turmeric powder", "red chilli powder", "garam masala", "salt"],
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
        "ingredients": ["banana", "milk", "oats", "yogurt", "honey"],
        "optional_ingredients": ["yogurt", "honey"],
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
        "ingredients": ["lentils", "onion", "tomato", "paneer", "ginger", "cooking oil", "cumin seeds", "turmeric powder", "red chilli powder", "salt"],
        "optional_ingredients": ["paneer"],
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
        "ingredients": ["soya", "onion", "tomato", "garlic", "ginger", "peas", "yogurt", "cooking oil", "cumin seeds", "turmeric powder", "red chilli powder", "coriander powder", "garam masala", "salt"],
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
        "ingredients": ["egg", "onion", "tomato", "butter", "bread", "turmeric powder", "red chilli powder", "coriander powder", "salt"],
        "optional_ingredients": ["bread"],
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
        "ingredients": ["egg", "rice", "onion", "carrot", "peas", "garlic", "cooking oil", "black pepper", "salt"],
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
        "ingredients": ["chicken", "onion", "tomato", "garlic", "ginger", "yogurt", "cooking oil", "cumin seeds", "turmeric powder", "red chilli powder", "coriander powder", "garam masala", "salt"],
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
        "ingredients": ["chicken", "rice", "garlic", "onion", "capsicum", "lemon", "black pepper", "cooking oil", "salt"],
        "steps": [
            "Dice chicken breast and sear in olive or cooking oil with minced garlic, salt, and pepper.",
            "Toss in sliced capsicum and onions for 3 minutes until crisp-tender.",
            "Serve over steamed rice with a squeeze of fresh lemon juice.",
        ],
    },
    {
        "id": "paneer-tikka",
        "name": "Tandoori Paneer Tikka",
        "prep_time": "25 mins",
        "difficulty": "Easy",
        "cuisine": "Indian",
        "servings": 2,
        "dietary_type": "veg",
        "high_protein": True,
        "protein_grams": 26,
        "emoji": "🍢",
        "color": "from-orange-100 to-amber-100",
        "ingredients": ["paneer", "yogurt", "capsicum", "onion", "ginger", "garlic", "cooking oil", "turmeric powder", "red chilli powder", "coriander powder", "garam masala", "salt", "lemon"],
        "optional_ingredients": ["lemon"],
        "steps": [
            "Whisk thick yogurt/curd with ginger-garlic paste, turmeric, red chili powder, garam masala, and salt.",
            "Cut paneer, onions, and capsicum into 1-inch cubes and coat gently in the spiced yogurt marinade for 15 minutes.",
            "Pan-sear or grill on a hot greased tawa for 2–3 minutes per side until lightly charred and golden.",
            "Squeeze fresh lemon juice on top and serve hot with green chutney.",
        ],
    },
    {
        "id": "paneer-butter-masala",
        "name": "Creamy Paneer Butter Masala",
        "prep_time": "30 mins",
        "difficulty": "Medium",
        "cuisine": "Indian",
        "servings": 3,
        "dietary_type": "veg",
        "high_protein": True,
        "protein_grams": 22,
        "emoji": "🍛",
        "color": "from-amber-100 to-rose-100",
        "ingredients": ["paneer", "tomato", "onion", "butter", "garlic", "ginger", "turmeric powder", "red chilli powder", "coriander powder", "garam masala", "salt"],
        "steps": [
            "Sauté onions, tomatoes, ginger, and garlic in a little butter until soft, then blend into a smooth puree.",
            "Simmer the puree in a pan with turmeric, chili powder, and salt for 6–8 minutes.",
            "Add cubed paneer and a splash of water or cream; simmer gently for 4 minutes.",
            "Serve warm with roti, naan, or jeera rice.",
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
        "ingredients": ["rice", "yogurt", "cucumber", "carrot", "cooking oil", "mustard seeds", "curry leaves", "salt"],
        "optional_ingredients": ["carrot"],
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
        info = compute_expiry_info(
            item.expiry_date,
            freshness_reminder_date=item.freshness_reminder_date,
            has_printed_expiry=item.has_printed_expiry,
        )
        if info["expiry_status"] != "expired":
            active_items.append((item, info))
    return active_items


def _get_user_staples(user_id: int) -> list[str]:
    rows = UserPantryStaple.query.filter_by(user_id=user_id, is_available=True).all()
    return [r.name for r in rows]


def _matches_staple(ingredient: str, user_staples: list[str]) -> bool:
    for st in user_staples:
        if _matches_ingredient(ingredient, st):
            return True
    return False


TYPO_ALIASES = {
    "panner": "paneer",
    "paner": "paneer",
    "chiken": "chicken",
    "chickn": "chicken",
    "biriyani": "biryani",
    "sandwitch": "sandwich",
    "tamato": "tomato",
    "potatoe": "potato",
    "tika": "tikka",
    "masla": "masala",
    "curd": "yogurt",
}


def _normalize_query_typos(text: str) -> str:
    words = re.findall(r"[a-z0-9]+", (text or "").lower())
    return " ".join(TYPO_ALIASES.get(w, w) for w in words)


def _fuzzy_query_score(query: str, recipe: dict) -> float:
    norm_q = _normalize_query_typos(query)
    if not norm_q:
        return 0.0
    name_low = recipe["name"].lower()
    if norm_q in name_low:
        return 1.0
    q_words = norm_q.split()
    haystack_words = re.findall(
        r"[a-z0-9]+",
        f"{recipe['name']} {recipe['cuisine']} {' '.join(recipe['ingredients'])}".lower(),
    )
    score = 0.0
    for qw in q_words:
        if qw in haystack_words:
            score += 1.0
        else:
            best_word_sim = max(
                (difflib.SequenceMatcher(None, qw, hw).ratio() for hw in haystack_words),
                default=0.0,
            )
            if best_word_sim >= 0.72:
                score += best_word_sim
    return score / max(len(q_words), 1)


RECIPE_IMAGES = {
    "veg-sandwich": "https://upload.wikimedia.org/wikipedia/commons/8/89/Grilled_cheese_sandwich.jpg",
    "veg-pulao": "https://upload.wikimedia.org/wikipedia/commons/e/e0/Indian_Veg_Pulao.jpg",
    "kanda-poha": "https://upload.wikimedia.org/wikipedia/commons/8/80/Poha.jpg",
    "tomato-rice": "https://upload.wikimedia.org/wikipedia/commons/9/91/Tomato_Rice.jpg",
    "veg-upma": "https://upload.wikimedia.org/wikipedia/commons/1/16/Upma.jpg",
    "mixed-veg-curry": "https://upload.wikimedia.org/wikipedia/commons/b/b3/Mixed_vegetable_curry_2.jpg",
    "fruit-salad": "https://upload.wikimedia.org/wikipedia/commons/1/11/Fruit_salad.jpg",
    "masala-khichdi": "https://upload.wikimedia.org/wikipedia/commons/6/63/Dall_Khichdi.jpg",
    "paneer-wrap": "https://upload.wikimedia.org/wikipedia/commons/b/b6/Paneer_dish_Indian_cuisine.jpg",
    "banana-oat-smoothie": "https://upload.wikimedia.org/wikipedia/commons/9/92/Banana-smoothie.jpg",
    "moong-dal-chilla": "https://upload.wikimedia.org/wikipedia/commons/5/5d/Besan_chilla.jpg",
    "soya-masala": "https://upload.wikimedia.org/wikipedia/commons/f/f3/Soya_Bean.jpg",
    "egg-bhurji": "https://upload.wikimedia.org/wikipedia/commons/4/47/Egg-bhurji.jpg",
    "egg-fried-rice": "https://upload.wikimedia.org/wikipedia/commons/8/8e/Egg_Fried_rice.jpg",
    "chicken-curry": "https://upload.wikimedia.org/wikipedia/commons/d/d2/Chicken_Curry.JPG",
    "chicken-rice-bowl": "https://upload.wikimedia.org/wikipedia/commons/7/71/Hainanese_Chicken_Rice.jpg",
    "paneer-tikka": "https://upload.wikimedia.org/wikipedia/commons/c/c2/Paneer_Tikka_Masala.jpg",
    "paneer-butter-masala": "https://upload.wikimedia.org/wikipedia/commons/2/22/Paneer_butter_masala.jpg",
    "curd-rice": "https://upload.wikimedia.org/wikipedia/commons/f/f3/South_Indian_Curd_Rice.jpg",
}

RECIPE_META = {
    "veg-sandwich": {
        "category": "Breakfast", "cook_minutes": 8, "calories": 310, "carbs_grams": 38, "fat_grams": 12, "fiber_grams": 5,
        "desc": "Crispy toasted vegetable sandwich layered with fresh tomatoes, onions, cucumber, and melted cheese.",
        "equipment": ["Tawa or sandwich grill", "Cutting board & knife", "Butter knife"],
        "prep_requirements": ["Slice tomatoes, onions, and cucumbers into thin, even rounds so the sandwich grills flat.", "Bring butter to room temperature for easy spreading without tearing the bread."],
        "cooking_tips": ["Pat tomato slices lightly with a kitchen towel so the bread stays crisp instead of turning soggy."],
        "common_mistakes": ["Using high heat burns the bread crust before the cheese inside melts—keep the tawa on medium-low."],
        "serving_suggestions": ["Cut diagonally and serve hot with green mint-coriander chutney or tomato ketchup."],
        "detailed_steps": [
            {"title": "Prep & Slice Vegetables", "instruction": "Wash and thinly slice the tomatoes, onions, and cucumbers into 3mm rounds. Grate the cheese into a small bowl so it melts evenly."},
            {"title": "Butter & Layer the Bread", "instruction": "Spread a thin, even layer of softened butter on one side of each bread slice. Place 2 slices butter-side down on a board, layer cucumber, tomato, onion, a pinch of salt, black pepper, and grated cheese, then close with the remaining slices butter-side up."},
            {"title": "Toast on Medium-Low Heat", "instruction": "Heat a tawa or skillet over medium-low heat for 1 minute. Place the sandwich on the pan, press gently with a spatula, and toast for 3 minutes until deep golden brown. Flip carefully and toast the second side for 2-3 minutes until crisp and the cheese is melted."},
        ],
    },
    "veg-pulao": {
        "category": "Lunch", "cook_minutes": 18, "calories": 380, "carbs_grams": 62, "fat_grams": 10, "fiber_grams": 6,
        "desc": "Aromatic one-pot basmati rice cooked with garden vegetables and whole cumin spices.",
        "equipment": ["Heavy-bottomed pot with tight lid", "Measuring cup", "Spatula"],
        "prep_requirements": ["Rinse basmati rice 2-3 times until the water runs mostly clear, then soak for 15 minutes and drain.", "Dice carrots and potatoes into uniform 1/2-inch cubes so they cook at the same pace."],
        "cooking_tips": ["Measure water carefully (2 cups water per 1 cup soaked rice) for fluffy, non-sticky grains."],
        "common_mistakes": ["Stirring too vigorously after adding water breaks the delicate soaked rice grains."],
        "serving_suggestions": ["Let the pot rest covered for 5 minutes after turning off the heat, fluff gently with a fork, and serve with cool cucumber raita."],
        "detailed_steps": [
            {"title": "Rinse & Soak Rice", "instruction": "Wash 1 cup rice gently in cool water 2-3 times to remove excess surface starch. Soak in fresh water for 15 minutes, then drain completely."},
            {"title": "Temper Cumin & Sauté Onions", "instruction": "Heat 2 tbsp oil in a heavy pot over medium heat. Add 1 tsp cumin seeds and let them sizzle for 20 seconds until fragrant. Add sliced onions and sauté for 4-5 minutes, stirring occasionally, until translucent and light golden at the edges."},
            {"title": "Sauté Vegetables & Spices", "instruction": "Add diced carrots, peas, potatoes, and chopped tomatoes along with salt and mild spices. Cook on medium heat for 3 minutes until the tomatoes soften slightly."},
            {"title": "Simmer Covered Until Fluffy", "instruction": "Gently fold in the drained rice for 30 seconds, pour in 2 cups water, and bring to a gentle boil. Cover with a tight lid, reduce heat to the lowest setting, and simmer for 12 minutes until all water is absorbed and rice is tender."},
        ],
    },
    "kanda-poha": {
        "category": "Breakfast", "cook_minutes": 10, "calories": 270, "carbs_grams": 44, "fat_grams": 7, "fiber_grams": 4,
        "desc": "Light and fluffy flattened rice tempered with mustard seeds, onions, peanuts, and fresh lemon.",
        "equipment": ["Wide kadhai or frying pan", "Fine mesh strainer"],
        "prep_requirements": ["Use thick or medium poha (flattened rice)—thin poha turns mushy when rinsed.", "Finely chop onions and dice potatoes into small 1/4-inch cubes so they cook quickly."],
        "cooking_tips": ["Always drain poha immediately in a colander after rinsing for 5-10 seconds; never leave it soaking in water."],
        "common_mistakes": ["Over-soaking poha or cooking uncovered too long dries it out."],
        "serving_suggestions": ["Top with fresh coriander, crunchy sev, and an extra squeeze of lemon juice just before eating."],
        "detailed_steps": [
            {"title": "Rinse & Drain Poha", "instruction": "Place 1.5 cups poha in a strainer and rinse under running water for 10 seconds while tossing gently. Leave it in the strainer for 5 minutes so the flakes soften evenly without getting soggy."},
            {"title": "Temper Mustard Seeds & Peanuts", "instruction": "Heat 1.5 tbsp oil in a wide pan over medium heat. Add raw peanuts and fry for 2 minutes until crunchy and golden, then add 1/2 tsp mustard seeds and let them pop."},
            {"title": "Cook Onions & Potatoes", "instruction": "Add finely chopped onions and small diced potatoes with a pinch of salt. Sauté on medium heat for 4-5 minutes until onions turn translucent and potatoes are fork-tender."},
            {"title": "Fold Poha & Steam", "instruction": "Lower the heat, add 1/2 tsp turmeric and the drained poha, and toss gently so every flake turns bright yellow. Cover and steam on low heat for 2 minutes, then turn off heat and squeeze fresh lemon juice over top."},
        ],
    },
    "tomato-rice": {
        "category": "Lunch", "cook_minutes": 12, "calories": 340, "carbs_grams": 58, "fat_grams": 8, "fiber_grams": 4,
        "desc": "Tangy South Indian spiced tomato rice—great for using up ripe tomatoes quickly.",
        "equipment": ["Deep skillet or kadhai", "Spatula"],
        "prep_requirements": ["Use cooked and cooled rice (or day-old rice) so grains stay separate when tossed.", "Finely chop ripe tomatoes so they break down into a rich masala quickly."],
        "cooking_tips": ["Cook the tomato mixture until moisture evaporates and oil glistens on the sides—this prevents soggy rice."],
        "common_mistakes": ["Adding cold rice before the tomato puree thickens makes the dish clumpy."],
        "serving_suggestions": ["Serve warm with roasted papad or plain yogurt."],
        "detailed_steps": [
            {"title": "Sauté Onions & Garlic", "instruction": "Heat 2 tbsp oil in a pan over medium heat. Add chopped onions and minced garlic and sauté for 3-4 minutes until the onions soften and turn light golden."},
            {"title": "Cook Down Tomatoes", "instruction": "Add chopped ripe tomatoes, 1/2 tsp turmeric, chili powder, and salt. Cook on medium heat for 5-6 minutes, mashing lightly with your spatula until the tomatoes turn jammy and thickened."},
            {"title": "Toss With Cooked Rice", "instruction": "Reduce heat to low, add cooked cooled rice, and fold gently from the bottom up for 2 minutes until every grain is evenly coated in the spiced tomato masala."},
        ],
    },
    "veg-upma": {
        "category": "Breakfast", "cook_minutes": 12, "calories": 290, "carbs_grams": 46, "fat_grams": 8, "fiber_grams": 5,
        "desc": "Warm, savory roasted semolina cooked with colorful chopped vegetables.",
        "equipment": ["Heavy skillet or kadhai", "Whisk or wooden spoon"],
        "prep_requirements": ["Finely chop carrots, onions, and tomatoes so they soften evenly.", "Boil 2.5 cups water in a kettle or separate pot to speed up cooking."],
        "cooking_tips": ["Stir continuously with one hand while pouring roasted rava in a thin stream with the other to prevent lumps."],
        "common_mistakes": ["Skipping the dry-roasting step makes upma pasty instead of light and grainy."],
        "serving_suggestions": ["Serve hot with coconut chutney or a drizzle of ghee."],
        "detailed_steps": [
            {"title": "Dry-Roast Semolina (Rava)", "instruction": "Place 1 cup semolina in a dry pan over medium-low heat. Stir continuously for 3-4 minutes until aromatic and crisp to the touch (do not let it brown). Transfer to a plate."},
            {"title": "Temper & Sauté Vegetables", "instruction": "In the same pan, heat 2 tbsp oil on medium heat. Pop 1/2 tsp mustard seeds, then sauté onions, carrots, peas, and tomatoes for 4 minutes until tender."},
            {"title": "Boil Water & Whisk in Rava", "instruction": "Pour 2.5 cups hot water and salt into the pan and bring to a rolling boil. Lower heat to low, slowly pour in the roasted rava while stirring briskly so no lumps form, then cover and steam for 2 minutes."},
        ],
    },
    "mixed-veg-curry": {
        "category": "Dinner", "cook_minutes": 20, "calories": 260, "carbs_grams": 32, "fat_grams": 11, "fiber_grams": 7,
        "desc": "Comforting homestyle vegetable curry simmered in a rich onion-tomato masala.",
        "equipment": ["Deep kadhai or Dutch oven with lid", "Knife & cutting board"],
        "prep_requirements": ["Cut potatoes, carrots, and cauliflower florets into bite-sized pieces of similar size.", "Grate or finely mince ginger and garlic."],
        "cooking_tips": ["Cook the onion-tomato base until the raw smell disappears before adding water—this builds restaurant-style depth."],
        "common_mistakes": ["Adding too much water early dilutes the curry; add 1/2 cup at a time while simmering."],
        "serving_suggestions": ["Finish with fresh coriander leaves and serve with warm chapati, roti, or steamed rice."],
        "detailed_steps": [
            {"title": "Build the Onion-Tomato Masala", "instruction": "Heat 2 tbsp oil in a kadhai over medium heat. Sauté chopped onions for 5 minutes until golden brown. Add ginger and garlic and stir 1 minute, then add tomatoes, turmeric, and salt and cook for 5 minutes until soft and pulpy."},
            {"title": "Coat & Sauté Vegetables", "instruction": "Add diced potatoes, carrots, cauliflower florets, and peas. Toss well over medium heat for 3 minutes so the vegetables absorb the spiced masala."},
            {"title": "Simmer Covered Until Tender", "instruction": "Add 1 cup warm water and garam masala, stir, cover with a lid, and simmer on medium-low heat for 12 minutes until potatoes and carrots pierce easily with a fork."},
        ],
    },
    "fruit-salad": {
        "category": "Desserts", "cook_minutes": 0, "calories": 140, "carbs_grams": 34, "fat_grams": 1, "fiber_grams": 5,
        "desc": "Refreshing chilled fruit bowl drizzled with honey, lemon juice, and fresh mint.",
        "equipment": ["Mixing bowl", "Sharp fruit knife"],
        "prep_requirements": ["Wash all fruits thoroughly and pat dry.", "Chill the serving bowl in the fridge for 10 minutes if desired."],
        "cooking_tips": ["Add fresh lemon juice immediately after slicing apples and bananas to prevent browning."],
        "common_mistakes": ["Dressing the salad hours ahead makes soft fruits release excess water—toss right before serving."],
        "serving_suggestions": ["Serve chilled topped with torn mint leaves or a spoonful of Greek yogurt."],
        "detailed_steps": [
            {"title": "Dice Fresh Fruits", "instruction": "Peel and chop apples, bananas, oranges, mango, and grapes into uniform bite-sized cubes and place them in a large mixing bowl."},
            {"title": "Whisk Honey-Lemon Dressing", "instruction": "In a small cup, stir together 1 tbsp honey and 1 tbsp fresh lemon juice until smooth."},
            {"title": "Toss & Chill", "instruction": "Drizzle the dressing over the fruit, fold gently with a spoon so soft fruits don't bruise, and chill for 5 minutes before serving."},
        ],
    },
    "masala-khichdi": {
        "category": "Dinner", "cook_minutes": 15, "calories": 360, "carbs_grams": 54, "fat_grams": 9, "fiber_grams": 8,
        "desc": "Wholesome one-pot rice and lentil comfort meal packed with gentle spices and veggies.",
        "equipment": ["Pressure cooker or deep heavy pot", "Measuring cup"],
        "prep_requirements": ["Rinse rice and moong dal together 2-3 times and soak for 10 minutes.", "Chop onions, tomatoes, and carrots into small cubes."],
        "cooking_tips": ["Use a 3.5:1 water-to-(rice+dal) ratio for a creamy, spoonable khichdi texture."],
        "common_mistakes": ["Skipping the ghee tempering diminishes the comforting aroma of khichdi."],
        "serving_suggestions": ["Serve piping hot with an extra teaspoon of ghee, plain curd, and mango pickle."],
        "detailed_steps": [
            {"title": "Rinse & Soak Rice and Dal", "instruction": "Combine 1/2 cup rice and 1/2 cup moong dal, rinse until water clears, and soak for 10 minutes while prepping vegetables."},
            {"title": "Temper Ghee & Sauté Masala", "instruction": "Heat 1 tbsp ghee in a pressure cooker on medium heat. Add cumin seeds, chopped onions, tomatoes, and carrots; sauté for 3-4 minutes until onions soften."},
            {"title": "Pressure Cook Until Creamy", "instruction": "Add drained rice and dal, 1/2 tsp turmeric, salt, and 3.5 cups water. Lock the lid and pressure cook on medium heat for 3 whistles (about 10 minutes). Let pressure release naturally before opening."},
        ],
    },
    "paneer-wrap": {
        "category": "Lunch", "cook_minutes": 8, "calories": 420, "carbs_grams": 36, "fat_grams": 18, "fiber_grams": 5,
        "desc": "Protein-rich spiced paneer bhurji rolled into a warm toasted wrap.",
        "equipment": ["Non-stick skillet", "Tawa for warming roti/wrap"],
        "prep_requirements": ["Crumble paneer into small, bite-sized curds with your fingers.", "Finely dice onions, tomatoes, and capsicum."],
        "cooking_tips": ["Don't overcook crumbled paneer—3 to 4 minutes keeps it soft and juicy."],
        "common_mistakes": ["Overstuffing the wrap makes it split while rolling; leave 1 inch free at the edges."],
        "serving_suggestions": ["Wrap the bottom half in foil or parchment paper for a mess-free handheld lunch."],
        "detailed_steps": [
            {"title": "Sauté Veggies & Spices", "instruction": "Heat 1 tbsp oil in a skillet over medium heat. Add finely chopped onions, capsicum, and tomatoes with 1/2 tsp turmeric and salt. Cook for 3 minutes until softened."},
            {"title": "Cook Crumbled Paneer", "instruction": "Add crumbled paneer and toss well on medium-low heat for 3-4 minutes until warmed through and coated in spices. Turn off heat."},
            {"title": "Assemble & Toast Wrap", "instruction": "Warm a roti or tortilla on a tawa for 30 seconds. Spoon the paneer filling down the center, roll tightly, and toast seam-side down for 1 minute until golden and sealed."},
        ],
    },
    "banana-oat-smoothie": {
        "category": "Breakfast", "cook_minutes": 0, "calories": 290, "carbs_grams": 42, "fat_grams": 6, "fiber_grams": 6,
        "desc": "Creamy 5-minute breakfast smoothie with ripe bananas, oats, milk, and honey.",
        "equipment": ["High-speed blender", "Tall serving glass"],
        "prep_requirements": ["Peel and slice ripe (spotted) bananas for natural sweetness.", "Use chilled milk or yogurt for a refreshing texture."],
        "cooking_tips": ["Blend the rolled oats with milk for 15 seconds first if you prefer an ultra-smooth, silky drink."],
        "common_mistakes": ["Using unripe green bananas makes the smoothie chalky and less sweet."],
        "serving_suggestions": ["Pour into a tall glass and sprinkle a pinch of cinnamon or chia seeds on top."],
        "detailed_steps": [
            {"title": "Load the Blender", "instruction": "Add sliced ripe bananas, 250ml chilled milk (or yogurt), 1/2 cup rolled oats, and 1 tbsp honey into your blender jar."},
            {"title": "Blend Until Velvety", "instruction": "Blend on high speed for 45-60 seconds until the oats are completely pulverized and the smoothie looks creamy and frothy. Pour and serve immediately."},
        ],
    },
    "moong-dal-chilla": {
        "category": "Breakfast", "cook_minutes": 10, "calories": 320, "carbs_grams": 34, "fat_grams": 9, "fiber_grams": 7,
        "desc": "Savory high-protein lentil crepes stuffed with onions, tomatoes, and paneer.",
        "equipment": ["Blender", "Non-stick tawa or crepe pan", "Flat ladle"],
        "prep_requirements": ["Soak yellow moong dal in water for at least 2 hours (or 45 mins in warm water) and drain.", "Finely chop onions and tomatoes, and crumble paneer for the filling."],
        "cooking_tips": ["Ensure the tawa is medium-hot (not smoking) so the batter spreads cleanly in circles without sticking."],
        "common_mistakes": ["Making the batter too thick prevents crisp edges; aim for a pourable dosa-like consistency."],
        "serving_suggestions": ["Serve hot off the tawa with mint chutney or tamarind chutney."],
        "detailed_steps": [
            {"title": "Grind Smooth Batter", "instruction": "Blend drained soaked moong dal with ginger, salt, and 1/4 cup water until smooth and pourable. Adjust water a tablespoon at a time if needed."},
            {"title": "Spread & Crisp on Tawa", "instruction": "Heat a lightly greased non-stick tawa on medium heat. Pour a ladle of batter in the center and gently spiral outward into a thin 7-inch circle. Drizzle a few drops of oil around the edges and cook 2 minutes until golden underneath."},
            {"title": "Fill, Fold & Serve", "instruction": "Scatter chopped onions, tomatoes, and crumbled paneer on one half, cook 1 minute more, fold in half with a spatula, and serve hot."},
        ],
    },
    "soya-masala": {
        "category": "Dinner", "cook_minutes": 15, "calories": 350, "carbs_grams": 28, "fat_grams": 9, "fiber_grams": 9,
        "desc": "Protein-max soya chunks simmered in a flavorful spiced yogurt and tomato gravy.",
        "equipment": ["Saucepan for boiling", "Deep skillet or kadhai"],
        "prep_requirements": ["Boil soya chunks in salted water for 5 minutes until plump, rinse in cold water, and squeeze dry firmly.", "Whisk yogurt/curd smooth before adding so it doesn't curdle."],
        "cooking_tips": ["Squeezing out all plain boiling water lets the spongy soya chunks soak up the spiced gravy."],
        "common_mistakes": ["Adding cold yogurt over high heat causes splitting—always turn heat to low when stirring in yogurt."],
        "serving_suggestions": ["Pairs wonderfully with whole-wheat roti or jeera rice."],
        "detailed_steps": [
            {"title": "Boil & Squeeze Soya Chunks", "instruction": "Bring 3 cups salted water to a boil, add 1 cup soya chunks, and boil for 5 minutes until doubled in size. Drain, cool under tap water, and squeeze tightly with your palms."},
            {"title": "Cook Onion-Tomato Masala", "instruction": "Heat 1.5 tbsp oil in a kadhai on medium heat. Sauté onions for 5 minutes until golden, add ginger-garlic and tomatoes with turmeric, and cook 5 minutes until thick and glossy."},
            {"title": "Simmer Soya & Yogurt Gravy", "instruction": "Lower heat to low, stir in whisked yogurt continuously for 1 minute, then add green peas, squeezed soya chunks, and 1/2 cup water. Cover and simmer 8 minutes so the soya absorbs all the flavors."},
        ],
    },
    "egg-bhurji": {
        "category": "Breakfast", "cook_minutes": 8, "calories": 310, "carbs_grams": 18, "fat_grams": 17, "fiber_grams": 2,
        "desc": "Spiced Indian scrambled eggs with onions, tomatoes, and buttered toast.",
        "equipment": ["Non-stick frying pan", "Silicone spatula"],
        "prep_requirements": ["Finely dice onions and tomatoes.", "Crack eggs into a bowl and whisk lightly with a pinch of salt before cooking."],
        "cooking_tips": ["Pull the pan off the heat when the eggs still look slightly glossy—residual heat finishes cooking them softly."],
        "common_mistakes": ["Cooking eggs on high heat makes them rubbery and dry."],
        "serving_suggestions": ["Serve immediately with warm buttered pav or toasted bread slices."],
        "detailed_steps": [
            {"title": "Sauté Onions & Tomatoes", "instruction": "Melt 1 tbsp butter in a frying pan over medium heat. Add finely chopped onions and sauté 3 minutes until translucent. Add tomatoes, turmeric, and chili powder; cook 2 minutes until soft."},
            {"title": "Scramble Gently on Medium-Low", "instruction": "Reduce heat to medium-low, pour in the whisked eggs, and stir slowly in gentle sweeps for 2-3 minutes until softly curds form and eggs are just set. Serve with toasted bread."},
        ],
    },
    "egg-fried-rice": {
        "category": "Dinner", "cook_minutes": 10, "calories": 410, "carbs_grams": 52, "fat_grams": 13, "fiber_grams": 4,
        "desc": "Quick high-protein wok-tossed rice with scrambled eggs and crisp vegetables.",
        "equipment": ["Wide wok or large frying pan", "Bowl for whisking eggs"],
        "prep_requirements": ["Use chilled, cooked rice (freshly cooked rice should be spread on a plate to cool for 10 mins).", "Finely dice carrots and onions and keep all ingredients within arm's reach before turning on the stove."],
        "cooking_tips": ["High heat and fast tossing give fried rice its signature smoky wok aroma without steaming the rice."],
        "common_mistakes": ["Overcrowding a small pan makes the rice steam instead of fry."],
        "serving_suggestions": ["Garnish with sliced spring onions and serve hot."],
        "detailed_steps": [
            {"title": "Scramble Eggs & Set Aside", "instruction": "Heat 1 tbsp oil in a wide wok over medium-high heat. Pour in 3 beaten eggs, scramble quickly for 60 seconds into soft ribbons, and transfer to a plate."},
            {"title": "Stir-Fry Garlic & Veggies", "instruction": "Add 1 tbsp oil to the hot wok. Stir-fry minced garlic, onions, diced carrots, and peas on high heat for 2 minutes until crisp-tender."},
            {"title": "Toss Rice & Eggs on High Heat", "instruction": "Add cooled cooked rice, salt, and black pepper. Toss briskly for 2 minutes until rice grains dance in the pan, then fold the scrambled eggs back in and serve hot."},
        ],
    },
    "chicken-curry": {
        "category": "Dinner", "cook_minutes": 25, "calories": 440, "carbs_grams": 14, "fat_grams": 20, "fiber_grams": 3,
        "desc": "Classic slow-simmered homestyle Indian chicken curry with rich aromatics.",
        "equipment": ["Deep heavy-bottomed pot or kadhai with lid", "Mixing bowl"],
        "prep_requirements": ["Cut chicken into even 1.5-inch pieces and marinate with yogurt, turmeric, and salt for 15 minutes.", "Thinly slice onions and chop tomatoes."],
        "cooking_tips": ["Browning the onions well (6-8 minutes) gives the curry a deep amber color and rich sweetness."],
        "common_mistakes": ["Boiling rapidly after adding chicken toughens the meat—keep it at a gentle simmer."],
        "serving_suggestions": ["Serve hot with steamed basmati rice or flaky parathas."],
        "detailed_steps": [
            {"title": "Marinate the Chicken", "instruction": "Toss 300g chicken pieces in a bowl with 2 tbsp yogurt, 1/2 tsp turmeric, and salt. Let rest 15 minutes while prepping the masala."},
            {"title": "Brown Onions & Tomatoes", "instruction": "Heat 2 tbsp oil in a heavy pot over medium heat. Fry sliced onions for 6-7 minutes, stirring often, until deep golden brown. Add ginger-garlic paste for 1 minute, then add chopped tomatoes and cook 5 minutes until jammy."},
            {"title": "Simmer Until Tender", "instruction": "Add marinated chicken and stir on medium-high heat for 3 minutes until seared on the outside. Pour in 3/4 cup warm water, cover tightly, and simmer on low heat for 18 minutes until chicken is juicy and cooked through."},
        ],
    },
    "chicken-rice-bowl": {
        "category": "Lunch", "cook_minutes": 15, "calories": 460, "carbs_grams": 46, "fat_grams": 12, "fiber_grams": 4,
        "desc": "High-protein garlic-seared chicken served over steamed rice with crisp peppers.",
        "equipment": ["Wide skillet", "Serving bowls"],
        "prep_requirements": ["Dice boneless chicken breast into 1-inch cubes and pat dry with paper towels so it sears instead of steaming.", "Slice capsicum and onions into strips."],
        "cooking_tips": ["Let chicken sear undisturbed for 2 minutes on one side before flipping to lock in juices and build golden crust."],
        "common_mistakes": ["Moving the chicken constantly prevents browning."],
        "serving_suggestions": ["Assemble over warm steamed rice and finish with a fresh squeeze of lemon juice."],
        "detailed_steps": [
            {"title": "Sear Garlic Chicken", "instruction": "Heat 1.5 tbsp oil in a wide skillet over medium-high heat. Add diced chicken, minced garlic, salt, and black pepper. Sear for 5-6 minutes, flipping once halfway, until golden outside and cooked through."},
            {"title": "Toss Crisp Peppers & Onions", "instruction": "Push chicken to one side, add sliced capsicum and onions, and stir-fry for 3 minutes until bright and crisp-tender."},
            {"title": "Build the Bowl", "instruction": "Spoon warm steamed rice into bowls, top with the garlic chicken and peppers, and squeeze fresh lemon juice over top."},
        ],
    },
    "paneer-tikka": {
        "category": "Snacks", "cook_minutes": 12, "calories": 370, "carbs_grams": 16, "fat_grams": 21, "fiber_grams": 3,
        "desc": "Charred spiced yogurt-marinated paneer, onions, and capsicum cubes.",
        "equipment": ["Cast-iron tawa or non-stick grill pan", "Mixing bowl"],
        "prep_requirements": ["Use thick hung curd/Greek yogurt so the marinade clings to the paneer cubes.", "Cut paneer, onions, and capsicum into uniform 1-inch squares."],
        "cooking_tips": ["Don't overcrowd the pan—leave space between cubes so they sear with smoky char marks instead of steaming."],
        "common_mistakes": ["Using watery yogurt makes the marinade slide off on the pan."],
        "serving_suggestions": ["Sprinkle chaat masala and lemon juice on top and serve hot with mint-coriander chutney."],
        "detailed_steps": [
            {"title": "Whisk Spiced Yogurt Marinade", "instruction": "In a large bowl, whisk thick yogurt with ginger-garlic paste, 1/2 tsp turmeric, red chili powder, garam masala, 1 tsp oil, and salt until smooth."},
            {"title": "Marinate Paneer & Veggies", "instruction": "Gently fold in 1-inch cubes of paneer, onions, and capsicum so every piece is coated without breaking the paneer. Rest for 15 minutes."},
            {"title": "Sear Until Charred & Golden", "instruction": "Brush a hot tawa or grill pan with oil over medium-high heat. Place paneer and veggies in a single layer and sear 2-3 minutes per side until lightly charred edges appear. Finish with fresh lemon juice."},
        ],
    },
    "paneer-butter-masala": {
        "category": "Dinner", "cook_minutes": 18, "calories": 430, "carbs_grams": 20, "fat_grams": 28, "fiber_grams": 4,
        "desc": "Velvety tomato-butter gravy simmered with soft cubes of fresh paneer.",
        "equipment": ["Skillet", "Blender or immersion blender"],
        "prep_requirements": ["Soak paneer cubes in warm salted water for 10 minutes so they stay pillowy soft.", "Roughly chop tomatoes and onions for blending."],
        "cooking_tips": ["Cool the sautéed onion-tomato mixture slightly before blending so hot steam doesn't pop the blender lid."],
        "common_mistakes": ["Boiling paneer vigorously makes it chewy—simmer gently for just 3-4 minutes at the end."],
        "serving_suggestions": ["Swirl in a touch of butter or cream and serve with garlic naan or jeera rice."],
        "detailed_steps": [
            {"title": "Sauté & Blend Makhani Base", "instruction": "Melt 1 tbsp butter in a pan over medium heat. Sauté onions, tomatoes, ginger, and garlic for 6 minutes until soft and pulpy. Cool slightly and blend into a silky smooth puree."},
            {"title": "Simmer Spiced Puree", "instruction": "Return the puree to the pan over medium-low heat with turmeric, chili powder, and salt. Simmer 6-8 minutes, stirring occasionally, until rich and glossy."},
            {"title": "Fold in Soft Paneer", "instruction": "Add drained paneer cubes and 1/4 cup warm water. Simmer gently on low heat for 4 minutes so the paneer absorbs the buttery gravy without turning chewy."},
        ],
    },
    "curd-rice": {
        "category": "Lunch", "cook_minutes": 3, "calories": 280, "carbs_grams": 44, "fat_grams": 7, "fiber_grams": 3,
        "desc": "Cooling South Indian yogurt rice with crunchy cucumber and mustard seed tempering.",
        "equipment": ["Mixing bowl", "Small tadka (tempering) pan"],
        "prep_requirements": ["Ensure cooked rice is completely cooled to room temperature—hot rice curdles yogurt.", "Grate carrot and finely dice cucumber."],
        "cooking_tips": ["Add a splash of milk (2 tbsp) if packing curd rice for later so it stays creamy instead of turning sour."],
        "common_mistakes": ["Mixing yogurt into steaming-hot rice separates the whey."],
        "serving_suggestions": ["Serve chilled or at room temperature with mango pickle or roasted papad."],
        "detailed_steps": [
            {"title": "Mash Cooled Rice & Yogurt", "instruction": "Place cooled cooked rice in a bowl and mash lightly with the back of a spoon. Fold in fresh yogurt/curd and salt until smooth and creamy."},
            {"title": "Add Crunchy Veggies", "instruction": "Stir in grated carrot and finely diced cucumber for fresh crunch."},
            {"title": "Add Hot Tadka Tempering", "instruction": "Heat 1 tsp oil in a small tadka pan on medium heat, pop 1/2 tsp mustard seeds for 15 seconds, and pour immediately over the curd rice. Mix gently and serve."},
        ],
    },
}

STAPLE_INGREDIENT_KEYS = {
    "salt",
    "oil",
    "cooking oil",
    "ghee",
    "butter",
    "turmeric",
    "turmeric powder",
    "chili",
    "red chilli powder",
    "coriander powder",
    "cumin",
    "cumin seeds",
    "mustard seeds",
    "garam masala",
    "pepper",
    "black pepper",
    "curry leaves",
}

INGREDIENT_DEFAULTS = {
    "bread": (4, "slices"), "tomato": (2, "pcs"), "onion": (1, "pcs"), "cucumber": (1, "pcs"),
    "butter": (1, "tbsp"), "cheese": (50, "g"), "pepper": (0.5, "tsp"), "black pepper": (0.5, "tsp"),
    "rice": (1, "cup"), "salt": (1, "to taste"), "cooking oil": (2, "tbsp"),
    "carrot": (1, "pcs"), "peas": (0.5, "cup"), "potato": (2, "pcs"), "oil": (2, "tbsp"),
    "cumin": (1, "tsp"), "cumin seeds": (1, "tsp"), "poha": (1.5, "cup"), "lemon": (0.5, "pcs"),
    "mustard seeds": (0.5, "tsp"), "turmeric": (0.5, "tsp"), "turmeric powder": (0.5, "tsp"),
    "peanut": (2, "tbsp"), "garlic": (4, "cloves"), "chili": (1, "tsp"), "red chilli powder": (1, "tsp"),
    "coriander powder": (1, "tsp"), "garam masala": (0.5, "tsp"), "curry leaves": (8, "leaves"),
    "semolina": (1, "cup"), "rava": (1, "cup"), "cauliflower": (1, "cup"), "ginger": (1, "tbsp"),
    "apple": (1, "pcs"), "banana": (2, "pcs"), "orange": (1, "pcs"), "grapes": (1, "cup"),
    "mango": (1, "pcs"), "honey": (1, "tbsp"), "lentils": (0.5, "cup"), "dal": (0.5, "cup"),
    "ghee": (1, "tbsp"), "paneer": (200, "g"), "capsicum": (1, "pcs"), "roti": (2, "pcs"),
    "milk": (250, "ml"), "yogurt": (150, "g"), "curd": (150, "g"), "oats": (0.5, "cup"),
    "soya": (1, "cup"), "egg": (3, "pcs"), "chicken": (300, "g"),
}


def _build_detailed_steps(steps: list[str], rich_steps: list[dict] | None = None) -> list[dict]:
    detailed = []
    source = rich_steps if rich_steps else [{"title": f"Step {i + 1}", "instruction": t} for i, t in enumerate(steps)]
    for idx, item in enumerate(source, start=1):
        text = item["instruction"]
        title = item.get("title") or f"Step {idx}"
        timer_seconds = None
        timer_label = None
        m_min = re.search(r"(\d+)\s*(?:-\s*\d+\s*)?(minutes?|mins?)\b", text, re.IGNORECASE)
        if m_min:
            mins = int(m_min.group(1))
            timer_seconds = mins * 60
            timer_label = f"{title} ({mins}m)"
        detailed.append(
            {
                "step_number": idx,
                "title": title,
                "instruction": text,
                "timer_seconds": timer_seconds,
                "timer_label": timer_label,
            }
        )
    return detailed


def _enrich_recipe(
    recipe: dict, active_items: list, user_staples: list[str] | None = None
) -> dict:
    staples_list = user_staples or []
    optional_set = {x.lower() for x in (recipe.get("optional_ingredients") or [])}
    matched = []
    expiring_matched = []
    freshness_due_matched = []
    staple_matched = []
    missing = []
    matched_inventory_items = []
    seen_inv_ids = set()

    for ing in recipe["ingredients"]:
        found_match = None
        is_expiring = False
        is_freshness_due = False
        for item, info in active_items:
            if _matches_ingredient(ing, item.name):
                found_match = item.name
                if item.id not in seen_inv_ids:
                    seen_inv_ids.add(item.id)
                    matched_inventory_items.append(
                        {
                            "id": item.id,
                            "name": item.name,
                            "quantity": item.quantity,
                            "unit": item.unit,
                            "expiry_status": info["expiry_status"],
                            "expiry_label": info["expiry_label"],
                            "ingredient_key": ing,
                        }
                    )
                if info["expiry_status"] == "expiring_soon":
                    is_expiring = True
                elif info.get("freshness_due"):
                    is_freshness_due = True

        from_staple = False
        if not found_match and _matches_staple(ing, staples_list):
            found_match = ing
            from_staple = True
            staple_matched.append(ing)

        if found_match:
            matched.append(ing)
            if is_expiring:
                expiring_matched.append(ing)
            if is_freshness_due:
                freshness_due_matched.append(ing)
        else:
            if ing.lower() not in optional_set:
                missing.append(ing)

    required_count = len([i for i in recipe["ingredients"] if i.lower() not in optional_set])
    matched_required = len([i for i in matched if i.lower() not in optional_set])
    match_score = round((matched_required / required_count) * 100) if required_count else 0

    meta = RECIPE_META.get(recipe["id"], {})
    prep_mins = int(re.search(r"\d+", recipe["prep_time"]).group(0)) if re.search(r"\d+", recipe["prep_time"]) else 15
    cook_mins = meta.get("cook_minutes", 10)
    total_mins = prep_mins + cook_mins
    calories = meta.get("calories", 320)
    carbs_grams = meta.get("carbs_grams", 35)
    fat_grams = meta.get("fat_grams", 10)
    fiber_grams = meta.get("fiber_grams", 4)
    protein_grams = recipe.get("protein_grams", 10)

    nutrition_tags = []
    if recipe.get("high_protein") or protein_grams >= 18:
        nutrition_tags.append("high_protein")
    if calories <= 320:
        nutrition_tags.append("low_calorie")
    if fiber_grams >= 6:
        nutrition_tags.append("high_fiber")
    if carbs_grams <= 25:
        nutrition_tags.append("low_carb")

    detailed_ingredients = []
    for ing in recipe["ingredients"]:
        qty, unit = INGREDIENT_DEFAULTS.get(ing.lower(), (1, "pcs"))
        if ing.lower() in optional_set:
            group = "optional"
        elif ing.lower() in STAPLE_INGREDIENT_KEYS:
            group = "staple"
        else:
            group = "required"
        detailed_ingredients.append(
            {
                "name": ing,
                "quantity": qty,
                "unit": unit,
                "group": group,
                "in_pantry": ing in matched,
                "expiring_soon": ing in expiring_matched,
                "freshness_due": ing in freshness_due_matched,
                "from_staples": ing in staple_matched,
            }
        )

    rich_steps = meta.get("detailed_steps")
    detailed_steps = _build_detailed_steps(recipe["steps"], rich_steps=rich_steps)

    return {
        **recipe,
        "source": "FoodLoop Kitchen",
        "is_ai_generated": False,
        "nutrition_verified": True,
        "image_url": RECIPE_IMAGES.get(recipe["id"], ""),
        "description": meta.get("desc", f"Delicious {recipe['name']} made with fresh ingredients."),
        "category": meta.get("category", "Dinner"),
        "prep_minutes": prep_mins,
        "cook_minutes": cook_mins,
        "cook_time": f"{cook_mins} mins" if cook_mins > 0 else "No cook",
        "total_time": f"{total_mins} mins",
        "calories": calories,
        "carbs_grams": carbs_grams,
        "fat_grams": fat_grams,
        "fiber_grams": fiber_grams,
        "nutrition_tags": nutrition_tags,
        "equipment": meta.get("equipment", []),
        "prep_requirements": meta.get("prep_requirements", []),
        "cooking_tips": meta.get("cooking_tips", []),
        "common_mistakes": meta.get("common_mistakes", []),
        "serving_suggestions": meta.get("serving_suggestions", []),
        "detailed_ingredients": detailed_ingredients,
        "detailed_steps": detailed_steps,
        "matched_ingredients": matched,
        "matched_inventory_items": matched_inventory_items,
        "expiring_ingredients": expiring_matched,
        "freshness_due_ingredients": freshness_due_matched,
        "freshness_due_count": len(freshness_due_matched),
        "missing_ingredients": missing,
        "missing_count": len(missing),
        "match_score": match_score,
        "expiring_count": len(expiring_matched),
    }


def _enrich_external_recipe(
    recipe: dict, active_items: list, user_staples: list[str] | None = None
) -> dict:
    """Enrich a normalized TheMealDB or AI-generated recipe with user's FoodLoop pantry."""
    staples_list = user_staples or []
    matched = []
    expiring_matched = []
    freshness_due_matched = []
    staple_matched = []
    missing = []
    matched_inventory_items = []
    seen_inv_ids = set()

    for ing in recipe.get("ingredients", []):
        found_match = None
        is_expiring = False
        is_freshness_due = False
        for item, info in active_items:
            if _matches_ingredient(ing, item.name):
                found_match = item.name
                if item.id not in seen_inv_ids:
                    seen_inv_ids.add(item.id)
                    matched_inventory_items.append(
                        {
                            "id": item.id,
                            "name": item.name,
                            "quantity": item.quantity,
                            "unit": item.unit,
                            "expiry_status": info["expiry_status"],
                            "expiry_label": info["expiry_label"],
                            "ingredient_key": ing,
                        }
                    )
                if info["expiry_status"] == "expiring_soon":
                    is_expiring = True
                elif info.get("freshness_due"):
                    is_freshness_due = True

        if not found_match and _matches_staple(ing, staples_list):
            found_match = ing
            staple_matched.append(ing)

        if found_match:
            matched.append(ing)
            if is_expiring:
                expiring_matched.append(ing)
            if is_freshness_due:
                freshness_due_matched.append(ing)
        else:
            missing.append(ing)

    total_ings = len(recipe.get("ingredients", []))
    match_score = round((len(matched) / total_ings) * 100) if total_ings else 0

    updated_detailed = []
    for di in recipe.get("detailed_ingredients", []):
        name = di.get("name", "")
        grp = di.get("group") or (
            "staple" if name.lower() in STAPLE_INGREDIENT_KEYS else "required"
        )
        updated_detailed.append(
            {
                **di,
                "group": grp,
                "in_pantry": name in matched,
                "expiring_soon": name in expiring_matched,
                "freshness_due": name in freshness_due_matched,
                "from_staples": name in staple_matched,
            }
        )

    return {
        **recipe,
        "detailed_ingredients": updated_detailed,
        "matched_ingredients": matched,
        "matched_inventory_items": matched_inventory_items,
        "expiring_ingredients": expiring_matched,
        "freshness_due_ingredients": freshness_due_matched,
        "freshness_due_count": len(freshness_due_matched),
        "missing_ingredients": missing,
        "missing_count": len(missing),
        "match_score": match_score,
        "expiring_count": len(expiring_matched),
    }


def get_recipe_by_id(user_id: int, recipe_id: str) -> dict:
    active_items = _get_active_pantry(user_id)
    user_staples = _get_user_staples(user_id)
    for recipe in STARTER_RECIPES:
        if recipe["id"] == recipe_id:
            return _enrich_recipe(recipe, active_items, user_staples=user_staples)

    # Check CachedRecipe (TheMealDB or AI-generated)
    cached = CachedRecipe.query.filter(
        (CachedRecipe.external_id == recipe_id)
        | (CachedRecipe.external_id == recipe_id.replace("themealdb-", ""))
    ).first()
    if cached:
        data = cached.get_recipe_dict()
        if data and data.get("detailed_steps"):
            return _enrich_external_recipe(data, active_items, user_staples=user_staples)

    # Check user's saved recipes snapshot
    saved = SavedRecipe.query.filter_by(user_id=user_id, recipe_id=recipe_id).first()
    if saved and saved.recipe_snapshot:
        snap = saved.to_dict().get("recipe_snapshot")
        if snap:
            return _enrich_external_recipe(snap, active_items, user_staples=user_staples)

    # Fetch from TheMealDB lookup endpoint if external ID
    if recipe_id.startswith("themealdb-"):
        ext = lookup_themealdb_by_id(recipe_id)
        if ext:
            return _enrich_external_recipe(ext, active_items, user_staples=user_staples)

    raise LookupError("Recipe not found.")


SEARCH_STOPWORDS = {
    "what", "can", "i", "cook", "make", "with", "using", "something", "food",
    "meal", "meals", "dish", "dishes", "recipe", "recipes", "under", "less",
    "than", "within", "below", "up", "to", "minute", "minutes", "min", "mins",
    "for", "and", "or", "a", "an", "the", "show", "me", "find", "in", "of",
    "quick", "fast", "good", "healthy", "high", "low", "rich", "style",
}


def _parse_natural_query(query: str) -> dict:
    norm = _normalize_query_typos(query)
    parsed = {
        "max_minutes": None,
        "category": None,
        "dietary": None,
        "nutrition": [],
        "difficulty": None,
        "keywords": [],
    }
    if not norm:
        return parsed

    m_time = re.search(r"(?:under|less than|within|below|up to)\s*(\d+)\s*(?:min|mins|minute|minutes)?", norm)
    if m_time:
        parsed["max_minutes"] = int(m_time.group(1))
    elif "quick" in norm or "fast" in norm:
        parsed["max_minutes"] = 15

    if "breakfast" in norm:
        parsed["category"] = "Breakfast"
    elif "lunch" in norm:
        parsed["category"] = "Lunch"
    elif "dinner" in norm:
        parsed["category"] = "Dinner"
    elif "snack" in norm:
        parsed["category"] = "Snacks"
    elif "dessert" in norm or "sweet" in norm:
        parsed["category"] = "Desserts"

    if "non veg" in norm or "nonveg" in norm or "chicken" in norm or "meat" in norm:
        if "non" in norm or "meat" in norm:
            parsed["dietary"] = "non_veg"
    elif "vegetarian" in norm or "veg" in norm or "meatless" in norm:
        parsed["dietary"] = "veg"
    elif "eggetarian" in norm:
        parsed["dietary"] = "egg"

    if "protein" in norm:
        parsed["nutrition"].append("high_protein")
    if "low calorie" in norm or "low cal" in norm or "light" in norm or "diet" in norm:
        parsed["nutrition"].append("low_calorie")
    if "fiber" in norm or "fibre" in norm:
        parsed["nutrition"].append("high_fiber")
    if "low carb" in norm or "keto" in norm:
        parsed["nutrition"].append("low_carb")

    if "easy" in norm or "beginner" in norm or "simple" in norm:
        parsed["difficulty"] = "Easy"
    elif "medium" in norm:
        parsed["difficulty"] = "Medium"
    elif "hard" in norm:
        parsed["difficulty"] = "Hard"

    # Extract remaining meaningful ingredient/dish words
    ignore = set(SEARCH_STOPWORDS)
    for w in ("breakfast", "lunch", "dinner", "snack", "snacks", "dessert", "desserts",
              "vegetarian", "veg", "non", "eggetarian", "protein", "calorie", "calories",
              "cal", "light", "diet", "fiber", "fibre", "carb", "carbs", "keto",
              "easy", "beginner", "simple", "medium", "hard"):
        ignore.add(w)
    if parsed["max_minutes"] is not None:
        ignore.add(str(parsed["max_minutes"]))

    raw_words = norm.split()
    parsed["keywords"] = [w for w in raw_words if w not in ignore and not w.isdigit()]
    return parsed


def _score_keywords(keywords: list[str], recipe: dict) -> float:
    if not keywords:
        return 1.0
    haystack_words = re.findall(
        r"[a-z0-9]+",
        f"{recipe['name']} {recipe['cuisine']} {' '.join(recipe['ingredients'])}".lower(),
    )
    matched_count = 0.0
    for kw in keywords:
        norm_kw = _normalize_token(kw)
        if any(norm_kw in hw or hw in norm_kw for hw in haystack_words):
            matched_count += 1.0
        else:
            best = max(
                (difflib.SequenceMatcher(None, norm_kw, hw).ratio() for hw in haystack_words),
                default=0.0,
            )
            if best >= 0.72:
                matched_count += best
    return matched_count / len(keywords)


def recommend_recipes_with_meta(
    user_id: int,
    dietary: str = "all",
    protein_max: bool = False,
    mode: str = "pantry",
    search: str = "",
    category: str = "All",
    categories: list[str] | None = None,
    cuisine: str = "All",
    difficulty: str = "All",
    difficulties: list[str] | None = None,
    nutrition: list[str] | None = None,
    max_prep_minutes: int | None = None,
) -> dict:
    active_items = _get_active_pantry(user_id)
    user_staples = _get_user_staples(user_id)
    parsed_q = _parse_natural_query(search)

    effective_categories = [c.lower() for c in (categories or []) if c and c.lower() != "all"]
    if not effective_categories and category and category.lower() != "all":
        effective_categories = [category.lower()]
    if not effective_categories and parsed_q["category"]:
        effective_categories = [parsed_q["category"].lower()]

    effective_dietary = dietary if dietary != "all" else (parsed_q["dietary"] or "all")

    effective_nutrition = set(n.lower() for n in (nutrition or []) if n)
    if protein_max:
        effective_nutrition.add("high_protein")
    for n in parsed_q["nutrition"]:
        effective_nutrition.add(n)

    effective_difficulties = [d.lower() for d in (difficulties or []) if d and d.lower() != "all"]
    if not effective_difficulties and difficulty and difficulty.lower() != "all":
        effective_difficulties = [difficulty.lower()]
    if not effective_difficulties and parsed_q["difficulty"]:
        effective_difficulties = [parsed_q["difficulty"].lower()]

    effective_max_prep = max_prep_minutes
    if parsed_q["max_minutes"] is not None:
        effective_max_prep = (
            min(effective_max_prep, parsed_q["max_minutes"])
            if effective_max_prep is not None
            else parsed_q["max_minutes"]
        )

    results = []
    fallback_candidates = []

    for recipe in STARTER_RECIPES:
        enriched = _enrich_recipe(recipe, active_items, user_staples=user_staples)
        fallback_candidates.append(enriched)

        if effective_dietary != "all" and recipe["dietary_type"] != effective_dietary:
            continue
        if effective_difficulties and recipe["difficulty"].lower() not in effective_difficulties:
            continue
        if cuisine != "All" and recipe["cuisine"].lower() != cuisine.lower():
            continue
        if effective_categories and enriched["category"].lower() not in effective_categories:
            continue
        if effective_max_prep is not None and enriched["prep_minutes"] > effective_max_prep:
            continue
        if effective_nutrition and not effective_nutrition.issubset(set(enriched["nutrition_tags"])):
            continue

        if mode == "exact_pantry" and enriched["missing_count"] > 0:
            continue
        if mode == "pantry" and len(active_items) > 0 and len(enriched["matched_ingredients"]) == 0 and not search.strip():
            continue
        if mode == "buy_extra" and enriched["missing_count"] == 0 and len(active_items) > 0:
            continue

        kw_score = _score_keywords(parsed_q["keywords"], recipe) if parsed_q["keywords"] else 1.0
        if parsed_q["keywords"] and kw_score < 0.45:
            continue

        enriched["_q_score"] = kw_score
        results.append(enriched)

    if search.strip():
        results.sort(
            key=lambda r: (
                r["_q_score"],
                r["expiring_count"],
                r.get("freshness_due_count", 0),
                r["match_score"],
            ),
            reverse=True,
        )
    elif mode == "buy_extra":
        results.sort(
            key=lambda r: (
                r["expiring_count"],
                r.get("freshness_due_count", 0),
                r["match_score"],
                -r["missing_count"],
            ),
            reverse=True,
        )
    else:
        results.sort(
            key=lambda r: (
                r["expiring_count"],
                r.get("freshness_due_count", 0),
                r["match_score"],
            ),
            reverse=True,
        )

    for r in results:
        r.pop("_q_score", None)

    sources_used = ["FoodLoop Kitchen"] if results else []
    limited_results_note = None

    # PRIORITY 2 — THEMEALDB API (only when local results are empty for a search or external cuisine)
    should_query_themealdb = (
        len(results) == 0
        and (bool(search.strip()) or cuisine != "All")
        and not effective_nutrition
    )
    if should_query_themealdb:
        ext_query = " ".join(parsed_q["keywords"]) if parsed_q["keywords"] else search.strip()
        tmdb_raw: list[dict] = []
        if ext_query:
            tmdb_raw = search_themealdb(query=ext_query, limit=9)
            # If full phrase returned nothing and multiple keywords exist, try ingredient filter on first keyword
            if not tmdb_raw and len(parsed_q["keywords"]) >= 1:
                tmdb_raw = search_themealdb(ingredient=parsed_q["keywords"][0], limit=9)
        elif cuisine != "All":
            tmdb_raw = search_themealdb(area=cuisine, limit=9)

        seen_ext_ids = {r["id"] for r in results}
        for ext in tmdb_raw:
            if ext["id"] in seen_ext_ids:
                continue
            if effective_dietary != "all" and ext.get("dietary_type") != effective_dietary:
                continue
            if effective_categories and (ext.get("category") or "").lower() not in effective_categories:
                continue
            if effective_difficulties and (ext.get("difficulty") or "").lower() not in effective_difficulties:
                continue
            enriched_ext = _enrich_external_recipe(ext, active_items, user_staples=user_staples)
            if mode == "exact_pantry" and enriched_ext["missing_count"] > 0:
                continue
            if mode == "buy_extra" and enriched_ext["missing_count"] == 0 and len(active_items) > 0:
                continue
            seen_ext_ids.add(ext["id"])
            results.append(enriched_ext)

        if any(r.get("source") == "TheMealDB" for r in results):
            sources_used.append("TheMealDB")
            if 0 < len(results) < 3:
                limited_results_note = (
                    f"Showing {len(results)} matching recipe(s) from TheMealDB. "
                    "Try a broader search or use our AI Chef if you want a custom recipe."
                )

    closest_alternatives = []
    if not results:
        fallback_candidates.sort(
            key=lambda r: (
                1 if effective_dietary == "all" or r["dietary_type"] == effective_dietary else 0,
                r["match_score"],
            ),
            reverse=True,
        )
        closest_alternatives = fallback_candidates[:3]
        if effective_nutrition and search.strip():
            limited_results_note = (
                "No recipes with verified nutritional data matched all filters. "
                "External databases like TheMealDB do not provide verified nutrition values."
            )

    return {
        "recipes": results,
        "closest_alternatives": closest_alternatives,
        "query_interpretation": parsed_q if search.strip() else None,
        "sources_used": sources_used,
        "limited_results_note": limited_results_note,
        "ai_fallback_available": is_gemini_configured(),
    }


def recommend_recipes(
    user_id: int,
    dietary: str = "all",
    protein_max: bool = False,
    mode: str = "pantry",
    search: str = "",
    category: str = "All",
    cuisine: str = "All",
    difficulty: str = "All",
    max_prep_minutes: int | None = None,
) -> list[dict]:
    return recommend_recipes_with_meta(
        user_id=user_id,
        dietary=dietary,
        protein_max=protein_max,
        mode=mode,
        search=search,
        category=category,
        cuisine=cuisine,
        difficulty=difficulty,
        max_prep_minutes=max_prep_minutes,
    )["recipes"]


def ask_recipe_assistant(
    user_id: int,
    query: str,
    dietary: str = "all",
    protein_max: bool = False,
) -> dict:
    """
    PRIORITY 3 — GEMINI API (last resort):
    1. First checks local DB & TheMealDB.
    2. Checks CachedRecipe(source='ai_generated', query_hash=...) to avoid duplicate Gemini calls.
    3. Enforces per-user + global + RPM quota via ai_quota_service.
    4. Labels every generated recipe as 'AI-generated recipe' with nutrition_verified=False.
    """
    clean_query = (query or "").strip()
    if not clean_query:
        raise ValueError("Please enter what you would like to cook.")

    active_items = _get_active_pantry(user_id)
    pantry_names = [item.name for item, _ in active_items]
    expiring_names = [
        item.name for item, info in active_items if info["expiry_status"] == "expiring_soon"
    ]

    # Priority 1 & 2: Check if local DB or TheMealDB already satisfies the query
    existing = recommend_recipes_with_meta(
        user_id,
        dietary=dietary,
        protein_max=protein_max,
        mode="all",
        search=clean_query,
    )["recipes"]
    if existing:
        return existing[0]

    # Check AI recipe cache before consuming Gemini quota
    q_sig = f"{clean_query.lower()}|{dietary}|{bool(protein_max)}"
    query_hash = hashlib.sha256(q_sig.encode("utf-8")).hexdigest()[:32]
    now = datetime.now(timezone.utc)
    cached_ai = CachedRecipe.query.filter_by(
        source="ai_generated", query_hash=query_hash
    ).first()
    if cached_ai:
        exp = cached_ai.expires_at
        if exp is None or (exp.replace(tzinfo=timezone.utc) if exp.tzinfo is None else exp) > now:
            data = cached_ai.get_recipe_dict()
            if data and data.get("detailed_steps"):
                return _enrich_external_recipe(data, active_items)

    # Priority 3: Gemini AI Generation (quota-protected)
    check_and_consume_quota(user_id, "recipe")

    api_key = current_app.config.get("GEMINI_API_KEY", "")
    model_name = current_app.config.get("GEMINI_MODEL", "gemini-2.5-flash")
    diet_label = (
        "vegetarian (no meat, no fish, no eggs)"
        if dietary == "veg"
        else "eggetarian (eggs allowed, no meat/fish)"
        if dietary == "egg"
        else "non-vegetarian"
        if dietary == "non_veg"
        else "any dietary type"
    )
    protein_note = "Focus on protein-rich ingredients." if protein_max else ""
    prompt = (
        f"You are a helpful home-cooking chef. The user wants to cook: '{clean_query}'. "
        f"Dietary preference: {diet_label}. {protein_note} "
        f"Ingredients currently in user's pantry: {', '.join(pantry_names) or 'none listed'}. "
        f"Ingredients expiring soon (prioritize if relevant): {', '.join(expiring_names) or 'none'}. "
        "Do NOT invent exact calorie or macro numbers. Return ONLY valid JSON with keys: "
        "name (string), description (string), cuisine (string), category ('Breakfast'|'Lunch'|'Dinner'|'Snacks'|'Desserts'), "
        "prep_time (string), cook_time (string), difficulty ('Easy'|'Medium'|'Hard'), servings (number), "
        "dietary_type ('veg'|'egg'|'non_veg'), ingredients (array of strings), "
        "detailed_ingredients (array of {name, quantity, unit}), "
        "prep_requirements (array of strings), equipment (array of strings), "
        "steps (array of detailed beginner-friendly step strings with heat levels and timing), "
        "cooking_tips (array of strings), common_mistakes (array of strings), substitutions (array of strings)."
    )
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{model_name}:generateContent?key={api_key}"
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
    except requests.RequestException as exc:
        current_app.logger.warning("Gemini recipe request failed: %s", exc)
        raise QuotaExceededError(
            "AI recipe service is temporarily unavailable. Please try a local or TheMealDB search."
        )

    if resp.status_code == 429 or (resp.status_code >= 400 and "quota" in resp.text.lower()):
        record_upstream_quota_error(resp.status_code, resp.text)
        raise QuotaExceededError(
            "AI recipe generation is temporarily unavailable due to capacity limits. Local and TheMealDB searches remain available."
        )
    if resp.status_code != 200:
        current_app.logger.warning("Gemini recipe HTTP %s", resp.status_code)
        raise QuotaExceededError(
            "Could not generate an AI recipe right now. Please try another search."
        )

    try:
        raw = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(raw)
        if not isinstance(parsed, dict) or not parsed.get("name") or not parsed.get("steps"):
            raise ValueError("Invalid recipe structure")
    except Exception as exc:
        current_app.logger.warning("Gemini recipe parse failure: %s", exc)
        raise QuotaExceededError("AI returned an incomplete recipe. Please try again.")

    ext_id = f"ai-{query_hash[:12]}"
    raw_steps = [str(s) for s in parsed.get("steps", []) if str(s).strip()]
    raw_ings = [str(i) for i in (parsed.get("ingredients") or []) if str(i).strip()]
    det_ings = parsed.get("detailed_ingredients") or [
        {"name": ing, "quantity": 1, "unit": "unit"} for ing in raw_ings
    ]
    if not raw_ings and det_ings:
        raw_ings = [str(d.get("name", "")).strip() for d in det_ings if d.get("name")]

    normalized_ai = {
        "id": ext_id,
        "external_id": ext_id,
        "source": "AI-generated recipe",
        "is_ai_generated": True,
        "nutrition_verified": False,
        "name": str(parsed["name"]),
        "description": str(parsed.get("description") or f"Custom AI-generated recipe for {clean_query}."),
        "category": str(parsed.get("category") or "Dinner"),
        "cuisine": str(parsed.get("cuisine") or "Custom"),
        "prep_time": str(parsed.get("prep_time") or "15 mins"),
        "cook_time": str(parsed.get("cook_time") or "20 mins"),
        "difficulty": str(parsed.get("difficulty") or "Easy"),
        "servings": int(parsed.get("servings") or 2),
        "dietary_type": parsed.get("dietary_type") if parsed.get("dietary_type") in ("veg", "egg", "non_veg") else "veg",
        "high_protein": bool(protein_max),
        "protein_grams": None,
        "calories": None,
        "carbs_grams": None,
        "fat_grams": None,
        "fiber_grams": None,
        "nutrition_tags": [],
        "image_url": "",
        "emoji": "✨",
        "color": "from-emerald-100 to-amber-100",
        "ingredients": raw_ings,
        "detailed_ingredients": [
            {
                "name": str(d.get("name", "")),
                "quantity": float(d.get("quantity") or 1),
                "unit": str(d.get("unit") or "unit"),
                "in_pantry": False,
                "expiring_soon": False,
            }
            for d in det_ings
            if d.get("name")
        ],
        "steps": raw_steps,
        "detailed_steps": _build_detailed_steps(raw_steps),
        "equipment": [str(x) for x in (parsed.get("equipment") or [])],
        "prep_requirements": [str(x) for x in (parsed.get("prep_requirements") or [])],
        "cooking_tips": [str(x) for x in (parsed.get("cooking_tips") or [])],
        "common_mistakes": [str(x) for x in (parsed.get("common_mistakes") or [])],
        "serving_suggestions": [str(x) for x in (parsed.get("substitutions") or [])],
    }

    ttl_hours = int(current_app.config.get("THEMEALDB_CACHE_TTL_HOURS", 24))
    cached_row = CachedRecipe(
        source="ai_generated",
        external_id=ext_id,
        name=normalized_ai["name"],
        category=normalized_ai["category"],
        cuisine=normalized_ai["cuisine"],
        dietary_type=normalized_ai["dietary_type"],
        query_hash=query_hash,
        recipe_json=json.dumps(normalized_ai),
        expires_at=now + timedelta(hours=max(1, ttl_hours)),
    )
    db.session.add(cached_row)
    db.session.commit()

    return _enrich_external_recipe(normalized_ai, active_items)


def chat_cooking_assistant(
    user_id: int,
    message: str,
    recipe_name: str = "",
    current_step: str = "",
    ingredients: list[str] | None = None,
    image_bytes: bytes | None = None,
    mime_type: str = "image/jpeg",
) -> dict:
    """
    Answer any cooking question (substitutions, step guidance, or visual ingredient/cooking check
    from an uploaded photo) using Gemini Vision when configured, or smart cooking rules.
    """
    clean_msg = (message or "").strip()
    if not clean_msg and not image_bytes:
        raise ValueError("Please enter a cooking question or upload a photo.")

    active_items = _get_active_pantry(user_id)
    pantry_names = [item.name for item, _ in active_items]
    api_key = current_app.config.get("GEMINI_API_KEY", "")
    model_name = current_app.config.get("GEMINI_MODEL", "gemini-2.5-flash")

    if is_gemini_configured():
        import base64

        try:
            check_and_consume_quota(user_id, "vision" if image_bytes else "cooking_chat")
            prompt = (
                "You are FoodLoop's friendly cooking assistant helping a beginner cook step by step. "
                f"Recipe: {recipe_name or 'General cooking'}. "
                f"Current step: {current_step or 'N/A'}. "
                f"Recipe ingredients: {', '.join(ingredients or []) or 'N/A'}. "
                f"User's pantry items: {', '.join(pantry_names) or 'none'}. "
                f"User question: {clean_msg or 'Please inspect this photo and tell me if the ingredient or cooking stage looks right.'} "
                "If an image is attached, clearly identify the ingredient or cooking stage in the image "
                "(for example, confirm if it is cumin seeds, turmeric, cooked onions, etc.) and advise what to do next. "
                "Keep your reply concise, encouraging, and practical."
            )
            parts: list[dict] = [{"text": prompt}]
            if image_bytes:
                parts.append(
                    {
                        "inline_data": {
                            "mime_type": mime_type,
                            "data": base64.b64encode(image_bytes).decode("utf-8"),
                        }
                    }
                )
            url = (
                "https://generativelanguage.googleapis.com/v1beta/models/"
                f"{model_name}:generateContent?key={api_key}"
            )
            resp = requests.post(
                url,
                json={"contents": [{"parts": parts}]},
                timeout=18,
            )
            if resp.status_code == 200:
                reply_text = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
                return {"reply": reply_text.strip(), "used_vision": bool(image_bytes)}
            if resp.status_code == 429 or "quota" in resp.text.lower():
                record_upstream_quota_error(resp.status_code, resp.text)
        except QuotaExceededError as q_exc:
            if image_bytes:
                return {"reply": str(q_exc), "used_vision": False}
        except Exception:
            pass

    if image_bytes:
        return {
            "reply": (
                "Photo received! Visual ingredient/cooking inspection requires GEMINI_API_KEY in backend/.env. "
                "Once added, I can inspect photos to confirm ingredients (like cumin vs. fennel) or check if your dish is cooked properly."
            ),
            "used_vision": False,
        }

    # Helpful offline substitution & cooking guidance
    low = clean_msg.lower()
    if "butter" in low or "ghee" in low:
        reply = "You can substitute butter or ghee 1:1 with cooking oil (olive, sunflower, or vegetable oil) without any issue."
    elif "yogurt" in low or "curd" in low:
        reply = "If you don't have yogurt/curd, use 1 tablespoon lemon juice mixed with 2 tablespoons milk (or cream) as a quick substitute."
    elif "paneer" in low:
        reply = "Tofu or halloumi works great as a paneer substitute—pat it dry first and sear on medium heat."
    elif "cumin" in low or "jeera" in low:
        reply = "Cumin (jeera) seeds are small, boat-shaped, and brownish with vertical ridges. If you don't have them, a pinch of ground cumin or coriander powder works."
    elif "garam masala" in low:
        reply = "No garam masala? Mix a pinch each of cinnamon, black pepper, and coriander or cumin powder."
    else:
        reply = (
            f"For {recipe_name or 'this step'}, keep the heat on medium so spices don't burn, taste as you go, "
            "and feel free to swap missing herbs/oils with pantry staples you already have!"
        )
    return {"reply": reply, "used_vision": False}
