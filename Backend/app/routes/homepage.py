
from flask import Blueprint, request, jsonify, redirect, url_for
from email.message import EmailMessage
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from werkzeug.security import generate_password_hash, check_password_hash
from datetime import datetime
from flask import Blueprint, request, jsonify, current_app, redirect
import datetime as dtmod
import random, smtplib, ssl
import os
import traceback
import re
import uuid

# Use only the relative database import (avoid duplicate absolute+relative imports)
from ..database import get_cursor
try:
    # Prefer helpers if your database.py provides them
    from ..database import fetch_all as _db_fetch_all, execute_query as _db_execute_query
except Exception:
    _db_fetch_all = None
    _db_execute_query = None

# --------------------------------------------
# Fallback helpers if not provided by database.py
# --------------------------------------------
def fetch_all(query, params=None):
    """
    Execute a SELECT and return a list of dicts.
    Works with psycopg2. Closes the connection each call.
    """
    if _db_fetch_all:
        return _db_fetch_all(query, params)
    conn, cur = get_cursor()
    try:
        cur.execute(query, params or ())
        rows = cur.fetchall()
        cols = [d[0] for d in cur.description]
        out = [dict(zip(cols, r)) for r in rows]
        return out
    finally:
        try:
            cur.close()
        except Exception:
            pass
        conn.close()


def execute_query(query, params=None, commit=False, returning=False):
    """
    Execute INSERT/UPDATE/DELETE.
    If returning=True, returns cur.fetchone() after execute (use with ... RETURNING ...).
    Closes the connection each call.
    """
    if _db_execute_query:
        # database.py’s execute_query usually returns rowcount; we mimic returning if available there
        res = _db_execute_query(query, params or (), commit=commit)
        return res
    conn, cur = get_cursor()
    try:
        cur.execute(query, params or ())
        out = None
        if returning:
            out = cur.fetchone()
        if commit:
            conn.commit()
        return out if returning else cur.rowcount
    finally:
        try:
            cur.close()
        except Exception:
            pass
        conn.close()

# --------------------------------------------
# Blueprint Definitions
# --------------------------------------------
forgot_bp = Blueprint("forgot_password", __name__)
homepage_bp = Blueprint("homepage", __name__)  # needed for all @homepage_bp routes

# --------------------------------------------
# Configuration
# --------------------------------------------
OTP_LIFETIME_SECS = 60  # OTP expires in 60 seconds

SENDER_EMAIL = "vakashyamsundar8@gmail.com"
SENDER_PASSWORD = "jisstsmpagkraqdr"  # Gmail App Password (app password)
SMTP_HOST = "smtp.gmail.com"
SMTP_PORT_SSL = 465

# --------------------------------------------
# Helpers
# --------------------------------------------
def _now() -> datetime:
    return datetime.utcnow()

def _otp() -> str:
    """Generate a random 6-digit OTP."""
    return "".join(str(random.randint(0, 9)) for _ in range(6))

def _send_email_otp(to_email: str, code: str, portal_label: str):
    """Send OTP via Gmail SMTP."""
    subject = f"{portal_label} Password Reset OTP"
    body = (
        f"Your {portal_label} OTP is: {code}\n"
        f"This code expires in {OTP_LIFETIME_SECS} seconds.\n"
        "If you didn't request this, you can ignore this email."
    )
    msg = EmailMessage()
    msg["From"] = SENDER_EMAIL
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.set_content(body)

    ctx = ssl.create_default_context()
    with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT_SSL, context=ctx) as s:
        s.login(SENDER_EMAIL, SENDER_PASSWORD)
        s.send_message(msg)

def _find_user_id(cur, email_lower: str):
    cur.execute("SELECT id FROM users WHERE LOWER(email)=LOWER(%s)", (email_lower,))
    r = cur.fetchone()
    return int(r[0]) if r else None

def _find_patient_id(cur, email_lower: str):
    cur.execute("SELECT id FROM patients WHERE LOWER(email)=LOWER(%s)", (email_lower,))
    r = cur.fetchone()
    return int(r[0]) if r else None

def _latest_reset(cur, email_lower: str, for_users: bool):
    """Fetch last OTP row."""
    if for_users:
        cur.execute("""
            SELECT id, otp_hash, expires_at, used
            FROM password_resets
            WHERE LOWER(email)=LOWER(%s) AND user_id IS NOT NULL
            ORDER BY id DESC
            LIMIT 1
        """, (email_lower,))
    else:
        cur.execute("""
            SELECT id, otp_hash, expires_at, used
            FROM password_resets
            WHERE LOWER(email)=LOWER(%s) AND patient_id IS NOT NULL
            ORDER BY id DESC
            LIMIT 1
        """, (email_lower,))
    return cur.fetchone()

def _insert_reset(conn, cur, email_lower: str, fk_id: int, for_users: bool):
    code = _otp()
    exp_dt = _now() + dtmod.timedelta(seconds=OTP_LIFETIME_SECS)
    otp_hash = generate_password_hash(code)

    if for_users:
        cur.execute("""
            INSERT INTO password_resets (email, user_id, otp_hash, expires_at, used)
            VALUES (%s, %s, %s, %s, FALSE)
        """, (email_lower, fk_id, otp_hash, exp_dt))
    else:
        cur.execute("""
            INSERT INTO password_resets (email, patient_id, otp_hash, expires_at, used)
            VALUES (%s, %s, %s, %s, FALSE)
        """, (email_lower, fk_id, otp_hash, exp_dt))

    conn.commit()
    return code, exp_dt

