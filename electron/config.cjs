/**
 * NOX desktop config — Electron main process (CommonJS).
 * File: userData/nox-config.json
 */
const { app } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const CONFIG_VERSION = 2;

/** Mirrors renderer NoxConfig v2 — keys live on disk, opencode-style. */
const DEFAULT_CONFIG = {
  version: CONFIG_VERSION,
  brand: "NOX",
  agents: { selectedModels: [], confirmWrites: true, pauseOnQuota: true },
  providers: {},
  models: { freeOnly: true, allow: [] },
  ui: { density: "dense", leftOpen: true, rightOpen: true },
  workspace: { path: "~" },
};

function configPath() {
  return path.join(app.getPath("userData"), "nox-config.json");
}

function deepMerge(base, patch) {
  // null/undefined = "no field" → keep base. Scalars and arrays REPLACE base
  // (returning base here silently dropped every config edit — the whole
  // nox:config:set path was a no-op).
  if (patch === null || patch === undefined) return base;
  if (typeof patch !== "object" || Array.isArray(patch)) return patch;
  if (Array.isArray(base) || base === null || typeof base !== "object") {
    return patch;
  }
  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    out[k] = deepMerge(base[k], v);
  }
  return out;
}

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

function loadConfig() {
  const file = configPath();
  try {
    if (!fs.existsSync(file)) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, `${JSON.stringify(DEFAULT_CONFIG, null, 2)}\n`, "utf8");
      return clone(DEFAULT_CONFIG);
    }
    const raw = fs.readFileSync(file, "utf8");
    const parsed = JSON.parse(raw);
    return deepMerge(clone(DEFAULT_CONFIG), parsed);
  } catch {
    return clone(DEFAULT_CONFIG);
  }
}

function saveConfig(next) {
  const merged = deepMerge(clone(DEFAULT_CONFIG), next);
  merged.version = CONFIG_VERSION;
  const file = configPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(merged, null, 2)}\n`, "utf8");
  return merged;
}

module.exports = {
  CONFIG_VERSION,
  DEFAULT_CONFIG,
  configPath,
  loadConfig,
  saveConfig,
};
