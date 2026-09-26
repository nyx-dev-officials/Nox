import type { ModelProviderId, NoxConfig } from "../config/types";
import type { ModelChip } from "../data/mock";

export interface ResolvedModel {
  provider: ModelProviderId;
  baseUrl?: string;
  apiKey: string;
  model: string;
}

export const PROVIDER_LABELS: Record<ModelProviderId, string> = {
  openrouter: "OpenRouter",
  zen: "OpenCode Zen",
  google: "Google",
  custom: "Custom",
  ollama: "Ollama",
};

/** Rail section order + labels — the user-facing provider groups. */
export const RAIL_GROUPS: { id: string; label: string }[] = [
  { id: "openrouter", label: "OpenRouter" },
  { id: "zen", label: "OpenCode Zen" },
  { id: "google", label: "Google Gemini" },
  { id: "ollama", label: "Ollama local" },
  { id: "custom", label: "Custom" },
];

/** Derive a rail group for an untagged model id (static lists, allowlist). */
export function providerOf(id: string): string {
  if (id.startsWith("ollama/")) return "ollama";
  if (id.includes("gemini")) return "google";
  if (id.includes("/")) return "openrouter";
  return "other";
}

/* ------------------------- curated model lists -------------------------
   Membership source of truth — the user-approved list per provider.
   OpenRouter: these labels ∪ every live `free` row (label → id resolved,
   `id` = static fallback when the live label match misses).
   Zen + Google: static (ids verified against opencode.ai/zen 42-model
   list and the Google v1beta models API). Ollama: live, all local. */

export interface CuratedEntry {
  label: string;
  /** Resolved upstream id — used when the live label match misses. */
  id?: string;
}

