/**
 * NOX renderer trust + external link policy — Electron main process (CommonJS).
 *
 * Modeled on anomalyco/opencode's desktop package (external-url.ts + the
 * wireNavigationPolicy / allowRendererPermissions helpers in windows.ts):
 * allowlist what we trust, deny + log everything else. Shared by main.cjs
 * (navigation, permissions) and runtime.cjs (IPC sender checks).
 */
const { app } = require("electron");

/** Chromium permissions the desk actually needs (Share/Copy use the clipboard). */
const RENDERER_PERMISSIONS = new Set([
  "clipboard-read",
  "clipboard-write",
  "clipboard-sanitized-write",
  "fullscreen",
]);

function devServerUrl() {
  if (app.isPackaged) return "";
  return process.env.VITE_DEV_SERVER_URL || "";
}

/** True only for our own renderer document (packaged dist/index.html or the dev server). */
function isRendererUrl(value) {
  if (!value) return false;
  const dev = devServerUrl();
  if (dev) {
    try {
      if (new URL(value).origin === new URL(dev).origin) return true;
    } catch {
      /* not parseable — fall through to the packaged check */
    }
  }
  try {
    const url = new URL(value);
    if (url.protocol !== "file:") return false;
    return /[\\/]dist[\\/]index\.html$/i.test(decodeURIComponent(url.pathname));
  } catch {
    return false;
  }
}

/** External links we are willing to hand to the OS browser/mail client. */
function resolveExternalUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol === "http:" || url.protocol === "https:" || url.protocol === "mailto:") {
      return url.href;
    }
  } catch {
    /* not a URL */
  }
  return null;
}

/** IPC sender must be our own window's renderer document — nothing else. */
function isTrustedIpcEvent(event, win) {
  const frame = event && event.senderFrame;
  if (!frame || !isRendererUrl(frame.url)) return false;
  if (!win || win.isDestroyed()) return true;
  return event.sender.id === win.webContents.id;
}

module.exports = { RENDERER_PERMISSIONS, isRendererUrl, resolveExternalUrl, isTrustedIpcEvent };
