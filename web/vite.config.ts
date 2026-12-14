import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The dev server proxies /api to the local Foresay API (server/src/server.ts),
// so the browser needs no CORS setup or hard-coded backend URL.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: { "/api": { target: "http://localhost:4310", changeOrigin: true } },
  },
});
