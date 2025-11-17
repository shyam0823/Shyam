# app/__init__.py
import os
import logging
from flask import Flask, send_from_directory, jsonify
from flask_jwt_extended import JWTManager
from flask_cors import CORS
from dotenv import load_dotenv
from logging.handlers import RotatingFileHandler

# Load .env first
load_dotenv()

# Import Blueprints
from .routes.login import login_bp
from .routes.user import users_bp
from .routes.analytics import analytics_bp
from .routes.patients import patients_bp
from .routes.locations import locations_bp
from .customer import customer_bp
from .routes.profile import profile_bp
from .routes.logout import logout_bp
from .routes.Appointment import Appointment_bp
from .routes.homepage import forgot_bp, homepage_bp
from .routes.exports import bp_exports, bp_export_compat
from .routes.export_csv import bp_export_csv
from .routes.forgot_password import forgot_password_route_bp
from .routes.customer_homepage import Customer_bp
from .routes.data import data_bp
from .routes.Save_branding import branding_bp


DEBUG = True

# Load environment variables and JWT secret
try:
    from .database import SECRET_KEY  # if provided there
except Exception:
    SECRET_KEY = os.environ.get("SECRET_KEY", "change-me")

jwt = JWTManager()

# ======================================================================================
#   APP FACTORY
# ======================================================================================
def create_app():
    app = Flask(
        __name__,
        static_folder=os.path.join(os.path.dirname(__file__), "..", "Frontend", "dist"),
        static_url_path=""
    )

    # -------------------------------------------------------------------------
    # CONFIGURATION
    # -------------------------------------------------------------------------
    app_secret = os.environ.get("SECRET_KEY", SECRET_KEY or "change-me")
    app.config["SECRET_KEY"] = app_secret
    app.config["JWT_SECRET_KEY"] = app_secret

    # Read tokens from Authorization: Bearer <token>
    app.config["JWT_TOKEN_LOCATION"] = ["headers"]
    app.config["JWT_HEADER_NAME"] = "Authorization"
    app.config["JWT_HEADER_TYPE"] = "Bearer"

    # (Optional) SQLAlchemy-style DSN kept for parity; not used by this profile module
    app.config["SQLALCHEMY_DATABASE_URI"] = (
        f"postgresql+psycopg2://{os.getenv('DB_USER')}:{os.getenv('DB_PASSWORD')}"
        f"@{os.getenv('DB_HOST')}:{os.getenv('DB_PORT', 5432)}/{os.getenv('DB_NAME')}"
        f"?sslmode={os.getenv('DB_SSLMODE', 'require')}"
    )
    app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

    # -------------------------------------------------------------------------
    # JWT + CORS
    # -------------------------------------------------------------------------
    jwt.init_app(app)
    CORS(
        app,
        origins=[
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:5174",
            "http://127.0.0.1:5174",
            "https://gianewfrontend.onrender.com",
        ],
        methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization"],
        expose_headers=["Authorization", "Content-Disposition"],
        supports_credentials=True,
    )

    # Friendlier JWT errors → 401 (instead of 422)
    @jwt.unauthorized_loader
    def _unauth(msg):
        return jsonify({"error": "Unauthorized", "detail": msg}), 401

    @jwt.invalid_token_loader
    def _invalid(msg):
        return jsonify({"error": "Invalid token", "detail": msg}), 401

    @jwt.expired_token_loader
    def _expired(jwt_header, jwt_payload):
        return jsonify({"error": "Token expired"}), 401

    # -------------------------------------------------------------------------
    # LOGGING
    # -------------------------------------------------------------------------
    log_dir = os.path.join(os.path.dirname(__file__), "logs")
    os.makedirs(log_dir, exist_ok=True)

    app_log = RotatingFileHandler(
        os.path.join(log_dir, "app.log"), maxBytes=2_000_000, backupCount=5
    )
    app_log.setLevel(logging.INFO)
    app_log.setFormatter(logging.Formatter("%(asctime)s [%(levelname)s] - %(message)s"))

    error_log = RotatingFileHandler(
        os.path.join(log_dir, "error.log"), maxBytes=2_000_000, backupCount=5
    )
    error_log.setLevel(logging.ERROR)
    error_log.setFormatter(
        logging.Formatter("%(asctime)s [%(levelname)s] - %(message)s [in %(pathname)s:%(lineno)d]")
    )

    app.logger.addHandler(app_log)
    app.logger.addHandler(error_log)
    app.logger.setLevel(logging.INFO)

    # -------------------------------------------------------------------------
    # BLUEPRINTS
    # -------------------------------------------------------------------------
    app.register_blueprint(login_bp)
    app.register_blueprint(users_bp)
    app.register_blueprint(forgot_password_route_bp)
    app.register_blueprint(patients_bp)
    app.register_blueprint(analytics_bp, url_prefix="/home/analytics")
    app.register_blueprint(locations_bp)
    app.register_blueprint(logout_bp)
    app.register_blueprint(Appointment_bp)

    # Register forgot under /api (keeps previous behaviour for forgot-password endpoints)
    app.register_blueprint(forgot_bp, url_prefix="/api")

    # Register customer, profile, customer homepage and other blueprints
    app.register_blueprint(customer_bp)
    app.register_blueprint(profile_bp)
    app.register_blueprint(Customer_bp)

    # Mount data API under /api (endpoints available at /api/data)
    app.register_blueprint(data_bp, url_prefix="/api")

    app.register_blueprint(bp_exports)
    app.register_blueprint(bp_export_compat)
    app.register_blueprint(bp_export_csv, url_prefix="/exports/forms")

    # IMPORTANT: register homepage_bp under /api so endpoints like /api/home/forms
    # are served by the real handlers that query your database (not by demo stubs).
    app.register_blueprint(homepage_bp, url_prefix="/api")

    app.register_blueprint(branding_bp)

    # -------------------------------------------------------------------------
    # STATIC FILES & FRONTEND
    # -------------------------------------------------------------------------
    forms_path = os.path.join(os.path.dirname(__file__), "static", "forms")

    @app.route("/static/forms/<path:filename>")
    def serve_forms(filename):
        return send_from_directory(forms_path, filename)

    @app.route("/", defaults={"path": ""})
    @app.route("/<path:path>")
    def serve_frontend(path):
        target = os.path.join(app.static_folder, path)
        if path != "" and os.path.exists(target):
            return send_from_directory(app.static_folder, path)
        return send_from_directory(app.static_folder, "index.html")

    # -------------------------------------------------------------------------
    # ROUTE MAP PRINT (for debugging)
    # -------------------------------------------------------------------------
    print("\n=== ROUTE MAP ===")
    for rule in sorted(app.url_map.iter_rules(), key=lambda r: r.rule):
        methods = ",".join(sorted(m for m in rule.methods if m not in ("HEAD", "OPTIONS")))
        print(f"{methods:10s} -> {rule.rule}")
    print("=== END MAP ===\n")
    app.logger.info("Flask app started successfully.")
    return app
