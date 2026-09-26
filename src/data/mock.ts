export type ModelCategory =
  | "coder"
  | "reason"
  | "fast"
  | "vision"
  | "local"
  | "uncensored";

export interface ModelChip {
  id: string;
  label: string;
  category: ModelCategory;
  free: boolean;
  /** Rail grouping source — which provider/catalog this chip came from. */
  provider?: string;
}

export type ActivityKind = "thought" | "read" | "edit" | "tool" | "done";

export interface ActivityItem {
  id: string;
  kind: ActivityKind;
  label: string;
  status: "running" | "done";
  detail?: string;
}

/** Multi-model discussion phases: everyone answers → critiques → fixes → finale. */
export type DebatePhase = "answer" | "critique" | "fix" | "finale";

/** One model's contribution inside the collapsible debate card. */
export interface DebateTurn {
  id: string;
  phase: DebatePhase;
  model: string;
  provider: string;
  text: string;
  status: "ok" | "failed";
  activity?: ActivityItem[];
}

export interface ChatMsg {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  pending?: boolean;
  activity?: ActivityItem[];
  attachments?: ContextItem[];
  /** Collapsible multi-model debate transcript (desktop discussion runs). */
  debate?: DebateTurn[];
}

/** Tool permission tiers: safe auto-allows; mid asks (Always allow skippable); high always asks. */
export type PermissionRisk = "safe" | "mid" | "high";

export interface PermissionRequest {
  id: string;
  risk: PermissionRisk;
  tool: string;
  title: string;
  detail: string;
}

export interface TreeNode {
  id: string;
  name: string;
  kind: "dir" | "file";
  depth: number;
  children?: TreeNode[];
}

export interface DiffLine {
  type: "add" | "del" | "ctx" | "hunk";
  n?: number;
  n2?: number;
  text: string;
}

export interface QuotaRow {
  id: string;
  provider: string;
  used: number;
  limit: number;
  unit: "req" | "tok";
}

export const MODELS: ModelChip[] = [
  { id: "qwen-coder", label: "Qwen Coder", category: "coder", free: true },
  { id: "deepseek-r", label: "DeepSeek R", category: "reason", free: true },
  { id: "llama-fast", label: "Llama Fast", category: "fast", free: true },
  { id: "llava", label: "LLaVA", category: "vision", free: true },
  { id: "llama-local", label: "Llama Local", category: "local", free: true },
  {
    id: "dolphin",
    label: "Dolphin",
    category: "uncensored",
    free: true,
  },
  { id: "glm-flash", label: "GLM Flash", category: "fast", free: true },
  { id: "phi-reason", label: "Phi Reason", category: "reason", free: true },
];

export interface GitChange {
  path: string;
  status: "M" | "A" | "D" | "U";
}

export interface OutlineItem {
  id: string;
  kind: "fn" | "type" | "const";
  name: string;
  line: number;
  parent?: string;
}

export const GIT_CHANGES: GitChange[] = [
  { path: "src/lib/router.ts", status: "M" },
  { path: "src/lib/quota.ts", status: "M" },
  { path: "src/components/SessionTabs.tsx", status: "A" },
  { path: "src/hooks/useUi.ts", status: "M" },
  { path: "src/components/TopBar.tsx", status: "D" },
];

export type GitRepo = {
  id: string;
  name: string;
  branch: string;
  url: string;
};

/** User git repos — picking one from the dashboard opens it in the browser. */
export const GIT_REPOS: GitRepo[] = [
  {
    id: "nyx-nox",
    name: "nyx-nox",
    branch: "main",
    url: "https://github.com/nyx-labs/nyx-nox",
  },
  {
    id: "portfolio",
    name: "portfolio",
    branch: "main",
    url: "https://github.com/operator/portfolio",
  },
];

