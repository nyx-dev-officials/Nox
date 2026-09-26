import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ALL_SKILLS,
  CODING_QUOTES,
  GIT_CHANGES,
  GIT_REPOS,
  TOOLS,
} from "../data/mock";
import type {
  ChatMsg,
  ModelChip,
  Project,
  QuotaRow,
  Session,
} from "../data/mock";
import type { NoxConfig } from "../config/types";

interface Props {
  sessions: Session[];
  projects: Project[];
  activePath: string;
  activeSessionId: string;
  quotaRows: QuotaRow[];
  providers: NoxConfig["providers"];
  modelList: ModelChip[];
  selectedModelIds: string[];
  messages: ChatMsg[];
  streaming: boolean;
  awaitingApproval: boolean;
  lastActivity: string;
  onOpenSession: (id: string) => void;
  onNewSession: () => void;
  onNewProject: () => void;
  onPickProject: (path: string) => void;
  /** Row menu — close = leave project (list untouched), delete = list UI only. */
  onCloseProject: () => void;
  onDeleteProject: (id: string) => void;
  onRenameProject: (id: string, name: string) => void;
  onOpenSettings: () => void;
  onOpenHelp: () => void;
  onOpenDesk: () => void;
}

const isOlder = (touched: string) => /(\d+d\b|yesterday|\d+w\b|ago)/i.test(touched);

const letterOf = (name: string) => name.trim().charAt(0).toUpperCase() || "?";

const CONTEXT_BUDGET = 128_000;

/** Quote of the day — fixed at load so renders stay pure. */
const DAILY_QUOTE =
  CODING_QUOTES[Math.floor(Date.now() / 86_400_000) % CODING_QUOTES.length];

/** Which brief NOX is on — fixed at load so renders stay pure. */
const NOX_HOUR = new Date().getHours();
const NOX_SLOT =
  NOX_HOUR < 5
    ? "night shift"
    : NOX_HOUR < 12
      ? "morning brief"
      : NOX_HOUR < 18
        ? "afternoon run"
        : "evening pass";

/** NOX greetings — typed out line by line by <Greet />. */
const NOX_GREETINGS = [
  "Hello, operator — what are we gonna build today?",
  NOX_HOUR < 5 || NOX_HOUR >= 22
    ? "Late night, operator — NOX doesn't sleep. Building?"
    : NOX_HOUR < 12
      ? "Morning, operator — the lane is warm. What's first?"
      : NOX_HOUR < 18
        ? "Afternoon, operator — the lane is humming. What's next?"
        : "Evening, operator — the desk is yours. What's the move?",
  "Point me at a repo, operator — I'll take it from there.",
];

/** Typewriter cadence: hold after each line; full text under reduced motion. */
const GREET_HOLD = 96;
const GREET_TOTAL = NOX_GREETINGS.reduce((n, g) => n + g.length + GREET_HOLD, 0);
const CALM =
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Card({
  label,
  action,
  wide,
  go,
  menu,
  children,
}: {
  label: string;
  action?: ReactNode;
  wide?: boolean;
  go?: () => void;
  menu?: boolean;
  children: ReactNode;
}) {
  const cls = `dash-card${wide ? " dash-card--wide" : ""}${
    go ? " dash-card--link" : ""
  }`;
  return (
    <section className={cls} data-menu={menu ? "true" : undefined} onClick={go}>
      <header className="dash-card__head">
        <span className="dash-card__label">{label}</span>
        <span className="dash-card__side">
          {action}
          {go ? (
            <span className="dash-card__go" aria-hidden>
              <svg
                width="12"
                height="12"
                viewBox="0 0 12 12"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
              >
                <path
                  d="M3.5 8.5 8.5 3.5M4.5 3.5h4v4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          ) : null}
        </span>
      </header>
      {children}
    </section>
  );
}

function SessionRow({
  session,
  active,
  onOpen,
}: {
  session: Session;
  active: boolean;
  onOpen: (id: string) => void;
}) {
  return (
    <button
      type="button"
      className="home__sess"
      data-active={active ? "true" : undefined}
      onClick={() => onOpen(session.id)}
    >
      <span className="home__sess-ic" aria-hidden>
        N
      </span>
      <span className="home__sess-title">{session.title}</span>
      <span className="home__sess-meta mono">{session.touched}</span>
    </button>
  );
}

/** Streaming greeting — NOX speaking to the operator (isolated tick). */
function Greet() {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 45);
    return () => window.clearInterval(id);
  }, []);

  let at = tick % GREET_TOTAL;
  let line = NOX_GREETINGS[0];
  for (const g of NOX_GREETINGS) {
    const span = g.length + GREET_HOLD;
    if (at < span) {
      line = g;
      break;
    }
    at -= span;
  }
  const typed = CALM ? line : line.slice(0, at);

  return (
    <>
      <p className="dash-greet__text">
        {typed}
        <span className="dash-greet__caret" aria-hidden />
      </p>
      <p className="dash-sub">&mdash; nox &middot; {NOX_SLOT}</p>
    </>
  );
}

