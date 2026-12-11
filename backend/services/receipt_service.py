import base64
from datetime import date
import json
import re
import requests
from models import db
from models.food_item import FoodItem, VALID_CATEGORIES
from models.receipt import Receipt, ReceiptItem
from services.inventory_service import create_item
from services.scan_service import _extract_dates_from_fragment
from utils.validators import parse_iso_date


def _guess_category(name: str) -> str:
    low = name.lower()
    if any(k in low for k in ("milk", "curd", "yogurt", "paneer", "cheese", "butter", "ghee", "lassi")):
        return "Dairy"
    if any(k in low for k in ("tomato", "onion", "potato", "carrot", "peas", "spinach", "palak", "capsicum", "cucumber", "veg")):
        return "Vegetables"
    if any(k in low for k in ("apple", "banana", "mango", "orange", "grape", "fruit", "berry")):
        return "Fruits"
    if any(k in low for k in ("bread", "rice", "atta", "flour", "wheat", "oats", "poha", "suji", "rava", "dal", "lentil", "roti")):
        return "Grains"
    if any(k in low for k in ("biscuit", "chip", "snack", "chocolate", "cookie", "namkeen", "cake", "rusk")):
        return "Snacks"
    if any(k in low for k in ("juice", "tea", "coffee", "water", "soda", "cola", "drink")):
        return "Beverages"
    if any(k in low for k in ("chicken", "egg", "fish", "mutton", "prawn", "meat")):
        return "Meat and Seafood"
    return "Other"


def _compute_mismatch(
    items: list[dict],
    subtotal: float | None,
    discount: float,
    tax: float,
    total_amount: float,
) -> tuple[bool, str | None, float]:
    items_sum = round(sum(float(it.get("total_price") or 0.0) for it in items), 2)
    if total_amount <= 0 and items_sum > 0:
        return False, None, items_sum

    expected_from_items = round(items_sum - discount + tax, 2)
    # Some receipts already include GST inside item prices (MRP inclusive)
    expected_inclusive = round(items_sum - discount, 2)

    if items and abs(expected_from_items - total_amount) > 1.5 and abs(expected_inclusive - total_amount) > 1.5:
        return (
            True,
            f"Line items sum (₹{items_sum:.2f}) minus discount (₹{discount:.2f}) plus tax (₹{tax:.2f}) = ₹{expected_from_items:.2f}, which differs from extracted bill total ₹{total_amount:.2f}.",
            items_sum,
        )
    if subtotal is not None and subtotal > 0 and items and abs(items_sum - subtotal) > 1.5:
        return (
            True,
            f"Line items sum (₹{items_sum:.2f}) differs from extracted subtotal (₹{subtotal:.2f}).",
            items_sum,
        )
    return False, None, items_sum


def _clean_receipt_item_name(raw_name: str) -> str:
    """Strip leading serial numbers, HSN/item codes, and trailing code noise from receipt item names."""
    name = (raw_name or "").strip()
    # Remove leading serial numbers like "1.", "01)", "1 -", "002 "
    name = re.sub(r"^\s*\d{1,3}\s*[.):-]\s*", "", name)
    # Remove leading 4-14 digit item/HSN/barcode numbers
    name = re.sub(r"^\s*\d{4,14}\s+", "", name)
    # Remove standalone HSN codes anywhere
    name = re.sub(r"\bHSN\s*:?\s*\d{4,8}\b", "", name, flags=re.IGNORECASE)
    # Remove leading short 1-2 digit item index if followed by a letter word
    name = re.sub(r"^\s*\d{1,2}\s+(?=[A-Za-z]{2,})", "", name)
    # Remove trailing isolated numeric codes or stray punctuation
    name = re.sub(r"\s+\d{4,14}$", "", name)
    name = re.sub(r"\s+", " ", name).strip(" -.,:")
    return name


