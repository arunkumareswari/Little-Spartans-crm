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
    // 127.0.0.1, not localhost: on Linux Node may resolve localhost to ::1 while the API listens on IPv4.
    proxy: { '/api': process.env.VITE_API_PROXY || 'http://127.0.0.1:3000' }
  },
  // Unit and component tests (npm test). Browser end-to-end tests live in e2e/ (npm run test:e2e).
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{js,jsx}'],
    restoreMocks: true,
  }
});