def _cooldown_json(email_lower: str, exp_dt: datetime, message: str):
    """JSON response during cooldown."""
    return jsonify({
        "status": "success",
        "message": message,
        "email": email_lower,
        "expires_in": max(0, int((exp_dt - _now()).total_seconds())),
        "server_expiry_epoch": int(exp_dt.timestamp())
    }), 200

# --------------------------------------------
# Routes: Forgot / Reset Password
# --------------------------------------------
@forgot_bp.route("/forgot-password", methods=["POST"])
def send_otp_users():
    """Send OTP to Admin/User."""
    data = request.get_json(silent=True) or {}
    email_lower = (data.get("email") or "").strip().lower()
    if not email_lower:
        return jsonify({"status": "fail", "message": "Email is required"}), 400

    conn, cur = get_cursor()
    try:
        user_id = _find_user_id(cur, email_lower)
        if not user_id:
            fake_exp = _now() + dtmod.timedelta(seconds=OTP_LIFETIME_SECS)
            return _cooldown_json(email_lower, fake_exp, "If the email exists, an OTP has been sent.")

        last = _latest_reset(cur, email_lower, for_users=True)
        if last:
            _, _, last_exp, last_used = last
            if not last_used and _now() < last_exp:
                return _cooldown_json(email_lower, last_exp, "OTP already sent. Please wait.")

        code, exp_dt = _insert_reset(conn, cur, email_lower, user_id, True)
        _send_email_otp(email_lower, code, "GIA Admin/User")

        return jsonify({
            "status": "success",
            "message": "OTP sent to your email.",
            "email": email_lower,
            "expires_in": OTP_LIFETIME_SECS,
            "server_expiry_epoch": int(exp_dt.timestamp())
        }), 200
    except Exception as e:
        return jsonify({"status": "fail", "message": str(e)}), 500
    finally:
        conn.close()

@forgot_bp.route("/forgot-password/patient", methods=["POST"])
def send_otp_patients():
    """Send OTP to Patient."""
    data = request.get_json(silent=True) or {}
    email_lower = (data.get("email") or "").strip().lower()
    if not email_lower:
        return jsonify({"status": "fail", "message": "Email is required"}), 400

    conn, cur = get_cursor()
    try:
        patient_id = _find_patient_id(cur, email_lower)
        if not patient_id:
            fake_exp = _now() + dtmod.timedelta(seconds=OTP_LIFETIME_SECS)
            return _cooldown_json(email_lower, fake_exp, "If the email exists, an OTP has been sent.")

        last = _latest_reset(cur, email_lower, for_users=False)
        if last:
            _, _, last_exp, last_used = last
            if not last_used and _now() < last_exp:
                return _cooldown_json(email_lower, last_exp, "OTP already sent. Please wait.")

        code, exp_dt = _insert_reset(conn, cur, email_lower, patient_id, False)
        _send_email_otp(email_lower, code, "Patient Portal")

        return jsonify({
            "status": "success",
            "message": "OTP sent to your email.",
            "email": email_lower,
            "expires_in": OTP_LIFETIME_SECS,
            "server_expiry_epoch": int(exp_dt.timestamp())
        }), 200
    except Exception as e:
        return jsonify({"status": "fail", "message": str(e)}), 500
    finally:
        conn.close()

@forgot_bp.route("/forgot-password/auto", methods=["POST"])
def send_otp_auto():
    """AUTO endpoint: Detects whether user or patient, sends OTP accordingly."""
    data = request.get_json(silent=True) or {}
    email_lower = (data.get("email") or "").strip().lower()
    if not email_lower:
        return jsonify({"status": "fail", "message": "Email is required"}), 400

    conn, cur = get_cursor()
    try:
        user_id = _find_user_id(cur, email_lower)
        patient_id = None
        target_for_users = False

        if user_id:
            target_for_users = True
        else:
            patient_id = _find_patient_id(cur, email_lower)
            if not patient_id:
                fake_exp = _now() + dtmod.timedelta(seconds=OTP_LIFETIME_SECS)
                return _cooldown_json(email_lower, fake_exp, "If the email exists, an OTP has been sent.")

        last = _latest_reset(cur, email_lower, for_users=target_for_users)
        if last:
            _, _, last_exp, last_used = last
            if not last_used and _now() < last_exp:
                return _cooldown_json(email_lower, last_exp, "OTP already sent. Please wait.")

        if target_for_users:
            code, exp_dt = _insert_reset(conn, cur, email_lower, user_id, True)
            _send_email_otp(email_lower, code, "GIA Admin/User")
        else:
            code, exp_dt = _insert_reset(conn, cur, email_lower, patient_id, False)
            _send_email_otp(email_lower, code, "Patient Portal")

        return jsonify({
            "status": "success",
            "message": "OTP sent to your email.",
            "email": email_lower,
            "expires_in": OTP_LIFETIME_SECS,
            "server_expiry_epoch": int(exp_dt.timestamp())
        }), 200
    except Exception as e:
        return jsonify({"status": "fail", "message": str(e)}), 500
    finally:
        conn.close()