export const OUTLINE: OutlineItem[] = [
  { id: "o1", kind: "fn", name: "routeTurn", line: 41 },
  { id: "o2", kind: "fn", name: "pauseOnQuota", line: 47 },
  { id: "o3", kind: "type", name: "ActivityItem", line: 14 },
  { id: "o4", kind: "type", name: "QuotaRow", line: 40 },
  { id: "o5", kind: "const", name: "MODELS", line: 54 },
  { id: "o6", kind: "const", name: "WORKSPACES", line: 200 },
  { id: "o7", kind: "fn", name: "routeFallback", line: 62 },
  { id: "o8", kind: "type", name: "NoxConfig", line: 1 },
];

export const SEARCH_HITS: { file: string; line: number; text: string }[] = [
  { file: "src/lib/router.ts", line: 41, text: "export function routeTurn…" },
  { file: "src/lib/quota.ts", line: 47, text: "export function pauseOnQuota…" },
  { file: "src/hooks/useUi.ts", line: 5, text: "export function useQuota…" },
  { file: "src/data/mock.ts", line: 180, text: "export const QUOTA…" },
];

export interface DiffFile {
  path: string;
  base: string;
  dir: string;
  add: number;
  del: number;
  status: "M" | "A" | "D";
}

export const DIFF_FILES: DiffFile[] = [
  { path: "src/lib/router.ts", base: "router.ts", dir: "src/lib", add: 6, del: 3, status: "M" },
  { path: "src/lib/quota.ts", base: "quota.ts", dir: "src/lib", add: 12, del: 1, status: "M" },
  {
    path: "src/components/SessionTabs.tsx",
    base: "SessionTabs.tsx",
    dir: "src/components",
    add: 148,
    del: 0,
    status: "A",
  },
];

export const FILE_TREE: TreeNode[] = [
  {
    id: "root",
    name: "project",
    kind: "dir",
    depth: 0,
    children: [
      {
        id: "src",
        name: "src",
        kind: "dir",
        depth: 1,
        children: [
          { id: "src-main", name: "main.tsx", kind: "file", depth: 2 },
          { id: "src-app", name: "App.tsx", kind: "file", depth: 2 },
          {
            id: "src-comp",
            name: "components",
            kind: "dir",
            depth: 2,
            children: [
              { id: "src-comp-top", name: "TopBar.tsx", kind: "file", depth: 3 },
              { id: "src-comp-side", name: "Sidebar.tsx", kind: "file", depth: 3 },
              { id: "src-comp-chat", name: "ChatStream.tsx", kind: "file", depth: 3 },
              { id: "src-comp-comp", name: "Composer.tsx", kind: "file", depth: 3 },
              { id: "src-comp-sess", name: "SessionTabs.tsx", kind: "file", depth: 3 },
              { id: "src-comp-rail", name: "ModelRail.tsx", kind: "file", depth: 3 },
              { id: "src-comp-right", name: "RightPanel.tsx", kind: "file", depth: 3 },
            ],
          },
          {
            id: "src-data",
            name: "data",
            kind: "dir",
            depth: 2,
            children: [{ id: "src-data-mock", name: "mock.ts", kind: "file", depth: 3 }],
          },
          {
            id: "src-hooks",
            name: "hooks",
            kind: "dir",
            depth: 2,
            children: [
              { id: "src-hooks-sess", name: "useSession.ts", kind: "file", depth: 3 },
              { id: "src-hooks-ui", name: "useUi.ts", kind: "file", depth: 3 },
            ],
          },
          {
            id: "src-lib",
            name: "lib",
            kind: "dir",
            depth: 2,
            children: [
              { id: "src-lib-router", name: "router.ts", kind: "file", depth: 3 },
              { id: "src-lib-quota", name: "quota.ts", kind: "file", depth: 3 },
            ],
          },
        ],
      },
      { id: "styles", name: "styles.css", kind: "file", depth: 1 },
      { id: "tokens", name: "tokens.css", kind: "file", depth: 1 },
      { id: "pkg", name: "package.json", kind: "file", depth: 1 },
      { id: "readme", name: "README.md", kind: "file", depth: 1 },
    ],
  },
];

