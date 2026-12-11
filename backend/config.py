import os
from datetime import timedelta
from dotenv import load_dotenv

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))


class Config:
    SECRET_KEY = os.environ.get("SECRET_KEY", "dev-insecure-change-me-in-production")
    SQLALCHEMY_DATABASE_URI = os.environ.get(
        "DATABASE_URL",
        f"sqlite:///{os.path.join(BASE_DIR, 'instance', 'foodloop.db')}",
    )
    SQLALCHEMY_TRACK_MODIFICATIONS = False

    GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
    FRONTEND_URL = os.environ.get("FRONTEND_URL", "http://localhost:3000").strip()

    EXPIRY_SOON_DAYS = int(os.environ.get("EXPIRY_SOON_DAYS", "3"))

    UPLOAD_FOLDER = os.path.join(BASE_DIR, "uploads")
    MAX_CONTENT_LENGTH = int(os.environ.get("MAX_UPLOAD_MB", "8")) * 1024 * 1024
    ALLOWED_EXTENSIONS = {"png", "jpg", "jpeg", "webp"}

    SMTP_HOST = os.environ.get("SMTP_HOST", "smtp.gmail.com").strip()
    SMTP_PORT = int(os.environ.get("SMTP_PORT", "587"))
    SMTP_USER = os.environ.get("SMTP_USER", "").strip()
    SMTP_PASSWORD = os.environ.get("SMTP_PASSWORD", "").strip()
    SMTP_FROM_NAME = os.environ.get("SMTP_FROM_NAME", "FoodLoop Alerts").strip()

    # Recipe Discovery & External APIs
    THEMEALDB_API_KEY = os.environ.get("THEMEALDB_API_KEY", "1").strip() or "1"
    THEMEALDB_CACHE_TTL_HOURS = int(os.environ.get("THEMEALDB_CACHE_TTL_HOURS", "24"))

    # Optional Gemini API key & usage controls
    GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
    GEMINI_ENABLED = os.environ.get("GEMINI_ENABLED", "true").strip().lower() == "true"
    GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"
    GEMINI_RECIPE_DAILY_USER_LIMIT = int(os.environ.get("GEMINI_RECIPE_DAILY_USER_LIMIT", "3"))
    GEMINI_COOKING_DAILY_USER_LIMIT = int(os.environ.get("GEMINI_COOKING_DAILY_USER_LIMIT", "5"))
    GEMINI_VISION_DAILY_USER_LIMIT = int(os.environ.get("GEMINI_VISION_DAILY_USER_LIMIT", "5"))
    GEMINI_GLOBAL_DAILY_LIMIT = int(os.environ.get("GEMINI_GLOBAL_DAILY_LIMIT", "100"))
    GEMINI_REQUESTS_PER_MINUTE_LIMIT = int(os.environ.get("GEMINI_REQUESTS_PER_MINUTE_LIMIT", "10"))

    SESSION_COOKIE_NAME = "foodloop_session"
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = "Lax"
    SESSION_COOKIE_SECURE = os.environ.get("FLASK_ENV") == "production"
    SESSION_LIFETIME = timedelta(days=7)


class TestConfig(Config):
    TESTING = True
    SQLALCHEMY_DATABASE_URI = "sqlite:///:memory:"
    GOOGLE_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com"
    SECRET_KEY = "test-secret-key"
