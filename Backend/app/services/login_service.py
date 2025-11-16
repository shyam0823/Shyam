# app/services/login_service.py

import datetime as dt
import re
from typing import Tuple, Optional, Dict, Any

from werkzeug.security import generate_password_hash, check_password_hash
from app.database import get_cursor


# ============================
# Helpers
# ============================

def _normalize_role(role_val: Optional[str]) -> str:
    r = (role_val or "").strip().lower()
    return "Admin" if r == "admin" else "User"


def _utcnow() -> dt.datetime:
    return dt.datetime.utcnow()


def _row_to_dict(row: Any, cursor) -> Optional[Dict[str, Any]]:
    """
    Convert any DB row into a plain dict keyed by column names.
    Handles psycopg2/3 tuples, MappingRow/RealDictRow, etc.
    """
    if row is None:
        return None
    if isinstance(row, dict):
        return row
    try:
        # psycopg3 MappingRow
        return dict(row)
    except Exception:
        pass

    cols = [d[0] for d in (cursor.description or [])]
    try:
        # tuple rows
        return {cols[i]: row[i] for i in range(len(cols))}
    except Exception:
        # last-resort attempt
        out = {}
        for name in cols:
            try:
                out[name] = row[name]
            except Exception:
                out[name] = None
        return out


def _as_text(v: Any) -> str:
    """
    Coerce DB value to text for password hash comparison.
    Prevents 'Expected a string value' from werkzeug when DB returns
    memoryview/bytes/None for BYTEA columns.
    """
    if v is None:
        return ""
    if isinstance(v, str):
        return v
    if isinstance(v, (bytes, bytearray, memoryview)):
        try:
            return bytes(v).decode("utf-8", "ignore")
        except Exception:
            return repr(v)
    return str(v)


# ---- Hash normalization + safe verify (prevents 500s) ----
_SCRYPT_MISSING_PREFIX_RE = re.compile(r"^\d+:\d+:\d+\$")  # e.g., '32768:8:1$...'
_DJANGO_PBKDF2_RE = re.compile(r"^pbkdf2_sha256\$(\d+)\$([^$]+)\$([^$]+)$")

def _normalize_hash_format(pwhash: str) -> str:
    """
    Normalize known legacy/malformed password hash formats to what
    werkzeug.check_password_hash expects.

    - If it starts with '32768:8:1$...' (missing 'scrypt:'), prefix it.
    - If it is Django/passlib style 'pbkdf2_sha256$iters$salt$digest',
      convert to 'pbkdf2:sha256:iters$salt$digest'.
    - Otherwise return as-is.
    """
    h = (pwhash or "").strip()
    if not h:
        return h

    if _SCRYPT_MISSING_PREFIX_RE.match(h):
        return f"scrypt:{h}"

    m = _DJANGO_PBKDF2_RE.match(h)
    if m:
        iters, salt, digest = m.groups()
        return f"pbkdf2:sha256:{iters}${salt}${digest}"

    return h


def _safe_check_password_hash(stored_hash: str, password: str) -> bool:
    """
    Wrap werkzeug.check_password_hash with:
      - normalization of known malformed formats
      - ValueError guard (return False instead of raising)
    """
    try:
        normalized = _normalize_hash_format(_as_text(stored_hash))
        return check_password_hash(normalized, password)
    except Exception:
        return False


# ============================
# Public API
# ============================

def login_user(email: str, password: str) -> Tuple[Optional[Dict[str, Any]], Optional[str], int]:
    """
    Authenticate:
      1) Admins ONLY from 'users' table (role_group = 'admin')
      2) Otherwise from 'patients' table

    Returns: (result_dict | None, error_message | None, http_status)
    """
    conn, cursor = get_cursor()
    try:
        # --- Admins in users (explicit admin filter) ---
        cursor.execute(
            """
            SELECT id, email, password_hash, role_group
            FROM users
            WHERE email = %s
              AND LOWER(COALESCE(role_group, 'user')) = 'admin'
            """,
            (email,),
        )
        u = _row_to_dict(cursor.fetchone(), cursor)

        if u:
            user_id = u.get("id")
            stored_hash = _as_text(u.get("password_hash"))

            if not stored_hash or not _safe_check_password_hash(stored_hash, password):
                return None, "Invalid email or password.", 401

            # Optional link to patient row (same email)
            cursor.execute("SELECT id AS patient_id FROM patients WHERE email = %s", (email,))
            p = _row_to_dict(cursor.fetchone(), cursor)
            patient_id = p.get("patient_id") if p else None

            cursor.execute("UPDATE users SET last_login = %s WHERE id = %s", (_utcnow(), user_id))
            conn.commit()

            return {
                "status": "success",
                "message": "Login successful",
                "email": u.get("email") or email,
                "role_group": "Admin",
                "user": {
                    "id": user_id,
                    "email": u.get("email") or email,
                    "role_group": "Admin",
                    "patient_id": patient_id,
                },
            }, None, 200

        # --- Normal users in patients ---
        cursor.execute(
            "SELECT id AS patient_id, email, password_hash FROM patients WHERE email = %s",
            (email,),
        )
        p = _row_to_dict(cursor.fetchone(), cursor)
        if not p:
            return None, "User does not exist", 404

        stored_hash = _as_text(p.get("password_hash"))
        if not stored_hash or not _safe_check_password_hash(stored_hash, password):
            return None, "Invalid email or password.", 401

        return {
            "status": "success",
            "message": "Login successful",
            "email": p.get("email") or email,
            "role_group": "User",
            "user": {
                "id": p.get("patient_id"),
                "email": p.get("email") or email,
                "role_group": "User",
                "patient_id": p.get("patient_id"),
            },
        }, None, 200

    finally:
        try:
            cursor.close()
        finally:
            conn.close()


