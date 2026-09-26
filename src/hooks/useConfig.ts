import { useCallback, useEffect, useState } from "react";
import type { NoxAppInfo, NoxConfig } from "../config/types";
import { DEFAULT_CONFIG } from "../config/defaults";
import { getAppInfo, getConfig, getConfigPath, resetConfig, setConfig } from "../config/store";

export function useConfig() {
  const [config, setLocal] = useState<NoxConfig>(DEFAULT_CONFIG);
  const [path, setPath] = useState("");
  const [info, setInfo] = useState<NoxAppInfo | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [cfg, p, i] = await Promise.all([getConfig(), getConfigPath(), getAppInfo()]);
      if (cancelled) return;
      setLocal(cfg);
      setPath(p);
      setInfo(i);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const update = useCallback(async (partial: Partial<NoxConfig>) => {
    const next = await setConfig(partial);
    setLocal(next);
    return next;
  }, []);

  const reset = useCallback(async () => {
    const next = await resetConfig();
    setLocal(next);
    return next;
  }, []);

  return { config, update, reset, ready, path, info };
}
