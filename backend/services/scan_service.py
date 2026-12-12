import base64
import json
import re
from datetime import date, timedelta
import calendar
import requests

MONTH_MAP = {
    "jan": 1, "january": 1,
    "feb": 2, "february": 2,
    "mar": 3, "march": 3,
    "apr": 4, "april": 4,
    "may": 5,
    "jun": 6, "june": 6,
    "jul": 7, "july": 7,
    "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10,
    "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}

EXPIRY_KEYWORDS = [
    ("use before", "Use By"),
    ("use-before", "Use By"),
    ("usebefore", "Use By"),
    ("use by", "Use By"),
    ("use-by", "Use By"),
    ("useby", "Use By"),
    ("consume before", "Use By"),
    ("consume by", "Use By"),
    ("best before end", "Best Before"),
    ("best before", "Best Before"),
    ("best-before", "Best Before"),
    ("bestbefore", "Best Before"),
    ("bbe", "Best Before"),
    ("bb", "Best Before"),
    ("sell by", "Best Before"),
    ("sell-by", "Best Before"),
    ("valid until", "Expiry"),
    ("valid till", "Expiry"),
    ("valid upto", "Expiry"),
    ("expiry date", "Expiry"),
    ("exp date", "Expiry"),
    ("exp. date", "Expiry"),
    ("exp dt", "Expiry"),
    ("expires on", "Expiry"),
    ("expires", "Expiry"),
    ("expiry", "Expiry"),
    ("exp", "Expiry"),
]

MFG_KEYWORDS = [
    "mfg",
    "mfd",
    "manufactured",
    "manufacturing",
    "pkd",
    "packed",
    "pkg",
    "prod date",
    "date of mfg",
    "date of packing",
]


def _normalize_year(y: int) -> int:
    if y < 100:
        return 2000 + y
    return y


def _safe_date(year: int, month: int, day: int) -> date | None:
    year = _normalize_year(year)
    if not (2000 <= year <= 2045 and 1 <= month <= 12):
        return None
    max_day = calendar.monthrange(year, month)[1]
    if not (1 <= day <= max_day):
        return None
    return date(year, month, day)


def _fix_ocr_date_digits(fragment: str) -> str:
    """Fix common OCR digit confusions inside date-like tokens (e.g. 18-12-2O26 -> 18-12-2026)."""
    def _clean_token(m: re.Match) -> str:
        tok = m.group(0)
        return (
            tok.replace("O", "0")
            .replace("o", "0")
            .replace("I", "1")
            .replace("l", "1")
            .replace("B", "8")
        )

    return re.sub(
        r"\b[0-9OlIB]{1,2}\s*[-/.]\s*[0-9OlIB]{1,2}\s*[-/.]\s*[0-9OlIB]{2,4}\b",
        _clean_token,
        fragment,
    )


def _extract_dates_from_fragment(fragment: str) -> list[str]:
    """Extract ISO date strings from a text fragment across common packaging formats."""
    fixed = _fix_ocr_date_digits(fragment)
    # Normalize common OCR slash misreads like | or \ between digits
    fixed = re.sub(r"(\d)\s*[|\\]\s*(\d)", r"\1/\2", fixed)
    # Clean spaces around separators like "15 / 08 / 2026" -> "15/08/2026"
    normalized = re.sub(r"(\d)\s*([/.-])\s*(\d)", r"\1\2\3", fixed)
    found = []

    # 1. YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD
    for m in re.finditer(r"\b(20\d{2})([-/. ])(\d{1,2})\2(\d{1,2})\b", normalized):
        d = _safe_date(int(m.group(1)), int(m.group(3)), int(m.group(4)))
        if d:
            found.append(d.isoformat())

    # 2. DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, DD/MM/YY, DD MM YYYY, DD MM YY
    for m in re.finditer(r"\b(\d{1,2})([-/. ])(\d{1,2})\2(\d{2,4})\b", normalized):
        day, month, yr = int(m.group(1)), int(m.group(3)), int(m.group(4))
        if day > 12:
            d = _safe_date(yr, month, day)
        elif month > 12:
            d = _safe_date(yr, day, month)
        else:
            # Default DD/MM/YYYY
            d = _safe_date(yr, month, day)
        if d:
            found.append(d.isoformat())

    # 2c. Mixed separator inkjet dates like "12/08 26" or "12 08/26"
    if not found:
        for m in re.finditer(r"\b(\d{1,2})[/.\-\s](\d{1,2})[/.\-\s](\d{2,4})\b", normalized):
            day, month, yr = int(m.group(1)), int(m.group(3)), int(m.group(4))
            d = _safe_date(yr, day, month) if month > 12 else _safe_date(yr, month, day)
            if d:
                found.append(d.isoformat())

    # 2d. Compact / partially-slashed OCR where '/' was dropped (e.g. 15/122026, 1512/2026, 15122026)
    if not found:
        for pat in (
            r"\b(\d{2})[/. -](\d{2})(20[2-4]\d)\b",
            r"\b(\d{2})(\d{2})[/. -](20[2-4]\d)\b",
            r"\b(\d{2})(\d{2})(20[2-4]\d)\b",
        ):
            for m in re.finditer(pat, normalized):
                d = _safe_date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
                if d:
                    found.append(d.isoformat())
            if found:
                break

    # 2b. Compact 8-digit OCR where '/' was misread as '1' (e.g. 16112126 -> 16/12/26 or 1511212026 -> 15/12/2026)
    if not found:
        for m in re.finditer(r"\b(\d{2})[1|Il](\d{2})[1|Il](\d{4})\b", normalized):
            d = _safe_date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
            if d:
                found.append(d.isoformat())
        for m in re.finditer(r"\b(\d{2})[1|Il](\d{2})[1|Il](\d{2})\b", normalized):
            d = _safe_date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
            if d:
                found.append(d.isoformat())

    # 3. DD MMM YYYY or DD-MMM-YY or DDMMMYY (e.g. 15 AUG 2026, 15-AUG-26, 15AUG26)
    for m in re.finditer(
        r"\b(\d{1,2})[\s,.-]*([A-Za-z]{3,9})[\s,.-]*(\d{2,4})\b", normalized
    ):
        mon = MONTH_MAP.get(m.group(2).lower())
        if mon:
            d = _safe_date(int(m.group(3)), mon, int(m.group(1)))
            if d:
                found.append(d.isoformat())

    # 4. MMM YYYY / MMM YY / MM/YYYY / MM/YY (e.g. AUG 2026, AUG 26, 08/2026, 08/26 -> last day of month)
    if not found:
        for m in re.finditer(r"\b([A-Za-z]{3,9})[\s,.-]+(\d{2,4})\b", normalized):
            mon = MONTH_MAP.get(m.group(1).lower())
            if mon:
                yr = _normalize_year(int(m.group(2)))
                if 2000 <= yr <= 2045:
                    last_day = calendar.monthrange(yr, mon)[1]
                    d = _safe_date(yr, mon, last_day)
                    if d:
                        found.append(d.isoformat())

        for m in re.finditer(r"\b(\d{1,2})[-/.](\d{2,4})\b", normalized):
            mon, yr_raw = int(m.group(1)), int(m.group(2))
            yr = _normalize_year(yr_raw)
            if 1 <= mon <= 12 and 2020 <= yr <= 2045:
                last_day = calendar.monthrange(yr, mon)[1]
                d = _safe_date(yr, mon, last_day)
                if d:
                    found.append(d.isoformat())

    # Deduplicate preserving order
    seen = set()
    unique = []
    for item in found:
        if item not in seen:
            seen.add(item)
            unique.append(item)
    return unique


def _extract_quantity_and_unit(text: str):
    # First check explicit Quantity / Net Wt / Pack Size lines
    for line in text.splitlines():
        if re.search(r"\b(qty|quantity|net\s*wt|net\s*weight|weight|pack\s*size)\b", line, re.IGNORECASE):
            m = re.search(
                r"\b(\d+(?:\.\d+)?)\s*(kg|g|gm|gms|ml|ltr|litres|liters|pcs|pack|packs|L)\b",
                line,
                re.IGNORECASE,
            )
            if m:
                qty = float(m.group(1))
                raw_unit = m.group(2).lower()
                unit_map = {
                    "gm": "g", "gms": "g", "ltr": "L", "l": "L",
                    "litres": "L", "liters": "L", "packs": "pack",
                }
                return qty, unit_map.get(raw_unit, raw_unit)

    m = re.search(
        r"\b(\d+(?:\.\d+)?)\s*(kg|g|gm|gms|ml|ltr|litres|liters|L|pcs|pack|packs)\b",
        text,
        re.IGNORECASE,
    )
    if not m:
        return None, None
    qty = float(m.group(1))
    raw_unit = m.group(2).lower()
    unit_map = {
        "gm": "g",
        "gms": "g",
        "ltr": "L",
        "l": "L",
        "litres": "L",
        "liters": "L",
        "packs": "pack",
    }
    return qty, unit_map.get(raw_unit, raw_unit)


def _guess_food_category(name: str) -> str:
    low = (name or "").lower()
    if any(k in low for k in ("milk", "curd", "yogurt", "paneer", "cheese", "butter", "ghee", "lassi")):
        return "Dairy"
    if any(k in low for k in ("tomato", "onion", "potato", "carrot", "peas", "spinach", "palak", "capsicum", "cucumber", "veg")):
        return "Vegetables"
    if any(k in low for k in ("apple", "banana", "mango", "orange", "grape", "fruit", "berry")):
        return "Fruits"
    if any(k in low for k in ("bread", "rice", "atta", "flour", "wheat", "oats", "poha", "suji", "rava", "dal", "lentil", "roti")):
        return "Grains"
    if any(k in low for k in ("biscuit", "chip", "snack", "chocolate", "cookie", "namkeen", "cake", "rusk", "noodle", "maggi", "bhujia", "jam")):
        return "Snacks"
    if any(k in low for k in ("juice", "tea", "coffee", "water", "soda", "cola", "drink")):
        return "Beverages"
    if any(k in low for k in ("chicken", "egg", "fish", "mutton", "prawn", "meat")):
        return "Meat and Seafood"
    return "Other"


def _guess_food_brand(name: str) -> str | None:
    low = (name or "").lower()
    known = [
        ("mother dairy", "Mother Dairy"),
        ("amul", "Amul"),
        ("britannia", "Britannia"),
        ("aashirvaad", "Aashirvaad"),
        ("tata sampann", "Tata Sampann"),
        ("tata", "Tata"),
        ("mdh", "MDH"),
        ("maggi", "Maggi"),
        ("parle", "Parle"),
        ("fortune", "Fortune"),
        ("kissan", "Kissan"),
        ("haldiram", "Haldiram's"),
        ("nestle", "Nestle"),
    ]
    for k, display in known:
        if k in low:
            return display
    return None


def _guess_product_name(lines: list[str]) -> tuple[str, str]:
    """
    Guess product name from OCR lines and return (name, confidence).
    Returns ('', 'none') if no plausible name found, or 'low'/'medium'.
    """
    skip_words = (
        "exp", "mfg", "mfd", "pkd", "best before", "use by", "use before",
        "consume", "sell by", "valid", "batch", "mrp", "net wt", "net weight",
        "pack size", "ingredients", "fssai", "nutritional", "care", "customer",
        "email", "contact", "complaint", "manufactured", "packed", "marketed",
        "product name", "barcode", "code 128", "sample code", "not a retail",
        "demo data", "fictional", "livescan", "foodloop", "page ", "print at",
    )
    for line in lines:
        # Handle "DECODED TEXT: AMUL TONED MILK" cleanly
        m_dec = re.match(r"^\s*decoded\s*text\s*:\s*(.+)$", line, re.IGNORECASE)
        if m_dec:
            dec_name = re.sub(r"[^A-Za-z0-9\s&'-]", " ", m_dec.group(1)).strip()
            dec_name = re.sub(r"\s+", " ", dec_name)
            if len(dec_name) >= 3:
                return dec_name.title(), "medium"
            continue

        # Strip leading item index like "01 Amul Toned Milk"
        stripped = re.sub(r"^\s*\d{1,2}\s+(?=[A-Za-z]{2,})", "", line)
        clean = re.sub(r"[^A-Za-z0-9\s&'-]", " ", stripped).strip()
        clean = re.sub(r"\s+", " ", clean)
        if len(clean) < 4 or len(clean) > 55:
            continue
        low = clean.lower()
        if any(w in low for w in skip_words):
            continue
        words = [w for w in clean.split() if any(c.isalpha() for c in w)]
        # Reject noisy OCR gibberish made only of tiny 1-3 letter fragments
        if not words or max(len(w) for w in words) < 4:
            continue
        alpha_count = sum(c.isalpha() for c in clean)
        digit_count = sum(c.isdigit() for c in clean)
        if alpha_count < 4:
            continue
        # Reject or downgrade batch-code-like tokens (high digit ratio or mixed alphanum codes)
        if digit_count > 0 and digit_count >= alpha_count * 0.4:
            continue
        has_alnum_code = any(
            any(c.isalpha() for c in w) and any(c.isdigit() for c in w)
            for w in clean.split()
        )
        if has_alnum_code:
            return clean.title(), "low"
        # Clean multi-word alphabetic name is medium; single word is low
        conf = "medium" if len(words) >= 2 and digit_count == 0 else "low"
        return clean.title(), conf
    return "", "none"


def parse_ocr_text(raw_text: str) -> dict:
    """
    Parse OCR-extracted label text for product name, MFG date, expiry/best-before/use-by/use-before date,
    and quantity. Never mistakes MFG/PKD dates for expiry dates.
    """
    if not raw_text or not raw_text.strip():
        return {
            "product_name": "",
            "name_confidence": "none",
            "mfg_date": None,
            "expiry_date": None,
            "date_type": "Expiry",
            "candidate_dates": [],
            "quantity": None,
            "unit": None,
            "confidence": "none",
            "needs_manual_expiry": True,
            "message": "No readable text found. Please enter the expiry date manually.",
        }

    all_global_dates = sorted(set(_extract_dates_from_fragment(raw_text)))

    lines = [ln.strip() for ln in raw_text.splitlines() if ln.strip()]
    mfg_dates = []
    expiry_candidates = []  # list of (date_iso, date_type, confidence)
    detected_exp_type = None

    for idx, line in enumerate(lines):
        low = line.lower()
        # Wider window (-1 to +4 lines) to handle padded boxes and unaligned label printing
        start_i = max(0, idx - 1)
        end_i = min(len(lines), idx + 5)
        window = " ".join(lines[start_i:end_i])

        is_mfg_line = any(re.search(rf"\b{kw}\b", low) for kw in MFG_KEYWORDS)
        matched_exp = None
        for kw, dtype in EXPIRY_KEYWORDS:
            if re.search(rf"(?<![a-z]){re.escape(kw)}(?![a-z])", low):
                matched_exp = dtype
                detected_exp_type = detected_exp_type or dtype
                break

        if matched_exp:
            # Check current line + next 2 lines first; only fall back to previous line if non-MFG
            forward_window = " ".join(lines[idx:end_i])
            dates = _extract_dates_from_fragment(forward_window)
            if not dates:
                dates = [d for d in _extract_dates_from_fragment(window) if d not in mfg_dates]
            if is_mfg_line and len(dates) >= 2:
                sorted_d = sorted(dates)
                mfg_dates.append(sorted_d[0])
                expiry_candidates.append((sorted_d[-1], matched_exp, "high"))
            elif not is_mfg_line and dates:
                sorted_d = sorted(dates)
                # If there are multiple dates globally on the package and this window only caught the earlier one,
                # defer to the global chronological check so we don't pick MFG as Expiry.
                if len(sorted_d) == 1 and len(all_global_dates) >= 2 and sorted_d[0] < all_global_dates[-1]:
                    continue
                if len(sorted_d) >= 2:
                    mfg_dates.append(sorted_d[0])
                expiry_candidates.append((sorted_d[-1], matched_exp, "high"))
        elif is_mfg_line:
            forward_window = " ".join(lines[idx:end_i])
            dates = _extract_dates_from_fragment(forward_window)
            mfg_dates.extend(dates)

    # Check relative shelf-life statements like "Best before 6 months from manufacture"
    if not expiry_candidates and mfg_dates:
        rel_match = re.search(
            r"(?:best before|use before|use by|consume within)\s+(\d+)\s+(day|days|month|months|year|years)",
            raw_text,
            re.IGNORECASE,
        )
        if rel_match:
            amount = int(rel_match.group(1))
            unit_word = rel_match.group(2).lower()
            base_mfg = date.fromisoformat(min(mfg_dates))
            days_add = (
                amount * 365
                if "year" in unit_word
                else amount * 30
                if "month" in unit_word
                else amount
            )
            computed = base_mfg + timedelta(days=days_add)
            expiry_candidates.append((computed.isoformat(), "Best Before", "medium"))

    # Global fallback: handle dates anywhere on the package (even when MFG/EXP labels are missing)
    if not expiry_candidates:
        today_iso = date.today().isoformat()
        all_dates = sorted(set(_extract_dates_from_fragment(raw_text)))
        if len(all_dates) >= 2:
            earliest = all_dates[0]
            latest = all_dates[-1]
            if earliest not in mfg_dates and latest > earliest:
                mfg_dates.append(earliest)
            if latest > earliest:
                conf = "high" if detected_exp_type else ("medium" if latest >= today_iso else "low")
                expiry_candidates.append((latest, detected_exp_type or "Expiry", conf))
        elif len(all_dates) == 1:
            only_date = all_dates[0]
            if only_date not in mfg_dates:
                if detected_exp_type:
                    conf = "medium" if only_date >= today_iso else "low"
                    expiry_candidates.append((only_date, detected_exp_type, conf))
                elif only_date >= today_iso:
                    expiry_candidates.append((only_date, "Expiry", "medium"))

    chosen_expiry = None
    chosen_type = detected_exp_type or "Expiry"
    confidence = "none"
    needs_manual = True

    if expiry_candidates:
        expiry_candidates.sort(
            key=lambda x: {"high": 3, "medium": 2, "low": 1}.get(x[2], 0),
            reverse=True,
        )
        chosen_expiry, chosen_type, confidence = expiry_candidates[0]
        needs_manual = confidence == "low"

    qty, unit = _extract_quantity_and_unit(raw_text)
    product_name, name_confidence = _guess_product_name(lines)

    if chosen_expiry and not needs_manual:
        message = f"Detected {chosen_type} date ({chosen_expiry}). Please review and confirm before saving."
    elif len(all_global_dates) >= 2 and not chosen_expiry:
        message = "Multiple dates detected without clear labels. Please confirm which date is the expiry date."
    else:
        message = "Expiry date not visible or uncertain. Turn the package around, adjust the camera, or enter it manually."

    return {
        "product_name": product_name,
        "name_confidence": name_confidence,
        "mfg_date": mfg_dates[0] if mfg_dates else None,
        "expiry_date": chosen_expiry,
        "date_type": chosen_type,
        "candidate_dates": all_global_dates,
        "quantity": qty,
        "unit": unit,
        "confidence": confidence,
        "needs_manual_expiry": needs_manual,
        "message": message,
    }


def _parse_gs1_yymmdd(yymmdd: str) -> str | None:
    if not re.fullmatch(r"\d{6}", yymmdd):
        return None
    yy = int(yymmdd[:2])
    mm = int(yymmdd[2:4])
    dd = int(yymmdd[4:6])
    year = 2000 + yy
    if not (1 <= mm <= 12):
        return None
    if dd == 0:
        dd = calendar.monthrange(year, mm)[1]
    d = _safe_date(year, mm, dd)
    return d.isoformat() if d else None


def _map_openfoodfacts_category(tags: list[str] | None) -> str:
    if not tags:
        return "Other"
    joined = " ".join(tags).lower()
    if any(k in joined for k in ("dairy", "milk", "cheese", "yogurt", "butter", "curd")):
        return "Dairy"
    if any(k in joined for k in ("vegetable", "tomato", "potato", "onion")):
        return "Vegetables"
    if any(k in joined for k in ("fruit", "apple", "banana", "mango", "berry")):
        return "Fruits"
    if any(k in joined for k in ("cereal", "grain", "rice", "bread", "pasta", "oat", "flour")):
        return "Grains"
    if any(k in joined for k in ("snack", "biscuit", "chip", "chocolate", "cookie", "sweet")):
        return "Snacks"
    if any(k in joined for k in ("beverage", "drink", "juice", "tea", "coffee", "soda")):
        return "Beverages"
    if any(k in joined for k in ("meat", "fish", "seafood", "chicken", "poultry")):
        return "Meat and Seafood"
    return "Other"


def _lookup_openfoodfacts(code: str) -> dict:
    try:
        url = (
            f"https://world.openfoodfacts.org/api/v2/product/{code}.json"
            "?fields=product_name,product_name_en,brands,quantity,categories_tags"
        )
        resp = requests.get(
            url,
            headers={"User-Agent": "FoodLoop/1.0 (community food waste reduction)"},
            timeout=4,
        )
        if resp.status_code != 200:
            return {}
        payload = resp.json()
        if payload.get("status") != 1:
            return {}
        prod = payload.get("product") or {}
        raw_name = (prod.get("product_name_en") or prod.get("product_name") or "").strip()
        brand = (prod.get("brands") or "").split(",")[0].strip()
        full_name = (
            f"{brand} {raw_name}".strip()
            if brand and raw_name and brand.lower() not in raw_name.lower()
            else (raw_name or brand)
        )
        if not full_name:
            return {}
        qty_str = prod.get("quantity") or ""
        qty, unit = _extract_quantity_and_unit(qty_str)
        category = _map_openfoodfacts_category(prod.get("categories_tags"))
        return {
            "product_name": full_name,
            "brand": brand or None,
            "quantity": qty,
            "unit": unit,
            "category": category,
        }
    except Exception:
        return {}


def _lookup_upcitemdb(code: str) -> dict:
    try:
        resp = requests.get(
            f"https://api.upcitemdb.com/prod/trial/lookup?upc={code}",
            headers={"User-Agent": "FoodLoop/1.0"},
            timeout=4,
        )
        if resp.status_code != 200:
            return {}
        payload = resp.json()
        items = payload.get("items") or []
        if not items:
            return {}
        item = items[0]
        title = (item.get("title") or "").strip()
        brand = (item.get("brand") or "").strip()
        if not title:
            return {}
        qty, unit = _extract_quantity_and_unit(title)
        cat_raw = (item.get("category") or "").lower()
        category = _map_openfoodfacts_category([cat_raw]) if cat_raw else "Other"
        return {
            "product_name": title,
            "brand": brand or None,
            "quantity": qty,
            "unit": unit,
            "category": category,
        }
    except Exception:
        return {}


def lookup_product_by_barcode(gtin: str) -> dict:
    """
    Look up product name, brand, quantity, and category from Open Food Facts
    and UPCitemdb using GTIN/EAN/UPC. Fails gracefully if offline or not found.
    """
    if not gtin or not re.fullmatch(r"\d{8,14}", gtin):
        return {}

    candidates = [gtin]
    if len(gtin) == 12:
        candidates.append(f"0{gtin}")
    elif len(gtin) == 13 and gtin.startswith("0"):
        candidates.append(gtin[1:])

    for code in candidates:
        res = _lookup_openfoodfacts(code)
        if res.get("product_name"):
            return res

    for code in candidates:
        res = _lookup_upcitemdb(code)
        if res.get("product_name"):
            return res

    return {}


def parse_barcode(raw_code: str, lookup_product: bool = True) -> dict:
    """
    Parse EAN-13, UPC-A, or GS1-128 / GS1 DataMatrix / QR codes.
    Recognises GS1 AI 01 (GTIN), 15 (Best Before), 17 (Expiry Date).
    Optionally looks up product details from Open Food Facts when GTIN is present.
    Never invents an expiry date for plain retail barcodes.
    """
    code = (raw_code or "").strip()
    if not code:
        return {
            "raw_code": "",
            "format": "unknown",
            "gtin": None,
            "product_name": None,
            "category": None,
            "quantity": None,
            "unit": None,
            "expiry_date": None,
            "date_type": None,
            "has_expiry": False,
            "message": "No barcode data received.",
        }

    clean = code.replace("\x1d", "").replace("(", "").replace(")", "")

    gtin = None
    expiry_date = None
    mfg_date = None
    date_type = None

    m_gtin_paren = re.search(r"\(01\)(\d{14})", code)
    m_mfg_paren = re.search(r"\(11\)(\d{6})", code)
    m_exp_paren = re.search(r"\(17\)(\d{6})", code)
    m_bb_paren = re.search(r"\(15\)(\d{6})", code)

    if m_gtin_paren:
        gtin = m_gtin_paren.group(1)
    if m_mfg_paren:
        mfg_date = _parse_gs1_yymmdd(m_mfg_paren.group(1))
    if m_exp_paren:
        expiry_date = _parse_gs1_yymmdd(m_exp_paren.group(1))
        date_type = "Expiry"
    elif m_bb_paren:
        expiry_date = _parse_gs1_yymmdd(m_bb_paren.group(1))
        date_type = "Best Before"

    if not gtin and re.match(r"^01(\d{14})", clean):
        gtin = clean[2:16]
        rest = clean[16:]
        m_11 = re.search(r"11(\d{6})", rest)
        m_17 = re.search(r"17(\d{6})", rest)
        m_15 = re.search(r"15(\d{6})", rest)
        if m_11 and not mfg_date:
            mfg_date = _parse_gs1_yymmdd(m_11.group(1))
        if m_17:
            expiry_date = _parse_gs1_yymmdd(m_17.group(1))
            date_type = "Expiry"
        elif m_15:
            expiry_date = _parse_gs1_yymmdd(m_15.group(1))
            date_type = "Best Before"

    barcode_format = "GS1" if (gtin or expiry_date) else "QR / Text"
    if re.fullmatch(r"\d{13}", code):
        barcode_format = "EAN-13"
        gtin = code
    elif re.fullmatch(r"\d{12}", code):
        barcode_format = "UPC-A"
        gtin = code
    elif re.fullmatch(r"\d{8}", code):
        barcode_format = "EAN-8"
        gtin = code

    product_info = lookup_product_by_barcode(gtin) if (lookup_product and gtin) else {}
    product_name = product_info.get("product_name")

    # Support Code 128 / QR text barcodes that encode the product name directly
    # (e.g. "AMUL TONED MILK", "TATA SALT", "DECODED TEXT: BRITANNIA BROWN BREAD").
    if (
        not product_name
        and not gtin
        and not re.match(r"^https?://", code, re.IGNORECASE)
        and re.search(r"[A-Za-z]{2,}", code)
    ):
        cleaned_text = re.sub(r"^\s*decoded\s*text\s*:\s*", "", code, flags=re.IGNORECASE).strip()
        cleaned_text = re.sub(r"\s+", " ", cleaned_text)
        if cleaned_text and len(cleaned_text) <= 80:
            product_name = cleaned_text.title()
            barcode_format = "CODE_128"
            product_info = {
                "product_name": product_name,
                "brand": _guess_food_brand(product_name),
                "category": _guess_food_category(product_name),
            }

    has_expiry = expiry_date is not None
    if has_expiry and product_name:
        message = f"Found \"{product_name}\" with GS1 {date_type} date ({expiry_date})."
    elif has_expiry:
        message = f"Recognised GS1 {date_type} date ({expiry_date})."
    elif product_name:
        message = f"Found product \"{product_name}\" ({barcode_format}). Now point camera at the EXP / Use By date."
    else:
        message = "Retail barcode detected (no expiry date encoded). Please photograph the product label or enter the product name and expiry date manually."

    return {
        "raw_code": code,
        "format": barcode_format,
        "gtin": gtin,
        "product_name": product_name,
        "name_confidence": "high" if product_name else "none",
        "brand": product_info.get("brand"),
        "category": product_info.get("category"),
        "quantity": product_info.get("quantity"),
        "unit": product_info.get("unit"),
        "mfg_date": mfg_date,
        "expiry_date": expiry_date,
        "date_type": date_type,
        "has_expiry": has_expiry,
        "message": message,
    }


def extract_label_with_gemini(
    image_bytes: bytes, mime_type: str, api_key: str
) -> dict:
    """
    Optional AI Vision fallback using Gemini Flash for blurry or curved product labels.
    Returns the same schema as parse_ocr_text.
    """
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured.")

    b64_img = base64.b64encode(image_bytes).decode("utf-8")
    prompt = (
        "Read this food package label carefully, even if slightly blurry or angled. "
        "Extract ONLY what is visibly printed as JSON with keys: "
        "product_name (string or null — ONLY the actual food product name, NEVER consumer care lines, addresses, FSSAI, or batch numbers), "
        "brand (string or null), mfg_date (YYYY-MM-DD or null), "
        "expiry_date (YYYY-MM-DD or null), date_type ('Expiry' | 'Use By' | 'Best Before'), "
        "quantity (number or null), unit (string or null). "
        "Pay close attention to EXP, EXPIRY, USE BY, BEST BEFORE, BB, and distinguish them from MFG, MFD, PKD. "
        "If expiry_date is not clearly visible, return null for expiry_date."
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
                    {"inline_data": {"mime_type": mime_type, "data": b64_img}},
                ]
            }
        ],
        "generationConfig": {"responseMimeType": "application/json"},
    }
    try:
        resp = requests.post(url, json=payload, timeout=15)
    except requests.Timeout as exc:
        raise RuntimeError("Gemini Vision request timed out.") from exc

    if resp.status_code == 429:
        raise RuntimeError("Gemini API quota exceeded. Falling back to local OCR.")
    resp.raise_for_status()
    data = resp.json()
    raw_json = data["candidates"][0]["content"]["parts"][0]["text"]
    parsed = json.loads(raw_json)

    def _norm_gemini_date(val) -> str | None:
        if not val or not isinstance(val, str):
            return None
        v = val.strip()
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
            return v
        extracted = _extract_dates_from_fragment(v)
        return extracted[0] if extracted else None

    exp = _norm_gemini_date(parsed.get("expiry_date"))
    mfg = _norm_gemini_date(parsed.get("mfg_date"))
    dtype = parsed.get("date_type") or "Expiry"
    if dtype not in ("Expiry", "Use By", "Best Before"):
        dtype = "Expiry"

    pname = (parsed.get("product_name") or "").strip()

    return {
        "product_name": pname,
        "name_confidence": "high" if pname else "none",
        "needs_manual_name": not bool(pname),
        "brand": (parsed.get("brand") or "").strip(),
        "mfg_date": mfg,
        "expiry_date": exp,
        "date_type": dtype,
        "candidate_dates": [exp] if exp else [],
        "quantity": parsed.get("quantity"),
        "unit": parsed.get("unit"),
        "confidence": "high" if exp else "none",
        "needs_manual_expiry": not bool(exp),
        "message": (
            f"AI Vision detected {dtype} date ({exp}). Please review and confirm."
            if exp
            else "AI Vision could not read an expiry date. Please enter it manually."
        ),
    }


