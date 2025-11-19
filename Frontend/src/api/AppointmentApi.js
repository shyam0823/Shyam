// src/api/appointments.js
import { api } from "./api"; // uses API_BASE + auth interceptor from src/api/api.js

/* -------------------- Normalizers -------------------- */
function normalizeDate(input) {
  if (!input) return input;
  const s = String(input).trim();
  const md = s.match(/^(\d{2})-(\d{2})-(\d{4})$/); // DD-MM-YYYY -> YYYY-MM-DD
  if (md) return `${md[3]}-${md[2]}-${md[1]}`;
  return s;
}

function normalizeTime(input) {
  if (!input) return input;
  const s = String(input).trim();
  const ampm = s.match(/^(\d{1,2}):(\d{2})\s*([APap][Mm])$/);
  if (ampm) {
    let [, hh, mm, ap] = ampm;
    let H = parseInt(hh, 10);
    const pm = ap.toLowerCase() === "pm";
    if (pm && H < 12) H += 12;
    if (!pm && H === 12) H = 0;
    return `${String(H).padStart(2, "0")}:${mm}`;
  }
  const h24 = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (h24) return `${String(h24[1]).padStart(2, "0")}:${h24[2]}`;
  return s;
}

/* ============================================================
    1. ADD NEW APPOINTMENT (Customer)
   ============================================================ */
export async function addAppointmentApi(appointmentData) {
  const date = normalizeDate(appointmentData.appointment_date || appointmentData.date);
  const time = normalizeTime(appointmentData.appointment_time || appointmentData.time);

  const payload = {
    patient_name: appointmentData.name || appointmentData.patient_name || appointmentData.full_name || "",
    patient_email: (appointmentData.email || appointmentData.patient_email || "").toLowerCase(),
    phone_number: appointmentData.phone || appointmentData.phone_number || "",
    appointment_date: date,
    appointment_time: time,
    specialist: appointmentData.specialist || appointmentData.doctor || "",
  };

  // Use backend route that exists: /book_appointment (Appointment_bp) OR /customer/appointment if you have that
  // Primary: prefer /book_appointment (your Appointment blueprint uses that)
  const res = await api.post("/book_appointment", payload, { timeout: 10000 });
  return res.data;
}

/* ============================================================
    2. GET APPOINTMENTS (supports upcoming filter)
   ============================================================ */
export async function getAppointmentsApi(params = {}, signal) {
  // Backend endpoint that returned valid results on your machine: /appointment
  const res = await api.get("/appointment", {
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
  const res = await api.delete(`/appointment/${appointment_id}`, { timeout: 10000 });
  return res.data;
}

/* ============================================================
    4. POSTPONE (RESCHEDULE) APPOINTMENT
   ============================================================ */
export async function postponeAppointmentApi(id, payload) {
  const date = normalizeDate(payload?.appointment_date || payload?.date);
  const time = normalizeTime(payload?.appointment_time || payload?.time);

  const body = { appointment_date: date, appointment_time: time, reason: payload?.reason || "" };
  const res = await api.put(`/appointment/${id}/postpone`, body, { timeout: 10000 });
  return res.data;
}

/* ============================================================
    5. Assigned forms helpers
   ============================================================ */
export async function fetchAssignedFormsApi(customerId) {
  const res = await api.get(`/customer/forms/${customerId}`, { timeout: 10000 });
  return res.data;
}

export async function submitAssignedFormApi(customerId, formId, answers) {
  const payload = { customer_id: customerId, form_id: formId, answers };
  const res = await api.post("/customer/forms/submit", payload, { timeout: 10000 });
  return res.data;
}
