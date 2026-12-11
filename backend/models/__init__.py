from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()

from models.user import User  # noqa: E402, F401
from models.food_item import FoodItem  # noqa: E402, F401
from models.donation import Donation, DonationRequest  # noqa: E402, F401
from models.activity import ActivityLog  # noqa: E402, F401
from models.receipt import Receipt, ReceiptItem  # noqa: E402, F401
from models.cooking import CookingSession, ShoppingListItem  # noqa: E402, F401
from models.recipe_cache import (  # noqa: E402, F401
    AiUsageRecord,
    CachedRecipe,
    CachedSearch,
    SavedRecipe,
)
