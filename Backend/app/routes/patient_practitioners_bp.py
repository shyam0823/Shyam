# app/routes/patient_practitioners_bp.py
"""
Robust practitioner + patient-practitioner assignment blueprint.

This implementation explicitly maps cursor.description -> row values to avoid
any helper-return-shape issues.
"""
from flask import Blueprint, request, jsonify, current_app
from app.database import get_cursor, fetch_all  # fetch_all is still used for convenience in a couple places
import traceback

patient_practitioners_bp = Blueprint("patient_practitioners_bp", __name__)


# -------------------------
# Low-level helper: execute a read query and return list[dict]
# -------------------------
def _rows_from_query(query, params=None):
    """
    Execute query using a fresh connection and return list of dicts where keys
    are the column names from cursor.description and values are the returned values.
    This avoids depending on any wrapper semantics.
    """
    conn, cur = get_cursor()
    try:
        try:
            # Try to avoid leaving transactions open on errors
            conn.autocommit = True
        except Exception:
            pass

        cur.execute(query, params or ())
        rows = cur.fetchall()
        cols = [d[0] for d in cur.description] if cur.description else []
        out = []
        for r in rows:
            # r may be tuple; map by index
            if isinstance(r, (list, tuple)):
                out.append({cols[i]: r[i] for i in range(len(cols))})
            elif isinstance(r, dict):
                # some helpers already return dicts
                out.append(r)
            else:
                # fallback: try to convert
                out.append({cols[i]: getattr(r, cols[i], None) for i in range(len(cols))})
        return out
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
# Utility: normalize whatever row shape into frontend-friendly object
# -------------------------
def _normalize_practitioner_row(r):
    # r could have keys like id, first_name, firstName, etc.
    return {
        "id": r.get("id") or r.get("Id") or r.get("ID"),
        "firstName": r.get("first_name") or r.get("firstName") or r.get("firstname") or "",
        "lastName": r.get("last_name") or r.get("lastName") or r.get("lastname") or "",
        "email": r.get("email") or r.get("Email") or ""
    }


# -------------------------
# GET /practitioners - list all practitioners (normalized)
# -------------------------
@patient_practitioners_bp.route("/practitioners", methods=["GET"])
def list_all_practitioners():
    """
    Return JSON array: [{ id, firstName, lastName, email }, ...]
    Tries practitioners table first, then profiles, then users.
    """
    try:
        queries = [
            "SELECT id, first_name, last_name, email FROM practitioners ORDER BY first_name NULLS LAST, last_name NULLS LAST",
            "SELECT id, first_name, last_name, email FROM profiles ORDER BY first_name NULLS LAST, last_name NULLS LAST",
            "SELECT id, first_name, last_name, email FROM users ORDER BY first_name NULLS LAST, last_name NULLS LAST"
        ]
        rows = []
        last_exc = None
        for q in queries:
            try:
                rows = _rows_from_query(q)
                if rows:
                    break
            except Exception as e:
                current_app.logger.debug("query failed (%s): %s", q, e)
                last_exc = e
                # try next
                continue

        # If rows is empty but queries executed without exception, it's fine (empty list)
        # Normalize rows
        out = []
        for r in rows:
            out.append(_normalize_practitioner_row(r))
        return jsonify(out), 200
    except Exception as e:
        traceback.print_exc()
        current_app.logger.error("list_all_practitioners failed: %s", e)
        return jsonify({"error": "Failed to load practitioners"}), 500


# -------------------------
# POST /practitioners - create practitioner (simple)
# -------------------------
@patient_practitioners_bp.route("/practitioners", methods=["POST"])
def create_practitioner():
    try:
        data = request.get_json(silent=True) or {}
        first = (data.get("first_name") or data.get("firstName") or "").strip()
        last = (data.get("last_name") or data.get("lastName") or "").strip()
        email = (data.get("email") or "").strip()
        phone = data.get("phone")
        role = data.get("role", "practitioner")
        location_id = data.get("location_id")

        if not first or not last or not email:
            return jsonify({"error": "first_name, last_name and email are required"}), 400

        conn, cur = get_cursor()
        try:
            # create in practitioners if exists; if practitioners table doesn't exist this will raise
            cur.execute(
                "INSERT INTO practitioners (first_name, last_name, email, phone, role, location_id) VALUES (%s, %s, %s, %s, %s, %s) RETURNING id, first_name, last_name, email",
                (first, last, email, phone, role, location_id)
            )
            new = cur.fetchone()
            conn.commit()
            cols = [d[0] for d in cur.description] if cur.description else []
            row = dict(zip(cols, new)) if new else {}
            return jsonify(_normalize_practitioner_row(row)), 201
        finally:
            try:
                cur.close()
            except Exception:
                pass
            try:
                conn.close()
            except Exception:
                pass
    except Exception as e:
        traceback.print_exc()
        current_app.logger.error("create_practitioner failed: %s", e)
        return jsonify({"error": "Failed to create practitioner"}), 500