def _extract_pdf_text_streams(pdf_bytes: bytes) -> str:
    """
    Pure-Python extractor for embedded PDF text operators (`(...) Tj` and `[...] TJ`)
    across uncompressed and FlateDecode streams. Requires zero third-party PDF packages.
    """
    import zlib

    chunks: list[str] = []
    # Find stream ... endstream blocks
    for m in re.finditer(rb"stream\r?\n(.*?)\r?\n?endstream", pdf_bytes, re.DOTALL):
        raw_stream = m.group(1)
        data = raw_stream
        try:
            data = zlib.decompress(raw_stream)
        except Exception:
            pass
        text_stream = data.decode("latin-1", errors="ignore")
        # Collect text per line/BT block while joining TJ array segments on the same line
        for op in re.finditer(
            r"\[((?:[^\[\]]|\([^()]*\))*)\]\s*TJ|\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj|(?:Td|TD|T\*|Tm)\b",
            text_stream,
        ):
            if op.group(1) is not None:
                parts = [
                    p.replace("\\(", "(").replace("\\)", ")").replace("\\\\", "\\")
                    for p in re.findall(r"\(([^()\\]*(?:\\.[^()\\]*)*)\)", op.group(1))
                ]
                joined = "".join(parts).strip()
                if joined:
                    chunks.append(joined)
            elif op.group(2) is not None:
                s = (
                    op.group(2)
                    .replace("\\(", "(")
                    .replace("\\)", ")")
                    .replace("\\\\", "\\")
                    .strip()
                )
                if s:
                    chunks.append(s)
    return "\n".join(chunks)


