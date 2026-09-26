import { useEffect, useRef, useState } from "react";
import type { ActivityItem, ChatMsg, ContextItem, DebateTurn } from "../data/mock";
import { CODING_QUOTES } from "../data/mock";
import { ActivityLog } from "./ActivityLog";

interface Props {
  sessionId: string;
  messages: ChatMsg[];
  streaming: boolean;
  activeActivity: ActivityItem[];
  streamText: string;
  onDropPaths?: (paths: string[]) => void;
  /** Cut chat back to before this user prompt; restores prompt into draft via return path */
  onUndo?: (messageId: string) => void;
}

function readPaths(e: React.DragEvent): string[] {
  const raw = e.dataTransfer.getData("text/nox-path");
  if (raw) return raw.split(/\s+/).filter(Boolean);
  const uri = e.dataTransfer.getData("text/uri-list");
  if (uri) {
    return uri
      .split(/\r?\n/)
      .map((u) => u.trim())
      .filter(Boolean)
      .map((u) => u.replace(/^file:\/\//, ""));
  }
  const text = e.dataTransfer.getData("text/plain");
  if (text && /[/\\].*\./.test(text)) return [text.trim()];
  return [];
}

function Embeds({ items }: { items: ContextItem[] }) {
  if (!items.length) return null;
  return (
    <div className="msg__embeds" aria-label="Attachments">
      {items.map((a) => {
        if (a.mime?.startsWith("image/") && a.url) {
          return (
            <img
              key={a.id}
              className="msg__embed msg__embed--img"
              src={a.url}
              alt={a.label}
            />
          );
        }
        if (a.mime?.startsWith("video/") && a.url) {
          return (
            <video
              key={a.id}
              className="msg__embed msg__embed--video"
              src={a.url}
              controls
              muted
            />
          );
        }
        if (a.mime?.startsWith("audio/") && a.url) {
          return (
            <audio key={a.id} className="msg__embed msg__embed--audio" controls src={a.url} />
          );
        }
        return (
          <span key={a.id} className="msg__file" title={a.label}>
            <span className="msg__file-kind" aria-hidden>
              {a.kind === "browser"
                ? "link"
                : a.mime === "application/pdf"
                  ? "pdf"
                  : "file"}
            </span>
            <span className="msg__file-label">{a.label}</span>
          </span>
        );
      })}
    </div>
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const DEBATE_PHASES = ["answer", "critique", "fix", "finale"] as const;

/** Collapsible multi-model debate transcript — live while running, folds after. */
function DebateCard({ turns, live }: { turns: DebateTurn[]; live: boolean }) {
  // null = follow `live` (open while the discussion streams, folded when done)
  const [open, setOpen] = useState<boolean | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const isOpen = open ?? live;
  const models = new Set(turns.map((t) => t.model)).size;
  const failed = turns.filter((t) => t.status === "failed").length;
  return (
    <div className="debate">
      <button
        type="button"
        className="debate__head"
        onClick={() => setOpen(!isOpen)}
        aria-expanded={isOpen}
      >
        <span className="debate__title">
          {turns.length
            ? `Debate · ${models} model${models === 1 ? "" : "s"} · ${turns.length} turn${turns.length === 1 ? "" : "s"}`
            : "Debate · starting…"}
        </span>
        <span className="debate__phases">
          {DEBATE_PHASES.map((p) => (
            <span
              key={p}
              className="debate__phase"
              data-on={turns.some((t) => t.phase === p) ? "true" : "false"}
            >
              {p}
            </span>
          ))}
        </span>
        {failed ? <span className="debate__failed">{failed} skipped</span> : null}
        <svg
          className="debate__chev"
          width="12"
          height="12"
          viewBox="0 0 12 12"
          aria-hidden
          data-open={isOpen ? "true" : "false"}
        >
          <path
            d="M3 4.5 6 7.5 9 4.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {isOpen ? (
        <ol className="debate__turns">
          {turns.map((t) => (
            <li
              key={t.id}
              className="debate__turn"
              data-phase={t.phase}
              data-status={t.status}
            >
              <div className="debate__meta">
                <span className="debate__model">{t.model}</span>
                <span className="debate__phase-tag">{t.phase}</span>
                <span className="debate__prov">{t.provider}</span>
              </div>
              <div className="debate__text">{t.text}</div>
              {t.activity?.length ? (
                <ActivityLog
                  items={t.activity}
                  expandedId={expanded}
                  onToggle={setExpanded}
                />
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

export function ChatStream({
  messages,
  streaming,
  activeActivity,
  streamText,
  onDropPaths,
  onUndo,
}: Props) {
  const endRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [quoteI] = useState(() =>
    Math.floor(Math.random() * CODING_QUOTES.length),
  );

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, streaming, activeActivity, streamText]);

  const quote = CODING_QUOTES[quoteI];

  const onCopy = async (m: ChatMsg) => {
    const payload = m.debate?.length
      ? m.debate
          .map((t) => `[${t.phase}] ${t.model} (${t.provider})\n${t.text}`)
          .join("\n\n")
      : m.text;
    const ok = await copyText(payload);
    if (!ok) return;
    setCopiedId(m.id);
    window.setTimeout(() => setCopiedId((cur) => (cur === m.id ? null : cur)), 1400);
  };

  return (
    <div
      className={`chat scroll${over ? " chat--over" : ""}`}
      aria-live="polite"
      onDragOver={(e) => {
        if (!onDropPaths) return;
        if (
          e.dataTransfer.types.includes("text/nox-path") ||
          e.dataTransfer.types.includes("text/plain") ||
          e.dataTransfer.types.includes("Files")
        ) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          setOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setOver(false);
      }}
      onDrop={(e) => {
        if (!onDropPaths) return;
        const paths = readPaths(e);
        if (paths.length) {
          e.preventDefault();
          onDropPaths(paths);
        }
        setOver(false);
      }}
    >
      {over ? (
        <div className="chat__dropzone" aria-hidden>
          <span>Release to attach</span>
        </div>
      ) : null}

      {messages.length === 0 && !streaming ? (
        <div className="chat__empty">
          <blockquote className="chat__quote" key={quote.text}>
            <p>“{quote.text}”</p>
            <cite>— {quote.by}</cite>
          </blockquote>
          <span className="chat__empty-hint">
            Drag a file from the tree to bring it in.
          </span>
        </div>
      ) : null}

      {messages.map((m, i) => (
        <article key={m.id} className="msg" data-role={m.role}>
          {m.debate ? (
            <DebateCard
              turns={m.debate}
              live={streaming && i === messages.length - 1}
            />
          ) : (
            <div className="msg__body">{m.text}</div>
          )}
          <Embeds items={m.attachments ?? []} />
          {m.activity && m.activity.length > 0 ? (
            <ActivityLog
              items={m.activity}
              expandedId={expanded}
              onToggle={setExpanded}
            />
          ) : null}
          <div className="msg__actions">
            <button
              type="button"
              className="msg__action"
              data-copied={copiedId === m.id ? "true" : "false"}
              onClick={() => void onCopy(m)}
              aria-label="Copy message"
              title={copiedId === m.id ? "Copied" : "Copy"}
            >
              <svg width="13" height="13" viewBox="0 0 13 13" aria-hidden>
                <rect
                  x="4.5"
                  y="4.5"
                  width="7.5"
                  height="7.5"
                  rx="1.5"
                  fill="none"
                  stroke="currentColor"
                />
                <path
                  d="M8.5 4.5V2.8A1.3 1.3 0 0 0 7.2 1.5H2.8A1.3 1.3 0 0 0 1.5 2.8v4.4A1.3 1.3 0 0 0 2.8 8.5h1.7"
                  fill="none"
                  stroke="currentColor"
                />
              </svg>
            </button>
            {m.role === "user" && onUndo ? (
              <button
                type="button"
                className="msg__action"
                onClick={() => onUndo(m.id)}
                aria-label="Undo to this prompt"
                title="Roll chat back here and restore the prompt"
              >
                <svg width="13" height="13" viewBox="0 0 13 13" aria-hidden>
                  <path
                    d="M2 6.5h6.2a2.7 2.7 0 1 1 0 5.4H5"
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                  />
                  <path
                    d="M4.6 3.9 2 6.5l2.6 2.6"
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            ) : null}
          </div>
        </article>
      ))}

      {streaming ? (
        <article className="msg" data-role="assistant">
          <ActivityLog
            items={activeActivity}
            expandedId={expanded}
            onToggle={setExpanded}
          />
          <div className="msg__body">
            {streamText ? (
              <>
                {streamText}
                <span className="caret" aria-hidden />
              </>
            ) : (
              <span className="caret" aria-hidden />
            )}
          </div>
        </article>
      ) : null}

      <div ref={endRef} />
    </div>
  );
}
