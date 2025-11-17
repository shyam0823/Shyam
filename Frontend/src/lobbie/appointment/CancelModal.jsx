import React, { useEffect } from "react";
import "./CancelModal.css";

const CancelModal = ({ show, onClose, onConfirm, patient_name }) => {
  if (!show) return null;

  // Close on Esc
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const stop = (e) => e.stopPropagation();

  return (
    <div className="cancel-overlay" onClick={onClose}>
      <div
        className="cancel-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancel-title"
        onClick={stop}
      >
        <h3 id="cancel-title" className="cm-title">Cancel Appointment</h3>

        <div className="cm-body">
          <p className="cm-text">
            Are you sure you want to cancel{" "}
            <strong>{patient_name || "this appointment"}</strong>?
          </p>
          <p className="cm-subtext">
            This action cannot be undone and the appointment will be permanently
            removed.
          </p>
        </div>

        <div className="cm-actions">
          <button className="cm-btn cm-btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="cm-btn cm-btn--primary" onClick={onConfirm}>
            Yes, cancel it
          </button>
        </div>
      </div>
    </div>
  );
};

export default CancelModal;
