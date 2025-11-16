# Backend/app/services/export_csv_service.py
# PostgreSQL-compatible CSV/ZIP exporter (lowercase table names)

import csv
import io
import datetime
import zipfile
from typing import Iterable, Tuple, Dict, Any, List, Optional
from ..database import get_connection

print("[EXPORT CSV] Using lowercase tables: public.formsubmissions, public.formfields, public.formresponses")

# ---------- small helpers ----------

def _in_clause(values: Iterable[Any]) -> Tuple[str, Tuple[Any, ...]]:
    vals = tuple(values or [])
    if not vals:
        return "(NULL)", tuple()
    return "(" + ",".join(["%s"] * len(vals)) + ")", vals


def _cols(cur, table: str, schema: str = "public") -> List[str]:
    """
    Return column names for a table, case-insensitive against the given name.
    """
    cur.execute(
        """
        SELECT c.column_name
        FROM information_schema.columns c
        WHERE c.table_schema = %s
          AND lower(c.table_name) = lower(%s)
        ORDER BY c.ordinal_position
        """,
        (schema, table),
    )
    return [r[0] for r in cur.fetchall()]


def _pick(cols: List[str], *candidates: str) -> Optional[str]:
    low = {c.lower(): c for c in cols}
    for cand in candidates:
        name = low.get(cand.lower())
        if name:
            return name
    return None


def _slug_filename(s: str) -> str:
    s = (s or "").strip().lower()
    out = []
    for ch in s:
        if ch.isalnum() or ch in ("-", "_"):
            out.append(ch)
        elif ch.isspace():
            out.append("-")
    return "".join(out) or "form"


def _csv_bytes(rows: List[Dict[str, Any]]) -> bytes:
    if not rows:
        return "No data found.\n".encode("utf-8-sig")
    headers: List[str] = []
    seen = set()
    for r in rows:
        for k in r.keys():
            if k not in seen:
                seen.add(k)
                headers.append(k)
    sio = io.StringIO()
    w = csv.DictWriter(sio, fieldnames=headers, extrasaction="ignore")
    w.writeheader()
    for r in rows:
        w.writerow(r)
    return sio.getvalue().encode("utf-8-sig")


# ---------- main exporter ----------

