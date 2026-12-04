import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 7001,
    allowedHosts: true,
    open: true,
    // Same-origin API in dev (cookies stay first-party), like production behind Caddy.
    proxy: { '/api': 'http://localhost:3000' }
  }
});
