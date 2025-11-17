// Fires /api/usage/ping from anywhere in the app.
// Uses the same token keys you already support.

import { useEffect } from "react";

const API_BASE = import.meta.env.VITE_API_BASE || "https://gia-xosi.onrender.com/";

// same token discovery you used on ProfilePage
function getAuthHeader() {
  const token =
    localStorage.getItem("auth_token") ||
    localStorage.getItem("authToken") ||
    localStorage.getItem("token") ||
    "";
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export default function UsageHeartbeat({ intervalMs = 60000 }) {
  useEffect(() => {
    const authHeader = getAuthHeader();
    if (!authHeader.Authorization) return;

    const ping = () =>
      fetch(`${API_BASE}/api/usage/ping`, {
        method: "POST",
        headers: { ...authHeader },
        // keepalive lets it complete during navigation/unload
        keepalive: true,
      }).catch(() => {});

    // initial ping
    ping();

    // interval ping
    const t = setInterval(ping, Math.max(15000, intervalMs));

    // ping when user comes back to the tab (counts active time better)
    const onVis = () => {
      if (document.visibilityState === "visible") ping();
    };
    document.addEventListener("visibilitychange", onVis);

    // ping on pagehide/unload (best-effort)
    const onHide = () => ping();
    window.addEventListener("pagehide", onHide);
    window.addEventListener("beforeunload", onHide);

    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("beforeunload", onHide);
    };
  }, []);

  return null;
}
