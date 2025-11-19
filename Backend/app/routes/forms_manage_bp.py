# app/routes/forms_manage_bp.py
from flask import Blueprint, request, jsonify
from datetime import datetime
import traceback

# Attempt to reuse your project's DB helper functions if available.
# These imports mirror the patterns used elsewhere in your project.
try:
    from app.database import get_cursor, fetch_all as _db_fetch_all, execute_query as _db_execute_query
except Exception:
    # Fallback relative import (in case this file is executed as a module)
    from ..database import get_cursor, fetch_all as _db_fetch_all, execute_query as _db_execute_query

forms_manage_bp = Blueprint("forms_manage_bp", __name__)

def fetch_all(query, params=None):
    """
    Wrapper that prefers project's fetch_all helper if present,
    otherwise uses a simple cursor-based implementation.
    """
    if _db_fetch_all:
        return _db_fetch_all(query, params)
    conn, cur = get_cursor()
    try:
        cur.execute(query, params or ())
        rows = cur.fetchall()
        cols = [d[0] for d in cur.description]
        return [dict(zip(cols, r)) for r in rows]
    finally:
        try:
            cur.close()
        except Exception:
            pass
        conn.close()

def execute_query(query, params=None, commit=False, returning=False):
    """
    Wrapper that prefers project's execute_query helper if present,
    otherwise runs the SQL and optionally commits/returns.
    """
    if _db_execute_query:
        return _db_execute_query(query, params or (), commit=commit)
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

# -------------------------------------------------------
# GET overdue/uncompleted forms for a patient
# -------------------------------------------------------
@forms_manage_bp.route("/patients/<int:patient_id>/forms/overdue", methods=["GET"])
def get_overdue_forms(patient_id):
    """
    Return overdue (due_date < today) forms for a patient that are not completed.
    Completion is computed from FormFields + latest FormResponses (no persistent 'completion' column needed).
    Response JSON: list of objects with keys:
      form_id, form_name, due_date, status, total_fields, answered_fields, completion
    """
    try:
        query = """
        WITH LatestSubmission AS (
            SELECT
                submission_id,
                form_id,
                patient_id,
                submitted_at,
                ROW_NUMBER() OVER (PARTITION BY form_id, patient_id ORDER BY submitted_at DESC) AS rn
            FROM FormSubmissions
            WHERE patient_id = %s
        )
        SELECT
            fs.form_id,
            COALESCE(f.form_name, '') AS form_name,
            fs.due_date,
            fs.status,
            COUNT(ff.field_id) AS total_fields,
            COUNT(
                CASE
                    WHEN fr.response_value IS NOT NULL AND TRIM(fr.response_value) <> '' THEN 1
                END
            ) AS answered_fields,
            CAST(
                COALESCE(
                    (100.0 * COUNT(
                        CASE
                            WHEN fr.response_value IS NOT NULL AND TRIM(fr.response_value) <> '' THEN 1
                        END
                    )) / NULLIF(COUNT(ff.field_id), 0),
                    0
                ) AS NUMERIC(5,2)
            ) AS completion
        FROM form_status fs
        LEFT JOIN forms f ON f.form_id = fs.form_id
        LEFT JOIN LatestSubmission ls ON ls.form_id = fs.form_id AND ls.patient_id = fs.patient_id AND ls.rn = 1
        LEFT JOIN FormFields ff ON ff.form_id = fs.form_id
        LEFT JOIN FormResponses fr ON fr.submission_id = ls.submission_id AND fr.field_id = ff.field_id
        WHERE fs.patient_id = %s
          AND fs.due_date < CURRENT_DATE
          AND COALESCE(fs.status, '') <> 'Completed'
        GROUP BY fs.form_id, f.form_name, fs.due_date, fs.status
        HAVING
          CAST(
            COALESCE(
              (100.0 * COUNT(
                CASE WHEN fr.response_value IS NOT NULL AND TRIM(fr.response_value) <> '' THEN 1 END
              )) / NULLIF(COUNT(ff.field_id), 0),
              0
            ) AS NUMERIC(5,2)
          ) < 100
        ORDER BY fs.due_date ASC, fs.form_id ASC
        """
        # Note: query uses patient_id in two places; we pass it twice to match placeholders
        rows = fetch_all(query, (patient_id, patient_id))
        out = []
        for r in rows:
            out.append({
                "form_id": r.get("form_id"),
                "form_name": r.get("form_name"),
                "due_date": r.get("due_date").isoformat() if r.get("due_date") else None,
                "status": r.get("status"),
                "total_fields": int(r.get("total_fields") or 0),
                "answered_fields": int(r.get("answered_fields") or 0),
                "completion": float(r.get("completion") or 0.0),
            })
        return jsonify(out), 200
    except Exception as e:
        traceback.print_exc()
        message = f"get_overdue_forms failed: {str(e)}"
        print(message)
        return jsonify({"error": message}), 500

# -------------------------------------------------------
# POST expire forms for a patient
# -------------------------------------------------------
@forms_manage_bp.route("/patients/<int:patient_id>/forms/expire", methods=["POST"])
def expire_forms(patient_id):
    """
    Expire forms assigned to a patient.
    Request JSON:
      { "formIds": ["123","456"] }  -> expire only those
      { "formIds": null }           -> expire ALL overdue forms for this patient (due_date < CURRENT_DATE and not Completed)
    Returns: { "message": "...", "expired": N }
    """
    data = request.get_json(silent=True) or {}
    form_ids = data.get("formIds", None)

    try:
        if form_ids is None:
            # Expire all overdue, not-completed forms for the patient
            q = """
            UPDATE form_status
            SET status = 'Expired'
            WHERE patient_id = %s
              AND due_date < CURRENT_DATE
              AND COALESCE(status, '') <> 'Completed'
            """
            affected = execute_query(q, (patient_id,), commit=True)
            return jsonify({"message": "All overdue forms expired", "expired": int(affected or 0)}), 200

        if not isinstance(form_ids, list):
            return jsonify({"error": "formIds must be an array or null"}), 400

        # Clean ids (convert possible numeric strings to ints)
        cleaned = []
        for fid in form_ids:
            if fid is None:
                continue
            try:
                cleaned.append(int(fid))
            except Exception:
                cleaned.append(str(fid))

        # Use ANY() with list parameter — your project's DB helper should handle passing arrays to psycopg2.
        q2 = """
        UPDATE form_status
        SET status = 'Expired'
        WHERE patient_id = %s
          AND form_id = ANY(%s)
        """
        affected = execute_query(q2, (patient_id, cleaned), commit=True)
        return jsonify({"message": "Selected forms expired", "expired": int(affected or 0)}), 200
    except Exception as e:
        traceback.print_exc()
        message = f"expire_forms failed: {str(e)}"
        print(message)
        return jsonify({"error": message}), 500
