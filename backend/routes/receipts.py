from flask import Blueprint, current_app, g, jsonify, request
from utils.auth import login_required
from utils.validators import save_uploaded_image
from services import receipt_service

receipts_bp = Blueprint("receipts", __name__, url_prefix="/api/receipts")


@receipts_bp.route("", methods=["GET"])
@login_required
def list_receipts():
    receipts = receipt_service.list_receipts(g.current_user.id)
    return jsonify({"receipts": receipts, "count": len(receipts)}), 200


@receipts_bp.route("/scan", methods=["POST"])
@login_required
def scan_receipt():
    """
    Accept an uploaded receipt image or PDF (and/or client OCR text) and extract
    structured store, date, line items, taxes, discounts, and total.
    """
    raw_text = request.form.get("ocr_text", "")
    image_path = None
    extracted = None

    if "file" in request.files and request.files["file"].filename:
        file = request.files["file"]
        file_bytes = file.read()
        mime_type = file.mimetype or "image/jpeg"
        file.stream.seek(0)
        try:
            image_path = save_uploaded_image(file, allow_pdf=True)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

        api_key = current_app.config.get("GEMINI_API_KEY", "")
        if api_key:
            try:
                extracted = receipt_service.extract_receipt_with_gemini(
                    file_bytes, mime_type, api_key
                )
            except Exception:
                extracted = None

    if extracted is None:
        if not raw_text.strip() and not image_path:
            return jsonify({"error": "Please upload a receipt file or provide OCR text."}), 400
        extracted = receipt_service.parse_receipt_text(raw_text)

    extracted["image_path"] = image_path
    extracted["raw_text"] = raw_text
    return jsonify({"extracted": extracted}), 200


@receipts_bp.route("", methods=["POST"])
@login_required
def save_receipt():
    data = request.get_json(silent=True) or {}
    try:
        rec = receipt_service.create_receipt(g.current_user.id, data)
        return jsonify({"receipt": rec, "message": "Receipt saved."}), 201
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@receipts_bp.route("/<int:receipt_id>", methods=["GET"])
@login_required
def get_receipt(receipt_id):
    try:
        rec = receipt_service.get_receipt(receipt_id, g.current_user.id)
        return jsonify({"receipt": rec.to_dict(include_items=True)}), 200
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404


@receipts_bp.route("/<int:receipt_id>", methods=["PUT"])
@login_required
def update_receipt(receipt_id):
    data = request.get_json(silent=True) or {}
    try:
        rec = receipt_service.update_receipt(receipt_id, g.current_user.id, data)
        return jsonify({"receipt": rec, "message": "Receipt updated."}), 200
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@receipts_bp.route("/<int:receipt_id>", methods=["DELETE"])
@login_required
def delete_receipt(receipt_id):
    try:
        receipt_service.delete_receipt(receipt_id, g.current_user.id)
        return jsonify({"message": "Receipt deleted."}), 200
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404


@receipts_bp.route("/match-candidates", methods=["POST"])
@login_required
def match_candidates():
    data = request.get_json(silent=True) or {}
    detections = data.get("detections") or []
    matches = receipt_service.find_receipt_match_candidates(
        g.current_user.id, detections
    )
    return jsonify({"matches": matches}), 200


@receipts_bp.route("/<int:receipt_id>/reconcile", methods=["POST"])
@login_required
def reconcile(receipt_id):
    data = request.get_json(silent=True) or {}
    entries = data.get("entries") or []
    if not entries:
        return jsonify({"error": "No entries provided for reconciliation."}), 400
    try:
        res = receipt_service.reconcile_receipt_items(
            g.current_user.id, receipt_id, entries
        )
        return jsonify(res), 200
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