export const DIFF: DiffLine[] = [
  { type: "hunk", text: "@@ -41,9 +41,12 @@ export function routeTurn" },
  { type: "ctx", n: 41, text: "export function routeTurn(mode: string) {" },
  { type: "del", n: 42, text: "  const model = DEFAULT_MODEL;" },
  { type: "add", n: 42, text: "  const model = pickModel(selected);" },
  { type: "add", n: 43, text: "  if (!model) throw new Error('No model selected');" },
  { type: "ctx", n: 44, text: "  return client.complete({ model, mode });" },
  { type: "ctx", n: 45, text: "}" },
  { type: "ctx", n: 46, text: "" },
  { type: "hunk", text: "@@ -47,3 +47,6 @@ // TODO: wire quota pause" },
  { type: "del", n: 47, text: "// TODO: wire quota pause" },
  { type: "add", n: 47, text: "export function pauseOnQuota(rows: QuotaRow[]) {" },
  { type: "add", n: 48, text: "  return rows.some((r) => r.used >= r.limit);" },
  { type: "add", n: 49, text: "}" },
];

export const DIFF_BY_FILE: Record<string, DiffLine[]> = {
  "src/lib/router.ts": DIFF,
  "src/lib/quota.ts": [
    { type: "hunk", text: "@@ -12,7 +12,18 @@ export const quota" },
    { type: "ctx", n: 12, text: "export function remaining(row: QuotaRow) {" },
    { type: "del", n: 13, text: "  return row.limit - row.used;" },
    { type: "add", n: 13, text: "  const left = Math.max(0, row.limit - row.used);" },
    { type: "add", n: 14, text: "  if (left === 0) markExhausted(row.id);" },
    { type: "add", n: 15, text: "  return left;" },
    { type: "ctx", n: 16, text: "}" },
    { type: "ctx", n: 17, text: "" },
    { type: "add", n: 18, text: "export function markExhausted(id: string) {" },
    { type: "add", n: 19, text: "  exhausted.add(id);" },
    { type: "add", n: 20, text: "}" },
  ],
  "src/components/SessionTabs.tsx": [
    { type: "hunk", text: "@@ -1,0 +1,24 @@ // new file" },
    { type: "add", n: 1, text: "import { useMemo, useState } from 'react';" },
    { type: "add", n: 2, text: "import { SESSIONS, WORKSPACES } from '../data/mock';" },
    { type: "add", n: 3, text: "" },
    { type: "add", n: 4, text: "export function SessionTabs() {" },
    { type: "add", n: 5, text: "  const [open, setOpen] = useState(false);" },
    { type: "add", n: 6, text: "  const groups = useMemo(() => groupByWs(SESSIONS), []);" },
    { type: "add", n: 7, text: "  return <Picker groups={groups} open={open} />;" },
    { type: "add", n: 8, text: "}" },
  ],
};

export const QUOTA: QuotaRow[] = [
  { id: "or", provider: "OpenRouter", used: 412, limit: 1000, unit: "req" },
  { id: "groq", provider: "Groq", used: 38, limit: 100, unit: "req" },
  { id: "mistral", provider: "Mistral", used: 22, limit: 1000, unit: "req" },
  { id: "cerebras", provider: "Cerebras", used: 890, limit: 1000, unit: "req" },
  { id: "local", provider: "Local Llama", used: 12, limit: 9999, unit: "tok" },
];

export interface Workspace {
  id: string;
  name: string;
  path: string;
}

export interface Session {
  id: string;
  workspaceId: string;
  title: string;
  turns: number;
  touched: string;
}

export interface Project {
  id: string;
  workspaceId: string;
  name: string;
  path: string;
}

export const WORKSPACES: Workspace[] = [
  { id: "w-nox", name: "nox", path: "~/code/nox" },
  { id: "w-site", name: "portfolio", path: "~/code/portfolio" },
  { id: "w-lab", name: "scratch", path: "~/lab" },
];

