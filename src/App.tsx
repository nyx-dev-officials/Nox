import { useEffect, useMemo, useRef, useState } from "react";
import { Composer } from "./components/Composer";
import { ChatStream } from "./components/ChatStream";
import { Home } from "./components/Home";
import { QuotaBar } from "./components/QuotaBar";
import { RightPanel } from "./components/RightPanel";
import { Settings } from "./components/Settings";
import { SETTINGS_SECTION_IDS } from "./lib/settings-sections";
import type { SettingsSection } from "./lib/settings-sections";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { useConfigUi } from "./hooks/useConfigUi";
import { useSelectedModels } from "./hooks/useSelectedModels";
import { useSession } from "./hooks/useSession";
import { useQuota } from "./hooks/useUi";
import { getBridge, isDesktop } from "./config/store";
import type {
  NoxCatalogRequest,
  NoxCatalogResult,
  NoxConfig,
  NoxDeepLink,
} from "./config/types";
import {
  CURATED_GOOGLE,
  CURATED_OR,
  CURATED_ZEN,
  normLabel,
  providerOf,
} from "./lib/models";
import type {
  AgentMode,
  ContextItem,
  ModelChip,
  Project,
  Session,
} from "./data/mock";
import { MODELS, PROJECTS, SESSIONS } from "./data/mock";

