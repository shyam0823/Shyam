# Backend/app/routes/patient_actions.py
import uuid
import datetime
import io
import base64
import os
import traceback

from dotenv import load_dotenv
from flask import Blueprint, request, jsonify, url_for, current_app

# ensure .env is loaded (idempotent if already loaded in app/__init__.py)
load_dotenv()

# get_cursor expected from your database module (adjust if your module is named differently)
from ..database import get_cursor

# qrcode library used to produce PNG in-memory (optional)
try:
    import qrcode
except Exception:
    qrcode = None

# Twilio optional (only used if env vars present and library available)
try:
    from twilio.rest import Client as TwilioClient
except Exception:
    TwilioClient = None

patient_actions_bp = Blueprint("patient_actions", __name__)
patients_bp = Blueprint("patients_bp", __name__)

# -------------------------
# DB helpers (lightweight)
# -------------------------
def fetch_all(query, params=None):
    """
    Execute query and return list of dict rows where possible (column names -> keys).
    Falls back to returning tuples if cursor.description is missing.
    """
    conn, cur = get_cursor()
    try:
        cur.execute(query, params or ())
        rows = cur.fetchall()
        if not rows:
            return []
        # build columns list if available
        if cur.description:
            cols = [d[0] for d in cur.description]
            result = []
            for r in rows:
                # r could already be a dict in some DB wrappers; handle that
                if isinstance(r, dict):
                    result.append(r)
                else:
                    # tuple/list -> map with column names
                    try:
                        result.append(dict(zip(cols, r)))
                    except Exception:
                        # fallback to raw row
                        result.append(r)
            return result
        else:
            # no description -> return raw rows
            return rows
    finally:
        try:
            cur.close()
        except Exception:
            pass
        try:
            conn.close()
        except Exception:
            pass


def execute(query, params=None):
    conn, cur = get_cursor()
    try:
        cur.execute(query, params or ())
        conn.commit()
    finally:
        try:
            cur.close()
        except Exception:
            pass
        try:
            conn.close()
        except Exception:
            pass


# -------------------------
# Generate Direct Link
# POST /api/patients/<pid>/forms/generate_link
# -------------------------
@patient_actions_bp.route("/api/patients/<int:pid>/forms/generate_link", methods=["POST"])
def generate_link(pid):
    """
    Generate an opaque token for the patient's assigned forms and persist it.
    Returns { link: "<external_url>", token: "<uuid>", form_ids: "1,2,3" } on success.
    This implementation is defensive about the shape of DB rows and logs what it sees.
    """
    try:
        # fetch active assigned forms (defensive; make sure column name matches yours)
        rows = fetch_all(
            "SELECT form_id FROM form_status WHERE patient_id=%s AND status='Active'",
            (pid,),
        )

        # Log for debugging (inspect server console when calling the endpoint)
        current_app.logger.info("generate_link: raw rows for pid=%s -> %s", pid, repr(rows))

        if not rows:
            # helpful message for client; server log contains the rows as well.
            return jsonify({"error": "No active forms assigned to this patient"}), 400

        # rows may be list of dicts: [{"form_id": 1}, ...] OR list of tuples OR list of ints
        ids = []
        non_numeric = []
        for r in rows:
            val = None
            if isinstance(r, dict):
                # try common keys in order
                for key in ("form_id", "formId", "form", "id"):
                    if key in r and r[key] is not None:
                        val = r[key]
                        break
            else:
                # r might be tuple/list or plain scalar
                if isinstance(r, (list, tuple)) and len(r) > 0:
                    val = r[0]
                else:
                    val = r

            # coerce numeric-like strings to int, skip non-numeric
            try:
                ival = int(val)
                ids.append(ival)
            except Exception:
                non_numeric.append(val)
                continue

        # remove duplicates & sort
        ids = sorted(set(ids))

        current_app.logger.info("generate_link: parsed numeric ids=%s non_numeric=%s", ids, non_numeric)

        if not ids:
            # log to help debugging
            current_app.logger.warning(
                "generate_link: no numeric form ids found for pid=%s — rows=%s non_numeric=%s",
                pid,
                repr(rows),
                non_numeric,
            )
            return jsonify({"error": "No valid numeric form IDs found for this patient", "details": {"non_numeric": non_numeric}}), 400

        form_ids_csv = ",".join(str(i) for i in ids)

        token = str(uuid.uuid4())
        expires_at = datetime.datetime.utcnow() + datetime.timedelta(days=7)

        # persist token
        execute(
            "INSERT INTO patient_form_links (patient_id, token, form_ids, created_at, expires_at) VALUES (%s,%s,%s,NOW(),%s)",
            (pid, token, form_ids_csv, expires_at),
        )

        # Build external URL that the frontend / patient clicks
        link = url_for("homepage.fill_form_qr", token=f"{pid}-{token}", _external=True)
        return jsonify({"link": link, "token": token, "form_ids": form_ids_csv}), 200

    except Exception as e:
        current_app.logger.exception("generate_link error: %s", str(e))
        return jsonify({"error": "Internal server error"}), 500


