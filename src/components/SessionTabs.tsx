import type { Session } from "../data/mock";

interface Props {
  sessions: Session[];
  activeId: string;
  onChange: (id: string) => void;
  onClose: (id: string) => void;
}

/**
 * Freebuff-style horizontal session strip — flat tabs, status marks, × close.
 * (New session lives in the topbar `+`, opencode-style.)
 */
export function SessionTabs({
  sessions,
  activeId,
  onChange,
  onClose,
}: Props) {
  if (sessions.length === 0) return null;

  return (
    <div className="sess-tabs" role="tablist" aria-label="Sessions">
      <div className="sess-tabs__scroll">
        {sessions.map((s) => {
          const active = s.id === activeId;
          const done = !active && s.turns > 0;
          return (
            <div
              key={s.id}
              className="sess-tab"
              data-active={active ? "true" : "false"}
              // wrapper covers the whole tab (padding gaps included) — inner
              // button clicks bubble up, so each click still fires exactly once
              onClick={() => onChange(s.id)}
            >
              <button
                type="button"
                role="tab"
                aria-selected={active}
                className="sess-tab__main"
                title={s.title}
              >
                <span
                  className="sess-tab__status"
                  data-state={active ? "active" : done ? "done" : "idle"}
                  aria-hidden
                />
                <span className="sess-tab__title">{s.title}</span>
              </button>
              <button
                type="button"
                className="sess-tab__close"
                aria-label={`Close ${s.title}`}
                title="Close"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose(s.id);
                }}
              >
                ×
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
