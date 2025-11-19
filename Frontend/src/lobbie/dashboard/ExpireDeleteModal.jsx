// ExpireDeleteModal.jsx
import React, { useEffect, useState, useMemo } from "react";

/**
 * ExpireDeleteModal.jsx
 *
 * Props:
 *  - open: boolean
 *  - onClose(): function
 *  - patientId: number|string
 *  - patientName: string
 *  - onExpiredOrDeleted(): optional callback -> refresh parent
 *
 * Behavior changes:
 *  - "Expire Selected" now performs deletion of the selected assignments (same as Delete Selected).
 *  - On success for the expire button the message shown is "Expired forms are deleted."
 *  - Deleted items are removed from the modal list immediately and parent callback is invoked.
 *
 * Notes:
 *  - Uses relative API base (same origin). Adjust `apiBase` if your API is on another host.
 *  - Delete endpoint: DELETE /api/patients/:patientId/forms/:assignmentId
 *  - Fallback batch delete: POST /api/patients/:patientId/forms/delete { formIds: [...] }
 */

export default function ExpireDeleteModal({
  open,
  onClose,
  patientId,
  patientName,
  onExpiredOrDeleted,
}) {
  const [loading, setLoading] = useState(false);
  const [forms, setForms] = useState([]); // normalized forms
  const [selected, setSelected] = useState(new Set());
  const [error, setError] = useState(null);
  const [working, setWorking] = useState(false);

  // relative API base (same origin)
  const apiBase = ""; // adjust if your API is on a different host

  // helper: build auth header if token exists
  const authHeader = useMemo(() => {
    const token = localStorage.getItem("token") || sessionStorage.getItem("token");
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  // normalize server response into { assignmentId, formId, formName, dueDate, completion }
  const normalizeRow = (r = {}) => {
    const assignmentId = r.assignment_id ?? r.id ?? r.assignmentId ?? null;
    const formId = r.form_id ?? r.formId ?? r.formid ?? (r.form && (r.form.form_id ?? r.form.id)) ?? null;
    const formName = r.form_name ?? r.formName ?? r.title ?? r.form ?? (r.form && (r.form.form_name ?? r.form.title)) ?? "Untitled";
    const dueDate = r.due_date ?? r.dueDate ?? r.due ?? null;
    const completion = typeof r.completion === "number" ? r.completion : Number(r.completion || r.completed || 0);
    return {
      assignmentId: assignmentId ? String(assignmentId) : null,
      formId: formId ? String(formId) : null,
      formName,
      dueDate,
      completion: Number.isFinite(completion) ? completion : 0,
    };
  };

  // Fetch overdue items when modal opens
  useEffect(() => {
    if (!open) return;
    if (!patientId) {
      setError("Missing patientId");
      return;
    }

    setLoading(true);
    setError(null);
    setForms([]);
    setSelected(new Set());

    fetch(`${apiBase}/api/patients/${patientId}/forms/overdue`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        ...authHeader,
      },
      credentials: "same-origin",
    })
      .then(async (r) => {
        const text = await r.text().catch(() => "");
        let json = null;
        try {
          json = text ? JSON.parse(text) : null;
        } catch {
          json = text;
        }
        if (!r.ok) {
          const msg = (json && (json.error || json.message)) || r.statusText || "Failed to load";
          throw new Error(msg);
        }
        if (!Array.isArray(json)) {
          if (json && Array.isArray(json.data)) json = json.data;
          else json = Array.isArray(json) ? json : [];
        }
        const normalized = (json || []).map(normalizeRow);
        setForms(normalized);
      })
      .catch((e) => {
        console.error("ExpireDeleteModal: failed to load overdue forms:", e);
        setError(String(e.message || e));
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, patientId, apiBase]);

  const toggle = (id) => {
    setSelected((prev) => {
      const s = new Set(prev);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return s;
    });
  };

  const toggleAll = (checked) => {
    if (checked) {
      setSelected(new Set(forms.map((f) => f.assignmentId ?? f.formId ?? `${f.formId}`)));
    } else {
      setSelected(new Set());
    }
  };

  // Shared delete logic used by both 'Delete Selected' and 'Expire Selected' (expire performs delete now)
  const performDeleteByIds = async (ids) => {
    // ids are strings of assignmentId or formId; we try single DELETE endpoint and fallback to batch POST
    // returns { deletedCount, method } or throws
    const deleted = { count: 0, method: null };

    // try delete sequentially; if any deletion returns 404/405/400 attempt fallback batch delete
    for (const id of ids) {
      const deleteUrl = `${apiBase}/api/patients/${patientId}/forms/${encodeURIComponent(id)}`;
      const r = await fetch(deleteUrl, {
        method: "DELETE",
        headers: {
          ...authHeader,
        },
        credentials: "same-origin",
      });
      if (r.ok) {
        deleted.count += 1;
        deleted.method = "single-delete";
        continue;
      }
      // if server responds with a client/error status that suggests not implemented, try fallback batch delete
      if ([404, 405, 400].includes(r.status)) {
        // attempt fallback batch delete once for all ids
        const fallback = await fetch(`${apiBase}/api/patients/${patientId}/forms/delete`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeader },
          credentials: "same-origin",
          body: JSON.stringify({ formIds: ids }),
        });
        if (!fallback.ok) {
          const text = await fallback.text().catch(() => "");
          throw new Error(text || `Delete fallback failed (${fallback.status})`);
        }
        // assume fallback deleted them all
        deleted.count = ids.length;
        deleted.method = "batch-delete";
        return deleted;
      }
      // other non-ok status -> throw with body
      const text = await r.text().catch(() => "");
      throw new Error(text || `Delete failed for ${id} (status ${r.status})`);
    }

    return deleted;
  };

  // EXPIRE SELECTED: now performs deletion and shows "Expired forms are deleted."
  const expireSelected = async () => {
    if (working) return;
    if (!selected || selected.size === 0) return alert("Select at least one form to expire (delete).");
    if (!window.confirm(`Expire (delete) ${selected.size} selected form(s) for ${patientName || "this patient"}?`)) return;

    setWorking(true);
    try {
      const ids = Array.from(selected);
      const result = await performDeleteByIds(ids);
      // remove deleted ones from UI
      setForms((prev) => prev.filter((f) => {
        const key = f.assignmentId ?? f.formId ?? `${f.formId}`;
        return !ids.includes(key);
      }));
      // clear those from selection
      setSelected((prev) => {
        const copy = new Set(prev);
        ids.forEach((id) => copy.delete(id));
        return copy;
      });

      // parent callback
      if (typeof onExpiredOrDeleted === "function") {
        try { onExpiredOrDeleted(); } catch (e) { console.warn("onExpiredOrDeleted callback threw", e); }
      }

      // show specifically requested message
      alert("Expired forms are deleted.");
    } catch (e) {
      console.error("Expire (delete) selected failed:", e);
      alert("Failed to expire/delete selected forms: " + (e.message || e));
    } finally {
      setWorking(false);
    }
  };

  // DELETE SELECTED: explicit delete button (same flow)
  const deleteSelected = async () => {
    if (working) return;
    if (!selected || selected.size === 0) return alert("Select at least one form to delete.");
    if (!window.confirm(`Permanently delete ${selected.size} selected assignment(s) for ${patientName || "this patient"}? This cannot be undone.`)) return;

    setWorking(true);
    try {
      const ids = Array.from(selected);
      const result = await performDeleteByIds(ids);
      // remove deleted ones from UI
      setForms((prev) => prev.filter((f) => {
        const key = f.assignmentId ?? f.formId ?? `${f.formId}`;
        return !ids.includes(key);
      }));
      setSelected(new Set());

      if (typeof onExpiredOrDeleted === "function") onExpiredOrDeleted();
      alert(`Deleted ${result.count} assignment(s).`);
    } catch (e) {
      console.error("Delete selected failed:", e);
      alert("Failed to delete selected assignments: " + (e.message || e));
    } finally {
      setWorking(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(8,10,20,0.45)",
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <div
        className="modal-card"
        style={{
          width: 760,
          maxHeight: "86vh",
          overflow: "hidden",
          background: "#fff",
          borderRadius: 12,
          boxShadow: "0 10px 40px rgba(2,6,23,0.45)",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <header
          className="modal-head"
          style={{
            padding: "18px 22px",
            borderBottom: "1px solid #eee",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <h3 style={{ margin: 0 }}>Expire / Delete forms — {patientName ?? `Patient ${patientId}`}</h3>
            <div style={{ fontSize: 13, color: "#666", marginTop: 6 }}>
              Patient ID: {patientId} — {forms.length} overdue form(s)
            </div>
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            <button
              onClick={onClose}
              className="btn-ghost"
              style={{
                background: "transparent",
                border: "none",
                padding: "8px 12px",
                cursor: "pointer",
              }}
              disabled={working}
            >
              Close
            </button>
          </div>
        </header>

        <div style={{ padding: 16, overflow: "auto", flex: 1 }}>
          {loading && <div>Loading overdue forms…</div>}
          {error && <div style={{ color: "crimson" }}>Error: {String(error)}</div>}

          {!loading && !error && forms.length === 0 && (
            <div style={{ padding: 12 }}>No overdue incomplete forms found for this patient.</div>
          )}

          {!loading && forms.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <input
                  type="checkbox"
                  checked={selected.size === forms.length && forms.length > 0}
                  onChange={(e) => toggleAll(e.target.checked)}
                />
                <strong>Select all</strong>
                <div style={{ marginLeft: "auto", color: "#666", fontSize: 13 }}>
                  {selected.size} selected
                </div>
              </div>

              <div style={{ border: "1px solid #f0f0f5", borderRadius: 8, overflow: "auto", maxHeight: 420 }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ background: "#fafafa", borderBottom: "1px solid #eee" }}>
                      <th style={{ width: 48, padding: "10px" }}></th>
                      <th style={{ textAlign: "left", padding: "10px" }}>Template</th>
                      <th style={{ width: 140, padding: "10px" }}>Due Date</th>
                      <th style={{ width: 120, padding: "10px" }}>Completion</th>
                    </tr>
                  </thead>
                  <tbody>
                    {forms.map((f) => {
                      const key = f.assignmentId ?? f.formId ?? `${f.formId}`;
                      return (
                        <tr key={key} style={{ borderBottom: "1px solid #f6f6f8" }}>
                          <td style={{ padding: "10px" }}>
                            <input
                              type="checkbox"
                              checked={selected.has(key)}
                              onChange={() => toggle(key)}
                              disabled={working}
                            />
                          </td>
                          <td style={{ padding: "10px" }}>
                            <div style={{ fontWeight: 700 }}>{f.formName}</div>
                          </td>
                          <td style={{ padding: "10px" }}>
                            {f.dueDate ? new Date(f.dueDate).toLocaleDateString() : "—"}
                          </td>
                          <td style={{ padding: "10px" }}>{Number(f.completion || 0)}%</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <footer
          className="modal-foot"
          style={{
            padding: 14,
            borderTop: "1px solid #eee",
            display: "flex",
            gap: 12,
            justifyContent: "flex-end",
          }}
        >
          <button
            className="btn-ghost"
            onClick={onClose}
            disabled={working}
            style={{
              background: "transparent",
              border: "1px solid #e6e6ee",
              padding: "10px 14px",
              borderRadius: 10,
              cursor: "pointer",
            }}
          >
            Cancel
          </button>

          <button
            onClick={expireSelected}
            disabled={working || selected.size === 0}
            style={{
              background: "#5b63b6",
              color: "white",
              border: "none",
              padding: "10px 16px",
              borderRadius: 10,
              cursor: working || selected.size === 0 ? "not-allowed" : "pointer",
            }}
          >
            {working ? "Working…" : "Expire Selected"}
          </button>

          <button
            onClick={deleteSelected}
            disabled={working || selected.size === 0}
            style={{
              background: "#d64545",
              color: "white",
              border: "none",
              padding: "10px 16px",
              borderRadius: 10,
              cursor: working || selected.size === 0 ? "not-allowed" : "pointer",
            }}
          >
            {working ? "Working…" : "Delete Selected"}
          </button>
        </footer>
      </div>
    </div>
  );
}
