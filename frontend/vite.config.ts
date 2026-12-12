import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Optional comma-separated preview hosts for sandboxed demos
// (e.g. VITE_ALLOWED_HOSTS=5173-xxxx.e2b.app). Unset = localhost only.
const allowedHosts = (process.env.VITE_ALLOWED_HOSTS ?? "")
  .split(",")
  .map((h) => h.trim())
  .filter(Boolean);

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    ...(allowedHosts.length ? { allowedHosts } : {}),
    proxy: {
      "/api": "http://127.0.0.1:8000",
      "/tiles": "http://127.0.0.1:8000",
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
  },
});