@forgot_bp.route("/forgot-password/verify", methods=["POST"])
def verify_and_reset():
    """Verify OTP and reset password."""
    data = request.get_json(silent=True) or {}
    email_lower = (data.get("email") or "").strip().lower()
    otp_plain = (data.get("otp") or "").strip()
    new_password = (data.get("new_password") or "").strip()

    if not email_lower or not otp_plain or not new_password:
        return jsonify({"status": "fail", "message": "Email, OTP, and new_password are required"}), 400

    conn, cur = get_cursor()
    try:
        cur.execute("""
            SELECT id, otp_hash, expires_at, used, user_id, patient_id
            FROM password_resets
            WHERE LOWER(email)=LOWER(%s) AND used=FALSE
            ORDER BY id DESC
            LIMIT 1
        """, (email_lower,))
        row = cur.fetchone()

        if not row:
            return jsonify({"status": "fail", "message": "OTP not found or already used"}), 400

        pr_id, otp_hash, expires_at, used, user_id, patient_id = row
        if _now() > expires_at:
            return jsonify({"status": "fail", "message": "OTP expired"}), 400
        if not check_password_hash(otp_hash, otp_plain):
            return jsonify({"status": "fail", "message": "Incorrect OTP"}), 400

        pw_hash = generate_password_hash(new_password)
        if user_id:
            cur.execute("UPDATE users SET password_hash=%s WHERE id=%s", (pw_hash, user_id))
        elif patient_id:
            cur.execute("UPDATE patients SET password_hash=%s WHERE id=%s", (pw_hash, patient_id))
        else:
            return jsonify({"status": "fail", "message": "Invalid target"}), 400

        cur.execute("UPDATE password_resets SET used=TRUE WHERE id=%s", (pr_id,))
        conn.commit()
        return jsonify({"status": "success", "message": "Password updated. Please login again."}), 200
    except Exception as e:
        return jsonify({"status": "fail", "message": str(e)}), 500
    finally:
        conn.close()

# --------------------------------------------
# Routes: Home/Data & Forms (PostgreSQL compatible SQL)
# --------------------------------------------
@homepage_bp.route("/home/data_grouped", methods=["GET"])
def get_home_data_grouped():
    query = """
        WITH LatestSubmission AS (
            SELECT
                submission_id,
                form_id,
                patient_id,
                ROW_NUMBER() OVER (PARTITION BY form_id, patient_id ORDER BY submitted_at DESC) AS rn
            FROM FormSubmissions
        )
        SELECT
            p.id AS patient_id,
            CONCAT(p.first_name, ' ', p.last_name) AS patient_name,
            p.created_on,
            f.form_id,
            f.form_name,
            fs.status,
            fs.due_date,
            fs.email_sent,
            fs.sms_sent,
            fs.created AS form_created,
            fs.location,
            COUNT(ff.field_id) AS total_fields,
            COUNT(
                CASE
                    WHEN fr.response_value IS NOT NULL AND TRIM(fr.response_value) <> ''
                    THEN 1 END
            ) AS answered_fields,
            CAST(
                (100.0 * COUNT(
                    CASE
                        WHEN fr.response_value IS NOT NULL AND TRIM(fr.response_value) <> ''
                        THEN 1 END
                )) / NULLIF(COUNT(ff.field_id), 0) AS NUMERIC(5,2)
            ) AS completion_percentage
        FROM patients p
        LEFT JOIN form_status fs ON p.id = fs.patient_id
        LEFT JOIN forms f ON fs.form_id = f.form_id
        LEFT JOIN LatestSubmission ls ON ls.form_id = f.form_id AND ls.patient_id = p.id AND ls.rn = 1
        LEFT JOIN FormFields ff ON ff.form_id = f.form_id
        LEFT JOIN FormResponses fr ON fr.submission_id = ls.submission_id AND fr.field_id = ff.field_id
        GROUP BY
            p.id, p.first_name, p.last_name, p.created_on,
            f.form_id, f.form_name,
            fs.status, fs.due_date, fs.email_sent, fs.sms_sent, fs.created, fs.location
        ORDER BY p.created_on DESC
    """
    results = fetch_all(query)

    patients_map = {}
    for row in results:
        pid = row.get("patient_id")
        if pid not in patients_map:
            patients_map[pid] = {
                "patientId": pid,
                "patient": row.get("patient_name"),
                "createdOn": row.get("created_on"),
                "forms": []
            }

        if row.get("form_id") is not None:
            patients_map[pid]["forms"].append({
                "formId": row.get("form_id"),
                "form": row.get("form_name"),
                "status": row.get("status") or "Not Assigned",
                "dueDate": row.get("due_date"),
                "emailSent": row.get("email_sent"),
                "smsSent": row.get("sms_sent"),
                "created": row.get("form_created"),
                "location": row.get("location"),
                "completion": float(row.get("completion_percentage") or 0)
            })

    return jsonify(list(patients_map.values()))

@homepage_bp.route("/home/forms", methods=["GET"])
def get_forms():
    try:
        rows = fetch_all("SELECT form_id AS id, form_name AS title, form_url FROM forms ORDER BY form_name ASC")
        templates = [{"id": r["id"], "title": r["title"], "form_url": r.get("form_url")} for r in rows]
        return jsonify(templates), 200
    except Exception as e:
        print("Error fetching forms:", e)
        return jsonify({"error": str(e)}), 500

