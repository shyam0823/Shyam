import React, { useState, useEffect } from "react";
import "./AppointmentManager.css";
import AppointmentCalendar from "./AppointmentCalendar.jsx";
import AppointmentForm from "./AppointmentForm.jsx";
import AppointmentList from "./AppointmentList.jsx";
import PostponeModal from "./PostponeModal.jsx";
import CancelModal from "./CancelModal.jsx";
import {
  addAppointmentApi,
  getAppointmentsApi,
  cancelAppointmentApi,     // delete in backend
  postponeAppointmentApi,   // reschedule in backend
} from "../../api/AppointmentApi.js";

/** Local date → "YYYY-MM-DD" (NO toISOString here) */
const toYMD = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

/** "HH:MM" (24h) for current local time */
const nowHHMM = () => {
  const n = new Date();
  const hh = String(n.getHours()).padStart(2, "0");
  const mm = String(n.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
};

/** Pretty print "YYYY-MM-DD" → "Nov 11, 2025" (timezone-safe) */
const pretty = (ymd) => {
  if (!ymd) return "—";
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) {
    const d = new Date(ymd);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    }
    return ymd;
  }
  const [, y, mm, dd] = m;
  const d = new Date(Number(y), Number(mm) - 1, Number(dd));
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

/**
 * Returns true only if the chosen slot is >= NOW.
 *  - dateYMD: "YYYY-MM-DD"
 *  - timeHHMM: "HH:MM" (24h). If blank/undefined, we'll allow any time on a future date,
 *    but require a non-past time when date === today.
 */
const isTimeSlotBookable = (dateYMD, timeHHMM) => {
  if (!dateYMD) return false;

  const now = new Date();
  const todayYMD = toYMD(now);

  // Future date → always OK (even if no time yet)
  if (dateYMD > todayYMD) return true;

  // Past date → never OK
  if (dateYMD < todayYMD) return false;

  // Today: need time and it must be >= now
  if (!timeHHMM || !/^\d{2}:\d{2}$/.test(timeHHMM)) return false;

  const [H, M] = timeHHMM.split(":").map((n) => parseInt(n, 10));
  if (Number.isNaN(H) || Number.isNaN(M)) return false;

  const slot = new Date(now.getFullYear(), now.getMonth(), now.getDate(), H, M, 0, 0);
  return slot.getTime() >= now.getTime();
};

