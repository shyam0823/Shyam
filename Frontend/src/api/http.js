import axios from "axios";

const http = axios.create({
  baseURL:
    import.meta.env.MODE === "development" ? "/api" : "https://gia-xosi.onrender.com",
});

http.interceptors.request.use((config) => {
  const t = localStorage.getItem("token");
  if (t) config.headers.Authorization = `Bearer ${t}`;
  return config;
});

export default http;
