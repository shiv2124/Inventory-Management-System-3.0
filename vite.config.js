import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  server: { host: '0.0.0.0' },
  plugins: [{
    name: 'ims-development-request-logs',
    configureServer(server) {
      server.ws.on('ims:request-log', event => {
        const clean = value => String(value ?? '').replace(/[^a-zA-Z0-9 ._/-]/g, '').slice(0, 90);
        const time = new Date().toLocaleTimeString();
        const duration = Number.isFinite(event?.ms) ? ` ${Math.max(0, Math.round(event.ms))}ms` : '';
        const count = Number.isFinite(event?.count) ? ` docs=${Math.max(0, Math.round(event.count))}` : '';
        server.config.logger.info(`[Firebase ${time}] ${clean(event?.operation)} ${clean(event?.phase)} ${clean(event?.status)}${duration}${count}`);
      });
    }
  }, react(),
    tailwindcss(),
  ],
})
