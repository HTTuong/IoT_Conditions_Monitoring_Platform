import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// The FastAPI backend (http://localhost:8000) serves /analytics; proxy it in dev and preview
// so the browser talks to one origin.
const backend = process.env.BACKEND_URL ?? "http://localhost:8000";
const proxy = { "/analytics": { target: backend, changeOrigin: true } };

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy },
  preview: { port: 4173, proxy },
  test: { environment: "jsdom" },
});
