from flask import Blueprint, current_app, jsonify, request
from utils.auth import login_required
from utils.validators import save_uploaded_image
from services.scan_service import (
    extract_label_with_gemini,
    parse_barcode,
    parse_ocr_text,
)

scan_bp = Blueprint("scan", __name__, url_prefix="/api/scan")


@scan_bp.route("/ocr-text", methods=["POST"])
@login_required
def parse_label_text():
    data = request.get_json(silent=True) or {}
    raw_text = data.get("text", "")
    result = parse_ocr_text(raw_text)
    return jsonify(result), 200


@scan_bp.route("/barcode", methods=["POST"])
@login_required
def parse_barcode_data():
    data = request.get_json(silent=True) or {}
    code = data.get("code", "")
    result = parse_barcode(code)
    return jsonify(result), 200


@scan_bp.route("/upload", methods=["POST"])
@login_required
def upload_image():
    if "image" not in request.files:
        return jsonify({"error": "No image file uploaded."}), 400
    file = request.files["image"]
    try:
        image_path = save_uploaded_image(file)
        return jsonify({"image_path": image_path, "message": "Image uploaded."}), 201
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@scan_bp.route("/vision-status", methods=["GET"])
@login_required
def vision_status():
    api_key = current_app.config.get("GEMINI_API_KEY", "")
    return jsonify({"vision_configured": bool(api_key)}), 200


@scan_bp.route("/vision", methods=["POST"])
@login_required
def vision_scan():
    api_key = current_app.config.get("GEMINI_API_KEY", "")
    if not api_key:
        return jsonify({"error": "GEMINI_API_KEY is not configured."}), 503
    if "image" not in request.files:
        return jsonify({"error": "No image file provided."}), 400
    file = request.files["image"]
    image_bytes = file.read()
    mime_type = file.mimetype or "image/jpeg"
    try:
        result = extract_label_with_gemini(image_bytes, mime_type, api_key)
        return jsonify(result), 200
    except Exception as exc:
        return jsonify({"error": f"Vision scan failed: {str(exc)}"}), 502