export const CURATED_OR: CuratedEntry[] = [
  { label: "GLM 5.2 (free)", id: "z-ai/glm-5.2:free" },
  { label: "Inkling (free)", id: "thinkingmachines/inkling:free" },
  { label: "Inkling Small (free)", id: "thinkingmachines/inkling-small:free" },
  { label: "Laguna S 2.1 (free)", id: "poolside/laguna-s-2.1:free" },
  { label: "Laguna XS 2.1 (free)", id: "poolside/laguna-xs-2.1:free" },
  { label: "LFM2.5-2.6B (free)", id: "liquid/lfm-2.5-2.6b:free" },
  { label: "Ling 3.0 Flash Fin (free)", id: "inclusionai/ling-3.0-flash-fin:free" },
  { label: "Dots3-Note Preview (free)", id: "dots-studio/dots-3-note-preview:free" },
  { label: "Free Models Router", id: "openrouter/free" },
  { label: "Gemma 4 26B A4B (free)", id: "google/gemma-4-26b-a4b-it:free" },
  { label: "Gemma 4 31B (free)", id: "google/gemma-4-31b-it:free" },
  { label: "North Mini Code (free)", id: "cohere/north-mini-code:free" },
  { label: "Schematron V2 Small", id: "inference-net/schematron-v2-small" },
  { label: "Schematron V2 Turbo", id: "inference-net/schematron-v2-turbo" },
  { label: "Solar Mini 4", id: "upstage/solar-mini4" },
  { label: "Space Bunny Alpha", id: "stealth/space-bunny-alpha" },
  { label: "Ling 3.0 Flash Sante (free)", id: "inclusionai/ling-3.0-flash-sante:free" },
  { label: "Nano Banana Pro Preview (free)", id: "google/gemini-3-pro-image-preview" },
  { label: "Nemotron 3 Nano Omni (free)", id: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free" },
  { label: "Nemotron 3 Super (free)", id: "nvidia/nemotron-3-super-120b-a12b:free" },
  { label: "Nemotron 3 Ultra (free)", id: "nvidia/nemotron-3-ultra-550b-a55b:free" },
  { label: "Nemotron 3.5 Content Safety (free)", id: "nvidia/nemotron-3.5-content-safety:free" },
  { label: "Nemotron 3.5 Lightning (free)", id: "nvidia/nemotron-3.5-lightning:free" },
];

/** OpenCode Zen — free tier via opencode.ai/zen (ids from its /v1/models). */
export const CURATED_ZEN: ModelChip[] = [
  { id: "big-pickle", label: "Big Pickle", category: "coder", free: true, provider: "zen" },
  { id: "ling-3.0-flash-fin-free", label: "Ling 3.0 Flash Fin Free", category: "fast", free: true, provider: "zen" },
  { id: "mimo-v2.6-flash-free", label: "MiMo -V2.6-Flash Free", category: "fast", free: true, provider: "zen" },
  { id: "muse-spark-1.3-contributor-free", label: "Muse Spark 1.3 Free", category: "coder", free: true, provider: "zen" },
  { id: "nemotron-3-ultra-free", label: "Nemotron 3 Ultra Free", category: "reason", free: true, provider: "zen" },
  { id: "nemotron-3.5-lightning-free", label: "Nemotron 3.5 Lightning Free", category: "fast", free: true, provider: "zen" },
  { id: "space-bunny-free", label: "Space Bunny Free", category: "coder", free: true, provider: "zen" },
];

/** Google Gemini — ids verified against the v1beta models API. */
export const CURATED_GOOGLE: ModelChip[] = [
  { id: "deep-research-max-preview-04-2026", label: "Deep Research Max Preview", category: "reason", free: true, provider: "google" },
  { id: "deep-research-preview-04-2026", label: "Deep Research Preview", category: "reason", free: true, provider: "google" },
  { id: "gemini-2.5-computer-use-preview-10-2025", label: "Gemini 2.5 Computer Use Preview", category: "coder", free: true, provider: "google" },
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", category: "fast", free: true, provider: "google" },
  { id: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash Lite", category: "fast", free: true, provider: "google" },
  { id: "gemini-2.5-flash-preview-tts", label: "Gemini 2.5 Flash Preview TTS", category: "fast", free: true, provider: "google" },
  { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro", category: "reason", free: true, provider: "google" },
  { id: "gemini-embedding-2", label: "Gemini Embedding 2", category: "fast", free: true, provider: "google" },
  { id: "gemini-flash-lite-latest", label: "Gemini Flash-Lite Latest", category: "fast", free: true, provider: "google" },
  { id: "gemini-omni-flash-preview", label: "Gemini Omni Flash Preview", category: "fast", free: true, provider: "google" },
  { id: "gemini-pro-latest", label: "Gemini Pro Latest", category: "reason", free: true, provider: "google" },
  { id: "gemma-4-31b-it", label: "Gemma 4 31B", category: "coder", free: true, provider: "google" },
  { id: "lyria-3-pro-preview", label: "Lyria 3 Pro Preview", category: "vision", free: true, provider: "google" },
  { id: "gemini-2.5-flash-image", label: "Nano Banana", category: "vision", free: true, provider: "google" },
  { id: "gemini-3.1-flash-image", label: "Nano Banana 2", category: "vision", free: true, provider: "google" },
  { id: "gemini-3.1-flash-lite-image", label: "Nano Banana 2 Lite", category: "vision", free: true, provider: "google" },
  { id: "gemini-3-pro-image", label: "Nano Banana Pro", category: "vision", free: true, provider: "google" },
  { id: "veo-3.1-generate-preview", label: "Veo 3.1", category: "vision", free: true, provider: "google" },
  { id: "veo-3.1-fast-generate-preview", label: "Veo 3.1 fast", category: "vision", free: true, provider: "google" },
  { id: "veo-3.1-lite-generate-preview", label: "Veo 3.1 lite", category: "vision", free: true, provider: "google" },
  { id: "gemini-2.5-pro-preview-tts", label: "Gemini 2.5 Pro Preview TTS", category: "fast", free: true, provider: "google" },
  { id: "gemini-3-flash-preview", label: "Gemini 3 Flash Preview", category: "fast", free: true, provider: "google" },
  { id: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash Lite", category: "fast", free: true, provider: "google" },
  { id: "gemini-3.1-flash-live-preview", label: "Gemini 3.1 Flash Live Preview", category: "fast", free: true, provider: "google" },
  { id: "gemini-3.1-flash-tts-preview", label: "Gemini 3.1 Flash TTS Preview", category: "fast", free: true, provider: "google" },
  { id: "gemini-3.1-pro-preview", label: "Gemini 3.1 Pro Preview", category: "reason", free: true, provider: "google" },
  { id: "gemini-3.1-pro-preview-customtools", label: "Gemini 3.1 Pro Preview Custom Tools", category: "reason", free: true, provider: "google" },
  { id: "gemini-3.5-flash", label: "Gemini 3.5 Flash", category: "fast", free: true, provider: "google" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash Lite", category: "fast", free: true, provider: "google" },
  { id: "gemini-3.5-live-translate-preview", label: "Gemini 3.5 Live Translate Preview", category: "fast", free: true, provider: "google" },
  { id: "gemini-3.6-flash", label: "Gemini 3.6 Flash", category: "fast", free: true, provider: "google" },
  { id: "gemini-3.7-flash", label: "Gemini 3.7 Flash", category: "fast", free: true, provider: "google" },
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", category: "fast", free: true, provider: "google" },
  { id: "gemini-embedding-001", label: "Gemini Embedding 001", category: "fast", free: true, provider: "google" },
];

/** Normalize a display label for curated matching (drops "(free)" markers). */
export function normLabel(s: string): string {
  return s
    .toLowerCase()
    .replace(/\(free\)/g, " ")
    .replace(/\bfree\b/g, " ")
    .replace(/[^a-z0-9]+/g, "");
}

/**
 * Real free-tier model ids (desktop rail). OpenRouter `:free` + Google free tier.
 * Everything here is free — free-models-only is the default posture.
 */
export const REAL_MODELS: ModelChip[] = [
  {
    id: "deepseek/deepseek-chat-v3-0324:free",
    label: "DeepSeek V3",
    category: "coder",
    free: true,
  },
  {
    id: "deepseek/deepseek-r1:free",
    label: "DeepSeek R1",
    category: "reason",
    free: true,
  },
  {
    id: "meta-llama/llama-3.3-70b-instruct:free",
    label: "Llama 3.3 70B",
    category: "coder",
    free: true,
  },
  {
    id: "qwen/qwen3-235b-a22b:free",
    label: "Qwen3 235B",
    category: "coder",
    free: true,
  },
  {
    id: "mistralai/mistral-small-3.2-24b-instruct:free",
    label: "Mistral Small 3.2",
    category: "fast",
    free: true,
  },
  {
    id: "google/gemma-3-27b-it:free",
    label: "Gemma 3 27B",
    category: "fast",
    free: true,
  },
  {
    id: "moonshotai/kimi-k2:free",
    label: "Kimi K2",
    category: "reason",
    free: true,
  },
  {
    id: "nvidia/nemotron-nano-9b-v2:free",
    label: "Nemotron Nano 9B",
    category: "fast",
    free: true,
  },
  {
    id: "qwen/qwen2.5-vl-72b-instruct:free",
    label: "Qwen2.5 VL 72B",
    category: "vision",
    free: true,
  },
  { id: "gemini-2.0-flash", label: "Gemini 2.0 Flash", category: "fast", free: true },
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", category: "coder", free: true },
  { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro", category: "reason", free: true },
];

/** Rail list for desktop: catalog + user-added allowlist ids (Settings → Models). */
export function railModels(cfg?: NoxConfig | null): ModelChip[] {
  const allow = cfg?.models?.allow ?? [];
  const extras = allow
    .filter((id) => !REAL_MODELS.some((m) => m.id === id))
    .map(
      (id): ModelChip => ({
        id,
        label: id,
        category: "coder",
        free: cfg?.models?.freeOnly !== false,
      }),
    );
  return extras.length ? [...REAL_MODELS, ...extras] : REAL_MODELS;
}

function providerKey(
  provider: ModelProviderId,
  cfg: NoxConfig,
): string | undefined {
  if (provider === "ollama") return "ollama"; // local daemon needs no key
  if (provider === "custom") return cfg.providers.custom?.apiKey;
  return cfg.providers[provider]?.apiKey;
}

/**
 * Resolve a selected model id → provider + key for the desktop run.
 * Returns `{ error }` (inline, Settings-directed) when the key/url is missing.
 * `knownIds` = the live rail list (catalog + allowlist) — when provided it
 * replaces the static REAL_MODELS check.
 */
export function resolveModel(
  id: string,
  cfg: NoxConfig,
  knownIds?: string[],
  providerHint?: string,
): ResolvedModel | { error: string } {
  const p = cfg.providers ?? {};
  const custom = p.custom;
  const explicit = cfg.models?.providers?.[id];
  const hinted =
    providerHint && providerHint in PROVIDER_LABELS
      ? (providerHint as ModelProviderId)
      : undefined;
  const provider: ModelProviderId =
    explicit ??
    hinted ??
    (id.startsWith("ollama/")
      ? "ollama"
      : id.includes("gemini")
        ? "google"
        : id.includes("/")
          ? "openrouter"
          : custom?.baseUrl
            ? "custom"
            : p.openrouter?.apiKey
              ? "openrouter"
              : p.zen?.apiKey
                ? "zen"
                : p.google?.apiKey
                  ? "google"
                  : "custom");

  const label = PROVIDER_LABELS[provider];

  // free-models-only allowlist (client-only, fully free to edit)
  if (cfg.models?.freeOnly !== false) {
    const allow = cfg.models?.allow ?? [];
    const known =
      knownIds ?? [...REAL_MODELS.map((m) => m.id), ...allow];
    if (!known.includes(id)) {
      return {
        error: `Model "${id}" is not in the free-model allowlist — Settings → Models.`,
      };
    }
  }

  const apiKey = providerKey(provider, cfg);
  if (!apiKey) {
    return { error: `No API key for ${label} — add it in Settings → Providers.` };
  }
  if (provider === "custom" && !custom?.baseUrl) {
    return { error: "No base URL for the custom provider — Settings → Providers." };
  }
  return {
    provider,
    baseUrl:
      provider === "custom"
        ? custom?.baseUrl
        : provider === "ollama"
          ? p.ollama?.baseUrl || "http://127.0.0.1:11434"
          : undefined,
    apiKey,
    model: id.startsWith("ollama/") ? id.slice("ollama/".length) : id,
  };
}