# -------------------------
# Generate Forms QR Code (PNG data URI)
# GET /api/patients/<pid>/forms/qr
# Optional: ?token=<token>
# -------------------------
@patient_actions_bp.route("/api/patients/<int:pid>/forms/qr", methods=["GET"])
def generate_qr(pid):
    try:
        token = request.args.get("token")

        if not token:
            rows = fetch_all(
                "SELECT token, expires_at FROM patient_form_links WHERE patient_id=%s ORDER BY created_at DESC LIMIT 1",
                (pid,),
            )
            if not rows:
                return jsonify({"error": "No link/token found for this patient"}), 404
            # rows[0] should be dict-like from fetch_all
            token = rows[0].get("token") if isinstance(rows[0], dict) else rows[0][0]
            expires_at = rows[0].get("expires_at") if isinstance(rows[0], dict) else None
            if expires_at and isinstance(expires_at, datetime.datetime) and datetime.datetime.utcnow() > expires_at:
                return jsonify({"error": "Latest token is expired"}), 410

        link = url_for("homepage.fill_form_qr", token=f"{pid}-{token}", _external=True)

        # If qrcode isn't installed, return plain link only
        if qrcode is None:
            return jsonify({"link": link, "qr_url": None}), 200

        img = qrcode.make(link)
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        img_b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        return jsonify({"qr_url": f"data:image/png;base64,{img_b64}", "link": link}), 200

    except Exception as e:
        current_app.logger.exception("generate_qr error: %s", str(e))
        return jsonify({"error": "Internal server error"}), 500


# -------------------------
# Patient Direct Forms Link (last non-expired)
# GET /api/patients/<pid>/forms/patient_link
# -------------------------
@patient_actions_bp.route("/api/patients/<int:pid>/forms/patient_link", methods=["GET"])
def patient_link(pid):
    try:
        rows = fetch_all(
            "SELECT token, expires_at FROM patient_form_links WHERE patient_id=%s ORDER BY created_at DESC LIMIT 1",
            (pid,),
        )
        if not rows:
            return jsonify({"error": "No link found"}), 404

        row0 = rows[0] if isinstance(rows[0], dict) else None
        token = row0.get("token") if row0 else rows[0][0]
        expires_at = row0.get("expires_at") if row0 else None
        if expires_at and isinstance(expires_at, datetime.datetime) and datetime.datetime.utcnow() > expires_at:
            return jsonify({"error": "Link expired"}), 410

        link = url_for("homepage.fill_form_qr", token=f"{pid}-{token}", _external=True)
        return jsonify({"link": link}), 200

    except Exception as e:
        current_app.logger.exception("patient_link error: %s", str(e))
        return jsonify({"error": "Internal server error"}), 500


