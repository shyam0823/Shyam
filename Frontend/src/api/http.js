import axios from "axios";

/**
 * API client.
 * - In development: uses relative "/api" so Vite dev-server can proxy to the backend.
 * - In production: reads VITE_API_BASE (set this at build time) or falls back to http://127.0.0.1:5000
 */

const API_BASE =
  import.meta.env.MODE === "development"
    ? "/api"
    : (import.meta.env.VITE_API_BASE || "http://127.0.0.1:5000");

const http = axios.create({
  baseURL: API_BASE,
  // allow longer time for fetching many records
  timeout: 30000,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
});

http.interceptors.request.use((config) => {
  try {
    const t = localStorage.getItem("token");
    if (t) {
      config.headers = { ...(config.headers || {}), Authorization: `Bearer ${t}` };
    }
  } catch (e) {
    // ignore
  }
  return config;
});

export default http;
