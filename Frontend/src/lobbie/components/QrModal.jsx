// Frontend/src/lobbie/dashboard/QrModal.jsx
import React from "react";
// optional; create simple styles or reuse modal styles

const QrModal = ({ open, url, onClose }) => {
  if (!open) return null;

  const isDataUri = typeof url === "string" && url.startsWith("data:image");

  return (
    <div className="modal-backdrop">
      <div className="modal-card">
        <h3>QR / Link</h3>
        <div style={{ marginBottom: 12 }}>
          {isDataUri ? (
            <img src={url} alt="QR Code" style={{ width: 280, height: 280 }} />
          ) : (
            // url might be a long link OR an external image URL
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <div style={{ flex: 1, wordBreak: "break-all" }}>{url}</div>
              <div>
                <img src={url} alt="QR" style={{ width: 120, height: 120 }} onError={(e)=>{ e.target.style.display='none'; }} />
              </div>
            </div>
          )}
        </div>

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button className="btn ghost" onClick={onClose}>Close</button>
          <button
            className="btn"
            onClick={() => {
              try {
                navigator.clipboard.writeText(url);
                alert("Copied to clipboard");
              } catch {
                alert("Copy failed — copy manually.");
              }
            }}
          >
            Copy Link
          </button>
          <button className="btn primary" onClick={() => window.open(url, "_blank")}>
            Open Link
          </button>
        </div>
      </div>
    </div>
  );
};

export default QrModal;
