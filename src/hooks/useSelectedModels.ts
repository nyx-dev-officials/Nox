import { useCallback, useEffect, useState } from "react";
import { getConfig, setConfig } from "../config/store";

/** Single source of truth for unlimited multi-model selection. */
export function useSelectedModels() {
  const [selected, setSelected] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    void getConfig().then((cfg) => {
      if (cancelled) return;
      const ids = cfg.agents?.selectedModels;
      setSelected(Array.isArray(ids) ? ids : []);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = prev.includes(id)
        ? prev.filter((x) => x !== id)
        : [...prev, id];
      void getConfig().then((cfg) =>
        setConfig({ agents: { ...cfg.agents, selectedModels: next } }),
      );
      return next;
    });
  }, []);

  const replace = useCallback((ids: string[]) => {
    setSelected(ids);
    void getConfig().then((cfg) =>
      setConfig({ agents: { ...cfg.agents, selectedModels: ids } }),
    );
  }, []);

  return { selected, toggle, replace };
}
