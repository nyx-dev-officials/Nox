import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ActivityItem,
  ChatMsg,
  ContextItem,
  DebatePhase,
  DebateTurn,
  PermissionRequest,
  RunMode,
} from "../data/mock";
import { CANNED_REPLIES, SEED_MESSAGES } from "../data/mock";
import type { NoxChatEvent, NoxPermission } from "../config/types";
import { getBridge, getConfig, isDesktop } from "../config/store";
import { clampProse, debateSystem, PHASE_CAPS, phaseDirective, systemFor } from "../lib/prompt";
import { PROVIDER_LABELS, resolveModel } from "../lib/models";

const SEED_ACTIVITY: ActivityItem[] = [
  {
    id: "s1",
    kind: "thought",
    label: "Thought for 1s",
    status: "done",
    detail:
      "Quota exhaustion should pause the turn, not silently fail over.\nPlan: guard in routeTurn, surface confirm UI.",
  },
  {
    id: "s2",
    kind: "read",
    label: "Read src/lib/router.ts",
    status: "done",
    detail: "read_file path=src/lib/router.ts lines=1-120",
  },
  {
    id: "s3",
    kind: "edit",
    label: "Edited router.ts · +6 −3",
    status: "done",
    detail:
      "+ export function pauseOnQuota(rows: QuotaRow[]) {\n+   return rows.some((r) => r.used >= r.limit);\n+ }",
  },
  {
    id: "s4",
    kind: "tool",
    label: "Ran npm run typecheck",
    status: "done",
    detail: "$ npm run typecheck\n✓ tsc -b — no errors",
  },
  {
    id: "s5",
    kind: "done",
    label: "Worked for 4s",
    status: "done",
  },
];

const ALWAYS_KEY = "nox-always-allow";

