// LocationAPI.js
import axios from "axios";

/**
 * Base axios instance
 * - Change baseURL if your backend path changes.
 */
const api = axios.create({
  baseURL: "https://gia-xosi.onrender.com",
  timeout: 15000,
});

/**
 * Attach headers per request (avoids stale token captured at import time)
 */
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  config.headers = config.headers || {};
  config.headers["Content-Type"] = "application/json";
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

/**
 * Error parser that gracefully handles HTML 500 pages from Flask
 */
function handleError(err) {
  let msg = "Unknown error";
  if (err.response) {
    const ct = (err.response.headers?.["content-type"] || "").toLowerCase();
    const data = err.response.data;

    if (ct.includes("text/html") || (typeof data === "string" && data.startsWith("<!doctype"))) {
      // Typical Flask 500 HTML page
      msg = `Server error ${err.response.status}: Internal Server Error`;
    } else if (typeof data === "string") {
      try {
        const parsed = JSON.parse(data);
        msg = parsed?.error || parsed?.message || data;
      } catch {
        msg = data;
      }
    } else if (typeof data === "object" && data !== null) {
      msg = data.error || data.message || JSON.stringify(data);
    } else {
      msg = `HTTP ${err.response.status}`;
    }
  } else if (err.request) {
    msg = "No response from server";
  } else if (err.message) {
    msg = err.message;
  }
  console.error("Location API error:", msg, err);
  throw new Error(msg);
}

/* ---------------------------
   Helpers to sanitize payload
-----------------------------*/
const emptyToNull = (v) => (v === "" || v === undefined ? null : v);

const normalizeTime = (v) => {
  const val = emptyToNull(v);
  if (!val) return null;
  // Accept "H:MM" or "HH:MM"
  if (/^\d{1,2}:\d{2}$/.test(val)) return `${val}:00`;
  if (/^\d{1,2}:\d{2}:\d{2}$/.test(val)) return val;
  throw new Error("Invalid time format. Use HH:MM or HH:MM:SS");
};

const sanitizeLocation = (loc = {}) => {
  const name = (loc.name || "").trim();
  if (!name) throw new Error("Name is required");

  return {
    name,
    phone: emptyToNull(loc.phone),
    timezone: emptyToNull(loc.timezone),
    schedule_start: normalizeTime(loc.schedule_start),
    schedule_end: normalizeTime(loc.schedule_end),
    address: emptyToNull(loc.address),
    apartment_suite: emptyToNull(loc.apartment_suite),
    city: emptyToNull(loc.city),
    state: emptyToNull(loc.state),
    zip_code: emptyToNull(loc.zip_code),
    is_active: loc.is_active ?? true,
  };
};

/* ---------------------------
   API functions
-----------------------------*/

/** Get all locations */
export async function fetchLocations() {
  try {
    const res = await api.get("/locations");
    return res.data;
  } catch (err) {
    handleError(err);
  }
}

/** Get single location by ID */
export async function fetchLocation(id) {
  try {
    const res = await api.get(`/locations/${id}`);
    return res.data;
  } catch (err) {
    handleError(err);
  }
}

/** Create a new location */
export async function createLocation(location) {
  try {
    const payload = sanitizeLocation(location);
    const res = await api.post("/locations", payload);
    return res.data;
  } catch (err) {
    handleError(err);
  }
}

/** Update an existing location (PUT) */
export async function updateLocation(id, location) {
  try {
    const payload = sanitizeLocation(location);
    const res = await api.put(`/locations/${id}`, payload);
    return res.data;
  } catch (err) {
    // Optional: fallback to PATCH if your server only partially updates
    if (err?.response?.status === 405) {
      try {
        const res = await api.patch(`/locations/${id}`, location);
        return res.data;
      } catch (patchErr) {
        handleError(patchErr);
      }
    }
    handleError(err);
  }
}

/** Toggle active/inactive (matches your PATCH /locations/:id/toggle route) */
export async function toggleLocation(id) {
  try {
    const res = await api.patch(`/locations/${id}/toggle`);
    return res.data;
  } catch (err) {
    handleError(err);
  }
}

/** Delete a location */
export async function deleteLocation(id) {
  try {
    const res = await api.delete(`/locations/${id}`);
    return res.data;
  } catch (err) {
    handleError(err);
  }
}
