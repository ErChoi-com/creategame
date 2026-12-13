import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The engine (../engine/src) runs in the page: no server. `base: './'` makes `npm run build` a
// static site that can be opened from any folder or host (open-calendar §4.4, T4).
// Narrative mode is the one exception: chapters are written by the narrator's local server
// (narrator/: `npm run serve`), which holds the API key. Dev and preview forward /api to it; when it
// isn't running, the Story tab offers the prompt to copy instead.
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const narrator = { '/api': { target: `http://127.0.0.1:${env.NARRATOR_PORT ?? 8787}`, changeOrigin: false } };

export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5173, fs: { allow: ['..'] }, proxy: narrator },
  preview: { proxy: narrator },
});
