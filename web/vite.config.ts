import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The engine (../engine/src) runs in the page: no server. `base: './'` makes `npm run build` a
// static site that can be opened from any folder or host (open-calendar §4.4, T4).
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5173, fs: { allow: ['..'] } },
});
