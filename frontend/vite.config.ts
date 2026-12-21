import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

// Backend the dev server proxies to (the browser only talks to the Vite origin)
const backendUrl = process.env.BACKEND_URL || "http://localhost:8000";

// The dev server listens on localhost only. Exposing it on the network is opt-in
// (DEV_HOST=0.0.0.0, or `npm run dev -- --host`).
const devHost = process.env.DEV_HOST || "localhost";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 5173,
    host: devHost,
    proxy: {
      // Proxy API requests (and the API docs linked from the About page) to backend
      "/api": {
        target: backendUrl,
        changeOrigin: true,
      },
      "^/(docs|redoc|openapi\\.json)": {
        target: backendUrl,
        changeOrigin: true,
      },
      "/ws": {
        target: backendUrl.replace(/^http/, "ws"),
        ws: true,
      },
    },
  },
  build: {
    // Shipped inside the Python package (served by FastAPI, see main.py)
    outDir: path.resolve(__dirname, "../backend/phase_diversity_app/static"),
    emptyOutDir: true,
    sourcemap: false,
  },
});