@homepage_bp.route("/home/forms", methods=["POST"])
def create_form():
    data = request.json or {}
    name = data.get("name")
    fields = data.get("fields", [])

    if not name or not fields:
        return jsonify({"error": "Template name and fields required"}), 400

    try:
        # Insert form and get new form_id (PostgreSQL)
        row = execute_query(
            "INSERT INTO forms (form_name) VALUES (%s) RETURNING form_id",
            (name,),
            commit=True,
            returning=True
        )
        new_form_id = int(row)

        # Insert fields
        for index, field in enumerate(fields, start=1):
            field_id = str(uuid.uuid4())
            field_label = field.get("label")
            field_type = field.get("type")
            if not field_label:
                raise ValueError(f"Field label is required for field {index}")

            execute_query(
                "INSERT INTO FormFields (field_id, form_id, field_label, field_type) VALUES (%s, %s, %s, %s)",
                (field_id, new_form_id, field_label, field_type),
                commit=True
            )

        return jsonify({
            "message": "Template and fields saved successfully",
            "form_id": new_form_id
        }), 200

    except Exception as e:
        print("Error saving template:", e)
        return jsonify({"error": str(e)}), 500

@homepage_bp.route("/home/assign_forms", methods=["POST"])
def assign_forms():
    """
    Assign forms to a patient.
    Uses PostgreSQL UPSERT (ON CONFLICT) assuming a unique index on (patient_id, form_id).
    """
    data = request.json or {}
    patient_id = data.get("patientId")
    form_ids = data.get("formIds", [])
    due_date = data.get("dueDate")
    location = data.get("location", "GIA HR")

    if not patient_id or not form_ids:
        return jsonify({"error": "Missing patientId or formIds"}), 400

    try:
        for fid in form_ids:
            execute_query(
                """
                INSERT INTO form_status (patient_id, form_id, status, due_date, created, location)
                VALUES (%s, %s, 'Active', %s, NOW(), %s)
                ON CONFLICT (patient_id, form_id) DO UPDATE
                SET status='Active', due_date=EXCLUDED.due_date, location=EXCLUDED.location
                """,
                (patient_id, fid, due_date, location),
                commit=True
            )
        return jsonify({"message": "Forms assigned successfully"}), 200
    except Exception as e:
        print("assign_forms error:", e)
        return jsonify({"error": str(e)}), 500

@homepage_bp.route("/home/forms/<int:form_id>", methods=["GET"])
def get_form_details(form_id):
    patient_id = request.args.get("patientId")

    query = """
        WITH LatestSubmission AS (
            SELECT
                submission_id,
                form_id,
                patient_id,
                status,
                submitted_at,
                ROW_NUMBER() OVER (PARTITION BY form_id, patient_id ORDER BY submitted_at DESC) AS rn
            FROM FormSubmissions
        )
        SELECT 
            f.form_id AS id,
            f.form_name AS title,
            fs.status,
            fs.due_date,
            fs.location,
            fs.patient_id AS patient_id,
            p.first_name,
            p.last_name,
            p.email,
            p.phone,
            p.dob,
            ls.submission_id,
            ls.submitted_at,
            ls.status AS submission_status
        FROM forms f
        LEFT JOIN form_status fs ON f.form_id = fs.form_id
        LEFT JOIN patients p ON fs.patient_id = p.id
        LEFT JOIN LatestSubmission ls 
            ON f.form_id = ls.form_id AND p.id = ls.patient_id AND ls.rn = 1
        WHERE f.form_id = %s
    """
    params = [form_id]
    if patient_id:
        query += " AND p.id = %s"
        params.append(patient_id)

    rows = fetch_all(query, params)
    if not rows:
        return jsonify({"error": "Form not found"}), 404

    form_data = rows[0]
    submission_id = form_data.get("submission_id")

    field_query = """
        SELECT 
            ff.field_id,
            ff.form_id,
            ff.field_label,
            ff.field_type,
            ff.is_required,
            fr.response_value
        FROM FormFields ff
        LEFT JOIN FormResponses fr 
            ON ff.field_id = fr.field_id 
            AND fr.submission_id = %s
        WHERE ff.form_id = %s
        ORDER BY ff.field_id
    """
    fields = fetch_all(field_query, (submission_id, form_id))

    total_fields = len(fields)
    answered_fields = len([f for f in fields if f.get("response_value") not in (None, "", " ")])
    completion = round((answered_fields / total_fields) * 100, 2) if total_fields > 0 else 0

    return jsonify({
        "formId": form_data.get("id"),
        "title": form_data.get("title"),
        "status": form_data.get("status"),
        "dueDate": form_data.get("due_date"),
        "location": form_data.get("location"),
        "patientId": form_data.get("patient_id"),
        "patientName": f"{form_data.get('first_name') or ''} {form_data.get('last_name') or ''}".strip(),
        "dob": form_data.get("dob"),
        "submissionId": submission_id,
        "submittedAt": form_data.get("submitted_at"),
        "submissionStatus": form_data.get("submission_status"),
        "completion": completion,
        "fields": fields
    })

