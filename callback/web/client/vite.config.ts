import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

// 08 §1 — Vite builds *into* callback/web/static/, which server.py already serves. The server is
// unchanged by the rebuild; static/ becomes build output and is never hand-edited (08 §3).
export default defineConfig({
  plugins: [preact()],
  build: {
    outDir: "../static",
    emptyOutDir: true,
  },
  server: {
    // The dev server proxies the API to the Python process, so `npm run dev` gives HMR against a
    // real Session rather than a mock.
    proxy: {
      "/api": { target: "http://127.0.0.1:8765", changeOrigin: true },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
  },
});
