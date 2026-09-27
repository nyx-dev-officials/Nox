import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * Strict CSP for packaged builds only.
 *
 * The renderer makes zero network calls (every provider request lives in the
 * main process), fonts are self-hosted, so production can forbid remote
 * script/style/font/image sources outright. Dev is left alone: Vite's HMR
 * client needs inline scripts, eval, and a websocket.
 */
function cspPlugin(): Plugin {
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    // React sets inline style attributes (dynamic widths, offsets).
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    // frame-ancestors is header-only — a <meta> policy silently ignores it
    // (Chromium logs a console warning), so framing is blocked by the main
    // process navigation policy instead.
  ].join('; ')

  return {
    name: 'nox-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return {
        html,
        tags: [
          {
            tag: 'meta',
            attrs: { 'http-equiv': 'Content-Security-Policy', content: policy },
            injectTo: 'head-prepend',
          },
        ],
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), cspPlugin()],
  // Relative base so Electron loadFile() resolves dist assets (file:// has no site root).
  base: './',
})
