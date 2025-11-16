// src/api/RegisterApi.js
import axios from "axios";

const api = axios.create({
  baseURL: "/api",       // ← proxy path, NOT the full domain
  timeout: 15000
  // withCredentials: false  // leave off unless you use cookies/sessions
});

export const registerUser = async (formData) => {
  try {
    const { data } = await api.post("/register", formData, {
      headers: { "Content-Type": "application/json" }
      // don't add custom headers like Authorization here
    });

    // Your backend returns { status: "success", message, user, ... }
    const ok = data?.success === true || data?.status === "success";

    if (ok) {
      return {
        success: true,
        message: data?.message || "User registered successfully!",
        user: data?.user ?? null
      };
    }

    return {
      success: false,
      message: data?.message || "Registration failed."
    };
  } catch (error) {
    const message =
      error?.response?.data?.message ||
      error?.message ||
      "Registration failed due to network or server error.";
    return { success: false, message };
  }
};
