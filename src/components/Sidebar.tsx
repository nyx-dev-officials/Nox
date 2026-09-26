import { useEffect, useMemo, useState } from "react";
import { FILE_TREE, GIT_CHANGES, SEARCH_HITS } from "../data/mock";
import type { TreeNode } from "../data/mock";
import type { NoxGitStatus, NoxSearchHit } from "../config/types";
import { getBridge, isDesktop } from "../config/store";

type LeftTab = "files" | "search" | "scm";

const EXT_COLOR: Record<string, string> = {
  ts: "sky",
  tsx: "sky",
  css: "violet",
  json: "amber",
  md: "ash",
  html: "crimson",
};

/** Web demo opens the mock tree at the usual folders; desktop starts collapsed. */
const MOCK_OPEN = new Set(["root", "src", "src-comp", "src-lib", "src-hooks", "src-data"]);
const NO_OPEN = new Set<string>();
const MOCK_SELECTED = "src-lib-router";

function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i === -1 ? "" : name.slice(i + 1).toLowerCase();
}

function splitName(name: string): { base: string; ext: string } {
  const i = name.lastIndexOf(".");
  if (i <= 0) return { base: name, ext: "" };
  return { base: name.slice(0, i), ext: name.slice(i) };
}

function pathOf(node: TreeNode, parent?: string): string {
  const prefix = parent ? `${parent}/` : "";
  return `${prefix}${node.name}`;
}

function TreeRow({
  node,
  parentPath,
  openDirs,
  selected,
  onToggleDir,
  onSelect,
}: {
  node: TreeNode;
  parentPath?: string;
  openDirs: Set<string>;
  selected: string;
  onToggleDir: (id: string) => void;
  onSelect: (id: string, path: string) => void;
}) {
  const indent = { paddingLeft: `${8 + node.depth * 12}px` };
  const isOpen = openDirs.has(node.id);
  const isDir = node.kind === "dir";
  const isSel = selected === node.id;
  const { base, ext } = isDir ? { base: node.name, ext: "" } : splitName(node.name);
  const tone = isDir ? "" : (EXT_COLOR[extOf(node.name)] ?? "ash");
  const fullPath = pathOf(node, parentPath);

  return (
    <>
      <button
        type="button"
        className="tree__row"
        style={indent}
        data-selected={isSel ? "true" : "false"}
        data-kind={node.kind}
        aria-expanded={isDir ? isOpen : undefined}
        draggable={!isDir}
        onDragStart={(e) => {
          if (isDir) {
            e.preventDefault();
            return;
          }
          e.dataTransfer.setData("text/nox-path", fullPath);
          e.dataTransfer.effectAllowed = "copy";
        }}
        onClick={() => {
          if (isDir) onToggleDir(node.id);
          else onSelect(node.id, fullPath);
        }}
      >
        <span className="tree__chev" data-dir={isDir ? "true" : "false"} aria-hidden>
          {isDir ? (isOpen ? "▾" : "▸") : ""}
        </span>
        <span className="tree__file" data-tone={isDir ? "dir" : tone} aria-hidden>
          {isDir ? "▰" : ext ? ext.slice(0, 2) : "·"}
        </span>
        <span className="tree__name">
          {isDir ? (
            node.name
          ) : (
            <>
              {base}
              {ext ? <em className="tree__ext">{ext}</em> : null}
            </>
          )}
        </span>
        {!isDir && isSel ? <span className="tree__mark" aria-hidden /> : null}
        {!isDir ? (
          <span className="tree__grab" aria-hidden title="Drag into chat">
            ⋮⋮
          </span>
        ) : null}
      </button>
      {isDir && isOpen && node.children
        ? node.children.map((c) => (
            <TreeRow
              key={c.id}
              node={c}
              parentPath={fullPath}
              openDirs={openDirs}
              selected={selected}
              onToggleDir={onToggleDir}
              onSelect={onSelect}
            />
          ))
        : null}
    </>
  );
}

