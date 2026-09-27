import type { NoxAppInfo, NoxConfig, NoxBridge } from "./types";
import { DEFAULT_CONFIG, readLocalConfig, writeLocalConfig } from "./defaults";

function bridge(): NoxBridge | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & { nox?: NoxBridge };
  return w.nox ?? null;
}

/** Direct bridge access (real chat, sessions, logs) — desktop only, null on web. */
export function getBridge(): NoxBridge | null {
  return bridge();
}

export function isDesktop(): boolean {
  return bridge() !== null;
}

export async function getConfig(): Promise<NoxConfig> {
  const b = bridge();
  if (b) return b.getConfig();
  return readLocalConfig();
}

export async function setConfig(partial: Partial<NoxConfig>): Promise<NoxConfig> {
  const b = bridge();
  if (b) return b.setConfig(partial);
  const current = readLocalConfig();
  return writeLocalConfig({ ...current, ...partial });
}

export async function resetConfig(): Promise<NoxConfig> {
  const b = bridge();
  if (b) return b.resetConfig();
  return writeLocalConfig(structuredClone(DEFAULT_CONFIG));
}

export async function getConfigPath(): Promise<string> {
  const b = bridge();
  if (b) return b.getConfigPath();
  return "localStorage:nox-config-v1";
}

export async function getAppInfo(): Promise<NoxAppInfo> {
  const b = bridge();
  if (b) return b.getAppInfo();
  return {
    name: "NOX",
    version: "0.1.0",
    electron: "—",
    chrome: "—",
    node: "—",
    platform: typeof navigator !== "undefined" ? navigator.platform : "web",
    packed: false,
    protocol: "nox://",
    paths: { log: "—", logs: "—", netLog: "—", crashDumps: "—", asar: "—" },
  };
}