# -------------------------
# Re-send Forms (email and optionally sms)
# POST /api/patients/<pid>/forms/resend
# body: { "delivery": "patient" | "sms" | "both" }  (default: "patient")
# -------------------------
@patient_actions_bp.route("/api/patients/<int:pid>/forms/resend", methods=["POST"])
def resend(pid):
    try:
        # --- DEBUG: log what this request-handler process actually sees (no secrets printed) ---
        sender_present = bool(os.getenv("SENDER_EMAIL"))
        sender_pwd = os.getenv("SENDER_PASSWORD")
        pwd_len = len(sender_pwd) if sender_pwd is not None else 0
        current_app.logger.info(
            "resend (debug): module=%s file=%s SENDER_EMAIL_present=%s SENDER_PASSWORD_len=%s",
            __name__, __file__, sender_present, pwd_len
        )
        # ------------------------------------------------------------------------------

        data = request.get_json(silent=True) or {}
        delivery = (data.get("delivery") or "patient").lower()

        # patient contacts
        p_rows = fetch_all("SELECT id, first_name, last_name, email, phone FROM patients WHERE id=%s", (pid,))
        if not p_rows:
            return jsonify({"error": "Patient not found"}), 404
        p = p_rows[0] if isinstance(p_rows[0], dict) else None
        # convenience
        email = p.get("email") if p else None
        phone = p.get("phone") if p else None
        first_name = p.get("first_name") if p else ""

        # find latest token (if none, create it like generate_link does)
        rows = fetch_all(
            "SELECT token, form_ids, expires_at FROM patient_form_links WHERE patient_id=%s ORDER BY created_at DESC LIMIT 1",
            (pid,),
        )

        form_ids_csv = None
        token = None

        if rows:
            r0 = rows[0]
            token = r0.get("token") if isinstance(r0, dict) else r0[0]
            expires_at = r0.get("expires_at") if isinstance(r0, dict) else None
            if expires_at and isinstance(expires_at, datetime.datetime) and datetime.datetime.utcnow() > expires_at:
                # treat as expired -> force regeneration
                token = None
                form_ids_csv = None
            else:
                form_ids_csv = r0.get("form_ids") if isinstance(r0, dict) else None

        if not token:
            # create a new token based on current assigned forms
            assigned = fetch_all("SELECT form_id FROM form_status WHERE patient_id=%s AND status='Active'", (pid,))
            if not assigned:
                return jsonify({"error": "No active forms to resend"}), 400

            # parse numeric ids
            ids = []
            for r in assigned:
                val = None
                if isinstance(r, dict):
                    val = r.get("form_id") or r.get("id") or r.get("form")
                else:
                    if isinstance(r, (list, tuple)) and len(r) > 0:
                        val = r[0]
                    else:
                        val = r
                try:
                    ids.append(int(val))
                except Exception:
                    continue
            ids = sorted(set(ids))
            if not ids:
                return jsonify({"error": "No valid assigned forms to resend"}), 400
            form_ids_csv = ",".join(str(i) for i in ids)
            token = str(uuid.uuid4())
            expires_at = datetime.datetime.utcnow() + datetime.timedelta(days=7)
            execute(
                "INSERT INTO patient_form_links (patient_id, token, form_ids, created_at, expires_at) VALUES (%s,%s,%s,NOW(),%s)",
                (pid, token, form_ids_csv, expires_at),
            )

        link = url_for("homepage.fill_form_qr", token=f"{pid}-{token}", _external=True)

        result = {"email_sent": False, "sms_sent": False, "errors": []}

        # SEND EMAIL (if requested and email present)
        if delivery in ("patient", "both"):
            if not email:
                current_app.logger.warning("resend: delivery includes email but patient has no email (pid=%s)", pid)
                result["errors"].append("email:recipient not found")
            else:
                try:
                    sender = os.getenv("SENDER_EMAIL")
                    password = os.getenv("SENDER_PASSWORD")
                    if not sender or not password:
                        current_app.logger.error("resend email failed: SENDER_EMAIL or SENDER_PASSWORD not configured in environment (runtime check)")
                        return jsonify({"ok": False, "error": "SENDER_EMAIL or SENDER_PASSWORD not configured in environment"}), 500

                    # Minimal plaintext email. Replace with your templating if needed.
                    body = f"Hello {first_name or ''},\n\nPlease fill your forms here:\n\n{link}\n\nThanks."
                    import smtplib
                    from email.mime.text import MIMEText

                    msg = MIMEText(body)
                    msg["Subject"] = "Forms from GIA"
                    msg["From"] = sender
                    msg["To"] = email

                    smtp_host = os.getenv("SMTP_HOST", "smtp.gmail.com")
                    smtp_port = int(os.getenv("SMTP_PORT", 587))

                    server = smtplib.SMTP(smtp_host, smtp_port, timeout=20)
                    try:
                        server.starttls()
                    except Exception:
                        current_app.logger.debug("resend: STARTTLS failed or not supported; continuing without it")
                    server.login(sender, password)
                    server.sendmail(sender, [email], msg.as_string())
                    server.quit()

                    result["email_sent"] = True

                    # update email_sent timestamp for assigned forms
                    for fid in (form_ids_csv or "").split(","):
                        if not fid:
                            continue
                        try:
                            execute(
                                "UPDATE form_status SET email_sent = NOW(), qr=%s WHERE patient_id=%s AND form_id=%s",
                                (f"{pid}-{token}", pid, int(fid)),
                            )
                        except Exception:
                            current_app.logger.exception("update email_sent failed for fid=%s pid=%s", fid, pid)

                except Exception as e:
                    current_app.logger.exception("resend email failed: %s", str(e))
                    result["errors"].append(f"email:{str(e)}")

        # SEND SMS via Twilio (if requested and phone present)
        if delivery in ("sms", "both"):
            if not phone:
                current_app.logger.warning("resend: delivery includes sms but patient has no phone (pid=%s)", pid)
                result["errors"].append("sms:recipient not found")
            else:
                try:
                    tw_sid = os.getenv("TWILIO_SID")
                    tw_token = os.getenv("TWILIO_AUTH_TOKEN")
                    tw_from = os.getenv("TWILIO_FROM")
                    if not (tw_sid and tw_token and tw_from and TwilioClient):
                        current_app.logger.error("resend sms failed: Twilio not configured or library missing")
                        return jsonify({"ok": False, "error": "Twilio not configured or library missing"}), 500

                    client = TwilioClient(tw_sid, tw_token)
                    to_number = phone

                    if not to_number.startswith("+"):
                        digits = "".join(ch for ch in to_number if ch.isdigit())
                        if len(digits) == 10:
                            to_number = "+91" + digits
                        else:
                            to_number = "+" + digits

                    message = client.messages.create(body=f"Please fill your forms: {link}", from_=tw_from, to=to_number)
                    result["sms_sent"] = True

                    for fid in (form_ids_csv or "").split(","):
                        if not fid:
                            continue
                        try:
                            execute(
                                "UPDATE form_status SET sms_sent = NOW(), qr=%s WHERE patient_id=%s AND form_id=%s",
                                (f"{pid}-{token}", pid, int(fid)),
                            )
                        except Exception:
                            current_app.logger.exception("update sms_sent failed for fid=%s pid=%s", fid, pid)

                except Exception as e:
                    current_app.logger.exception("resend sms failed: %s", str(e))
                    result["errors"].append(f"sms:{str(e)}")

        return jsonify({"message": "Resend attempted", "link": link, "result": result}), 200

    except Exception as e:
        current_app.logger.exception("resend error: %s", str(e))
        return jsonify({"error": "Internal server error"}), 500


