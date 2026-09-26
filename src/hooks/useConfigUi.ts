import { useCallback, useEffect, useState } from "react";
import type { NoxConfig } from "../config/types";
import { DEFAULT_CONFIG } from "../config/defaults";
import { getConfig, setConfig } from "../config/store";

/** Persist density / panels / agents / workspace into config. */
export function useConfigUi() {
  const [config, setConfigState] = useState<NoxConfig>(DEFAULT_CONFIG);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void getConfig().then((cfg) => {
      if (cancelled) return;
      setConfigState(cfg);
      document.documentElement.setAttribute("data-density", cfg.ui.density);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const patchUi = useCallback(
    async (patch: Partial<NoxConfig["ui"]>) => {
      const next = await setConfig({ ui: { ...config.ui, ...patch } });
      setConfigState(next);
      if (patch.density) {
        document.documentElement.setAttribute("data-density", next.ui.density);
      }
      return next;
    },
    [config.ui],
  );

  const patchAgents = useCallback(
    async (patch: Partial<NoxConfig["agents"]>) => {
      const next = await setConfig({ agents: { ...config.agents, ...patch } });
      setConfigState(next);
      return next;
    },
    [config.agents],
  );

  const patchProviders = useCallback(
    async (patch: NoxConfig["providers"]) => {
      const next = await setConfig({ providers: { ...config.providers, ...patch } });
      setConfigState(next);
      return next;
    },
    [config.providers],
  );

  const patchWorkspace = useCallback(
    async (patch: Partial<NoxConfig["workspace"]>) => {
      const next = await setConfig({ workspace: { ...config.workspace, ...patch } });
      setConfigState(next);
      return next;
    },
    [config.workspace],
  );

  /** Free-model allowlist + provider routing (desktop rail reads this). */
  const patchModels = useCallback(
    async (patch: Partial<NonNullable<NoxConfig["models"]>>) => {
      const next = await setConfig({
        models: { ...config.models, ...patch },
      });
      setConfigState(next);
      return next;
    },
    [config.models],
  );

  return {
    config,
    ready,
    patchUi,
    patchAgents,
    patchProviders,
    patchWorkspace,
    patchModels,
  };
}
