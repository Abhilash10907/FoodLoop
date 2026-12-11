from datetime import datetime, timedelta, timezone
import threading
from flask import current_app
from models import db
from models.recipe_cache import AiUsageRecord

_QUOTA_LOCK = threading.Lock()
_GLOBAL_EXHAUSTED_DATE: str | None = None


class QuotaExceededError(Exception):
    """Raised when per-user, global daily, RPM, or upstream Gemini quota is reached."""


def _today_utc_str() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _feature_daily_limit(feature: str) -> int:
    if feature == "recipe":
        return int(current_app.config.get("GEMINI_RECIPE_DAILY_USER_LIMIT", 3))
    if feature == "vision":
        return int(current_app.config.get("GEMINI_VISION_DAILY_USER_LIMIT", 5))
    return int(current_app.config.get("GEMINI_COOKING_DAILY_USER_LIMIT", 5))


def is_gemini_configured() -> bool:
    enabled = bool(current_app.config.get("GEMINI_ENABLED", True))
    key = (current_app.config.get("GEMINI_API_KEY") or "").strip()
    return enabled and bool(key)


def check_and_consume_quota(user_id: int, feature: str) -> None:
    """
    Thread-safe, persistent check and consumption of Gemini quota:
    1. Checks GEMINI_ENABLED and GEMINI_API_KEY
    2. Checks upstream circuit breaker for today
    3. Checks global requests-per-minute limit
    4. Checks global daily safety limit
    5. Checks per-user daily limit for the requested feature
    """
    global _GLOBAL_EXHAUSTED_DATE

    if not is_gemini_configured():
        raise QuotaExceededError(
            "AI features are currently unavailable. You can continue searching FoodLoop and TheMealDB recipes."
        )

    today = _today_utc_str()
    now = datetime.now(timezone.utc)
    one_minute_ago = now - timedelta(seconds=60)

    with _QUOTA_LOCK:
        if _GLOBAL_EXHAUSTED_DATE == today:
            raise QuotaExceededError(
                "AI recipe capacity has been reached for today. Local and TheMealDB recipe searches remain available."
            )

        rpm_limit = int(current_app.config.get("GEMINI_REQUESTS_PER_MINUTE_LIMIT", 10))
        global_daily_limit = int(current_app.config.get("GEMINI_GLOBAL_DAILY_LIMIT", 100))
        user_daily_limit = _feature_daily_limit(feature)

        # Count recent requests in the last 60 seconds (across all users & features)
        recent_count = (
            AiUsageRecord.query.filter(
                AiUsageRecord.created_at >= one_minute_ago,
                AiUsageRecord.status.in_(["success", "error"]),
            ).count()
        )
        if recent_count >= rpm_limit:
            current_app.logger.warning("Gemini global RPM limit reached (%s/%s)", recent_count, rpm_limit)
            raise QuotaExceededError(
                "Our AI kitchen is busy right now. Please wait a minute or use normal recipe search."
            )

        # Count global daily requests
        global_today_count = (
            AiUsageRecord.query.filter_by(usage_date=today)
            .filter(AiUsageRecord.status.in_(["success", "error"]))
            .count()
        )
        if global_today_count >= global_daily_limit:
            current_app.logger.warning(
                "Gemini global daily limit reached (%s/%s)", global_today_count, global_daily_limit
            )
            raise QuotaExceededError(
                "Daily AI allowance has been reached. Local and TheMealDB recipe searches remain available."
            )

        # Count per-user daily requests for this feature
        user_today_count = (
            AiUsageRecord.query.filter_by(
                user_id=user_id, feature=feature, usage_date=today
            )
            .filter(AiUsageRecord.status.in_(["success", "error"]))
            .count()
        )
        if user_today_count >= user_daily_limit:
            current_app.logger.info(
                "User %s reached daily %s limit (%s/%s)",
                user_id,
                feature,
                user_today_count,
                user_daily_limit,
            )
            raise QuotaExceededError(
                "You have reached your AI request allowance for today. Local and TheMealDB recipes are still ready to browse!"
            )

        # Reserve slot before calling upstream so concurrent requests cannot bypass budget
        record = AiUsageRecord(
            user_id=user_id,
            feature=feature,
            usage_date=today,
            status="success",
            created_at=now,
        )
        db.session.add(record)
        db.session.commit()


def record_upstream_quota_error(status_code: int | None = None, reason: str = "") -> None:
    """Trip circuit breaker for today when Gemini confirms quota exhaustion / 429."""
    global _GLOBAL_EXHAUSTED_DATE
    with _QUOTA_LOCK:
        if status_code == 429 or "quota" in reason.lower() or "resource_exhausted" in reason.lower():
            _GLOBAL_EXHAUSTED_DATE = _today_utc_str()
            current_app.logger.error(
                "Gemini upstream quota/rate-limit triggered (status=%s). Pausing Gemini calls until next UTC day.",
                status_code,
            )


def reset_circuit_breaker_for_tests() -> None:
    global _GLOBAL_EXHAUSTED_DATE
    with _QUOTA_LOCK:
        _GLOBAL_EXHAUSTED_DATE = None