function loadAlways(): Set<string> {
  try {
    const raw = localStorage.getItem(ALWAYS_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveAlways(set: Set<string>) {
  try {
    localStorage.setItem(ALWAYS_KEY, JSON.stringify([...set]));
  } catch {
    /* ignore quota / private mode */
  }
}

/**
 * Adaptive stream pacing: large outputs get bigger chunks + shorter ticks
 * so long model replies finish fast without looking like a paste.
 */
function streamPace(i: number, total: number): { step: number; delay: number } {
  const remaining = total - i;
  if (remaining > 2400) return { step: 48, delay: 4 };
  if (remaining > 1200) return { step: 24, delay: 6 };
  if (remaining > 600) return { step: 12, delay: 8 };
  if (remaining > 240) return { step: 6, delay: 10 };
  if (remaining > 80) return { step: 3, delay: 12 };
  return { step: 2, delay: 16 };
}

interface UseSessionOpts {
  /** Real usage (tokens) from provider responses → quota. Desktop only. */
  onUsage?: (provider: string, prompt: number, completion: number) => void;
  /** Live rail list (catalog + allowlist) — the send gate allows these ids. */
  modelList?: import("../data/mock").ModelChip[];
}

/** Per-run routing metadata for an active debate step (keyed by runId). */
interface DebateMeta {
  phase: DebatePhase;
  /** Display label of the speaking model. */
  model: string;
  /** Provider label — usage + logs. */
  provider: string;
  /** The finale's last step — commits as THE final answer message. */
  isFinal: boolean;
  /** Sequential steps stream into the bubble; parallel steps stay silent. */
  showStream: boolean;
  /** Tool activity gathered during this step — attached on commit. */
  activity: ActivityItem[];
}

export function useSession(opts?: UseSessionOpts) {
  const [real] = useState(() => isDesktop());
  const [messages, setMessages] = useState<ChatMsg[]>(() =>
    real
      ? []
      : SEED_MESSAGES.map((m) =>
          m.role === "assistant" ? { ...m, activity: SEED_ACTIVITY } : m,
        ),
  );
  const [draft, setDraft] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [activeActivity, setActiveActivity] = useState<ActivityItem[]>([]);
  const [streamText, setStreamText] = useState("");
  const [permission, setPermission] = useState<PermissionRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [alwaysAllow, setAlwaysAllow] = useState<Set<string>>(loadAlways);
  const [runMode, setRunMode] = useState<RunMode>("normal");
  const timers = useRef<number[]>([]);
  const alwaysRef = useRef(alwaysAllow);
  const runModeRef = useRef(runMode);
  const optsRef = useRef(opts);

  /* ---------------- desktop refs (source of truth for events) -------- */
  const runIdRef = useRef<string | null>(null);
  const permIdRef = useRef<string | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  /** Renamed-session title — survives persist() (which would re-derive it). */
  const titleRef = useRef<string | null>(null);
  const messagesRef = useRef<ChatMsg[]>(messages);
  const streamTextRef = useRef("");
  const activityRef = useRef<ActivityItem[]>([]);
  const sendMeta = useRef<{ provider: string; model: string } | null>(null);

  /* ------------- multi-model discussion (debate) refs ---------------- */
  /** Active debate steps — event routing key is the step runId. */
  const debateRuns = useRef(new Map<string, DebateMeta>());
  const debateTurns = useRef<DebateTurn[]>([]);
  const debateCardId = useRef<string | null>(null);
  /** Set when the user aborts (session switch / undo) — the orchestrator stops. */
  const debateAbort = useRef(false);
  /** One permission dialog at a time — parallel steps queue behind it. */
  const permQueue = useRef<NoxPermission[]>([]);
  const permActive = useRef(false);

  useEffect(() => {
    alwaysRef.current = alwaysAllow;
  }, [alwaysAllow]);

  useEffect(() => {
    runModeRef.current = runMode;
  }, [runMode]);

  useEffect(() => {
    optsRef.current = opts;
  });

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const clearTimers = useCallback(() => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  /* --------------------------- persistence --------------------------- */

  /** Save the session (opencode-style JSON on disk) — desktop only. */
  const persist = useCallback((msgs: ChatMsg[]) => {
    const b = getBridge();
    const id = sessionIdRef.current;
    if (!b || !id) return;
    const first = msgs.find((m) => m.role === "user");
    const title = titleRef.current || (first?.text ? first.text.slice(0, 48) : "Untitled");
    // blob: URLs die on reload — strip them before hitting disk
    const clean = msgs.map((m) =>
      m.attachments?.some((a) => a.url?.startsWith("blob:"))
        ? {
            ...m,
            attachments: m.attachments.map((a) =>
              a.url?.startsWith("blob:") ? { ...a, url: undefined } : a,
            ),
          }
        : m,
    );
    void b.sessionsSave({ id, title, messages: clean });
  }, []);

  /** Push the accumulated debate turns into the card message. */
  const commitTurns = useCallback(() => {
    const id = debateCardId.current;
    if (!id) return;
    const turns = [...debateTurns.current];
    const next = messagesRef.current.map((m) =>
      m.id === id ? { ...m, debate: turns } : m,
    );
    messagesRef.current = next;
    setMessages(next);
    persist(next);
  }, [persist]);

  const pushSystem = useCallback(
    (text: string) => {
      const msg: ChatMsg = {
        id: `w-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: "system",
        text,
      };
      const next = [...messagesRef.current, msg];
      messagesRef.current = next;
      setMessages(next);
      persist(next);
    },
    [persist],
  );

  /* ------------------- desktop: chat events / permissions ------------- */

  /** Events from an active debate step — turns land in the card, the finale's last step becomes the final answer. */
  const handleDebateEvent = useCallback(
    (ev: NoxChatEvent, meta: DebateMeta) => {
      if (ev.type === "phase") return;

      if (ev.type === "delta") {
        if (meta.showStream) {
          streamTextRef.current += ev.text;
          setStreamText(streamTextRef.current);
        }
        return;
      }

      if (ev.type === "activity") {
        const arr = meta.activity;
        const i = arr.findIndex((x) => x.id === ev.item.id);
        if (i < 0) arr.push(ev.item);
        else arr[i] = ev.item;
        if (meta.showStream) {
          const cur = activityRef.current;
          const j = cur.findIndex((x) => x.id === ev.item.id);
          const next =
            j < 0
              ? [...cur, ev.item]
              : cur.map((x, k) => (k === j ? ev.item : x));
          activityRef.current = next;
          setActiveActivity(next);
        }
        return;
      }

      // done | error — retire this step
      debateRuns.current.delete(ev.runId);
      const streamed = streamTextRef.current;
      if (meta.showStream) {
        streamTextRef.current = "";
        setStreamText("");
        activityRef.current = [];
        setActiveActivity([]);
      }

      const commitFinal = (text: string, activity: ActivityItem[]) => {
        const msg: ChatMsg = {
          id: `a-${Date.now()}`,
          role: "assistant",
          text,
          activity: activity.length ? activity : undefined,
        };
        const next = [...messagesRef.current, msg];
        messagesRef.current = next;
        setMessages(next);
        persist(next);
        setStreaming(false);
      };

      if (ev.type === "done") {
        const text = (
          meta.showStream
            ? streamed || ev.text
            : ev.text
        ).trim();
        if (ev.note) {
          meta.activity.push({
            id: `n-${ev.runId}`,
            kind: "done",
            label: ev.note,
            status: "done",
          });
        }
        optsRef.current?.onUsage?.(
          meta.provider,
          ev.usage.prompt,
          ev.usage.completion,
        );
        void getBridge()?.logWrite({
          level: "INFO",
          area: "ui",
          detail: `debate ${meta.phase} · ${meta.model} → done · ${ev.usage.prompt}+${ev.usage.completion} tok${ev.usage.estimated ? " (est)" : ""}`,
        });
        if (meta.isFinal) {
          commitFinal(
            clampProse(text || "(no output)", PHASE_CAPS[meta.phase] ?? 150),
            meta.activity,
          );
          return;
        }
        debateTurns.current.push({
          id: ev.runId,
          phase: meta.phase,
          model: meta.model,
          provider: meta.provider,
          text: clampProse(text || "(no output)", PHASE_CAPS[meta.phase] ?? 120) || "(no output)",
          status: "ok",
          activity: meta.activity.length ? meta.activity : undefined,
        });
        commitTurns();
        return;
      }

      // error — skip + note, the discussion continues (abort stops the orchestrator)
      const partial = meta.showStream ? streamed.trim() : "";
      void getBridge()?.logWrite({
        level: ev.aborted ? "WARN" : "ERROR",
        area: "ui",
        detail: `debate ${meta.phase} · ${meta.model} → ${ev.aborted ? "aborted" : ev.message}`,
      });
      if (ev.aborted) {
        debateAbort.current = true;
        return;
      }
      if (meta.isFinal) {
        const fallback = [...debateTurns.current]
          .reverse()
          .find((t) => t.phase === "finale" && t.status === "ok");
        commitFinal(
          fallback
            ? fallback.text
            : `Final synthesis failed: ${ev.message} — full transcript is in the debate card.`,
          meta.activity,
        );
        return;
      }
      debateTurns.current.push({
        id: ev.runId,
        phase: meta.phase,
        model: meta.model,
        provider: meta.provider,
        text: partial || `⚠ skipped — ${ev.message}`,
        status: "failed",
      });
      commitTurns();
    },
    [persist, commitTurns],
  );

  const handleEvent = useCallback((ev: NoxChatEvent) => {
    const debateMeta = debateRuns.current.get(ev.runId);
    if (debateMeta) {
      handleDebateEvent(ev, debateMeta);
      return;
    }
    if (ev.runId !== runIdRef.current) return;

    if (ev.type === "phase") return;

    if (ev.type === "delta") {
      streamTextRef.current += ev.text;
      setStreamText(streamTextRef.current);
      return;
    }

    if (ev.type === "activity") {
      const cur = activityRef.current;
      const i = cur.findIndex((x) => x.id === ev.item.id);
      const next =
        i < 0
          ? [...cur, ev.item]
          : cur.map((x, j) => (j === i ? ev.item : x));
      activityRef.current = next;
      setActiveActivity(next);
      return;
    }

    if (ev.type === "done") {
      const text = streamTextRef.current || ev.text;
      const items = [...activityRef.current];
      if (ev.note) {
        items.push({
          id: `n-${Date.now()}`,
          kind: "done",
          label: ev.note,
          status: "done",
        });
      }
      const msg: ChatMsg = {
        id: `a-${Date.now()}`,
        role: "assistant",
        text: text || (items.length ? "Done." : "(no output)"),
        activity: items.length ? items : undefined,
      };
      const next = [...messagesRef.current, msg];
      messagesRef.current = next;
      setMessages(next);
      streamTextRef.current = "";
      setStreamText("");
      activityRef.current = [];
      setActiveActivity([]);
      setStreaming(false);
      runIdRef.current = null;
      optsRef.current?.onUsage?.(
        sendMeta.current?.provider ?? "unknown",
        ev.usage.prompt,
        ev.usage.completion,
      );
      persist(next);
      void getBridge()?.logWrite({
        level: "INFO",
        area: "ui",
        detail: `done ${sendMeta.current?.model ?? "?"} · ${ev.rounds} round(s) · ${ev.usage.prompt}+${ev.usage.completion} tok${ev.usage.estimated ? " (est)" : ""}`,
      });
      return;
    }

    // error
    const partial = streamTextRef.current;
    if (partial) {
      const msg: ChatMsg = {
        id: `a-${Date.now()}`,
        role: "assistant",
        text: partial,
        activity: activityRef.current.length ? activityRef.current : undefined,
      };
      const next = [...messagesRef.current, msg];
      messagesRef.current = next;
      setMessages(next);
    }
    streamTextRef.current = "";
    setStreamText("");
    activityRef.current = [];
    setActiveActivity([]);
    setStreaming(false);
    runIdRef.current = null;
    if (!ev.aborted) {
      setError(ev.message);
      void getBridge()?.logWrite({
        level: "ERROR",
        area: "ui",
        detail: `run error: ${ev.message}`,
      });
    }
  }, [persist, handleDebateEvent]);

  const showPermission = useCallback((p: NoxPermission) => {
    permActive.current = true;
    permIdRef.current = p.id;
    setPermission({
      id: p.id,
      risk: p.risk,
      tool: p.tool,
      title: p.title,
      detail: p.detail,
    });
  }, []);

  /** Close the current dialog and surface the next queued one, if any. */
  const dequeuePermission = useCallback(() => {
    permActive.current = false;
    setPermission(null);
    const next = permQueue.current.shift();
    if (next) showPermission(next);
  }, [showPermission]);

  const handlePermission = useCallback(
    (p: NoxPermission) => {
      const active =
        p.runId === runIdRef.current || debateRuns.current.has(p.runId);
      if (!active) return;
      const remembered = alwaysRef.current.has(p.tool);
      const autonomous = runModeRef.current === "autonomous";
      const auto = remembered || (autonomous && p.risk !== "high");
      if (auto) {
        void getBridge()?.chatRespond({ id: p.id, allow: true, always: false });
        pushSystem(
          `${p.title} — allowed${remembered ? " · always allow" : autonomous ? " · Autonomous" : ""}.`,
        );
        return;
      }
      // parallel debate steps: only one dialog at a time — queue the rest
      if (permActive.current) {
        permQueue.current.push(p);
        return;
      }
      showPermission(p);
    },
    [pushSystem, showPermission],
  );

  useEffect(() => {
    if (!real) return;
    const b = getBridge();
    if (!b) return;
    const offEvent = b.onChatEvent(handleEvent);
    const offPerm = b.onPermission(handlePermission);
    return () => {
      offEvent();
      offPerm();
    };
  }, [real, handleEvent, handlePermission]);

  const clearError = useCallback(() => setError(null), []);

  const approvePermission = useCallback(
    (always: boolean) => {
      if (!permission) return;
      if (always && permission.risk !== "high") {
        setAlwaysAllow((prev) => {
          const next = new Set(prev);
          next.add(permission.tool);
          saveAlways(next);
          return next;
        });
      }
      const note = always
        ? `Allowed ${permission.tool} · always allow saved.`
        : `Allowed ${permission.tool} · once.`;
      if (real) {
        const id = permIdRef.current;
        permIdRef.current = null;
        if (id) void getBridge()?.chatRespond({ id, allow: false, always: false });
        pushSystem(note);
        dequeuePermission();
        return;
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `w-${Date.now()}`,
          role: "system",
          text: note,
        },
      ]);
      setPermission(null);
    },
    [permission, real, pushSystem, dequeuePermission],
  );

  const rejectPermission = useCallback(() => {
    if (!permission) return;
    const note = `Denied ${permission.tool}. Nothing ran.`;
    if (real) {
      const id = permIdRef.current;
      permIdRef.current = null;
      if (id) void getBridge()?.chatRespond({ id, allow: false, always: false });
      pushSystem(note);
      setPermission(null);
      return;
    }
    setMessages((prev) => [
      ...prev,
      {
        id: `w-${Date.now()}`,
        role: "system",
        text: note,
      },
    ]);
    setPermission(null);
  }, [permission, real, pushSystem]);

  /** Stop every in-flight run (single or debate) and drop late events. */
  const abortActiveRuns = useCallback(() => {
    const b = getBridge();
    debateAbort.current = true;
    for (const id of debateRuns.current.keys()) void b?.chatAbort(id);
    debateRuns.current.clear();
    permQueue.current = [];
    permActive.current = false;
    permIdRef.current = null;
    if (runIdRef.current) {
      void b?.chatAbort(runIdRef.current);
      runIdRef.current = null;
    }
    debateCardId.current = null;
    debateTurns.current = [];
  }, []);

  /**
   * Running-button interrupt: stop the current response in its tracks.
   * Events after abort are dropped (runIdRef/debateRuns are nulled), so the
   * UI must be reset here — never wait for an aborted event that won't land.
   */
  const interrupt = useCallback(() => {
    clearTimers();
    if (real) {
      void getBridge()?.logWrite({
        level: "WARN",
        area: "ui",
        detail: "interrupted by user",
      });
      abortActiveRuns();
    }
    streamTextRef.current = "";
    activityRef.current = [];
    setStreamText("");
    setActiveActivity([]);
    setPermission(null);
    permActive.current = false;
    permQueue.current = [];
    permIdRef.current = null;
    setStreaming(false);
  }, [clearTimers, real, abortActiveRuns]);

  /** Keep a user-renamed session title across future persist() calls. */
  const setTitle = useCallback((t: string) => {
    titleRef.current = t;
  }, []);

  /** Load a session's messages from disk (desktop) / no-op on web. */
  const openSession = useCallback(
    (id: string) => {
      sessionIdRef.current = id;
      titleRef.current = null;
      if (!real) return;
      const b = getBridge();
      if (!b) return;
      abortActiveRuns();
      streamTextRef.current = "";
      activityRef.current = [];
      setStreamText("");
      setActiveActivity([]);
      setStreaming(false);
      setPermission(null);
      setError(null);
      setDraft("");
      void b.sessionsLoad(id).then((data) => {
        if (sessionIdRef.current !== id) return; // switched away mid-load
        const msgs = Array.isArray(data?.messages) ? data.messages : [];
        titleRef.current = data?.title || null;
        messagesRef.current = msgs;
        setMessages(msgs);
      });
    },
    [real, abortActiveRuns],
  );

  const newSession = useCallback(() => {
    clearTimers();
    titleRef.current = null;
    if (real) {
      abortActiveRuns();
      streamTextRef.current = "";
      activityRef.current = [];
      messagesRef.current = [];
      setError(null);
    }
    setMessages([]);
    setDraft("");
    setStreamText("");
    setActiveActivity([]);
    setStreaming(false);
    setPermission(null);
  }, [clearTimers, real, abortActiveRuns]);

  /**
   * Roll chat back to just before the chosen user prompt.
   * Restores that prompt (and its attachments) into the composer draft.
   */
  const undoTo = useCallback(
    (messageId: string): ContextItem[] | undefined => {
      clearTimers();
      setStreaming(false);
      setStreamText("");
      setActiveActivity([]);
      setPermission(null);
      if (real) {
        streamTextRef.current = "";
        activityRef.current = [];
        abortActiveRuns();
      }

      const idx = messages.findIndex((m) => m.id === messageId);
      if (idx < 0 || messages[idx]?.role !== "user") return undefined;
      const target = messages[idx]!;
      const next = messages.slice(0, idx);
      messagesRef.current = next;
      setMessages(next);
      if (real) persist(next);
      setDraft(target.text === "Attached context" ? "" : target.text);
      return target.attachments;
    },
    [clearTimers, messages, real, persist, abortActiveRuns],
  );

  /* ----------------------------- real send ---------------------------- */

  const sendReal = useCallback(
    async (text: string, attachments: ContextItem[] | undefined, modelId?: string) => {
      const b = getBridge();
      if (!b) return;
      setError(null);
      // "Always ask": no model slotted → no run. Draft survives so nothing is lost.
      if (!modelId) {
        setError("Pick a model first — open Models (bottom-right) and slot one in.");
        return;
      }
      const cfg = await getConfig();
      const ml = optsRef.current?.modelList;
      const knownIds = ml?.map((m) => m.id);
      const providerHint = ml?.find((m) => m.id === modelId)?.provider;
      const resolved = resolveModel(modelId, cfg, knownIds, providerHint);
      if ("error" in resolved) {
        setError(resolved.error);
        return;
      }

      const ts = Date.now();
      const runId = `r-${ts.toString(36)}`;
      const userMsg: ChatMsg = {
        id: `u-${ts}`,
        role: "user",
        text: text || "Attached context",
        attachments: attachments?.length ? attachments : undefined,
      };
      const next = [...messagesRef.current, userMsg];
      messagesRef.current = next;
      setMessages(next);
      setDraft("");
      setStreaming(true);
      setPermission(null);
      permIdRef.current = null;
      streamTextRef.current = "";
      setStreamText("");
      activityRef.current = [
        {
          id: `t-${ts}`,
          kind: "thought",
          label: "Thinking…",
          status: "running",
          detail: `${PROVIDER_LABELS[resolved.provider]} · ${resolved.model}`,
        },
      ];
      setActiveActivity(activityRef.current);
      persist(next);
      void b.logWrite({
        level: "INFO",
        area: "ui",
        detail: `send ${runId} · ${resolved.provider} · ${resolved.model} · workspace=${cfg.workspace.path}`,
      });

      const history = next
        .filter((m) => m.role !== "system")
        .map((m) => ({
          role: m.role as "user" | "assistant",
          content: m.attachments?.length
            ? `${m.text}\n[attached: ${m.attachments.map((a) => a.label).join(", ")}]`
            : m.text,
        }))
        .filter((m) => m.content.trim().length > 0);

      runIdRef.current = runId;
      sendMeta.current = {
        provider: PROVIDER_LABELS[resolved.provider],
        model: resolved.model,
      };
      try {
        const res = await b.chatRun({
          runId,
          provider: resolved.provider,
          baseUrl: resolved.baseUrl,
          apiKey: resolved.apiKey,
          model: resolved.model,
          messages: history,
          system: systemFor(),
          workspace: cfg.workspace.path,
          toolsEnabled: true,
        });
        // safety net — events normally already surfaced the failure
        if (res && !res.ok && res.error && runIdRef.current === runId) {
          setError(res.error);
          setStreaming(false);
          runIdRef.current = null;
        }
      } catch (err) {
        if (runIdRef.current === runId) {
          const msg = err instanceof Error ? err.message : String(err);
          setError(msg);
          setStreaming(false);
          runIdRef.current = null;
          void b.logWrite({ level: "ERROR", area: "ui", detail: `chatRun: ${msg}` });
        }
      }
    },
    [persist],
  );

  /**
   * Multi-model discussion — the 4-turn protocol (hardcoded in asar):
   * exactly 2 models, 4 turns total, strictly sequential:
   * 1 ANSWER   model A replies to the user (parallel proposals are gone — brevity won)
   * 2 CRITIQUE model B attacks that answer
   * 3 FIX      model A rewrites its answer with valid critiques applied
   * 4 FINALE   model B merges into THE final answer (its output is the message)
   * Failures: skip + note, the discussion continues. Tools everywhere.
   */
  const sendDiscussion = useCallback(
    async (
      text: string,
      attachments: ContextItem[] | undefined,
      modelIds: string[],
    ) => {
      const b = getBridge();
      if (!b) return;
      setError(null);
      const cfg = await getConfig();
      const ml = optsRef.current?.modelList;
      const knownIds = ml?.map((m) => m.id);

      type Entry = {
        id: string;
        label: string;
        provider: import("../config/types").ModelProviderId;
        providerLabel: string;
        baseUrl?: string;
        apiKey: string;
        model: string;
      };
      const ok: Entry[] = [];
      const fails: string[] = [];
      for (const id of modelIds) {
        const chip = ml?.find((m) => m.id === id);
        const r = resolveModel(id, cfg, knownIds, chip?.provider);
        if ("error" in r) {
          fails.push(`${chip?.label ?? id}: ${r.error}`);
          continue;
        }
        ok.push({
          id,
          label: chip?.label ?? r.model,
          provider: r.provider,
          providerLabel: PROVIDER_LABELS[r.provider],
          baseUrl: r.baseUrl,
          apiKey: r.apiKey,
          model: r.model,
        });
      }
      if (ok.length === 0) {
        setError(fails.join(" · ") || "None of the selected models resolved.");
        return;
      }
      if (ok.length === 1) {
        // one working model → normal single run
        await sendReal(text, attachments, ok[0]!.id);
        return;
      }
      // debate = 2 models max → 4 turns total (1 model, 2 turns each)
      if (ok.length > 2) ok.length = 2;

      const ts = Date.now();
      const n = ok.length;
      const total = 4;
      let stepNo = 0;

      const userMsg: ChatMsg = {
        id: `u-${ts}`,
        role: "user",
        text: text || "Attached context",
        attachments: attachments?.length ? attachments : undefined,
      };
      const card: ChatMsg = { id: `d-${ts}`, role: "assistant", text: "", debate: [] };
      const next = [...messagesRef.current, userMsg, card];
      messagesRef.current = next;
      debateTurns.current = [];
      debateCardId.current = card.id;
      debateAbort.current = false;
      debateRuns.current.clear();
      permQueue.current = [];
      setMessages(next);
      setDraft("");
      setStreaming(true);
      setPermission(null);
      permActive.current = false;
      permIdRef.current = null;
      streamTextRef.current = "";
      setStreamText("");
      activityRef.current = [];
      setActiveActivity([]);
      persist(next);
      void b.logWrite({
        level: "INFO",
        area: "ui",
        detail: `discussion start · ${n} models (${ok.map((m) => m.model).join(", ")}) · ${total} runs · workspace=${cfg.workspace.path}`,
      });

      /** Transcript every step sees: user prompt + debate card turns + prior messages. */
      const history = () =>
        messagesRef.current
          .filter((m) => m.role !== "system")
          .map((m) => {
            const content = m.debate?.length
              ? m.debate
                  .filter((t) => t.status === "ok")
                  .map((t) => `[${t.phase}] ${t.model}: ${t.text}`)
                  .join("\n\n")
              : m.attachments?.length
                ? `${m.text}\n[attached: ${m.attachments.map((a) => a.label).join(", ")}]`
                : m.text;
            return { role: m.role as "user" | "assistant", content };
          })
          .filter((m) => m.content.trim().length > 0);

      const step = async (
        entry: Entry,
        phase: DebatePhase,
        isFinal: boolean,
        showStream: boolean,
        firstFinale: boolean,
      ): Promise<void> => {
        if (debateAbort.current) return;
        stepNo += 1;
        const runId = `r-${ts.toString(36)}-${stepNo}`;
        debateRuns.current.set(runId, {
          phase,
          model: entry.label,
          provider: entry.providerLabel,
          isFinal,
          showStream,
          activity: [],
        });
        if (showStream) {
          activityRef.current = [
            {
              id: `t-${runId}`,
              kind: "thought",
              label: `Debate ${phase} · ${entry.model} (${stepNo}/${total})`,
              status: "running",
              detail: `${entry.providerLabel} · ${entry.label}`,
            },
          ];
          setActiveActivity(activityRef.current);
          streamTextRef.current = "";
          setStreamText("");
        }
        try {
          await b.chatRun({
            runId,
            provider: entry.provider,
            baseUrl: entry.baseUrl,
            apiKey: entry.apiKey,
            model: entry.model,
            messages: [
              ...history(),
              { role: "user" as const, content: phaseDirective(phase, firstFinale) },
            ],
            system: debateSystem(entry.label),
            workspace: cfg.workspace.path,
            toolsEnabled: true,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          void b.logWrite({
            level: "ERROR",
            area: "ui",
            detail: `debate step ${runId}: ${msg}`,
          });
          // no event arrived for this run — route a synthetic error so the step retires
          const meta = debateRuns.current.get(runId);
          if (meta) {
            debateRuns.current.delete(runId);
            handleDebateEvent({ runId, type: "error", message: msg }, meta);
          }
        }
      };

      // 4-turn protocol — A answers, B critiques, A fixes, B finalizes (all sequential)
      const [a, bModel] = [ok[0]!, ok[1]!];
      activityRef.current = [
        {
          id: `t-${ts}`,
          kind: "thought",
          label: `Debate · ${a.model} answering`,
          status: "running",
          detail: `phase 1/4 · ${total} runs`,
        },
      ];
      setActiveActivity(activityRef.current);
      await step(a, "answer", false, true, false);
      if (!debateAbort.current) await step(bModel, "critique", false, true, false);
      if (!debateAbort.current) await step(a, "fix", false, true, false);
      if (!debateAbort.current) await step(bModel, "finale", true, true, true);

      const aborted = debateAbort.current;
      const stillOurs = debateCardId.current === card.id;
      debateRuns.current.clear();
      if (stillOurs) {
        if (aborted) {
          streamTextRef.current = "";
          setStreamText("");
          activityRef.current = [];
          setActiveActivity([]);
          setStreaming(false);
        }
        void b.logWrite({
          level: "INFO",
          area: "ui",
          detail: aborted
            ? "discussion aborted"
            : `discussion done · ${n} models · ${debateTurns.current.length} debate turns + final`,
        });
        debateCardId.current = null;
        debateTurns.current = [];
      }
    },
    [persist, sendReal, handleDebateEvent],
  );

  const send = useCallback(
    (attachments?: ContextItem[], models?: string | string[]) => {
      const list = Array.isArray(models) ? models : models ? [models] : [];
      const text = draft.trim();
      if ((!text && !attachments?.length) || streaming) return;
      if (real) {
        if (list.length > 1) void sendDiscussion(text, attachments, list);
        else void sendReal(text, attachments, list[0]);
        return;
      }

      setDraft("");
      setStreaming(true);
      setPermission(null);
      setStreamText("");

      const ts = Date.now();
      setMessages((prev) => [
        ...prev,
        {
          id: `u-${ts}`,
          role: "user",
          text: text || "Attached context",
          attachments: attachments?.length ? attachments : undefined,
        },
      ]);

      setActiveActivity([
        {
          id: `t-${ts}`,
          kind: "thought",
          label: "Thinking…",
          status: "running",
          detail: "Parsing request…",
        },
      ]);

      const t1 = window.setTimeout(() => {
        setActiveActivity([
          {
            id: `t-${ts}`,
            kind: "thought",
            label: "Thought for 1s",
            status: "done",
            detail:
              "Scope edits to the workspace root folder.\nKeep the change small.",
          },
          {
            id: `r-${ts}`,
            kind: "read",
            label: "Reading workspace…",
            status: "running",
            detail: "list_dir",
          },
        ]);
      }, 550);

      const t2 = window.setTimeout(() => {
        setActiveActivity([
          {
            id: `t-${ts}`,
            kind: "thought",
            label: "Thought for 1s",
            status: "done",
            detail:
              "Scope edits to the workspace root folder.\nKeep the change small.",
          },
          {
            id: `r-${ts}`,
            kind: "read",
            label: "Read 4 files",
            status: "done",
            detail:
              "src/App.tsx\nsrc/lib/router.ts\nsrc/lib/quota.ts\npackage.json",
          },
          {
            id: `e-${ts}`,
            kind: "edit",
            label: "Editing…",
            status: "running",
            detail: "apply_patch targets=2",
          },
        ]);
      }, 1300);

      const reply =
        CANNED_REPLIES[Math.floor(Math.random() * CANNED_REPLIES.length)]!;

      const t3 = window.setTimeout(() => {
        let i = 0;
        const step = () => {
          const pace = streamPace(i, reply.length);
          i = Math.min(reply.length, i + pace.step);
          setStreamText(reply.slice(0, i));
          if (i < reply.length) {
            const tick = window.setTimeout(step, pace.delay);
            timers.current.push(tick);
          } else {
            const finalActivity: ActivityItem[] = [
              {
                id: `t-${ts}`,
                kind: "thought",
                label: "Thought for 1s",
                status: "done",
                detail:
                  "Scope edits to the workspace root folder.\nKeep the change small.",
              },
              {
                id: `r-${ts}`,
                kind: "read",
                label: "Read 4 files",
                status: "done",
                detail:
                  "src/App.tsx\nsrc/lib/router.ts\nsrc/lib/quota.ts\npackage.json",
              },
              {
                id: `e-${ts}`,
                kind: "edit",
                label: "Edited 2 files · +18 −4",
                status: "done",
                detail:
                  "src/lib/router.ts  +6 −3\nsrc/lib/quota.ts   +12 −1",
              },
              {
                id: `c-${ts}`,
                kind: "tool",
                label: "Ran npm run typecheck",
                status: "done",
                detail: "$ npm run typecheck\n✓ tsc -b — no errors",
              },
              {
                id: `d-${ts}`,
                kind: "done",
                label: "Worked for 3s",
                status: "done",
              },
            ];
            setMessages((prev) => [
              ...prev,
              {
                id: `a-${ts}`,
                role: "assistant",
                text: reply,
                activity: finalActivity,
              },
            ]);
            setStreamText("");
            setStreaming(false);
            setActiveActivity([]);

            // Mid-risk: shell / batch patch — ask once, skippable via Always allow.
            // Read + single-file write stay auto (safe tier).
            // Autonomous mode auto-allows mid-risk (high still prompts).
            const mid: PermissionRequest = {
              id: `p-${ts}`,
              risk: "mid",
              tool: "shell",
              title: "Run shell in workspace?",
              detail: "$ npm test",
            };
            const autonomous = runModeRef.current === "autonomous";
            if (autonomous || alwaysRef.current.has(mid.tool)) {
              setMessages((prev) => [
                ...prev,
                {
                  id: `w-${ts}`,
                  role: "system",
                  text: autonomous
                    ? "Allowed shell · Autonomous (auto mid-risk)."
                    : "Allowed shell · always allow (skipped prompt).",
                },
              ]);
            } else {
              setPermission(mid);
            }
          }
        };
        step();
      }, 1700);

      timers.current.push(t1, t2, t3);
    },
    [draft, streaming, real, sendReal, sendDiscussion],
  );

  return {
    messages,
    draft,
    setDraft,
    streaming,
    activeActivity,
    streamText,
    send,
    permission,
    approvePermission,
    rejectPermission,
    runMode,
    setRunMode,
    undoTo,
    newSession,
    openSession,
    error,
    clearError,
    fail: setError,
    interrupt,
    setTitle,
  };
}
