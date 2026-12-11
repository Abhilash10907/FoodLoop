import os
from flask import Flask, jsonify, send_from_directory
from flask_cors import CORS
from config import Config
from models import db


def create_app(config_class=Config):
    app = Flask(__name__, instance_relative_config=True)
    app.config.from_object(config_class)

    os.makedirs(app.instance_path, exist_ok=True)
    os.makedirs(app.config["UPLOAD_FOLDER"], exist_ok=True)

    db.init_app(app)

    allowed_origins = {app.config["FRONTEND_URL"]}
    if "localhost:3000" in app.config["FRONTEND_URL"]:
        allowed_origins.add("http://127.0.0.1:3000")

    CORS(
        app,
        resources={r"/api/*": {"origins": list(allowed_origins)}},
        supports_credentials=True,
    )

    from routes.auth import auth_bp
    from routes.items import items_bp
    from routes.alerts import alerts_bp
    from routes.recipes import recipes_bp
    from routes.donations import donations_bp
    from routes.stats import stats_bp
    from routes.scan import scan_bp
    from routes.receipts import receipts_bp
    from routes.expenses import expenses_bp

    app.register_blueprint(auth_bp)
    app.register_blueprint(items_bp)
    app.register_blueprint(alerts_bp)
    app.register_blueprint(recipes_bp)
    app.register_blueprint(donations_bp)
    app.register_blueprint(stats_bp)
    app.register_blueprint(scan_bp)
    app.register_blueprint(receipts_bp)
    app.register_blueprint(expenses_bp)

    @app.route("/api/health", methods=["GET"])
    def health():
        return jsonify({"status": "ok", "service": "FoodLoop API"}), 200

    @app.route("/uploads/<path:filename>", methods=["GET"])
    def serve_upload(filename):
        return send_from_directory(app.config["UPLOAD_FOLDER"], filename)

    @app.errorhandler(413)
    def file_too_large(_err):
        return jsonify({"error": "Uploaded file exceeds maximum allowed size."}), 413

    with app.app_context():
        db.create_all()
        from utils.migrations import run_migrations
        run_migrations(db.engine)

    return app