export const PROJECTS: Project[] = WORKSPACES.map((w) => ({
  id: `p-${w.id}`,
  workspaceId: w.id,
  name: w.name,
  path: w.path,
}));

export const SESSIONS: Session[] = [
  {
    id: "s1",
    workspaceId: "w-nox",
    title: "Router + quota pause",
    turns: 14,
    touched: "2m",
  },
  {
    id: "s2",
    workspaceId: "w-nox",
    title: "Diff drawer polish",
    turns: 6,
    touched: "1h",
  },
  {
    id: "s3",
    workspaceId: "w-nox",
    title: "Blackboard hash pin",
    turns: 21,
    touched: "3h",
  },
  {
    id: "s4",
    workspaceId: "w-site",
    title: "Case study grid",
    turns: 9,
    touched: "yesterday",
  },
  {
    id: "s5",
    workspaceId: "w-site",
    title: "Contact form validation",
    turns: 4,
    touched: "2d",
  },
  {
    id: "s6",
    workspaceId: "w-lab",
    title: "Tokenizer scratchpad",
    turns: 3,
    touched: "5d",
  },
];

export const SEED_MESSAGES: ChatMsg[] = [
  {
    id: "m1",
    role: "user",
    text: "Wire pause-on-quota into the router. No silent failover — pause and ask.",
  },
  {
    id: "m2",
    role: "assistant",
    text: "Paused the turn path. Quota exhaustion now surfaces a confirm instead of swapping models mid-stream.",
    activity: [
      {
        id: "s1",
        kind: "thought",
        label: "Thought for 1s",
        status: "done",
        detail:
          "Quota exhaustion should pause the turn, not silently fail over.\nPlan: guard in routeTurn, surface confirm UI.",
      },
      {
        id: "s2",
        kind: "read",
        label: "Read src/lib/router.ts",
        status: "done",
        detail: "read_file path=src/lib/router.ts lines=1-120",
      },
      {
        id: "s3",
        kind: "edit",
        label: "Edited router.ts · +6 −3",
        status: "done",
        detail:
          "+ export function pauseOnQuota(rows: QuotaRow[]) {\n+   return rows.some((r) => r.used >= r.limit);\n+ }",
      },
      {
        id: "s4",
        kind: "tool",
        label: "Ran npm run typecheck",
        status: "done",
        detail: "$ npm run typecheck\n✓ tsc -b — no errors",
      },
      {
        id: "s5",
        kind: "done",
        label: "Worked for 4s",
        status: "done",
      },
    ],
  },
];

export const CANNED_REPLIES = [
  "Done. I edited the workspace files in place — check the Diff panel on the right.",
  "Updated the shared config path. Nothing outside this folder was touched.",
  "Patched the failing edge case. Typecheck is green in the mock log.",
  "Simplified the route handler. Diff is staged for review.",
  "Here is a longer pass so you can see adaptive streaming accelerate as the reply fills in.\n\nI walked the router entry, the quota guard, and the confirm surface. The pause path now short-circuits before failover: when every selected model is near its limit, the turn parks with a write-gate instead of silently swapping providers mid-stream. Attachments you drop into the composer (images, video, audio, PDFs, URLs) ride along as context chips and are cleared after send. Agent mode tags the center head so plan/ask/review never claim a write. Queue on the right holds mission skills for batch turns. Diff totals stay honest: +N −N on the Changes tab, outline symbols on Files, live preview on Preview, and the terminal keeps exit 0. If output grows further, the stream steps up chunk size and drops the inter-tick delay so long completions finish fast without looking pasted.",
];

export interface CodeQuote {
  text: string;
  by: string;
}

export type AgentMode = "build" | "plan" | "ask" | "review";

export interface AgentModeDef {
  id: AgentMode;
  label: string;
  hint: string;
  glyph: string;
}

export const AGENT_MODES: AgentModeDef[] = [
  { id: "build", label: "Build", hint: "Edit files, run tools, ship diffs", glyph: "⚒" },
  { id: "plan", label: "Plan", hint: "Outline steps — no writes", glyph: "◎" },
  { id: "ask", label: "Ask", hint: "Answer from context only", glyph: "?" },
  { id: "review", label: "Review", hint: "Critique the current diff", glyph: "⌕" },
];

