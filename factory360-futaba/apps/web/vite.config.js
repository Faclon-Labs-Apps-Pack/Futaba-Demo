import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// In development /api is proxied to the API gateway (npm run dev:services). In production nginx does it.
export default defineConfig({
  plugins: [react()],
  server: { port: Number(process.env.WEB_DEV_PORT) || 4999, strictPort: true, host: true, allowedHosts: true, proxy: { '/api': { target: process.env.VITE_GATEWAY || 'http://localhost:8080', changeOrigin: true } } },
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 1200 },
});