const AppointmentManager = () => {
  const [appointments, setAppointments] = useState([]);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [showForm, setShowForm] = useState(false);

  // Postpone modal state
  const [showPostpone, setShowPostpone] = useState(false);
  const [postponeTargetId, setPostponeTargetId] = useState(null);
  const [postponePrefill, setPostponePrefill] = useState({
    date: "",
    time: "",
  });

  // Cancel modal state
  const [showCancel, setShowCancel] = useState(false);
  const [cancelTargetId, setCancelTargetId] = useState(null);
  const [cancelTargetName, setCancelTargetName] = useState("");

  // === Single-open dropdown menu control (UI only) ===
  const [openMenuId, setOpenMenuId] = useState(null);
  const toggleMenu = (id) => setOpenMenuId((prev) => (prev === id ? null : id));
  const closeMenu = () => setOpenMenuId(null);

  // Close menu on outside click / ESC
  useEffect(() => {
    const handleClick = () => setOpenMenuId(null);
    const handleKey = (e) => { if (e.key === "Escape") setOpenMenuId(null); };
    window.addEventListener("click", handleClick);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("click", handleClick);
      window.removeEventListener("keydown", handleKey);
    };
  }, []);

  // Lock body scroll while any modal is open (UI polish)
  useEffect(() => {
    const anyModal = showCancel || showPostpone || showForm;
    document.body.style.overflow = anyModal ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [showCancel, showPostpone, showForm]);

  useEffect(() => {
    fetchAppointments();
  }, []);

  // Fetch appointments from backend
  const fetchAppointments = async () => {
    try {
      const data = await getAppointmentsApi();

      console.log("📥 Raw appointments from backend:", data);

      const normalized = (data || []).map((app, i) => {
        // Stable UI-only fallback id (does NOT change DB)
        const fallbackId = [
          "tmp",
          app.id ?? app.AppointmentID ?? app.appointment_id ?? "",
          app.patient_name || app.Patient_name || app.PatientName || app.name || app.patient_fullname || "unknown",
          app.appointment_date || app.appointmentDate || app.Appointment_date || app.AppointmentDate || "",
          app.appointment_time || app.appointmentTime || app.Appointment_time || app.AppointmentTime || "",
          i
        ].join("-");

        return {
          id:
            app.id ??
            app.AppointmentID ??
            app.appointment_id ??
            fallbackId,

          appointment_date:
            app.appointment_date ||
            app.appointmentDate ||
            app.Appointment_date ||
            app.AppointmentDate ||
            "",

          appointmen_time:
            app.appointment_time ||
            app.appointmentTime ||
            app.Appointment_time ||
            app.AppointmentTime ||
            "",

          status: app.status || app.Status || "confirmed",
          purpose: app.purpose || "Regular appointment",

          PatientName:
            app.patient_name ||
            app.Patient_name ||
            app.PatientName ||
            app.name ||
            app.patient_fullname ||
            "Unknown",

          PhoneNumber:
            app.phone_number ||
            app.Phone_number ||
            app.PhoneNumber ||
            app.Phone_Nmuber ||
            "",
        };
      });

      console.log("🆔 IDs:", normalized.map(a => a.id));
      console.log("✅ Normalized appointments:", normalized);
      setAppointments(normalized);
    } catch (error) {
      console.error("❌ Failed to fetch appointments:", error);
    }
  };

  // Guard: can we book on the currently selected day?
  const todayYMD = toYMD(new Date());
  const selectedDateStr = toYMD(selectedDate);
  const canBookOnSelectedDate = selectedDateStr >= todayYMD;

  // Add new appointment (with validation against past)
  const addAppointment = async (appointment) => {
    try {
      const dateYMD =
        appointment?.appointment_date ||
        appointment?.AppointmentDate ||
        selectedDateStr;

      let timeHHMM =
        appointment?.appointment_time ||
        appointment?.AppointmentTime ||
        appointment?.time ||
        "";

      // Normalize "HH:MM:SS" → "HH:MM"
      if (timeHHMM.length === 8 && timeHHMM.includes(":")) {
        timeHHMM = timeHHMM.slice(0, 5);
      }

      if (!isTimeSlotBookable(dateYMD, timeHHMM)) {
        alert("You can only book an appointment for now or a future time.");
        return;
      }

      await addAppointmentApi({
        ...appointment,
        appointment_date: dateYMD,
        appointment_time: timeHHMM,
      });
      await fetchAppointments();
      setShowForm(false);
    } catch (error) {
      console.error("❌ Failed to save appointment:", error);
      alert("Error saving appointment. Please try again.");
    }
  };

  // Open cancel modal
  const openCancel = (id) => {
    closeMenu(); // close menu before modal
    const target = appointments.find((a) => a.id === id);
    setCancelTargetId(id);
    setCancelTargetName(target?.patient_name || target?.patientName || "");
    setShowCancel(true);
  };

  // Confirm cancel (DELETE in backend)
  const confirmCancel = async () => {
    try {
      if (!cancelTargetId) return;
      const numericId = Number(cancelTargetId);
      if (Number.isNaN(numericId)) {
        console.error("❌ Invalid cancel ID:", cancelTargetId);
        alert("Cannot cancel unsaved appointment (invalid ID).");
        return;
      }
      console.log("🗑️ Cancelling appointment ID:", numericId);
      await cancelAppointmentApi(numericId);
      setAppointments((prev) => prev.filter((app) => app.id !== cancelTargetId));
      setShowCancel(false);
    } catch (error) {
      console.error("❌ Failed to cancel appointment:", error);
      alert("Failed to cancel appointment.");
    }
  };

  // Local-only update placeholder (e.g., Start Visit)
  const updateAppointment = async (id, updatedAppointment) => {
    setAppointments((prev) =>
      prev.map((app) => (app.id === id ? { ...app, ...updatedAppointment } : app))
    );
  };

  // Open postpone modal with prefilled values
  const openPostpone = (id) => {
    closeMenu(); // close menu before modal
    const cur = appointments.find((a) => a.id === id);
    const currentDate =
      cur?.appointment_date || cur?.AppointmentDate || toYMD(new Date());
    const rawTime =
      cur?.appointment_time || cur?.AppointmentTime || "09:00:00";
    const currentTime = rawTime.length === 8 ? rawTime.slice(0, 5) : rawTime;

    setPostponeTargetId(id);
    setPostponePrefill({ date: currentDate, time: currentTime });
    setShowPostpone(true);
  };

  // Submit postpone to backend (with validation)
  const submitPostpone = async ({ appointment_date, appointment_time, reason }) => {
    try {
      if (!postponeTargetId) return;
      const numericId = Number(postponeTargetId);
      if (Number.isNaN(numericId)) {
        console.error("❌ Invalid postpone ID:", postponeTargetId);
        alert("Cannot reschedule unsaved appointment (invalid ID).");
        return;
      }

      // normalize time to HH:MM
      let timeHHMM = appointment_time || "";
      if (timeHHMM.length === 8 && timeHHMM.includes(":")) {
        timeHHMM = timeHHMM.slice(0, 5);
      }

      if (!isTimeSlotBookable(appointment_date, timeHHMM)) {
        alert("You can only reschedule to now or a future time.");
        return;
      }

      console.log("📅 Postponing appointment ID:", numericId);
      await postponeAppointmentApi(numericId, {
        appointment_date,             // "YYYY-MM-DD"
        appointment_time: timeHHMM,   // "HH:MM"
        reason: reason || "",
      });
      setShowPostpone(false);
      setPostponeTargetId(null);
      await fetchAppointments();
    } catch (error) {
      console.error("❌ Failed to postpone appointment:", error);
      alert("Failed to reschedule. Please check the date/time format and try again.");
    }
  };

  // Filter by local date string (NO new Date on backend date)
  const getAppointmentsForDate = (date) => {
    const dateString = toYMD(date);
    return appointments.filter(
      (app) => (app.appointment_date || app.AppointmentDate) === dateString
    );
  };

  const getTotalAppointments = () => appointments.length;
  const getUrgentCases = () =>
    appointments.filter((app) => String(app.status).toLowerCase() === "urgent").length;
  const getTodaysAppointments = () => getAppointmentsForDate(selectedDate).length;

  // open the form only if selected date is not in the past
  const handleOpenNew = () => {
    if (!canBookOnSelectedDate) {
      alert("You cannot schedule appointments in the past.");
      return;
    }
    setShowForm(true);
  };

  return (
    <div className="appointment-manager">
      <div className="header">
        <h1>GIA Homecare</h1>
        <p>Doctor Appointment Management System</p>
        <button
          className="new-appointment-btn"
          onClick={handleOpenNew}
          disabled={!canBookOnSelectedDate}
          title={!canBookOnSelectedDate ? "Past dates cannot be booked" : "Create a new appointment"}
          style={!canBookOnSelectedDate ? { opacity: 0.6, cursor: "not-allowed" } : undefined}
        >
          + New Appointment
        </button>
      </div>

      {/* Stats */}
      <div className="stats-grid">
        <div className="stat-card">
          <h3>Today's Appointments</h3>
          <div className="stat-number">{getTodaysAppointments()}</div>
          <p>{getTodaysAppointments()} pending confirmations</p>
        </div>
        <div className="stat-card">
          <h3>Total Patients</h3>
          <div className="stat-number">{getTotalAppointments()}</div>
          <p>Active patient records</p>
        </div>
        <div className="stat-card">
          <h3>Average Wait Time</h3>
          <div className="stat-number">8 min</div>
          <p>Below target of 15 min</p>
        </div>
        <div className="stat-card">
          <h3>Urgent Cases</h3>
          <div className="stat-number">{getUrgentCases()}</div>
          <p>Require immediate attention</p>
        </div>
      </div>

      {/* Calendar + Appointments */}
      <div className="main-content">
        <div className="calendar-section">
          <AppointmentCalendar
            appointments={appointments}
            selectedDate={selectedDate}
            onDateSelect={setSelectedDate}
          />
        </div>

        <div className="appointments-section">
          <h3>
            Appointments for {pretty(selectedDateStr)}
            <span className="appointment-count">
              {getAppointmentsForDate(selectedDate).length} appointments
            </span>
          </h3>
          <AppointmentList
            appointments={getAppointmentsForDate(selectedDate)}
            onDelete={openCancel}            // opens cancel modal
            onUpdate={updateAppointment}
            onPostpone={openPostpone}        // opens modal → PUT postpone
            onAdd={handleOpenNew}            // guarded: disables past booking
            openMenuId={openMenuId}          // single-open control (UI)
            onToggleMenu={toggleMenu}
            onCloseMenu={closeMenu}
          />
        </div>
      </div>

      {/* Appointment Form */}
      {showForm && (
        <AppointmentForm
          onSubmit={addAppointment}
          onClose={() => setShowForm(false)}
          selectedDate={selectedDate}
          /** Hints for form (safe if the component ignores them) */
          minDate={todayYMD}
          minTime={selectedDateStr === todayYMD ? nowHHMM() : "00:00"}
          disallowPast
        />
      )}

      {/* Postpone Modal */}
      <PostponeModal
        show={showPostpone}
        onClose={() => setShowPostpone(false)}
        onSubmit={submitPostpone}
        currentDate={postponePrefill.date}
        currentTime={postponePrefill.time}
        /** Hints for modal (safe if ignored) */
        minDate={todayYMD}
        minTime={postponePrefill.date === todayYMD ? nowHHMM() : "00:00"}
      />

      {/* Cancel Modal */}
      <CancelModal
        show={showCancel}
        onClose={() => setShowCancel(false)}
        onConfirm={confirmCancel}
        patient_name={cancelTargetName}
      />
    </div>
  );
};

export default AppointmentManager;
