# app/routes/forgot_password.py
from flask import Blueprint, request, jsonify
import datetime
import random
import smtplib
import ssl
import logging
from email.message import EmailMessage
from werkzeug.security import generate_password_hash, check_password_hash
from app.database import get_cursor

forgot_password_route_bp = Blueprint("forgot_password_bp", __name__)

# ──────────────────────────────────────────────────────────────────────────────
# Config
# ──────────────────────────────────────────────────────────────────────────────
OTP_LIFETIME_SECS = 60                  # exactly 60 seconds
SEND_REAL_EMAIL = True                  # set False if you want DRY RUN logs
SENDER_EMAIL = "vakashyamsundar8@gmail.com"
SENDER_PASSWORD = "jisstsmpagkraqdr"    # Gmail App Password
SMTP_HOST = "smtp.gmail.com"
SMTP_PORT_SSL = 465

log = logging.getLogger(__name__)

# ──────────────────────────────────────────────────────────────────────────────
# Time helpers
# ──────────────────────────────────────────────────────────────────────────────
def _now_epoch() -> int:
    return int(datetime.datetime.now(datetime.timezone.utc).timestamp())

def _parse_iso_to_dt(s: str):
    if not s:
        return None
    try:
        t = s.strip()
        if t.endswith("Z"):
            t = t[:-1] + "+00:00"
        dt = datetime.datetime.fromisoformat(t)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        else:
            dt = dt.astimezone(datetime.timezone.utc)
        return dt
    except Exception:
        return None

def _to_epoch(val) -> int | None:
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return int(val)
    if isinstance(val, str):
        dt = _parse_iso_to_dt(val)
        return int(dt.timestamp()) if dt else None
    if isinstance(val, datetime.datetime):
        if val.tzinfo is None:
            val = val.replace(tzinfo=datetime.timezone.utc)
        else:
            val = val.astimezone(datetime.timezone.utc)
        return int(val.timestamp())
    return None

# ──────────────────────────────────────────────────────────────────────────────
# Misc helpers
# ──────────────────────────────────────────────────────────────────────────────
def _otp() -> str:
    return f"{random.randint(0, 999999):06d}"

def _send_email_otp(to_email: str, code: str, portal_label: str) -> bool:
    """Send OTP via Gmail SMTP. DRY RUN if SEND_REAL_EMAIL=False."""
    if not SEND_REAL_EMAIL:
        log.info("[DRY RUN] OTP for %s: %s", to_email, code)
        return True

    msg = EmailMessage()
    msg["From"] = SENDER_EMAIL
    msg["To"] = to_email
    msg["Subject"] = f"{portal_label} Password Reset OTP"
    msg.set_content(
        f"Your {portal_label} OTP is: {code}\n"
        f"This code expires in {OTP_LIFETIME_SECS} seconds.\n"
        "If you didn't request this, you can ignore this email."
    )
    try:
        ctx = ssl.create_default_context()
        with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT_SSL, context=ctx) as s:
            s.login(SENDER_EMAIL, SENDER_PASSWORD)
            s.send_message(msg)
        return True
    except Exception:
        log.exception("SMTP error while sending OTP")
        return False

def _row_get_id(row):
    if row is None:
        return None
    if hasattr(row, "keys"):
        return row.get("id") if "id" in row else getattr(row, "id", None)
    try:
        return row[0]
    except Exception:
        return None

def _row_unpack_reset(row):
    """
    Return (id, otp_hash, expires_epoch, used, user_id, patient_id)
    accepting tuple/list or dict-like rows.
    """
    if row is None:
        return (None, None, None, None, None, None)
    if hasattr(row, "keys"):
        exp_epoch = _to_epoch(row.get("expires_at"))
        return (
            row.get("id"),
            row.get("otp_hash"),
            exp_epoch,
            row.get("used"),
            row.get("user_id"),
            row.get("patient_id"),
        )
    # tuple/list
    if len(row) == 4:
        return (row[0], row[1], _to_epoch(row[2]), row[3], None, None)
    return (
        row[0] if len(row) > 0 else None,
        row[1] if len(row) > 1 else None,
        _to_epoch(row[2] if len(row) > 2 else None),
        row[3] if len(row) > 3 else None,
        row[4] if len(row) > 4 else None,
        row[5] if len(row) > 5 else None,
    )