def parse_receipt_text(raw_text: str) -> dict:
    """Parse OCR text from Indian & general supermarket receipts (DMart, Reliance, etc.)."""
    lines = [ln.strip() for ln in (raw_text or "").splitlines() if ln.strip()]
    store_name = "Unknown Store"
    store_address = None
    receipt_number = None
    purchase_date = date.today().isoformat()
    payment_method = None
    subtotal = None
    discount = 0.0
    tax = 0.0
    total_amount = 0.0
    items = []

    skip_store_words = ("tax invoice", "receipt", "bill", "gstin", "cash memo", "welcome")
    for ln in lines[:5]:
        low = ln.lower()
        if any(w in low for w in skip_store_words):
            continue
        if sum(c.isalpha() for c in ln) >= 3 and len(ln) <= 60:
            store_name = ln.title()
            break

    # Extract purchase date
    dates = _extract_dates_from_fragment(raw_text or "")
    if dates:
        purchase_date = dates[0]

    # Receipt number
    m_rec = re.search(
        r"(?:bill|inv|invoice|receipt)\s*(?:no|#|num)?[:.\s-]*([A-Za-z0-9/-]{3,24})",
        raw_text or "",
        re.IGNORECASE,
    )
    if m_rec:
        receipt_number = m_rec.group(1)

    # Payment method
    low_all = (raw_text or "").lower()
    if "upi" in low_all or "gpay" in low_all or "phonepe" in low_all or "paytm" in low_all:
        payment_method = "UPI"
    elif "card" in low_all or "visa" in low_all or "mastercard" in low_all:
        payment_method = "Card"
    elif "cash" in low_all:
        payment_method = "Cash"

    def _to_float(num_str: str) -> float:
        return float(num_str.replace(",", "").strip())

    amount_re = r"(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)"
    skip_item_words = (
        "subtotal", "sub total", "total", "grand total", "net amount", "amount payable",
        "discount", "savings", "you saved", "cgst", "sgst", "igst", "gst", "tax", "round off",
        "cash", "upi", "card", "change", "balance", "thank you", "gstin", "fssai",
        "items:", "qty:", "mrp total", "particulars", "description", "rate", "amount",
    )

    for ln in lines:
        low = ln.lower()

        # Skip "Total Qty" / "Total Items" / "Total Savings" so they don't overwrite bill total
        if re.search(r"\btotal\s+(?:qty|quantity|items|savings|discount)\b", low):
            m_sav = re.search(rf"\b(?:total\s+savings|total\s+discount|you\s+saved)\b[:\s-]*{amount_re}", low)
            if m_sav:
                discount += _to_float(m_sav.group(1))
            continue

        m_tot = re.search(
            rf"\b(?:grand\s*total|net\s*amount|net\s*payable|bill\s*total|total\s*amount|amount\s*payable|total)\b[:\s-]*{amount_re}\s*$",
            low,
        )
        if m_tot:
            total_amount = _to_float(m_tot.group(1))
            continue

        m_sub = re.search(rf"\b(?:sub\s*total|subtotal)\b[:\s-]*{amount_re}", low)
        if m_sub:
            subtotal = _to_float(m_sub.group(1))
            continue

        m_disc = re.search(rf"\b(?:discount|disc|savings|you\s*saved)\b[:\s-]*{amount_re}", low)
        if m_disc:
            discount += _to_float(m_disc.group(1))
            continue

        m_tax = re.search(rf"\b(?:cgst|sgst|igst|gst|tax)\b[:\s@0-9.%-]*{amount_re}\s*$", low)
        if m_tax and "gstin" not in low:
            tax += _to_float(m_tax.group(1))
            continue

        if any(w in low for w in skip_item_words):
            continue

        # Pattern 1: "1. Amul Milk 2 x 30.00 60.00" or "01 Amul Milk 2 30.00 60.00"
        m_full = re.match(
            r"^(.{3,55}?)\s+(\d+(?:\.\d+)?)\s*(?:x|\*|pcs|pc|kg|g|ml|l|pack)?\s+(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d{1,2})?)\s+(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*$",
            ln,
            re.IGNORECASE,
        )
        if m_full:
            name = _clean_receipt_item_name(m_full.group(1))
            qty = float(m_full.group(2))
            u_price = _to_float(m_full.group(3))
            t_price = _to_float(m_full.group(4))
            if name and qty > 0 and t_price > 0 and sum(c.isalpha() for c in name) >= 2:
                items.append(
                    {
                        "name": name.title(),
                        "quantity": qty,
                        "unit": "pcs",
                        "unit_price": u_price,
                        "total_price": t_price,
                        "category": _guess_category(name),
                        "confidence": "high" if abs(qty * u_price - t_price) < 0.5 else "medium",
                        "verified": False,
                    }
                )
                continue

        # Pattern 2: "Amul Milk   ₹49.00" or "Bread Rs. 45"
        m_simple = re.match(
            r"^(.{3,55}?)\s+(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2}|\d{1,5})\s*$",
            ln,
            re.IGNORECASE,
        )
        if m_simple:
            name = _clean_receipt_item_name(m_simple.group(1))
            t_price = _to_float(m_simple.group(2))
            if name and t_price > 0 and sum(c.isalpha() for c in name) >= 3:
                items.append(
                    {
                        "name": name.title(),
                        "quantity": 1.0,
                        "unit": "pcs",
                        "unit_price": t_price,
                        "total_price": t_price,
                        "category": _guess_category(name),
                        "confidence": "medium",
                        "verified": False,
                    }
                )

    items_sum = round(sum(it["total_price"] for it in items), 2)
    if total_amount <= 0 and items_sum > 0:
        total_amount = round(items_sum - discount + tax, 2)

    has_mismatch, mismatch_note, calc_sub = _compute_mismatch(
        items, subtotal, discount, tax, total_amount
    )

    return {
        "store_name": store_name,
        "store_address": store_address,
        "purchase_date": purchase_date,
        "receipt_number": receipt_number,
        "subtotal": subtotal if subtotal is not None else calc_sub,
        "discount": round(discount, 2),
        "tax": round(tax, 2),
        "total_amount": round(total_amount, 2),
        "currency": "INR",
        "payment_method": payment_method,
        "items": items,
        "has_total_mismatch": has_mismatch,
        "mismatch_note": mismatch_note,
    }


