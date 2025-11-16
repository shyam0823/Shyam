# Backend/app/services/export_service.py
from __future__ import annotations

import os
import uuid
import base64
import subprocess
from typing import Dict, Optional, Any

import pdfkit
from jinja2 import Environment, FileSystemLoader, select_autoescape
from .fetch_forms import get_patient_export_data

# ---------------------------------------------------------
# Paths & Jinja setup
# ---------------------------------------------------------
_THIS_DIR = os.path.dirname(__file__)
EXPORT_DIR = os.path.join(_THIS_DIR, "_exports")
TEMPLATE_DIR = os.path.join(_THIS_DIR, "..", "templates")
os.makedirs(EXPORT_DIR, exist_ok=True)

env = Environment(
    loader=FileSystemLoader(TEMPLATE_DIR),
    autoescape=select_autoescape(["html", "xml"]),
    trim_blocks=True,
    lstrip_blocks=True,
)

_DEFAULT_TEMPLATE_NAME = "patient_packet.html"  # your template file

# ---------------------------------------------------------
# Logo helpers
# ---------------------------------------------------------
def _logo_abs_path() -> str:
    return os.path.abspath(os.path.join(_THIS_DIR, "..", "static", "forms", "logo.png"))

def _read_logo_bytes() -> Optional[bytes]:
    p = _logo_abs_path()
    if not os.path.exists(p):
        return None
    with open(p, "rb") as f:
        return f.read()

def _as_data_uri(b: bytes) -> str:
    return "data:image/png;base64," + base64.b64encode(b).decode("ascii")

# ---------------------------------------------------------
# Completion helpers
# ---------------------------------------------------------
def _is_empty(v: Any) -> bool:
    if v is None:
        return True
    if isinstance(v, str):
        return v.strip() == ""
    if isinstance(v, (list, tuple, set, dict)):
        return len(v) == 0
    return False

def _status_from_counts(answered: int, total: int) -> str:
    return "Completed" if (total > 0 and answered == total) else "Incomplete"

def _compute_from_responses(responses, provided_total: Optional[int] = None) -> Dict[str, int | str]:
    resp_list = list(responses or [])
    nonblank = sum(0 if _is_empty(r.get("response_value")) else 1 for r in resp_list)
    total = provided_total if isinstance(provided_total, int) and provided_total > 0 else len(resp_list)
    answered = min(nonblank, total)
    return {"answered": answered, "total": total, "status": _status_from_counts(answered, total)}

# ---------------------------------------------------------
# wkhtmltopdf config
# ---------------------------------------------------------
def _detect_wkhtmltopdf_exe() -> Optional[str]:
    for p in [
        r"C:\Program Files\wkhtmltopdf\bin\wkhtmltopdf.exe",
        r"C:\Program Files (x86)\wkhtmltopdf\bin\wkhtmltopdf.exe",
        "/usr/local/bin/wkhtmltopdf",
        "/usr/bin/wkhtmltopdf",
    ]:
        if os.path.exists(p):
            return p
    return None

_WKHTML_EXE = _detect_wkhtmltopdf_exe()
_PDFKIT_CFG = pdfkit.configuration(wkhtmltopdf=_WKHTML_EXE) if _WKHTML_EXE else None

BASE_OPTS: Dict[str, str] = {
    "page-size": "Letter",
    "margin-top": "30mm",
    "margin-bottom": "12mm",
    "margin-left": "12mm",
    "margin-right": "12mm",
    "encoding": "UTF-8",
    "quiet": "",
    "print-media-type": "",
    "enable-local-file-access": "",
    "disable-smart-shrinking": "",
    "viewport-size": "1280x1024",
    "javascript-delay": "200",
}

# ---------------------------------------------------------
# Job registry
# ---------------------------------------------------------
_JOBS: Dict[str, Dict[str, Optional[str]]] = {}