export type ContextKind = "media" | "mention" | "action" | "browser";

export interface ContextItem {
  id: string;
  kind: ContextKind;
  label: string;
  meta?: string;
  mime?: string;
  /** object URL for local media preview */
  url?: string;
}

/** Flat context entries — Mentions/Actions collapse; Media/Browser are single header actions. */
export const CONTEXT_SECTIONS: {
  kind: ContextKind;
  label: string;
  glyph: string;
  collapsible?: boolean;
  /** single-row action: clicking the section header runs this */
  action?: { id: string; meta?: string };
  items: { id: string; label: string; meta?: string }[];
}[] = [
  {
    kind: "mention",
    label: "Mentions",
    glyph: "@",
    collapsible: true,
    items: [
      { id: "mention-file", label: "@file", meta: "path" },
      { id: "mention-sym", label: "@symbol", meta: "fn · type" },
      { id: "mention-model", label: "@model", meta: "pin free" },
      { id: "mention-folder", label: "@folder", meta: "whole dir" },
    ],
  },
  {
    kind: "action",
    label: "Actions",
    glyph: "⌘",
    collapsible: true,
    items: [
      { id: "act-test", label: "run tests", meta: "npm test" },
      { id: "act-typecheck", label: "typecheck", meta: "tsc -b" },
      { id: "act-lint", label: "lint", meta: "oxlint" },
      { id: "act-commit", label: "commit", meta: "git commit" },
      { id: "act-push", label: "push", meta: "git push" },
      { id: "act-pr", label: "open-pr", meta: "gh pr create" },
    ],
  },
  {
    kind: "media",
    label: "Media",
    glyph: "▣",
    action: { id: "m-browse", meta: "any file" },
    items: [],
  },
  {
    kind: "browser",
    label: "Browser",
    glyph: "◎",
    action: { id: "br-snip", meta: "@browser" },
    items: [],
  },
];

/** Run mode: Normal asks before mid-risk tools; Autonomous auto-allows them (high still asks). */
export type RunMode = "normal" | "autonomous";

export interface RunModeDef {
  id: RunMode;
  label: string;
  hint: string;
}

export const RUN_MODES: RunModeDef[] = [
  {
    id: "normal",
    label: "Normal",
    hint: "Ask before mid-risk tools (shell, batch patch)",
  },
  {
    id: "autonomous",
    label: "Autonomous",
    hint: "Auto-allow mid-risk; high-risk still asks",
  },
];

export interface SkillChip {
  id: string;
  label: string;
  glyph?: string;
  /** Core skill — always visible at the top of Skills. */
  important?: boolean;
}

