// src/api/ProfileApi.js
import { api } from "./api";

/**
 * Change password for the current user.
 * Keys MUST be snake_case to match the Flask route.
 */
export async function changePassword(current_password, new_password, confirm_password) {
  try {
    const { data } = await api.post(
      "/api/me/password",
      { current_password, new_password, confirm_password },
      { headers: { "Content-Type": "application/json" }, timeout: 15000 }
    );

    // Backend returns: { success: true, message: "Password updated successfully" }
    if (data?.success) return data;
    // If backend returned 200 but without success flag (unlikely), fail gracefully
    throw new Error(data?.message || "Password change failed");
  } catch (error) {
    if (error.response) {
      // Server responded with non-2xx
      const msg = error.response.data?.message || `Error ${error.response.status}`;
      throw new Error(msg);
    } else if (error.request) {
      throw new Error("Network/CORS error: server did not respond");
    } else {
      throw new Error(error.message || "Unknown error");
    }
  }
}
