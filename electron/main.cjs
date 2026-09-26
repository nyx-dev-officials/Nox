const { app, BrowserWindow, ipcMain, session, shell } = require("electron");
const path = require("node:path");
const { loadConfig, saveConfig, configPath, DEFAULT_CONFIG } = require("./config.cjs");
const { registerIpc } = require("./runtime.cjs");

/** @type {BrowserWindow | null} */
let win = null;

const isPackaged = app.isPackaged;
const devServerUrl = process.env.VITE_DEV_SERVER_URL || "";
const useDevServer = !isPackaged && Boolean(devServerUrl);

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#050505",
    title: "NOX — coding desk",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (useDevServer) {
    win.loadURL(devServerUrl);
    win.webContents.openDevTools({ mode: "detach" });
  } else {
    win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  win.on("closed", () => {
    win = null;
  });
}

ipcMain.handle("nox:config:get", () => loadConfig());

ipcMain.handle("nox:config:set", (_event, partial) => {
  const current = loadConfig();
  return saveConfig({ ...current, ...partial });
});

ipcMain.handle("nox:config:reset", () => saveConfig(structuredClone(DEFAULT_CONFIG)));

ipcMain.handle("nox:config:path", () => configPath());

ipcMain.handle("nox:app:info", () => ({
  name: app.getName(),
  version: app.getVersion(),
  electron: process.versions.electron,
  chrome: process.versions.chrome,
  node: process.versions.node,
  platform: process.platform,
  packed: app.isPackaged,
}));

app.whenReady().then(() => {
  // Materialize nox-config.json on first launch (before renderer asks).
  try {
    loadConfig();
  } catch (err) {
    console.error("nox: config init failed", err);
  }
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
