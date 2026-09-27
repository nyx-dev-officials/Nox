const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("nox", {
  // config + app info
  getConfig: () => ipcRenderer.invoke("nox:config:get"),
  setConfig: (partial) => ipcRenderer.invoke("nox:config:set", partial),
  resetConfig: () => ipcRenderer.invoke("nox:config:reset"),
  getConfigPath: () => ipcRenderer.invoke("nox:config:path"),
  getAppInfo: () => ipcRenderer.invoke("nox:app:info"),
  relaunch: () => ipcRenderer.invoke("nox:app:relaunch"),

  // deep links (nox://new, nox://settings, ...)
  consumeDeepLinks: () => ipcRenderer.invoke("nox:deep-link:consume"),
  onDeepLink: (cb) => {
    const listener = (_e, link) => cb(link);
    ipcRenderer.on("nox:deep-link", listener);
    return () => ipcRenderer.removeListener("nox:deep-link", listener);
  },

  // real chat (desktop only)
  chatRun: (req) => ipcRenderer.invoke("nox:chat:run", req),
  chatAbort: (runId) => ipcRenderer.invoke("nox:chat:abort", runId),
  chatRespond: (res) => ipcRenderer.invoke("nox:chat:respond", res),
  onChatEvent: (cb) => {
    const listener = (_e, ev) => cb(ev);
    ipcRenderer.on("nox:chat:event", listener);
    return () => ipcRenderer.removeListener("nox:chat:event", listener);
  },
  onPermission: (cb) => {
    const listener = (_e, p) => cb(p);
    ipcRenderer.on("nox:permission", listener);
    return () => ipcRenderer.removeListener("nox:permission", listener);
  },

  // live model catalogs (OpenRouter / Zen / Google / custom)
  fetchCatalog: (req) => ipcRenderer.invoke("nox:models:catalog", req),

  // sessions (opencode-style JSON on disk)
  sessionsList: () => ipcRenderer.invoke("nox:sessions:list"),
  sessionsLoad: (id) => ipcRenderer.invoke("nox:sessions:load", id),
  sessionsSave: (data) => ipcRenderer.invoke("nox:sessions:save", data),
  sessionsDelete: (id) => ipcRenderer.invoke("nox:sessions:delete", id),
  sessionsRename: (id, title) => ipcRenderer.invoke("nox:sessions:rename", id, title),

  // pretty local debug log
  logWrite: (entry) => ipcRenderer.invoke("nox:log:write", entry),
  logRead: () => ipcRenderer.invoke("nox:log:read"),
  logClear: () => ipcRenderer.invoke("nox:log:clear"),

  // workspace folder picker
  pickFolder: () => ipcRenderer.invoke("nox:pick:folder"),

  // workspace filesystem (real tree / grep / git status — Files pane)
  fsTree: (root) => ipcRenderer.invoke("nox:fs:tree", root),
  fsSearch: (root, query) => ipcRenderer.invoke("nox:fs:search", { root, query }),
  fsChanges: (root) => ipcRenderer.invoke("nox:fs:changes", root),
});