export function Home({
  sessions,
  projects,
  activePath,
  activeSessionId,
  quotaRows,
  providers,
  modelList,
  selectedModelIds,
  messages,
  streaming,
  awaitingApproval,
  lastActivity,
  onOpenSession,
  onNewSession,
  onNewProject,
  onPickProject,
  onCloseProject,
  onDeleteProject,
  onRenameProject,
  onOpenSettings,
  onOpenHelp,
  onOpenDesk,
}: Props) {
  const [query, setQuery] = useState("");
  const [reposOpen, setReposOpen] = useState(false);
  const [projMenu, setProjMenu] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const activeName =
    activePath.split(/[\\/]/).filter(Boolean).pop() || activePath || "workspace";
  const activeSession = sessions.find((s) => s.id === activeSessionId);

  /* close the row menu / inline rename when clicking anywhere outside it */
  useEffect(() => {
    if (!projMenu && !renamingId) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest(".home__proj-wrap")) return;
      setProjMenu(null);
      setRenamingId(null);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [projMenu, renamingId]);

  const { today, past } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const hits = q
      ? sessions.filter((s) => s.title.toLowerCase().includes(q))
      : sessions;
    const t = hits.filter((s) => !isOlder(s.touched));
    return {
      today: t,
      past: hits.filter((s) => isOlder(s.touched)),
    };
  }, [sessions, query]);

  const ctx = useMemo(() => {
    let inChars = 0;
    let outChars = 0;
    for (const m of messages) {
      if (m.role === "user") inChars += m.text.length;
      else if (m.role === "assistant") outChars += m.text.length;
    }
    const tokens = Math.round((inChars + outChars) / 4);
    return {
      inTok: Math.round(inChars / 4),
      outTok: Math.round(outChars / 4),
      tokens,
      pct: Math.min(100, Math.round((tokens / CONTEXT_BUDGET) * 100)),
    };
  }, [messages]);

  const providerKeys: [string, boolean][] = [
    ["OpenRouter", Boolean(providers.openrouter?.apiKey)],
    ["Zen", Boolean(providers.zen?.apiKey)],
    ["Google", Boolean(providers.google?.apiKey)],
  ];

  const gitModified = GIT_CHANGES.filter((c) => c.status === "M").length;
  const gitAdded = GIT_CHANGES.filter((c) => c.status === "A").length;
  const gitDeleted = GIT_CHANGES.filter((c) => c.status === "D").length;

  const lineup = selectedModelIds
    .map((id) => modelList.find((m) => m.id === id))
    .filter((m): m is ModelChip => Boolean(m));

  const invChecks = [
    ALL_SKILLS.length > 0,
    TOOLS.length > 0,
    lineup.length > 0,
    sessions.length > 0,
  ];
  const invHits = invChecks.filter(Boolean).length;
  const invOk = invHits === invChecks.length;

  const liveTone = streaming ? "run" : awaitingApproval ? "warn" : "idle";
  const liveLabel = streaming
    ? "streaming"
    : awaitingApproval
      ? "needs approval"
      : "idle";

  const empty = today.length === 0 && past.length === 0;

  return (
    <div className="home">
      <aside className="home__side">
        <div className="home__head">
          <span className="home__label">Projects</span>
          <button
            type="button"
            className="home__add"
            onClick={onNewProject}
            title="Open project folder"
            aria-label="Open project folder"
          >
            <svg width="13" height="13" viewBox="0 0 14 14" aria-hidden>
              <path
                d="M1.5 3.5h3.6l1.3 1.7h6.1v6.3H1.5z"
                fill="none"
                stroke="currentColor"
              />
              <path d="M7 6.6v3M5.5 8.1h3" stroke="currentColor" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="home__list">
          {projects.map((p) => {
            const active = p.path === activePath;
            return (
              <div key={p.id} className="home__proj-wrap">
                {renamingId === p.id ? (
                  <input
                    className="home__rename"
                    value={renameDraft}
                    autoFocus
                    aria-label={`Rename ${p.name}`}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        const t = renameDraft.trim();
                        if (t) onRenameProject(p.id, t);
                        setRenamingId(null);
                      } else if (e.key === "Escape") {
                        setRenamingId(null);
                      }
                    }}
                    onBlur={() => {
                      const t = renameDraft.trim();
                      if (t && t !== p.name) onRenameProject(p.id, t);
                      setRenamingId(null);
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className="home__proj"
                    data-active={active ? "true" : undefined}
                    onClick={() => onPickProject(p.path)}
                    title={p.path}
                  >
                    <span className="home__proj-av" aria-hidden>
                      {letterOf(p.name)}
                    </span>
                    <span className="home__proj-name">{p.name}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="home__proj-more"
                  aria-label={`Options for ${p.name}`}
                  aria-haspopup="menu"
                  aria-expanded={projMenu === p.id}
                  onClick={() => setProjMenu(projMenu === p.id ? null : p.id)}
                >
                  ⋯
                </button>
                {projMenu === p.id ? (
                  <div className="home__proj-menu dash-menu" role="menu">
                    <button
                      type="button"
                      className="dash-menu__item"
                      role="menuitem"
                      onClick={() => {
                        setProjMenu(null);
                        setRenamingId(p.id);
                        setRenameDraft(p.name);
                      }}
                    >
                      Rename
                    </button>
                    {active ? (
                      <button
                        type="button"
                        className="dash-menu__item"
                        role="menuitem"
                        onClick={() => {
                          setProjMenu(null);
                          onCloseProject();
                        }}
                      >
                        Close
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="dash-menu__item dash-menu__item--danger"
                      role="menuitem"
                      onClick={() => {
                        setProjMenu(null);
                        onDeleteProject(p.id);
                      }}
                    >
                      Delete
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        <div className="home__foot">
          <button type="button" className="home__link" onClick={onOpenSettings}>
            <svg width="13" height="13" viewBox="0 0 13 13" aria-hidden>
              <circle cx="6.5" cy="6.5" r="2.4" fill="none" stroke="currentColor" />
              <path
                d="M6.5 1.5v1.6M6.5 9.9v1.6M1.5 6.5h1.6M9.9 6.5h1.6M3 3l1.1 1.1M8.9 8.9l1.1 1.1M10 3 8.9 4.1M4.1 8.9 3 10"
                stroke="currentColor"
                strokeLinecap="round"
              />
            </svg>
            Settings
          </button>
          <button type="button" className="home__link" onClick={onOpenHelp}>
            <svg width="13" height="13" viewBox="0 0 14 14" aria-hidden>
              <circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" />
              <path
                d="M5.4 5.3a1.7 1.7 0 1 1 2.3 1.6c-.5.2-.7.6-.7 1.1"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
              />
              <circle cx="7" cy="10.2" r="0.6" fill="currentColor" />
            </svg>
            Help
          </button>
        </div>
      </aside>

      <section className="home__main">
        <div className="home__search">
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
            <circle cx="6" cy="6" r="4.2" fill="none" stroke="currentColor" />
            <path d="m9.2 9.2 3 3" stroke="currentColor" strokeLinecap="round" />
          </svg>
          <input
            className="home__search-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search sessions in ${activeName}`}
            aria-label="Search sessions"
          />
        </div>
      </section>

      <section className="home__cards home__cards--l" aria-label="Dashboard">
          <Card label="Quota & token usage" wide go={onOpenSettings}>
            {quotaRows.length ? (
              <div className="dash-scroll">
                {quotaRows.map((r) => {
                  const pct = Math.min(100, Math.round((r.used / r.limit) * 100));
                  return (
                    <div key={r.id} className="dash-quota">
                      <div className="dash-quota__row">
                        <span className="dash-quota__name">{r.provider}</span>
                        <span className="dash-quota__val mono">
                          {r.used}/{r.limit}
                        </span>
                      </div>
                      <div
                        className="dash-meter"
                        role="meter"
                        aria-valuenow={pct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${r.provider} usage`}
                      >
                        <span
                          className="dash-meter__fill"
                          data-hot={pct >= 80 ? "true" : undefined}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="dash-empty">All clear — no limits in play.</p>
            )}
          </Card>

          <Card label="NOX says" go={onNewSession}>
            <Greet />
          </Card>

          <Card label="Nox core" go={onOpenDesk}>
            <div className="dash-live">
              <span className="dash-dot" data-tone={liveTone} aria-hidden />
              <span className="dash-live__s">{liveLabel}</span>
            </div>
            <p className="dash-sub dash-trunc">
              {lastActivity || "All systems quiet."}
            </p>
          </Card>

          <Card label="Account" wide go={onOpenSettings}>
            <div className="dash-user">
              <span className="dash-user__av" aria-hidden>
                N
              </span>
              <div className="dash-user__meta">
                <div className="dash-user__name">nox operator</div>
              </div>
            </div>
            <ul className="dash-keys">
              {providerKeys.map(([label, on]) => (
                <li key={label} className="dash-key">
                  <span className="dash-dot" data-on={on ? "true" : undefined} aria-hidden />
                  {label}
                  <span className="dash-key__s mono">{on ? "connected" : "no key"}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card label="Context budget" wide go={onOpenDesk}>
            <div className="dash-stats">
              <div className="dash-stat">
                <b className="dash-stat__n">{ctx.pct}%</b>
                <span className="dash-stat__l">of 128k</span>
              </div>
              <div className="dash-stat">
                <b className="dash-stat__n">{ctx.tokens}</b>
                <span className="dash-stat__l">tokens est.</span>
              </div>
            </div>
            <div
              className="dash-meter"
              role="meter"
              aria-valuenow={ctx.pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Context usage"
            >
              <span
                className="dash-meter__fill"
                data-hot={ctx.pct >= 80 ? "true" : undefined}
                style={{ width: `${Math.max(ctx.pct, 1)}%` }}
              />
            </div>
            <p className="dash-sub">
              in {ctx.inTok} · out {ctx.outTok} — estimate
            </p>
          </Card>
        </section>

        <section className="home__cards home__cards--r" aria-label="More dashboard">
          <Card
            label="Git changes"
            go={() => setReposOpen((v) => !v)}
            menu={reposOpen}
          >
            <div className="dash-stats">
              <div className="dash-stat">
                <b className="dash-stat__n">{GIT_CHANGES.length}</b>
                <span className="dash-stat__l">files changed</span>
              </div>
            </div>
            <p className="dash-sub">
              {gitModified} modified · {gitAdded} added · {gitDeleted} deleted
            </p>
            {GIT_CHANGES.slice(0, 2).map((c) => (
              <p key={c.path} className="dash-path mono">
                {c.status} {c.path}
              </p>
            ))}
            {reposOpen ? (
              <div className="dash-menu" role="menu">
                {GIT_REPOS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className="dash-menu__item"
                    role="menuitem"
                    onClick={(e) => {
                      e.stopPropagation();
                      setReposOpen(false);
                      window.open(r.url, "_blank", "noopener,noreferrer");
                    }}
                  >
                    <span className="dash-menu__n">{r.name}</span>
                    <span className="dash-menu__b mono">{r.branch}</span>
                    <svg
                      className="dash-menu__go"
                      width="11"
                      height="11"
                      viewBox="0 0 12 12"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      aria-hidden
                    >
                      <path
                        d="M3.5 8.5 8.5 3.5M4.5 3.5h4v4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                ))}
              </div>
            ) : null}
          </Card>

          <Card
            label="Model lineup"
            go={onOpenDesk}
            action={
              <button type="button" className="dash-link" onClick={onOpenDesk}>
                switch
              </button>
            }
          >
            {lineup.length ? (
              <div className="dash-chips">
                {lineup.map((m) => (
                  <span key={m.id} className="chip">
                    {m.label}
                  </span>
                ))}
              </div>
            ) : (
              <p className="dash-empty">No models selected.</p>
            )}
            <p className="dash-sub">{lineup.length} free models active</p>
          </Card>

          <Card label="Project health" wide>
            <div className="dash-projs">
              {projects.map((p) => {
                const count = sessions.filter(
                  (s) => s.workspaceId === p.workspaceId,
                ).length;
                const last = sessions.find((s) => s.workspaceId === p.workspaceId);
                return (
                  <button
                    key={p.id}
                    type="button"
                    className="dash-proj"
                    data-active={p.path === activePath ? "true" : undefined}
                    onClick={() => {
                      onPickProject(p.path);
                      onOpenDesk();
                    }}
                  >
                    <span className="home__proj-av" aria-hidden>
                      {letterOf(p.name)}
                    </span>
                    <span className="dash-proj__n">{p.name}</span>
                    <span className="dash-proj__c mono">
                      {count} sess{last ? ` · ${last.touched}` : ""}
                    </span>
                  </button>
                );
              })}
            </div>
          </Card>

          <Card
            label="Inventory"
            wide
            go={onOpenDesk}
            action={
              <span className="dash-sub">{ALL_SKILLS.length + TOOLS.length} on hand</span>
            }
          >
            <div className="dash-stats">
              <div className="dash-stat">
                <b className="dash-stat__n">{ALL_SKILLS.length}</b>
                <span className="dash-stat__l">skills</span>
              </div>
              <div className="dash-stat">
                <b className="dash-stat__n">{TOOLS.length}</b>
                <span className="dash-stat__l">tools</span>
              </div>
              <div className="dash-stat">
                <b className="dash-stat__n">{modelList.length}</b>
                <span className="dash-stat__l">models</span>
              </div>
              <div className="dash-stat">
                <b className="dash-stat__n">{sessions.length}</b>
                <span className="dash-stat__l">sessions</span>
              </div>
            </div>
            <p className="dash-health">
              <span
                className="dash-dot"
                data-on={invOk ? "true" : undefined}
                data-tone={invOk ? undefined : "warn"}
                aria-hidden
              />
              {invOk ? "all healthy · usable" : "needs attention"} ·{" "}
              {invHits}/{invChecks.length} verified
            </p>
          </Card>

          <Card
            label="Focus"
            wide
            go={
              activeSession
                ? () => onOpenSession(activeSession.id)
                : onNewSession
            }
          >
            <p className="dash-quote">&ldquo;{DAILY_QUOTE.text}&rdquo;</p>
            <p className="dash-sub">&mdash; {DAILY_QUOTE.by}</p>
          </Card>
        </section>

      <aside className="home__sessions" aria-label="Sessions">
        <div className="home__sess-scroll">
          <div className="home__sec">
            <div className="home__sec-head">
              <span className="home__sec-title">Today</span>
              <button type="button" className="home__new" onClick={onNewSession}>
                <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden>
                  <path
                    d="M9.2 2.3 11.7 4.8 5 11.5H2.5V9z"
                    fill="none"
                    stroke="currentColor"
                    strokeLinejoin="round"
                  />
                  <path d="M8 3.5l2.5 2.5" stroke="currentColor" />
                </svg>
                New session
              </button>
            </div>
            <div className="home__list">
              {today.map((s) => (
                <SessionRow
                  key={s.id}
                  session={s}
                  active={s.id === activeSessionId}
                  onOpen={onOpenSession}
                />
              ))}
            </div>
          </div>

          {past.length ? (
            <div className="home__sec">
              <div className="home__sec-head">
                <span className="home__sec-title">Older</span>
              </div>
              <div className="home__list">
                {past.map((s) => (
                  <SessionRow
                    key={s.id}
                    session={s}
                    active={s.id === activeSessionId}
                    onOpen={onOpenSession}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {empty ? <p className="home__empty">No sessions match.</p> : null}
        </div>
      </aside>
    </div>
  );
}