export default function App() {
  const [real] = useState(() => isDesktop());
  const { rows, drain, credit, paused } = useQuota();
  const { selected, toggle: toggleModel, replace: replaceModels } =
    useSelectedModels();
  const {
    config,
    patchUi,
    patchAgents,
    patchProviders,
    patchWorkspace,
    patchModels,
  } = useConfigUi();
  const [sessions, setSessions] = useState<Session[]>(SESSIONS);
  const [sessionId, setSessionId] = useState(SESSIONS[0]?.id ?? "s1");
  // Project list — UI-level only (close/delete never touch the filesystem).
  const [projects, setProjects] = useState<Project[]>(PROJECTS);
  // Center-head session menu (⋯ → Rename / Export / Share / Delete).
  const [sessMenu, setSessMenu] = useState(false);
  const [sessDelConfirm, setSessDelConfirm] = useState(false);
  const [sessionRenaming, setSessionRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  // Session the rename draft belongs to — a switch/delete mid-edit must not
  // commit the stale draft against the next active session.
  const renameForId = useRef<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] =
    useState<SettingsSection>("general");
  const [view, setView] = useState<"home" | "desk">("desk");
  const [agentMode, setAgentMode] = useState<AgentMode>("build");
  const [attachments, setAttachments] = useState<ContextItem[]>([]);

  // Live model catalogs (desktop) — refetch shortly after any key change.
  const [catalog, setCatalog] = useState<NoxCatalogResult | null>(null);
  useEffect(() => {
    if (!real) return;
    const p = config.providers;
    const keys: NoxCatalogRequest = {};
    if (p.openrouter?.apiKey) keys.openrouter = p.openrouter.apiKey;
    if (p.zen?.apiKey) keys.zen = { apiKey: p.zen.apiKey };
    if (p.google?.apiKey) keys.google = p.google.apiKey;
    if (p.custom?.baseUrl) {
      keys.custom = { baseUrl: p.custom.baseUrl, apiKey: p.custom.apiKey };
    }
    // Ollama local is always probed (fast connection-refused when absent).
    keys.ollama = { baseUrl: p.ollama?.baseUrl || "http://127.0.0.1:11434" };
    if (Object.keys(keys).length === 0) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void getBridge()
        ?.fetchCatalog(keys)
        .then((next) => {
          if (!cancelled) setCatalog(next);
        })
        .catch(() => undefined);
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [real, config.providers]);

  // One rail list — curated membership (user-approved) + every live free
  // row (OpenRouter) + all local Ollama models. Zen/Gemini are static.
  const modelList = useMemo<ModelChip[]>(() => {
    if (!real) return MODELS;
    const seen = new Set<string>();
    const out: ModelChip[] = [];
    const push = (m: ModelChip) => {
      if (!m.id || seen.has(m.id)) return;
      seen.add(m.id);
      out.push(m);
    };
    const orNorms = CURATED_OR.map((c) => ({ ...c, n: normLabel(c.label) }));
    const matched = new Set<string>();
    const rows = catalog?.openrouter ?? [];
    // Curated labels → live rows, preferring the free variant when both
    // a paid and a free row carry the same name.
    for (const wantFree of [true, false]) {
      for (const m of rows) {
        if (Boolean(m.free) !== wantFree) continue;
        const mn = normLabel(m.label);
        const cur = orNorms.find(
          (c) => !matched.has(c.label) && (mn === c.n || mn.endsWith(c.n)),
        );
        if (cur) {
          matched.add(cur.label);
          push({ ...m, label: cur.label, free: true, provider: "openrouter" });
        }
      }
    }
    // Every free-variant model on OpenRouter (the variant=free list).
    for (const m of rows) if (m.free) push(m);
    // Curated ids whose live row vanished — still listed (static fallback).
    for (const c of CURATED_OR) {
      if (matched.has(c.label) || !c.id) continue;
      push({ id: c.id, label: c.label, category: "coder", free: true, provider: "openrouter" });
    }
    // OpenCode Zen + Google Gemini — exact curated lists, always visible.
    for (const m of CURATED_ZEN) push(m);
    for (const m of CURATED_GOOGLE) push(m);
    // Ollama local — every installed model (live).
    for (const m of catalog?.ollama ?? []) push(m);
    // User-added allowlist ids (Settings → Models).
    for (const id of config.models?.allow ?? []) {
      push({
        id,
        label: id,
        category: "coder",
        free: config.models?.freeOnly !== false,
        provider: providerOf(id),
      });
    }
    return out;
  }, [real, config, catalog]);

  const session = useSession({ onUsage: credit, modelList });
  const { openSession } = session;

  // Desktop: the session list lives on disk (opencode-style JSON files).
  useEffect(() => {
    if (!real) return;
    let cancelled = false;
    void getBridge()
      ?.sessionsList()
      .then((list) => {
        if (cancelled || !list.length) return;
        const mapped: Session[] = list.map((s) => ({
          id: s.id,
          workspaceId: "w-nox",
          title: s.title,
          turns: s.turns,
          touched: "—",
        }));
        setSessions(mapped);
        setSessionId(mapped[0]!.id);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [real]);

  // Switching tabs loads that session's messages (desktop no-op on web).
  useEffect(() => {
    openSession(sessionId);
  }, [sessionId, openSession]);

  // Close the session menu on any click outside it.
  useEffect(() => {
    if (!sessMenu) return;
    const onDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.closest(".head-menu")) return;
      setSessMenu(false);
      setSessDelConfirm(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [sessMenu]);

  // `nox://` deep links: nox://new, nox://desk, nox://settings[/section],
  // nox://project?path=… (subscribe first, then drain what queued pre-mount).
  useEffect(() => {
    if (!real) return;
    const handle = (link: NoxDeepLink) => {
      const section = link.params.section;
      if (section && SETTINGS_SECTION_IDS.includes(section as SettingsSection)) {
        setSettingsSection(section as SettingsSection);
      }
      switch (link.action) {
        case "new":
          session.newSession();
          setView("desk");
          break;
        case "desk":
          setView("desk");
          break;
        case "home":
          setView("home");
          break;
        case "settings":
          setSettingsOpen(true);
          break;
        case "project":
          if (link.params.path) void patchWorkspace({ path: link.params.path });
          setView("desk");
          break;
        default:
          break;
      }
    };
    const off = window.nox?.onDeepLink(handle);
    void window.nox?.consumeDeepLinks().then((links) => links.forEach(handle));
    return () => off?.();
  }, [real, session, patchWorkspace]);

  const leftOpen = config.ui.leftOpen;
  const rightOpen = config.ui.rightOpen;
  const activeSession =
    sessions.find((s) => s.id === sessionId) ?? sessions[0];
  const projectRoot = config.workspace.path;

  const applyConfig = (next: NoxConfig) => {
    void patchUi(next.ui);
    void patchAgents(next.agents);
    void patchProviders(next.providers);
    void patchWorkspace(next.workspace);
    replaceModels(next.agents.selectedModels);
  };

  const newSession = () => {
    session.newSession();
    const id = `s-${Date.now()}`;
    const next: Session = {
      id,
      workspaceId: activeSession?.workspaceId ?? "w-nox",
      title: "New session",
      turns: 0,
      touched: "now",
    };
    // desktop: write the empty session now so rename/close survive a reload
    if (real) void getBridge()?.sessionsSave({ id, title: next.title, messages: [] });
    setSessions((prev) => [...prev, next]);
    setSessionId(id);
    setView("desk");
  };

  const closeSession = (id: string) => {
    setSessions((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((s) => s.id !== id);
      if (id === sessionId) {
        const fallback = next[0];
        if (fallback) setSessionId(fallback.id);
      }
      return next;
    });
  };

  /* ---------------- session menu (⋯ in center head) ------------------ */

  const renameActiveSession = (raw: string) => {
    const forId = renameForId.current;
    renameForId.current = null;
    setSessionRenaming(false);
    if (forId !== sessionId) return; // active session changed — stale draft
    const t = raw.trim();
    if (!t || t === activeSession?.title) return;
    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, title: t } : s)),
    );
    session.setTitle(t);
    if (real) {
      // session may be state-only (created before its first save) — rename
      // falls back to a full save so the title still lands on disk
      void getBridge()
        ?.sessionsRename(sessionId, t)
        .then((ok) => {
          if (ok) return;
          void getBridge()?.sessionsSave({ id: sessionId, title: t, messages: session.messages });
        });
    }
  };

  const deleteActiveSession = () => {
    const id = sessionId;
    setSessMenu(false);
    setSessDelConfirm(false);
    // kill any open rename so its draft can't land on the next session
    renameForId.current = null;
    setSessionRenaming(false);
    if (real) void getBridge()?.sessionsDelete(id);
    const rest = sessions.filter((s) => s.id !== id);
    if (!rest.length) {
      const fresh: Session = {
        id: `s-${Date.now()}`,
        workspaceId: "w-nox",
        title: "New session",
        turns: 0,
        touched: "now",
      };
      setSessions([fresh]);
      setSessionId(fresh.id);
      if (!real) session.newSession();
      return;
    }
    setSessions(rest);
    if (id === sessionId) {
      setSessionId(rest[0]!.id);
      if (!real) session.newSession();
    }
  };

  /** Download the transcript as Markdown — runs fully client-side. */
  const exportSession = () => {
    setSessMenu(false);
    const title = activeSession?.title ?? "session";
    const lines: string[] = [`# ${title}`, ""];
    for (const m of session.messages) {
      if (m.role === "system") {
        lines.push(`> ${m.text}`, "");
        continue;
      }
      lines.push(m.role === "user" ? "## You" : "## NOX", "", m.text, "");
      for (const t of m.debate ?? []) {
        lines.push(`### [${t.phase}] ${t.model}`, "", t.text, "");
      }
      for (const a of m.activity ?? []) lines.push(`- ${a.label}`);
      if (m.activity?.length) lines.push("");
    }
    const blob = new Blob([lines.join("\n")], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${
      title.replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) ||
      "session"
    }.md`;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    // revoke after the download has had time to start — same-tick revoke cancels it
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
      a.remove();
    }, 4000);
  };

  /** Copy the transcript to the clipboard (no dialogs — Electron has none). */
  const shareSession = () => {
    setSessMenu(false);
    const text = session.messages
      .filter((m) => m.role !== "system")
      .map((m) => `${m.role === "user" ? "You" : "NOX"}:\n${m.text}`)
      .join("\n\n");
    const p = navigator.clipboard?.writeText(text);
    if (p) {
      void p
        .then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1400);
        })
        .catch(() => undefined);
    }
  };

  /* ---------------- project list (Home sidebar) ---------------------- */

  const closeProject = () => {
    void patchWorkspace({ path: "" });
    setView("home");
  };

  /** List-UI delete only — the folder and its files are never touched. */
  const deleteProject = (id: string) => {
    const target = projects.find((p) => p.id === id);
    setProjects((prev) => prev.filter((p) => p.id !== id));
    if (target && target.path === projectRoot) closeProject();
  };

  const renameProject = (id: string, name: string) => {
    setProjects((prev) =>
      prev.map((p) => (p.id === id ? { ...p, name } : p)),
    );
  };

  const newProject = () => {
    const b = getBridge();
    if (b) {
      void b
        .pickFolder()
        .then((dir) => {
          if (dir) {
            void patchWorkspace({ path: dir });
            // show the freshly picked folder in the Home project list
            setProjects((prev) =>
              prev.some((p) => p.path === dir)
                ? prev
                : [
                    ...prev,
                    {
                      id: `p-${dir}`,
                      workspaceId: "w-nox",
                      name:
                        dir.split(/[\\/]/).filter(Boolean).pop() ?? dir,
                      path: dir,
                    },
                  ],
            );
            void b.logWrite({ level: "INFO", area: "app", detail: `workspace → ${dir}` });
          }
        })
        .catch(() => undefined);
      return;
    }
    const name = window.prompt("Open project root (folder path)", projectRoot);
    if (name && name.trim()) {
      void patchWorkspace({ path: name.trim() });
    }
  };

  const attachPaths = (paths: string[]) => {
    if (!paths.length) return;
    const refs = paths.map((p) => `@${p}`).join(" ");
    session.setDraft((session.draft ? `${session.draft} ` : "") + refs);
  };

  const sendWithAttachments = () => {
    // No project open → the agent would have nowhere to work. Draft survives.
    if (real && !projectRoot) {
      session.fail("Open a project first — pick one or New project.");
      return;
    }
    // Always-ask gate: no model slotted → keep draft + attachments, show error.
    if (real && selected.length === 0) {
      session.send(attachments, undefined);
      return;
    }
    session.send(attachments, selected);
    setAttachments([]);
  };

  const loadSkill = (prompt: string) => {
    const base = session.draft.trim();
    session.setDraft(base ? `${base}\n${prompt}` : prompt);
  };

  return (
    <div className="app">
      <TopBar
        sessionId={sessionId}
        sessions={sessions}
        onSession={(id) => {
          setSessionId(id);
          setView("desk");
        }}
        onNewSession={newSession}
        onCloseSession={closeSession}
        leftOpen={leftOpen}
        rightOpen={rightOpen}
        onToggleLeft={() => void patchUi({ leftOpen: !leftOpen })}
        onToggleRight={() => void patchUi({ rightOpen: !rightOpen })}
        onOpenSettings={() => {
          setSettingsSection("general");
          setSettingsOpen(true);
        }}
        onHome={() => setView((v) => (v === "home" ? "desk" : "home"))}
      />

      {view === "home" ? (
        <Home
          sessions={sessions}
          projects={projects}
          activePath={projectRoot}
          activeSessionId={sessionId}
          quotaRows={rows}
          providers={config.providers}
          modelList={modelList}
          selectedModelIds={selected}
          messages={session.messages}
          streaming={session.streaming}
          awaitingApproval={session.permission !== null}
          lastActivity={
            session.activeActivity[session.activeActivity.length - 1]?.label ?? ""
          }
          onOpenSession={(id) => {
            setSessionId(id);
            setView("desk");
          }}
          onNewSession={newSession}
          onNewProject={newProject}
          onPickProject={(path) => void patchWorkspace({ path })}
          onCloseProject={closeProject}
          onDeleteProject={deleteProject}
          onRenameProject={renameProject}
          onOpenSettings={() => {
            setSettingsSection("general");
            setSettingsOpen(true);
          }}
          onOpenHelp={() => {
            setSettingsSection("about");
            setSettingsOpen(true);
          }}
          onOpenDesk={() => setView("desk")}
        />
      ) : (
        <div
          className="app-body"
          data-left={leftOpen ? "open" : "shut"}
          data-right={rightOpen ? "open" : "shut"}
        >
          {leftOpen ? (
            <Sidebar onNewProject={newProject} workspacePath={projectRoot} />
          ) : null}

          <main className="panel panel-center">
            <div
              className="center-head"
              data-streaming={session.streaming ? "true" : "false"}
            >
              <div className="center-head__left">
                <span className="center-head__pulse" aria-hidden />
                {sessionRenaming ? (
                  <input
                    className="center-head__rename"
                    value={renameDraft}
                    autoFocus
                    aria-label="Rename session"
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") renameActiveSession(renameDraft);
                      else if (e.key === "Escape") setSessionRenaming(false);
                    }}
                    onBlur={() => renameActiveSession(renameDraft)}
                  />
                ) : (
                  <span className="center-head__title">
                    {activeSession?.title ?? "New session"}
                  </span>
                )}
                <span
                  className="center-head__mode mono"
                  data-mode={agentMode}
                  title="Active agent mode"
                >
                  {agentMode}
                </span>
              </div>
              <div className="center-head__right">
                <span
                  className="center-head__path mono"
                  title={`${projectRoot} — AI edits the entire project`}
                >
                  {projectRoot || "no project"}
                </span>
                <div className="head-menu">
                  <button
                    type="button"
                    className="head-menu__btn"
                    aria-label="Session actions"
                    aria-haspopup="menu"
                    aria-expanded={sessMenu}
                    onClick={() => {
                      setSessDelConfirm(false);
                      setSessMenu((v) => !v);
                    }}
                  >
                    ⋯
                  </button>
                  {sessMenu ? (
                    <div className="dash-menu head-menu__pop" role="menu">
                      <button
                        type="button"
                        className="dash-menu__item"
                        role="menuitem"
                        onClick={() => {
                          setSessMenu(false);
                          setRenameDraft(activeSession?.title ?? "");
                          renameForId.current = sessionId;
                          setSessionRenaming(true);
                        }}
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        className="dash-menu__item"
                        role="menuitem"
                        onClick={exportSession}
                      >
                        Export…
                      </button>
                      <button
                        type="button"
                        className="dash-menu__item"
                        role="menuitem"
                        onClick={shareSession}
                      >
                        {copied ? "Copied ✓" : "Share…"}
                      </button>
                      {sessDelConfirm ? (
                        <button
                          type="button"
                          className="dash-menu__item dash-menu__item--danger"
                          role="menuitem"
                          onClick={deleteActiveSession}
                        >
                          Confirm delete
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="dash-menu__item dash-menu__item--danger"
                          role="menuitem"
                          onClick={() => setSessDelConfirm(true)}
                        >
                          Delete…
                        </button>
                      )}
                      {sessDelConfirm ? (
                        <button
                          type="button"
                          className="dash-menu__item"
                          role="menuitem"
                          onClick={() => setSessDelConfirm(false)}
                        >
                          Keep
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            <ChatStream
              key={`chat-${sessionId}`}
              sessionId={sessionId}
              messages={session.messages}
              streaming={session.streaming}
              activeActivity={session.activeActivity}
              streamText={session.streamText}
              onDropPaths={attachPaths}
              onUndo={(id) => {
                const atts = session.undoTo(id);
                if (atts?.length) setAttachments(atts);
              }}
            />
            {session.error ? (
              <p className="chat-error" role="alert">
                <span className="chat-error__tag mono" aria-hidden>
                  error
                </span>
                <span className="chat-error__msg">{session.error}</span>
                <button
                  type="button"
                  className="chat-error__x"
                  aria-label="Dismiss error"
                  onClick={session.clearError}
                >
                  ×
                </button>
              </p>
            ) : null}
            <Composer
              key={`composer-${sessionId}`}
              mode={agentMode}
              onMode={setAgentMode}
              runMode={session.runMode}
              onRunMode={session.setRunMode}
              draft={session.draft}
              onDraft={session.setDraft}
              onSend={sendWithAttachments}
              streaming={session.streaming}
              onInterrupt={session.interrupt}
              permission={session.permission}
              onApprove={(always: boolean) =>
                session.approvePermission(always)
              }
              onReject={session.rejectPermission}
              onDrain={() => {
                if (!real) drain();
              }}
              selected={selected}
              onToggleModel={toggleModel}
              modelList={modelList}
              attachments={attachments}
              onAttachments={setAttachments}
              onDropPaths={attachPaths}
            />
          </main>

          {rightOpen ? <RightPanel onLoadSkill={loadSkill} /> : null}
        </div>
      )}

      <QuotaBar rows={rows} paused={paused} />

      <Settings
        open={settingsOpen}
        section={settingsSection}
        onSection={setSettingsSection}
        onClose={() => setSettingsOpen(false)}
        config={config}
        onPatchUi={patchUi}
        onPatchAgents={patchAgents}
        onPatchProviders={patchProviders}
        onPatchWorkspace={patchWorkspace}
        onPatchModels={patchModels}
        onConfig={applyConfig}
        selected={selected}
        onToggleModel={toggleModel}
        modelList={modelList}
      />
    </div>
  );
}
