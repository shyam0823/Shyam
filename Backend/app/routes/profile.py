# app/routes/profile.py
from flask import Blueprint, request, jsonify, send_from_directory, current_app as app
from flask_jwt_extended import jwt_required, get_jwt_identity
from werkzeug.utils import secure_filename
from werkzeug.security import check_password_hash, generate_password_hash
from app.database import execute_query
import os, datetime, random, re, calendar
import bcrypt  # used only to VERIFY legacy $2b$ hashes

profile_bp = Blueprint("profile", __name__)

# Adjust if your server base/ports differ
BASE_URL = "https://gia-xosi.onrender.com"
SESSION_GAP_MINUTES = 15
UPLOAD_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)

# Use real DB columns for MFA (recommended)
USE_MFA_COLUMNS = True

_SCRYPT_MISSING_PREFIX_RE = re.compile(r"^\d+:\d+:\d+\$")  # e.g. '32768:8:1$...'

# --------------------------------------------------------------------
# Compatibility helpers for execute_query (works with any signature)
# --------------------------------------------------------------------
def _fetch_one(sql: str, params: tuple):
    """
    Return a single row as dict or None, regardless of execute_query signature.
    """
    try:
        # If your execute_query supports fetch="one"
        return execute_query(sql, params, fetch="one")
    except TypeError:
        res = execute_query(sql, params)
        if res is None:
            return None
        if isinstance(res, list):
            return res[0] if res else None
        if isinstance(res, dict):
            return res
        return None

def _exec_commit(sql: str, params: tuple):
    """
    Execute a write and commit, regardless of execute_query signature.
    """
    try:
        return execute_query(sql, params, commit=True)
    except TypeError:
        return execute_query(sql, params)

# --------------------------------------------------------------------
# Password verification (bulletproof, never throws)
# --------------------------------------------------------------------
def _verify_password(stored_hash: str, plain: str) -> bool:
    """
    Return True if 'plain' matches 'stored_hash'.
    Supports:
      - Werkzeug schemes: 'scrypt:...', 'pbkdf2:...'
      - bcrypt: '$2a$' '$2b$' '$2y$'  (legacy verification only)
      - (last resort) exact string match for legacy plaintext
    This function MUST NEVER raise; it returns False on any error.
    """
    try:
        if not isinstance(stored_hash, str) or not stored_hash:
            return False

        h = stored_hash.strip()

        # Normalize rare broken scrypt rows that miss the 'scrypt:' prefix
        # e.g., '32768:8:1$<salt>$<digest>' → 'scrypt:32768:8:1$...'
        if _SCRYPT_MISSING_PREFIX_RE.match(h):
            h = f"scrypt:{h}"

        # Werkzeug-provided formats
        if h.startswith(("scrypt:", "pbkdf2:")):
            try:
                return bool(check_password_hash(h, plain))
            except Exception:
                return False

        # Legacy bcrypt
        if h.startswith(("$2a$", "$2b$", "$2y$")):
            try:
                return bcrypt.checkpw(plain.encode("utf-8"), h.encode("utf-8"))
            except Exception:
                return False

        # Fallback: treat stored as plaintext (legacy)
        return h == plain
    except Exception:
        return False

def ua_short(ua: str) -> str:
    if not ua:
        return "Unknown device"
    if "Windows" in ua:
        osn = "Windows"
    elif "Mac OS X" in ua or "Macintosh" in ua:
        osn = "macOS"
    elif "Android" in ua:
        osn = "Android"
    elif "iPhone" in ua or "iPad" in ua:
        osn = "iOS"
    else:
        osn = "Device"

    if "Chrome" in ua and "Safari" in ua:
        br = "Chrome"
    elif "Safari" in ua and "Chrome" not in ua:
        br = "Safari"
    elif "Firefox" in ua:
        br = "Firefox"
    else:
        br = "Browser"

    return f"{osn} · {br}"

# ---------- time / tz helpers ----------
def now_utc():
    # timezone-aware current UTC
    return datetime.datetime.now(datetime.timezone.utc)

# Use UTC day boundaries by default. If you want IST boundaries, replace LOCAL_TZ.
LOCAL_TZ = datetime.timezone.utc

