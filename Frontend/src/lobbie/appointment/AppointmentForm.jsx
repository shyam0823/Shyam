import React, { useState } from "react";

/** Convert JS Date → YYYY-MM-DD (local calendar) */
const toYMD = (d) => {
  if (!d) return "";
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
};

const AppointmentForm = ({ onSubmit, onClose, selectedDate }) => {
  const [formData, setFormData] = useState({
    patient_name: "",
    patient_email: "",
    phone_number: "",
    appointment_date: selectedDate ? toYMD(selectedDate) : "",
    appointment_time: "",
    specialist: "",
  });

  const handleSubmit = (e) => {
    e.preventDefault();

    console.log("🧾 Submitted formData:", formData); // 🧩 debug log

    let {
      patient_name,
      patient_email,
      phone_number,
      appointment_date,
      appointment_time,
      specialist,
    } = formData;

    // validation
    if (
      !patient_name.trim() ||
      !patient_email.trim() ||
      !phone_number.trim() ||
      !appointment_date ||
      !appointment_time ||
      !specialist.trim()
    ) {
      alert("Please fill in all required fields");
      console.log("❌ Missing field(s):", {
        patient_name,
        patient_email,
        phone_number,
        appointment_date,
        appointment_time,
        specialist,
      });
      return;
    }

    // Normalize time to HH:MM:SS
    let normalizedTime = appointment_time.trim();
    if (/^\d{2}:\d{2}$/.test(normalizedTime)) {
      normalizedTime = `${normalizedTime}:00`;
    }

    // Use the raw YYYY-MM-DD string from the date input (no Date/UTC).
  

    const payload = {
      patient_name: patient_name.trim(),
      patient_email: patient_email.trim().toLowerCase(),
      phone_number: phone_number.trim(),
      appointment_date: appointment_date.trim(),
      appointment_time: normalizedTime,
      specialist: specialist.trim(),
    };

    console.log("🚀 Sending payload to backend:", payload);
    onSubmit(payload);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  return (
    <div className="form-overlay">
      <div className="appointment-form">
        <div className="form-header">
          <h3>New Appointment</h3>
          <button className="close-btn" onClick={onClose}>
            &times;
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-row">
            <div className="form-group">
              <label>Patient Name *</label>
              <input
                type="text"
                name="patient_name"
                value={formData.patient_name}
                onChange={handleChange}
                required
              />
            </div>

            <div className="form-group">
              <label>Patient Email *</label>
              <input
                type="email"
                name="patient_email"
                value={formData.patient_email}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Phone Number *</label>
              <input
                type="tel"
                name="phone_number"
                value={formData.phone_number}
                onChange={handleChange}
                required
              />
            </div>

            <div className="form-group">
              <label>Specialist *</label>
              <input
                type="text"
                name="specialist"
                value={formData.specialist}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Date *</label>
              <input
                type="date"
                name="appointment_date"
                value={formData.appointment_date}
                onChange={handleChange}
                required
              />
            </div>

            <div className="form-group">
              <label>Time *</label>
              <input
                type="time"
                name="appointment_time"
                value={formData.appointment_time}
                onChange={handleChange}
                step={60}
                required
              />
            </div>
          </div>

          <div className="form-actions">
            <button type="button" onClick={onClose} className="cancel-btn">
              Cancel
            </button>
            <button type="submit" className="submit-btn">
              Book Appointment
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default AppointmentForm;
