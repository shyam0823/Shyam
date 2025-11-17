import React, { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import "./SettingsForms.css";// adjust path if your CSS is elsewhere

// ✅ proxy-aware axios client (baseURL: "/api" in dev, VITE_API_BASE in prod)
import http from "../../api/http";

function SettingsForms() {
  const { formId } = useParams();
  const navigate = useNavigate();

  const [filter, setFilter] = useState("");
  const [status, setStatus] = useState("active");
  const [templates, setTemplates] = useState([]);
  const [previewForm, setPreviewForm] = useState(null);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState(null);

  const handleCreateTemplate = () => {
    // keep existing behavior (navigate to create page) - change if you want a modal instead
    navigate("/dash/settings/create-template");
  };

  // -------- Preview (form + fields) ----------
  const handlePreview = async (id) => {
    try {
      setFetchError(null);
      // ✅ backend exposes /home/forms/:id
      const { data: formData } = await http.get(`/home/forms/${id}`, {
        params: { ts: Date.now() },
      });
      // NOTE: Leading slash required — fixed here
      const { data: fieldsData } = await http.get(`/home/forms/${id}/fields`, {
        params: { ts: Date.now() },
      });

      setPreviewForm({ ...formData, fields: fieldsData });
    } catch (err) {
      console.error("Error fetching form details:", err);
      setFetchError("Failed to load form details. See console for details.");
      setPreviewForm(null);
    }
  };

  // -------- Load forms list ----------
  const fetchForms = useCallback(async () => {
    try {
      setLoading(true);
      setFetchError(null);
      // ✅ backend exposes /home/forms (NOT /forms)
      const { data } = await http.get("/home/forms", {
        params: { ts: Date.now() },
      });
      // data is expected to be an array
      setTemplates(Array.isArray(data) ? data : []);
      setLoading(false);
    } catch (err) {
      console.error("Error fetching forms:", err);
      setFetchError("Failed to load forms. Check backend and proxy.");
      setTemplates([]);
      setLoading(false);
    }
  }, []);

  // Fetch on mount
  useEffect(() => {
    fetchForms();
  }, [fetchForms]);

  // Re-fetch when window/tab regains focus
  useEffect(() => {
    const onFocus = () => fetchForms();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [fetchForms]);

  // Auto-preview if formId exists in URL
  useEffect(() => {
    if (formId) handlePreview(formId);
  }, [formId]);

  // Filter by search input and status
  const filteredTemplates = templates
    .filter((t) => (t.title || "").toLowerCase().includes(filter.toLowerCase()))
    .filter((t) => {
      if (!status) return true;
      const s = (t.status || "active").toLowerCase();
      return status === "active" ? s === "active" : s !== "active";
    });

  return (
    <div className="settings-forms-container">
      {/* Header */}
      <div className="settings-forms-header">
        <strong>My Form Templates</strong>
        <span> Lobbie Form Template Library</span>
      </div>

      {/* Title Bar */}
      <div className="settings-forms-title-bar">
        <h1 className="settings-forms-title">
          Form Templates - Count: {filteredTemplates.length}
        </h1>

        {/* Manual refresh to pull latest DB state */}
        <div style={{ display: "flex", gap: 8 }}>
          <button className="create-group-btn" onClick={handleCreateTemplate}>
            Create Template Group
          </button>
          <button className="create-group-btn" onClick={fetchForms}>
            Refresh
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="settings-forms-controls">
        <input
          className="filter-input"
          placeholder="Filter form templates by name..."
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />

        <div className="radio-group">
          <label>
            <input
              type="radio"
              name="status"
              checked={status === "active"}
              onChange={() => setStatus("active")}
            />
            Active
          </label>
          <label>
            <input
              type="radio"
              name="status"
              checked={status === "inactive"}
              onChange={() => setStatus("inactive")}
            />
            Inactive
          </label>
        </div>
      </div>

      {/* Status / Loading */}
      {loading && (
        <div style={{ padding: 16, color: "#444" }}>
          Loading forms — please wait...
        </div>
      )}
      {fetchError && (
        <div style={{ padding: 16, color: "crimson" }}>
          {fetchError}
        </div>
      )}

      {/* Templates Table */}
      {!loading && filteredTemplates.length === 0 && (
        <div style={{ padding: 20, color: "#666" }}>
          No templates found.
        </div>
      )}

      {!loading && filteredTemplates.length > 0 && (
        <table className="settings-forms-table">
          <thead>
            <tr>
              <th><input type="checkbox" /></th>
              <th>Select All</th>
              <th>Version</th>
              <th>Last Updated</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filteredTemplates.map((t) => (
              <tr key={t.id || t.formId}>
                <td><input type="checkbox" /></td>
                <td>
                  <div>
                    <span className="template-icon">☰</span>
                    <div className="template-name">{t.title || t.form_name || "-"}</div>
                    {t.form_url && (
                      <div style={{ fontSize: 12, color: "#666" }}>
                        Link: <a href={t.form_url} target="_blank" rel="noreferrer">Open</a>
                      </div>
                    )}
                  </div>
                </td>
                <td>{t.version || "-"}</td>
                <td>{t.updated_at || t.updatedAt || "-"}</td>
                <td className="actions-cell">
                  <button onClick={() => handlePreview(t.id || t.formId)} className="ui-btn ui-btn--primary">
                    Preview
                  </button>
                  <a
                    href={t.form_url || `/#/form-editor/${t.id || t.formId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="ui-btn ui-btn--ghost"
                    style={{ marginLeft: 8 }}
                  >
                    Print
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/* Preview Modal */}
      {previewForm && (
        <div className="preview-modal">
          <div className="preview-content">
            <h2>{previewForm.title}</h2>
            <p><strong>Status:</strong> {previewForm.status}</p>
            <p><strong>Last Updated:</strong> {previewForm.updated_at || previewForm.submittedAt || "-"}</p>

            <form>
              {previewForm.fields?.map((field) => (
                <div key={field.field_id || field.fieldId || Math.random()} className="form-group">
                  <label>
                    {field.field_label || field.fieldLabel}{" "}
                    {field.is_required ? <span style={{ color: "red" }}>*</span> : ""}
                  </label>

                  {field.field_type === "Text" && <input type="text" className="form-control" />}
                  {field.field_type === "Date" && <input type="date" className="form-control" />}
                  {field.field_type === "Check" && <input type="checkbox" className="form-check" />}
                  {field.field_type === "Signature" && (
                    <input type="text" className="form-control" placeholder="Signature" />
                  )}
                  {field.field_type === "Drop Down" && (
                    <select className="form-control">
                      <option>Select...</option>
                    </select>
                  )}
                </div>
              ))}
            </form>

            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <button onClick={() => setPreviewForm(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default SettingsForms;
