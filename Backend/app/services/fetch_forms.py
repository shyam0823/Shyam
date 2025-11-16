# Backend/app/services/fetch_forms.py
from __future__ import annotations

from typing import Dict, Any, List, Tuple
from .export_csv_service import _cols, _pick, _in_clause  # reuse helpers
from ..database import get_connection


def _is_filled(val: Any) -> bool:
    """
    Treat a value as 'filled' if it is not None/empty and not an em-dash placeholder.
    False/0 are considered valid answers (checkboxes, numbers).
    """
    if val is None:
        return False
    s = str(val).strip()
    if s == "":
        return False
    if s in {"—", "-", "— —", "--"}:
        return False
    return True


def get_patient_export_data(patient_id: int) -> Dict[str, Any]:
    """
    Returns:
      {
        "patient": { "name": ..., "email": ..., "phone": ... },
        "forms": [
          {
            "form_id": 12,
            "title": "AFC Caregiver Application Checklist",
            "submission_id": 34 or None,
            "submitted_at": "YYYY-MM-DD HH:MM:SS" or None,
            "responses": [ {field_id,label,type,response_value}, ... ],
            "total_fields": 10,
            "answered_fields": 8,
            "effective_status": "Completed" | "Pending"
          }, ...
        ]
      }
    """
    conn = get_connection()
    if not conn:
        raise RuntimeError("No DB connection")

    cur = conn.cursor()

    # ---- column discovery ----
    patients_cols = _cols(cur, "patients")
    forms_cols = _cols(cur, "forms")
    fs_cols = _cols(cur, "form_status")
    subs_cols = _cols(cur, "formsubmissions")
    ff_cols = _cols(cur, "formfields")
    fr_cols = _cols(cur, "formresponses")

    P_ID = _pick(patients_cols, "id", "patient_id")
    P_FIRST = _pick(patients_cols, "first_name", "firstname")
    P_LAST = _pick(patients_cols, "last_name", "lastname")
    P_EMAIL = _pick(patients_cols, "email")
    P_PHONE = _pick(patients_cols, "phone", "phone_number")

    F_ID = _pick(forms_cols, "form_id", "id", "template_id")
    F_TITLE = _pick(forms_cols, "form_name", "name", "template_name", "title")

    FS_PATIENT = _pick(fs_cols, "patient_id")
    FS_FORM = _pick(fs_cols, "form_id")
    FS_STATUS = _pick(fs_cols, "status")

    SUB_ID = _pick(subs_cols, "submission_id", "id")
    SUB_PID = _pick(subs_cols, "patient_id")
    SUB_FID = _pick(subs_cols, "form_id")
    SUB_AT = _pick(subs_cols, "submitted_at", "created_on", "created_at")

    FF_ID = _pick(ff_cols, "field_id", "id")
    FF_FORMID = _pick(ff_cols, "form_id", "template_id")
    FF_LABEL = _pick(ff_cols, "field_label", "label", "question", "title", "text", "name")
    FF_TYPE = _pick(ff_cols, "type", "field_type", "control_type")

    FR_SUBID = _pick(fr_cols, "submission_id", "patientform_id", "header_id")
    FR_FID = _pick(fr_cols, "field_id", "question_id")
    FR_VALUE = _pick(fr_cols, "value", "answer", "response", "response_value", "value_text", "text")

    # ---- patient header ----
    cur.execute(
        f"""
        SELECT (p.{P_FIRST} || ' ' || p.{P_LAST}) AS name,
               p.{P_EMAIL} AS email,
               p.{P_PHONE} AS phone
        FROM public.patients p
        WHERE p.{P_ID} = %s
        """,
        (patient_id,),
    )
    row = cur.fetchone()
    if not row:
        raise RuntimeError(f"Patient {patient_id} not found")
    patient = {"name": row[0], "email": row[1], "phone": row[2]}

    # ---- list forms assigned to this patient + latest submission ----
    cur.execute(
        f"""
        WITH latest AS (
          SELECT
              s.{SUB_ID}   AS submission_id,
              s.{SUB_FID}  AS form_id,
              s.{SUB_PID}  AS patient_id,
              s.{SUB_AT}   AS submitted_at,
              ROW_NUMBER() OVER (PARTITION BY s.{SUB_FID}, s.{SUB_PID}
                                 ORDER BY s.{SUB_AT} DESC) AS rn
          FROM public.formsubmissions s
          WHERE s.{SUB_PID} = %s
        )
        SELECT
            f.{F_ID} AS form_id,
            {'f.' + F_TITLE if F_TITLE else "NULL"} AS title,
            l.submission_id,
            l.submitted_at,
            fs.{FS_STATUS} AS status_in_fs
        FROM public.forms f
        LEFT JOIN public.form_status fs
               ON fs.{FS_FORM} = f.{F_ID} AND fs.{FS_PATIENT} = %s
        LEFT JOIN latest l
               ON l.form_id = f.{F_ID} AND l.patient_id = %s AND l.rn = 1
        WHERE fs.{FS_PATIENT} = %s  -- only forms assigned to this patient
        ORDER BY f.{F_ID}
        """,
        (patient_id, patient_id, patient_id, patient_id),
    )

    forms: List[Dict[str, Any]] = []
    base = cur.fetchall()
    if not base:
        return {"patient": patient, "forms": []}

    # gather set of form_ids & submission_ids to bulk load details
    form_ids = [r[0] for r in base]
    sub_ids = [r[2] for r in base if r[2] is not None]

    # all fields for those forms
    frag_f, vals_f = _in_clause(form_ids)
    cur.execute(
        f"""
        SELECT {FF_ID} AS field_id,
               {FF_FORMID} AS form_id,
               {FF_LABEL} AS label,
               {FF_TYPE} AS qtype
        FROM public.formfields
        WHERE {FF_FORMID} IN {frag_f}
        """,
        vals_f,
    )
    field_rows = cur.fetchall()
    fields_by_form: Dict[int, List[Tuple[int, str, str]]] = {}
    for fid, form_id, label, qtype in field_rows:
        fields_by_form.setdefault(form_id, []).append((fid, label, qtype))

    # responses for the latest submissions
    responses_by_sub: Dict[int, Dict[int, Any]] = {}
    if sub_ids:
        frag_s, vals_s = _in_clause(sub_ids)
        cur.execute(
            f"""
            SELECT {FR_SUBID} AS submission_id,
                   {FR_FID}   AS field_id,
                   {FR_VALUE} AS value
            FROM public.formresponses
            WHERE {FR_SUBID} IN {frag_s}
            """,
            vals_s,
        )
        for sid, field_id, val in cur.fetchall():
            responses_by_sub.setdefault(sid, {})[field_id] = val

    # build forms list with completion math
    for form_id, title, submission_id, submitted_at, _status_fs in base:
        fields = fields_by_form.get(form_id, [])
        total = len(fields)

        given = responses_by_sub.get(submission_id, {}) if submission_id else {}
        answered = 0
        responses: List[Dict[str, Any]] = []
        for field_id, label, qtype in fields:
            val = given.get(field_id)
            if _is_filled(val):
                answered += 1
            responses.append(
                {
                    "field_id": field_id,
                    "label": (label or "").strip(),
                    "type": qtype,
                    "response_value": val,
                }
            )

        # Completion rule:
        # - If a form has zero fields, rely on submitted_at to call it Completed, else Pending.
        # - Otherwise: Completed only when answered == total.
        if total > 0:
            effective_status = "Completed" if answered == total else "Pending"
        else:
            effective_status = "Completed" if submitted_at else "Pending"

        forms.append(
            {
                "form_id": form_id,
                "title": title,
                "submission_id": submission_id,
                "submitted_at": submitted_at,
                "responses": responses,
                "total_fields": total,
                "answered_fields": answered,
                "effective_status": effective_status,
            }
        )

    cur.close()
    conn.close()
    return {"patient": patient, "forms": forms}
