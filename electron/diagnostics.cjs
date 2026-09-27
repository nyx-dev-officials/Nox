/**
 * NOX runtime diagnostics — crash dumps + Chromium net log, 7-day retention.
 *
 * opencode uses electron-log for this; we keep nox.log as the human-readable
 * log (contract: errors inline + nox.log) and add the machine diagnostics
 * beside it. Built-in Electron only, no new dependencies.
 */
const { app, crashReporter, netLog } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { logLine } = require("./runtime.cjs");

const NET_LOG_MAX_BYTES = 20 * 1024 * 1024;
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

let currentNetLog = "";

function stamp() {
  return new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "");
}

function logsDir() {
  return path.join(app.getPath("userData"), "logs");
}

/** Crashpad dumps stay on this machine — uploadToServer is off by design. */
function initCrashReporter() {
  const dir = path.join(app.getPath("userData"), "Crashpad");
  fs.mkdirSync(dir, { recursive: true });
  app.setPath("crashDumps", dir);
  crashReporter.start({ uploadToServer: false, compress: true });
  return dir;
}

async function startNetLog() {
  fs.mkdirSync(logsDir(), { recursive: true });
  const file = path.join(logsDir(), `netlog-${stamp()}.json`);
  await netLog.startLogging(file, { captureMode: "default", maxFileSize: NET_LOG_MAX_BYTES });
  currentNetLog = file;
  return file;
}

async function stopNetLog() {
  if (!netLog.currentlyLogging) return;
  try {
    await netLog.stopLogging();
  } catch {
    /* nothing to flush */
  }
}

function prune() {
  const dir = logsDir();
  if (!fs.existsSync(dir)) return 0;
  const cutoff = Date.now() - RETENTION_MS;
  let removed = 0;
  for (const entry of fs.readdirSync(dir)) {
    const file = path.join(dir, entry);
    try {
      if (fs.statSync(file).mtimeMs < cutoff) {
        fs.rmSync(file, { force: true, recursive: true });
        removed += 1;
      }
    } catch {
      /* skip unreadable entries */
    }
  }
  return removed;
}

function paths() {
  return {
    log: path.join(app.getPath("userData"), "nox.log"),
    logs: logsDir(),
    netLog: currentNetLog,
    crashDumps: app.getPath("crashDumps"),
    asar: app.getAppPath(),
  };
}

function init() {
  const crashDumps = initCrashReporter();
  const removed = prune();
  startNetLog()
    .then((file) => logLine("INFO", "diag", `netlog → ${file}`))
    .catch((err) => logLine("WARN", "diag", `netlog failed: ${err && err.message}`));
  return { crashDumps, pruned: removed };
}

module.exports = { init, dispose: stopNetLog, prune, paths, logsDir };
