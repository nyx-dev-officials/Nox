import { useCallback, useEffect, useState } from "react";
import { QUOTA } from "../data/mock";
import type { QuotaRow } from "../data/mock";

export function useQuota() {
  const [rows, setRows] = useState<QuotaRow[]>(() => QUOTA.map((r) => ({ ...r })));

  const drain = useCallback((amount = 1) => {
    setRows((prev) =>
      prev.map((r, i) =>
        i % 2 === 0
          ? { ...r, used: Math.min(r.limit, r.used + amount * (1 + (i % 3))) }
          : r,
      ),
    );
  }, []);

  /**
   * Real usage from provider responses (desktop): tokens land in a per-provider
   * tok row (`r-OpenRouter` …) — mock req rows stay untouched.
   */
  const credit = useCallback(
    (provider: string, prompt: number, completion: number) => {
      const tokens = Math.max(0, prompt) + Math.max(0, completion);
      if (!tokens) return;
      const id = `r-${provider}`;
      setRows((prev) => {
        const hit = prev.find((r) => r.id === id);
        if (hit) {
          return prev.map((r) =>
            r.id === id ? { ...r, used: Math.min(r.limit, r.used + tokens) } : r,
          );
        }
        return [
          ...prev,
          { id, provider, used: tokens, limit: 2_000_000, unit: "tok" as const },
        ];
      });
    },
    []);

  const paused = rows.some((r) => r.used >= r.limit * 0.92);

  return { rows, drain, credit, paused };
}

export function useDensity() {
  const [density, setDensity] = useState<"dense" | "comfortable">("dense");

  useEffect(() => {
    document.documentElement.setAttribute("data-density", density);
  }, [density]);

  const toggle = useCallback(() => {
    setDensity((d) => (d === "dense" ? "comfortable" : "dense"));
  }, []);

  return { density, toggle };
}

export function usePanels() {
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);

  return {
    leftOpen,
    rightOpen,
    toggleLeft: useCallback(() => setLeftOpen((v) => !v), []),
    toggleRight: useCallback(() => setRightOpen((v) => !v), []),
  };
}
