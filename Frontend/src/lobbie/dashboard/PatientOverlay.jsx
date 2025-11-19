// Frontend/src/lobbie/dashboard/PatientOverlay.jsx
import React from "react";
import "./PatientOverlay.css";

/**
 * PatientOverlay - simple read-only overlay modal that shows:
 *  - Patient name
 *  - Created On (if provided)
 *  - Forms assigned (list)
 *
 * Props:
 *  - open: boolean
 *  - patient: { id, name, created }  OR null
 *  - forms: array of normalized form rows (id, form, status, dueDate, completion)
 *  - onClose(): fn
 *
 * Note: This is "view only" — no network calls are made here.
 */
const PatientOverlay = ({ open, patient, forms = [], onClose }) => {
  if (!open || !patient) return null;

  const fmtDate = (d) => {
    if (!d) return "—";
    try {
      const dt = new Date(d);
      if (Number.isNaN(dt.getTime())) return "—";
      return dt.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    } catch {
      return "—";
    }
  };

  return (
    <div className="patient-overlay-backdrop" role="dialog" aria-modal="true">
      <div className="patient-overlay-card">
        <div className="patient-overlay-header">
          <div>
            <h2 className="patient-name">{patient.name || `Patient #${patient.id}`}</h2>
            <div className="patient-meta">
              Created On: <strong>{fmtDate(patient.created)}</strong>
            </div>
          </div>
          <div>
            <button className="btn ghost" onClick={onClose} aria-label="Close"> ✕ </button>
          </div>
        </div>

        <div className="patient-overlay-body">
          <h3 style={{ marginTop: 0 }}>Assigned Forms</h3>

          {forms.length === 0 ? (
            <div className="empty-forms">No forms assigned.</div>
          ) : (
            <div className="forms-list">
              {forms.map((f) => (
                <div className="forms-list-row" key={String(f.formId || f.id || f.form)}>
                  <div className="forms-left">
                    <div className="form-title">{f.form || f.form_name || `Form #${f.formId || f.id || ""}`}</div>
                    <div className="form-sub">
                      {f.location ? `${f.location} • ` : ""}
                      {f.status ? `${f.status}` : "—"}
                    </div>
                  </div>

                  <div className="forms-right">
                    <div className="form-due">Due: {f.dueDate ? fmtDate(f.dueDate) : "—"}</div>
                    <div className="form-comp">{typeof f.completion === "number" ? `${Math.round(f.completion)}%` : "—"}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="patient-overlay-footer">
          <button className="btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
};

export default PatientOverlay;
