// vite.config.js
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "localhost",
    port: 5174,
    proxy: {
      // forward /api/* -> http://127.0.0.1:5000/api/*
      "/api": {
        target: "http://127.0.0.1:5000",
        changeOrigin: true,
        secure: false,
        // <-- DO NOT strip /api. Keep the path exactly as requested.
        // remove the rewrite line entirely or make it a no-op.
        // rewrite: (path) => path,  // optional no-op if you prefer explicitness
      },
    },
  },
  build: {
    outDir: "dist",
  },
});
