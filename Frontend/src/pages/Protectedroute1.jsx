// src/pages/ProtectedRoute.jsx
import React from "react";
import { Navigate } from "react-router-dom";

const Protectedroute = ({ allowedRoles = [], children }) => {
  const token = localStorage.getItem("token");
  const role = localStorage.getItem("role");

  // ✅ 1. If no token, redirect to login
  if (!token) {
    return <Navigate to="/login" replace />;
  }

  // ✅ 2. If allowedRoles provided, check the role
  if (allowedRoles.length > 0 && !allowedRoles.includes(role)) {
    // If role doesn't match (e.g., user tries to access admin route)
    return <Navigate to="/customer" replace />;
  }

  // ✅ 3. Otherwise, show the protected page
  return children;
};

export default Protectedroute;
