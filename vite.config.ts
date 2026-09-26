import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Relative base so Electron loadFile() resolves dist assets (file:// has no site root).
  base: './',
})
