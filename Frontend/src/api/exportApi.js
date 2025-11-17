// src/api/exportApi.js

// Prefer env var when present; fallback to localhost Flask
const API_BASE =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_BASE) ||
  "https://gia-xosi.onrender.com";

const BASE = `${API_BASE.replace(/\/+$/, "")}/api/exports`;

/**
 * POST /api/exports  -> { exportId }
 */
export async function startExport(patientId, view /* "staff" | "patient" */) {
  const res = await fetch(`${BASE}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // include credentials only if your Flask CORS allows it
    // credentials: "include",
    body: JSON.stringify({ patientId, view }),
  });

  if (!res.ok) {
    // try to surface backend error message if provided
    let msg = "Failed to start export";
    try {
      const t = await res.text();
      const j = JSON.parse(t);
      msg = j?.message || msg;
    } catch {}
    throw new Error(msg);
  }

  const { exportId } = await res.json();
  if (!exportId) throw new Error("No exportId returned");
  return exportId;
}

/**
 * Poll GET /api/exports/<id> until {status:"ready", url:"/api/exports/<id>/file"}
 * Returns a cancel function.
 */
export function pollExport(
  exportId,
  { onReady, onError, intervalMs = 1200 } = {}
) {
  let timer = null;
  const abs = (u) => (u?.startsWith("http") ? u : `${API_BASE}${u}`);

  const tick = async () => {
    try {
      const r = await fetch(`${BASE}/${exportId}`);
      if (!r.ok) throw new Error("poll failed");
      const j = await r.json();

      if (j.status === "ready" && j.url) {
        clearInterval(timer);
        onReady?.(abs(j.url));
      } else if (j.status === "error") {
        clearInterval(timer);
        onError?.("Export failed");
      }
      // else: pending -> keep polling
    } catch (e) {
      clearInterval(timer);
      onError?.("Failed to check export");
    }
  };

  timer = setInterval(tick, intervalMs);
  tick(); // immediate first poll
  return () => clearInterval(timer);
}
