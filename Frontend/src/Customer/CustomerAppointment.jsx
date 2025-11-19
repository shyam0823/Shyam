import React, { useMemo, useState } from "react";
import axios from "axios";
import "./CustomerAppointment.css";

const API_BASE = import.meta.env.VITE_API_URL?.trim() || "http://127.0.0.1:5000";

const getToken = () =>
  localStorage.getItem("token") || localStorage.getItem("access_token") || "";

const getUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user") || "{}");
  } catch {
    return {};
  }
};

export default function CustomerAppointment({ customerId }) {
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
    setTimeout(() => setToast({ show: false, message: "", type: "" }), 3500);
  };

  const validate = ({ name, email, phone, doctor, date, time }) => {
    if (!name || !email || !phone || !doctor || !date || !time) {
      return "Please fill all fields.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Invalid email.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Date must be YYYY-MM-DD.";
    if (!/^\d{2}:\d{2}$/.test(time)) return "Time must be HH:MM.";
    return null;
  };

  const handleBookAppointment = async () => {
    const payload = {
      name: appointment.name,
      email: appointment.email,
      phone: appointment.phone,
      date: appointment.date,
      time: appointment.time,
      doctor: appointment.doctor,

      // backend compatibility
      patient_name: appointment.name,
      patient_email: appointment.email,
      phone_number: appointment.phone,
      appointment_date: appointment.date,
      appointment_time: appointment.time,
      specialist: appointment.doctor,
      customer_id: customerId || undefined,
    };

    const error = validate(payload);
    if (error) return showToast(error, "error");

    setLoading(true);

    try {
      const res = await axios.post(`${API_BASE}/customer/appointment`, payload, {
        headers: {
          "Content-Type": "application/json",
          ...(token && { Authorization: `Bearer ${token}` }),
        },
      });

      if (res.status >= 200 && res.status < 300) {
        showToast("Appointment booked successfully!", "success");
        setAppointment({ ...appointment, doctor: "", date: "", time: "" });
      } else {
        showToast("Unexpected server response.", "error");
      }
    } catch (err) {
      const msg = err?.response?.data?.error || err?.response?.data?.message;
      showToast(msg || "Failed to book appointment.", "error");
    }

    setLoading(false);
  };

  return (
    <div className="appointment-page">
      <div className="appointment-container">
        <h2 className="appointment-title">Book Appointment</h2>

        <div className="appointment-card">
          <form
            className="appointment-form"
            onSubmit={(e) => {
              e.preventDefault();
              handleBookAppointment();
            }}
          >
            <input
              className="name"
              placeholder="Patient Name"
              value={appointment.name}
              onChange={(e) =>
                setAppointment({ ...appointment, name: e.target.value })
              }
            />

            <input
              className="email"
              placeholder="Email"
              value={appointment.email}
              onChange={(e) =>
                setAppointment({ ...appointment, email: e.target.value })
              }
            />

            <input
              className="phone"
              placeholder="Phone Number"
              value={appointment.phone}
              onChange={(e) =>
                setAppointment({ ...appointment, phone: e.target.value })
              }
            />

            <input
              className="specialist"
              placeholder="Specialist"
              value={appointment.doctor}
              onChange={(e) =>
                setAppointment({ ...appointment, doctor: e.target.value })
              }
            />

            <input
              className="date"
              type="date"
              value={appointment.date}
              onChange={(e) =>
                setAppointment({ ...appointment, date: e.target.value })
              }
            />

            <input
              className="time"
              type="time"
              value={appointment.time}
              onChange={(e) =>
                setAppointment({ ...appointment, time: e.target.value })
              }
            />

            <button className="btn-submit" disabled={loading}>
              {loading ? "Booking..." : "Book Appointment"}
            </button>
          </form>
        </div>

        {toast.show && (
          <div className={`toast-message ${toast.type}`}>{toast.message}</div>
        )}
      </div>
    </div>
  );
}
