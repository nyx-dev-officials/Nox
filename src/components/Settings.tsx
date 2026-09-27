import { useEffect, useState } from "react";
import type { NoxAppInfo, NoxConfig } from "../config/types";
import {
  getAppInfo,
  getConfigPath,
  getBridge,
  isDesktop,
  resetConfig,
} from "../config/store";
import type { ModelChip } from "../data/mock";
import { SETTINGS_SECTIONS } from "../lib/settings-sections";
import type { SettingsSection } from "../lib/settings-sections";

interface Props {
  open: boolean;
  onClose: () => void;
  config: NoxConfig;
  onPatchUi: (patch: Partial<NoxConfig["ui"]>) => Promise<unknown>;
  onPatchAgents: (patch: Partial<NoxConfig["agents"]>) => Promise<unknown>;
  onPatchProviders: (patch: NoxConfig["providers"]) => Promise<unknown>;
  onPatchWorkspace: (patch: Partial<NoxConfig["workspace"]>) => Promise<unknown>;
  onPatchModels: (
    patch: Partial<NonNullable<NoxConfig["models"]>>,
  ) => Promise<unknown>;
  onConfig: (cfg: NoxConfig) => void;
  selected: string[];
  onToggleModel: (id: string) => void;
  /** Live rail list (App: catalog + allowlist; web: mock MODELS). */
  modelList: ModelChip[];
  section: SettingsSection;
  onSection: (s: SettingsSection) => void;
}

export type { SettingsSection } from "../lib/settings-sections";

