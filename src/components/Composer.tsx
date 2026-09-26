import { useEffect, useMemo, useRef, useState } from "react";
import { AGENT_MODES, CONTEXT_SECTIONS, RUN_MODES } from "../data/mock";
import type {
  AgentMode,
  ContextItem,
  PermissionRequest,
  RunMode,
} from "../data/mock";
import { ModelRail } from "./ModelRail";

interface Props {
  mode: AgentMode;
  onMode: (m: AgentMode) => void;
  runMode: RunMode;
  onRunMode: (m: RunMode) => void;
  draft: string;
  onDraft: (v: string) => void;
  onSend: () => void;
  streaming: boolean;
  /** Running-button click while streaming → stop the response now. */
  onInterrupt?: () => void;
  permission: PermissionRequest | null;
  onApprove: (always: boolean) => void;
  onReject: () => void;
  onDrain: () => void;
  selected: string[];
  onToggleModel: (id: string) => void;
  modelList: import("../data/mock").ModelChip[];
  attachments: ContextItem[];
  onAttachments: (next: ContextItem[]) => void;
  onDropPaths?: (paths: string[]) => void;
}

function acceptFiles(
  files: FileList | null,
  onAttachments: (next: ContextItem[]) => void,
) {
  if (!files?.length) return;
  const items: ContextItem[] = Array.from(files).map((f, i) => {
    const isMedia =
      f.type.startsWith("image/") ||
      f.type.startsWith("video/") ||
      f.type.startsWith("audio/") ||
      f.type === "application/pdf";
    return {
      id: `att-${f.name}-${i}-${f.size}`,
      kind: "media",
      label: f.name,
      meta: f.type || f.name.split(".").pop() || "file",
      mime: f.type || undefined,
      url: isMedia && f.size < 12_000_000 ? URL.createObjectURL(f) : undefined,
    };
  });
  onAttachments(items);
}

