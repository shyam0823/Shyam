// LobbieDashboard.jsx
import React, { useEffect, useState, useCallback } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { loadSavedTheme } from "../theme";

import ExportCsvModal from "./dashboard/ExportCsvModal";
import AssignFormsModal from "./dashboard/AssignFormsModal";

// API
import {
  fetchLobbyDashboard,
  assignFormsToPatient,
  fetchForms,
  archivePatients,
  unarchivePatients,
} from "../api/lobbieDashboardApi";

import { generateLink, getQr, getPatientLink, resendForms, fetchPatientSummary } from "../api/apiPatient";
// components
import FormsHeader from "./components/FormsHeader";
// import FormsTabs from "./components/FormsTabs";
import FormsFilters from "./components/FormsFilters";
import FormsTable from "./components/FormsTable";
import ThemedSelect from "./components/ThemedSelect"; // themed dropdown (react-select)

// context
import { useSearch } from "../context/SearchContext"; //  global search
import { useExport } from "../context/ExportContext"; //  added export context

// styles
import "./LobbieDashboard.css";

// modal for print style (Staff / Patient)
import PrintViewModal from "./components/PrintViewModal";

// Practitioner modal (update practitioners)
import Practioner from "./dashboard/Practioner.jsx";

// QR & Resend modals (small components)
import QrModal from "./components/QrModal";
import ResendModal from "./components/ResendModal";

// Patient overlay (view-only)
import PatientOverlay from "./dashboard/PatientOverlay";

// Change Location modal
import ChangeLocation from "./dashboard/ChangeLocation";

/**
 * Note:
 * - ActionMenu in the table calls onChangeLocation(patientId).
 * - This dashboard now opens ChangeLocation modal when that action is chosen.
 */

// -------------------- Small inline helper modals --------------------
const ExpireFormsModal = ({ open, patientId, forms = [], onClose, onExpire }) => {
  const [selected, setSelected] = useState(() => new Set());

  useEffect(() => {
    if (!open) setSelected(new Set());
    // when forms change reset selection
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, patientId, forms.length]);

  if (!open) return null;
  return (
    <div className="modal-backdrop">
      <div className="modal-card">
        <h3>Expire / Delete Forms</h3>
        <p>
          Patient ID: <strong>{patientId}</strong> — {forms.length} overdue form(s)
        </p>

        <div style={{ maxHeight: 320, overflowY: "auto", marginTop: 8 }}>
          {forms.length === 0 && <div>No overdue forms found.</div>}
          {forms.map((f) => (
            <label
              key={String(f.form_id || f.formId || f.id)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "6px 4px",
                borderBottom: "1px solid #eef2f6",
              }}
            >
              <input
                type="checkbox"
                checked={selected.has(String(f.form_id || f.formId || f.id))}
                onChange={(e) => {
                  const id = String(f.form_id || f.formId || f.id);
                  const next = new Set(selected);
                  if (e.target.checked) next.add(id);
                  else next.delete(id);
                  setSelected(next);
                }}
              />
              <div>
                <div style={{ fontWeight: 600 }}>
                  {f.form_name || f.form || `Form #${f.form_id || f.formId || f.id}`}
                </div>
                <div style={{ fontSize: 12, color: "#556" }}>
                  Due: {f.due_date ? new Date(f.due_date).toLocaleDateString() : "—"} •
                  Completion: {typeof f.completion !== "undefined" ? `${f.completion}%` : "—"}
                </div>
              </div>
            </label>
          ))}
        </div>

        <div style={{ display: "flex", gap: 8, marginTop: 14, justifyContent: "flex-end" }}>
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button
            className="btn primary"
            onClick={() => {
              const ids = Array.from(selected);
              if (ids.length === 0) {
                if (!window.confirm("No forms selected — expire ALL overdue forms?")) return;
                // signal expire all by passing null array
                onExpire(null);
              } else {
                onExpire(ids);
              }
            }}
          >
            Expire Selected
          </button>
        </div>
      </div>
    </div>
  );
};