def extract_receipt_with_gemini(
    file_bytes: bytes, mime_type: str, api_key: str
) -> dict:
    """Use Gemini 2.5 Flash to extract structured receipt data from an image or PDF."""
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured.")

    b64_data = base64.b64encode(file_bytes).decode("utf-8")
    prompt = (
        "Extract grocery receipt details from this image or PDF as JSON with keys: "
        "store_name (string), store_address (string or null), purchase_date (YYYY-MM-DD or null), "
        "receipt_number (string or null), subtotal (number or null), discount (number), tax (number), "
        "total_amount (number), payment_method (string or null), and items (array of objects with "
        "name, brand, quantity, unit, unit_price, total_price, category, confidence 'high'|'medium'|'low'). "
        "IMPORTANT: Strip serial numbers, HSN codes, item codes, and barcodes from item 'name'—only include the clean product name. "
        "Handle Indian receipts (DMart, Reliance, BigBasket, INR / Rs / ₹) and ensure total_amount is the final net amount paid. "
        "Never invent items that are not printed."
    )
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-2.5-flash:generateContent?key={api_key}"
    )
    payload = {
        "contents": [
            {
                "parts": [
                    {"text": prompt},
                    {"inline_data": {"mime_type": mime_type, "data": b64_data}},
                ]
            }
        ],
        "generationConfig": {"responseMimeType": "application/json"},
    }
    try:
        resp = requests.post(url, json=payload, timeout=20)
    except requests.Timeout as exc:
        raise RuntimeError("Gemini receipt extraction timed out.") from exc
    if resp.status_code == 429:
        raise RuntimeError("Gemini API quota exceeded.")
    resp.raise_for_status()
    raw = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
    parsed = json.loads(raw)

    raw_items = parsed.get("items") or []
    clean_items = []
    for it in raw_items:
        qty = float(it.get("quantity") or 1.0)
        t_price = float(it.get("total_price") or 0.0)
        u_price = float(it.get("unit_price") or (t_price / qty if qty > 0 else 0.0))
        cat = it.get("category") or _guess_category(it.get("name") or "")
        if cat not in VALID_CATEGORIES:
            cat = _guess_category(it.get("name") or "")
        clean_items.append(
            {
                "name": _clean_receipt_item_name(it.get("name") or "Unknown Item") or "Unknown Item",
                "brand": (it.get("brand") or "").strip() or None,
                "quantity": qty if qty > 0 else 1.0,
                "unit": (it.get("unit") or "pcs").strip() or "pcs",
                "unit_price": round(u_price, 2),
                "total_price": round(t_price, 2),
                "category": cat,
                "confidence": it.get("confidence") or "medium",
                "verified": False,
            }
        )

    discount = float(parsed.get("discount") or 0.0)
    tax = float(parsed.get("tax") or 0.0)
    total_amount = float(parsed.get("total_amount") or 0.0)
    subtotal = float(parsed["subtotal"]) if parsed.get("subtotal") is not None else None
    has_mismatch, mismatch_note, calc_sub = _compute_mismatch(
        clean_items, subtotal, discount, tax, total_amount
    )

    return {
        "store_name": (parsed.get("store_name") or "Unknown Store").strip(),
        "store_address": parsed.get("store_address"),
        "purchase_date": parsed.get("purchase_date") or date.today().isoformat(),
        "receipt_number": parsed.get("receipt_number"),
        "subtotal": subtotal if subtotal is not None else calc_sub,
        "discount": round(discount, 2),
        "tax": round(tax, 2),
        "total_amount": round(total_amount, 2),
        "currency": "INR",
        "payment_method": parsed.get("payment_method"),
        "items": clean_items,
        "has_total_mismatch": has_mismatch,
        "mismatch_note": mismatch_note,
    }