def to_local(dt: datetime.datetime) -> datetime.datetime:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=datetime.timezone.utc)
    return dt.astimezone(LOCAL_TZ)

def day_bounds(d: datetime.date):
    start = datetime.datetime(d.year, d.month, d.day, tzinfo=LOCAL_TZ)
    end = start + datetime.timedelta(days=1)
    return start, end

def overlap_seconds(a_start: datetime.datetime, a_end: datetime.datetime,
                    b_start: datetime.datetime, b_end: datetime.datetime) -> int:
    start = max(a_start, b_start)
    end = min(a_end, b_end)
    return max(0, int((end - start).total_seconds()))

def _aware(dt: datetime.datetime) -> datetime.datetime:
    """Ensure a datetime is timezone-aware in UTC for safe arithmetic."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=datetime.timezone.utc)
    return dt.astimezone(datetime.timezone.utc)

# ---------- identity helpers ----------
def _user_id_from_email(email: str):
    row = execute_query("SELECT id FROM public.users WHERE email=%s LIMIT 1", (email,))
    return int(row[0]["id"]) if row else None

def _current_user_id():
    """
    Resolve current user id from JWT identity.
    Accepts: int, "7", {"id":7}, "user@site.com", {"email":"user@site.com"}.
    """
    ident = get_jwt_identity()
    app.logger.info("JWT identity -> %r", ident)

    # dict identity
    if isinstance(ident, dict):
        if "id" in ident:
            try:
                return int(ident["id"])
            except Exception:
                pass
        if "email" in ident and isinstance(ident["email"], str):
            uid = _user_id_from_email(ident["email"])
            app.logger.info("Resolved by email -> %r", uid)
            return uid

    # numeric
    try:
        return int(ident)
    except Exception:
        pass

    # plain email string
    if isinstance(ident, str) and "@" in ident:
        uid = _user_id_from_email(ident)
        app.logger.info("Resolved by raw email -> %r", uid)
        return uid

    return None

# ---------- PROFILE ----------
@profile_bp.get("/api/me")
@jwt_required()
def get_me():
    uid = _current_user_id()
    if not uid:
        return {"error": "Unauthorized"}, 401

    rows = execute_query(
        """
        SELECT u.id             AS id,
               u.email          AS email,
               p.full_name      AS full_name,
               p.phone          AS phone,
               p.job_title      AS job_title,
               p.department     AS department,
               p.avatar_url     AS avatar_url,
               COALESCE(p.mfa_email_enabled, false)       AS mfa_email_enabled,
               p.mfa_email_verified_at
          FROM public.users u
          LEFT JOIN public.profiles p ON p.user_id = u.id
         WHERE u.id = %s
         LIMIT 1
        """,
        (uid,),
    )
    return jsonify(rows[0] if rows else {})

@profile_bp.put("/api/me")
@jwt_required()
def update_me():
    uid = _current_user_id()
    if not uid:
        return {"error": "Unauthorized"}, 401

    data = request.form.to_dict() or (request.get_json(silent=True) or {})
    email       = data.get("email")
    full_name   = data.get("full_name")
    phone       = data.get("phone")
    job_title   = data.get("job_title")
    department  = data.get("department")

    if email:
        _exec_commit("UPDATE public.users SET email=%s WHERE id=%s", (email, uid))

    # ensure profiles row exists
    _exec_commit(
        "INSERT INTO public.profiles (user_id) VALUES (%s) ON CONFLICT (user_id) DO NOTHING",
        (uid,),
    )

    sets, params = [], []
    for col, val in [
        ("full_name", full_name),
        ("phone", phone),
        ("job_title", job_title),
        ("department", department),
    ]:
        if val is not None:
            sets.append(f"{col}=%s")
            params.append(val)

    if sets:
        params.append(uid)
        _exec_commit(
            f"UPDATE public.profiles SET {', '.join(sets)} WHERE user_id=%s",
            tuple(params),
        )

    return get_me()

@profile_bp.post("/api/me/avatar")
@jwt_required()
def upload_avatar():
    uid = _current_user_id()
    if not uid:
        return {"error": "Unauthorized"}, 401

    file = request.files.get("avatar")
    if not file:
        return {"error": "avatar file required"}, 400

    fname = secure_filename(file.filename) or "avatar.jpg"
    _, ext = os.path.splitext(fname)
    safe = f"user{uid}{ext or '.jpg'}"
    path = os.path.join(UPLOAD_DIR, safe)
    file.save(path)

    # Build URL from current request host to work in dev/prod
    url = request.host_url.rstrip("/") + f"/uploads/{safe}"

    _exec_commit(
        "INSERT INTO public.profiles (user_id) VALUES (%s) ON CONFLICT (user_id) DO NOTHING",
        (uid,),
    )
    _exec_commit(
        "UPDATE public.profiles SET avatar_url=%s WHERE user_id=%s",
        (url, uid),
    )

    return {"ok": True, "avatar_url": url}

@profile_bp.get("/uploads/<path:filename>")
def serve_upload(filename):
    return send_from_directory(UPLOAD_DIR, filename)

# ---------- CHANGE PASSWORD ----------
# CORS preflight (no auth)
@profile_bp.route("/api/me/password", methods=["OPTIONS"])
def change_password_options():
    return ("", 204)

@profile_bp.route("/api/me/password", methods=["POST", "PUT"])
@jwt_required()
def change_password():
    user_id = _current_user_id()
    if not user_id:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    try:
        data = request.get_json(silent=True) or {}
    except Exception:
        return jsonify({"success": False, "message": "Invalid JSON"}), 400

    current_password = (data.get("current_password") or "").strip()
    new_password     = (data.get("new_password") or "").strip()
    confirm_password = (data.get("confirm_password") or "").strip()

    if not current_password or not new_password or not confirm_password:
        return jsonify({"success": False, "message": "All fields are required"}), 400
    if new_password != confirm_password:
        return jsonify({"success": False, "message": "New password and confirm password do not match"}), 400
    if len(new_password) < 6:
        return jsonify({"success": False, "message": "New password must be at least 6 characters"}), 400

    row = _fetch_one("SELECT password_hash FROM public.users WHERE id=%s", (user_id,))
    table = "public.users"
    if not row or not row.get("password_hash"):
        row = _fetch_one("SELECT password_hash FROM public.patients WHERE id=%s", (user_id,))
        table = "public.patients"
    if not row or not row.get("password_hash"):
        return jsonify({"success": False, "message": "Account not found"}), 404

    stored_hash = row["password_hash"]
    if not _verify_password(stored_hash, current_password):
        return jsonify({"success": False, "message": "Current password is incorrect"}), 400

    new_hash = generate_password_hash(new_password, method="scrypt", salt_length=16)
    if not new_hash.startswith("scrypt:"):
        new_hash = f"scrypt:32768:8:1${new_hash.split('$', 1)[-1]}"

    _exec_commit(f"UPDATE {table} SET password_hash=%s WHERE id=%s", (new_hash, user_id))
    app.logger.info(f"✅ Password updated with scrypt for user {user_id}")
    return jsonify({"success": True, "message": "Password updated successfully"}), 200

# ---------- 2FA EMAIL (real DB columns) ----------
@profile_bp.post("/api/mfa/email/send")
@jwt_required()
def mfa_email_send():
    if not USE_MFA_COLUMNS:
        return {"error": "MFA columns disabled on server"}, 400

    uid = _current_user_id()
    if not uid:
        return {"error": "Unauthorized"}, 401

    code = f"{random.randint(0, 999999):06d}"
    expires = now_utc() + datetime.timedelta(minutes=10)

    # ensure row
    _exec_commit(
        "INSERT INTO public.profiles (user_id) VALUES (%s) ON CONFLICT (user_id) DO NOTHING",
        (uid,),
    )
    _exec_commit(
        """
        UPDATE public.profiles
           SET mfa_email_code=%s,
               mfa_email_expires_at=%s
         WHERE user_id=%s
        """,
        (code, expires, uid),
    )

    # In dev, log the code so you can test quickly
    app.logger.info("MFA email code for user %s -> %s (expires %s)", uid, code, expires.isoformat()+"Z")

    return jsonify({"ok": True, "message": "Code generated"})

@profile_bp.post("/api/mfa/email/verify")
@jwt_required()
def mfa_email_verify():
    if not USE_MFA_COLUMNS:
        return {"error": "MFA columns disabled on server"}, 400

    uid = _current_user_id()
    if not uid:
        return {"error": "Unauthorized"}, 401

    data = request.get_json(silent=True) or {}
    code = (data.get("code") or "").strip()
    if not code:
        return {"error": "Code required"}, 400

    row = execute_query(
        """
        SELECT mfa_email_code, mfa_email_expires_at
          FROM public.profiles
         WHERE user_id=%s
         LIMIT 1
        """,
        (uid,)
    )
    if not row:
        return {"error": "No MFA request found"}, 400

    rec = row[0]
    if rec.get("mfa_email_code") != code:
        return {"error": "Invalid code"}, 400

    exp = rec.get("mfa_email_expires_at")
    if not exp or now_utc() > exp:
        return {"error": "Code expired"}, 400

    _exec_commit(
        """
        UPDATE public.profiles
           SET mfa_email_enabled=true,
               mfa_email_verified_at=%s,
               mfa_email_code=NULL,
               mfa_email_expires_at=NULL
         WHERE user_id=%s
        """,
        (now_utc(), uid),
    )
    return jsonify({"ok": True, "message": "Email 2FA enabled"})

# ---------- USAGE ----------
@profile_bp.post("/api/usage/ping")
@jwt_required()
def usage_ping():
    uid = _current_user_id()
    if not uid:
        return {"error": "Unauthorized"}, 401

    try:
        ua = request.headers.get("User-Agent", "") or ""
        ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "").split(",")[0].strip()
        now = now_utc()

        # Fetch most recent session for this user
        rows = execute_query(
            """
            SELECT id,
                   started_at,
                   COALESCE(last_seen_at, started_at) AS last_seen_at
            FROM public.session_logs
            WHERE user_id=%s
            ORDER BY started_at DESC
            LIMIT 1
            """,
            (uid,),
        ) or []

        if not rows:
            # First ever session
            _exec_commit(
                """
                INSERT INTO public.session_logs (user_id, started_at, last_seen_at, user_agent, ip)
                VALUES (%s,%s,%s,%s,%s)
                """,
                (uid, now, now, ua, ip),
            )
            return {"ok": True}

        last = rows[0]
        # Be defensive about NULL / strings
        last_started = _aware(last.get("started_at")) if last.get("started_at") else now
        last_seen    = _aware(last.get("last_seen_at")) if last.get("last_seen_at") else last_started

        if not isinstance(last_seen, datetime.datetime):
            last_seen = now

        # Create a new session if the gap is bigger than SESSION_GAP_MINUTES
        gap_seconds = max(0, int((now - last_seen).total_seconds()))
        if gap_seconds > SESSION_GAP_MINUTES * 60:
            _exec_commit(
                """
                INSERT INTO public.session_logs (user_id, started_at, last_seen_at, user_agent, ip)
                VALUES (%s,%s,%s,%s,%s)
                """,
                (uid, now, now, ua, ip),
            )
        else:
            _exec_commit(
                """
                UPDATE public.session_logs
                SET last_seen_at=%s, user_agent=%s, ip=%s
                WHERE id=%s
                """,
                (now, ua, ip, last["id"]),
            )

        return {"ok": True}
    except Exception as e:
        app.logger.error("usage_ping failed: %r", e, exc_info=True)
        return jsonify({"error": "ping-failed"}), 200

@profile_bp.get("/api/me/sessions")
@jwt_required()
def sessions_list():
    uid = _current_user_id()
    if not uid:
        return {"error": "Unauthorized"}, 401

    days = int(request.args.get("days", 14))
    since = now_utc() - datetime.timedelta(days=days)

    rows = execute_query(
        """
        SELECT id, started_at, COALESCE(last_seen_at, started_at) AS last_seen_at, user_agent, ip
          FROM public.session_logs
         WHERE user_id=%s AND started_at >= %s
         ORDER BY started_at DESC
        """,
        (uid, since),
    )

    out = []
    for r in rows:
        dur = int((_aware(r["last_seen_at"]) - _aware(r["started_at"])).total_seconds())
        s_iso = _aware(r["started_at"]).isoformat().replace("+00:00", "Z")
        e_iso = _aware(r["last_seen_at"]).isoformat().replace("+00:00", "Z")
        out.append(
            {
                "id": r["id"],
                "started_at": s_iso,
                "last_seen_at": e_iso,
                "duration_seconds": max(dur, 0),
                "user_agent_short": ua_short(r["user_agent"] or ""),
                "ip": r["ip"],
            }
        )

    return jsonify({"sessions": out})

@profile_bp.get("/api/me/usage/summary")
@jwt_required()
def usage_summary():
    uid = _current_user_id()
    if not uid:
        return {"error": "Unauthorized"}, 401

    days = int(request.args.get("days", 7)) 
    
    rows = execute_query(
        """
        SELECT started_at, COALESCE(last_seen_at, started_at) AS last_seen_at
          FROM public.session_logs
         WHERE user_id=%s
        """,
        (uid,),
    )

    today_local = to_local(now_utc()).date()
    since_local = today_local - datetime.timedelta(days=days - 1)
    today_secs = 0
    week_secs = 0

    for r in rows:
        s = to_local(_aware(r["started_at"]))
        e = to_local(_aware(r["last_seen_at"]))
        if e < s:
            continue

        cur = max(s.date(), since_local)
        end_day = e.date()
        while cur <= end_day:
            d_start, d_end = day_bounds(cur)
            sec = overlap_seconds(s, e, d_start, d_end)
            if sec > 0:
                if cur == today_local:
                    today_secs += sec
                if cur >= since_local:
                    week_secs += sec
            cur += datetime.timedelta(days=1)

    return jsonify(
        {"today_seconds": int(max(today_secs, 0)), "week_seconds": int(max(week_secs, 0))}
    )

@profile_bp.get("/api/me/usage/daily")
@jwt_required()
def usage_daily():
    """
    Modes:
      - default / ?days=7 or ?start=YYYY-MM-DD&end=YYYY-MM-DD → returns {"days":[{date,seconds},...]}
      - ?view=week  → Monday..Sunday of current week as {"days":[...]}
      - ?view=month_weeks → current month, buckets per Mon..Sun week {"weeks":[{label,seconds},...]}
    """
    uid = _current_user_id()
    if not uid:
        return {"error": "Unauthorized"}, 401

    view = (request.args.get("view") or "").strip()
    days = request.args.get("days", type=int)
    start_q = request.args.get("start")
    end_q = request.args.get("end")

    today_local = to_local(now_utc()).date()

    # ----- WEEK (Mon..Sun) -----
    if view == "week":
        # Monday = 0 ... Sunday = 6
        monday = today_local - datetime.timedelta(days=today_local.weekday())
        sunday = monday + datetime.timedelta(days=6)
        start_dt_local, _ = day_bounds(monday)
        _, end_dt_local = day_bounds(sunday)
        start_dt_utc = start_dt_local.astimezone(datetime.timezone.utc)
        end_dt_utc = end_dt_local.astimezone(datetime.timezone.utc)

        rows = execute_query(
            """
            SELECT started_at, COALESCE(last_seen_at, started_at) AS last_seen_at
              FROM public.session_logs
             WHERE user_id=%s
               AND last_seen_at >= %s
               AND started_at < %s
            """,
            (uid, start_dt_utc, end_dt_utc),
        )

        # sum per day
        sums = { (monday + datetime.timedelta(days=i)): 0 for i in range(7) }
        for r in rows:
            s = to_local(_aware(r["started_at"]))
            e = to_local(_aware(r["last_seen_at"]))
            if e < s:
                continue
            cur = max(s.date(), monday)
            end_day = min(e.date(), sunday)
            while cur <= end_day:
                d_start, d_end = day_bounds(cur)
                sec = overlap_seconds(s, e, d_start, d_end)
                if sec > 0:
                    sums[cur] += sec
                cur += datetime.timedelta(days=1)

        return jsonify({"days": [{"date": d.isoformat(), "seconds": int(sums[d])} for d in sorted(sums.keys())]})

    # ----- MONTH (per-week buckets, Mon..Sun) -----
    if view == "month_weeks":
        first_day = today_local.replace(day=1)
        last_day = today_local.replace(day=calendar.monthrange(today_local.year, today_local.month)[1])

        # Fetch all sessions overlapping the month
        month_start_local, _ = day_bounds(first_day)
        _, month_end_local = day_bounds(last_day)
        month_start_utc = month_start_local.astimezone(datetime.timezone.utc)
        month_end_utc = month_end_local.astimezone(datetime.timezone.utc)

        rows = execute_query(
            """
            SELECT started_at, COALESCE(last_seen_at, started_at) AS last_seen_at
              FROM public.session_logs
             WHERE user_id=%s
               AND last_seen_at >= %s
               AND started_at < %s
            """,
            (uid, month_start_utc, month_end_utc),
        )

        # Build week buckets (Mon..Sun) covering the month
        first_monday = first_day - datetime.timedelta(days=first_day.weekday())
        buckets = []
        wk = 1
        cur_start = first_monday
        while cur_start <= last_day:
            cur_end = cur_start + datetime.timedelta(days=7)  # exclusive
            # intersect bucket with the month window
            bucket_start = max(cur_start, first_day)
            bucket_end = min(cur_end - datetime.timedelta(seconds=1), last_day)  # inclusive day end

            # sum overlap with sessions
            b_start_dt, _ = day_bounds(bucket_start)
            _, b_end_dt = day_bounds(bucket_end)
            total = 0
            for r in rows:
                s = to_local(_aware(r["started_at"]))
                e = to_local(_aware(r["last_seen_at"]))
                if e <= b_start_dt or s >= b_end_dt:
                    continue
                total += overlap_seconds(s, e, b_start_dt, b_end_dt)

            buckets.append({"label": f"Week {wk}", "seconds": int(total)})
            wk += 1
            cur_start = cur_start + datetime.timedelta(days=7)

        return jsonify({"weeks": buckets})

    # ----- DEFAULT DAILY (today / last N / custom) -----
    if start_q and end_q:
        start_local = datetime.date.fromisoformat(start_q)
        end_local = datetime.date.fromisoformat(end_q)
    else:
        if not days:
            days = 7
        end_local = today_local
        start_local = end_local - datetime.timedelta(days=(days - 1))

    # Convert the local day range to UTC datetimes to fetch overlapping sessions
    start_dt_local, _ = day_bounds(start_local)
    _, end_dt_local = day_bounds(end_local)
    start_dt_utc = start_dt_local.astimezone(datetime.timezone.utc)
    end_dt_utc = end_dt_local.astimezone(datetime.timezone.utc)

    rows = execute_query(
        """
        SELECT started_at, COALESCE(last_seen_at, started_at) AS last_seen_at
          FROM public.session_logs
         WHERE user_id=%s
           AND last_seen_at >= %s
           AND started_at < %s
        """,
        (uid, start_dt_utc, end_dt_utc),
    )

    from collections import defaultdict
    sums = defaultdict(int)

    for r in rows:
        s = to_local(_aware(r["started_at"]))
        e = to_local(_aware(r["last_seen_at"]))
        if e < s:
            continue

        cur = max(s.date(), start_local)
        end_day = min(e.date(), end_local)

        while cur <= end_day:
            d_start, d_end = day_bounds(cur)
            sec = overlap_seconds(s, e, d_start, d_end)
            if sec > 0:
                sums[cur] += sec
            cur += datetime.timedelta(days=1)

    result = []
    d = start_local
    while d <= end_local:
        result.append({"date": d.isoformat(), "seconds": int(sums.get(d, 0))})
        d += datetime.timedelta(days=1)

    return jsonify({"days": result})

@profile_bp.post("/api/mfa/email/disable")
@jwt_required()
def mfa_email_disable():
    uid = _current_user_id()
    if not uid:
        return {"error": "Unauthorized"}, 401
    _exec_commit("""
        UPDATE public.profiles
           SET mfa_email_enabled=false,
               mfa_email_verified_at=NULL,
               mfa_email_code=NULL,
               mfa_email_expires_at=NULL
         WHERE user_id=%s
    """, (uid,))
    return jsonify({"ok": True})