# ---------------------------------------------------------
# Public API
# ---------------------------------------------------------
def start_export_job(patient_id: int, view: str) -> str:
    export_id = str(uuid.uuid4())
    _JOBS[export_id] = {"status": "pending", "path": None}

    try:
        # Log wkhtmltopdf version (for debugging)
        try:
            if _WKHTML_EXE:
                ver = subprocess.check_output([_WKHTML_EXE, "--version"], text=True).strip()
                print("[wkhtmltopdf]", ver)
        except Exception:
            pass

        # Fetch patient + forms
        data = get_patient_export_data(patient_id)

        # Compute completion stats
        for f in data.get("forms", []):
            provided_total = f.get("total_fields")
            try:
                provided_total = int(provided_total) if provided_total is not None else None
            except Exception:
                provided_total = None

            comp = _compute_from_responses(f.get("responses") or [], provided_total)
            f["answered_fields"] = int(comp["answered"])
            f["total_fields"] = int(comp["total"])
            f["status"] = str(comp["status"])

            if f.get("submitted_at") and f["status"] == "Completed":
                f.setdefault("completed_on", f.get("submitted_at"))

        # ----------------- Header (with logo) -----------------
        logo_bytes = _read_logo_bytes()
        data_uri = _as_data_uri(logo_bytes) if logo_bytes else ""
        file_url = ""
        if logo_bytes:
            # Save logo locally for PDF embedding
            logo_copy = os.path.join(EXPORT_DIR, f"{export_id}_logo.png")
            with open(logo_copy, "wb") as lf:
                lf.write(logo_bytes)
            file_url = "file:///" + logo_copy.replace("\\", "/")

        # ✅ Build <img> markup safely
        imgs_html = ""
        if data_uri:
            imgs_html += f'<img src="{data_uri}" alt="wm"/>'
        if file_url:
            imgs_html += f'<img src="{file_url}" alt="wm"/>'

        # ✅ Build full HTML header
        header_html = f"""<!doctype html>
<html>
<head>
  <meta charset="utf-8"/>
  <style>
    html,body{{margin:0;padding:0}}
    .hdr{{
      box-sizing:border-box;
      height:22mm;
      padding:6mm 12mm 0 12mm;
      text-align:right;
      font-size:0;
    }}
    .hdr img{{width:85px;opacity:.18;display:inline-block}}
  </style>
</head>
<body>
  <div class="hdr">{imgs_html}</div>
</body>
</html>"""

        # Write header to file
        header_path = os.path.join(EXPORT_DIR, f"{export_id}_header.html")
        with open(header_path, "w", encoding="utf-8") as fh:
            fh.write(header_html)

        # ----------------- Body (Jinja template) -----------------
        html = env.get_template(_DEFAULT_TEMPLATE_NAME).render(
            patient=data["patient"],
            forms=data["forms"],
            logo_data_uri=data_uri,
        )

        if not _PDFKIT_CFG:
            raise RuntimeError(
                "wkhtmltopdf not found. Please install it:\n"
                "  Windows: C:\\Program Files\\wkhtmltopdf\\bin\\wkhtmltopdf.exe\n"
                "  Linux:   /usr/local/bin/wkhtmltopdf or /usr/bin/wkhtmltopdf"
            )

        opts = dict(BASE_OPTS)
        opts.update({
            "header-html": header_path,
            "header-spacing": "0",
        })

        pdf_path = os.path.join(EXPORT_DIR, f"{export_id}.pdf")
        pdfkit.from_string(html, pdf_path, options=opts, configuration=_PDFKIT_CFG)

        _JOBS[export_id]["status"] = "ready"
        _JOBS[export_id]["path"] = pdf_path

    except Exception as e:
        print(f"[Export Error] {e}")
        _JOBS[export_id]["status"] = "error"
        _JOBS[export_id]["path"] = None

    return export_id


def get_job_state(export_id: str) -> Optional[str]:
    job = _JOBS.get(export_id)
    return job.get("status") if job else None


def get_job_file_path(export_id: str) -> Optional[str]:
    job = _JOBS.get(export_id)
    if not job or job.get("status") != "ready":
        return None
    return job.get("path")