def create_receipt(user_id: int, data: dict) -> dict:
    p_date = parse_iso_date(
        data.get("purchase_date") or date.today().isoformat(), "purchase_date"
    )
    items_data = data.get("items") or []
    discount = round(float(data.get("discount") or 0.0), 2)
    tax = round(float(data.get("tax") or 0.0), 2)
    total_amount = round(float(data.get("total_amount") or 0.0), 2)
    subtotal = (
        round(float(data["subtotal"]), 2)
        if data.get("subtotal") is not None
        else None
    )

    has_mismatch, mismatch_note, calc_sub = _compute_mismatch(
        items_data, subtotal, discount, tax, total_amount
    )

    receipt = Receipt(
        user_id=user_id,
        store_name=(data.get("store_name") or "Unknown Store").strip(),
        store_address=(data.get("store_address") or "").strip() or None,
        purchase_date=p_date,
        receipt_number=(data.get("receipt_number") or "").strip() or None,
        subtotal=subtotal if subtotal is not None else calc_sub,
        discount=discount,
        tax=tax,
        total_amount=total_amount,
        currency=data.get("currency") or "INR",
        payment_method=(data.get("payment_method") or "").strip() or None,
        image_path=data.get("image_path"),
        status=data.get("status") or "pending",
        has_total_mismatch=has_mismatch,
        mismatch_note=mismatch_note,
        raw_text=data.get("raw_text"),
    )
    db.session.add(receipt)
    db.session.flush()

    for it in items_data:
        qty = float(it.get("quantity") or 1.0)
        if qty <= 0:
            qty = 1.0
        t_price = round(float(it.get("total_price") or 0.0), 2)
        u_price = round(
            float(it.get("unit_price") or (t_price / qty if qty > 0 else 0.0)), 2
        )
        cat = it.get("category") or _guess_category(it.get("name") or "")
        if cat not in VALID_CATEGORIES:
            cat = "Other"

        r_item = ReceiptItem(
            receipt_id=receipt.id,
            user_id=user_id,
            name=(it.get("name") or "Unknown Item").strip(),
            brand=(it.get("brand") or "").strip() or None,
            barcode=(it.get("barcode") or "").strip() or None,
            category=cat,
            quantity=qty,
            unit=(it.get("unit") or "pcs").strip() or "pcs",
            unit_price=u_price,
            total_price=t_price,
            confidence=it.get("confidence") or "medium",
            verified=bool(it.get("verified", False)),
            status="pending",
        )
        db.session.add(r_item)

    db.session.commit()
    return receipt.to_dict(include_items=True)


def list_receipts(user_id: int) -> list[dict]:
    receipts = (
        Receipt.query.filter_by(user_id=user_id)
        .order_by(Receipt.purchase_date.desc(), Receipt.created_at.desc())
        .all()
    )
    return [r.to_dict(include_items=True) for r in receipts]


