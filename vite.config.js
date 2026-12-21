import react from '@vitejs/plugin-react'
import { createLogger, defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { stripVTControlCharacters } from 'node:util'

const logger = createLogger()
const originalInfo = logger.info.bind(logger)
logger.info = (message, options) => {
  if (/\bhmr (update|invalidate)\b/i.test(stripVTControlCharacters(message))) return
  originalInfo(message, options)
}

export default defineConfig({
  customLogger: logger,
  server: { host: '0.0.0.0' },
  plugins: [react(), tailwindcss()],
})
