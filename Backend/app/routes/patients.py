from flask import Blueprint, request, jsonify
from app.database import get_cursor
from datetime import datetime, date
import re
patients_bp = Blueprint('patients', __name__)

# ---------------------------
# Helpers
# ---------------------------
def _parse_dob(dob_str):
    if not dob_str:
        return None
    try:
        if "-" in dob_str:  # YYYY-MM-DD
            return datetime.strptime(dob_str, "%Y-%m-%d").date()
        if "/" in dob_str:  # MM/DD/YYYY
            return datetime.strptime(dob_str, "%m/%d/%Y").date()
    except ValueError:
        return "INVALID"
    return None


def _normalize_phone(p):
    return "".join(ch for ch in (p or "") if ch.isdigit())


def _fmt_dt(d):
    if isinstance(d, datetime):
        return d.strftime("%m/%d/%Y, %I:%M %p")
    if isinstance(d, date):
        return d.strftime("%m/%d/%Y")
    return d


# ---------------------------
# GET all patients
# ---------------------------
@patients_bp.route('/patients', methods=['GET'])
def get_patients():
    conn, cursor = get_cursor()
    try:
        cursor.execute("""
            SELECT id, first_name, last_name, email, phone, dob, created_on
            FROM patients
            ORDER BY id DESC
        """)
        rows = cursor.fetchall()
        patients = [
            {
                "id": r["id"],
                "first_name": r["first_name"],
                "last_name": r["last_name"],
                "email": r["email"],
                "phone": r["phone"],
                "dob": _fmt_dt(r["dob"]),
                "created_on": _fmt_dt(r["created_on"]),
            }
            for r in rows
        ]
        return jsonify(patients)
    finally:
        conn.close()


# ---------------------------
# CREATE patient
# ---------------------------
@patients_bp.route('/patients', methods=['POST'])
def create_patient():
    data = request.json or {}
    conn, cursor = get_cursor()
    try:
        
        

        first_name = (data.get("first_name")or "").strip()
        last_name = (data.get("last_name")or "").strip()
        email = (data.get("email")or "").strip()
        phone = (data.get("phone") or "").strip()
        dob = _parse_dob(data.get("dob"))
        name_pattern = re.compile(r"^[A-Za-z\s'-]+$")
        email_pattern = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")
        mobile_pattern = re.compile(r"^\d{7,15}$") 
        
        
        if not name_pattern.match(first_name):
            return jsonify ({"Error":"Name Letters only"})
        if not name_pattern.match(last_name):
            return jsonify ({"Error":"Letters only"})
        if not email_pattern.match(email):
            return jsonify ({"Error":"you@example.com"})
        if not mobile_pattern.match(phone):
            return jsonify({"Error":"Only Numbers"})
        if dob == "INVALID":
            return jsonify({"error": "Invalid date format. Use YYYY-MM-DD or MM/DD/YYYY"}), 400
        cursor.execute("""
            INSERT INTO patients (first_name, last_name, email, phone, dob, created_on)
            VALUES (%s, %s, %s, %s, %s, %s)
            RETURNING id
        """, (
            first_name,
            last_name,
            email,
            _normalize_phone(phone),
            dob if isinstance(dob, (str, datetime)) else None,
            datetime.utcnow()
        ))
        
        result = cursor.fetchone()
        if not result:
            raise Exception("NO ID returned from insert")
        
        new_id = result["id"] if isinstance(result, dict) else result[0]
        conn.commit()

        cursor.execute("""
            SELECT id, first_name, last_name, email, phone, dob, created_on
              FROM patients WHERE id = %s
        """, (new_id,))
        row = cursor.fetchone()
        
        patient = {
            "id": row["id"],
            "first_name": row["first_name"],
            "last_name": row["last_name"],
            "email": row["email"],
            "phone": row["phone"],
            "dob": _fmt_dt(row["dob"]),
            "created_on": _fmt_dt(row["created_on"]),
        }
        return jsonify(patient), 201
       
    except Exception as e:
        conn.rollback()
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()

# ---------------------------
# UPDATE patient (sync USERS)
# ---------------------------
@patients_bp.route('/patients/<int:patient_id>', methods=['PUT'])
def update_patient(patient_id):
    data = request.json or {}
    conn, cursor = get_cursor()
    try:
        dob = _parse_dob(data.get("dob"))
        if dob == "INVALID":
            return jsonify({"error": "Invalid date format"}), 400

        first_name = (data.get("first_name") or "").strip()
        last_name = (data.get("last_name") or "").strip()
        email = (data.get("email") or "").strip()
        phone = _normalize_phone(data.get("phone"))

        # 1) Update PATIENTS
        cursor.execute("""
            UPDATE patients
               SET first_name = %s, last_name = %s, email = %s, phone = %s, dob = %s
             WHERE id = %s
        """, (first_name, last_name, email, phone, dob, patient_id))

        # 2) Sync USERS
        cursor.execute("""
            UPDATE users
               SET first_name = %s, last_name = %s, email = %s, mobile_phone = %s
             WHERE email = %s OR mobile_phone = %s
        """, (first_name, last_name, email, phone, email, phone))

        conn.commit()

        cursor.execute("""
            SELECT id, first_name, last_name, email, phone, dob, created_on
              FROM patients WHERE id = %s
        """, (patient_id,))
        row = cursor.fetchone()
        if not row:
            return jsonify({"error": "Patient not found after update"}), 404

        patient = {
            "id": row["id"],
            "first_name": row["first_name"],
            "last_name": row["last_name"],
            "email": row["email"],
            "phone": row["phone"],
            "dob": _fmt_dt(row["dob"]),
            "created_on": _fmt_dt(row["created_on"]),
        }
        return jsonify(patient)
    except Exception as e:
        conn.rollback()
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()


# ---------------------------
# GET single patient
# ---------------------------
@patients_bp.route('/patients/<int:patient_id>', methods=['GET'])
def get_patient(patient_id):
    conn, cursor = get_cursor()
    try:
        cursor.execute("""
            SELECT id, first_name, last_name, email, phone, dob, created_on
              FROM patients WHERE id = %s
        """, (patient_id,))
        row = cursor.fetchone()
        if not row:
            return jsonify({"error": "Patient not found"}), 404

        patient = {
            "id": row["id"],
            "first_name": row["first_name"],
            "last_name": row["last_name"],
            "email": row["email"],
            "phone": row["phone"],
            "dob": _fmt_dt(row["dob"]),
            "created_on": _fmt_dt(row["created_on"]),
        }
        return jsonify(patient)
    finally:
        conn.close()


# ---------------------------
# DELETE patient
# ---------------------------
@patients_bp.route('/patients/<int:patient_id>', methods=['DELETE'])
def delete_patient(patient_id):
    conn, cursor = get_cursor()
    try:
        cursor.execute("DELETE FROM patients WHERE id = %s", (patient_id,))
        conn.commit()
        return jsonify({"message": "Patient deleted successfully"})
    finally:
        conn.close()