// -------------------- Main LobbieDashboard --------------------
const LobbieDashboard = () => {
  const { searchQuery } = useSearch();
  const navigate = useNavigate();
  const location = useLocation();
  const { startExport } = useExport(); // added

  // -------------------- State --------------------
  const [selectedTab, setSelectedTab] = useState("Current");
  const [patientFilter, setPatientFilter] = useState(searchQuery || "");
  const [formTemplateFilter, setFormTemplateFilter] = useState("All");
  const [practitionerFilter, setPractitionerFilter] = useState("All Practitioners");
  const [statusFilter, setStatusFilter] = useState("All");
  const [dueFilter, setDueFilter] = useState("All");

  const [isCsvModalOpen, setCsvModalOpen] = useState(false);
  const [formsData, setFormsData] = useState([]);
  const [allForms, setAllForms] = useState([]);
  const [isAssignModalOpen, setAssignModalOpen] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [expandedPatients, setExpandedPatients] = useState([]);
  const [selectedPatients, setSelectedPatients] = useState([]);

  //  Pagination controls
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10); // default 

  //  Print modal state
  const [printOpen, setPrintOpen] = useState(false);            //  added
  const [printTarget, setPrintTarget] = useState(null);         //  added

  // Practitioner modal state
  const [practModal, setPractModal] = useState({ open: false, patientId: null });

  // Expire forms modal
  const [expireModal, setExpireModal] = useState({ open: false, patientId: null, forms: [] });

  // QR modal
  const [qrModal, setQrModal] = useState({ open: false, url: "" });

  // Resend modal
  const [resendModal, setResendModal] = useState({ open: false, patientId: null });

  // Patient Overlay state (view-only)
  const [patientOverlayOpen, setPatientOverlayOpen] = useState(false);
  const [overlayPatient, setOverlayPatient] = useState(null);
  const [overlayForms, setOverlayForms] = useState([]);

  // Change Location modal state
  const [changeLocModal, setChangeLocModal] = useState({ open: false, patientId: null, currentLocationId: null });

  // Page-size options for ThemedSelect (kept for clarity)
  const pageSizeOptions = [5, 10, 20, 50, 100, 200].map((n) => ({ value: n, label: String(n) }));

  // -------------------- Sync global search --------------------
  useEffect(() => {
    setPatientFilter(searchQuery || "");
  }, [searchQuery]);

  // -------------------- Helpers --------------------
  const openCsvModal = () => setCsvModalOpen(true);
  const closeCsvModal = () => setCsvModalOpen(false);

  const handleSendForms = () => navigate("send-forms");

  const normalizeCompletion = (val) =>
    typeof val !== "number" || isNaN(val)
      ? 0
      : Math.min(Math.max(val, 0), 100);

  // -------------------- normalizeRow: updated to accept multiple backend keys for location --------------------
  const normalizeRow = (r = {}) => ({
    patientId: r.patientId ?? r.patient_id ?? null,
    patient: r.patient ?? r.patientName ?? r.patient_name ?? r.patient,
    formId: r.formId ?? r.form_id ?? r.id ?? null,
    form: r.form ?? r.formName ?? r.form_name ?? r.title ?? null,
    status:
      r.status ??
      r.form_status ??
      r.patient_status ??
      r.patientStatus ??
      (r.patient && r.patient.status) ??
      "Active",
    dueDate: r.dueDate ?? r.due_date ?? null,
    emailSent: r.emailSent ?? r.email_sent ?? null,
    smsSent: r.smsSent ?? r.sms_sent ?? null,
    created: r.created ?? r.form_created ?? r.created_at ?? null,
    // accept several possible server names:
    location:
      r.location ??
      r.branch ??
      r.site ??
      r.clinic ??
      r.location_name ??
      r.locationLabel ??
      null,
    completion: normalizeCompletion(r.completion),
  });

  const toTime = (d) => {
    if (!d) return 0;
    const dt = typeof d === "string" ? new Date(d) : new Date(String(d));
    const t = dt.getTime();
    return Number.isFinite(t) ? t : 0;
  };

  const recencyScore = (f) =>
    Math.max(toTime(f.emailSent), toTime(f.smsSent), toTime(f.dueDate), toTime(f.created));

  // -------------------- Normalize server links -> frontend origin --------------------
  const FRONTEND_ORIGIN =
    (typeof process !== "undefined" && process && process.env && process.env.REACT_APP_FRONTEND_URL)
      || window.location.origin;

  const normalizeServerLink = (link) => {
    if (!link) return link;

    try {
      const url = new URL(link, FRONTEND_ORIGIN);
      const path = url.pathname || "";

      if (
        path.startsWith("/form-editor") ||
        path.startsWith("/fill-form") ||
        path.startsWith("/forms") ||
        path.startsWith("/patient") ||
        path.startsWith("/app")
      ) {
        return `${FRONTEND_ORIGIN}${path}${url.search || ""}${url.hash || ""}`;
      }

      if (path.startsWith("/api/fill-form") || path.startsWith("/api/patients")) {
        return `${FRONTEND_ORIGIN}${path}${url.search || ""}${url.hash || ""}`;
      }

      return url.href;
    } catch (e) {
      if (typeof link === "string" && link.startsWith("/")) return `${FRONTEND_ORIGIN}${link}`;
      return link;
    }
  };

  // -------------------- Refresh Data --------------------
  const handleRefresh = useCallback(async () => {
    try {
      const resp = await fetchLobbyDashboard();
      let data = Array.isArray(resp) ? resp : [];

      // DEBUG helper (uncomment if you need to inspect)
      // console.debug("fetchLobbyDashboard ->", data);

      if (data.length && data[0].forms && Array.isArray(data[0].forms)) {
        const flat = [];
        for (const p of data) {
          const pid = p.patientId ?? p.patient_id ?? null;
          const pname = p.patient ?? p.patientName ?? p.patient_name ?? p.patient;
          const patientLevelStatus = p.status ?? p.patient_status ?? p.patientStatus ?? "Active";

          if (Array.isArray(p.forms) && p.forms.length) {
            for (const f of p.forms) {
              flat.push(
                normalizeRow({
                  patientId: pid,
                  patient: pname,
                  formId: f.formId ?? f.form_id ?? f.id,
                  form: f.form ?? f.formName ?? f.form_name ?? f.title,
                  status: f.status ?? patientLevelStatus,
                  dueDate: f.dueDate ?? f.due_date ?? null,
                  emailSent: f.emailSent ?? f.email_sent ?? null,
                  smsSent: f.smsSent ?? f.sms_sent ?? null,
                  created: f.created ?? null,
                  location: f.location ?? f.branch ?? f.site ?? f.clinic ?? f.location_name ?? null,
                  completion: normalizeCompletion(f.completion),
                })
              );
            }
          } else {
            flat.push(
              normalizeRow({
                patientId: pid,
                patient: pname,
                status: patientLevelStatus,
                created: p.createdOn ?? p.created_on ?? null,
                location: p.location ?? p.branch ?? p.site ?? p.clinic ?? null,
              })
            );
          }
        }
        setFormsData(flat);
      } else {
        setFormsData(data.map((r) => normalizeRow(r)));
      }
    } catch (err) {
      console.error("fetchLobbyDashboard failed", err);
      setFormsData([]);
    }
  }, []);

  // -------------------- Reset Filters --------------------
  const resetFilters = () => {
    setPatientFilter("");
    setFormTemplateFilter("All");
    setPractitionerFilter("All Practitioners");
    setStatusFilter("All");
    setDueFilter("All");
    setSelectedTab("Current");
  };

  // -------------------- Assign, Archive, Unarchive --------------------
  const handleAssignForms = async (patientId, formIds) => {
    try {
      await assignFormsToPatient(patientId, formIds, {
        status: "Active",
        dueDate: new Date().toISOString().split("T")[0],
        location: "GIA HR",
      });
      alert("Forms assigned successfully!");
      setAssignModalOpen(false);
      handleRefresh();
    } catch (err) {
      console.error("Assign forms failed", err);
      alert("Failed to assign forms.");
    }
  };

  const handleArchiveSelected = async () => {
    if (!selectedPatients.length) return alert("No patients selected");
    try {
      await archivePatients(selectedPatients);
      alert("Patients archived");
      setFormsData((prev) =>
        prev.map((p) =>
          selectedPatients.includes(p.patientId)
            ? { ...p, status: "Archived" }
            : p
        )
      );
      setSelectedPatients([]);
    } catch (err) {
      console.error("Archive failed", err);
      alert("Failed to archive patients");
    }
  };

  const handleUnarchiveSelected = async () => {
    if (!selectedPatients.length) return alert("No patients selected");
    try {
      await unarchivePatients(selectedPatients);
      alert("Patients unarchived");
      setFormsData((prev) =>
        prev.map((p) =>
          selectedPatients.includes(p.patientId)
            ? { ...p, status: "Active" }
            : p
        )
      );
      setSelectedPatients([]);
    } catch (err) {
      console.error("Unarchive failed", err);
      alert("Failed to unarchive patients");
    }
  };

  // -------------------- NEW: handleLocationSaved --------------------
  // Optimistic update (flat formsData array) + authoritative refresh
  const handleLocationSaved = (payload) => {
    try {
      // close modal immediately (safeguard)
      setChangeLocModal({ open: false, patientId: null, currentLocationId: null });

      // payload shapes we might receive:
      // { patient: { id, location, location_id, ... } }
      // or { patient_id, location, location_id }
      // or server might return updated patient at top-level
      const patientObj = (payload && payload.patient) ? payload.patient : (payload || {});
      const pid = patientObj?.id ?? patientObj?.patient_id ?? patientObj?.patientId ?? null;
      const newLocationName = patientObj?.location ?? patientObj?.location_name ?? patientObj?.locationLabel ?? null;
      const newLocationId = patientObj?.location_id ?? patientObj?.locationId ?? null;

      if (!pid) {
        // fallback: refresh authoritative data
        handleRefresh();
        return;
      }

      // update every flat row that matches this patient id
      setFormsData((prev) =>
        (prev || []).map((row) => {
          if (String(row.patientId ?? row.patient_id ?? "") !== String(pid)) return row;
          return {
            ...row,
            location: newLocationName ?? row.location,
            // keep other possible id fields too
            location_id: newLocationId ?? row.location_id ?? row.locationId ?? row.location_id,
          };
        })
      );

      // refresh from server shortly after so canonical server state replaces any stale fields
      setTimeout(() => handleRefresh(), 250);
    } catch (err) {
      console.error("handleLocationSaved failed", err);
      handleRefresh();
    }
  };

  // -------------------- Lifecycle --------------------
  useEffect(() => {
    handleRefresh();
    (async () => {
      try {
        const resp = await fetchForms();
        const normalized = (resp || []).map((f) => ({
          id: f.id,
          title: f.title || "Untitled Form",
        }));
        setAllForms(normalized);
      } catch (err) {
        console.error("fetchForms failed", err);
      }
    })();

    const onFocus = () => handleRefresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [handleRefresh]);

  useEffect(() => {
    if (location.state?.fromDashboard) {
      handleRefresh();
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.state, location.pathname, handleRefresh, navigate]);

  // -------------------- Helpers --------------------
  const formatDate = (dateStr) => {
    if (!dateStr) return "—";
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return "—";
      return d.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    } catch {
      return "—";
    }
  };

  const toggleExpand = (pid) => {
    setExpandedPatients((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  };

  const togglePatientSelection = (pid) => {
    setSelectedPatients((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  };

  const toGroups = (list) =>
    list.reduce((acc, form) => {
      if (!form.patientId) return acc;
      if (!acc[form.patientId]) {
        acc[form.patientId] = {
          patientId: form.patientId,
          patient: form.patient,
          status: form.status ?? null,
          forms: [],
        };
      }
      acc[form.patientId].forms.push(form);
      return acc;
    }, {});

  const applyFilters = (list) => {
    const grouped = toGroups(list);
    const arr = Object.values(grouped);
    for (const p of arr) p.forms.sort((a, b) => recencyScore(b) - recencyScore(a));

    return arr.filter((patient) => {
      const patientName = patient?.patient || "";
      const matchesPatient =
        !patientFilter ||
        patientName.toLowerCase().includes(patientFilter.toLowerCase());
      const matchesTemplate =
        formTemplateFilter === "All" ||
        patient.forms.some((f) =>
          (f.form || "").toLowerCase().includes(formTemplateFilter.toLowerCase())
        );
      const matchesPractitioner =
        practitionerFilter === "All Practitioners" ||
        patient.forms.some((f) => f.location === practitionerFilter);
      const matchesStatus =
        statusFilter === "All" ||
        patient.forms.some((f) =>
          (f.status || "").toLowerCase().includes(statusFilter.toLowerCase())
        );
      return matchesPatient && matchesTemplate && matchesPractitioner && matchesStatus;
    });
  };

  const getTabData = () => {
    let filtered =
      selectedTab === "Archived"
        ? formsData.filter((f) => f.status === "Archived")
        : selectedTab === "Inactive"
        ? formsData.filter((f) => f.status === "Inactive")
        : formsData.filter((f) => f.status === "Active");
    return applyFilters(filtered);
  };

  // Pagination logic
  const filteredData = getTabData();
  const totalPages = Math.ceil(filteredData.length / rowsPerPage);
  const currentData = filteredData.slice(
    (currentPage - 1) * rowsPerPage,
    currentPage * rowsPerPage
  );

  // Page size change
  const handleRowsChangeSelect = (opt) => {
    const val = Number(opt?.value ?? rowsPerPage);
    setRowsPerPage(val);
    setCurrentPage(1);
  };

  // open print modal from table
  const onOpenPrint = ({ patientId, patientName }) => {
    setPrintTarget({ patientId, patientName });
    setPrintOpen(true);
  };

  // handle print choice (staff | patient)
  const handlePrintChoice = async (view) => {
    setPrintOpen(false);
    if (!printTarget) return;
    try {
      await startExport({
        patientId: printTarget.patientId,
        view, // 'staff' | 'patient'
        label: `Forms for ${printTarget.patientName}`,
      });
      alert("Preparing forms… Check the File download button at the top when it lights up.");
    } catch (e) {
      alert("Failed to start export.");
    }
  };

  // -------------------- Practitioner modal handlers --------------------
  const openUpdatePractitioners = (patientId) => {
    setPractModal({ open: true, patientId });
  };

  const closeUpdatePractitioners = () => {
    setPractModal({ open: false, patientId: null });
  };

  const onPractSaved = () => {
    // refresh data after updating practitioners
    handleRefresh();
  };

  // -------------------- Expire / Delete Forms handlers --------------------
  const openExpireForms = async (patientId) => {
    try {
      const res = await fetch(`/api/patients/${patientId}/forms/overdue`);
      if (!res.ok) {
        const txt = await res.text();
        console.error("openExpireForms failed", res.status, txt);
        alert("Failed to load overdue forms.");
        return;
      }
      const data = await res.json();
      setExpireModal({ open: true, patientId, forms: data || [] });
    } catch (err) {
      console.error("openExpireForms error", err);
      alert("Failed to load overdue forms (network).");
    }
  };

  const closeExpireForms = () => setExpireModal({ open: false, patientId: null, forms: [] });

  const expireForms = async (formIdsOrNull) => {
    try {
      const pid = expireModal.patientId;
      const payload = { formIds: formIdsOrNull };
      const res = await fetch(`/api/patients/${pid}/forms/expire`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const txt = await res.text();
        console.error("expireForms failed", res.status, txt);
        alert("Failed to expire forms.");
        return;
      }
      const result = await res.json();
      alert(result.message || "Expired forms successfully");
      closeExpireForms();
      handleRefresh();
    } catch (err) {
      console.error("expireForms error", err);
      alert("Failed to expire forms (network).");
    }
  };

  // -------------------- Generate link / QR / Patient link (wired to apiPatient helpers) --------------------
  const openGenerateLink = async (patientId) => {
    try {
      const resp = await generateLink(patientId, {});
      if (resp.link) {
        const normalized = normalizeServerLink(resp.link);
        setQrModal({ open: true, url: normalized });
      } else {
        alert("No link returned from server.");
      }
    } catch (err) {
      console.error("generate link failed", err);
      alert("Failed to generate link.");
    }
  };

  const openQR = async (patientId) => {
    try {
      const resp = await getQr(patientId);
      if (!resp) throw new Error("No response");
      const raw = resp.qr_url || resp.link;
      if (!raw) return alert("No QR returned.");
      const normalized = normalizeServerLink(raw);
      setQrModal({ open: true, url: normalized });
    } catch (err) {
      console.error("openQR error", err);
      alert("Failed to generate QR.");
    }
  };

  const openPatientLink = async (patientId) => {
    try {
      const resp = await getPatientLink(patientId);
      if (resp && resp.link) {
        const normalized = normalizeServerLink(resp.link);
        window.open(normalized, "_blank");
      } else alert("No patient link returned.");
    } catch (err) {
      console.error("openPatientLink error", err);
      alert("Failed to fetch patient link.");
    }
  };

  // -------------------- Re-send Forms (use ResendModal) --------------------
  const openResend = (patientId) => {
    setResendModal({ open: true, patientId });
  };

  const handleResend = async (patientId, { delivery = "patient" } = {}) => {
    try {
      const resp = await resendForms(patientId, { delivery });
      if (resp && resp.message) {
        alert(resp.message || "Re-send attempted");
      } else {
        alert("Re-send attempted");
      }
      handleRefresh();
    } catch (err) {
      console.error("handleResend error", err);
      throw err;
    }
  };

  // -------------------- View Patient --------------------
  const openViewPatient = (patientId) => {
    // Open the local overlay modal (view-only) — no backend calls required.
    try {
      const grouped = toGroups(formsData);
      const p = grouped[patientId] || null;
      const patientObj = p
        ? { id: p.patientId, name: p.patient, created: p.created || (p.forms && p.forms[0] && p.forms[0].created) }
        : { id: patientId, name: `Patient #${patientId}`, created: null };
      setOverlayPatient(patientObj);
      setOverlayForms((p && p.forms) || []);
      setPatientOverlayOpen(true);
    } catch (err) {
      console.error("openViewPatient error", err);
      // fallback: navigate to patient page if something goes wrong
      navigate(`/patients/${patientId}`);
    }
  };

  // -------------------- Other small handlers --------------------
  const changeLocation = (patientId) => {
    // Open ChangeLocation modal with best-effort prefill of current location
    try {
      const grouped = toGroups(formsData);
      const p = grouped[patientId];
      // try common fields: location_id, location
      const currentLocCandidate =
        p && p.forms && p.forms.length
          ? (p.forms[0].location_id ?? p.forms[0].location ?? null)
          : null;
      setChangeLocModal({ open: true, patientId, currentLocationId: currentLocCandidate });
    } catch (err) {
      console.error("changeLocation error", err);
      alert("Failed to open Change Location modal.");
    }
  };

  const toggleNotifications = (patientId) => {
    alert("Toggle notifications (deactivate/restore) - not implemented. PatientId: " + patientId);
  };

  // -------------------- Render --------------------
  return (
    <div className="lobbie-dashboard">
      {/* Header with RIGHT overlay menu (view + actions) */}
      <FormsHeader
        view={selectedTab}
        onChangeView={(v) => { setSelectedTab(v); setCurrentPage(1); }}
        onArchiveSelected={handleArchiveSelected}
        onRestoreSelected={handleUnarchiveSelected}
        onGenerateCsv={openCsvModal}
        onSendForms={handleSendForms}
        selectedCount={selectedPatients.length}
      />

      {isCsvModalOpen && <ExportCsvModal onClose={closeCsvModal} />}

      <FormsFilters
        patientFilter={patientFilter}
        setPatientFilter={setPatientFilter}
        formTemplateFilter={formTemplateFilter}
        setFormTemplateFilter={setFormTemplateFilter}
        practitionerFilter={practitionerFilter}
        setPractitionerFilter={setPractitionerFilter}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        dueFilter={dueFilter}
        setDueFilter={setDueFilter}
        allForms={allForms}
      />

      <FormsTable
        filteredData={currentData}
        selectedPatients={selectedPatients}
        expandedPatients={expandedPatients}
        toggleExpand={toggleExpand}
        togglePatientSelection={togglePatientSelection}
        navigate={navigate}
        setSelectedPatient={setSelectedPatient}
        setAssignModalOpen={setAssignModalOpen}
        formatDate={formatDate}
        onOpenPrint={onOpenPrint}
        onOpenUpdatePractitioners={openUpdatePractitioners}
        onOpenExpireForms={openExpireForms}
        onOpenGenerateLink={openGenerateLink}
        onOpenQR={openQR}
        onOpenPatientLink={openPatientLink}
        onOpenResend={openResend}
        onOpenViewPatient={openViewPatient}
        onChangeLocation={changeLocation}
        onToggleNotifications={toggleNotifications}
      />

      {/* Footer bar with ThemedSelect */}
      <div className="footer-bar">
        <div className="count-badge">
          {filteredData.length} forms
        </div>

        <div className="pager-wrap">
          <div className="show-wrap" style={{ paddingRight: 10 }}>
            <span className="show-label">Show:</span>
            <div style={{ width: 120 }}>
              <ThemedSelect
                size="sm"
                menuPlacement="top"
                value={{ value: rowsPerPage, label: String(rowsPerPage) }}
                onChange={handleRowsChangeSelect}
                options={pageSizeOptions}
              />
            </div>
          </div>

          <div className="pager">
            <button
              className="pager-btn ghost"
              onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
              disabled={currentPage === 1}
              aria-label="Previous page"
            >
              &lt;
            </button>

            {(() => {
              const items = [];
              const max = 7;
              const add = (key, content, active=false, disabled=false) =>
                items.push(
                  <button
                    key={key}
                    className={`pager-btn ${active ? "active" : ""} ${disabled ? "disabled" : ""}`}
                    disabled={disabled}
                    onClick={() => !disabled && !active && setCurrentPage(Number(content))}
                  >
                    {content}
                  </button>
                );

              if (totalPages <= max) {
                for (let i = 1; i <= totalPages; i++) add(i, i, i === currentPage);
              } else {
                const first = 1;
                const last = totalPages;
                const nearStart = [1, 2, 3];
                const middle = [currentPage - 1, currentPage, currentPage + 1].filter(
                  (p) => p > 1 && p < last
                );

                add("p1", first, currentPage === first);
                if (!nearStart.includes(currentPage) && currentPage > 4) add("gap1", "…", false, true);

                const cluster = currentPage <= 4 ? [2,3,4,5]
                              : currentPage >= last - 3 ? [last-4,last-3,last-2,last-1]
                              : middle;

                [...new Set(cluster.filter(p => p>1 && p<last))].forEach((p) =>
                  add(`p${p}`, p, currentPage === p)
                );

                if (currentPage < last - 3) add("gap2", "…", false, true);
                add("plast", last, currentPage === last);
              }

              return items;
            })()}

            <button
              className="pager-btn ghost"
              onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
              disabled={currentPage === totalPages || totalPages === 0}
              aria-label="Next page"
            >
              &gt;
            </button>
          </div>
        </div>

        <button
          className="go-arrow"
          onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
          disabled={currentPage === totalPages || totalPages === 0}
          aria-label="Go next"
          title="Next page"
        >
          ➜
        </button>
      </div>

      {/* Print style modal */}
      <PrintViewModal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        onChoose={handlePrintChoice}
      />

      {isAssignModalOpen && (
        <AssignFormsModal
          patient={selectedPatient}
          forms={allForms}
          onClose={() => setAssignModalOpen(false)}
          onAssign={handleAssignForms}
        />
      )}

      {/* Practitioner modal */}
      <Practioner
        open={practModal.open}
        patientId={practModal.patientId}
        onClose={closeUpdatePractitioners}
        onSaved={onPractSaved}
      />

      {/* Expire forms modal */}
      <ExpireFormsModal
        open={expireModal.open}
        patientId={expireModal.patientId}
        forms={expireModal.forms}
        onClose={closeExpireForms}
        onExpire={expireForms}
      />

      {/* QR / link modal */}
      <QrModal
        open={qrModal.open}
        url={qrModal.url}
        onClose={() => setQrModal({ open: false, url: "" })}
      />

      {/* Resend modal */}
      <ResendModal
        open={resendModal.open}
        patientId={resendModal.patientId}
        onClose={() => setResendModal({ open: false, patientId: null })}
        onResend={handleResend}
      />

      {/* Change Location modal: use handleLocationSaved so UI updates immediately */}
      <ChangeLocation
        open={changeLocModal.open}
        patientId={changeLocModal.patientId}
        currentLocationId={changeLocModal.currentLocationId}
        onClose={() => setChangeLocModal({ open: false, patientId: null, currentLocationId: null })}
        onSaved={handleLocationSaved}
      />

      {/* Patient overlay (view only) */}
      <PatientOverlay
        open={patientOverlayOpen}
        patient={overlayPatient}
        forms={overlayForms}
        onClose={() => setPatientOverlayOpen(false)}
      />

    </div>
  );
};

export default LobbieDashboard;
