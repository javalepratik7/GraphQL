import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Must match CORS_ORIGIN in backend/.env (http://localhost:5173).
    port: 5173,
    // If 5173 is busy, fail instead of silently moving to 5174
    // (which the backend's CORS rule would then reject).
    strictPort: true,
  },
})