def _find_user_id(cur, email_lower: str):
    cur.execute("SELECT id FROM users WHERE LOWER(email)=LOWER(%s)", (email_lower,))
    return _row_get_id(cur.fetchone())

def _find_patient_id(cur, email_lower: str):
    cur.execute("SELECT id FROM patients WHERE LOWER(email)=LOWER(%s)", (email_lower,))
    return _row_get_id(cur.fetchone())

def _latest_reset_any(cur, email_lower: str):
    """Latest reset for this email (either table)."""
    cur.execute("""
        SELECT id, otp_hash, expires_at, used, user_id, patient_id
        FROM password_resets
        WHERE LOWER(email)=LOWER(%s)
        ORDER BY id DESC
        LIMIT 1
    """, (email_lower,))
    return cur.fetchone()

def _insert_reset_single(conn, cur, *, email_lower: str, user_id, patient_id, otp_hash, exp_dt):
    """
    Insert ONE row respecting check constraint one_target_chk:
    exactly one of user_id / patient_id must be non-null.
    """
    if bool(user_id) == bool(patient_id):
        raise ValueError("Exactly one of user_id or patient_id must be set for insert.")
    cur.execute("""
        INSERT INTO password_resets (email, user_id, patient_id, otp_hash, expires_at, used)
        VALUES (%s, %s, %s, %s, %s, FALSE)
    """, (email_lower, user_id, patient_id, otp_hash, exp_dt))
    conn.commit()

def _cooldown_json(email_lower: str, exp_dt_or_epoch, message: str):
    exp_epoch = _to_epoch(exp_dt_or_epoch)
    now_epoch = _now_epoch()
    diff = max(0, (exp_epoch or now_epoch) - now_epoch)
    return jsonify({
        "status": "success",
        "message": message,
        "email": email_lower,
        "expires_in": diff,
        "server_expiry_epoch": int(exp_epoch or now_epoch)
    }), 200

# ──────────────────────────────────────────────────────────────────────────────
# Routes
# ──────────────────────────────────────────────────────────────────────────────
@forgot_password_route_bp.route("/forgot-password/auto", methods=["POST"])
def send_otp_auto():
    data = request.get_json(silent=True) or {}
    email_lower = (data.get("email") or "").strip().lower()
    if not email_lower:
        return jsonify({"status": "fail", "message": "Email is required"}), 400

    conn, cur = get_cursor()
    try:
        user_id = _find_user_id(cur, email_lower)
        patient_id = _find_patient_id(cur, email_lower)

        # Must exist in at least one table
        if not user_id and not patient_id:
            return jsonify({"status": "fail", "message": "User does not exist"}), 404

        # Cooldown if ANY latest reset for this email is still active & unused
        last = _latest_reset_any(cur, email_lower)
        if last:
            _, _, last_exp_epoch, last_used, _, _ = _row_unpack_reset(last)
            if last_exp_epoch is not None and not bool(last_used) and _now_epoch() < int(last_exp_epoch):
                return _cooldown_json(email_lower, last_exp_epoch, "OTP already sent. Please wait.")

        # Generate ONE OTP & expiry for this email
        code = _otp()
        otp_hash = generate_password_hash(code)
        exp_dt = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(seconds=OTP_LIFETIME_SECS)

        # Insert rows respecting one_target_chk
        if user_id and patient_id:
            _insert_reset_single(conn, cur,
                                 email_lower=email_lower,
                                 user_id=user_id, patient_id=None,
                                 otp_hash=otp_hash, exp_dt=exp_dt)
            _insert_reset_single(conn, cur,
                                 email_lower=email_lower,
                                 user_id=None, patient_id=patient_id,
                                 otp_hash=otp_hash, exp_dt=exp_dt)
        elif user_id:
            _insert_reset_single(conn, cur,
                                 email_lower=email_lower,
                                 user_id=user_id, patient_id=None,
                                 otp_hash=otp_hash, exp_dt=exp_dt)
        else:
            _insert_reset_single(conn, cur,
                                 email_lower=email_lower,
                                 user_id=None, patient_id=patient_id,
                                 otp_hash=otp_hash, exp_dt=exp_dt)

        email_ok = _send_email_otp(email_lower, code, "GIA Account")

        payload = {
            "status": "success",
            "message": "OTP sent to your email." if email_ok else "OTP created, but email could not be sent.",
            "email": email_lower,
            "expires_in": OTP_LIFETIME_SECS,
            "server_expiry_epoch": int(_to_epoch(exp_dt) or (_now_epoch() + OTP_LIFETIME_SECS)),
        }
        if not email_ok:
            payload["dev_otp"] = code  # shows in JSON only if email failed
        return jsonify(payload), 200

    except Exception:
        logging.exception("/forgot-password/auto failed")
        return jsonify({"status": "fail", "message": "Internal server error"}), 500
    finally:
        try:
            conn.close()
        except Exception:
            pass