def register_user(
    email: str,
    password: str,
    first_name: str,
    last_name: str,
    mobile_phone: str,
    default_location: str = "",
    admin_code: str = "",
    role_group: Optional[str] = None,
) -> Tuple[Optional[Dict[str, Any]], Optional[str], int]:
    """
    Create an ADMIN in the 'users' table.
    Non-admin attempts are rejected (those must use register_patient).
    """
    conn, cursor = get_cursor()
    try:
        cursor.execute("SELECT 1 FROM users WHERE email = %s", (email,))
        if cursor.fetchone():
            return None, "User already exists", 400

        role_norm = _normalize_role(role_group or ("Admin" if admin_code == "Admin1234" else "User"))
        if role_norm != "Admin":
            return None, "Non-admin registration must use patient flow.", 400

        # ✅ Explicit scrypt for consistency
        password_hash = generate_password_hash(password, method="scrypt")

        cursor.execute(
            """
            INSERT INTO users (
                first_name, last_name, mobile_phone, email, role_group,
                default_location, last_login, is_active, created_on, password_hash
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, TRUE, %s, %s)
            RETURNING id
            """,
            (
                first_name,
                last_name,
                mobile_phone,
                email,
                role_norm,                 # Admin
                (default_location or None),
                None,
                _utcnow(),
                password_hash,
            ),
        )
        new_row = _row_to_dict(cursor.fetchone(), cursor)
        new_id = new_row.get("id") if new_row else None
        conn.commit()

        return {
            "status": "success",
            "message": "User registered successfully",
            "user": {
                "id": new_id,
                "email": email,
                "first_name": first_name,
                "last_name": last_name,
                "role_group": role_norm,
                "mobile_phone": mobile_phone,
            },
        }, None, 201

    finally:
        try:
            cursor.close()
        finally:
            conn.close()


def register_patient(
    email: str,
    password: str,
    first_name: str,
    last_name: str,
    mobile_phone: str,
    dob=None,
) -> Tuple[Optional[Dict[str, Any]], Optional[str], int]:
    """
    Create a normal user in the 'patients' table ONLY.
    """
    conn, cursor = get_cursor()
    try:
        cursor.execute("SELECT 1 FROM patients WHERE email = %s", (email,))
        if cursor.fetchone():
            return None, "Patient already exists", 400

        # ✅ Explicit scrypt for consistency
        password_hash = generate_password_hash(password, method="scrypt")

        cursor.execute(
            """
            INSERT INTO patients (
                first_name, last_name, email, phone, dob, password_hash, created_on
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            RETURNING id
            """,
            (
                (first_name or "").strip(),
                (last_name or "").strip(),
                (email or "").strip(),
                (mobile_phone or "").strip(),
                dob,  # may be None
                password_hash,
                _utcnow(),
            ),
        )
        new_row = _row_to_dict(cursor.fetchone(), cursor)
        new_id = new_row.get("id") if new_row else None
        conn.commit()

        return {
            "status": "success",
            "message": "Patient registered successfully",
            "patient": {
                "id": new_id,
                "email": email,
                "first_name": first_name,
                "last_name": last_name,
                "phone": mobile_phone,
            },
        }, None, 201

    finally:
        try:
            cursor.close()
        finally:
            conn.close()


# ============================
# Token blacklist (simple in-memory)
# ============================

blacklisted_tokens: set[str] = set()

def blacklist_token(token: str) -> Optional[str]:
    try:
        blacklisted_tokens.add(token)
        return None
    except Exception as e:
        return str(e)

def is_token_blacklisted(token: str) -> bool:
    return token in blacklisted_tokens
