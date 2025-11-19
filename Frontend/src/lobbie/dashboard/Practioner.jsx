// Frontend/src/lobbie/dashboard/Practioner.jsx
import React, { useEffect, useState } from "react";
import "./Practioner.css"; // keep if you have the CSS; otherwise remove

/**
 * Practioner.jsx
 *
 * Props:
 *  - open: boolean
 *  - patientId: number
 *  - onClose: () => void
 *  - onSaved: () => void  (optional)
 *
 * Added: create / delete practitioners + ensure practitioners are fetched first.
 */

export default function Practioner({ open, patientId, onClose, onSaved }) {
  const [practitioners, setPractitioners] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  // For create form
  // The create form is always visible (we keep creating state but default true).
  const [creating] = useState(true);
  const [newFirst, setNewFirst] = useState("");
  const [newLast, setNewLast] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [creatingBusy, setCreatingBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setLoading(true);

    // Fetch practitioners first, then the assigned list for the patient
    (async () => {
      try {
        const res = await fetch("/api/practitioners");
        if (!res.ok) throw res;
        const all = await res.json();
        setPractitioners(Array.isArray(all) ? all : []);

        // now fetch assigned practitioners for this patient (if patientId provided)
        if (patientId != null) {
          try {
            const ares = await fetch(`/api/patients/${patientId}/practitioners`);
            if (!ares.ok) {
              // if assigned fetch fails, don't block showing all practitioners
              console.warn("assigned fetch failed", ares.status);
              setSelected(new Set());
            } else {
              const assigned = await ares.json();
              const assignedIds = Array.isArray(assigned) ? assigned.map(p => p.id) : [];
              setSelected(new Set(assignedIds));
            }
          } catch (e) {
            console.error("Failed to fetch assigned practitioners", e);
            setSelected(new Set());
          }
        } else {
          setSelected(new Set());
        }
      } catch (e) {
        console.error("Failed to load practitioners", e);
        setError("Failed to load practitioners. Please try again.");
        setPractitioners([]);
        setSelected(new Set());
      } finally {
        setLoading(false);
      }
    })();
  }, [open, patientId]);

  const toggle = (id) => {
    setSelected(prev => {
      const s = new Set(prev);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return s;
    });
  };

  const handleSave = async () => {
    // Note: This function saves practitioner assignments for the patient (unchanged).
    setSaving(true);
    try {
      const body = { practitionerIds: Array.from(selected) };
      const res = await fetch(`/api/patients/${patientId}/practitioners`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = j.error || j.message || "Failed to save assignments";
        alert(msg);
      } else {
        onSaved && onSaved();
        onClose && onClose();
      }
    } catch (e) {
      console.error(e);
      alert("Error saving practitioner assignments");
    } finally {
      setSaving(false);
    }
  };

  // Create new practitioner
  const handleCreate = async (e) => {
    // handle both form submit event or direct call
    if (e && e.preventDefault) e.preventDefault();

    if (!newFirst.trim() || !newLast.trim() || !newEmail.trim()) {
      alert("First name, last name and email are required");
      return;
    }
    setCreatingBusy(true);
    try {
      const payload = {
        first_name: newFirst.trim(),
        last_name: newLast.trim(),
        email: newEmail.trim()
      };
      const res = await fetch("/api/practitioners", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = j.error || j.message || `Server returned ${res.status}`;
        alert("Create failed: " + msg);
      } else {
        // append to UI list
        const created = {
          id: j.id,
          firstName: j.firstName || payload.first_name,
          lastName: j.lastName || payload.last_name,
          email: j.email || payload.email
        };
        setPractitioners(prev => [created, ...prev]);
        // optionally select the new practitioner
        setSelected(prev => {
          const s = new Set(prev);
          if (created.id) s.add(created.id);
          return s;
        });
        // reset create form
        setNewFirst("");
        setNewLast("");
        setNewEmail("");
        // keep the form visible (we are always showing it)
      }
    } catch (err) {
      console.error("Create practitioner error", err);
      alert("Create failed. See console for details.");
    } finally {
      setCreatingBusy(false);
    }
  };

  // Delete practitioner
  const handleDelete = async (id) => {
    if (!window.confirm("Delete this practitioner? This action cannot be undone.")) return;
    try {
      const res = await fetch(`/api/practitioners/${id}`, {
        method: "DELETE"
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = j.error || j.message || `Server returned ${res.status}`;
        alert("Delete failed: " + msg);
      } else {
        // remove from list & selected set
        setPractitioners(prev => prev.filter(p => p.id !== id));
        setSelected(prev => {
          const s = new Set(prev);
          s.delete(id);
          return s;
        });
      }
    } catch (e) {
      console.error("Delete error", e);
      alert("Delete failed. See console.");
    }
  };

  if (!open) return null;

  return (
    <div
      className="modal-backdrop practitioner-backdrop"
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(0,0,0,0.35)",
        backdropFilter: "blur(6px)",
        zIndex: 20000
      }}
    >
      <div
        className="modal-card practitioner-modal"
        style={{
          width: 640,
          maxWidth: "96%",
          background: "#fff",
          borderRadius: 14,
          padding: 22,
          boxShadow: "0 24px 60px rgba(0,0,0,0.28)",
          border: "1px solid rgba(0,0,0,0.04)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3 style={{ margin: 0, fontSize: 20 }}>Select practitioners</h3>
          <button
            onClick={onClose}
            aria-label="Close"
            className="practitioner-close"
            style={{
              border: "none",
              background: "transparent",
              cursor: "pointer",
              fontSize: 20,
              lineHeight: 1
            }}
          >
            ✕
          </button>
        </div>

        {/* Always-visible Create form (no toggle) */}
       {/* Always-visible Create form (no toggle) */}
<form
  onSubmit={handleCreate}
  style={{
    marginTop: 12,
    display: "grid",
    gap: 10,
    gridTemplateColumns: "1fr 1fr 1fr",
    alignItems: "center"
  }}
>

  {/* Label above ALL inputs → keeps all fields aligned correctly */}
  <div style={{ gridColumn: "1 / -1", marginBottom: -4 }}>
    <div style={{ color: "#666", fontSize: 13 }}>
      Add / remove practitioners here
    </div>
  </div>

  <input
    placeholder="First name"
    value={newFirst}
    onChange={(e) => setNewFirst(e.target.value)}
    style={{
      width: "100%",
      padding: "8px 10px",
      borderRadius: 8,
      border: "1px solid var(--border, #e6e6e6)"
    }}
  />

  <input
    placeholder="Last name"
    value={newLast}
    onChange={(e) => setNewLast(e.target.value)}
    style={{
      width: "100%",
      padding: "8px 10px",
      borderRadius: 8,
      border: "1px solid var(--border, #e6e6e6)"
    }}
  />

  <input
    placeholder="Email"
    value={newEmail}
    onChange={(e) => setNewEmail(e.target.value)}
    style={{
      width: "100%",
      padding: "8px 10px",
      borderRadius: 8,
      border: "1px solid var(--border, #e6e6e6)"
    }}
  />

  {/* Centered action buttons */}
  <div
    style={{
      gridColumn: "1 / -1",
      display: "flex",
      gap: 12,
      justifyContent: "center",
      marginTop: 6
    }}
  >
    <button
      type="button"
      onClick={() => {
        setNewFirst("");
        setNewLast("");
        setNewEmail("");
        onClose && onClose();
      }}
      className="practitioner-cancel"
      style={{
        padding: "8px 14px",
        borderRadius: 8,
        background: "#f1f1f6",
        border: "none",
        cursor: "pointer",
        fontWeight: 600
      }}
    >
      Cancel
    </button>

    <button
      type="submit"
      disabled={creatingBusy}
      className="practitioner-save"
      style={{
        padding: "8px 16px",
        borderRadius: 8,
        background: "#5563d8",
        color: "#fff",
        border: "none",
        cursor: "pointer",
        fontWeight: 600   // ← NOT BOLD ANYMORE
      }}
    >
      {creatingBusy ? "Creating…" : "Create"}
    </button>
  </div>
</form>


        <div style={{ marginTop: 14 }}>
          {loading ? (
            <div>Loading practitioners…</div>
          ) : error ? (
            <div style={{ color: "crimson" }}>{error}</div>
          ) : practitioners.length === 0 ? (
            <div>No practitioners found</div>
          ) : (
            <div style={{ maxHeight: 340, overflow: "auto", paddingRight: 8, marginTop: 6 }}>
              {practitioners.map(p => {
                const id = p.id;
                const checked = selected.has(id);
                const name = (p.firstName || p.first_name || "") + " " + (p.lastName || p.last_name || "");
                return (
                  <div key={id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 6px", borderBottom: "1px solid #f3f3f3" }}>
                    <label style={{ display: "flex", gap: 12, alignItems: "center", cursor: "pointer", flex: 1 }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggle(id)}
                        style={{ width: 16, height: 16 }}
                      />
                      <div>
                        <div style={{ fontWeight: 600 }}>{name.trim() || "Unnamed practitioner"}</div>
                        <div style={{ fontSize: 12, color: "#666" }}>{p.email || ""}</div>
                      </div>
                    </label>

                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <button
                        title="Delete practitioner"
                        onClick={() => handleDelete(id)}
                        className="practitioner-delete"
                        style={{
                          border: "none",
                          background: "transparent",
                          color: "#c44",
                          cursor: "pointer",
                          padding: 6,
                        }}
                      >
                        🗑
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Note: bottom footer Save/Cancel removed to keep only the centered Cancel/Create actions above */}
      </div>
    </div>
  );
}
