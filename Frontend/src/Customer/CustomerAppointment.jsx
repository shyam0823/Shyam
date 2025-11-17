// frontend/src/components/CustomerAppointment.jsx
import React, { useMemo, useState } from "react";
import axios from "axios";
import "./CustomerAppointment.css";

/**
 * Customer appointment form (FULL file)
 *
 * - Uses VITE_API_URL (set to https://gia-xosi.onrender.com in Render)
 * - Sends fields expected by your backend: name,email,phone,date,time,doctor (and also includes
 *   the more verbose names for compatibility)
 * - Validates response status before showing success toast
 */

const API_BASE = import.meta.env.VITE_API_URL?.trim() || "https://gia-xosi.onrender.com";

const getToken = () =>
  localStorage.getItem("token") || localStorage.getItem("access_token") || "";

const getUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user") || "{}");
  } catch {
    return {};
  }
};

const CustomerAppointment = ({ customerId }) => {
  const user = useMemo(getUser, []);
  const token = getToken();

  const [appointment, setAppointment] = useState({
    name:
      user?.full_name ||
      [user?.first_name, user?.last_name].filter(Boolean).join(" ") ||
      user?.name ||
      "",
    email: (user?.email || "").toLowerCase(),
    phone: user?.phone || user?.mobile || "",
    doctor: "",
    date: "",
    time: "",
  });

  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState({ show: false, message: "", type: "" });

  const showToast = (message, type = "success") => {
    setToast({ show: true, message, type });
    setTimeout(() => setToast({ show: false, message: "", type: "" }), 3000);
  };

  // Simple client-side validation (date/time in YYYY-MM-DD and HH:MM)
  const validate = ({ name, email, phone, doctor, date, time }) => {
    if (!name || !email || !phone || !doctor || !date || !time) {
      return "Please fill all the fields.";
    }
    // basic email check
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Invalid email.";
    // date format
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Date must be YYYY-MM-DD.";
    // time hh:mm
    if (!/^\d{2}:\d{2}$/.test(time)) return "Time must be HH:MM (24-hour).";
    return null;
  };

  const handleBookAppointment = async () => {
    const payloadFields = {
      // canonical fields your server expects
      name: appointment.name,
      email: appointment.email.toLowerCase(),
      phone: appointment.phone,
      date: appointment.date,
      time: appointment.time,
      doctor: appointment.doctor,
      // include alternate names for compatibility (optional)
      patient_name: appointment.name,
      patient_email: appointment.email.toLowerCase(),
      phone_number: appointment.phone,
      appointment_date: appointment.date,
      appointment_time: appointment.time,
      specialist: appointment.doctor,
    };

    const validationError = validate(payloadFields);
    if (validationError) {
      showToast(validationError, "error");
      return;
    }

    setLoading(true);
    try {
      // Use explicit backend URL (not relative). This avoids calling the frontend host.
      const url = `${API_BASE}/customer/appointment`;
      const headers = {
        "Content-Type": "application/json",
      };
      // send Authorization only if token exists (server currently doesn't require for public booking)
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await axios.post(url, payloadFields, {
        headers,
        timeout: 15000,
      });

      // ensure we got 2xx / 201
      if (res?.status >= 200 && res?.status < 300) {
        // If server returns appointment id, you can keep it (res.data.appointment_id)
        showToast("Appointment booked successfully!", "success");

        // Reset form values (except name/email/phone defaulted)
        setAppointment({
          name: appointment.name,
          email: appointment.email,
          phone: appointment.phone,
          doctor: "",
          date: "",
          time: "",
        });

        // OPTIONAL: if you control the admin app and it shares a websocket or you have a "notify admin" API,
        // call that here so admin UI can refresh instantly. Otherwise admin should poll / refresh.
      } else {
        console.error("Unexpected success response:", res);
        showToast("Unexpected response from server.", "error");
      }
    } catch (err) {
      console.error("Error booking appointment (frontend):", err);
      // Prefer to show server message if available
      const serverMsg = err?.response?.data?.error || err?.response?.data?.message;
      if (serverMsg) showToast("Failed: " + serverMsg, "error");
      else showToast("Failed to book appointment. Check the console/network tab.", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="appointment-page">
      <div className="appointment-container">
        <h2 className="appointment-title">Book Appointment</h2>

        <div className="appointment-card">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleBookAppointment();
            }}
          >
            <input
              placeholder="Patient Name"
              value={appointment.name}
              onChange={(e) => setAppointment({ ...appointment, name: e.target.value })}
            />
            <input
              placeholder="Email"
              type="email"
              value={appointment.email}
              onChange={(e) => setAppointment({ ...appointment, email: e.target.value })}
            />
            <input
              placeholder="Phone Number"
              type="tel"
              value={appointment.phone}
              onChange={(e) => setAppointment({ ...appointment, phone: e.target.value })}
            />
            <input
              placeholder="Specialist"
              value={appointment.doctor}
              onChange={(e) => setAppointment({ ...appointment, doctor: e.target.value })}
            />
            <input
              type="date"
              value={appointment.date}
              onChange={(e) => setAppointment({ ...appointment, date: e.target.value })}
            />
            <input
              type="time"
              value={appointment.time}
              onChange={(e) => setAppointment({ ...appointment, time: e.target.value })}
            />

            <button type="submit" disabled={loading}>
              {loading ? "Booking..." : "Book Appointment"}
            </button>
          </form>
        </div>

        {toast.show && <div className={`toast-message ${toast.type}`}>{toast.message}</div>}
      </div>
    </div>
  );
};

export default CustomerAppointment;
