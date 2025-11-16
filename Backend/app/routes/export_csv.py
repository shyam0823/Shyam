# Backend/app/routes/export_csv.py

from flask import Blueprint, request, send_file, jsonify, current_app
from flask_cors import cross_origin
from io import BytesIO
import traceback
import re

bp_export_csv = Blueprint("export_csv", __name__)

def _friendly_pg_error_message(raw_msg: str) -> str:
    if not raw_msg:
        return "An unknown database error occurred."
    m = re.search(r'relation\s+"?([\w\."]+)"?\s+does not exist', raw_msg, re.IGNORECASE)
    if m:
        relation = m.group(1)
        schema = "public"
        table = relation
        if "." in relation:
            parts = relation.split(".", 1)
            schema = parts[0].replace('"', '')
            table = parts[1]
        table_unquoted = table.replace('"', '')
        suggestion = f'{schema}.{table_unquoted.lower()}'
        return (
            "CSV export failed: the database relation (table/view) does not exist: "
            f"{schema}.{table}. In PostgreSQL, quoted CamelCase identifiers are "
            "case-sensitive. If your actual table is lowercase, try using "
            f"{suggestion} instead of {schema}.\"{table_unquoted}\"."
        )
    return f"CSV export failed: {raw_msg}"


def _json_error(message: str, status: int = 500):
    resp = jsonify({"message": message})
    resp.status_code = status
    resp.headers["Access-Control-Expose-Headers"] = "Content-Disposition"
    return resp


@bp_export_csv.route("/csv", methods=["POST", "OPTIONS"])
@cross_origin(
    origins=["http://localhost:5173", "http://127.0.0.1:5173", "*"],
    supports_credentials=True,
    expose_headers=["Content-Disposition"]
)
def export_forms_csv():
    if request.method == "OPTIONS":
        resp = current_app.make_default_options_response()
        resp.headers["Access-Control-Expose-Headers"] = "Content-Disposition"
        return resp

    try:
        filters = request.get_json(force=True) or {}
        from ..services.export_csv_service import generate_csv_export

        file_bytes, filename, mimetype = generate_csv_export(filters)

        response = send_file(
            BytesIO(file_bytes),
            mimetype=mimetype,
            as_attachment=True,
            download_name=filename,
        )
        response.headers["Access-Control-Expose-Headers"] = "Content-Disposition"
        return response

    except Exception as e:
        print("\n--- CSV EXPORT ERROR ---")
        traceback.print_exc()
        print("------------------------\n")
        message = _friendly_pg_error_message(str(e))
        status = 400 if "does not exist" in message.lower() else 500
        return _json_error(message, status=status)


@bp_export_csv.route("/testcsv", methods=["GET"])
@cross_origin(
    origins=["http://localhost:5173", "http://127.0.0.1:5173", "*"],
    supports_credentials=True,
    expose_headers=["Content-Disposition"]
)
def test_csv():
    data = "patient_id,patient_name,form_name,status\n1,Alice,Intake,Completed\n"
    response = send_file(
        BytesIO(data.encode("utf-8-sig")),
        mimetype="text/csv",
        as_attachment=True,
        download_name="forms-export-test.csv",
    )
    response.headers["Access-Control-Expose-Headers"] = "Content-Disposition"
    return response


@bp_export_csv.route("/diag", methods=["GET"])
@cross_origin(
    origins=["http://localhost:5173", "http://127.0.0.1:5173", "*"],
    supports_credentials=True,
    expose_headers=["Content-Disposition"]
)
def diag():
    try:
        from ..database import get_connection
        conn = get_connection()
        cur = conn.cursor()
        checks = {}
        # use lowercase real table names
        for tbl in ["formsubmissions", "formfields", "formresponses", "patients", "forms", "form_status"]:
            try:
                cur.execute(f"SELECT COUNT(*) FROM public.{tbl}")
                checks[tbl] = cur.fetchone()[0]
            except Exception as e:
                checks[tbl] = f"ERROR: {str(e)}"
        cur.close()
        conn.close()
        return jsonify({"ok": True, "tables": checks})
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 500
