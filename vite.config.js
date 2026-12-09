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
  },
  // Unit and component tests (npm test). Browser end-to-end tests live in e2e/ (npm run test:e2e).
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{js,jsx}'],
    restoreMocks: true,
  }
});
