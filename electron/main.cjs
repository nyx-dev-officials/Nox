/**
 * NOX desktop main process — window, security policy, lifecycle (CommonJS).
 *
 * Hardening follows anomalyco/opencode's desktop package: single-instance lock,
 * `nox://` deep links, navigation allowlist, permission allowlist, crash dumps +
 * net log, renderer-failure recovery, and window-geometry restore.
 */
const { app, BrowserWindow, dialog, ipcMain, session, shell } = require("electron");
const os = require("node:os");
const path = require("node:path");
const { loadConfig, saveConfig, configPath, DEFAULT_CONFIG } = require("./config.cjs");
const { registerIpc, logLine } = require("./runtime.cjs");
const {
  RENDERER_PERMISSIONS,
  isRendererUrl,
  resolveExternalUrl,
  isTrustedIpcEvent,
} = require("./policy.cjs");
const windowState = require("./window-state.cjs");
const diagnostics = require("./diagnostics.cjs");

const APP_ID = "app.nox.desktop";
const PROTOCOL = "nox";
const SHOW_FAILSAFE_MS = 4000;

/** @type {BrowserWindow | null} */
let win = null;
let quitting = false;
/** Deep links that arrived before the renderer was ready to receive them. */
const pendingDeepLinks = [];

const isPackaged = app.isPackaged;
const devServerUrl = process.env.VITE_DEV_SERVER_URL || "";
const useDevServer = !isPackaged && Boolean(devServerUrl);

// Packaged apps can start with the install dir as cwd; ripgrep/git calls that
// resolve relative paths must not depend on it (opencode does the same).
try {
  process.chdir(os.homedir());
} catch {
  /* keep inherited cwd */
}
app.setAppUserModelId(APP_ID);

/* ----------------------------- deep links ----------------------------- */

function parseDeepLink(raw) {
  if (typeof raw !== "string" || !raw.startsWith(`${PROTOCOL}://`)) return null;
  try {
    const url = new URL(raw);
    const action = (url.hostname || url.pathname.replace(/^\/+/, "")).toLowerCase();
    if (!action) return null;
    const params = {};
    for (const [key, value] of url.searchParams) params[key] = value;
    return { action, params, url: raw };
  } catch {
    return null;
  }
}

function collectDeepLinks(argv) {
  return (argv || []).map(parseDeepLink).filter(Boolean);
}

function dispatchDeepLinks(links) {
  if (!links.length) return;
  const ready = win && !win.isDestroyed() && !win.webContents.isDestroyed() && !win.webContents.isLoading();
  for (const link of links) {
    if (ready) win.webContents.send("nox:deep-link", link);
    else pendingDeepLinks.push(link);
  }
  logLine("INFO", "deeplink", links.map((l) => l.action).join(","));
}

/* --------------------------- window policy --------------------------- */

function wireNavigationPolicy(target) {
  target.webContents.setWindowOpenHandler(({ url }) => {
    const external = resolveExternalUrl(url);
    if (external) shell.openExternal(external);
    else logLine("WARN", "window", `blocked window.open target: ${url}`);
    return { action: "deny" };
  });
  // Renderer reloads navigate to our own document and must stay in-window;
  // everything else leaves through the OS or gets dropped.
  target.webContents.on("will-navigate", (event, url) => {
    if (isRendererUrl(url)) return;
    event.preventDefault();
    const external = resolveExternalUrl(url);
    if (external) shell.openExternal(external);
    else logLine("WARN", "window", `blocked navigation: ${url}`);
  });
}

function wirePermissions(target) {
  const id = target.webContents.id;
  target.webContents.session.setPermissionRequestHandler((contents, permission, callback, details) => {
    const ok =
      RENDERER_PERMISSIONS.has(permission) &&
      isRendererUrl(details && details.requestingUrl) &&
      contents.id === id;
    if (!ok) logLine("WARN", "perm", `denied ${permission}`);
    callback(ok);
  });
  target.webContents.session.setPermissionCheckHandler((contents, permission, requestingOrigin, details) => {
    if (!RENDERER_PERMISSIONS.has(permission)) return false;
    if (contents && contents.id !== id) return false;
    return isRendererUrl((details && details.requestingUrl) || requestingOrigin);
  });
}

function relaunch() {
  app.relaunch();
  app.exit(0);
}

function wireRecovery(target) {
  const recover = async (message, detail) => {
    if (quitting || target.isDestroyed()) return;
    const { response } = await dialog.showMessageBox(target, {
      type: "warning",
      buttons: ["Relaunch", "Quit", "Keep waiting"],
      defaultId: 0,
      cancelId: 2,
      message,
      detail,
    });
    if (response === 0) relaunch();
    else if (response === 1) {
      quitting = true;
      app.quit();
    }
  };

  target.webContents.on("did-fail-load", (_event, code, description, url, isMainFrame) => {
    logLine("ERROR", "window", `did-fail-load ${code} ${description} ${url}`);
    // -3 is ERR_ABORTED, which every reload produces — not a failure.
    if (!isMainFrame || code === -3) return;
    void recover("NOX could not load its interface", `Error ${code}: ${description}\n${url}`);
  });
  target.webContents.on("render-process-gone", (_event, details) => {
    logLine("ERROR", "window", `render-process-gone reason=${details.reason} code=${details.exitCode}`);
    void recover(
      "NOX stopped responding",
      `The interface process ended (${details.reason}, code ${details.exitCode}).`,
    );
  });
  target.webContents.on("preload-error", (_event, preloadPath, error) => {
    logLine("ERROR", "preload", `${preloadPath}: ${(error && error.message) || error}`);
  });
  target.webContents.on("console-message", (_event, level, message) => {
    if (level >= 2) logLine("WARN", "console", message);
  });
  target.on("unresponsive", () => logLine("WARN", "window", "renderer unresponsive"));
  target.on("responsive", () => logLine("INFO", "window", "renderer responsive"));
}

