from flask import Blueprint, current_app, jsonify, request, make_response
from google.oauth2 import id_token as google_id_token
from google.auth.transport import requests as google_requests
from models import db
from models.user import User
from utils.auth import create_session_token, get_current_user

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")


def _is_google_configured(client_id: str) -> bool:
    return bool(
        client_id
        and client_id != "your-google-client-id.apps.googleusercontent.com"
        and ".apps.googleusercontent.com" in client_id
    )


@auth_bp.route("/config", methods=["GET"])
def auth_config():
    client_id = current_app.config.get("GOOGLE_CLIENT_ID", "")
    configured = _is_google_configured(client_id)
    return jsonify(
        {
            "google_configured": configured,
            "google_client_id": client_id if configured else None,
        }
    )


@auth_bp.route("/google", methods=["POST"])
def google_login():
    client_id = current_app.config.get("GOOGLE_CLIENT_ID", "")
    if not _is_google_configured(client_id):
        return (
            jsonify(
                {
                    "error": "Google OAuth is not configured on the backend. Set a valid GOOGLE_CLIENT_ID in backend/.env."
                }
            ),
            503,
        )

    data = request.get_json(silent=True) or {}
    credential = data.get("credential")
    if not credential:
        return jsonify({"error": "Missing Google ID token credential."}), 400

    try:
        idinfo = google_id_token.verify_oauth2_token(
            credential, google_requests.Request(), client_id
        )
    except ValueError as exc:
        return jsonify({"error": f"Invalid Google ID token: {str(exc)}"}), 401
    except Exception:
        return (
            jsonify({"error": "Unable to verify Google token with Google servers."}),
            502,
        )

    google_sub = idinfo.get("sub")
    email = idinfo.get("email")
    name = idinfo.get("name") or (email.split("@")[0] if email else "FoodLoop User")
    picture = idinfo.get("picture")

    if not google_sub or not email:
        return jsonify({"error": "Google token missing required user claims."}), 400

    user = User.query.filter_by(google_id=google_sub).first()
    if not user:
        user = User.query.filter_by(email=email).first()
        if user:
            user.google_id = google_sub
            user.name = name
            user.profile_image = picture
        else:
            user = User(
                google_id=google_sub,
                name=name,
                email=email,
                profile_image=picture,
            )
            db.session.add(user)
    else:
        user.name = name
        if picture:
            user.profile_image = picture

    db.session.commit()

    token = create_session_token(user.id)
    resp = make_response(jsonify({"user": user.to_dict(), "message": "Signed in successfully."}))
    resp.set_cookie(
        current_app.config["SESSION_COOKIE_NAME"],
        token,
        max_age=int(current_app.config["SESSION_LIFETIME"].total_seconds()),
        httponly=current_app.config["SESSION_COOKIE_HTTPONLY"],
        samesite=current_app.config["SESSION_COOKIE_SAMESITE"],
        secure=current_app.config["SESSION_COOKIE_SECURE"],
        path="/",
    )
    return resp, 200


@auth_bp.route("/me", methods=["GET"])
def me():
    user = get_current_user()
    if not user:
        return jsonify({"error": "Not authenticated."}), 401
    return jsonify({"user": user.to_dict()}), 200


@auth_bp.route("/logout", methods=["POST"])
def logout():
    resp = make_response(jsonify({"message": "Logged out successfully."}))
    resp.delete_cookie(
        current_app.config["SESSION_COOKIE_NAME"],
        path="/",
        samesite=current_app.config["SESSION_COOKIE_SAMESITE"],
    )
    return resp, 200