@forgot_password_route_bp.route("/forgot-password/verify", methods=["POST"])
def verify_and_reset():
    data = request.get_json(silent=True) or {}
    email_lower = (data.get("email") or "").strip().lower()
    otp_plain = (data.get("otp") or "").strip()
    new_password = (data.get("new_password") or "").strip()
    if not email_lower or not otp_plain or not new_password:
        return jsonify({"status": "fail", "message": "Email, OTP, and new_password are required"}), 400

    conn, cur = get_cursor()
    try:
        # latest unused row for this email (either table)
        cur.execute("""
            SELECT id, otp_hash, expires_at, used, user_id, patient_id
            FROM password_resets
            WHERE LOWER(email)=LOWER(%s) AND used=FALSE
            ORDER BY id DESC
            LIMIT 1
        """, (email_lower,))
        row = cur.fetchone()
        pr_id, otp_hash, expires_epoch, used, user_id, patient_id = _row_unpack_reset(row)

        if not pr_id:
            return jsonify({"status": "fail", "message": "OTP not found or already used"}), 400
        if _now_epoch() > int(expires_epoch or 0):
            return jsonify({"status": "fail", "message": "OTP expired"}), 400
        if not check_password_hash(otp_hash, otp_plain):
            return jsonify({"status": "fail", "message": "Incorrect OTP"}), 400

        pw_hash = generate_password_hash(new_password)
        updated = 0

        # Update via FK captured in the row
        if user_id:
            cur.execute("UPDATE users SET password_hash=%s WHERE id=%s", (pw_hash, user_id))
            updated += cur.rowcount
        if patient_id:
            cur.execute("UPDATE patients SET password_hash=%s WHERE id=%s", (pw_hash, patient_id))
            updated += cur.rowcount

        # Also ensure the other table with same email gets updated if present
        uid = _find_user_id(cur, email_lower)
        if uid and not user_id:
            cur.execute("UPDATE users SET password_hash=%s WHERE id=%s", (pw_hash, uid))
            updated += cur.rowcount
        pid = _find_patient_id(cur, email_lower)
        if pid and not patient_id:
            cur.execute("UPDATE patients SET password_hash=%s WHERE id=%s", (pw_hash, pid))
            updated += cur.rowcount

        if updated == 0:
            return jsonify({"status": "fail", "message": "Account not found to update"}), 400

        cur.execute("UPDATE password_resets SET used=TRUE WHERE id=%s", (pr_id,))
        conn.commit()

        return jsonify({"status": "success", "message": "Password updated. Please login again."}), 200

    except Exception:
        logging.exception("/forgot-password/verify failed")
        return jsonify({"status": "fail", "message": "Internal server error"}), 500
    finally:
        try:
            conn.close()
        except Exception:
            pass