export function Settings({
  open,
  onClose,
  config,
  onPatchUi,
  onPatchAgents,
  onPatchProviders,
  onPatchWorkspace,
  onPatchModels,
  onConfig,
  selected,
  onToggleModel,
  modelList,
  section,
  onSection,
}: Props) {
  const [path, setPath] = useState("");
  const [info, setInfo] = useState<NoxAppInfo | null>(null);
  const [desktop] = useState(() => isDesktop());
  const [allowDraft, setAllowDraft] = useState("");
  const [logText, setLogText] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      const [p, i] = await Promise.all([getConfigPath(), getAppInfo()]);
      if (cancelled) return;
      setPath(p);
      setInfo(i);
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Pretty local debug log — tail of userData/nox.log (desktop only).
  useEffect(() => {
    if (!open || section !== "logs" || !desktop) return;
    let cancelled = false;
    void getBridge()
      ?.logRead()
      .then((t) => {
        if (!cancelled) setLogText(t);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open, section, desktop]);

  if (!open) return null;

  const orKey = config.providers.openrouter?.apiKey ?? "";
  const zenKey = config.providers.zen?.apiKey ?? "";
  const gKey = config.providers.google?.apiKey ?? "";
  const custom = config.providers.custom ?? {};
  const allow = config.models?.allow ?? [];

  const addAllowed = () => {
    const id = allowDraft.trim();
    setAllowDraft("");
    if (!id || allow.includes(id) || modelList.some((m) => m.id === id)) return;
    void onPatchModels({ allow: [...allow, id] });
  };
  const removeAllowed = (id: string) => {
    void onPatchModels({ allow: allow.filter((x) => x !== id) });
  };
  const reloadLog = () => {
    void getBridge()
      ?.logRead()
      .then(setLogText)
      .catch(() => undefined);
  };

  // Logs is desktop-only — hidden from the nav on web.
  const navGroups = [
    {
      name: "Desktop",
      items: SETTINGS_SECTIONS.filter(
        (s) => s.group === "Desktop" && (s.id !== "logs" || desktop),
      ),
    },
    { name: "Server", items: SETTINGS_SECTIONS.filter((s) => s.group === "Server") },
  ];

  return (
    <div className="settings" role="dialog" aria-modal="true" aria-label="Settings">
      <button
        type="button"
        className="settings__backdrop"
        aria-label="Close settings"
        onClick={onClose}
      />
      <div className="settings__panel settings__panel--shell">
        <header className="settings__head">
          <div className="settings__brand">
            <span className="topbar__mark" aria-hidden>
              N
            </span>
            <span className="settings__title">Settings</span>
          </div>
          <button type="button" className="btn btn--quiet" onClick={onClose}>
            Close
          </button>
        </header>

        <div className="settings__shell">
          <nav className="settings__nav" aria-label="Settings sections">
            {navGroups.map((g) => (
              <div key={g.name} className="settings__nav-group">
                <div className="settings__nav-label">{g.name}</div>
                {g.items.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="settings__nav-item"
                    data-active={section === s.id ? "true" : "false"}
                    onClick={() => onSection(s.id)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            ))}
          </nav>

          <div className="settings__body scroll">
            {section === "general" ? (
              <div className="settings__section">
                <h2 className="settings__h2">General</h2>
                <p className="settings__label">Workspace folder</p>
                <p className="settings__note">
                  Edits target this root folder — the whole project, not a single file.
                </p>
                <input
                  className="settings__input mono"
                  value={config.workspace.path}
                  onChange={(e) => void onPatchWorkspace({ path: e.target.value })}
                  spellCheck={false}
                />
                {desktop ? (
                  <div className="settings__row">
                    <button
                      type="button"
                      className="btn btn--quiet"
                      onClick={() => {
                        void getBridge()
                          ?.pickFolder()
                          .then((dir) => {
                            if (dir) void onPatchWorkspace({ path: dir });
                          })
                          .catch(() => undefined);
                      }}
                    >
                      Browse folder…
                    </button>
                  </div>
                ) : null}

                <p className="settings__label">Guards</p>
                <label className="settings__check">
                  <input
                    type="checkbox"
                    checked={config.agents.confirmWrites}
                    onChange={(e) =>
                      void onPatchAgents({ confirmWrites: e.target.checked })
                    }
                  />
                  <span>Confirm before file writes</span>
                </label>
                <label className="settings__check">
                  <input
                    type="checkbox"
                    checked={config.agents.pauseOnQuota}
                    onChange={(e) =>
                      void onPatchAgents({ pauseOnQuota: e.target.checked })
                    }
                  />
                  <span>Pause and ask on quota exhaustion</span>
                </label>
              </div>
            ) : null}

            {section === "models" ? (
              <div className="settings__section">
                <h2 className="settings__h2">Models</h2>
                <p className="settings__note">
                  Select any number — the first slotted model runs. Selected:{" "}
                  {selected.length}.
                </p>
                <div className="settings__models">
                  {modelList.map((m) => (
                    <label key={m.id} className="settings__check">
                      <input
                        type="checkbox"
                        checked={selected.includes(m.id)}
                        onChange={() => onToggleModel(m.id)}
                      />
                      <span>
                        {m.label}{" "}
                        <span className="dim mono">{m.category}</span>
                      </span>
                    </label>
                  ))}
                </div>

                <p className="settings__label">Free-model allowlist</p>
                <label className="settings__check">
                  <input
                    type="checkbox"
                    checked={config.models?.freeOnly !== false}
                    onChange={(e) =>
                      void onPatchModels({ freeOnly: e.target.checked })
                    }
                  />
                  <span>
                    Free-models-only — block ids outside the catalog + allowlist
                  </span>
                </label>
                <p className="settings__note">
                  Add extra model ids (client-only, fully free). Custom →
                  provider routing resolves at run time.
                </p>
                <div className="settings__row">
                  <input
                    className="settings__input mono"
                    placeholder="org/model-id"
                    value={allowDraft}
                    onChange={(e) => setAllowDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") addAllowed();
                    }}
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    className="btn btn--solid"
                    onClick={addAllowed}
                    disabled={!allowDraft.trim()}
                  >
                    Add
                  </button>
                </div>
                {allow.length ? (
                  <div className="settings__models">
                    {allow.map((id) => (
                      <div key={id} className="settings__allow-row">
                        <span className="mono">{id}</span>
                        <button
                          type="button"
                          className="btn btn--quiet"
                          onClick={() => removeAllowed(id)}
                        >
                          remove
                        </button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {section === "providers" ? (
              <div className="settings__section">
                <h2 className="settings__h2">Providers</h2>
                <p className="settings__note">
                  Keys stay local. Desktop writes to config file; web uses localStorage.
                </p>
                <label className="settings__field">
                  <span>OpenRouter API key</span>
                  <input
                    className="settings__input mono"
                    type="password"
                    value={orKey}
                    placeholder="sk-or-…"
                    onChange={(e) =>
                      void onPatchProviders({
                        ...config.providers,
                        openrouter: { apiKey: e.target.value },
                      })
                    }
                  />
                </label>
                <label className="settings__field">
                  <span>Zen API key</span>
                  <input
                    className="settings__input mono"
                    type="password"
                    value={zenKey}
                    placeholder="zen-…"
                    onChange={(e) =>
                      void onPatchProviders({
                        ...config.providers,
                        zen: { apiKey: e.target.value },
                      })
                    }
                  />
                </label>
                <label className="settings__field">
                  <span>Google API key</span>
                  <input
                    className="settings__input mono"
                    type="password"
                    value={gKey}
                    placeholder="AIza…"
                    onChange={(e) =>
                      void onPatchProviders({
                        ...config.providers,
                        google: { apiKey: e.target.value },
                      })
                    }
                  />
                </label>
                <label className="settings__field">
                  <span>Ollama base URL (local)</span>
                  <input
                    className="settings__input mono"
                    value={config.providers.ollama?.baseUrl ?? ""}
                    placeholder="http://127.0.0.1:11434"
                    onChange={(e) =>
                      void onPatchProviders({
                        ...config.providers,
                        ollama: { baseUrl: e.target.value },
                      })
                    }
                    spellCheck={false}
                  />
                </label>
                <p className="settings__label">Custom (OpenAI-compatible)</p>
                <label className="settings__field">
                  <span>Base URL</span>
                  <input
                    className="settings__input mono"
                    value={custom.baseUrl ?? ""}
                    placeholder="http://localhost:11434/v1"
                    onChange={(e) =>
                      void onPatchProviders({
                        ...config.providers,
                        custom: { ...custom, baseUrl: e.target.value },
                      })
                    }
                    spellCheck={false}
                  />
                </label>
                <label className="settings__field">
                  <span>API key</span>
                  <input
                    className="settings__input mono"
                    type="password"
                    value={custom.apiKey ?? ""}
                    placeholder="optional — some local servers accept any"
                    onChange={(e) =>
                      void onPatchProviders({
                        ...config.providers,
                        custom: { ...custom, apiKey: e.target.value },
                      })
                    }
                  />
                </label>
              </div>
            ) : null}

            {section === "logs" ? (
              <div className="settings__section">
                <h2 className="settings__h2">Logs</h2>
                <p className="settings__note">
                  Pretty local debug log — runs, tool calls, usage, errors. Tails
                  the last 512 KB of nox.log.
                </p>
                <div className="settings__row">
                  <button
                    type="button"
                    className="btn btn--quiet"
                    onClick={reloadLog}
                  >
                    Refresh
                  </button>
                  <button
                    type="button"
                    className="btn btn--quiet"
                    onClick={() => {
                      void getBridge()
                        ?.logClear()
                        .then(reloadLog)
                        .catch(() => undefined);
                    }}
                  >
                    Clear
                  </button>
                </div>
                <pre className="settings__log mono">
                  {logText || "(log is empty)"}
                </pre>
              </div>
            ) : null}

            {section === "interface" ? (
              <div className="settings__section">
                <h2 className="settings__h2">Interface</h2>
                <p className="settings__label">Density</p>
                <div className="settings__row">
                  <button
                    type="button"
                    className="chip"
                    data-active={config.ui.density === "dense" ? "true" : "false"}
                    onClick={() => void onPatchUi({ density: "dense" })}
                  >
                    dense
                  </button>
                  <button
                    type="button"
                    className="chip"
                    data-active={config.ui.density === "comfortable" ? "true" : "false"}
                    onClick={() => void onPatchUi({ density: "comfortable" })}
                  >
                    comfortable
                  </button>
                </div>
                <label className="settings__check">
                  <input
                    type="checkbox"
                    checked={config.ui.leftOpen}
                    onChange={(e) => void onPatchUi({ leftOpen: e.target.checked })}
                  />
                  <span>Left files panel</span>
                </label>
                <label className="settings__check">
                  <input
                    type="checkbox"
                    checked={config.ui.rightOpen}
                    onChange={(e) => void onPatchUi({ rightOpen: e.target.checked })}
                  />
                  <span>Right inspector panel</span>
                </label>
              </div>
            ) : null}

            {section === "about" ? (
              <div className="settings__section">
                <h2 className="settings__h2">About</h2>
                <p className="settings__label">Config file</p>
                <p className="settings__mono mono">{path}</p>
                <p className="settings__label">Runtime</p>
                <p className="settings__mono mono">
                  {info
                    ? `${info.name} ${info.version} · electron ${info.electron} · node ${info.node} · ${info.platform}${info.packed ? " · packaged" : " · dev"}`
                    : "…"}
                </p>
                <p className="settings__label">Brand</p>
                <p className="settings__mono mono">NOX — free-model agentic coding desk</p>
                {info ? (
                  <>
                    <p className="settings__label" style={{ marginTop: 14 }}>
                      Diagnostics
                    </p>
                    <p className="settings__mono mono">
                      {`app bundle   ${info.paths.asar}
log          ${info.paths.log}
net log      ${info.paths.netLog || "starting…"}
crash dumps  ${info.paths.crashDumps}
deep links   ${info.protocol}`}
                    </p>
                  </>
                ) : null}
                <div className="settings__row" style={{ marginTop: 16 }}>
                  <button
                    type="button"
                    className="btn btn--quiet"
                    onClick={() => {
                      void resetConfig().then(onConfig);
                    }}
                  >
                    Reset config
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
