// Frontend/src/lobbie/dashboard/ResendModal.jsx
import React, { useState } from "react";
import "./ResendModal.css"; // optional

const ResendModal = ({ open, patientId, onClose, onResend }) => {
  const [delivery, setDelivery] = useState("patient"); // patient = email

  if (!open) return null;

  return (
    <div className="modal-backdrop">
      <div className="modal-card">
        <h3>Re-send Forms</h3>
        <p>Choose delivery method to re-send the assigned forms.</p>

        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
          <label>
            <input type="radio" name="delivery" value="patient" checked={delivery==="patient"} onChange={()=>setDelivery("patient")} />
            {" "}Email (patient)
          </label>
          <label>
            <input type="radio" name="delivery" value="sms" checked={delivery==="sms"} onChange={()=>setDelivery("sms")} />
            {" "}SMS
          </label>
          <label>
            <input type="radio" name="delivery" value="both" checked={delivery==="both"} onChange={()=>setDelivery("both")} />
            {" "}Both
          </label>
        </div>

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 14 }}>
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button
            className="btn primary"
            onClick={async () => {
              try {
                await onResend(patientId, { delivery });
                onClose();
              } catch (err) {
                alert("Failed to resend: " + (err.message || err));
              }
            }}
          >
            Re-send
          </button>
        </div>
      </div>
    </div>
  );
};

export default ResendModal;
