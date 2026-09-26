import { useState } from "react";
import { isDesktop } from "../config/store";
import type { ModelCategory, ModelChip } from "../data/mock";
import { MODELS } from "../data/mock";
import { RAIL_GROUPS, providerOf } from "../lib/models";

const CATS: { id: ModelCategory | "all"; label: string }[] = [
  { id: "all", label: "all" },
  { id: "coder", label: "coder" },
  { id: "reason", label: "reason" },
  { id: "fast", label: "fast" },
  { id: "vision", label: "vision" },
  { id: "local", label: "local" },
  { id: "uncensored", label: "raw" },
];

interface Props {
  selected: string[];
  onToggle: (id: string) => void;
  /** Live rail list (App: catalog + allowlist; web: mock MODELS). */
  modelList: ModelChip[];
}

export function ModelRail({ selected, onToggle, modelList }: Props) {
  const [desktop] = useState(() => isDesktop());
  const [cat, setCat] = useState<ModelCategory | "all">("all");
  const [q, setQ] = useState("");
  const [closed, setClosed] = useState<Set<string>>(() => new Set());
  const active = Array.isArray(selected) ? selected : [];

  const all: ModelChip[] = modelList.length ? modelList : MODELS;
  const term = q.trim().toLowerCase();
  const matched = term
    ? all.filter(
        (m) => m.label.toLowerCase().includes(term) || m.id.toLowerCase().includes(term),
      )
    : all;
  const base = cat === "all" ? matched : matched.filter((m) => m.category === cat);
  // Alphabetical everywhere — scanning beats provider-order soup.
  const list = [...base].sort((a, b) => a.label.localeCompare(b.label));

  // Dead tabs die: only categories with at least one model stay clickable.
  // Counts are query-aware — they show how many chips the filter leaves.
  const tabs = CATS.filter((c) => c.id === "all" || all.some((m) => m.category === c.id));
  const countOf = (id: ModelCategory | "all") =>
    id === "all" ? matched.length : matched.filter((m) => m.category === id).length;

  // Desktop rail = provider sections (OpenRouter / OpenCode Zen / Gemini / Ollama / …).
  const groups = desktop
    ? RAIL_GROUPS.map((g) => ({
        ...g,
        items: list.filter((m) => (m.provider ?? providerOf(m.id)) === g.id),
      })).filter((g) => g.items.length > 0)
    : [];
  const groupedIds = new Set(groups.flatMap((g) => g.items.map((m) => m.id)));
  const rest = list.filter((m) => !groupedIds.has(m.id));
  const hasOllama = groups.some((g) => g.id === "ollama");
  const showOllamaHint = desktop && cat === "all" && !term && !hasOllama;

  // Slotted = active picks, pinned above the filter — always visible,
  // even when the current filter/cat would hide them.
  const slotted = active
    .map((id) => all.find((m) => m.id === id))
    .filter((m): m is ModelChip => Boolean(m));

  // A filter query forces every matching group open (results never hide);
  // headers are then plain divs so there are no dead clicks.
  const queryOpen = term !== "";
  const isOpen = (id: string) => queryOpen || !closed.has(id);
  const toggleGroup = (id: string) =>
    setClosed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const chip = (m: ModelChip) => {
    const on = active.includes(m.id);
    return (
      <button
        key={m.id}
        type="button"
        className="model-chip"
        data-slotted={on ? "true" : "false"}
        aria-pressed={on}
        title={desktop ? m.id : undefined}
        onClick={() => onToggle(m.id)}
      >
        {m.label}
        {on ? <em>on</em> : null}
      </button>
    );
  };

  const header = (id: string, label: string, n: number) => {
    const open = isOpen(id);
    if (queryOpen) {
      return (
        <div className="rail__group-h">
          <span className="rail__chev" aria-hidden>
            ▾
          </span>
          {label}
          <em className="rail__n">{n}</em>
        </div>
      );
    }
    return (
      <button
        type="button"
        className="rail__group-h"
        aria-expanded={open}
        onClick={() => toggleGroup(id)}
      >
        <span className="rail__chev" aria-hidden>
          {open ? "▾" : "▸"}
        </span>
        {label}
        <em className="rail__n">{n}</em>
      </button>
    );
  };

  return (
    <div className="rail">
      <div className="rail__filter">
        <span className="rail__filter-icon" aria-hidden>
          /
        </span>
        <input
          className="rail__filter-input"
          type="search"
          placeholder="filter models"
          aria-label="Filter models"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {term ? <span className="rail__filter-n mono">{matched.length}</span> : null}
      </div>

      {slotted.length > 0 ? (
        <div className="rail__group rail__slotted">
          <div className="rail__group-h">
            slotted · <em className="rail__n">{slotted.length}</em>
          </div>
          <div className="rail__models">{slotted.map(chip)}</div>
        </div>
      ) : null}

      <div className="rail__cats" role="tablist" aria-label="Model categories">
        {tabs.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            className="chip"
            aria-selected={c.id === cat}
            data-active={c.id === cat ? "true" : "false"}
            onClick={() => setCat(c.id)}
          >
            {c.label}
            <em className="rail__n">{countOf(c.id)}</em>
          </button>
        ))}
      </div>

      {desktop ? (
        <div className="rail__sections">
          {groups.map((g) => (
            <div className="rail__group" key={g.id}>
              {header(g.id, g.label, g.items.length)}
              {isOpen(g.id) ? (
                <div className="rail__models">{g.items.map(chip)}</div>
              ) : null}
            </div>
          ))}
          {rest.length > 0 ? (
            <div className="rail__group">
              {header("__rest", "other", rest.length)}
              {isOpen("__rest") ? (
                <div className="rail__models">{rest.map(chip)}</div>
              ) : null}
            </div>
          ) : null}
          {showOllamaHint ? (
            <div className="rail__group">
              <div className="rail__group-h">Ollama local</div>
              <div className="rail__models">
                <span className="model-chip model-chip--hint">
                  no local models — run ollama pull &lt;model&gt;
                </span>
              </div>
            </div>
          ) : null}
          {list.length === 0 ? <div className="rail__empty">no models match</div> : null}
        </div>
      ) : list.length > 0 ? (
        <div className="rail__models">{list.map(chip)}</div>
      ) : (
        <div className="rail__empty">no models match</div>
      )}
    </div>
  );
}
