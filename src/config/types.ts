import type { ChatMsg, PermissionRisk } from "../data/mock";

export type ModelProviderId = "openrouter" | "zen" | "google" | "custom" | "ollama";

export interface NoxConfig {
  version: number;
  brand: string;
  agents: {
    selectedModels: string[];
    confirmWrites: boolean;
    pauseOnQuota: boolean;
  };
  providers: {
    openrouter?: { apiKey?: string };
    zen?: { apiKey?: string };
    google?: { apiKey?: string };
    custom?: { baseUrl?: string; apiKey?: string; label?: string };
    /** Ollama daemon — local models, no key (default http://127.0.0.1:11434). */
    ollama?: { baseUrl?: string };
  };
  /** free-models-only allowlist — client-only, user editable. Optional for web. */
  models?: {
    freeOnly?: boolean;
    allow?: string[];
    providers?: Record<string, ModelProviderId>;
  };
  ui: {
    density: "dense" | "comfortable";
    leftOpen: boolean;
    rightOpen: boolean;
  };
  workspace: { path: string };
}

export interface NoxAppInfo {
  name: string;
  version: string;
  electron: string;
  chrome: string;
  node: string;
  platform: string;
  packed: boolean;
  /** Custom scheme registered by the installer, e.g. `nox://`. */
  protocol: string;
  /** On-disk locations surfaced for support: log, logs dir, net log, crash dumps, asar. */
  paths: {
    log: string;
    logs: string;
    netLog: string;
    crashDumps: string;
    asar: string;
  };
}

/** Parsed `nox://` deep link. */
export interface NoxDeepLink {
  action: string;
  params: Record<string, string>;
  url: string;
}

/* --------------------------- real chat (desktop) ------------------- */

export interface NoxChatUsage {
  prompt: number;
  completion: number;
  estimated: boolean;
}

export interface NoxChatRequest {
  runId: string;
  provider: ModelProviderId;
  baseUrl?: string;
  apiKey: string;
  model: string;
  messages: { role: "user" | "assistant"; content: string }[];
  system?: string;
  workspace?: string;
  toolsEnabled?: boolean;
}

export interface NoxChatRunResult {
  ok: boolean;
  error?: string;
  usage?: { prompt: number; completion: number };
}

export type NoxChatEvent =
  | { runId: string; type: "phase"; phase: "text" | "tools" }
  | { runId: string; type: "delta"; text: string }
  | { runId: string; type: "activity"; item: import("../data/mock").ActivityItem }
  | {
      runId: string;
      type: "done";
      text: string;
      usage: NoxChatUsage;
      rounds: number;
      note?: string;
    }
  | { runId: string; type: "error"; message: string; aborted?: boolean };

export interface NoxPermission {
  id: string;
  runId: string;
  risk: PermissionRisk;
  tool: string;
  title: string;
  detail: string;
}

export interface NoxSessionMeta {
  id: string;
  title: string;
  updatedAt: number;
  turns: number;
}

export interface NoxSessionData {
  id: string;
  title?: string;
  updatedAt?: number;
  messages: ChatMsg[];
}

export interface NoxLogEntry {
  level: string;
  area: string;
  detail: string;
}

/* --------------------- workspace filesystem (desktop) -------------- */

/** One grep hit: "/"-relative path, 1-based line, clipped line text. */
export interface NoxSearchHit {
  file: string;
  line: number;
  text: string;
}

/** git status result — ok:false when not a repo / git unavailable. */
export interface NoxGitStatus {
  ok: boolean;
  branch: string;
  changes: import("../data/mock").GitChange[];
}

/* ------------------------ live model catalog ---------------------- */

/** Provider keys for a catalog fetch — only entries to fetch are sent. */
export interface NoxCatalogRequest {
  openrouter?: string;
  zen?: { apiKey: string };
  google?: string;
  custom?: { baseUrl?: string; apiKey?: string };
  ollama?: { baseUrl?: string };
}

export interface NoxCatalogResult {
  openrouter: import("../data/mock").ModelChip[];
  zen: import("../data/mock").ModelChip[];
  google: import("../data/mock").ModelChip[];
  custom: import("../data/mock").ModelChip[];
  ollama: import("../data/mock").ModelChip[];
  errors: Record<string, string>;
}

export interface NoxBridge {
  getConfig(): Promise<NoxConfig>;
  setConfig(partial: Partial<NoxConfig>): Promise<NoxConfig>;
  resetConfig(): Promise<NoxConfig>;
  getConfigPath(): Promise<string>;
  getAppInfo(): Promise<NoxAppInfo>;
  /** Restart the app (relaunch + exit) — used by the hang/crash recovery path. */
  relaunch(): Promise<boolean>;
  /** Drain deep links that arrived before the renderer subscribed. */
  consumeDeepLinks(): Promise<NoxDeepLink[]>;
  /** Live `nox://` links; returns an unsubscribe fn. */
  onDeepLink(cb: (link: NoxDeepLink) => void): () => void;

  chatRun(req: NoxChatRequest): Promise<NoxChatRunResult>;
  chatAbort(runId: string): Promise<boolean>;
  chatRespond(res: { id: string; allow: boolean; always: boolean }): Promise<boolean>;
  onChatEvent(cb: (ev: NoxChatEvent) => void): () => void;
  onPermission(cb: (p: NoxPermission) => void): () => void;

  sessionsList(): Promise<NoxSessionMeta[]>;
  sessionsLoad(id: string): Promise<NoxSessionData | null>;
  sessionsSave(data: {
    id: string;
    title?: string;
    messages: ChatMsg[];
  }): Promise<boolean>;
  /** Remove one session file (list-UI delete only — never touches the project). */
  sessionsDelete(id: string): Promise<boolean>;
  /** Rename one session on disk; messages untouched. */
  sessionsRename(id: string, title: string): Promise<boolean>;

  logWrite(entry: NoxLogEntry): Promise<void>;
  logRead(): Promise<string>;
  logClear(): Promise<boolean>;

  fetchCatalog(req: NoxCatalogRequest): Promise<NoxCatalogResult>;

  /** Real project tree for the Files pane → {nodes, truncated}. */
  fsTree(root: string): Promise<{ nodes: import("../data/mock").TreeNode[]; truncated: boolean }>;
  /** Workspace grep for the Search pane. */
  fsSearch(root: string, query: string): Promise<NoxSearchHit[]>;
  /** `git status` for the Changes pane — ok:false when not a repo. */
  fsChanges(root: string): Promise<NoxGitStatus>;

  pickFolder(): Promise<string | null>;
}