def get_receipt(receipt_id: int, user_id: int) -> Receipt:
    rec = Receipt.query.filter_by(id=receipt_id, user_id=user_id).first()
    if not rec:
        raise LookupError("Receipt not found.")
    return rec


def update_receipt(receipt_id: int, user_id: int, data: dict) -> dict:
    rec = get_receipt(receipt_id, user_id)

    if "store_name" in data:
        rec.store_name = (data["store_name"] or "Unknown Store").strip()
    if "store_address" in data:
        rec.store_address = (data["store_address"] or "").strip() or None
    if "purchase_date" in data:
        rec.purchase_date = parse_iso_date(data["purchase_date"], "purchase_date")
    if "receipt_number" in data:
        rec.receipt_number = (data["receipt_number"] or "").strip() or None
    if "discount" in data:
        rec.discount = round(float(data["discount"] or 0.0), 2)
    if "tax" in data:
        rec.tax = round(float(data["tax"] or 0.0), 2)
    if "total_amount" in data:
        rec.total_amount = round(float(data["total_amount"] or 0.0), 2)
    if "payment_method" in data:
        rec.payment_method = (data["payment_method"] or "").strip() or None
    if "status" in data:
        rec.status = data["status"]

    if "items" in data and isinstance(data["items"], list):
        # Replace line items cleanly while preserving already-matched links if IDs match
        existing_map = {item.id: item for item in rec.items}
        kept_ids = set()
        for it in data["items"]:
            qty = float(it.get("quantity") or 1.0)
            if qty <= 0:
                qty = 1.0
            t_price = round(float(it.get("total_price") or 0.0), 2)
            u_price = round(
                float(it.get("unit_price") or (t_price / qty if qty > 0 else 0.0)), 2
            )
            cat = it.get("category") or _guess_category(it.get("name") or "")
            if cat not in VALID_CATEGORIES:
                cat = "Other"

            item_id = it.get("id")
            if item_id and item_id in existing_map:
                obj = existing_map[item_id]
                obj.name = (it.get("name") or obj.name).strip()
                obj.brand = (it.get("brand") or "").strip() or None
                obj.barcode = (it.get("barcode") or "").strip() or None
                obj.category = cat
                obj.quantity = qty
                obj.unit = (it.get("unit") or "pcs").strip() or "pcs"
                obj.unit_price = u_price
                obj.total_price = t_price
                obj.verified = bool(it.get("verified", obj.verified))
                kept_ids.add(item_id)
            else:
                obj = ReceiptItem(
                    receipt_id=rec.id,
                    user_id=user_id,
                    name=(it.get("name") or "Item").strip(),
                    brand=(it.get("brand") or "").strip() or None,
                    barcode=(it.get("barcode") or "").strip() or None,
                    category=cat,
                    quantity=qty,
                    unit=(it.get("unit") or "pcs").strip() or "pcs",
                    unit_price=u_price,
                    total_price=t_price,
                    confidence=it.get("confidence") or "high",
                    verified=bool(it.get("verified", True)),
                    status="pending",
                )
                db.session.add(obj)

        for eid, obj in existing_map.items():
            if eid not in kept_ids:
                db.session.delete(obj)

        db.session.flush()

    item_dicts = [i.to_dict() for i in rec.items]
    has_mismatch, mismatch_note, calc_sub = _compute_mismatch(
        item_dicts, rec.subtotal if "subtotal" in data else None, rec.discount, rec.tax, rec.total_amount
    )
    rec.subtotal = calc_sub
    rec.has_total_mismatch = has_mismatch
    rec.mismatch_note = mismatch_note

    db.session.commit()
    return rec.to_dict(include_items=True)


def delete_receipt(receipt_id: int, user_id: int):
    rec = get_receipt(receipt_id, user_id)
    db.session.delete(rec)
    db.session.commit()


def _token_similarity(a: str, b: str) -> float:
    ta = {w for w in re.findall(r"[a-z0-9]+", (a or "").lower()) if len(w) > 1}
    tb = {w for w in re.findall(r"[a-z0-9]+", (b or "").lower()) if len(w) > 1}
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / len(ta | tb)


