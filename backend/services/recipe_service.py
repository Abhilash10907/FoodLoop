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
        "name": "Quick Paneer Bhurji Wrap",
        "prep_time": "15 mins",
        "difficulty": "Easy",
        "cuisine": "Indian",
        "servings": 2,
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
        "id": "aloo-matar",
        "name": "Quick Aloo Matar",
        "prep_time": "25 mins",
        "difficulty": "Easy",
        "cuisine": "Indian",
        "servings": 3,
        "emoji": "🥔",
        "color": "from-emerald-100 to-cyan-100",
        "ingredients": ["potato", "peas", "tomato", "onion", "garlic", "cumin", "turmeric"],
        "steps": [
            "Temper cumin seeds in oil and sauté onions and garlic.",
            "Add diced potatoes, green peas, and chopped tomatoes.",
            "Simmer with water and spices until potatoes are fork-tender.",
        ],
    },
    {
        "id": "curd-rice",
        "name": "Cooling Tempered Curd Rice",
        "prep_time": "10 mins",
        "difficulty": "Easy",
        "cuisine": "South Indian",
        "servings": 2,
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


def recommend_recipes(user_id: int) -> list[dict]:
    items = (
        FoodItem.query.filter_by(user_id=user_id)
        .filter(FoodItem.consumed_at.is_(None))
        .all()
    )

    active_items = []
    for item in items:
        if item.category == "Medicine":
            continue
        info = compute_expiry_info(item.expiry_date)
        if info["expiry_status"] != "expired":
            active_items.append((item, info))

    results = []
    for recipe in STARTER_RECIPES:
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

        results.append(
            {
                **recipe,
                "matched_ingredients": matched,
                "expiring_ingredients": expiring_matched,
                "missing_ingredients": missing,
                "match_score": match_score,
                "expiring_count": len(expiring_matched),
            }
        )

    results.sort(
        key=lambda r: (r["expiring_count"], r["match_score"]),
        reverse=True,
    )
    return results