# -------------------------
# DELETE /practitioners/<id>
# -------------------------
@patient_practitioners_bp.route("/practitioners/<int:pr_id>", methods=["DELETE"])
def delete_practitioner(pr_id):
    try:
        conn, cur = get_cursor()
        try:
            # delete links first
            cur.execute("DELETE FROM patient_practitioners WHERE practitioner_id = %s", (pr_id,))
            cur.execute("DELETE FROM practitioners WHERE id = %s", (pr_id,))
            deleted = cur.rowcount
            conn.commit()
            return jsonify({"deleted": deleted}), 200
        finally:
            try:
                cur.close()
            except Exception:
                pass
            try:
                conn.close()
            except Exception:
                pass
    except Exception as e:
        traceback.print_exc()
        current_app.logger.error("delete_practitioner failed: %s", e)
        return jsonify({"error": "Failed to delete practitioner"}), 500


# -------------------------
# patient assignments endpoints (GET assigned, PUT set)
# -------------------------
@patient_practitioners_bp.route("/patients/<int:patient_id>/practitioners", methods=["GET"])
def list_patient_practitioners(patient_id):
    """
    Return assigned practitioners for patient_id.
    Response: [{ id, firstName, lastName, email }, ...]
    """
    try:
        # Try practitioners join first (preferred)
        try:
            q = """
                SELECT p.id, p.first_name, p.last_name, p.email
                FROM patient_practitioners pp
                JOIN practitioners p ON p.id = pp.practitioner_id
                WHERE pp.patient_id = %s
                ORDER BY p.first_name NULLS LAST, p.last_name NULLS LAST
            """
            assigned = _rows_from_query(q, (patient_id,))
        except Exception:
            # fallback to profiles join (if linking uses profiles)
            q2 = """
                SELECT p.id, p.first_name, p.last_name, p.email
                FROM patient_practitioners pp
                JOIN profiles p ON p.id = pp.practitioner_id
                WHERE pp.patient_id = %s
                ORDER BY p.first_name NULLS LAST, p.last_name NULLS LAST
            """
            assigned = _rows_from_query(q2, (patient_id,))

        out = []
        for r in assigned:
            out.append(_normalize_practitioner_row(r))
        return jsonify(out), 200
    except Exception as e:
        traceback.print_exc()
        current_app.logger.error("list_patient_practitioners failed: %s", e)
        return jsonify({"error": "Failed to load assigned practitioners"}), 500


@patient_practitioners_bp.route("/patients/<int:patient_id>/practitioners", methods=["PUT"])
def set_patient_practitioners(patient_id):
    """
    Set assigned practitioners for a patient. Expects JSON:
      { "practitionerIds": [1,2,3] }
    """
    data = request.get_json(silent=True) or {}
    ids = data.get("practitionerIds")
    if ids is None:
        return jsonify({"error": "practitionerIds required"}), 400
    # ensure list of ints
    try:
        ids = [int(x) for x in ids]
    except Exception:
        return jsonify({"error": "practitionerIds must be an array of integers"}), 400

    try:
        conn, cur = get_cursor()
        try:
            cur.execute("DELETE FROM patient_practitioners WHERE patient_id = %s", (patient_id,))
            for pid in ids:
                # use ON CONFLICT if unique constraint exists; otherwise this still works
                cur.execute(
                    "INSERT INTO patient_practitioners (patient_id, practitioner_id) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                    (patient_id, pid)
                )
            conn.commit()
            return jsonify({"message": "Practitioners updated"}), 200
        finally:
            try:
                cur.close()
            except Exception:
                pass
            try:
                conn.close()
            except Exception:
                pass
    except Exception as e:
        traceback.print_exc()
        current_app.logger.error("set_patient_practitioners failed: %s", e)
        return jsonify({"error": "Failed to set practitioners"}), 500
