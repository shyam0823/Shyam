// frontend/src/api/appointments.js
import axios from "axios";

const BASE_URL = import.meta.env.VITE_API_URL || "https://gia-xosi.onrender.com";

/* -------------------- Normalizers -------------------- */
function normalizeDate(input) {
  if (!input) return input;
  const s = String(input).trim();
  const md = s.match(/^(\d{2})-(\d{2})-(\d{4})$/); // DD-MM-YYYY → YYYY-MM-DD
  if (md) return `${md[3]}-${md[2]}-${md[1]}`;
  return s;
}

function normalizeTime(input) {
  if (!input) return input;
  const s = String(input).trim();

  // Convert "10:30 PM"
  const ampm = s.match(/^(\d{1,2}):(\d{2})\s*([APap][Mm])$/);
  if (ampm) {
    let [_, hh, mm, ap] = ampm;
    let H = parseInt(hh, 10);
    const pm = ap.toLowerCase() === "pm";
    if (pm && H < 12) H += 12;
    if (!pm && H === 12) H = 0;
    return `${String(H).padStart(2, "0")}:${mm}`;
  }

  // Convert "HH:MM:SS"
  const h24 = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (h24) return `${String(h24[1]).padStart(2, "0")}:${h24[2]}`;

  return s;
}

// Automatically send token if present
function authHeaders() {
  const token =
    localStorage.getItem("token") ||
    localStorage.getItem("access_token") ||
    "";
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/* ============================================================
    1. ADD NEW APPOINTMENT (Customer)
   ============================================================ */
export async function addAppointmentApi(appointmentData) {
  const date = normalizeDate(
    appointmentData.appointment_date || appointmentData.date
  );
  const time = normalizeTime(
    appointmentData.appointment_time || appointmentData.time
  );

  const payload = {
    patient_name:
      appointmentData.name ||
      appointmentData.patient_name ||
      appointmentData.full_name ||
      "",
    patient_email: (appointmentData.email || appointmentData.patient_email || "").toLowerCase(),
    phone_number: appointmentData.phone || appointmentData.phone_number || "",
    appointment_date: date,
    appointment_time: time,
    specialist: appointmentData.specialist || appointmentData.doctor || "",
  };

  const url = `${BASE_URL}/customer/appointment`;

  const res = await axios.post(url, payload, {
    headers: { "Content-Type": "application/json", ...authHeaders() },
    timeout: 10000,
  });

  return res.data;
}

/* ============================================================
    2. GET ALL APPOINTMENTS
   ============================================================ */
export async function getAppointmentsApi(params = {}, signal) {
  const url = `${BASE_URL}/customer/appointments`;

  const res = await axios.get(url, {
    params,
    signal,
    timeout: 10000,
  });

  return res.data;
}

/* ============================================================
    3. DELETE (CANCEL) APPOINTMENT
   ============================================================ */
export async function cancelAppointmentApi(appointment_id) {
  const url = `${BASE_URL}/customer/appointment/${appointment_id}`;

  const res = await axios.delete(url, {
    timeout: 10000,
  });

  return res.data;
}

/* ============================================================
    4. POSTPONE (RESCHEDULE) APPOINTMENT
   ============================================================ */
export async function postponeAppointmentApi(id, payload) {
  const date = normalizeDate(payload?.appointment_date || payload?.date);
  const time = normalizeTime(payload?.appointment_time || payload?.time);

  const body = {
    appointment_date: date,
    appointment_time: time,
    reason: payload?.reason || "",
  };

  const url = `${BASE_URL}/customer/appointment/${id}/postpone`;

  const res = await axios.put(url, body, {
    timeout: 10000,
  });

  return res.data;
}
