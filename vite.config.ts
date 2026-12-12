import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { localApi } from './lib/local.js';
const apiPlugin = () => ({ name: 'store', configureServer(server: import('vite').ViteDevServer) { server.middlewares.use(localApi); } });
export default defineConfig({
  plugins: [react(), apiPlugin()],
  server: {
    watch: {
      ignored: [
        '**/node_modules.broken3/**',
        '**/node_modules.broken4/**',
        '**/node_modules_old/**',
        '**/node_modules.corrupted_temp/**',
        '**/.git/**',
        '**/db.json'
      ]
    }
  }
});