def generate_csv_export(filters: Dict[str, Any] | None = None) -> Tuple[bytes, str, str]:
    filters = filters or {}

    conn = get_connection()
    if not conn:
        raise RuntimeError("No DB connection")

    cur = conn.cursor()

    # Discover columns on core tables
    patients_cols     = _cols(cur, "patients")
    forms_cols        = _cols(cur, "forms")
    form_status_cols  = _cols(cur, "form_status")

    # Patients
    P_ID    = _pick(patients_cols, "id", "patient_id")
    P_FIRST = _pick(patients_cols, "first_name", "firstname")
    P_LAST  = _pick(patients_cols, "last_name", "lastname")
    if not (P_ID and P_FIRST and P_LAST):
        raise RuntimeError("Required columns not found on public.patients (need id, first_name, last_name).")

    # Forms
    F_ID   = _pick(forms_cols, "form_id", "id", "template_id")
    F_NAME = _pick(forms_cols, "form_name", "name", "template_name", "title")
    if not F_ID:
        raise RuntimeError("Required column not found on public.forms (need form_id/id/template_id).")

    # Form status
    FS_PATIENT  = _pick(form_status_cols, "patient_id")
    FS_FORM     = _pick(form_status_cols, "form_id")
    FS_STATUS   = _pick(form_status_cols, "status")
    FS_DUE      = _pick(form_status_cols, "due_date", "dueon", "due_on")
    FS_ARCHIVED = _pick(form_status_cols, "is_archived", "archived", "activeflag")
    if not (FS_PATIENT and FS_FORM and FS_STATUS):
        raise RuntimeError("Required columns not found on public.form_status (need patient_id, form_id, status).")

    # WHERE clauses from filters
    where_parts: List[str] = []
    params: List[Any] = []

    if filters.get("respectPage") and filters.get("patientIds"):
        frag, vals = _in_clause(filters["patientIds"])
        where_parts.append(f"p.{P_ID} IN {frag}")
        params.extend(vals)

    if filters.get("respectTemplates") and filters.get("templateIds"):
        frag, vals = _in_clause(filters["templateIds"])
        where_parts.append(f"f.{F_ID} IN {frag}")
        params.extend(vals)

    if filters.get("respectStatus") and filters.get("statuses"):
        frag, vals = _in_clause(filters["statuses"])
        where_parts.append(f"fs.{FS_STATUS} IN {frag}")
        params.extend(vals)

    if filters.get("respectDueDate"):
        if filters.get("dueFrom"):
            where_parts.append(f"fs.{FS_DUE} >= %s")
            params.append(filters["dueFrom"])
        if filters.get("dueTo"):
            where_parts.append(f"fs.{FS_DUE} < (%s::timestamp + interval '1 day')")
            params.append(filters["dueTo"])

    if filters.get("includeCurrentAndArchived") is False and FS_ARCHIVED:
        where_parts.append(f"(fs.{FS_ARCHIVED} = false OR fs.{FS_ARCHIVED} IS NULL)")

    where_sql = "WHERE " + " AND ".join(where_parts) if where_parts else ""

    # ----- Latest submission CTE from public.formsubmissions (lowercase) -----
    subs_cols = _cols(cur, "formsubmissions")
    SUBS_ID = _pick(subs_cols, "submission_id", "id")
    SUBS_FID = _pick(subs_cols, "form_id")
    SUBS_PID = _pick(subs_cols, "patient_id")
    SUBS_AT = _pick(subs_cols, "submitted_at", "created_on", "created_at")
    if not (SUBS_ID and SUBS_FID and SUBS_PID and SUBS_AT):
        raise RuntimeError("formsubmissions required columns not found (need submission_id, form_id, patient_id, submitted_at).")

    base_sql = f"""
        WITH LatestSubmission AS (
            SELECT
                {SUBS_ID}  AS submission_id,
                {SUBS_FID} AS form_id,
                {SUBS_PID} AS patient_id,
                {SUBS_AT}  AS submitted_at,
                ROW_NUMBER() OVER(
                    PARTITION BY {SUBS_FID}, {SUBS_PID}
                    ORDER BY {SUBS_AT} DESC
                ) AS rn
            FROM public.formsubmissions
        )
        SELECT 
            ls.submission_id,
            p.{P_ID}                           AS patient_id,
            (p.{P_FIRST} || ' ' || p.{P_LAST}) AS patient_name,
            f.{F_ID}                           AS form_id,
            {("f." + F_NAME) if F_NAME else "NULL"} AS form_name,
            fs.{FS_STATUS}                     AS status,
            {"TO_CHAR(fs." + FS_DUE + ", 'YYYY-MM-DD HH24:MI:SS')" if FS_DUE else "NULL"} AS due_date,
            TO_CHAR(ls.submitted_at, 'YYYY-MM-DD HH24:MI:SS') AS completed_date
        FROM public.patients AS p
        LEFT JOIN public.form_status AS fs
               ON p.{P_ID} = fs.{FS_PATIENT}
        LEFT JOIN public.forms AS f
               ON fs.{FS_FORM} = f.{F_ID}
        LEFT JOIN LatestSubmission AS ls
               ON ls.form_id = f.{F_ID}
              AND ls.patient_id = p.{P_ID}
              AND ls.rn = 1
        {where_sql}
        ORDER BY p.{P_ID}, f.{F_ID};
    """

    cur.execute(base_sql, tuple(params))
    base_cols = [d[0] for d in cur.description]
    base_rows = [dict(zip(base_cols, r)) for r in cur.fetchall()]
    print(f"[CSV EXPORT] base rows: {len(base_rows)}")

    # ---------- No answers -> single CSV ----------
    if not filters.get("includeAnswers"):
        csv_bytes = _csv_bytes(base_rows)
        return (
            csv_bytes,
            f"forms-export-{datetime.datetime.now():%Y%m%d-%H%M%S}.csv",
            "text/csv",
        )

    # ---------- Answers pivot ----------
    ff_cols = _cols(cur, "formfields")
    fr_cols = _cols(cur, "formresponses")

    FF_ID     = _pick(ff_cols, "field_id", "id")
    FF_FORMID = _pick(ff_cols, "form_id", "template_id")
    FF_LABEL  = _pick(ff_cols, "field_label", "label", "question", "title", "text", "name")
    FF_ORDER  = _pick(ff_cols, "display_order", "sort_order", "position", "order")

    FR_ID       = _pick(fr_cols, "id", "response_id")
    FR_SUBID    = _pick(fr_cols, "submission_id", "patientform_id", "header_id")
    FR_FIELDID  = _pick(fr_cols, "field_id", "question_id")
    FR_VALUE    = _pick(fr_cols, "value", "answer", "response", "response_value", "value_text", "text")

    if not (FR_SUBID and FR_FIELDID and FR_VALUE):
        raise RuntimeError("formresponses required columns not found. Need submission_id, field_id and value/answer/response.")

    form_ids = sorted({r["form_id"] for r in base_rows if r.get("form_id") is not None})
    if not form_ids:
        csv_bytes = _csv_bytes(base_rows)
        return (
            csv_bytes,
            f"forms-export-{datetime.datetime.now():%Y%m%d-%H%M%S}.csv",
            "text/csv",
        )

    frag, vals = _in_clause(form_ids)
    q_fields = f"""
        SELECT {FF_ID} AS field_id,
               {FF_FORMID} AS form_id,
               {FF_LABEL} AS label
               {(", " + FF_ORDER + " AS sort_order") if FF_ORDER else ""}
        FROM public.formfields
        WHERE {FF_FORMID} IN {frag}
    """
    cur.execute(q_fields, vals)
    cols = [d[0] for d in cur.description]
    fields_rows = [dict(zip(cols, r)) for r in cur.fetchall()]

    form_fields: Dict[Any, List[Tuple[Any, str]]] = {}
    for fr in fields_rows:
        lbl = (fr["label"] or "").strip()
        form_fields.setdefault(fr["form_id"], []).append((fr["field_id"], lbl))

    if fields_rows and "sort_order" in fields_rows[0]:
        for fid in form_fields:
            order_map = {r["field_id"]: r.get("sort_order") for r in fields_rows if r["form_id"] == fid}
            form_fields[fid].sort(key=lambda x: (order_map.get(x[0]) is None, order_map.get(x[0], 10**9), str(x[1]).lower()))
    else:
        for fid in form_fields:
            form_fields[fid].sort(key=lambda x: str(x[1]).lower())

    sub_ids = sorted({r["submission_id"] for r in base_rows if r.get("submission_id") is not None})
    ans_map: Dict[Any, Dict[Any, Any]] = {}
    if sub_ids:
        frag, vals = _in_clause(sub_ids)
        q_resp = f"""
            SELECT {FR_SUBID}   AS submission_id,
                   {FR_FIELDID} AS field_id,
                   {FR_VALUE}   AS value
            FROM public.formresponses
            WHERE {FR_SUBID} IN {frag}
        """
        cur.execute(q_resp, vals)
        for submission_id, field_id, value in cur.fetchall():
            ans_map.setdefault(submission_id, {})[field_id] = value

    per_template: Dict[Any, List[Dict[str, Any]]] = {}
    counters: Dict[Any, int] = {}
    for row in base_rows:
        fid = row["form_id"]
        counters[fid] = counters.get(fid, 0) + 1
        form_no = counters[fid]

        widened = {
            "Form #": form_no,
            "Created On": row.get("completed_date") or "",
            "Location": "",
            "Patient": row.get("patient_name") or "",
            "Template": row.get("form_name") or f"Form {fid}",
            "Completed On": row.get("completed_date") or "",
        }

        fields_for_form = form_fields.get(fid, [])
        given = ans_map.get(row.get("submission_id"), {})
        for field_id, label in fields_for_form:
            col = label or f"Field {field_id}"
            widened[col] = given.get(field_id, "")

        per_template.setdefault(fid, []).append(widened)

    mem = io.BytesIO()
    with zipfile.ZipFile(mem, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for fid, rows in per_template.items():
            base_name = _slug_filename(rows[0].get("Template") or f"form-{fid}")
            fname = f"{base_name}-{datetime.datetime.now():%Y%m%d-%H%M%S}.csv"
            zf.writestr(fname, _csv_bytes(rows))
    mem.seek(0)
    return (
        mem.getvalue(),
        f"forms-export-{datetime.datetime.now():%Y%m%d-%H%M%S}.zip",
        "application/zip",
    )
