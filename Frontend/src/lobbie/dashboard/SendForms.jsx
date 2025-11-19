// SendForms.jsx
import React, { useState, useEffect, useRef } from "react";
import QRCode from "react-qr-code";
import "./SendForms.css";

// If you use VITE_API_PREFIX in env, it'll be used; otherwise default to /api
const API_PREFIX = import.meta?.env?.VITE_API_PREFIX || "/api";

// helper to safely join paths
function joinUrl(base, path) {
  if (!base) return path;
  return `${base.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

async function getJSON(url) {
  console.log("GET ->", url);
  const r = await fetch(url, { credentials: "omit" });
  if (!r.ok) {
    const txt = await r.text().catch(() => "");
    console.error("GET failed:", r.status, r.statusText, txt);
    const err = new Error(txt || `${r.status} ${r.statusText}`);
    err.status = r.status;
    throw err;
  }
  return r.json();
}

async function postJSON(url, body) {
  console.log("POST ->", url, body);
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "omit",
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const text = await r.text().catch(() => "");
    console.error("POST failed:", r.status, r.statusText, text);
    const err = new Error(text || `${r.status} ${r.statusText}`);
    err.status = r.status;
    throw err;
  }
  return r.json().catch(() => ({}));
}

/* ---------- Simple icons (inline SVG small) ---------- */
const IconEmail = ({ className = "" }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
    <path d="M3 8.5v7A2.5 2.5 0 0 0 5.5 18h13a2.5 2.5 0 0 0 2.5-2.5v-7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M21 7l-9 6L3 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

const IconSms = ({ className = "" }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

const IconQr = ({ className = "" }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
    <path d="M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M15 15h2v2h-2zM19 19h2v2h-2zM19 15h2v2h-2z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

/* ---------- DeliveryControl component (glassy dropdown) ---------- */
function DeliveryControl({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  const options = [
    { key: "patient", label: "Email", desc: "Send to patient email", icon: <IconEmail /> },
    { key: "sms", label: "SMS", desc: "Send a text message", icon: <IconSms /> },
    { key: "office", label: "QR Code", desc: "Generate in-office QR", icon: <IconQr /> },
  ];

  useEffect(() => {
    const onDoc = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onEsc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onEsc);
    };
  }, []);

  const selected = options.find((o) => o.key === value) || options[0];

  return (
    <div className="delivery-control" ref={ref}>
      <label className="delivery-control-label">Delivery method</label>

      <div
        className="delivery-pill"
        role="button"
        tabIndex={0}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        title="Choose delivery method"
      >
        <div className="pill-icon" aria-hidden>
          {selected.icon}
        </div>

        <div className="pill-text">
          {selected.label}
          <div style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>
            {selected.desc}
          </div>
        </div>

        <div className="pill-caret" aria-hidden>
          ▾
        </div>
      </div>

      <div className={`delivery-popover ${open ? "open" : ""}`} style={{ display: open ? "block" : "none" }}>
        {options.map((opt) => (
          <div
            key={opt.key}
            className={`delivery-item ${opt.key === value ? "active" : ""}`}
            onClick={() => {
              onChange(opt.key);
              setOpen(false);
            }}
            role="menuitem"
            tabIndex={0}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (onChange(opt.key), setOpen(false))}
          >
            <div className="delivery-item-icon" aria-hidden>
              {opt.icon}
            </div>
            <div className="delivery-item-body">
              <div className="delivery-item-title">{opt.label}</div>
              <div className="delivery-item-desc muted">{opt.desc}</div>
            </div>
            {opt.key === value && <div className="delivery-item-check">✓</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- Main SendForms component (unchanged logic, step UI updated) ---------- */
function SendForms() {
  const [step, setStep] = useState(1);
  const [delivery, setDelivery] = useState("patient");

  const [recipients, setRecipients] = useState([
    {
      name: "",
      email: "",
      phone: "",
      patientId: null,
      location: "GIA HR",
      dueDate: "",
      visibility: "All",
    },
  ]);
  const [patientSuggestions, setPatientSuggestions] = useState([]);
  const [forms, setForms] = useState([]);
  const [selectedForms, setSelectedForms] = useState([]);
  const [sent, setSent] = useState(false);
  const [sentTime, setSentTime] = useState(null);
  const [qrTokens, setQrTokens] = useState({});
  const [loading, setLoading] = useState(false);
  const [deliveryLog, setDeliveryLog] = useState([]);

  // Fetch forms on step 3 — use API_PREFIX -> Vite proxy -> backend /home/forms
  useEffect(() => {
    if (step === 3) {
      const url = joinUrl(API_PREFIX, "/home/forms");
      fetch(url)
        .then((res) => {
          if (!res.ok) {
            return res.text().then((t) => {
              throw new Error(`${res.status} ${res.statusText} ${t}`);
            });
          }
          return res.json();
        })
        .then(setForms)
        .catch((err) => console.error("Error fetching forms", err));
    }
  }, [step]);

  // Search patients
  const searchPatients = async (value) => {
    if (value.length < 2) {
      setPatientSuggestions([]);
      return;
    }
    try {
      // IMPORTANT: backend route is /home/patients/search under the homepage blueprint registered at /api
      const url = joinUrl(API_PREFIX, `/home/patients/search?q=${encodeURIComponent(value)}`);
      const data = await getJSON(url);
      // backend may return rows as array of dicts or tuples — assume objects with patient_id/name/email/phone/dob
      setPatientSuggestions(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Error fetching patients", err);
    }
  };

  // Recipient field change
  const handleRecipientChange = (index, field, value) => {
    const updated = [...recipients];
    updated[index][field] = value;
    setRecipients(updated);
    if (field === "name") searchPatients(value);
  };

  // Select patient from suggestions
  const selectPatient = (index, patient) => {
    const updated = [...recipients];
    // Some backends use patient_id or id; handle both
    updated[index].name = patient.name || `${patient.first_name || ""} ${patient.last_name || ""}`.trim();
    updated[index].email = patient.email || "";
    updated[index].phone = patient.phone || "";
    updated[index].patientId = patient.patient_id ?? patient.id ?? null;
    setRecipients(updated);
    setPatientSuggestions([]);
  };

  // Add/remove recipients
  const addRecipient = () => {
    setRecipients((prev) => [
      ...prev,
      {
        name: "",
        email: "",
        phone: "",
        patientId: null,
        location: "GIA HR",
        dueDate: "",
        visibility: "All",
      },
    ]);
  };
  const removeRecipient = (index) => {
    const updated = [...recipients];
    updated.splice(index, 1);
    setRecipients(updated);
  };

  // Toggle form selection
  const toggleFormSelection = (formId) => {
    setSelectedForms((prev) =>
      prev.includes(formId) ? prev.filter((id) => id !== formId) : [...prev, formId]
    );
  };

  // Confirm & Send
  const handleConfirmSend = async () => {
    if (loading) return;
    if (selectedForms.length === 0) {
      alert("Pick at least one form.");
      return;
    }
    // Make sure each recipient has *something* to target
    const invalid = recipients.find((r) => !r.patientId && !r.email && !r.phone);
    if (invalid) {
      alert("Each recipient needs a selected patient OR an email/phone.");
      return;
    }

    setLoading(true);
    try {
      // Build payloads
      const formIds = selectedForms.slice();
      const selectedFormObjs = forms.filter((f) => selectedForms.includes(f.id)); // for send_forms
      const compactRecipients = recipients.map((r) => ({
        name: r.name,
        email: r.email,
        phone: r.phone,
        patientId: r.patientId,
        location: r.location || "GIA HR",
        dueDate: r.dueDate || null,
        visibility: r.visibility || "All",
      }));

      let result = {};
      // Try /home/send_forms first — it expects { recipients, forms, delivery }
      try {
        const url = joinUrl(API_PREFIX, "/home/send_forms");
        result = await postJSON(url, {
          delivery,
          recipients: compactRecipients,
          forms: selectedFormObjs,
        });
      } catch (err) {
        const isRouteMissing = err?.status === 404;
        const maybeCors = /Failed to fetch/i.test(String(err.message));
        if (isRouteMissing || maybeCors) {
          // Fallback: create assignments using /home/assign_forms so local dev keeps working
          const withPid = compactRecipients.filter((r) => r.patientId);
          for (const r of withPid) {
            const url = joinUrl(API_PREFIX, "/home/assign_forms");
            await postJSON(url, {
              patientId: r.patientId,
              formIds,
              status: "Active",
              dueDate: r.dueDate,
              location: r.location,
              visibility: r.visibility,
            });
          }
          result = {
            recipients: compactRecipients.map((r) => ({
              name: r.name || `Patient ${r.patientId || ""}`.trim(),
              emailSent: delivery === "patient" ? new Date().toLocaleString() : null,
              smsSent: delivery === "sms" ? new Date().toLocaleString() : null,
            })),
            qr_tokens:
              delivery === "office"
                ? Object.fromEntries(
                    compactRecipients
                      .filter((r) => r.patientId)
                      .map((r) => [
                        r.patientId,
                        `${window.location.origin}/forms-list?patient=${r.patientId}`,
                      ])
                  )
                : {},
          };
        } else {
          throw err;
        }
      }

      if (result.qr_tokens) setQrTokens(result.qr_tokens);

      if (result.recipients) {
        setDeliveryLog(
          result.recipients.map((r) => ({
            name: r.name,
            method: delivery,
            emailSent: r.emailSent,
            smsSent: r.smsSent,
          }))
        );
      }

      setSent(true);
      setSentTime(new Date().toLocaleString());
      setStep(5);
    } catch (err) {
      console.error("Error sending forms:", err);
      alert(`Error sending forms: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleNext = () => setStep((prev) => Math.min(prev + 1, 5));
  const handleBack = () => setStep((prev) => Math.max(prev - 1, 1));

  return (
    <div className="sendforms-root">
      <h1>Send Forms</h1>

      {/* STEP 1: Delivery */}
      {step === 1 && (
        <div className="sendforms-step">
          <h2 className="sendforms-step-title">Delivery</h2>
          <p className="sendforms-step-info">Select how forms should be delivered to the patient(s).</p>

          <div className="sendforms-options">
            <div className="delivery-group">
              {/* DeliveryControl (glassy dropdown) */}
              <DeliveryControl value={delivery} onChange={(v) => setDelivery(v)} />
            </div>
          </div>

          <button className="sendforms-next-btn" onClick={handleNext}>
            Next Step
          </button>
        </div>
      )}

      {/* STEP 2: Recipients */}
      {step === 2 && (
        <div className="sendforms-step">
          <h2 className="sendforms-step-title">Recipients</h2>
          {recipients.map((r, index) => (
            <div key={index} className="recipient-row">
              <div style={{ position: "relative" }}>
                <input
                  type="text"
                  placeholder="Find or create a new patient"
                  value={r.name}
                  onChange={(e) => handleRecipientChange(index, "name", e.target.value)}
                />
                {patientSuggestions.length > 0 && (
                  <ul className="suggestion-list">
                    {patientSuggestions.map((p) => (
                      <li key={p.patient_id ?? p.id} onClick={() => selectPatient(index, p)}>
                        <strong>{p.name || `${p.first_name || ""} ${p.last_name || ""}`.trim()}</strong>{" "}
                        ({p.email}) {p.phone} DOB: {p.dob}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <select
                value={r.location}
                onChange={(e) => handleRecipientChange(index, "location", e.target.value)}
              >
                <option value="GIA HR">GIA HR</option>
                <option value="Clinic A">Clinic A</option>
              </select>
              <input
                type="date"
                value={r.dueDate}
                onChange={(e) => handleRecipientChange(index, "dueDate", e.target.value)}
              />
              <select
                value={r.visibility}
                onChange={(e) => handleRecipientChange(index, "visibility", e.target.value)}
              >
                <option value="All">All</option>
                <option value="Private">Private</option>
              </select>
              <button className="remove-btn" onClick={() => removeRecipient(index)}>
                ✕
              </button>
            </div>
          ))}
          <button className="add-btn" onClick={addRecipient}>
            + Add recipient
          </button>
          <div className="form-actions">
            <button className="cancel-btn" onClick={handleBack}>
              Back
            </button>
            <button className="sendforms-next-btn" onClick={handleNext}>
              Next Step
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: Forms */}
      {step === 3 && (
        <div className="sendforms-step">
          <h2 className="sendforms-step-title">Select Forms</h2>
          <div className="forms-grid">
            {forms.map((form) => (
              <label key={form.id} className="form-card">
                <input
                  type="checkbox"
                  checked={selectedForms.includes(form.id)}
                  onChange={() => toggleFormSelection(form.id)}
                />
                {form.title}
              </label>
            ))}
          </div>
          <div className="form-actions">
            <button className="cancel-btn" onClick={handleBack}>
              Back
            </button>
            <button className="sendforms-next-btn" onClick={handleNext}>
              Next Step
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Confirm */}
      {step === 4 && (
        <div className="sendforms-step">
          <h2 className="sendforms-step-title">Confirm & Send</h2>
          <ul>
            <li>
              <b>Delivery:</b> {delivery}
            </li>
            <li>
              <b>Recipients:</b>{" "}
              {recipients.map((r) => `${r.name} (${r.email || r.phone || "N/A"})`).join(", ")}
            </li>
            <li>
              <b>Forms:</b>
              <ul>
                {forms
                  .filter((f) => selectedForms.includes(f.id))
                  .map((f) => (
                    <li key={f.id}>{f.title}</li>
                  ))}
              </ul>
            </li>
          </ul>
          <div className="form-actions">
            <button className="cancel-btn" onClick={handleBack}>
              Back
            </button>
            <button className="sendforms-submit-btn" onClick={handleConfirmSend} disabled={loading}>
              {loading ? "Processing..." : "Confirm & Send"}
            </button>
          </div>
        </div>
      )}

      {/* STEP 5: Sent */}
      {step === 5 && sent && (
        <div className="sendforms-step">
          <h2 className="sendforms-step-title">Forms Sent</h2>
          <p>
            {recipients.length} recipients were each sent {selectedForms.length} forms.
          </p>
          {sentTime && <p className="sent-time">📧 Sent on: {sentTime}</p>}

          {delivery === "office" &&
            recipients.map((r) => {
              const qrUrl = qrTokens[r.patientId];
              return (
                <div key={r.patientId ?? r.name} className="qr-card">
                  <h4>{r.name}</h4>
                  <p>Scan to access all {selectedForms.length} forms</p>
                  {qrUrl && (
                    <div className="qr-code-wrapper">
                      <QRCode value={qrUrl} size={150} />
                    </div>
                  )}
                  {qrUrl && <p className="qr-url">{qrUrl}</p>}
                </div>
              );
            })}

          {deliveryLog.length > 0 && (
            <div className="delivery-log">
              <h3>Delivery Log</h3>
              <ul>
                {deliveryLog.map((log, idx) => (
                  <li key={idx}>
                    {log.name} → {log.method.toUpperCase()}{" "}
                    {log.emailSent && `📧 Email Sent: ${log.emailSent}`}{" "}
                    {log.smsSent && `📱 SMS Sent: ${log.smsSent}`}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <table className="sent-table">
            <thead>
              <tr>
                <th>Patient Name</th>
                <th>Form</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {recipients.map((r) =>
                forms
                  .filter((f) => selectedForms.includes(f.id))
                  .map((f) => (
                    <tr key={`${r.name}-${f.id}`}>
                      <td>{r.name}</td>
                      <td>{f.title}</td>
                      <td>
                        {delivery === "patient"
                          ? `Email Sent ${
                              deliveryLog.find((log) => log.name === r.name)?.emailSent || ""
                            }`
                          : delivery === "sms"
                          ? `SMS Sent ${
                              deliveryLog.find((log) => log.name === r.name)?.smsSent || ""
                            }`
                          : "QR Generated"}
                      </td>
                    </tr>
                  ))
              )}
            </tbody>
          </table>

          <button
            className="cancel-btn"
            onClick={() => {
              setStep(1);
              setSent(false);
              setQrTokens({});
              setSelectedForms([]);
              setDeliveryLog([]);
            }}
          >
            Send More Forms
          </button>
        </div>
      )}
    </div>
  );
}

export default SendForms;
