import React, { useState, useEffect } from 'react';
import "./AppointmentCalendar.css";

/** Local date → "YYYY-MM-DD" (no UTC conversion) */
const toYMD = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

/**
 * Use this in your booking modal/time picker:
 *  - returns true only if the selected slot is >= NOW
 *  - dateYMD is "YYYY-MM-DD", hhmm24 is "HH:MM" (24h)
 */
export const isTimeSlotBookable = (dateYMD, hhmm24) => {
  if (!dateYMD || !hhmm24) return false;
  const now = new Date();
  const todayYMD = toYMD(now);

  // future date → any time is valid
  if (dateYMD > todayYMD) return true;

  // past date → never valid
  if (dateYMD < todayYMD) return false;

  // date is today → time must be >= now
  const [H, M] = hhmm24.split(":").map((n) => parseInt(n, 10));
  if (Number.isNaN(H) || Number.isNaN(M)) return false;

  const slot = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    H, M, 0, 0
  );
  return slot.getTime() >= now.getTime();
};

const AppointmentCalendar = ({ appointments, selectedDate, onDateSelect, onBlockedSelect }) => {
  const now = new Date();
  const todayYMD = toYMD(now);

  const [viewYear, setViewYear] = useState(selectedDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(selectedDate.getMonth());

  useEffect(() => {
    setViewYear(selectedDate.getFullYear());
    setViewMonth(selectedDate.getMonth());
  }, [selectedDate]);

  // navigation rules:
  //  - cannot go to months strictly before the current month
  //  - can go to current or future months freely
  const monthKey = (y, m) => y * 12 + m;
  const currentMonthKey = monthKey(now.getFullYear(), now.getMonth());
  const canGoPrev = monthKey(viewYear, viewMonth - 1) >= currentMonthKey;

  const prevMonth = () => {
    if (!canGoPrev) return;
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();

  const days = [];

  // leading blanks
  for (let i = 0; i < firstDayOfMonth; i++) {
    days.push(<div key={`empty-${i}`} className="calendar-day empty"></div>);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(viewYear, viewMonth, day);
    const dateYMD = toYMD(date);

    const dayAppointments = appointments.filter(
      (app) =>
        (app.appointment_date || app.AppointmentDate || app.appointmentDate) === dateYMD
    );

    const isSelected = selectedDate.toDateString() === date.toDateString();
    const isToday = now.toDateString() === date.toDateString();

    const hasAppointments = dayAppointments.length > 0;
    const isPast = dateYMD < todayYMD;          // strictly before today
    const isBookable = !isPast;                 // we only allow today or future

    // Build classes:
    // - has-appointments: shows a badge
    // - past-has-appointments: past day with appts (for red styling)
    const classes = [
      "calendar-day",
      isSelected ? "selected" : "",
      isToday ? "today" : "",
      hasAppointments ? "has-appointments" : "",
      isPast && hasAppointments ? "past-has-appointments" : "",
      !isBookable ? "disabled" : ""
    ].filter(Boolean).join(" ");

    // Disable clicking for past days entirely
    const commonProps = {
      key: day,
      className: classes,
      role: isBookable ? "button" : undefined,
      tabIndex: isBookable ? 0 : -1,
      'aria-disabled': !isBookable,
      title: isBookable ? 'Select date' : 'Past dates cannot be booked',
      onKeyDown: isBookable
        ? (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onDateSelect(date);
            }
          }
        : undefined,
      onClick: isBookable ? () => onDateSelect(date) : (onBlockedSelect ? () => onBlockedSelect(date) : undefined),
      style: !isBookable ? { cursor: 'not-allowed', opacity: 0.55, pointerEvents: 'none' } : undefined
    };

    days.push(
      <div {...commonProps}>
        <span className="day-number">{day}</span>
        {hasAppointments && (
          <span
            className="appointment-indicator"
            // Fallback inline color (in case CSS isn't updated): red for past with appts, green otherwise
            style={isPast ? { background: '#ef4444', color: '#fff' } : undefined}
          >
            {dayAppointments.length}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="calendar-container">
      <div className="calendar-selector">
        <button
          className="selector-btn"
          onClick={prevMonth}
          disabled={!canGoPrev}
          aria-disabled={!canGoPrev}
          style={!canGoPrev ? { opacity: 0.4, cursor: 'not-allowed' } : undefined}
        >
          &lt;
        </button>
        <span className="selector-label">
          {new Date(viewYear, viewMonth).toLocaleDateString('en-US', {
            month: 'long',
            year: 'numeric'
          })}
        </span>
        <button
          className="selector-btn"
          onClick={nextMonth}
        >
          &gt;
        </button>
      </div>

      <div className="calendar-weekdays">
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(d => (
          <div key={d} className="weekday">{d}</div>
        ))}
      </div>

      <div className="calendar-days">{days}</div>
    </div>
  );
};

export default AppointmentCalendar;
