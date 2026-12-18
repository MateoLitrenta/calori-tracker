import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  appType: 'mpa',
  envDir: false,
  envPrefix: [],
  optimizeDeps: { entries: ['onb-lab.html'] },
  server: {
    host: '127.0.0.1',
    port: 5188,
    strictPort: true,
    hmr: false,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'self'; frame-ancestors 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; form-action 'none'",
    },
  },
  plugins: [react(), {
    name: 'calori-registration-lab',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const path = req.url?.split('?')[0];
        if (path === '/' || path === '/index.html') req.url = '/onb-lab.html';
        if (path && /^\/(privacy|terms)(-en)?$/.test(path)) req.url = '/legal' + path + '.html';
        next();
      });
    },
  }],
});
