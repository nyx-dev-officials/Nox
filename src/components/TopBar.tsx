import { SessionTabs } from "./SessionTabs";
import type { Session } from "../data/mock";

interface Props {
  sessionId: string;
  sessions: Session[];
  onSession: (id: string) => void;
  onNewSession: () => void;
  onCloseSession: (id: string) => void;
  leftOpen: boolean;
  rightOpen: boolean;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onOpenSettings: () => void;
  onHome: () => void;
}

export function TopBar({
  sessionId,
  sessions,
  onSession,
  onNewSession,
  onCloseSession,
  leftOpen,
  rightOpen,
  onToggleLeft,
  onToggleRight,
  onOpenSettings,
  onHome,
}: Props) {
  return (
    <header className="topbar">
      <div className="topbar__brand">
        <button
          type="button"
          className="btn btn--quiet topbar__new"
          onClick={onNewSession}
          aria-label="New session"
          title="New session"
        >
          +
        </button>
        <button
          type="button"
          className="btn btn--quiet topbar__rail"
          onClick={onToggleLeft}
          aria-pressed={leftOpen}
          title={leftOpen ? "Hide files" : "Show files"}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
            <rect
              x="1.5"
              y="2.5"
              width="11"
              height="9"
              rx="1.5"
              fill="none"
              stroke="currentColor"
            />
            <rect
              x="3"
              y="4"
              width="3.5"
              height="6"
              rx="0.5"
              fill={leftOpen ? "currentColor" : "none"}
              stroke="currentColor"
            />
          </svg>
        </button>
        <button
          type="button"
          className="topbar__home"
          onClick={onHome}
          title="Home · projects & sessions"
          aria-label="Open home dashboard"
        >
          <span className="topbar__mark" aria-hidden>
            N
          </span>
          <span className="topbar__name">NOX</span>
        </button>
      </div>

      <SessionTabs
        sessions={sessions}
        activeId={sessionId}
        onChange={onSession}
        onClose={onCloseSession}
      />

      <div className="topbar__actions">
        <button
          type="button"
          className="btn btn--quiet topbar__rail"
          onClick={onToggleRight}
          aria-pressed={rightOpen}
          title={rightOpen ? "Hide side panel" : "Show side panel"}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
            <rect
              x="1.5"
              y="2.5"
              width="11"
              height="9"
              rx="1.5"
              fill="none"
              stroke="currentColor"
            />
            <rect
              x="7.5"
              y="4"
              width="3.5"
              height="6"
              rx="0.5"
              fill={rightOpen ? "currentColor" : "none"}
              stroke="currentColor"
            />
          </svg>
        </button>
        <button
          type="button"
          className="btn btn--quiet topbar__gear"
          onClick={onOpenSettings}
          title="Settings · density"
          aria-label="Open settings"
        >
          <svg
            className="topbar__gear-icon"
            width="13"
            height="13"
            viewBox="0 0 13 13"
            aria-hidden
          >
            <circle
              cx="6.5"
              cy="6.5"
              r="2.4"
              fill="none"
              stroke="currentColor"
            />
            <path
              d="M6.5 1.5v1.6M6.5 9.9v1.6M1.5 6.5h1.6M9.9 6.5h1.6M3 3l1.1 1.1M8.9 8.9l1.1 1.1M10 3 8.9 4.1M4.1 8.9 3 10"
              stroke="currentColor"
              strokeLinecap="round"
            />
          </svg>
          <span className="topbar__gear-label">Settings</span>
        </button>
      </div>
    </header>
  );
}
