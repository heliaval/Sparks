import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { offline } from './tools/offline/plugin.mts'

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), offline()],
  optimizeDeps: { entries: ['index.html'] },
  worker: { format: 'es' },
  server: {
    port: 5173,
    strictPort: true,
    watch: { ignored: ['prototype', 'design', 'docs', 'generated', '.claude'].map((folder) => `**/${folder}/**`) },
  },
  test: { include: ['src/**/*.test.{ts,tsx}', 'tools/**/*.test.mts'] },
})
