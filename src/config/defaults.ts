import type { NoxConfig } from "./types";

export const CONFIG_VERSION = 2;

export const DEFAULT_CONFIG: NoxConfig = {
  version: CONFIG_VERSION,
  brand: "NOX",
  agents: {
    selectedModels: ["qwen-coder", "deepseek-r"],
    confirmWrites: true,
    pauseOnQuota: true,
  },
  providers: {},
  ui: { density: "dense", leftOpen: true, rightOpen: true },
  workspace: { path: "~/code/nox" },
};

/** Bumped from v1 — drops cascade/turn slots from storage. */
const STORAGE_KEY = "nox-config-v2";

function isBrowser(): boolean {
  return typeof window !== "undefined" && !("nox" in window);
}

export function readLocalConfig(): NoxConfig {
  if (!isBrowser()) return structuredClone(DEFAULT_CONFIG);
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_CONFIG);
    return deepMerge(structuredClone(DEFAULT_CONFIG), JSON.parse(raw) as Partial<NoxConfig>);
  } catch {
    return structuredClone(DEFAULT_CONFIG);
  }
}

export function writeLocalConfig(next: NoxConfig): NoxConfig {
  const merged = deepMerge(structuredClone(DEFAULT_CONFIG), next);
  merged.version = CONFIG_VERSION;
  if (isBrowser()) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  }
  return merged;
}

export function deepMerge<T>(base: T, patch: unknown): T {
  // null/undefined = "no field" → keep base. Scalars and arrays REPLACE base
  // (returning base here silently dropped every config edit).
  if (patch === null || patch === undefined) return base;
  if (typeof patch !== "object" || Array.isArray(patch)) return patch as T;
  if (Array.isArray(base) || base === null || typeof base !== "object") {
    return patch as T;
  }
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
    out[k] = deepMerge((base as Record<string, unknown>)[k], v);
  }
  return out as T;
}