def find_receipt_match_candidates(user_id: int, detections: list[dict]) -> list[dict]:
    """Cross-verify LiveScan detections against pending/reviewed receipt items."""
    pending_items = (
        ReceiptItem.query.filter_by(user_id=user_id)
        .filter(ReceiptItem.status == "pending")
        .all()
    )
    results = []
    for det in detections:
        det_barcode = (det.get("barcode") or "").strip()
        det_name = (det.get("name") or det.get("product_name") or "").strip()
        det_brand = (det.get("brand") or "").strip()
        best_match = None
        best_score = 0.0

        for r_item in pending_items:
            score = 0.0
            if det_barcode and r_item.barcode and det_barcode == r_item.barcode:
                score = 1.0
            else:
                score = _token_similarity(f"{det_brand} {det_name}", f"{r_item.brand or ''} {r_item.name}")
            if score > best_score and score >= 0.3:
                best_score = score
                best_match = r_item

        results.append(
            {
                "detection_id": det.get("id"),
                "matched_receipt_item": best_match.to_dict() if best_match else None,
                "store_name": best_match.receipt.store_name if (best_match and best_match.receipt) else None,
                "purchase_date": best_match.receipt.purchase_date.isoformat() if (best_match and best_match.receipt) else None,
                "match_score": round(best_score, 2),
            }
        )
    return results


def reconcile_receipt_items(user_id: int, receipt_id: int, entries: list[dict]) -> dict:
    """
    Create or update FoodItems from reconciled receipt + LiveScan entries without duplicating quantities.
    """
    rec = get_receipt(receipt_id, user_id)
    created_items = []

    for entry in entries:
        r_item_id = entry.get("receipt_item_id")
        r_item = None
        if r_item_id:
            r_item = ReceiptItem.query.filter_by(
                id=int(r_item_id), receipt_id=rec.id, user_id=user_id
            ).first()
            if r_item and r_item.matched_food_item_id:
                # Already reconciled — update expiry/mfg on existing item instead of duplicating!
                existing = FoodItem.query.filter_by(
                    id=r_item.matched_food_item_id, user_id=user_id
                ).first()
                if existing:
                    if entry.get("expiry_date"):
                        existing.expiry_date = parse_iso_date(entry["expiry_date"], "expiry_date")
                    if entry.get("mfg_date"):
                        existing.mfg_date = parse_iso_date(entry["mfg_date"], "mfg_date")
                    if entry.get("barcode"):
                        existing.barcode = entry["barcode"]
                    db.session.commit()
                    created_items.append(existing.to_dict())
                    continue

        payload = {
            "name": entry.get("name") or (r_item.name if r_item else "Grocery Item"),
            "brand": entry.get("brand") or (r_item.brand if r_item else None),
            "category": entry.get("category") or (r_item.category if r_item else "Other"),
            "quantity": entry.get("quantity") or (r_item.quantity if r_item else 1),
            "unit": entry.get("unit") or (r_item.unit if r_item else "pcs"),
            "purchase_date": entry.get("purchase_date") or rec.purchase_date.isoformat(),
            "mfg_date": entry.get("mfg_date"),
            "expiry_date": entry.get("expiry_date"),
            "date_type": entry.get("date_type") or "Expiry",
            "barcode": entry.get("barcode") or (r_item.barcode if r_item else None),
            "purchase_price": entry.get("purchase_price")
            if entry.get("purchase_price") is not None
            else (r_item.total_price if r_item else None),
            "unit_price": entry.get("unit_price")
            if entry.get("unit_price") is not None
            else (r_item.unit_price if r_item else None),
            "receipt_id": rec.id,
            "receipt_item_id": r_item.id if r_item else None,
            "field_sources": entry.get("field_sources")
            or {
                "name": "Receipt + Product label",
                "purchase_price": "Receipt",
                "quantity": "Receipt",
                "expiry_date": "Product label",
            },
        }
        saved = create_item(user_id, payload)
        created_items.append(saved)

        if r_item:
            r_item.status = "added_to_inventory"
            r_item.matched_food_item_id = saved["id"]
            r_item.verified = True

    remaining_pending = any(i.status == "pending" for i in rec.items)
    rec.status = "reviewed" if remaining_pending else "reconciled"
    db.session.commit()

    return {
        "receipt": rec.to_dict(include_items=True),
        "created_items": created_items,
    }
