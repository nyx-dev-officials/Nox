import { useMemo, useRef, useState } from "react";
import {
  DIFF_BY_FILE,
  DIFF_FILES,
  FADE_SKILLS,
  OUTLINE,
  QUEUE_SEED,
  SKILL_CHIPS,
  TERM_LINES,
  skillLoadAllPrompt,
  skillLoadPrompt,
} from "../data/mock";
import type { DiffLine, QueueItem } from "../data/mock";

type RightTab = "queue" | "changes" | "files" | "preview" | "term";

const KIND_GLYPH = { fn: "ƒ", type: "t", const: "c" } as const;

function splitPath(path: string) {
  const i = path.lastIndexOf("/");
  return i === -1
    ? { dir: "", base: path }
    : { dir: path.slice(0, i), base: path.slice(i + 1) };
}

function DiffBody({ lines }: { lines: DiffLine[] }) {
  return (
    <table className="diff__table">
      <tbody>
        {lines.map((line, i) => {
          if (line.type === "hunk") {
            return (
              <tr key={`h-${i}`} data-type="hunk">
                <td className="diff__n mono" colSpan={3}>
                  {line.text}
                </td>
              </tr>
            );
          }
          return (
            <tr key={`${line.n}-${line.type}-${i}`} data-type={line.type}>
              <td className="diff__n mono">{line.n ?? ""}</td>
              <td className="diff__sign mono" aria-hidden>
                {line.type === "add" ? "+" : line.type === "del" ? "−" : " "}
              </td>
              <td className="diff__code mono">{line.text || " "}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

interface QueuePaneProps {
  onLoadSkill: (prompt: string) => void;
}

function QueuePane({ onLoadSkill }: QueuePaneProps) {
  const [missionOn, setMissionOn] = useState(false);
  const [goals, setGoals] = useState("");
  const [skills] = useState<string[]>(["review", "test"]);
  const [queue, setQueue] = useState<QueueItem[]>(QUEUE_SEED);
  const [effort, setEffort] = useState(2);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const qSeq = useRef(0);
  const flashTimer = useRef<number | undefined>(undefined);

  /** Click → load "load this skill" prompt into the composer draft. */
  const clickSkill = (label: string) => {
    onLoadSkill(skillLoadPrompt(label));
    setFlash(label);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(null), 1600);
  };

  const enqueue = () => {
    qSeq.current += 1;
    const goalLine = missionOn && goals.trim() ? goals.trim() : undefined;
    setQueue((prev) => [
      ...prev,
      {
        id: `q-${qSeq.current}`,
        title: goalLine
          ? goalLine.slice(0, 64)
          : missionOn
            ? "Mission · next step"
            : "Apply selected skills",
        status: "queued",
        meta: skills.length ? skills.join(" · ") : undefined,
      },
    ]);
  };

  return (
    <div className="rp-queue scroll" aria-label="Queue">
      <button
        type="button"
        className="mission"
        data-on={missionOn ? "true" : "false"}
        onClick={() => setMissionOn((v) => !v)}
        aria-pressed={missionOn}
      >
        <span className="mission__toggle" aria-hidden>
          <span className="mission__knob" />
        </span>
        <span className="mission__label">Mission</span>
        <span className="mission__value mono">
          {missionOn
            ? goals.trim()
              ? goals.trim().slice(0, 36)
              : "Set goals…"
            : "Off — freeform"}
        </span>
        <span className="mission__chev" aria-hidden>
          ▾
        </span>
      </button>

      {missionOn ? (
        <>
          <label className="mission-goals">
            <span className="mission-goals__label">Goals</span>
            <textarea
              className="mission-goals__input"
              value={goals}
              onChange={(e) => setGoals(e.target.value)}
              rows={3}
              placeholder="Ship the PR, keep tests green…"
              aria-label="Mission goals"
            />
          </label>
          <div className="effort-wrap">
            <span className="effort-wrap__label">Effort</span>
            <div className="effort" role="group" aria-label="Mission effort 1–5">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  className="effort__pip"
                  data-on={n <= effort ? "true" : "false"}
                  aria-label={`Effort ${n} of 5`}
                  aria-pressed={n === effort}
                  title={
                    n === 1
                      ? "1 — light, minimal steps"
                      : n === 2
                        ? "2 — balanced (default)"
                        : n === 3
                          ? "3 — thorough"
                          : n === 4
                            ? "4 — deep"
                            : "5 — max depth"
                  }
                  onClick={() => setEffort(n)}
                >
                  {n}
                </button>
              ))}
            </div>
            <span className="effort-wrap__hint mono">
              {effort <= 2 ? "light → deep" : "deep"} · {effort}/5
            </span>
          </div>
        </>
      ) : null}

      <section className="rp-sec">
        <header className="rp-sec__head">
          <h3 className="rp-sec__title">Skills</h3>
          <div className="rp-sec__actions">
            <button
              type="button"
              className="rp-icon-btn"
              aria-label="Add skill"
              title="Add"
              onClick={() => {
                const name = window.prompt("Skill name", "refactor");
                if (name?.trim()) {
                  clickSkill(name.trim());
                }
              }}
            >
              +
            </button>
          </div>
        </header>
        <div className="skill-chips">
          {SKILL_CHIPS.map((s) => (
            <button
              key={s.id}
              type="button"
              className="skill-chip skill-chip--imp"
              data-on={skills.includes(s.id) ? "true" : "false"}
              aria-pressed={skills.includes(s.id)}
              title={`Load "${s.label}" skill into the prompt`}
              onClick={() => clickSkill(s.label)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div
          className={`skill-fade${skillsOpen ? " skill-fade--open" : ""}`}
          aria-label="More skills"
        >
          {FADE_SKILLS.map((s) => (
            <button
              key={s.id}
              type="button"
              className="skill-chip skill-chip--fade"
              title={`Load "${s.label}" skill into the prompt`}
              onClick={() => clickSkill(s.label)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="skill-actions">
          <span
            className="skill-flash mono"
            role="status"
            data-on={flash ? "true" : "false"}
          >
            {flash ? `skill · ${flash} loaded` : ""}
          </span>
          <button
            type="button"
            className="skill-count"
            aria-expanded={skillsOpen}
            onClick={() => setSkillsOpen((v) => !v)}
          >
            <span className="mono">
              {skillsOpen
                ? "Show less"
                : `${SKILL_CHIPS.length + FADE_SKILLS.length} skills`}
            </span>
            <span aria-hidden data-open={skillsOpen ? "true" : "false"}>
              ▾
            </span>
          </button>
          <button
            type="button"
            className="skill-load-all"
            title="Load every skill into the prompt for this turn"
            onClick={() => onLoadSkill(skillLoadAllPrompt())}
          >
            Load all skills
          </button>
        </div>
      </section>

      <section className="rp-sec">
        <header className="rp-sec__head">
          <h3 className="rp-sec__title">Queue</h3>
          <button type="button" className="btn btn--quiet rp-chip" onClick={enqueue}>
            Add to queue
          </button>
        </header>
        {queue.length === 0 ? (
          <p className="rp-empty">Nothing queued.</p>
        ) : (
          <ul className="queue-list">
            {queue.map((q, i) => (
              <li key={q.id} className="queue-row" data-status={q.status}>
                <span className="queue-row__n mono">{String(i + 1).padStart(2, "0")}</span>
                <span className="queue-row__body">
                  <span className="queue-row__title">{q.title}</span>
                  {q.meta ? <span className="queue-row__meta mono">{q.meta}</span> : null}
                </span>
                <span
                  className="queue-row__status"
                  data-status={q.status}
                  aria-hidden
                />
                <button
                  type="button"
                  className="queue-row__x"
                  aria-label="Remove"
                  onClick={() =>
                    setQueue((prev) => prev.filter((x) => x.id !== q.id))
                  }
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function PreviewPane() {
  return (
    <div className="rp-preview" aria-label="Preview">
      <div className="preview-chrome">
        <span className="preview-chrome__dot" />
        <span className="preview-chrome__url mono">localhost:5173</span>
        <span className="preview-chrome__badge mono">live</span>
      </div>
      <div className="preview-frame">
        <div className="preview-empty">
          <span className="preview-empty__mark" aria-hidden>
            N
          </span>
          <p>No preview yet</p>
          <span className="mono dim">Start the dev server to dock it here.</span>
        </div>
      </div>
    </div>
  );
}

export function RightPanel({
  onLoadSkill,
}: {
  onLoadSkill: (prompt: string) => void;
}) {
  const [tab, setTab] = useState<RightTab>("queue");
  const [activeFile, setActiveFile] = useState(DIFF_FILES[0].path);
  const [selectedOutline, setSelectedOutline] = useState("o1");

  const current = DIFF_FILES.find((f) => f.path === activeFile) ?? DIFF_FILES[0];
  const lines = DIFF_BY_FILE[current.path] ?? [];

  const totalAdd = DIFF_FILES.reduce((s, f) => s + f.add, 0);
  const totalDel = DIFF_FILES.reduce((s, f) => s + f.del, 0);

  const outlineGroups = useMemo(() => {
    const order = ["fn", "type", "const"] as const;
    const labels = { fn: "Functions", type: "Types", const: "Constants" } as const;
    return order.map((k) => ({
      key: k,
      label: labels[k],
      items: OUTLINE.filter((o) => o.kind === k),
    }));
  }, []);

  const meta =
    tab === "changes" ? (
      <span className="rp-patch mono" aria-label="Patch totals">
        <em>+{totalAdd}</em>
        <s>−{totalDel}</s>
      </span>
    ) : tab === "term" ? (
      <span className="rp-patch rp-patch--ok mono">
        <em>ok</em>
      </span>
    ) : tab === "queue" ? (
      <span className="rp-patch mono">
        <em>{SKILL_CHIPS.length}</em>
        <span className="rp-patch__unit">skills</span>
      </span>
    ) : tab === "preview" ? (
      <span className="rp-patch rp-patch--ok mono">
        <em>live</em>
      </span>
    ) : (
      <span className="rp-patch mono">
        <em>{OUTLINE.length}</em>
        <span className="rp-patch__unit">sym</span>
      </span>
    );

  return (
    <aside className="panel panel-right" aria-label="Inspector">
      <div className="panel-head">
        <div className="tabs" role="tablist" aria-label="Right panel">
          {(
            [
              ["queue", "Queue"],
              ["changes", "Changes"],
              ["files", "Files"],
              ["preview", "Preview"],
              ["term", "Terminal"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className="tabs__btn"
              data-active={tab === id ? "true" : "false"}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="rp-meta">{meta}</span>
      </div>

      {tab === "queue" ? (
        <QueuePane onLoadSkill={onLoadSkill} />
      ) : tab === "changes" ? (
        <div className="rp-diff" aria-label="Workspace diff">
          <div className="rp-diff__bar">
            <div className="rp-diff__stats">
              <span className="rp-stat" data-k="files">
                {DIFF_FILES.length} files
              </span>
              <span className="rp-stat" data-k="add">
                +{totalAdd}
              </span>
              <span className="rp-stat" data-k="del">
                −{totalDel}
              </span>
            </div>
            <div className="rp-diff__actions">
              <button type="button" className="btn btn--quiet rp-chip">
                Stage all
              </button>
              <button type="button" className="btn btn--quiet rp-chip">
                Revert
              </button>
            </div>
          </div>

          <ul className="diff-files">
            {DIFF_FILES.map((f) => {
              const { dir, base } = splitPath(f.path);
              return (
                <li key={f.path}>
                  <button
                    type="button"
                    className="diff-files__row"
                    data-active={f.path === activeFile ? "true" : "false"}
                    onClick={() => setActiveFile(f.path)}
                  >
                    <span className="diff-files__status" data-s={f.status}>
                      {f.status}
                    </span>
                    <span className="diff-files__name">
                      <span className="diff-files__dir">{dir ? `${dir}/` : ""}</span>
                      <span className="diff-files__base">{base}</span>
                    </span>
                    <span className="diff-files__stat">
                      <em>+{f.add}</em> <s>−{f.del}</s>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="diff__file mono">
            <span className="diff__file-dir">{current.dir}/</span>
            <span className="diff__file-base">{current.base}</span>
            <span className="diff__file-badge">workspace</span>
          </div>

          <div className="diff__scroll scroll">
            <DiffBody lines={lines} />
          </div>
        </div>
      ) : tab === "files" ? (
        <div className="rp-outline scroll">
          <div className="crumb mono">
            <span>src</span>
            <span className="crumb__sep">/</span>
            <span>lib</span>
            <span className="crumb__sep">/</span>
            <span className="crumb__leaf">router.ts</span>
          </div>
          <div className="rp-outline__head">
            <span>Outline</span>
            <span className="mono dim">{OUTLINE.length}</span>
          </div>
          {outlineGroups.map((g) => (
            <section key={g.key} className="outline-group">
              <h3 className="outline-group__title">
                <span className="outline-group__kind" data-k={g.key}>
                  {KIND_GLYPH[g.key]}
                </span>
                {g.label}
                <span className="outline-group__count mono">{g.items.length}</span>
              </h3>
              <ul className="outline">
                {g.items.map((o) => (
                  <li key={o.id}>
                    <button
                      type="button"
                      className="outline__row"
                      data-selected={selectedOutline === o.id ? "true" : "false"}
                      onClick={() => setSelectedOutline(o.id)}
                    >
                      <span className="outline__kind" data-k={o.kind}>
                        {KIND_GLYPH[o.kind]}
                      </span>
                      <span className="outline__name">{o.name}</span>
                      <span className="outline__line">{o.line}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : tab === "preview" ? (
        <PreviewPane />
      ) : (
        <div className="rp-term" aria-label="Terminal">
          <div className="term-chrome">
            <div className="term-tabs">
              <button type="button" className="term-tab" data-active="true">
                zsh — nox
              </button>
              <button type="button" className="term-plus" aria-label="New terminal">
                +
              </button>
            </div>
          </div>
          <div className="term scroll mono">
            {TERM_LINES.map((line, i) => (
              <div
                key={`${i}-${line.kind}-${line.text}`}
                className="term__line"
                data-kind={line.kind}
              >
                {line.kind === "cmd" ? (
                  <>
                    <span className="term__ps1">›</span> {line.text}
                  </>
                ) : line.kind === "blank" ? (
                  "\u00A0"
                ) : (
                  line.text
                )}
              </div>
            ))}
            <div className="term__line term__line--prompt">
              <span className="term__ps1">›</span> <span className="caret" aria-hidden />
            </div>
          </div>
          <div className="term-status mono">
            <span>exit 0</span>
            <span>utf-8</span>
            <span>~/code/nox</span>
          </div>
        </div>
      )}
    </aside>
  );
}
