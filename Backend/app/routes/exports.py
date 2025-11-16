# Backend/app/routes/exports.py
from flask import Blueprint, request, jsonify, send_file
from flask_cors import cross_origin
from werkzeug.exceptions import BadRequest

from ..services.export_service import (
    start_export_job,
    get_job_state,
    get_job_file_path,
)

# --------------------------
# Primary /api/exports routes
# --------------------------
bp_exports = Blueprint("exports", __name__, url_prefix="/api/exports")

CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5174",
    "https://gianewfrontend.onrender.com",
    "*",
]

@bp_exports.route("/ping", methods=["GET"])
def exports_ping():
    return {"ok": True, "where": "/api/exports"}, 200


@bp_exports.route("", methods=["POST", "OPTIONS"])
def start_export():
    """
    POST /api/exports
    Body: { "patientId": <int>, "view": "staff" | "patient" }
    Returns: { "exportId": "<id>" }
    """
    if request.method == "OPTIONS":
        return ("", 200)

    data = request.get_json(silent=True) or {}
    patient_id = data.get("patientId")
    view = data.get("view")

    if not patient_id or view not in ("staff", "patient"):
        raise BadRequest("patientId and view are required")

    export_id = start_export_job(patient_id=int(patient_id), view=str(view))
    return jsonify({"exportId": export_id})


@bp_exports.route("/<export_id>", methods=["GET", "OPTIONS"])
@cross_origin(origins=CORS_ORIGINS, supports_credentials=True, expose_headers=["Content-Disposition"])
def poll_export(export_id):
    """
    GET /api/exports/<export_id>
    Returns: { "status": "pending" | "ready" | "error", "url"?: string }
    """
    if request.method == "OPTIONS":
        return ("", 200)

    status = get_job_state(export_id)
    if not status:
        return jsonify({"status": "error"}), 404

    if status == "ready":
        return jsonify({"status": "ready", "url": f"/api/exports/{export_id}/file"})
    return jsonify({"status": status})


@bp_exports.route("/<export_id>/file", methods=["GET", "OPTIONS"])
@cross_origin(origins=CORS_ORIGINS, supports_credentials=True, expose_headers=["Content-Disposition"])
def download_export(export_id):
    """
    GET /api/exports/<export_id>/file
    Streams the generated export PDF to the client.
    """
    if request.method == "OPTIONS":
        return ("", 200)

    path = get_job_file_path(export_id)
    if not path:
        return "Not found", 404

    return send_file(
        path,
        mimetype="application/pdf",
        as_attachment=False,                    # set True to force download
        download_name=f"patient-{export_id}.pdf",
    )


# -------------------------------------------------------
# Compatibility routes for legacy frontend calls
# -------------------------------------------------------
bp_export_compat = Blueprint("export_compat", __name__)


@bp_export_compat.route("/patient/<int:patient_id>", methods=["GET", "POST", "OPTIONS"])
@cross_origin(origins=CORS_ORIGINS, supports_credentials=True, expose_headers=["Content-Disposition"])
def compat_start_patient_export(patient_id: int):
    if request.method == "OPTIONS":
        return ("", 200)
    export_id = start_export_job(patient_id=patient_id, view="patient")
    return jsonify({"exportId": export_id})

@bp_export_compat.route("/staff/<int:patient_id>", methods=["GET", "POST", "OPTIONS"])
@cross_origin(origins=CORS_ORIGINS, supports_credentials=True, expose_headers=["Content-Disposition"])
def compat_start_staff_export(patient_id: int):
    if request.method == "OPTIONS":
        return ("", 200)
    export_id = start_export_job(patient_id=patient_id, view="staff")
    return jsonify({"exportId": export_id})
