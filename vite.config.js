import react from '@vitejs/plugin-react'
import { createLogger, defineConfig, loadEnv } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { stripVTControlCharacters } from 'node:util'

const logger = createLogger()
const originalInfo = logger.info.bind(logger)
logger.info = (message, options) => {
  if (/\bhmr (update|invalidate)\b/i.test(stripVTControlCharacters(message))) return
  originalInfo(message, options)
}

function localStaffApi() {
  return {
    name: 'local-staff-api',
    apply: 'serve',
    async configureServer(server) {
      const env = loadEnv(server.config.mode, server.config.envDir, '')
      for (const key of ['FIREBASE_SERVICE_ACCOUNT_JSON', 'VITE_FIREBASE_PROJECT_ID']) {
        if (!process.env[key] && env[key]) process.env[key] = env[key]
      }
      const { localStaffDeletion } = await import('./functions/localStaffDeletion.js')
      server.middlewares.use(localStaffDeletion)
    },
  }
}

export default defineConfig({
  customLogger: logger,
  server: {
    host: '0.0.0.0',
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/*firebase-adminsdk*.json'] },
  },
  plugins: [react(), tailwindcss(), localStaffApi()],
})
