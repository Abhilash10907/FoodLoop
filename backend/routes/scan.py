from flask import Blueprint, jsonify, request
from utils.auth import login_required
from utils.validators import save_uploaded_image
from services.scan_service import parse_ocr_text, parse_barcode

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