function createWindow() {
  const state = windowState.read();
  win = new BrowserWindow({
    x: state.x,
    y: state.y,
    width: state.width,
    height: state.height,
    minWidth: 960,
    minHeight: 640,
    // Paint nothing until the first frame — no white flash before the void bg.
    show: false,
    backgroundColor: "#050505",
    title: "NOX — coding desk",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  if (state.maximized) win.maximize();
  windowState.track(win);
  wireNavigationPolicy(win);
  wirePermissions(win);
  wireRecovery(win);

  if (useDevServer) {
    win.loadURL(devServerUrl);
    win.webContents.openDevTools({ mode: "detach" });
  } else {
    win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }

  // Paint nothing until the first frame — no white flash before the void bg.
  let shown = false;
  const showOnce = () => {
    if (shown || !win || win.isDestroyed()) return;
    shown = true;
    win.show();
  };
  win.once("ready-to-show", showOnce);
  // Failsafe: if the first paint never lands (failed load, hung compositor) the
  // app must still surface instead of looking like it never started.
  setTimeout(() => {
    if (shown || quitting || !win || win.isDestroyed()) return;
    logLine("WARN", "window", "ready-to-show never fired — showing window anyway");
    showOnce();
  }, SHOW_FAILSAFE_MS);

  win.on("closed", () => {
    win = null;
  });
}

/* --------------------------------- ipc -------------------------------- */

function handle(channel, fn) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!isTrustedIpcEvent(event, win)) {
      logLine("WARN", "ipc", `blocked ${channel} from untrusted sender`);
      throw new Error("untrusted ipc sender");
    }
    return fn(...args);
  });
}

handle("nox:config:get", () => loadConfig());

handle("nox:config:set", (partial) => saveConfig({ ...loadConfig(), ...partial }));

handle("nox:config:reset", () => saveConfig(structuredClone(DEFAULT_CONFIG)));

handle("nox:config:path", () => configPath());

handle("nox:app:info", () => ({
  name: app.getName(),
  version: app.getVersion(),
  electron: process.versions.electron,
  chrome: process.versions.chrome,
  node: process.versions.node,
  platform: process.platform,
  packed: app.isPackaged,
  protocol: `${PROTOCOL}://`,
  paths: diagnostics.paths(),
}));

handle("nox:app:relaunch", () => {
  relaunch();
  return true;
});

handle("nox:deep-link:consume", () => pendingDeepLinks.splice(0));

/* ------------------------------ lifecycle ----------------------------- */

function start() {
  app.on("second-instance", (_event, argv) => {
    dispatchDeepLinks(collectDeepLinks(argv));
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });

  // macOS delivers deep links here; harmless to keep on Windows.
  app.on("open-url", (event, url) => {
    event.preventDefault();
    dispatchDeepLinks(collectDeepLinks([url]));
  });

  app.on("web-contents-created", (_event, contents) => {
    contents.on("will-attach-webview", (event) => {
      event.preventDefault();
      logLine("WARN", "window", "blocked <webview> attach");
    });
  });

  app.on("before-quit", () => {
    quitting = true;
    void diagnostics.dispose();
  });

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      quitting = true;
      app.quit();
    });
  }

  app.whenReady().then(() => {
    const diag = diagnostics.init();
    logLine(
      "INFO",
      "app",
      `start v${app.getVersion()} packaged=${app.isPackaged} asar=${app.getAppPath()} crashDumps=${diag.crashDumps} pruned=${diag.pruned}`,
    );
    // Materialize nox-config.json on first launch (before renderer asks).
    try {
      loadConfig();
    } catch (err) {
      console.error("nox: config init failed", err);
    }
    app.setAsDefaultProtocolClient(PROTOCOL);
    // Force an explicit save path — without it blob downloads never leave the
    // <uuid>.tmp staging name (Electron skips the finalize/rename step).
    session.defaultSession.on("will-download", (_event, item) => {
      const safe = path.basename(item.getFilename() || "nox-export.md");
      item.setSavePath(path.join(app.getPath("downloads"), safe));
    });
    registerIpc({ getWin: () => win });
    createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}

if (!app.requestSingleInstanceLock()) {
  // A second launch (or a `nox://` link) hands its argv to the running instance
  // and must die immediately — app.quit() before ready can hang on Windows.
  app.exit(0);
} else {
  start();
}