# -------------------------
# Patient summary (basic)
# GET /api/patients/<pid>/summary
# -------------------------
@patient_actions_bp.route("/api/patients/<int:pid>/summary", methods=["GET"])
def summary(pid):
    try:
        p = fetch_all("SELECT id, first_name, last_name, email, phone, dob FROM patients WHERE id=%s", (pid,))
        if not p:
            return jsonify({"error": "Not found"}), 404
        patient = p[0] if isinstance(p[0], dict) else None

        appts = fetch_all("SELECT appointment_id, start_at, status, provider FROM appointments WHERE patient_id=%s ORDER BY start_at DESC", (pid,))

        forms = fetch_all(
            """
            SELECT fs.form_id, COALESCE(f.form_name, '') as form_name, fs.status, fs.due_date, fs.location,
                   fs.email_sent, fs.sms_sent
            FROM form_status fs
            LEFT JOIN forms f ON fs.form_id = f.form_id
            WHERE fs.patient_id = %s
            ORDER BY f.form_name NULLS LAST
            """,
            (pid,),
        )

        return jsonify({"patient": patient, "appointments": appts, "forms": forms}), 200

    except Exception as e:
        current_app.logger.exception("summary error: %s", str(e))
        return jsonify({"error": "Internal server error"}), 500
    
    
    
# ensure this file defines patient_actions_bp = Blueprint("patient_actions", __name__)
@patient_actions_bp.route("/api/patients/<int:patient_id>/location", methods=["PATCH", "POST"])
@patient_actions_bp.route("/api/patients/<int:patient_id>", methods=["PUT"], endpoint="patient_actions_update_patient_compat")
def update_patient_location(patient_id):
    """
    Update a patient's location. Accepts:
      - PATCH /api/patients/<id>/location     { "location_id": 123 }   (preferred)
      - POST  /api/patients/<id>/location     { "location_id": 123 }   (fallback)
      - PUT   /api/patients/<id>              { "location_id": 123 }   (fallback, route exists in your app map)
    Returns 200 JSON on success, 4xx on client error, 500 on server error.
    """
    data = request.get_json(silent=True) or {}
    # Accept either "location_id" (preferred) or "location" for compatibility
    location_id = data.get("location_id")
    if location_id is None:
        # also accept "location" if your frontend uses that key
        location_id = data.get("location")

    if location_id is None:
        return jsonify({"error": "location_id required"}), 400

    # coerce to int if numeric-like
    try:
        location_id = int(location_id)
    except Exception:
        # if not numeric and you store name instead, handle accordingly.
        pass

    conn, cur = get_cursor()
    try:
        # Update the column you actually use for patient location. Example uses `location_id`.
        cur.execute(
            "UPDATE patients SET location_id = %s WHERE id = %s RETURNING id, location_id",
            (location_id, patient_id),
        )
        row = cur.fetchone()
        conn.commit()
        if not row:
            return jsonify({"error": "Patient not found"}), 404

        # row may be a dict (if your DB helper returns dict rows) or a tuple
        try:
            pid = row["id"] if isinstance(row, dict) else row[0]
            loc = row["location_id"] if isinstance(row, dict) else row[1]
        except Exception:
            pid = patient_id
            loc = location_id

        return jsonify({"message": "Location updated", "patient_id": pid, "location_id": loc}), 200
    except Exception as e:
        conn.rollback()
        current_app.logger.exception("update_patient_location error: %s", str(e))
        return jsonify({"error": "Internal server error"}), 500
    finally:
        try:
            cur.close()
        except Exception:
            pass
        try:
            conn.close()
        except Exception:
            pass