def parse_label_sheet_text(raw_text: str) -> list[dict]:
    """
    Parse text containing one or multiple product label cards (such as FoodLoop Demo Labels PDF)
    into structured product items with name, brand, category, quantity, unit, mfg_date, expiry_date.
    """
    raw_lines = [ln.strip() for ln in (raw_text or "").splitlines() if ln.strip()]
    if not raw_lines:
        return []

    # Merge isolated 2-digit index tokens like "01" followed by "Amul Toned Milk"
    lines: list[str] = []
    i = 0
    while i < len(raw_lines):
        cur = raw_lines[i]
        if (
            re.fullmatch(r"(?:0?\d|1\d|2\d)", cur)
            and i + 1 < len(raw_lines)
            and re.match(r"^[A-Za-z]{2,}", raw_lines[i + 1])
        ):
            lines.append(f"{cur} {raw_lines[i + 1]}")
            i += 2
            continue
        lines.append(cur)
        i += 1

    # Segment into blocks whenever we see a numbered label header like "01 Amul Toned Milk"
    # or a fallback "PACK SIZE:" / "DECODED TEXT:" boundary if numbered headers aren't present.
    blocks: list[list[str]] = []
    current: list[str] = []
    for ln in lines:
        if re.match(r"^(?:0?\d{1,2}|1\d|2\d)\s+[A-Za-z]{2,}", ln) and not re.search(
            r"\b(page|of|date|20\d{2})\b", ln, re.IGNORECASE
        ):
            if current:
                blocks.append(current)
            current = [ln]
        elif current:
            current.append(ln)
    if current:
        blocks.append(current)

    # If no numbered cards were detected, try single-label parse_ocr_text
    if not blocks:
        single = parse_ocr_text(raw_text)
        if single.get("product_name") or single.get("expiry_date"):
            pname = single.get("product_name") or ""
            return [
                {
                    "product_name": pname,
                    "name_confidence": single.get("name_confidence") or "low",
                    "brand": _guess_food_brand(pname) or "",
                    "category": _guess_food_category(pname) if pname else "Other",
                    "quantity": single.get("quantity") or 1,
                    "unit": single.get("unit") or "pcs",
                    "mfg_date": single.get("mfg_date") or "",
                    "expiry_date": single.get("expiry_date") or "",
                    "date_type": single.get("date_type") or "Expiry",
                    "barcode": pname.upper() if pname else "",
                }
            ]
        return []

    parsed_items: list[dict] = []
    seen_names: set[str] = set()
    for blk in blocks:
        header_raw = blk[0]
        header_clean = re.sub(r"^\d{1,2}\s+", "", header_raw).strip()
        blk_text = "\n".join(blk)

        # Look for DECODED TEXT inside block as authoritative Code 128 barcode text
        dec_match = re.search(r"decoded\s*text\s*:\s*([^\n]+)", blk_text, re.IGNORECASE)
        barcode_val = dec_match.group(1).strip() if dec_match else header_clean.upper()

        ocr_res = parse_ocr_text("\n".join(blk[1:]) if len(blk) > 1 else blk_text)
        name = header_clean or ocr_res.get("product_name") or (barcode_val.title() if barcode_val else "")
        if not name or name.lower() in seen_names:
            continue
        seen_names.add(name.lower())

        qty, unit = _extract_quantity_and_unit(blk_text)
        parsed_items.append(
            {
                "product_name": name,
                "name_confidence": "high",
                "brand": _guess_food_brand(name) or "",
                "category": _guess_food_category(name),
                "quantity": qty or ocr_res.get("quantity") or 1,
                "unit": unit or ocr_res.get("unit") or "pcs",
                "mfg_date": ocr_res.get("mfg_date") or "",
                "expiry_date": ocr_res.get("expiry_date") or "",
                "date_type": ocr_res.get("date_type") or "Expiry",
                "barcode": barcode_val,
            }
        )
    return parsed_items