/** Full skill catalog. Important first, then extended. */
export const ALL_SKILLS: SkillChip[] = [
  // Important — always visible pinned row
  { id: "review", label: "review", glyph: "✦", important: true },
  { id: "test", label: "test", glyph: "✦", important: true },
  { id: "simplify", label: "simplify", glyph: "✦", important: true },
  { id: "commit", label: "commit", glyph: "✦", important: true },
  { id: "open-pr", label: "open-pr", glyph: "✦", important: true },
  { id: "merge-pr", label: "merge-pr", glyph: "✦", important: true },
  { id: "security", label: "security", glyph: "✦", important: true },
  { id: "refactor", label: "refactor", glyph: "✦", important: true },
  // Extended — fade / expandable
  { id: "document", label: "document" },
  { id: "bench", label: "bench" },
  { id: "a11y", label: "a11y" },
  { id: "i18n", label: "i18n" },
  { id: "perf", label: "perf" },
  { id: "types", label: "types" },
  { id: "cleanup", label: "cleanup" },
  { id: "release", label: "release" },
  { id: "changelog", label: "changelog" },
  { id: "backport", label: "backport" },
  { id: "debug", label: "debug" },
  { id: "docs-api", label: "docs-api" },
  { id: "migrate", label: "migrate" },
  { id: "profile", label: "profile" },
  { id: "log", label: "log" },
  { id: "fixtures", label: "fixtures" },
  { id: "ci", label: "ci" },
  { id: "deps", label: "deps" },
  { id: "lint", label: "lint" },
  { id: "format", label: "format" },
  { id: "snapshot", label: "snapshot" },
  { id: "e2e", label: "e2e" },
  { id: "mock", label: "mock" },
  { id: "contract", label: "contract" },
  { id: "throttle", label: "throttle" },
  { id: "retry", label: "retry" },
  { id: "rollback", label: "rollback" },
  { id: "archive", label: "archive" },
  { id: "tag", label: "tag" },
  { id: "branch", label: "branch" },
  { id: "rebase", label: "rebase" },
  { id: "hotfix", label: "hotfix" },
  { id: "canary", label: "canary" },
  { id: "flag", label: "flag" },
  { id: "config", label: "config" },
  { id: "env", label: "env" },
  { id: "secret", label: "secret" },
  { id: "audit", label: "audit" },
  { id: "license", label: "license" },
  { id: "readme", label: "readme" },
  { id: "comment", label: "comment" },
  { id: "dead-code", label: "dead-code" },
  { id: "bundle", label: "bundle" },
  { id: "cache", label: "cache" },
  { id: "race", label: "race" },
  { id: "locale", label: "locale" },
  { id: "theme", label: "theme" },
  { id: "ux-copy", label: "ux-copy" },
  { id: "empty-state", label: "empty-state" },
  { id: "error-boundary", label: "error-boundary" },
  { id: "loading", label: "loading" },
  { id: "keyboard", label: "keyboard" },
  { id: "focus", label: "focus" },
  { id: "contrast", label: "contrast" },
  { id: "print", label: "print" },
  { id: "offline", label: "offline" },
  { id: "pwa", label: "pwa" },
  { id: "seo", label: "seo" },
  { id: "analytics", label: "analytics" },
  { id: "ab-test", label: "ab-test" },
  { id: "feature", label: "feature" },
  { id: "spike", label: "spike" },
  { id: "estimate", label: "estimate" },
  { id: "handoff", label: "handoff" },
  { id: "onboard", label: "onboard" },
];

/** Pinned chips shown in the Skills header row (important only). */
export const SKILL_CHIPS: SkillChip[] = ALL_SKILLS.filter((s) => s.important);

/** Extra skills under the chips — fade out toward the Queue section. */
export const FADE_SKILLS: SkillChip[] = ALL_SKILLS.filter((s) => !s.important);

/** Tool surface NOX can call in a run — counted on the dashboard inventory. */
export const TOOLS = [
  "shell",
  "read",
  "write",
  "edit",
  "grep",
  "glob",
  "web",
  "task",
  "browser",
] as const;

/** Prompt injected into the composer when a skill chip is clicked. */
export function skillLoadPrompt(label: string): string {
  return `Load the "${label}" skill and follow it for this turn.`;
}

/** Prompt that loads every skill (or a given list) for one turn. */
export function skillLoadAllPrompt(labels?: string[]): string {
  const list = labels ?? ALL_SKILLS.map((s) => s.label);
  if (list.length === 0) return "Load all available skills.";
  if (list.length === 1) return skillLoadPrompt(list[0]!);
  return [
    "Load these skills and follow them for this turn:",
    ...list.map((l) => `- ${l}`),
  ].join("\n");
}

export interface QueueItem {
  id: string;
  title: string;
  status: "queued" | "running" | "done";
  meta?: string;
}

export const QUEUE_SEED: QueueItem[] = [];

export const MEDIA_ACCEPT =
  "image/*,video/*,audio/*,.pdf,.txt,.md,.csv,.json,.log,.yml,.yaml";

