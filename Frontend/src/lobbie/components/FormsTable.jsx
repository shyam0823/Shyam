import React from "react";
import "./FormsTable.css";
import ActionMenu from "../dashboard/ActionMenu.jsx";
import { ProgressBar } from "../components/ProgressBar.jsx";

const FormsTable = ({
  filteredData,
  selectedPatients,
  expandedPatients,
  toggleExpand,
  togglePatientSelection,
  navigate,
  setSelectedPatient,
  setAssignModalOpen,
  formatDate,          // optional – if provided, we’ll use it
  onOpenPrint,
}) => {
  // --- U.S. date formatter (MM/DD/YYYY) ---
  const formatDateUS = (value) => {
    if (!value) return "—";
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isFinite(value)) {
      const maybeSec = new Date(value * 1000);
      if (!isNaN(maybeSec)) return mmddyyyy(maybeSec);
    }
    if (isNaN(d)) return "—";
    return mmddyyyy(d);
  };

  const mmddyyyy = (d) => {
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const yyyy = d.getFullYear();
    return `${mm}/${dd}/${yyyy}`;
  };

  // Prefer external formatter if provided; otherwise use U.S. formatter.
  const fmt = typeof formatDate === "function" ? formatDate : formatDateUS;

  // A "real" form is one that actually has an identifier or name coming from DB.
  const realFormsOf = (patient) =>
    (patient.forms || []).filter(
      (f) =>
        !!(
          f.formId ??
          f.form_id ??
          f.form ??
          f.form_name
        )
    );

  return (
    <div className="table-container">
      <table className="forms-table">
        <thead>
          <tr>
            <th className="checkbox-col">
              <input type="checkbox" />
            </th>
            <th>Patient Name</th>
            <th>Forms</th>
            <th>Status</th>
            <th>Due Date</th>
            <th>Email Sent</th>
            <th>SMS Sent</th>
            <th>Created</th>
            <th>Location</th>
            <th>Print/PDF</th>
            <th>Action</th>
          </tr>
        </thead>

        <tbody>
          {filteredData.map((patient) => {
            const realForms = realFormsOf(patient);
            const hasRealForms = realForms.length > 0;

            // If there are real forms, use the first for top-level summary cells
            const top = hasRealForms ? realForms[0] : null;

            return (
              <React.Fragment key={String(patient.patientId) || patient.patient}>
                <tr>
                  <td>
                    <input
                      type="checkbox"
                      checked={selectedPatients.includes(patient.patientId)}
                      onChange={() => togglePatientSelection(patient.patientId)}
                    />
                  </td>

                  {/* Patient name + caret only when expandable */}
                  <td
                    style={{
                      cursor: hasRealForms ? "pointer" : "default",
                      fontWeight: "bold",
                      color: hasRealForms ? "inherit" : "#777",
                    }}
                    onClick={() => hasRealForms && toggleExpand(patient.patientId)}
                  >
                    {hasRealForms ? (expandedPatients.includes(patient.patientId) ? "▾ " : "▸ ") : ""}
                    {patient.patient}
                  </td>

                  {/* Show count of ONLY real forms */}
                  <td>{hasRealForms ? realForms.length : 0}</td>

                  <td>{top?.status || "—"}</td>

                  {/* All dates use U.S. MM/DD/YYYY */}
                  <td>{fmt(top?.dueDate)}</td>
                  <td>{fmt(top?.emailSent)}</td>
                  <td>{fmt(top?.smsSent)}</td>
                  <td>{fmt(top?.created)}</td>

                  <td>{top?.location || "—"}</td>

                  <td>
                    <button
                      className="print-text-btn"
                      onClick={() =>
                        onOpenPrint({
                          patientId: patient.patientId,
                          patientName: patient.patient,
                        })
                      }
                    >
                      <i className="printer-icon"></i>
                      Print / PDF
                    </button>
                  </td>

                  <td>
                    <ActionMenu
                      patientId={patient.patientId}
                      patientName={patient.patient}
                      onAssignForm={(pid) => {
                        setSelectedPatient({
                          id: pid || patient.patientId,
                          name: patient.patient,
                        });
                        setAssignModalOpen(true);
                      }}
                    />
                  </td>
                </tr>

                {/* Nested section ONLY if there are real forms */}
                {hasRealForms && expandedPatients.includes(patient.patientId) && (
                  <tr className="nested-table-row">
                    <td></td>
                    {/* colSpan reflects extra Print/PDF column */}
                    <td colSpan="10" style={{ paddingLeft: "40px" }}>
                      <table className="nested-forms-table">
                        <thead>
                          <tr>
                            <th>Template</th>
                            <th>Completion</th>
                            <th>Status</th>
                            <th>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {realForms.map((form, idx) => (
                            <tr key={`${patient.patientId}-form-${idx}`}>
                              <td>{form.form || form.form_name || `Form #${form.formId || form.form_id}`}</td>
                              <td className="progress-cell">
                                <ProgressBar
                                  percentage={
                                    typeof form.completion === "number"
                                      ? form.completion
                                      : 0
                                  }
                                  size="md"
                                  showPercentage
                                />
                              </td>
                              <td>
                                {Number(form.completion) >= 100
                                  ? "Completed"
                                  : "Incomplete"}
                              </td>
                              <td>
                                <div style={{ display: "flex", gap: "10px" }}>
                                  <button
                                    className="print-text-btn"
                                    onClick={() =>
                                      onOpenPrint({
                                        patientId: patient.patientId,
                                        patientName: patient.patient,
                                      })
                                    }
                                  >
                                    <i className="printer-icon"></i>
                                    Print/PDF
                                  </button>

                                  <button
                                    className="table-action-btn"
                                    onClick={() =>
                                      navigate(
                                        `/forms/${form.formId ?? form.form_id}/edit?patient=${patient.patientId}`,
                                        { state: { fromDashboard: true } }
                                      )
                                    }
                                  >
                                    View/Edit
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}

          {filteredData.length === 0 && (
            <tr>
              <td colSpan="11">No patients found</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};

export default FormsTable;
