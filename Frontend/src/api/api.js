// src/api/api.js
import axios from "axios";

/**
 * Central axios + resilient helpers for frontend -> backend calls.
 *
 * - Exports `api` (an axios instance) for simple requests.
 * - Exports `safeGet`, `safePost`, `safePut` which try multiple URL permutations
 *   (useful when backend blueprints are mounted under different prefixes).
 *
 * Usage:
 *   import { api, safeGet, safePost } from "./api";
 *   const r = await safeGet("/home/data_grouped"); // tries /home/data_grouped, /api/home/data_grouped, /api/data_grouped, etc
 */

// Base URL (frontend → backend). Should not include trailing slash.
export const API_BASE =
  (import.meta.env.VITE_API_BASE || "http://127.0.0.1:5000").replace(/\/+$/, "");

// Create axios instance for normal usage
export const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  timeout: 15_000,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
});

// Single request interceptor that adds Authorization header if present
api.interceptors.request.use(
  (config) => {
    const token =
      localStorage.getItem("auth_token") ||
      localStorage.getItem("token") ||
      localStorage.getItem("access_token");
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (err) => Promise.reject(err)
);

// Global response error logger (helpful during development)
api.interceptors.response.use(
  (resp) => resp,
  (err) => {
    // Log minimal info for debugging
    console.warn(
      "API ERROR:",
      err?.response?.status,
      err?.response?.data || err.message
    );
    return Promise.reject(err);
  }
);

// ---------- Resilient helpers (try multiple path candidates on 404) ----------

// Build candidate path list for a given endpoint
// endpoint should start with a slash, e.g. "/home/forms" or "/analytics/forms"
function candidatesFor(endpoint) {
  const e = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  const candidates = [];

  // If already contains /home prefix
  if (e.startsWith("/home/") || e === "/home") {
    candidates.push(e);                    // /home/...
    candidates.push(`/api${e}`);           // /api/home/...
    const withoutHome = e.replace(/^\/home/, ""); // /forms
    if (withoutHome) {
      candidates.push(`/api${withoutHome}`); // /api/forms
      candidates.push(withoutHome);          // /forms
    }
  } else if (e.startsWith("/api/") || e === "/api") {
    candidates.push(e);                         // /api/...
    candidates.push(e.replace(/^\/api/, ""));  // remove /api
    candidates.push(e.replace(/^\/api/, "/home")); // /home/...
  } else {
    // generic endpoints (no /api or /home present)
    candidates.push(e);                    // /forms
    candidates.push(`/home${e}`);          // /home/forms
    candidates.push(`/api${e}`);           // /api/forms
    candidates.push(`/api/home${e}`);      // /api/home/forms
  }

  // ensure each candidate starts with a single slash
  const normalized = Array.from(new Set(candidates)).map((c) =>
    c.replace(/\/+/g, "/")
  );
  return normalized;
}

// Helper: build headers (Authorization included if present)
function buildHeaders() {
  const token =
    localStorage.getItem("auth_token") ||
    localStorage.getItem("token") ||
    localStorage.getItem("access_token");
  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

// Try multiple absolute URLs until one succeeds (non-404) or we exhaust candidates
async function tryPaths(method, pathCandidates, config = {}) {
  let lastErr = null;
  for (const path of pathCandidates) {
    const url = `${API_BASE}${path}`; // full absolute URL
    try {
      const resp = await axios.request({
        method,
        url,
        timeout: 15000,
        ...config,
      });
      return resp;
    } catch (err) {
      lastErr = err;
      const status = err?.response?.status;
      // If error is not 404, fail fast (401/500 etc), so caller can react
      if (status && status !== 404) {
        throw err;
      }
      // otherwise (404 or network error without status) - try next candidate
      // Helpful debug message
      // eslint-disable-next-line no-console
      console.warn(`Request to ${url} failed (status=${status || "no-status"}). Trying next candidate...`);
    }
  }
  // exhausted candidates
  throw lastErr;
}

// ---------- Exported safe wrappers (use these in your other api/*.js modules) ----------

/**
 * safeGet('/home/forms', { q: 'abc' })
 * tries multiple permutations: /home/forms, /api/home/forms, /api/forms, /forms
 */
export async function safeGet(endpoint, params = {}) {
  const candidates = candidatesFor(endpoint);
  const headers = buildHeaders();
  const resp = await tryPaths("get", candidates, { params, headers });
  return resp.data;
}

export async function safePost(endpoint, payload = {}, config = {}) {
  const candidates = candidatesFor(endpoint);
  const headers = buildHeaders();
  const resp = await tryPaths("post", candidates, { data: payload, headers, ...config });
  return resp.data;
}

export async function safePut(endpoint, payload = {}, config = {}) {
  const candidates = candidatesFor(endpoint);
  const headers = buildHeaders();
  const resp = await tryPaths("put", candidates, { data: payload, headers, ...config });
  return resp.data;
}

// Convenience short-hands for using the baseline api instance
export const get = (url, opts) => api.get(url, opts).then((r) => r.data);
export const post = (url, data, opts) => api.post(url, data, opts).then((r) => r.data);
export const put = (url, data, opts) => api.put(url, data, opts).then((r) => r.data);

// Export default for compatibility
export default {
  api,
  safeGet,
  safePost,
  safePut,
  get,
  post,
  put,
};
