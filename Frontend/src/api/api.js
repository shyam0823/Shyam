// src/api/api.js
import axios from "axios";

export const API_BASE =
  import.meta.env.VITE_API_BASE || "http://127.0.0.1:5000";

export const api = axios.create({ baseURL: API_BASE });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("auth_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
