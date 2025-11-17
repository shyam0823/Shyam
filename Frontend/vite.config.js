import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// ✅ Vite configuration
export default defineConfig({
  plugins: [react()],
  server: {
    host: 'localhost',
    port: 5174,

    // ✅ Proxy API requests to Flask backend
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:5000',  // Flask backend URL (no leading space)
        changeOrigin: true,
        secure: false,
        // rewrite is not required because we keep the same path,
        // but leaving this here is harmless and explicit.
        rewrite: (path) => path.replace(/^\/api/, '/api'),
      },
    },
  },
  build: {
    outDir: 'dist',
  },
})
