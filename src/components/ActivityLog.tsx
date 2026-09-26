import type { ActivityItem } from "../data/mock";

interface Props {
  items: ActivityItem[];
  expandedId: string | null;
  onToggle: (id: string | null) => void;
}

/**
 * Activity ledger — text rows on a hairline rail.
 * State is carried by a CSS dot (running / done), never by a glyph.
 */
export function ActivityLog({ items, expandedId, onToggle }: Props) {
  if (items.length === 0) return null;

  return (
    <div className="activity" role="group" aria-label="Activity log">
      <div className="activity__rail" aria-hidden />
      {items.map((item, i) => {
        const open = expandedId === item.id && Boolean(item.detail);
        const interactive = Boolean(item.detail);

        const body = (
          <>
            <span className="activity__dot" data-status={item.status} aria-hidden />
            <span className="activity__label">{item.label}</span>
            {interactive ? (
              <span className="activity__chev" aria-hidden>
                {open ? "▾" : "▸"}
              </span>
            ) : null}
          </>
        );

        return (
          <div
            key={item.id}
            className="activity__block"
            style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
          >
            {interactive ? (
              <button
                type="button"
                className="activity__row"
                data-status={item.status}
                data-has-detail="true"
                aria-expanded={open}
                onClick={() => onToggle(open ? null : item.id)}
              >
                {body}
              </button>
            ) : (
              <div
                className="activity__row"
                data-status={item.status}
                data-has-detail="false"
              >
                {body}
              </div>
            )}
            <div
              className="activity__detail-wrap"
              data-open={open ? "true" : "false"}
              aria-hidden={!open}
            >
              <div className="activity__detail mono">
                <pre>{item.detail}</pre>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
