// Frontend/src/api/LoginApi.js
import { api, API_BASE } from "./api";

/**
 * Logs a user in and stores the JWT token.
 * - Ensures base URL is visible in console
 * - Returns consistent object { success, message, token?, user? }
 */
export const loginUser = async (email, password) => {
  try {
    console.log("🔹 Sending login request to:", `${API_BASE}/login`);

    const { data } = await api.post(`/login`, { email, password });

    // Save JWT for authorized routes
    if (data?.token) {
      localStorage.setItem("auth_token", data.token);
    }

    return {
      success: true,
      message: data?.message || "Login successful",
      token: data?.token,
      user: data?.user || null,
      redirect_url: data?.redirect_url || null,
    };
  } catch (err) {
    // Extract safe info from AxiosError
    const status = err.response?.status || 0;
    const body = err.response?.data || {};
    const msg =
      body?.message ||
      body?.error ||
      (status === 0
        ? "Cannot reach backend server"
        : `Login failed (HTTP ${status})`);

    console.error("❌ Login error", {
      API_BASE,
      status,
      body,
      message: msg,
      fullError: err,
    });

    // Return standardized failure object
    return {
      success: false,
      message: msg,
      status,
      error: body,
    };
  }
};