@homepage_bp.route("/home/patient_forms/<int:patient_id>", methods=["GET"])
def get_patient_forms(patient_id):
    query = """
        WITH LatestSubmission AS (
            SELECT 
                submission_id,
                form_id,
                patient_id,
                ROW_NUMBER() OVER (PARTITION BY form_id, patient_id ORDER BY submitted_at DESC) AS rn
            FROM FormSubmissions
        )
        SELECT 
            f.form_id,
            f.form_name,
            fs.status,
            fs.due_date,
            fs.location,
            COUNT(ff.field_id) AS total_fields,
            COUNT(
                CASE 
                    WHEN fr.response_value IS NOT NULL AND TRIM(fr.response_value) <> '' 
                    THEN 1 END
            ) AS answered_fields,
            CAST(
                (100.0 * COUNT(
                    CASE 
                        WHEN fr.response_value IS NOT NULL AND TRIM(fr.response_value) <> '' 
                        THEN 1 END
                )) / NULLIF(COUNT(ff.field_id), 0) AS NUMERIC(5,2)
            ) AS completion_percentage
        FROM forms f
        JOIN form_status fs ON fs.form_id = f.form_id AND fs.patient_id = %s
        LEFT JOIN LatestSubmission ls ON ls.form_id = f.form_id AND ls.patient_id = fs.patient_id AND ls.rn = 1
        LEFT JOIN FormFields ff ON ff.form_id = f.form_id
        LEFT JOIN FormResponses fr ON fr.submission_id = ls.submission_id AND fr.field_id = ff.field_id
        GROUP BY f.form_id, f.form_name, fs.status, fs.due_date, fs.location
    """
    rows = fetch_all(query, (patient_id,))
    for r in rows:
        r["completion"] = r.get("completion_percentage") or 0
    return jsonify(rows)

@homepage_bp.route("/home/forms/<int:form_id>", methods=["PUT"])
def update_form(form_id):
    try:
        data = {}
        fields = []

        # Handle multipart/form-data
        if request.content_type and request.content_type.startswith("multipart/form-data"):
            data = request.form.to_dict()
            for k, v in data.items():
                fid = str(k).strip()
                fields.append({"field_id": fid, "response_value": v})
        else:
            data = request.get_json(silent=True) or {}
            raw_fields = data.get("fields", [])
            for f in raw_fields:
                fid = str(f.get("field_id")).strip()
                fields.append({"field_id": fid, "response_value": f.get("response_value")})

        form_id = int(float(form_id))

        # Resolve patient_id
        patient_id = request.args.get("patientId") or data.get("patientId")
        if not patient_id or str(patient_id).lower() == "null":
            return jsonify({"error": "Missing patientId"}), 400

        try:
            patient_id = int(float(patient_id))
        except ValueError:
            return jsonify({"error": f"Invalid patientId {patient_id}"}), 400

        status = data.get("status", "Completed")
        due_date = data.get("dueDate")
        location = data.get("location", "GIA HR")

        if due_date:
            try:
                due_date = datetime.strptime(due_date, "%Y-%m-%d").strftime("%Y-%m-%d")
            except Exception:
                due_date = None

        # Ensure latest submission
        latest = fetch_all(
            """
            WITH LatestSubmission AS (
                SELECT submission_id, form_id, patient_id,
                       ROW_NUMBER() OVER (PARTITION BY form_id, patient_id ORDER BY submitted_at DESC) AS rn
                FROM FormSubmissions
                WHERE form_id = %s AND patient_id = %s
            )
            SELECT submission_id FROM LatestSubmission WHERE rn = 1
            """,
            (form_id, patient_id),
        )

        if latest:
            submission_id = int(latest[0].get("submission_id"))
            execute_query(
                "UPDATE FormSubmissions SET status=%s, submitted_at=NOW() WHERE submission_id=%s",
                (status, submission_id),
                commit=True,
            )
        else:
            execute_query(
                "INSERT INTO FormSubmissions (form_id, patient_id, submitted_at, status) VALUES (%s, %s, NOW(), %s)",
                (form_id, patient_id, status),
                commit=True,
            )
            row = fetch_all(
                """
                SELECT submission_id 
                FROM FormSubmissions 
                WHERE form_id = %s AND patient_id = %s 
                ORDER BY submitted_at DESC
                LIMIT 1
                """,
                (form_id, patient_id),
            )
            submission_id = int(row[0].get("submission_id"))

        # Save field responses
        for field in fields:
            field_id = str(field.get("field_id")).strip()
            response_value = field.get("response_value")

            exists = fetch_all(
                "SELECT 1 FROM FormFields WHERE field_id = %s AND form_id = %s",
                (field_id, form_id),
            )
            if not exists:
                continue

            check = fetch_all(
                "SELECT response_id FROM FormResponses WHERE submission_id=%s AND field_id=%s",
                (submission_id, field_id),
            )
            if check:
                execute_query(
                    "UPDATE FormResponses SET response_value=%s WHERE response_id=%s",
                    (response_value, check[0].get("response_id")),
                    commit=True,
                )
            else:
                execute_query(
                    "INSERT INTO FormResponses (submission_id, field_id, response_value) VALUES (%s, %s, %s)",
                    (submission_id, field_id, response_value),
                    commit=True,
                )

        # Recalculate completion
        comp = fetch_all(
            """
            SELECT 
                COUNT(ff.field_id) AS total_fields,
                COUNT(CASE WHEN fr.response_value IS NOT NULL 
                               AND TRIM(fr.response_value) <> '' 
                          THEN 1 END) AS answered_fields
            FROM FormFields ff
            LEFT JOIN FormResponses fr 
                ON fr.field_id = ff.field_id AND fr.submission_id = %s
            WHERE ff.form_id = %s
            """,
            (submission_id, form_id),
        )
        completion = 0
        if comp and comp[0].get("total_fields"):
            completion = round(
                (comp[0].get("answered_fields", 0) or 0) / comp[0]["total_fields"] * 100,
                2,
            )

        return jsonify({
            "message": "Form submitted successfully",
            "submissionId": submission_id,
            "completion": completion
        }), 200

    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