export function Composer({
  mode,
  onMode,
  runMode,
  onRunMode,
  draft,
  onDraft,
  onSend,
  streaming,
  onInterrupt,
  permission,
  onApprove,
  onReject,
  onDrain,
  selected,
  onToggleModel,
  modelList,
  attachments,
  onAttachments,
  onDropPaths,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const idSeq = useRef(0);
  /** One popover at a time — ctx | modes | rail | none */
  const [popover, setPopover] = useState<"ctx" | "modes" | "rail" | null>(null);
  const [ctxFilter, setCtxFilter] = useState("");
  const [ctxOpen, setCtxOpen] = useState<Record<string, boolean>>({});
  const [over, setOver] = useState(false);
  const [phIndex] = useState(() => Math.floor(Math.random() * 4));
  const [ring, setRing] = useState(false);
  const ringTimer = useRef<number | undefined>(undefined);
  const showCtx = popover === "ctx";
  const showModes = popover === "modes";
  const showRail = popover === "rail";
  const modeDef = AGENT_MODES.find((m) => m.id === mode) ?? AGENT_MODES[0]!;

  /** Auto-grow like opencode — cap at min(40vh, 320px) then scroll. */
  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    const cap = Math.min(window.innerHeight * 0.4, 320);
    ta.style.height = `${Math.min(ta.scrollHeight, cap)}px`;
  }, [draft]);

  const togglePopover = (next: "ctx" | "modes" | "rail") => {
    setPopover((cur) => (cur === next ? null : next));
  };

  const closePopovers = () => setPopover(null);

  useEffect(() => {
    if (popover === null) return;
    const onPointer = (e: PointerEvent) => {
      const root = rootRef.current;
      if (!root) return;
      if (e.target instanceof Node && root.contains(e.target)) return;
      setPopover(null);
    };
    document.addEventListener("pointerdown", onPointer, true);
    return () => document.removeEventListener("pointerdown", onPointer, true);
  }, [popover]);

  const filteredSections = useMemo(() => {
    const q = ctxFilter.trim().toLowerCase();
    if (!q) return CONTEXT_SECTIONS;
    return CONTEXT_SECTIONS.map((s) => {
      const labelHit =
        s.label.toLowerCase().includes(q) ||
        (s.action?.id ?? "").toLowerCase().includes(q) ||
        (s.action?.meta ?? "").toLowerCase().includes(q);
      if (s.action) {
        return labelHit ? s : null;
      }
      const items = s.items.filter(
        (it) =>
          it.label.toLowerCase().includes(q) ||
          (it.meta ?? "").toLowerCase().includes(q),
      );
      if (items.length === 0 && !labelHit) return null;
      return { ...s, items: items.length ? items : s.items };
    }).filter((s): s is (typeof CONTEXT_SECTIONS)[number] => s !== null);
  }, [ctxFilter]);

  const placeholders = [
    "Fix the bug in router.ts…",
    "Draft a plan before touching files…",
    "Cut the diff down…",
    "Rename the workspace…",
  ];

  const submit = () => {
    if (streaming) return;
    if (!draft.trim() && attachments.length === 0) return;
    setRing(true);
    window.clearTimeout(ringTimer.current);
    ringTimer.current = window.setTimeout(() => setRing(false), 420);
    onSend();
    onDrain();
    closePopovers();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
    if (e.key === "Escape") closePopovers();
  };

  const pathsFromEvent = (e: React.DragEvent): string[] => {
    const raw = e.dataTransfer.getData("text/nox-path");
    return raw ? raw.split(/\s+/).filter(Boolean) : [];
  };

  const pickSection = (kind: ContextItem["kind"]) => {
    if (kind === "media") {
      closePopovers();
      fileRef.current?.click();
      return;
    }
    if (kind === "mention") {
      onDraft(draft ? `${draft} @` : "@");
      closePopovers();
      return;
    }
    if (kind === "action") {
      onDraft(draft ? `${draft} /` : "/");
      closePopovers();
      return;
    }
    if (kind === "browser") {
      const url = window.prompt("Paste URL for page context", "https://");
      if (url && url.trim() && url.trim() !== "https://") {
        idSeq.current += 1;
        const clean = url.trim();
        onAttachments([
          ...attachments,
          {
            id: `br-${idSeq.current}`,
            kind: "browser",
            label: clean.replace(/^https?:\/\//, "").slice(0, 48),
            meta: "url",
            url: clean,
          },
        ]);
      }
      closePopovers();
    }
  };

  const applyAction = (id: string, label: string) => {
    if (id === "m-browse") {
      pickSection("media");
      return;
    }
    if (id === "br-snip") {
      onDraft(draft ? `${draft} @browser` : "@browser");
      closePopovers();
      return;
    }
    if (id.startsWith("act-")) {
      const cmd = label.replace(/\s+/g, "-");
      onDraft(draft ? `${draft}\n/${cmd}` : `/${cmd}`);
      closePopovers();
      return;
    }
    if (id.startsWith("mention-")) {
      onDraft(draft ? `${draft} ${label}` : label);
      closePopovers();
      return;
    }
    if (id.startsWith("br-")) {
      pickSection("browser");
      return;
    }
    if (id.startsWith("m-")) {
      pickSection("media");
    }
  };

  const removeAtt = (id: string) => {
    onAttachments(attachments.filter((a) => a.id !== id));
  };

  const canSend = draft.trim().length > 0 || attachments.length > 0;

  return (
    <div
      ref={rootRef}
      className={`composer${over ? " composer--over" : ""}`}
      onDragOver={(e) => {
        if (!onDropPaths) return;
        const types = e.dataTransfer.types;
        if (
          types.includes("text/nox-path") ||
          types.includes("text/plain") ||
          types.includes("Files")
        ) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        if (e.dataTransfer.files?.length) {
          e.preventDefault();
          acceptFiles(e.dataTransfer.files, (next) =>
            onAttachments([...attachments, ...next]),
          );
          return;
        }
        if (!onDropPaths) return;
        const paths = pathsFromEvent(e);
        if (paths.length) {
          e.preventDefault();
          onDropPaths(paths);
        }
      }}
    >
      <input
        ref={fileRef}
        type="file"
        multiple
        className="visually-hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => {
          acceptFiles(e.target.files, (next) =>
            onAttachments([...attachments, ...next]),
          );
          e.target.value = "";
        }}
      />

      {permission ? (
        <div
          className="write-gate"
          role="alertdialog"
          aria-label={`Confirm ${permission.tool}`}
          data-risk={permission.risk}
        >
          <div className="write-gate__text">
            <strong>
              <span className="write-gate__risk" data-risk={permission.risk}>
                {permission.risk}
              </span>
              {permission.title}
            </strong>
            <span className="mono">{permission.detail}</span>
          </div>
          <div className="write-gate__actions">
            <button type="button" className="btn btn--quiet" onClick={onReject}>
              Deny
            </button>
            <button
              type="button"
              className="btn btn--quiet"
              onClick={() => onApprove(true)}
              disabled={permission.risk === "high"}
              title={
                permission.risk === "high"
                  ? "High-risk tools never remember"
                  : "Never ask for this tool again"
              }
            >
              Always allow
            </button>
            <button
              type="button"
              className="btn btn--solid"
              onClick={() => onApprove(false)}
            >
              Allow
            </button>
          </div>
        </div>
      ) : null}

      <div className="composer__shell">
        {attachments.length > 0 ? (
          <ul className="att-strip" aria-label="Attachments">
            {attachments.map((a) => (
              <li key={a.id} className="att-chip" data-kind={a.kind}>
                {a.mime?.startsWith("image/") && a.url ? (
                  <img className="att-chip__thumb" src={a.url} alt="" />
                ) : a.mime?.startsWith("video/") && a.url ? (
                  <video className="att-chip__thumb" src={a.url} muted />
                ) : (
                  <span className="att-chip__kind mono" aria-hidden>
                    {a.kind === "browser"
                      ? "link"
                      : a.mime === "application/pdf"
                        ? "pdf"
                        : "file"}
                  </span>
                )}
                <span className="att-chip__label">{a.label}</span>
                {a.meta ? <span className="att-chip__meta mono">{a.meta}</span> : null}
                <button
                  type="button"
                  className="att-chip__x"
                  aria-label={`Remove ${a.label}`}
                  onClick={() => removeAtt(a.id)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        <textarea
          ref={taRef}
          className="composer__textarea"
          value={draft}
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={onKeyDown}
          rows={1}
          placeholder={
            over
              ? "Release to attach files"
              : placeholders[phIndex]
          }
          aria-label="Prompt"
          name="prompt"
          id="prompt"
          disabled={streaming}
        />

        <div className="composer__footer">
          <div className="composer__footer-left">
            <div className="mode-pick" role="group" aria-label="Add context">
              <button
                type="button"
                className="composer__ctx-btn"
                aria-expanded={showCtx}
                aria-haspopup="menu"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  togglePopover("ctx");
                }}
                onPointerDown={(e) => e.stopPropagation()}
                title="Add context"
                aria-label="Add context"
              >
                +
              </button>
              {showCtx ? (
                <div className="ctx-menu" role="menu" aria-label="Add context">
                  <div className="ctx-menu__head">
                    <span className="ctx-menu__title">Add Context</span>
                    <input
                      className="ctx-menu__search"
                      type="search"
                      placeholder="Filter…"
                      value={ctxFilter}
                      onChange={(e) => setCtxFilter(e.target.value)}
                      aria-label="Filter context actions"
                      autoFocus
                    />
                  </div>
                  <div className="ctx-menu__scroll">
                    {filteredSections.map((s) => {
                      if (s.action) {
                        return (
                          <button
                            key={s.kind}
                            type="button"
                            role="menuitem"
                            className="ctx-sec ctx-sec--action"
                            onClick={() => applyAction(s.action!.id, s.label)}
                          >
                            <span className="ctx-sec__head">
                              <span className="ctx-sec__label">{s.label}</span>
                              {s.action.meta ? (
                                <span className="ctx-sec__meta mono">
                                  {s.action.meta}
                                </span>
                              ) : null}
                            </span>
                          </button>
                        );
                      }
                      const open = s.collapsible
                        ? ctxFilter.trim()
                          ? true
                          : (ctxOpen[s.kind] ?? false)
                        : true;
                      return (
                        <div key={s.kind} className="ctx-sec">
                          {s.collapsible ? (
                            <button
                              type="button"
                              className="ctx-sec__head ctx-sec__head--btn"
                              aria-expanded={open}
                              onClick={() =>
                                setCtxOpen((cur) => ({
                                  ...cur,
                                  [s.kind]: !cur[s.kind],
                                }))
                              }
                              >
                                <span className="ctx-sec__label">{s.label}</span>
                                <span
                                  className="ctx-sec__caret"
                                  aria-hidden
                                  data-open={open ? "true" : "false"}
                                >
                                  ▸
                                </span>
                              </button>
                            ) : (
                              <div className="ctx-sec__head">
                                <span className="ctx-sec__label">{s.label}</span>
                              </div>
                            )}
                          {open ? (
                            <div className="ctx-sec__list">
                              {s.items.map((item) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  role="menuitem"
                                  className="ctx-item"
                                  onClick={() => applyAction(item.id, item.label)}
                                >
                                  <span className="ctx-item__label">
                                    {item.label}
                                  </span>
                                  {item.meta ? (
                                    <span className="ctx-item__meta mono">
                                      {item.meta}
                                    </span>
                                  ) : null}
                                </button>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                    {filteredSections.length === 0 ? (
                      <p className="ctx-menu__empty">No matches.</p>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="mode-pick" role="group" aria-label="Agent mode">
              <button
                type="button"
                className="mode-pick__btn"
                aria-expanded={showModes}
                aria-haspopup="listbox"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  togglePopover("modes");
                }}
                onPointerDown={(e) => e.stopPropagation()}
                title={modeDef.label}
              >
                <span className="mode-pick__label">{modeDef.label}</span>
                <span className="mode-pick__caret" aria-hidden>
                  ▾
                </span>
              </button>
              {showModes ? (
                <div className="mode-pick__menu" role="listbox" aria-label="Modes">
                  {AGENT_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      role="option"
                      aria-selected={m.id === mode}
                      className="mode-pick__item"
                      data-selected={m.id === mode ? "true" : "false"}
                      onClick={() => {
                        onMode(m.id);
                        closePopovers();
                      }}
                    >
                      <span className="mode-pick__label">{m.label}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div
              className="run-pick"
              role="group"
              aria-label="Run mode"
              data-run={runMode}
            >
              {RUN_MODES.map((rm) => (
                <button
                  key={rm.id}
                  type="button"
                  className="run-pick__btn"
                  aria-pressed={runMode === rm.id}
                  data-on={runMode === rm.id ? "true" : "false"}
                  title={rm.hint}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onRunMode(rm.id);
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  <span className="run-pick__dot" aria-hidden />
                  <span className="run-pick__label">{rm.label}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="composer__footer-right">
            <button
              type="button"
              className="btn btn--quiet"
              aria-expanded={showRail}
              onClick={() => togglePopover("rail")}
            >
              {showRail
                ? "Hide models"
                : selected.length > 0
                  ? `Models · ${selected.length}`
                  : "Models"}
            </button>
            <button
              type="button"
              className={`btn btn--solid composer__send${ring ? " composer__send--ring" : ""}`}
              onClick={streaming ? (onInterrupt ?? submit) : submit}
              disabled={!streaming && !canSend}
              data-running={streaming ? "true" : "false"}
              title={streaming ? "Stop the response" : "Send"}
            >
              {streaming ? "Running" : "Send"}
            </button>
          </div>
        </div>
      </div>

      <p className="composer__hint" aria-hidden>
        <kbd>Enter</kbd> send · <kbd>Shift</kbd>+<kbd>Enter</kbd> newline · drag media or files
      </p>

      {showRail ? (
        <div className="rail-host">
          <ModelRail
            selected={selected}
            onToggle={onToggleModel}
            modelList={modelList}
          />
        </div>
      ) : null}
    </div>
  );
}