def extract_label_sheet(
    file_bytes: bytes, mime_type: str, api_key: str = "", raw_text: str = ""
) -> list[dict]:
    """
    Extract 1..N product labels from an uploaded PDF or image sheet.
    1. Tries text extraction first (PDF text streams or provided OCR text).
    2. Falls back to Gemini Vision (`application/pdf` or `image/*`) if needed and configured.
    """
    if raw_text and raw_text.strip():
        items = parse_label_sheet_text(raw_text)
        if items:
            return items

    if mime_type == "application/pdf" or file_bytes[:4] == b"%PDF":
        pdf_text = _extract_pdf_text_streams(file_bytes)
        if pdf_text.strip():
            items = parse_label_sheet_text(pdf_text)
            if items:
                return items

    if api_key:
        b64_data = base64.b64encode(file_bytes).decode("utf-8")
        prompt = (
            "Extract ALL food product labels from this PDF or image as JSON with key 'items' "
            "(an array of objects). Each object must have: product_name (string), brand (string or null), "
            "category ('Dairy'|'Vegetables'|'Fruits'|'Grains'|'Snacks'|'Beverages'|'Meat and Seafood'|'Other'), "
            "quantity (number), unit (string), mfg_date (YYYY-MM-DD or null), expiry_date (YYYY-MM-DD or null), "
            "date_type ('Expiry'|'Use By'|'Best Before'), barcode (string or null — include Code 128 decoded text if shown). "
            "Convert DD/MM/YYYY dates to YYYY-MM-DD. Extract every label across all pages."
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
                        {"inline_data": {"mime_type": mime_type or "application/pdf", "data": b64_data}},
                    ]
                }
            ],
            "generationConfig": {"responseMimeType": "application/json"},
        }
        try:
            resp = requests.post(url, json=payload, timeout=25)
            if resp.status_code == 200:
                raw_json = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
                parsed = json.loads(raw_json)
                out = []
                for it in parsed.get("items") or []:
                    pname = (it.get("product_name") or "").strip()
                    if not pname:
                        continue
                    exp_raw = it.get("expiry_date")
                    mfg_raw = it.get("mfg_date")
                    exp = (
                        exp_raw
                        if (isinstance(exp_raw, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", exp_raw.strip()))
                        else (_extract_dates_from_fragment(str(exp_raw or "")) or [""])[0]
                    )
                    mfg = (
                        mfg_raw
                        if (isinstance(mfg_raw, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", mfg_raw.strip()))
                        else (_extract_dates_from_fragment(str(mfg_raw or "")) or [""])[0]
                    )
                    out.append(
                        {
                            "product_name": pname,
                            "name_confidence": "high",
                            "brand": (it.get("brand") or _guess_food_brand(pname) or "").strip(),
                            "category": it.get("category") or _guess_food_category(pname),
                            "quantity": float(it.get("quantity") or 1),
                            "unit": (it.get("unit") or "pcs").strip() or "pcs",
                            "mfg_date": mfg,
                            "expiry_date": exp,
                            "date_type": it.get("date_type") if it.get("date_type") in ("Expiry", "Use By", "Best Before") else "Expiry",
                            "barcode": (it.get("barcode") or pname.upper()).strip(),
                        }
                    )
                if out:
                    return out
        except Exception:
            pass

    return []
