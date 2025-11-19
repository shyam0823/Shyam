# UPDATED app/__init__.py
# (Full file with corrected blueprint registration — no lines skipped)

import os
import logging
from flask import Flask, send_from_directory, jsonify, current_app
from flask_jwt_extended import JWTManager
from flask_cors import CORS
from dotenv import load_dotenv
from logging.handlers import RotatingFileHandler

# adjust this absolute path if your backend folder is elsewhere
ENV_PATH = r"C:\Users\Shyam\New\GIA Homecare Services\Backend\.env"

# load the explicit path first, then a fallback to default locations
load_dotenv(ENV_PATH)
load_dotenv()   # idempotent, safe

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
from .routes.patient_practitioners_bp import patient_practitioners_bp

# Optional forms management blueprint
try:
    from .routes.forms_manage_bp import forms_manage_bp
except Exception:
    forms_manage_bp = None

# Optional patient API blueprints
try:
    from .routes.api_patient import api_patient_bp
except Exception:
    api_patient_bp = None

try:
    from .routes.patient_actions import patient_actions_bp
except Exception:
    patient_actions_bp = None

DEBUG = True

# Load environment variables and JWT secret
try:
    from .database import SECRET_KEY
except Exception:
    SECRET_KEY = os.environ.get("SECRET_KEY", "change-me")

jwt = JWTManager()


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

    app.config["JWT_TOKEN_LOCATION"] = ["headers"]
    app.config["JWT_HEADER_NAME"] = "Authorization"
    app.config["JWT_HEADER_TYPE"] = "Bearer"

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
            "http://127.0.0.1:5000",
        ],
        methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization"],
        expose_headers=["Authorization", "Content-Disposition"],
        supports_credentials=True,
    )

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
    # ENV CHECK (log whether critical email creds are present in this process)
    # -------------------------------------------------------------------------
    app.logger.info(
        "ENV CHECK: SENDER_EMAIL present=%s, SENDER_PASSWORD present=%s",
        bool(os.getenv("SENDER_EMAIL")), bool(os.getenv("SENDER_PASSWORD"))
    )

    # -------------------------------------------------------------------------
    # Temporary debug endpoint (returns booleans only; does NOT return secrets)
    # Remove this in production if you prefer not to expose it.
    # -------------------------------------------------------------------------
    @app.route("/_debug/env", methods=["GET"])
    def _debug_env():
        return jsonify({
            "SENDER_EMAIL_set": bool(os.getenv("SENDER_EMAIL")),
            "SENDER_PASSWORD_set": bool(os.getenv("SENDER_PASSWORD")),
            "SMTP_HOST": os.getenv("SMTP_HOST") or "(default smtp.gmail.com)",
            "SMTP_PORT": os.getenv("SMTP_PORT") or "(default 587)"
        })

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

    app.register_blueprint(forgot_bp, url_prefix="/api")
    app.register_blueprint(customer_bp)
    app.register_blueprint(profile_bp)
    app.register_blueprint(Customer_bp)
    app.register_blueprint(data_bp, url_prefix="/api")

    app.register_blueprint(bp_exports)
    app.register_blueprint(bp_export_compat)
    app.register_blueprint(bp_export_csv, url_prefix="/exports/forms")

    app.register_blueprint(homepage_bp, url_prefix="/api")
    app.register_blueprint(branding_bp)

    app.register_blueprint(patient_practitioners_bp, url_prefix="/api")

    if forms_manage_bp is not None:
        app.register_blueprint(forms_manage_bp, url_prefix="/api")
    else:
        app.logger.warning("forms_manage_bp not imported — /api/patients/*forms endpoints unavailable.")

    # ---------------------------------------------------------------------
    # FIXED PATIENT BLUEPRINT REGISTRATION (NO MORE /api/api/... BUG)
    # ---------------------------------------------------------------------

    if api_patient_bp is not None:
        try:
            app.register_blueprint(api_patient_bp, url_prefix="/api")
            app.logger.info("Registered api_patient_bp under /api")
        except Exception:
            try:
                app.register_blueprint(api_patient_bp)
                app.logger.info("Registered api_patient_bp without prefix (fallback)")
            except Exception:
                app.logger.exception("Failed to register api_patient_bp")

    if patient_actions_bp is not None:
        try:
            app.register_blueprint(patient_actions_bp)
            app.logger.info("Registered patient_actions_bp WITHOUT url_prefix (correct)")
        except Exception:
            try:
                app.register_blueprint(patient_actions_bp, url_prefix="/api")
                app.logger.info("Registered patient_actions_bp under /api (fallback)")
            except Exception:
                app.logger.exception("Failed to register patient_actions_bp")
    else:
        app.logger.info("No patient-related blueprint found")

    # -------------------------------------------------------------------------
    # STATIC + FRONTEND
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
    # ROUTE MAP PRINT
    # -------------------------------------------------------------------------
    print("\n=== ROUTE MAP ===")
    for rule in sorted(app.url_map.iter_rules(), key=lambda r: r.rule):
        methods = ",".join(sorted(m for m in rule.methods if m not in ("HEAD", "OPTIONS")))
        print(f"{methods:10s} -> {rule.rule}")
    print("=== END MAP ===\n")
    app.logger.info("Flask app started successfully.")

    return app
