// Sidebar.jsx
import React from "react";
import { NavLink } from "react-router-dom";
import "./SideBar.css";

import {
  FiHome,
  FiBarChart2,
  FiFileText,
  FiCalendar,
  FiUser,
  FiSmile,
  FiSettings,
} from "react-icons/fi";

/* Sidebar links (icons from react-icons) */
const links = [
  { icon: <FiBarChart2 />, route: "/dash/dashboard", label: "Analytics" },
  { icon: <FiFileText />, route: "/dash/forms", label: "Patients" },
  { icon: <FiCalendar />, route: "/dash/appointments", label: "Appointments" },
  { icon: <FiUser />, route: "/dash/signature", label: "Signature" },
  { icon: <FiSmile />, route: "/feedback", label: "Feedback" },
  { icon: <FiSettings />, route: "/dash/settings", label: "Settings" },
];

export default function Sidebar() {
  return (
    <aside className="sidebar" role="navigation" aria-label="Main sidebar">
      {/* Logo / Home — `end` ensures exact-match only */}
      <NavLink
        to="/dash"
        end
        className={({ isActive }) =>
          `sidebar-logo ${isActive ? "logo-active" : ""}`
        }
        title="GIA"
      >
        <div className="logo-icon" aria-hidden>
          <FiHome />
        </div>
        <div className="logo-text">GIA</div>
      </NavLink>

      <div className="sidebar-heading">Main</div>

      <nav className="sidebar-nav" aria-label="Primary">
        {links.map(({ icon, route, label }) => (
          <NavLink
            key={route}
            to={route}
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
            title={label}
          >
            <div className="nav-icon" aria-hidden>
              {icon}
            </div>

            <div className="nav-label">{label}</div>
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-heading">Pages</div>

      <nav className="sidebar-nav" aria-label="Pages">
        <NavLink
          to="/profile"
          className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          title="Profile"
        >
          <div className="nav-icon">
            <FiUser />
          </div>
          <div className="nav-label">Profile</div>
        </NavLink>
      </nav>
    </aside>
  );
}
