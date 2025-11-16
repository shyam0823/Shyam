from flask import Blueprint, request, jsonify
import os
from app.database import get_cursor

branding_bp = Blueprint("branding", __name__)

UPLOAD_FOLDER = "uploads"
os.makedirs(UPLOAD_FOLDER, exist_ok=True)

@branding_bp.route("/save-branding", methods=["POST"])
def save_branding():
    practice_name = request.form.get("practice_name")
    practice_email = request.form.get("practice_email")
    reply_to_email = request.form.get("reply_to_email")
    logo = request.files.get("logo")

    logo_path = None
    if logo:
        logo_path = os.path.join(UPLOAD_FOLDER, logo.filename)
        logo.save(logo_path)

    conn, cursor = get_cursor()

    # Check if record already exists
    cursor.execute("SELECT id FROM branding_settings LIMIT 1")
    existing = cursor.fetchone()

    if existing:
        cursor.execute("""
            UPDATE branding_settings
            SET brand_name=%s,
                email_from_address=%s,
                email_reply_to=%s,
                logo_url=COALESCE(%s, logo_url),
                update_on=NOW()
            WHERE id=%s
        """, (practice_name, practice_email, reply_to_email, logo_path, existing["id"]))
    else:
        cursor.execute("""
            INSERT INTO branding_settings (brand_name, email_from_address, email_reply_to, logo_url, update_on)
            VALUES (%s, %s, %s, %s, NOW())
        """, (practice_name, practice_email, reply_to_email, logo_path))

    conn.commit()
    cursor.close()
    conn.close()

    return jsonify({"message": "Branding saved successfully!"})


@branding_bp.route("/get-branding", methods=["GET"])
def get_branding():
    conn, cursor = get_cursor()
    cursor.execute("""
        SELECT brand_name, email_from_address, email_reply_to, logo_url
        FROM branding_settings 
        LIMIT 1
    """)
    row = cursor.fetchone()
    cursor.close()
    conn.close()

    if not row:
        return jsonify({"message": "No branding found"}), 404

    
    return jsonify({
        "practice_name": row["brand_name"],
        "practice_email":row["email_from_address"],
        "reply_to_email":row["email_reply_to"],
        "logo_path":row["logo_url"]
    })