@homepage_bp.route("/home/send_forms", methods=["POST"])
def send_forms():
    data = request.json or {}
    recipients = data.get("recipients", [])
    forms = data.get("forms", [])
    delivery = data.get("delivery", "patient")  # "patient" (email), "sms", or "office"

    if not recipients or not forms:
        return jsonify({"error": "Recipients or forms missing"}), 400

    # Helper: normalize dueDate from UI into YYYY-MM-DD
    def _norm_due(d):
        if not d:
            return datetime.now().strftime("%Y-%m-%d")
        for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%m/%d/%Y", "%d/%m/%Y"):
            try:
                return datetime.strptime(d, fmt).strftime("%Y-%m-%d")
            except Exception:
                pass
        return datetime.now().strftime("%Y-%m-%d")

    from twilio.rest import Client
    from twilio.base.exceptions import TwilioRestException

    def to_e164(number: str, default_country="+91") -> str:
        """Normalize numbers into Twilio-friendly E.164 format."""
        if not number:
            return ""
        s = str(number).strip().replace(" ", "")
        if re.match(r"^\+\d{6,15}$", s):
            return s
        digits = re.sub(r"\D", "", s)
        if digits.startswith("0") and len(digits) in (11, 12):
            digits = digits[1:]
        if len(digits) == 10:
            return f"{default_country}{digits}"
        if not s.startswith("+") and len(digits) >= 11:
            return f"+{digits}"
        return s

    today_iso = datetime.now().strftime("%Y-%m-%d")
    qr_tokens = {}
    form_ids = [str(f.get("id") or f.get("formId") or f.get("form_id")) for f in forms]
    updated_recipients = []  # Return per-recipient timestamps to the UI

    for rec in recipients:
        patient_id = rec.get("patientId")
        email = rec.get("email")
        name = rec.get("name")
        phone = rec.get("phone")
        loc = rec.get("location", "GIA HR")
        due_in = rec.get("dueDate")
        due_iso = _norm_due(due_in)

        if not patient_id:
            continue

        try:
            patient_id = int(float(patient_id))
        except Exception:
            continue

        # Build a QR token for this batch (works for email/sms/office)
        timestamp = int(datetime.now().timestamp())
        ids_segment = ",".join(form_ids)
        qr_token = f"{patient_id}-{ids_segment}-{timestamp}"
        qr_url = url_for("homepage.fill_form_qr", token=qr_token, _external=True)
        qr_tokens[patient_id] = qr_url

        # Ensure a row exists in form_status per (patient, form) — PostgreSQL UPSERT
        for fid in form_ids:
            fid_int = int(float(fid))
            execute_query(
                """
                INSERT INTO form_status (patient_id, form_id, status, due_date, qr, created, location, email_sent, sms_sent)
                VALUES (%s, %s, 'Active', %s, %s, NOW(), %s, NULL, NULL)
                ON CONFLICT (patient_id, form_id) DO UPDATE
                SET qr=EXCLUDED.qr
                """,
                (patient_id, fid_int, due_iso, qr_token, loc),
                commit=True,
            )

        recipient_log = {"name": name, "emailSent": None, "smsSent": None, "error": None, "hint": None}

        # ---------------- EMAIL DELIVERY (delivery == "patient") ----------------
        if delivery == "patient" and email:
            try:
                html_body = f"""
                <div>
                    <h2>GIA HR</h2>
                    <p>Hello <b>{name}</b>,<br>
                    You have been assigned {len(forms)} forms:</p>
                    <p><a href="{qr_url}">Click here to fill your forms</a></p>
                </div>
                """
                sender_email = "vakashyamsundar8@gmail.com"
                sender_password = "jiss tsmp agkr aqdr"
                msg = MIMEMultipart("alternative")
                msg["From"] = sender_email
                msg["To"] = email
                msg["Subject"] = "Forms from GIA HR"
                msg.attach(MIMEText(html_body, "html"))

                with smtplib.SMTP("smtp.gmail.com", 587) as server:
                    server.starttls()
                    server.login(sender_email, sender_password)
                    server.sendmail(sender_email, email, msg.as_string())

                # Overwrite email_sent and sync due_date/location/status
                for fid in form_ids:
                    fid_int = int(float(fid))
                    execute_query(
                        """
                        UPDATE form_status
                        SET email_sent = NOW(),
                            due_date   = %s,
                            location   = %s,
                            status     = 'Active'
                        WHERE patient_id = %s AND form_id = %s
                        """,
                        (due_iso, loc, patient_id, fid_int),
                        commit=True,
                    )

                recipient_log["emailSent"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

            except Exception as e:
                recipient_log["error"] = "EMAIL_FAILED"
                recipient_log["hint"] = str(e)
                print(f"❌ Email sending failed for {email}: {str(e)}")

        # ---------------- SMS DELIVERY (delivery == "sms") ----------------
        if delivery == "sms" and phone:
            try:
                message_body = f"""
Hello {name},
You have been assigned {len(forms)} forms by GIA HR.

Open here: {qr_url}
"""
                account_sid = os.getenv("TWILIO_ACCOUNT_SID", "AC5465c2bfbe35e4093096c3af24d3e50d")
                auth_token = os.getenv("TWILIO_AUTH_TOKEN", "76286288d4ba30235917d2ee133813d6")
                messaging_sid = os.getenv("TWILIO_MESSAGING_SERVICE_SID", "")
                from_number = os.getenv("TWILIO_FROM", "+19786198530")

                client = Client(account_sid, auth_token)
                to_number = to_e164(phone, default_country="+91")

                send_kwargs = {"body": message_body.strip(), "to": to_number}
                if messaging_sid:
                    send_kwargs["messaging_service_sid"] = messaging_sid
                else:
                    send_kwargs["from_"] = from_number

                msg = client.messages.create(**send_kwargs)
                print("Twilio SID:", msg.sid, "Status:", msg.status)

                # Overwrite sms_sent and sync due_date/location/status
                for fid in form_ids:
                    fid_int = int(float(fid))
                    execute_query(
                        """
                        UPDATE form_status
                        SET sms_sent  = NOW(),
                            due_date  = %s,
                            location  = %s,
                            status    = 'Active'
                        WHERE patient_id = %s AND form_id = %s
                        """,
                        (due_iso, loc, patient_id, fid_int),
                        commit=True,
                    )

                recipient_log["smsSent"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

            except TwilioRestException as e:
                code = getattr(e, "code", None)
                msg_txt = e.msg or str(e)
                recipient_log["error"] = f"TWILIO_{code or 'ERROR'}"
                if code == 21408:
                    recipient_log["hint"] = (
                        "Geo-permission or trial restriction for region. "
                        "Enable India (+91) and verify the number for trial accounts."
                    )
                elif code == 21606:
                    recipient_log["hint"] = "Invalid phone number. Must be in +91XXXXXXXXXX format."
                elif code == 21610:
                    recipient_log["hint"] = "Recipient opted out (STOP). Must reply START to re-enable."
                elif code == 20003:
                    recipient_log["hint"] = "Auth error. Check Twilio Account SID/Auth Token."
                else:
                    recipient_log["hint"] = msg_txt
                print(f"❌ SMS sending failed for {phone}: {msg_txt}")
            except Exception as e:
                recipient_log["error"] = "SMS_FAILED"
                recipient_log["hint"] = str(e)
                print(f"❌ SMS sending failed for {phone}: {str(e)}")

        # ---------------- OFFICE DELIVERY (delivery == "office") ----------------
        if delivery == "office":
            for fid in form_ids:
                fid_int = int(float(fid))
                execute_query(
                    """
                    INSERT INTO form_status (patient_id, form_id, status, due_date, created, location)
                    VALUES (%s, %s, 'Active', %s, NOW(), %s)
                    ON CONFLICT (patient_id, form_id) DO UPDATE
                    SET due_date = EXCLUDED.due_date,
                        location = EXCLUDED.location,
                        status   = 'Active'
                    """,
                    (patient_id, fid_int, due_iso, loc),
                    commit=True,
                )

        updated_recipients.append(recipient_log)

    return jsonify({
        "message": "Forms processed successfully",
        "qr_tokens": qr_tokens,
        "delivery_method": delivery,
        "recipients": updated_recipients
    })
@homepage_bp.route("/fill-form/<token>", methods=["GET"])
def fill_form_qr(token):
    """
    Accept token like "<pid>-<uuid>" and redirect to frontend form-editor route.

    Behavior:
      - If FRONTEND_URL env var is set (e.g. http://127.0.0.1:5173), redirect there.
      - Otherwise do a relative redirect so Flask can serve the SPA if it's hosting the static build.
    """
    try:
        current_app.logger.info("fill_form_qr: token received -> %s", token)

        if not token or "-" not in token:
            current_app.logger.info("fill_form_qr: invalid token format: %s", token)
            return "Form not assigned or invalid link", 404

        pid_part, token_part = token.split("-", 1)
        try:
            pid = int(pid_part)
        except Exception:
            current_app.logger.info("fill_form_qr: pid not integer: %s", pid_part)
            return "Form not assigned or invalid link", 404

        rows = fetch_all(
            "SELECT token, form_ids, expires_at FROM patient_form_links WHERE patient_id=%s AND token=%s LIMIT 1",
            (pid, token_part),
        )
        if not rows:
            current_app.logger.info("fill_form_qr: token not found for pid=%s token=%s", pid, token_part)
            return "Form not assigned or invalid link", 404

        row = rows[0] if isinstance(rows[0], dict) else None
        form_ids_csv = row.get("form_ids") if row else (rows[0][1] if len(rows[0]) > 1 else None)
        expires_at = row.get("expires_at") if row else (rows[0][2] if len(rows[0]) > 2 else None)

        if expires_at:
            try:
                if isinstance(expires_at, datetime.datetime):
                    if datetime.datetime.utcnow() > expires_at:
                        current_app.logger.info("fill_form_qr: token expired for pid=%s token=%s", pid, token_part)
                        return "Link expired", 410
                else:
                    expires_dt = datetime.datetime.fromisoformat(str(expires_at))
                    if datetime.datetime.utcnow() > expires_dt:
                        current_app.logger.info("fill_form_qr: token expired (parsed) for pid=%s token=%s", pid, token_part)
                        return "Link expired", 410
            except Exception:
                current_app.logger.debug("fill_form_qr: couldn't parse expires_at: %s", expires_at)

        if not form_ids_csv:
            current_app.logger.info("fill_form_qr: no form_ids for pid=%s token=%s", pid, token_part)
            return "Form not assigned or invalid link", 404

        form_ids = [s.strip() for s in str(form_ids_csv).split(",") if s.strip()]
        if not form_ids:
            return "Form not assigned or invalid link", 404

        first_form_id = form_ids[0]
        frontend_path = f"/form-editor/{first_form_id}?patient={pid}&forms={','.join(form_ids)}"

        # Prefer explicit FRONTEND_URL if provided (useful during local dev: e.g. http://127.0.0.1:5173)
        frontend_url = os.environ.get("FRONTEND_URL")
        if frontend_url:
            # ensure no trailing slash duplication
            frontend_url = frontend_url.rstrip("/")
            target = f"{frontend_url}{frontend_path}"
            current_app.logger.info("fill_form_qr: redirecting to external frontend %s", target)
            return redirect(target, code=302)

        # Fallback: relative redirect — works if Flask serves the built SPA at app.static_folder
        current_app.logger.info("fill_form_qr: redirecting to frontend_path=%s", frontend_path)
        return redirect(frontend_path, code=302)

    except Exception as e:
        current_app.logger.exception("fill_form_qr error: %s", str(e))
        return "Internal server error", 500
    
@homepage_bp.route("/home/forms/<int:form_id>/fields", methods=["GET"])
def get_form_fields(form_id):
    rows = fetch_all(
        """
        SELECT 
            field_id,
            form_id,
            field_label,
            field_type,
            is_required
        FROM FormFields
        WHERE form_id = %s
        ORDER BY field_id ASC
        """,
        (form_id,),
    )
    if not rows:
        return jsonify({"error": "No fields found for this form"}), 404
    return jsonify(rows)

@homepage_bp.route("/home/patients/archive", methods=["PUT"])
def archive_patients():
    data = request.json or {}
    patient_ids = data.get("patientIds", [])
    if not patient_ids:
        return jsonify({"error": "No patientIds provided"}), 400

    # Use ANY(%s) with array for PostgreSQL
    execute_query(
        "UPDATE form_status SET status = 'Archived' WHERE patient_id = ANY(%s)",
        (patient_ids,),
        commit=True,
    )
    return jsonify({"message": f"{len(patient_ids)} patients archived"})

@homepage_bp.route("/account/update", methods=["POST"])
def update_account():
    data = request.json or {}
    try:
        query = """
        UPDATE account_settings
        SET name = %s, 
            min_age = %s, 
            verify_dob = %s, 
            patient_label = %s, 
            practitioner_label = %s, 
            appointment_label = %s, 
            clinical_label = %s, 
            show_timestamps = %s
        WHERE id = 1
        """
        values = (
            data.get("name"),
            data.get("min_age"),
            1 if data.get("verify_dob") else 0,
            data.get("patient_label"),
            data.get("practitioner_label"),
            data.get("appointment_label"),
            data.get("clinical_label"),
            1 if data.get("show_timestamps") else 0,
        )

        rows_updated = execute_query(query, values, commit=True)
        if rows_updated == 0:
            return jsonify({"error": "No row found with id=1"}), 404

        return jsonify({"message": "Account updated successfully"}), 200
    except Exception as e:
        print("❌ Error updating account:", e)
        return jsonify({"error": str(e)}), 500
    
@homepage_bp.route("/home/patients/search", methods=["GET"])
def search_patients():
    term = request.args.get("q", "").strip()
    conn, cursor = get_cursor()
    try:
        if not term:
            # ✅ Return all patients if no query provided
            cursor.execute("""
                SELECT 
                    p.id AS patient_id,
                    CONCAT(COALESCE(p.first_name, ''), ' ', COALESCE(p.last_name, '')) AS name,
                    p.email,
                    p.phone,
                    p.dob
                FROM patients p
                ORDER BY p.first_name ASC
            """)
        else:
            # ✅ Filter by search term
            like_term = f"%{term}%"
            cursor.execute("""
                SELECT 
                    p.id AS patient_id,
                    CONCAT(COALESCE(p.first_name, ''), ' ', COALESCE(p.last_name, '')) AS name,
                    p.email,
                    p.phone,
                    p.dob
                FROM patients p
                WHERE CONCAT(COALESCE(p.first_name, ''), ' ', COALESCE(p.last_name, '')) ILIKE %s
                   OR COALESCE(p.email, '') ILIKE %s
                   OR COALESCE(p.phone, '') ILIKE %s
                ORDER BY p.first_name ASC
            """, (like_term, like_term, like_term))

        rows = cursor.fetchall()
        return jsonify(rows)
    finally:
        conn.close()


@homepage_bp.route("/home/patients/unarchive", methods=["PUT"])
def unarchive_patients():
    data = request.json or {}
    patient_ids = data.get("patientIds", [])
    if not patient_ids:
        return jsonify({"error": "No patientIds provided"}), 400

    execute_query(
        "UPDATE form_status SET status = 'Active' WHERE patient_id = ANY(%s)",
        (patient_ids,),
        commit=True,
    )
    return jsonify({"message": f"{len(patient_ids)} patients unarchived"})
