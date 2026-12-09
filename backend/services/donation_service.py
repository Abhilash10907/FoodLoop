from datetime import date, datetime, timezone
from models import db
from models.donation import (
    Donation,
    DonationRequest,
    VALID_DONATION_STATUSES,
    VALID_REQUEST_STATUSES,
)
from models.food_item import FoodItem, VALID_CATEGORIES
from services.expiry_service import compute_expiry_info
from services.inventory_service import log_activity
from utils.validators import parse_iso_date, parse_positive_float


def list_donations(
    current_user_id: int,
    search: str = "",
    category: str = "",
    status: str = "",
    mine_only: bool = False,
):
    query = Donation.query
    if mine_only:
        query = query.filter_by(user_id=current_user_id)
    if category and category != "All":
        query = query.filter_by(category=category)
    if status and status != "all":
        query = query.filter_by(status=status)
    if search:
        like_term = f"%{search.strip()}%"
        query = query.filter(
            db.or_(
                Donation.food_name.ilike(like_term),
                Donation.pickup_location.ilike(like_term),
            )
        )

    donations = query.order_by(Donation.created_at.desc()).all()
    return [
        d.to_dict(include_requests=(d.user_id == current_user_id), current_user_id=current_user_id)
        for d in donations
    ]


def create_donation(user_id: int, data: dict) -> dict:
    if not data.get("safety_confirmed"):
        raise ValueError(
            "You must confirm that the food is suitable, unspoiled, and safe to share."
        )

    food_item_id = data.get("food_item_id")
    linked_item = None
    if food_item_id is not None:
        linked_item = FoodItem.query.filter_by(
            id=int(food_item_id), user_id=user_id
        ).first()
        if not linked_item:
            raise LookupError("Linked food item not found in your inventory.")
        expiry_info = compute_expiry_info(linked_item.expiry_date)
        if expiry_info["expiry_status"] == "expired":
            raise ValueError(
                "Expired food cannot be listed for community donation."
            )

    # Also check explicit expiry_date if provided
    if data.get("expiry_date"):
        exp_date = parse_iso_date(data["expiry_date"], "expiry_date")
        if compute_expiry_info(exp_date)["expiry_status"] == "expired":
            raise ValueError(
                "Expired food cannot be listed for community donation."
            )

    food_name = (
        data.get("food_name") or (linked_item.name if linked_item else "")
    ).strip()
    if not food_name:
        raise ValueError("Food name is required.")

    category = (
        data.get("category") or (linked_item.category if linked_item else "Other")
    ).strip()
    if category == "Medicine":
        raise ValueError("Medicines cannot be listed for community food donation.")
    if category not in VALID_CATEGORIES:
        raise ValueError("Invalid category.")

    quantity = parse_positive_float(
        data.get("quantity", linked_item.quantity if linked_item else 1),
        "quantity",
    )
    unit = (
        data.get("unit") or (linked_item.unit if linked_item else "pcs")
    ).strip() or "pcs"

    pickup_location = (data.get("pickup_location") or "").strip()
    if not pickup_location:
        raise ValueError("Pickup location is required.")

    availability_date = parse_iso_date(
        data.get("availability_date") or date.today().isoformat(),
        "availability_date",
    )

    donation = Donation(
        user_id=user_id,
        food_item_id=linked_item.id if linked_item else None,
        food_name=food_name,
        category=category,
        quantity=quantity,
        unit=unit,
        pickup_location=pickup_location,
        pickup_notes=(data.get("pickup_notes") or "").strip() or None,
        availability_date=availability_date,
        image_path=(data.get("image_path") or (linked_item.image_path if linked_item else None)),
        safety_confirmed=True,
        status="available",
    )
    db.session.add(donation)
    log_activity(
        user_id=user_id,
        action="donated",
        item_name=food_name,
        category=category,
        quantity=quantity,
        details=f"Listed {quantity} {unit} for community donation at {pickup_location}",
    )
    db.session.commit()
    return donation.to_dict(include_requests=True, current_user_id=user_id)


def get_donation_detail(donation_id: int, current_user_id: int) -> dict:
    donation = Donation.query.get(donation_id)
    if not donation:
        raise LookupError("Donation listing not found.")
    return donation.to_dict(
        include_requests=(donation.user_id == current_user_id),
        current_user_id=current_user_id,
    )


def update_donation(donation_id: int, user_id: int, data: dict) -> dict:
    donation = Donation.query.get(donation_id)
    if not donation:
        raise LookupError("Donation listing not found.")
    if donation.user_id != user_id:
        raise PermissionError("Only the donor can modify this listing.")

    if "status" in data:
        new_status = data["status"]
        if new_status not in VALID_DONATION_STATUSES:
            raise ValueError("Invalid donation status.")
        donation.status = new_status
        if new_status == "collected":
            if donation.food_item and donation.food_item.consumed_at is None:
                donation.food_item.consumed_at = datetime.now(timezone.utc)
            log_activity(
                user_id=user_id,
                action="donation_collected",
                item_name=donation.food_name,
                category=donation.category,
                quantity=donation.quantity,
                details=f"Donation of {donation.food_name} marked as collected",
            )

    if "pickup_location" in data:
        loc = (data["pickup_location"] or "").strip()
        if not loc:
            raise ValueError("Pickup location cannot be empty.")
        donation.pickup_location = loc

    if "pickup_notes" in data:
        donation.pickup_notes = (data["pickup_notes"] or "").strip() or None

    db.session.commit()
    return donation.to_dict(include_requests=True, current_user_id=user_id)


def request_donation(donation_id: int, requester_id: int, message: str = "") -> dict:
    donation = Donation.query.get(donation_id)
    if not donation:
        raise LookupError("Donation listing not found.")
    if donation.user_id == requester_id:
        raise ValueError("You cannot request your own donation listing.")
    if donation.status != "available":
        raise ValueError("This donation is no longer available for requests.")

    existing = DonationRequest.query.filter_by(
        donation_id=donation_id, requester_id=requester_id
    ).first()
    if existing:
        raise ValueError("You have already expressed interest in this donation.")

    req = DonationRequest(
        donation_id=donation_id,
        requester_id=requester_id,
        message=(message or "").strip() or "I would love to pick this up!",
        status="pending",
    )
    db.session.add(req)
    log_activity(
        user_id=requester_id,
        action="donation_requested",
        item_name=donation.food_name,
        category=donation.category,
        quantity=donation.quantity,
        details=f"Requested {donation.food_name} from {donation.donor.name if donation.donor else 'donor'}",
    )
    db.session.commit()
    return req.to_dict()


def update_donation_request(
    donation_id: int, request_id: int, donor_id: int, new_status: str
) -> dict:
    donation = Donation.query.get(donation_id)
    if not donation:
        raise LookupError("Donation listing not found.")
    if donation.user_id != donor_id:
        raise PermissionError("Only the donor can manage donation requests.")
    if new_status not in VALID_REQUEST_STATUSES:
        raise ValueError("Invalid request status.")

    req = DonationRequest.query.filter_by(
        id=request_id, donation_id=donation_id
    ).first()
    if not req:
        raise LookupError("Donation request not found.")

    req.status = new_status
    if new_status == "accepted":
        donation.status = "reserved"
    elif new_status == "collected":
        donation.status = "collected"
    db.session.commit()
    return donation.to_dict(include_requests=True, current_user_id=donor_id)