function basename(path: string): string {
  const parts = path.replace(/\\/g, "/").split("/").filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

interface Props {
  onNewProject: () => void;
  /** Real workspace root from App — switching projects refires every pane. */
  workspacePath: string;
}

export function Sidebar({ onNewProject, workspacePath }: Props) {
  const [desktop] = useState(() => isDesktop());
  const [tab, setTab] = useState<LeftTab>("files");
  const [query, setQuery] = useState(desktop ? "" : "route");
  // Keyed states: `path` names the workspace they belong to, so a project
  // switch renders "loading" instead of stale data (no setState in effects).
  const [openState, setOpenState] = useState<{ path: string; ids: Set<string> }>(() => ({
    path: "",
    ids: NO_OPEN,
  }));
  const [selState, setSelState] = useState<{ path: string; id: string }>({ path: "", id: "" });
  const [tree, setTree] = useState<{ path: string; nodes: TreeNode[] | null; truncated: boolean }>({
    path: "",
    nodes: null,
    truncated: false,
  });
  const [search, setSearch] = useState<{ path: string; q: string; hits: NoxSearchHit[] }>({
    path: "",
    q: "",
    hits: [],
  });
  const [git, setGit] = useState<{ path: string; data: NoxGitStatus | null }>({
    path: "",
    data: null,
  });
  const [activeHit, setActiveHit] = useState(0);
  const [dragFlash, setDragFlash] = useState<string | null>(null);

  /* real project tree — refires whenever the workspace changes */
  useEffect(() => {
    if (!desktop || !workspacePath) return;
    let dead = false;
    void getBridge()
      ?.fsTree(workspacePath)
      .then((res) => {
        if (!dead) setTree({ path: workspacePath, nodes: res.nodes, truncated: res.truncated });
      })
      .catch(() => {
        if (!dead) setTree({ path: workspacePath, nodes: [], truncated: false });
      });
    return () => {
      dead = true;
    };
  }, [desktop, workspacePath]);

  /* workspace grep — debounced, only while the Search pane is visible */
  useEffect(() => {
    if (!desktop || tab !== "search" || !workspacePath) return;
    const term = query.trim();
    if (!term) return;
    let dead = false;
    const timer = window.setTimeout(() => {
      void getBridge()
        ?.fsSearch(workspacePath, term)
        .then((res) => {
          if (!dead) setSearch({ path: workspacePath, q: term, hits: res });
        })
        .catch(() => {
          if (!dead) setSearch({ path: workspacePath, q: term, hits: [] });
        });
    }, 200);
    return () => {
      dead = true;
      window.clearTimeout(timer);
    };
  }, [desktop, tab, workspacePath, query]);

  /* git status — refires whenever the workspace changes */
  useEffect(() => {
    if (!desktop || !workspacePath) return;
    let dead = false;
    void getBridge()
      ?.fsChanges(workspacePath)
      .then((data) => {
        if (!dead) setGit({ path: workspacePath, data });
      })
      .catch(() => {
        if (!dead) setGit({ path: workspacePath, data: { ok: false, branch: "", changes: [] } });
      });
    return () => {
      dead = true;
    };
  }, [desktop, workspacePath]);

  /** Workspace closed from Home → every pane says so instead of loading forever. */
  const noProj = desktop && !workspacePath;
  const folder = basename(workspacePath) || (noProj ? "no project" : "");
  const q = query.trim();

  /* live data vs web mock — null means "still reading" */
  const treeNodes: TreeNode[] | null = desktop
    ? tree.path === workspacePath
      ? tree.nodes
      : null
    : FILE_TREE;
  const roots = (treeNodes ?? []).filter((n) => n.depth === 0);
  const treeLoading = treeNodes === null;
  const truncated = desktop && tree.path === workspacePath && tree.truncated;

  const defaultOpen = desktop ? NO_OPEN : MOCK_OPEN;
  const openDirs = openState.path === workspacePath ? openState.ids : defaultOpen;
  const selected = selState.path === workspacePath ? selState.id : desktop ? "" : MOCK_SELECTED;

  const mockHits = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return SEARCH_HITS;
    return SEARCH_HITS.filter(
      (h) =>
        h.file.toLowerCase().includes(term) || h.text.toLowerCase().includes(term),
    );
  }, [query]);

  const liveHits: NoxSearchHit[] | null = desktop
    ? q !== "" && search.path === workspacePath && search.q === q
      ? search.hits
      : null
    : mockHits;
  const hits = liveHits ?? [];
  const searching = desktop && q !== "" && liveHits === null;

  const gitData: NoxGitStatus | null = desktop
    ? git.path === workspacePath
      ? git.data
      : null
    : { ok: true, branch: "main", changes: GIT_CHANGES };
  const dirty = gitData && gitData.ok ? gitData.changes.length : 0;

  const toggleDir = (id: string) => {
    setOpenState((prev) => {
      const base = prev.path === workspacePath ? prev.ids : defaultOpen;
      const next = new Set(base);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { path: workspacePath, ids: next };
    });
  };

  /** Click = select only. Chat attach happens solely via drag → drop. */
  const handleSelect = (id: string, _path: string) => {
    setSelState({ path: workspacePath, id });
  };

  const flash = (id: string) => {
    setDragFlash(id);
    window.setTimeout(() => setDragFlash((cur) => (cur === id ? null : cur)), 450);
  };

  return (
    <aside className="panel panel-left" aria-label="Project root">
      <div className="side-head" data-flash={dragFlash === "head" ? "true" : "false"}>
        <div className="side-head__row">
          <span className="side-head__dot" aria-hidden />
          <span className="side-head__name">{folder}</span>
          <button
            type="button"
            className="btn btn--quiet side-head__cta"
            onClick={() => {
              flash("head");
              onNewProject();
            }}
            title="Open a different project root — AI edits the whole tree"
          >
            New project
          </button>
        </div>
        <span className="side-head__path" title={workspacePath}>
          {workspacePath || "open a project to start."}
        </span>
        <span className="side-head__hint mono">
          drop files → chat
        </span>
      </div>

      <div className="side-tabs" role="tablist" aria-label="Left panel">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "files"}
          className="side-tabs__btn"
          data-active={tab === "files" ? "true" : "false"}
          onClick={() => setTab("files")}
        >
          <span className="side-tabs__label">Files</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "search"}
          className="side-tabs__btn"
          data-active={tab === "search" ? "true" : "false"}
          onClick={() => setTab("search")}
        >
          <span className="side-tabs__label">Search</span>
          {hits.length > 0 && tab !== "search" ? (
            <span className="side-tabs__count">{hits.length}</span>
          ) : null}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "scm"}
          className="side-tabs__btn"
          data-active={tab === "scm" ? "true" : "false"}
          onClick={() => setTab("scm")}
        >
          <span className="side-tabs__label">Changes</span>
          {dirty > 0 ? (
            <span className="side-tabs__count" data-hot="true">
              {dirty}
            </span>
          ) : null}
        </button>
      </div>

      {tab === "files" ? (
        <nav className="tree scroll" aria-label="File tree">
          <div className="tree__section" aria-hidden>
            {folder}
          </div>
          {noProj ? (
            <div className="pane__state">no project open.</div>
          ) : treeLoading ? (
            <div className="pane__state">reading…</div>
          ) : roots.length === 0 ? (
            <div className="pane__state">empty folder.</div>
          ) : (
            roots.map((n) => (
              <TreeRow
                key={n.id}
                node={n}
                openDirs={openDirs}
                selected={selected}
                onToggleDir={toggleDir}
                onSelect={handleSelect}
              />
            ))
          )}
          {truncated ? <div className="pane__state">large folder · truncated</div> : null}
        </nav>
      ) : tab === "search" ? (
        <div className="side-pane scroll">
          <label className="side-pane__label" htmlFor="side-search">
            Find in project
          </label>
          <div className="side-pane__field">
            <span className="side-pane__field-icon" aria-hidden>
              /
            </span>
            <input
              id="side-search"
              name="side-search"
              type="search"
              className="side-pane__input"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveHit(0);
              }}
              placeholder={desktop ? "grep…" : "routeTurn…"}
            />
            <span className="side-pane__field-n mono">{hits.length}</span>
          </div>
          <ul className="hit-list">
            {noProj ? (
              <li className="hit-list__empty">no project open.</li>
            ) : desktop && q === "" ? (
              <li className="hit-list__empty">type to search —</li>
            ) : searching ? (
              <li className="hit-list__empty">searching…</li>
            ) : hits.length === 0 ? (
              <li className="hit-list__empty">No matches.</li>
            ) : (
              hits.map((h, i) => {
                const dir = h.file.slice(0, h.file.lastIndexOf("/") + 1);
                const base = h.file.slice(h.file.lastIndexOf("/") + 1);
                return (
                  <li key={`${h.file}:${h.line}`}>
                    <button
                      type="button"
                      className="hit"
                      data-active={i === activeHit ? "true" : "false"}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/nox-path", h.file);
                        e.dataTransfer.effectAllowed = "copy";
                      }}
                      onClick={() => {
                        setActiveHit(i);
                        setSelState({ path: workspacePath, id: desktop ? h.file : MOCK_SELECTED });
                      }}
                    >
                      <span className="hit__file">
                        <span className="hit__dir">{dir}</span>
                        <span className="hit__base">{base}</span>
                      </span>
                      <span className="hit__line">{h.line}</span>
                      <span className="hit__text">{h.text}</span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      ) : (
        <div className="side-pane scroll">
          {gitData ? (
            <div className="side-pane__meta">
              <span>{gitData.ok ? `${gitData.changes.length} changes` : "no repo"}</span>
              <span className="side-pane__meta-dim mono">{gitData.branch || "—"}</span>
            </div>
          ) : null}
          <ul className="scm-list">
            {noProj ? (
              <li className="pane__state">no project open.</li>
            ) : !gitData ? (
              <li className="pane__state">reading status…</li>
            ) : !gitData.ok ? (
              <li className="pane__state">not a git repository.</li>
            ) : gitData.changes.length === 0 ? (
              <li className="pane__state">working tree clean.</li>
            ) : (
              gitData.changes.map((c) => {
                const dir = c.path.slice(0, c.path.lastIndexOf("/") + 1);
                const base = c.path.slice(c.path.lastIndexOf("/") + 1);
                return (
                  <li key={c.path}>
                    <button
                      type="button"
                      className="scm"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/nox-path", c.path);
                        e.dataTransfer.effectAllowed = "copy";
                      }}
                    >
                      <span className="scm__badge" data-s={c.status}>
                        {c.status}
                      </span>
                      <span className="scm__path">
                        <span className="scm__dir">{dir}</span>
                        <span className="scm__base">{base}</span>
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </aside>
  );
}
