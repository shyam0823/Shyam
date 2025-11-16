# app/routes/data.py
from flask import Blueprint, request, jsonify
from app.database import get_cursor
from datetime import datetime
from uuid import UUID, uuid4
import json, traceback

data_bp = Blueprint("data", __name__)

# ---------- helpers ----------
def _is_guid(s: str) -> bool:
    try:
        UUID(str(s)); return True
    except Exception:
        return False

def _parse_iso_dt(s):
    if isinstance(s, datetime): return s
    return datetime.fromisoformat(str(s).replace("Z", "+00:00"))

def _row_to_api_dict(cur, row):
    """
    Works with BOTH tuple rows (regular cursor) and dict-like rows
    (DictCursor / RealDictCursor).
    """
    # If row already behaves like a dict, just copy it
    if hasattr(row, "keys"):
        obj = dict(row)
    else:
        cols = [d[0] for d in cur.description]
        obj = {cols[i]: row[i] for i in range(len(cols))}

    # Normalize UploadedAt → ISO 8601
    if isinstance(obj.get("UploadedAt"), datetime):
        obj["UploadedAt"] = obj["UploadedAt"].isoformat()

    # Ensure DataJson is native JSON, not a string
    dj = obj.get("DataJson")
    if isinstance(dj, str):
        try:
            obj["DataJson"] = json.loads(dj)
        except Exception:
            pass
    return obj

def _validate_payload(body: dict):
    required = ["name", "source", "uploadedAt", "data"]
    missing = [k for k in required if k not in body]
    if missing:
        raise ValueError(f"missing fields: {', '.join(missing)}")

def _upsert_and_return(uid: str, body: dict):
    _validate_payload(body)

    use_uid   = uid if _is_guid(uid) else str(uuid4())
    name      = body["name"]
    source    = body["source"]
    original  = body.get("original")
    uploaded  = _parse_iso_dt(body["uploadedAt"])
    data      = body["data"]
    row_count = int(body.get("rowCount", len(data) if isinstance(data, list) else 0) or 0)
    data_json = json.dumps(data, ensure_ascii=False)

    upsert_sql = """
    INSERT INTO public.uploads
      ("UploadId","Name","Source","Original","UploadedAt",
       "RowCount","IsSaved","DataJson","IsDeleted")
    VALUES (%s,%s,%s,%s,%s,%s,TRUE,%s,FALSE)
    ON CONFLICT ("UploadId") DO UPDATE SET
      "Name"=EXCLUDED."Name",
      "Source"=EXCLUDED."Source",
      "Original"=EXCLUDED."Original",
      "UploadedAt"=EXCLUDED."UploadedAt",
      "RowCount"=EXCLUDED."RowCount",
      "IsSaved"=TRUE,
      "DataJson"=EXCLUDED."DataJson",
      "IsDeleted"=FALSE
    RETURNING
      "UploadId","Name","Source","Original","UploadedAt",
      "RowCount","IsSaved","DataJson","IsDeleted";
    """

    conn, cur = get_cursor()
    try:
        cur.execute(upsert_sql, (use_uid, name, source, original, uploaded, row_count, data_json))
        row = cur.fetchone()
        conn.commit()
        return _row_to_api_dict(cur, row)
    except Exception:
        conn.rollback()
        raise
    finally:
        cur.close(); conn.close()

# ---------- Routes (all paths changed from /uploads -> /data) ----------
@data_bp.route("/data", methods=["GET"])
def list_data():
    """Return plain JSON array; works with any cursor type."""
    try:
        q_date = request.args.get("date")
        sort = (request.args.get("sort") or "desc").lower()
        include_deleted = (request.args.get("includeDeleted") or "false").lower() == "true"

        where, params = [], []
        if not include_deleted:
            where.append('"IsDeleted" = FALSE')

        if q_date:
            try:
                d = datetime.fromisoformat(q_date)
            except ValueError:
                return jsonify({"error": "date must be YYYY-MM-DD"}), 400
            where.append('"UploadedAt" >= %s AND "UploadedAt" < (%s + INTERVAL \'1 day\')')
            params += [d, d]

        where_sql = ("WHERE " + " AND ".join(where)) if where else ""
        order = "DESC" if sort != "asc" else "ASC"

        sql = f"""
          SELECT "UploadId","Name","Source","Original","UploadedAt",
                 "RowCount","IsSaved","DataJson"
          FROM public.uploads
          {where_sql}
          ORDER BY "UploadedAt" {order};
        """

        conn, cur = get_cursor()
        try:
            cur.execute(sql, params)
            rows = cur.fetchall() or []
            out = [_row_to_api_dict(cur, r) for r in rows]
            return jsonify(out)
        finally:
            cur.close(); conn.close()
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

@data_bp.route("/data/<uid>", methods=["GET"])
def get_data(uid):
    try:
        sql = '''
          SELECT "UploadId","Name","Source","Original","UploadedAt","RowCount","IsSaved","DataJson"
          FROM public.uploads
          WHERE "UploadId"=%s AND "IsDeleted"=FALSE
        '''
        conn, cur = get_cursor()
        try:
            cur.execute(sql, (uid,))
            row = cur.fetchone()
            if not row:
                return jsonify({"error": "not found"}), 404
            return jsonify(_row_to_api_dict(cur, row))
        finally:
            cur.close(); conn.close()
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@data_bp.route("/data", methods=["POST"])
def create_data():
    try:
        body = request.get_json(silent=True) or {}
        uid_in = str(body.get("id", "")).strip()
        payload = _upsert_and_return(uid_in, body)
        return jsonify(payload), 201
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 400
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@data_bp.route("/data/<uid>", methods=["PUT"])
def update_data(uid):
    try:
        body = request.get_json(silent=True) or {}
        payload = _upsert_and_return(uid, body)
        return jsonify(payload)
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 400
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@data_bp.route("/data", methods=["DELETE"])
def delete_data_batch():
    try:
        ids_str = (request.args.get("ids") or "").strip()
        if not ids_str:
            return jsonify({"error": "ids query param is required"}), 400
        raw_ids = [s.strip() for s in ids_str.split(",") if s.strip()]
        ids = [s for s in raw_ids if _is_guid(s)]
        if not ids:
            return jsonify({"error": "no valid guid ids"}), 400

        placeholders = ",".join(["%s"] * len(ids))
        sql = f'UPDATE public.uploads SET "IsDeleted"=TRUE WHERE "UploadId" IN ({placeholders})'

        conn, cur = get_cursor()
        try:
            cur.execute(sql, ids)
            conn.commit()
            return jsonify({"ok": True, "deleted": len(ids)})
        finally:
            cur.close(); conn.close()
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@data_bp.route("/data/<uid>", methods=["DELETE"])
def delete_data_one(uid):
    try:
        if not _is_guid(uid):
            return jsonify({"error": "invalid id"}), 400
        conn, cur = get_cursor()
        try:
            cur.execute('UPDATE public.uploads SET "IsDeleted"=TRUE WHERE "UploadId"=%s', (uid,))
            affected = cur.rowcount
            conn.commit()
            if affected == 0:
                return jsonify({"error": "not found"}), 404
            return jsonify({"ok": True, "deleted": 1})
        finally:
            cur.close(); conn.close()
    except Exception as e:
        return jsonify({"error": str(e)}), 500
