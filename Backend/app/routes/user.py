from flask import Blueprint, request, jsonify
from app.database import get_cursor
from datetime import datetime
from werkzeug.security import generate_password_hash
import traceback
from psycopg2.extras import RealDictCursor

users_bp = Blueprint("users", __name__)

# --------------------------
# Get all users
@users_bp.route("/users", methods=["GET"])
def list_users():
    try:
        conn, cursor = get_cursor()
        cursor.execute("""
            SELECT
                id,
                first_name,
                last_name,
                email,
                mobile_phone,
                role_group,
                default_location,
                is_active,
                last_login,
                created_on
            FROM users
            ORDER BY id ASC
        """)
 
        # ✅ Fetch all rows
        rows = cursor.fetchall()
        print("Raw rows:", rows)
        columns = [desc[0] for desc in cursor.description]
 
        # ✅ Convert each row into a dictionary
        users = []
        for row in rows:
            record = dict(row)
            record["last_login"] = (
                record["last_login"].strftime("%Y-%m-%d %H:%M:%S")
                if record["last_login"]
                else None
            )
            record["created_on"] = (
                record["created_on"].strftime("%Y-%m-%d %H:%M:%S")
                if record["created_on"]
                else None
            )
            record["is_active"] = bool(record["is_active"])
            users.append(record)
        cursor.close()
        conn.close()
        return jsonify(users), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500
 
# --------------------------
# Create a new user
# --------------------------
@users_bp.route("/users", methods=["POST"])
def create_user():
    conn, cursor = get_cursor()
    try:
        data = request.json or {}

        # Validate required fields
        required_fields = ["first_name", "last_name", "email", "mobile_phone", "role_group"]
        for field in required_fields:
            if not data.get(field):
                return jsonify({"error": f"Missing field: {field}"}), 400

        # Hash password (default "changeme" if not provided)
        raw_password = data.get("password", "changeme")
        password_hash = generate_password_hash(raw_password)
        # Check for duplicate email
        cursor.execute("SELECT COUNT(1) FROM users WHERE LOWER(email) = LOWER(%s)", (data["email"],))
        result = cursor.fetchone()
        if result["count"] >0:
            return jsonify({"error": "Email already exists"}), 409



        # ✅ PostgreSQL uses RETURNING id instead of SCOPE_IDENTITY()
        cursor.execute(
            """
            INSERT INTO users (first_name, last_name, mobile_phone, email, role_group,
                               default_location, is_active, created_on, password_hash)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING id
            """,
            (
                data["first_name"],
                data["last_name"],
                data["mobile_phone"],
                data["email"],
                data["role_group"],
                str(data.get("default_location")) if data.get("default_location") else None,
                bool(data.get("is_active", True)),
                datetime.utcnow(),
                password_hash,
            ),
        )
        result = cursor.fetchone()
        user_id = result["id"]

        # Insert user locations if provided
        location_ids = data.get("location_ids", [])
        for loc_id in location_ids:
            cursor.execute(
                "INSERT INTO user_locations (user_id, location_id) VALUES (%s, %s)",
                (user_id, loc_id),
            )

        conn.commit()
        return jsonify({"message": "User created successfully", "user_id": user_id}), 201

    
    except Exception as e:
        print("Exception:", repr(e))
        print(traceback.format_exc())
        conn.rollback()
        return jsonify({"error": str(e) or "Unknown error"}), 400
    finally:
        cursor.close()
        conn.close()

# --------------------------
# Get single user (for settings preload)
# --------------------------
@users_bp.route("/users/<int:user_id>", methods=["GET"])
def get_user(user_id):
    conn, cursor = get_cursor()
    try:
        cursor.execute(
            """
            SELECT id, first_name, last_name, email, mobile_phone, role_group,
                   default_location, is_active, last_login
            FROM users
            WHERE id = %s
            """,
            (user_id,),
        )
       
        row = cursor.fetchone()
        print("=" * 50)
        print(f"Looking for user_id: {user_id}")
        print(f"Raw row data: {row}")
        print(f"Row type: {type(row)}")
        if not row:
            return jsonify({"error": "user not found"}), 404

        columns = [col[0] for col in cursor.description]
        print(f"Columns: {columns}")
        user =  row if isinstance(row,dict) else dict(zip([c[0] for c in cursor.description], row))
        print(f"User dict: {user}")
        print("=" * 50)
        if user.get("last_login"):
            user["last_login"] = user["last_login"].strftime("%Y-%m-%d %H:%M:%S")
        
        # Ensure is_active is boolean
        user["is_active"] = bool(user.get("is_active", False))
        return jsonify(user), 200
    except Exception as e:
        print(f"Error in get_user: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500
    finally:
        cursor.close()
        conn.close()


# --------------------------
# Update user profile OR password
# --------------------------
@users_bp.route("/users/<int:user_id>", methods=["PUT"])
def update_user(user_id):
    conn, cursor = get_cursor()
    data = request.json or {}

    try:
        # ---- Branch 1: password-only update ----
        if "password" in data and (data.get("password") or "").strip():
            raw = data["password"].strip()
            if len(raw) < 8:
                return jsonify({"error": "Password must be at least 8 characters."}), 400

            password_hash = generate_password_hash(raw)
            cursor.execute(
                "UPDATE users SET password_hash = %s WHERE id = %s",
                (password_hash, user_id),
            )
            conn.commit()
            return jsonify({"message": "Password updated successfully"}), 200

        # ---- Branch 2: profile update ----
        first_name = (data.get("first_name") or "").strip()
        last_name  = (data.get("last_name")  or "").strip()
        email      = (data.get("email")      or "").strip()
        phone      = (data.get("mobile_phone") or data.get("phone") or "").strip()

        if not first_name or not email:
            return jsonify({"error": "first_name and email are required"}), 400

        cursor.execute(
            """
            UPDATE users
               SET first_name = %s, last_name = %s, email = %s, mobile_phone = %s
             WHERE id = %s
            """,
            (first_name, last_name, email, phone, user_id),
        )

        # Keep patients table in sync
        cursor.execute(
            """
            UPDATE patients
               SET first_name = %s, last_name = %s, email = %s, phone = %s
             WHERE email = %s OR phone = %s
            """,
            (first_name, last_name, email, phone, email, phone),
        )

        conn.commit()
        return jsonify({"message": "Profile updated successfully"}), 200

    except Exception as e:
        conn.rollback()
        return jsonify({"error": str(e)}), 400
    finally:
        cursor.close()
        conn.close()


