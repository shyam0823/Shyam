import React, { useEffect, useState } from "react";
import "./ChangeLocation.css";
import { fetchLocations } from "../../api/LocationAPi.js";

/**
 * ChangeLocation (simplified)
 *
 * - Single attempt: PUT /api/patients/:id (backend route according to your route map)
 * - Shows concise friendly errors (no HTML dump).
 *
 * Props:
 *  - open: boolean
 *  - patientId: number | string
 *  - currentLocationId: number | null
 *  - onClose(): fn
 *  - onSaved(payload): fn
 */
const ChangeLocation = ({ open, patientId, currentLocationId = null, onClose, onSaved }) => {
  const [locations, setLocations] = useState([]);
  const [filtered, setFiltered] = useState([]);
  const [search, setSearch] = useState("");
  const [selectedLocation, setSelectedLocation] = useState(currentLocationId);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [helpVisible, setHelpVisible] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    fetchLocations()
      .then((data) => {
        const normalized = (data || []).map((l) => ({ ...l, is_active: Boolean(l.is_active) }));
        setLocations(normalized);
        setFiltered(normalized);
        setSelectedLocation(
          currentLocationId != null
            ? currentLocationId
            : (normalized.find((x) => x.is_active) || normalized[0] || {}).id || null
        );
      })
      .catch((e) => {
        console.error("fetchLocations failed", e);
        setError("Failed to load locations.");
      })
      .finally(() => setLoading(false));
  }, [open, currentLocationId]);

  useEffect(() => {
    const q = (search || "").trim().toLowerCase();
    if (!q) setFiltered(locations);
    else {
      setFiltered(
        locations.filter(
          (l) =>
            String(l.name || "").toLowerCase().includes(q) ||
            String(l.city || "").toLowerCase().includes(q) ||
            String(l.state || "").toLowerCase().includes(q) ||
            String(l.zip_code || "").toLowerCase().includes(q)
        )
      );
    }
  }, [search, locations]);

  if (!open) return null;

  const handleSelect = (id) => {
    setSelectedLocation(id);
    setError("");
  };

  // Single PUT attempt to backend API route
  const saveLocation = async () => {
    setError("");
    if (!patientId) {
      setError("Patient not specified.");
      return;
    }
    if (!selectedLocation) {
      setError("Please select a location.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        location_id: typeof selectedLocation === "number" ? selectedLocation : Number(selectedLocation),
      };

      // Use /api prefix to hit backend (matches your Flask route map)
      const res = await fetch(`/api/patients/${patientId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        // friendly concise error only (no raw HTML shown)
        if (res.status === 405) {
          setError("Failed to save location. Server returned 405 Method Not Allowed.");
        } else if (res.status === 404) {
          setError("Failed to save location. Server endpoint not found (404).");
        } else {
          setError(`Failed to save location. Server returned status ${res.status}.`);
        }
        console.warn("ChangeLocation - server response status:", res.status);
        return;
      }

      // Parse json if present (tolerant)
      let json = {};
      try {
        // backend might return an object with updated patient info
        json = await res.json().catch(() => ({}));
      } catch (e) {
        json = {};
      }

      // If backend returns empty body, create a sensible fallback payload so parent can update UI
      if (!json || (Object.keys(json).length === 0)) {
        const found = locations.find((l) => String(l.id) === String(selectedLocation) || l.id === selectedLocation);
        json = {
          patient: {
            id: Number(patientId),
            location_id: typeof selectedLocation === "number" ? selectedLocation : Number(selectedLocation),
            location: found ? found.name : String(selectedLocation),
          },
        };
      } else {
        // Normalize common shapes: if backend returns direct patient object instead of wrapper
        if (!json.patient && (json.id || json.location || json.location_id)) {
          json = { patient: json };
        }
      }

      if (typeof onSaved === "function") onSaved(json);
      if (typeof onClose === "function") onClose();
    } catch (err) {
      console.error("saveLocation error", err);
      setError("Failed to save location: " + (err?.message || String(err)));
    } finally {
      setSaving(false);
    }
  };

  const HELP_TEXT = "Select a branch to assign this patient to. Inactive branches are shown but selectable.";

  // Minimal inline tooltip styles so it renders horizontally and centered above the icon.
  const tooltipStyle = {
    position: "absolute",
    bottom: "40px",
    left: "50%",
    transform: "translateX(-50%)",
    whiteSpace: "normal",
    maxWidth: "300px",
    padding: "8px 10px",
    borderRadius: "6px",
    boxShadow: "0 6px 20px rgba(12,16,22,0.12)",
    background: "#fff",
    border: "1px solid rgba(0,0,0,0.06)",
    color: "#222",
    fontSize: "13px",
    textAlign: "left",
    zIndex: 3,
  };

  return (
    <div className="change-loc-backdrop" role="dialog" aria-modal="true">
      <div className="change-loc-card" role="document" aria-labelledby="change-loc-title">
        <div className="change-loc-header">
          <div>
            <h3 id="change-loc-title">Change Location</h3>
            <div className="sub">
              Patient ID: <strong>{patientId}</strong>
            </div>
          </div>
          <div>
            <button className="btn ghost" onClick={onClose} aria-label="Close">
              Close
            </button>
          </div>
        </div>

        <div className="change-loc-body">
          <div className="search-row">
            <input
              placeholder="Search branch name, city or state..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {loading ? (
            <div className="state">Loading locations…</div>
          ) : error ? (
            <div className="state error" role="alert" aria-live="polite">
              {error}
            </div>
          ) : filtered.length === 0 ? (
            <div className="state">No locations found.</div>
          ) : (
            <div className="locations-list" role="list">
              {filtered.map((loc) => (
                <label
                  key={loc.id}
                  className={`loc-row ${loc.is_active ? "" : "inactive"} ${selectedLocation === loc.id ? "selected" : ""}`}
                  role="listitem"
                >
                  <input
                    type="radio"
                    name="location"
                    checked={selectedLocation === loc.id}
                    onChange={() => handleSelect(loc.id)}
                    aria-checked={selectedLocation === loc.id}
                  />
                  <div className="loc-info">
                    <div className="loc-name">
                      {loc.name} {loc.is_active ? "" : <span className="small muted"> (inactive)</span>}
                    </div>
                    <div className="loc-meta">{[loc.city, loc.state, loc.zip_code].filter(Boolean).join(", ")}</div>
                  </div>
                </label>
              ))}
            </div>
          )}

          <div className="change-loc-footer">
            <div
              className="left-note"
              style={{ position: "relative" }} /* container for the tooltip positioned above the "?" */
            >
              <span
                className="help-icon"
                // remove native title tooltip use controlled tooltip instead
                title={undefined}
                data-help={HELP_TEXT}
                tabIndex={0}
                aria-hidden={false}
                role="button"
                onMouseEnter={() => setHelpVisible(true)}
                onMouseLeave={() => setHelpVisible(false)}
                onFocus={() => setHelpVisible(true)}
                onBlur={() => setHelpVisible(false)}
                style={{ position: "relative" }}
              >
                ?
              </span>

              {helpVisible && (
                <div style={tooltipStyle} role="tooltip" aria-hidden={!helpVisible}>
                  {HELP_TEXT}
                </div>
              )}
            </div>

            <div className="actions" role="group" aria-label="Change location actions">
              <button className="equal-btn ghost" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button className="equal-btn primary" onClick={saveLocation} disabled={saving || loading}>
                {saving ? "Saving…" : "Save Location"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChangeLocation;
