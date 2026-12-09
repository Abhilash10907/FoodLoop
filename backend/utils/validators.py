from datetime import date, datetime
import os
import uuid
from werkzeug.utils import secure_filename
from flask import current_app


def parse_iso_date(value: str, field_name: str = "date") -> date:
    """Parse YYYY-MM-DD strictly as a calendar date without UTC/timezone shift."""
    if not value or not isinstance(value, str):
        raise ValueError(f"{field_name} is required in YYYY-MM-DD format.")
    clean = value.strip()[:10]
    try:
        return datetime.strptime(clean, "%Y-%m-%d").date()
    except ValueError:
        raise ValueError(f"Invalid {field_name}. Expected YYYY-MM-DD format.")


def parse_positive_float(value, field_name: str = "quantity") -> float:
    try:
        num = float(value)
    except (TypeError, ValueError):
        raise ValueError(f"{field_name} must be a valid number.")
    if num <= 0:
        raise ValueError(f"{field_name} must be greater than zero.")
    return round(num, 2)


def allowed_file(filename: str) -> bool:
    if not filename or "." not in filename:
        return False
    ext = filename.rsplit(".", 1)[1].lower()
    return ext in current_app.config["ALLOWED_EXTENSIONS"]


def save_uploaded_image(file_storage) -> str:
    if not file_storage or not file_storage.filename:
        raise ValueError("No file provided.")
    if not allowed_file(file_storage.filename):
        raise ValueError("Unsupported file type. Allowed: png, jpg, jpeg, webp.")

    ext = secure_filename(file_storage.filename).rsplit(".", 1)[1].lower()
    unique_name = f"{uuid.uuid4().hex}.{ext}"
    upload_dir = current_app.config["UPLOAD_FOLDER"]
    os.makedirs(upload_dir, exist_ok=True)
    save_path = os.path.join(upload_dir, unique_name)
    file_storage.save(save_path)
    return f"/uploads/{unique_name}"
