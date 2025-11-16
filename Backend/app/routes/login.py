# app/routes/login.py
from flask import Blueprint, request, jsonify
import re
import traceback
import datetime as dt
from dotenv import load_dotenv

# ✅ Flask-JWT-Extended tokens work with @jwt_required()
from flask_jwt_extended import create_access_token

# services
from ..services.login_service import login_user, register_user, register_patient

load_dotenv()  # load .env early

login_bp = Blueprint("login", __name__)

def _claims_from_user(user: dict) -> dict:
    """
    Additional claims to include in the JWT so you can read them via get_jwt().
    """
    return {
        "email": user.get("email"),
        "role": user.get("role_group") or "User",
    }

# -------------------------
# Login
# -------------------------
@login_bp.route("/login", methods=["POST"])
def login():
    try:
        data = request.get_json(force=True) or {}
        email = (data.get("email") or "").strip()
        password = (data.get("password") or "").strip()

        if not email or not password:
            return jsonify({"status": "fail", "message": "Email and password are required"}), 400

        result, error, status = login_user(email, password)
        if error:
            return jsonify({"status": "fail", "message": error}), int(status or 400)

        user = (result or {}).get("user") or {}
        if not user:
            return jsonify({"status": "fail", "message": "User not found"}), 404

        role = (user.get("role_group") or "User")

        # Proper JWT for flask-jwt-extended
        token = create_access_token(
            identity=user.get("id"),  # numeric user id is fine
            additional_claims=_claims_from_user({
                "email": user.get("email") or result.get("email") or email,
                "role_group": role
            }),
            expires_delta=dt.timedelta(hours=12),
        )

        redirect_url = "/admin/dashboard" if str(role).lower() == "admin" else "/customer/home"

        return jsonify({
            "status": "success",
            "message": "Login successful",
            "token": token,
            "user": {
                "id": user.get("id"),
                "first_name": user.get("first_name"),
                "last_name": user.get("last_name"),
                "email": user.get("email") or result.get("email") or email,
                "mobile_number": user.get("mobile_number") or user.get("phone"),
                "role_group": role,
                "patient_id": user.get("patient_id"),
            },
            "redirect_url": redirect_url
        }), 200

    except Exception as e:
        print("Login Error:", repr(e))
        traceback.print_exc()
        return jsonify({"status": "fail", "message": "Internal server error"}), 500


# -------------------------
# Register (Admins → users; others → patients)
# -------------------------
@login_bp.route("/register", methods=["POST"])
def register():
    try:
        data = request.get_json(force=True) or {}

        email = (data.get("email") or "").strip()
        password = (data.get("password") or "").strip()
        first_name = (data.get("first_name") or "").strip()
        last_name = (data.get("last_name") or "").strip()
        mobile_number = (data.get("mobile_number") or "").strip()
        default_location = (data.get("default_location") or "").strip()
        role_group_raw = (data.get("role_group") or "user").strip().lower()
        admin_code = (data.get("admin_code") or "").strip()

        # basic validation
        missing = [f for f in ["email", "password", "first_name", "last_name", "mobile_number"] if not data.get(f)]
        if missing:
            return jsonify({"status": "fail", "message": f"Missing fields: {', '.join(missing)}"}), 400

        if not re.match(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$", email):
            return jsonify({"status": "fail", "message": "Invalid email format"}), 400
        if len(password) < 6:
            return jsonify({"status": "fail", "message": "Password must be at least 6 characters"}), 400

        is_admin = (role_group_raw == "admin" and admin_code == "Admin1234")

        if is_admin:
            # Admins -> users table (service uses scrypt)
            result, error, status = register_user(
                email=email,
                password=password,
                first_name=first_name,
                last_name=last_name,
                mobile_phone=mobile_number,
                default_location=default_location,
                admin_code=admin_code,
                role_group="Admin",
            )
            if error:
                return jsonify({"status": "fail", "message": error}), int(status or 400)

            new_user = {
                "id": (result.get("user", {}) or {}).get("id"),
                "email": email,
                "role_group": "Admin",
            }
            token = create_access_token(
                identity=new_user["id"],
                additional_claims=_claims_from_user(new_user),
                expires_delta=dt.timedelta(hours=12),
            )

            return jsonify({
                "status": "success",
                "message": "Registration successful",
                "token": token,
                "user": {
                    "id": new_user["id"],
                    "first_name": first_name,
                    "last_name": last_name,
                    "email": email,
                    "mobile_number": mobile_number,
                    "role_group": "Admin",
                },
                "redirect_url": "/admin/dashboard",
            }), 201

        # Non-admins -> patients table (service uses scrypt)
        result, error, status = register_patient(
            email=email,
            password=password,
            first_name=first_name,
            last_name=last_name,
            mobile_phone=mobile_number,
            dob=None,
        )
        if error:
            return jsonify({"status": "fail", "message": error}), int(status or 400)

        new_patient = {
            "id": (result.get("patient", {}) or {}).get("id"),
            "email": email,
            "role_group": "User",
        }
        token = create_access_token(
            identity=new_patient["id"],
            additional_claims=_claims_from_user(new_patient),
            expires_delta=dt.timedelta(hours=12),
        )

        return jsonify({
            "status": "success",
            "message": "Registration successful",
            "token": token,
            "user": {
                "id": new_patient["id"],
                "first_name": first_name,
                "last_name": last_name,
                "email": email,
                "mobile_number": mobile_number,
                "role_group": "User",
            },
            "redirect_url": "/customer/home",
        }), 201

    except Exception as e:
        print("Register Error:", repr(e))
        traceback.print_exc()
        return jsonify({"status": "fail", "message": "Registration failed"}), 500
