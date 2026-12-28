import { defineConfig } from 'vite';

// The page calls /api on its own address; during development that is passed on to the backend.
const api = { '/api': process.env.API_URL || 'http://127.0.0.1:8000' };

export default defineConfig({
  server: { port: 3000, strictPort: true, proxy: api },
  preview: { port: 3000, strictPort: true, proxy: api },
  build: { chunkSizeWarningLimit: 700, rolldownOptions: { input: ['index.html', 'report.html'] } },
});