export function mediaKindOf(nameOrMime: string): ContextKind {
  const n = nameOrMime.toLowerCase();
  if (
    n.startsWith("image/") ||
    n.startsWith("video/") ||
    n.startsWith("audio/") ||
    /\.(png|jpe?g|webp|gif|svg|mp4|webm|mov|mp3|wav|ogg|pdf|txt|md|csv)$/.test(n)
  ) {
    return "media";
  }
  if (n.startsWith("http") || n.includes("://")) return "browser";
  return "mention";
}

export const CODING_QUOTES: CodeQuote[] = [
  {
    text: "Talk is cheap. Show me the code.",
    by: "Linus Torvalds",
  },
  {
    text: "Simplicity is prerequisite for reliability.",
    by: "Edsger W. Dijkstra",
  },
  {
    text: "Any fool can write code that a computer can understand. Good programmers write code that humans can understand.",
    by: "Martin Fowler",
  },
  {
    text: "Premature optimization is the root of all evil.",
    by: "Donald Knuth",
  },
  {
    text: "Programs must be written for people to read, and only incidentally for machines to execute.",
    by: "Harold Abelson",
  },
  {
    text: "First, solve the problem. Then, write the code.",
    by: "John Johnson",
  },
  {
    text: "Code is like humor. When you have to explain it, it's bad.",
    by: "Cory House",
  },
  {
    text: "Make it work, make it right, make it fast.",
    by: "Kent Beck",
  },
  {
    text: "Testing leads to failure, and failure leads to understanding.",
    by: "Burt Rutan",
  },
  {
    text: "The only way to learn a new programming language is by writing programs in it.",
    by: "Dennis Ritchie",
  },
  {
    text: "Good design is obvious. Great design is transparent.",
    by: "Joe Sparano",
  },
  {
    text: "If you optimize everything, you will always be unhappy.",
    by: "Donald Knuth",
  },
  {
    text: "Perfection is achieved not when there is nothing more to add, but when there is nothing left to take away.",
    by: "Antoine de Saint-Exupéry",
  },
  {
    text: "The computer was born to solve problems that did not exist before.",
    by: "Bill Gates",
  },
  {
    text: "Software and alcohol don't mix. Just ask any developer.",
    by: "Anonymous",
  },
];

export const ASK_PLACEHOLDERS: string[] = [
  "Ask NOX to change the workspace…",
  "Ask NOX to refactor this project…",
  "Ask NOX to explain the failing test…",
  "Ask NOX to add types and edge cases…",
  "Ask NOX to write a cleaner API…",
  "Ask NOX to cut the diff down…",
  "Ask NOX to fix the bug in router.ts…",
  "Ask NOX to draft a plan first…",
];

export type TermLineKind = "cmd" | "out" | "ok" | "err" | "warn" | "blank" | "ps1";

export interface TermLine {
  kind: TermLineKind;
  text: string;
}

export const TERM_LINES: TermLine[] = [
  { kind: "cmd", text: "git status -sb" },
  { kind: "out", text: "## main...origin/main" },
  { kind: "out", text: " M src/lib/router.ts" },
  { kind: "out", text: " M src/lib/quota.ts" },
  { kind: "blank", text: "" },
  { kind: "cmd", text: "npm run typecheck" },
  { kind: "ok", text: "✓ tsc -b — no errors" },
  { kind: "blank", text: "" },
  { kind: "cmd", text: "npm run lint" },
  { kind: "ok", text: "✓ oxlint — 0 warnings 0 errors" },
  { kind: "blank", text: "" },
  { kind: "cmd", text: "nox --models" },
  { kind: "out", text: "selected=qwen-coder,deepseek-r,phi-reason" },
  { kind: "ok", text: "✓ multi-model · no role stages" },
];

export const TREE_LINES: string[] = [
  "$ git status -sb",
  "## main...origin/main",
  " M src/lib/router.ts",
  " M src/lib/quota.ts",
  "",
  "$ npm run typecheck",
  "✓ tsc -b — no errors",
  "",
  "$ npm run lint",
  "✓ oxlint — 0 warnings",
];
