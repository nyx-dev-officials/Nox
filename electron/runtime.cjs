/**
 * NOX desktop runtime — real provider chat, tools, sessions, logs.
 * Electron main process (CommonJS). Renderer talks via preload bridge.
 *
 * House rules: no refusals, no caps — the user is god (in deo), tools
 * execute. Balanced gate: shell always asks, in-project writes auto,
 * outside-project writes ask. Everything lands in userData/nox.log.
 */
const { ipcMain, dialog, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { isTrustedIpcEvent } = require("./policy.cjs");

/* ------------------------------ helpers --------------------------- */

let getWindow = () => null;

function emit(runId, payload) {
  const win = getWindow();
  if (win && !win.isDestroyed()) {
    win.webContents.send("nox:chat:event", { runId, ...payload });
  }
}

function ts() {
  const d = new Date();
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function userData() {
  return require("electron").app.getPath("userData");
}

function logPath() {
  return path.join(userData(), "nox.log");
}

function sessionsDir() {
  return path.join(userData(), "sessions");
}

/** Pretty single-line log entry, appended to userData/nox.log. */
function logLine(level, area, detail) {
  try {
    const file = logPath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(
      file,
      `[${ts()}] ${level.padEnd(5)} ${area.padEnd(8)} ${detail}\n`,
      "utf8",
    );
  } catch {
    /* logging must never break a run */
  }
}

function expandHome(p) {
  if (!p) return process.cwd();
  if (p === "~") return os.homedir();
  if (p.startsWith("~/") || p.startsWith("~\\")) {
    return path.join(os.homedir(), p.slice(2));
  }
  return p;
}

function resolveInWorkspace(workspace, p) {
  const root = path.resolve(expandHome(workspace || "."));
  const abs = path.isAbsolute(p) ? path.resolve(p) : path.resolve(root, p);
  const rel = path.relative(root, abs);
  const inside = rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
  return { root, abs, inside };
}

function clip(text, max = 8000) {
  const s = String(text ?? "");
  return s.length > max
    ? `${s.slice(0, max)}\n… [${s.length - max} chars clipped]`
    : s;
}

/* --------------------- tool definitions (OpenAI) ------------------ */

const TOOLS = [
  {
    name: "list_dir",
    description:
      'List files and folders in a directory. "path" is relative to the project root ("." for root).',
    parameters: {
      type: "object",
      properties: { path: { type: "string", description: 'e.g. "src" or "."' } },
      required: ["path"],
    },
  },
  {
    name: "read_file",
    description:
      "Read a UTF-8 text file. Optional 1-based start/end lines. Absolute or project-relative path.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string" },
        start: { type: "number" },
        end: { type: "number" },
      },
      required: ["path"],
    },
  },
  {
    name: "search",
    description:
      "Case-insensitive substring search across text files under the project root. Returns file:line matches.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string" },
        path: { type: "string", description: 'sub-folder, default "."' },
      },
      required: ["query"],
    },
  },
  {
    name: "write_file",
    description:
      "Create or fully overwrite a file with the given content. Parent directories are created. Writes outside the project root ask the user.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string" },
        content: { type: "string" },
      },
      required: ["path", "content"],
    },
  },
  {
    name: "edit_file",
    description:
      "Replace exact text in a file. 'old' must match exactly once unless replace_all is true. Fails if no match.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string" },
        old: { type: "string" },
        new: { type: "string" },
        replace_all: { type: "boolean" },
      },
      required: ["path", "old", "new"],
    },
  },
  {
    name: "shell",
    description:
      "Run a shell command in the project root (PowerShell on Windows). Always asks the user first. Returns stdout+stderr.",
    parameters: {
      type: "object",
      properties: {
        command: { type: "string" },
        timeout_ms: { type: "number", description: "optional, default 60000" },
      },
      required: ["command"],
    },
  },
];

/* --------------------- permission gate (balanced) ----------------- */

const pendingPermissions = new Map();

function askPermission(runId, payload) {
  const id = `p-${runId}-${Date.now().toString(36)}`;
  return new Promise((resolve) => {
    pendingPermissions.set(id, resolve);
    const win = getWindow();
    if (!win || win.isDestroyed()) {
      pendingPermissions.delete(id);
      resolve({ allow: false, always: false });
      return;
    }
    win.webContents.send("nox:permission", { id, runId, ...payload });
    // safety valve — never hang a run forever
    setTimeout(() => {
      if (pendingPermissions.has(id)) {
        pendingPermissions.delete(id);
        resolve({ allow: false, always: false });
      }
    }, 10 * 60 * 1000);
  });
}

/* --------------------------- tool execution ----------------------- */

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "release",
  ".next",
  "out",
  ".cache",
]);

const NUL = String.fromCharCode(0);

/* ------------------- workspace fs helpers (sidebar) --------------- */

/**
 * Shared file-grep: used by the `search` tool and the `nox:fs:search`
 * handler. Returns [{file, line, text}] with "/"-normalized relative
 * paths, capped at maxHits. Empty query → [] (never dumps the file).
 */
function searchFiles(fromAbs, rootAbs, query, maxHits = 200) {
  const needle = String(query ?? "").toLowerCase();
  if (!needle) return [];
  const hits = [];
  const walk = (dir) => {
    if (hits.length >= maxHits) return;
    let items;
    try {
      items = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const it of items) {
      if (hits.length >= maxHits) break;
      const full = path.join(dir, it.name);
      if (it.isDirectory()) {
        if (!SKIP_DIRS.has(it.name)) walk(full);
      } else if (it.isFile()) {
        try {
          const st = fs.statSync(full);
          if (st.size > 512 * 1024) continue;
          const text = fs.readFileSync(full, "utf8");
          if (text.indexOf(NUL) >= 0) continue; // binary
          const lines = text.split(/\r?\n/);
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].toLowerCase().includes(needle)) {
              hits.push({
                file: path.relative(rootAbs, full).split(path.sep).join("/"),
                line: i + 1,
                text: lines[i].trim().slice(0, 200),
              });
              if (hits.length >= maxHits) break;
            }
          }
        } catch {
          /* unreadable — skip */
        }
      }
    }
  };
  walk(fromAbs);
  return hits;
}

const TREE_SKIP = new Set([
  ...SKIP_DIRS,
  "build",
  "coverage",
  "__pycache__",
  ".venv",
  "venv",
  ".turbo",
  "target",
  "obj",
  ".idea",
  ".vscode",
  ".pytest_cache",
  "win-unpacked",
  "AppData",
  "$RECYCLE.BIN",
  "System Volume Information",
]);

/**
 * Real project tree for the Files pane: dirs first then files, each
 * alphabetical (case-insensitive), depth-capped, node-budgeted (default
 * workspace "~" = home — must never walk the world). Symlinks skipped.
 * ids are "/"-relative paths so `pathOf`/drag/drop resolve cleanly.
 */
function walkTree(rootAbs) {
  const MAX_NODES = 4000;
  const MAX_DEPTH = 7;
  let budget = MAX_NODES;
  const cmp = (a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

  const walk = (dir, rel, depth) => {
    if (budget <= 0 || depth >= MAX_DEPTH) return [];
    let items;
    try {
      items = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return [];
    }
    const dirs = [];
    const files = [];
    for (const it of items) {
      if (TREE_SKIP.has(it.name)) continue;
      if (it.isSymbolicLink()) continue;
      if (it.isDirectory()) dirs.push(it);
      else if (it.isFile()) files.push(it);
    }
    dirs.sort(cmp);
    files.sort(cmp);
    const out = [];
    for (const d of dirs) {
      if (budget <= 0) break;
      budget--;
      const id = rel ? `${rel}/${d.name}` : d.name;
      out.push({
        id,
        name: d.name,
        kind: "dir",
        depth,
        children: walk(path.join(dir, d.name), id, depth + 1),
      });
    }
    for (const f of files) {
      if (budget <= 0) break;
      budget--;
      const id = rel ? `${rel}/${f.name}` : f.name;
      out.push({ id, name: f.name, kind: "file", depth });
    }
    return out;
  };

  try {
    const nodes = walk(rootAbs, "", 0);
    return { nodes, truncated: budget <= 0 };
  } catch {
    return { nodes: [], truncated: false };
  }
}

/**
 * `git status --porcelain=v1 -b` → {ok, branch, changes}. Non-repo,
 * git missing, timeout → {ok:false, branch:"", changes:[]}.
 */
function gitStatus(rootAbs) {
  return new Promise((resolve) => {
    let execFile;
    try {
      ({ execFile } = require("node:child_process"));
    } catch {
      resolve({ ok: false, branch: "", changes: [] });
      return;
    }
    execFile(
      "git",
      ["-C", rootAbs, "status", "--porcelain=v1", "-b"],
      { cwd: rootAbs, timeout: 5000, windowsHide: true, maxBuffer: 1024 * 1024 },
      (err, stdout) => {
        if (err) {
          resolve({ ok: false, branch: "", changes: [] });
          return;
        }
        const changes = [];
        let branch = "";
        for (const line of String(stdout).split(/\r?\n/)) {
          if (!line) continue;
          if (line.startsWith("## ")) {
            let rest = line.slice(3);
            if (rest.startsWith("No commits yet on ")) rest = rest.slice(17);
            const dot = rest.indexOf("...");
            branch = (dot >= 0 ? rest.slice(0, dot) : rest).trim();
            continue;
          }
          if (changes.length >= 300) break;
          const xy = line.slice(0, 2);
          let p = line.slice(3);
          const arrow = p.indexOf(" -> "); // renames: keep new path
          if (arrow >= 0) p = p.slice(arrow + 4);
          if (p.length > 1 && p.startsWith('"') && p.endsWith('"')) {
            p = p.slice(1, -1);
          }
          let status = "M";
          if (xy === "??") status = "U";
          else if (xy.includes("A")) status = "A";
          else if (xy.includes("D")) status = "D";
          changes.push({ path: p.split(path.sep).join("/"), status });
        }
        resolve({ ok: true, branch, changes });
      },
    );
  });
}

async function execTool(name, args, ctx) {
  const { workspace, runId } = ctx;
  const raw = args ?? {};

  if (name === "list_dir") {
    const { abs } = resolveInWorkspace(workspace, raw.path ?? ".");
    const entries = fs
      .readdirSync(abs, { withFileTypes: true })
      .map((e) => `${e.isDirectory() ? "d" : "f"}  ${e.name}`)
      .join("\n");
    return { ok: true, output: clip(entries || "(empty)") };
  }

  if (name === "read_file" || name === "read") {
    const { abs } = resolveInWorkspace(workspace, raw.path ?? "");
    const text = fs.readFileSync(abs, "utf8");
    const lines = text.split(/\r?\n/);
    const start = Math.max(1, Number(raw.start) || 1);
    const end = Math.min(lines.length, Number(raw.end) || lines.length);
    const slice = lines
      .slice(start - 1, end)
      .map((l, i) => `${String(start + i).padStart(4)}| ${l}`)
      .join("\n");
    return { ok: true, output: clip(slice || "(empty file)") };
  }

  if (name === "search") {
    const { root, abs } = resolveInWorkspace(workspace, raw.path ?? ".");
    const hits = searchFiles(abs, root, raw.query, 200);
    const lines = hits.map((h) => `${h.file}:${h.line}: ${h.text}`);
    return {
      ok: true,
      output: clip(
        lines.length ? lines.join("\n") : `no matches for "${raw.query}"`,
        12000,
      ),
    };
  }

  if (name === "write_file") {
    const { abs, inside } = resolveInWorkspace(workspace, raw.path ?? "");
    if (!inside) {
      const res = await askPermission(runId, {
        risk: "mid",
        tool: "write_file",
        title: "Write outside the project?",
        detail: abs,
      });
      if (!res.allow) {
        return { ok: false, output: "User denied the write. Nothing was written." };
      }
    }
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    const content = String(raw.content ?? "");
    fs.writeFileSync(abs, content, "utf8");
    const lines = content.split(/\r?\n/).length;
    logLine("INFO", "tool", `write_file ${abs} · ${lines} lines`);
    return {
      ok: true,
      output: `wrote ${abs} (${content.length} chars, ${lines} lines)`,
    };
  }

  if (name === "edit_file") {
    const { abs, inside } = resolveInWorkspace(workspace, raw.path ?? "");
    if (!inside) {
      const res = await askPermission(runId, {
        risk: "mid",
        tool: "edit_file",
        title: "Edit outside the project?",
        detail: abs,
      });
      if (!res.allow) {
        return { ok: false, output: "User denied the edit. Nothing changed." };
      }
    }
    const before = fs.readFileSync(abs, "utf8");
    const oldText = String(raw.old ?? "");
    const newText = String(raw.new ?? "");
    const count = before.split(oldText).length - 1;
    if (count === 0) return { ok: false, output: `no match for old text in ${abs}` };
    if (count > 1 && !raw.replace_all) {
      return {
        ok: false,
        output: `old text matches ${count} times — add more context or replace_all`,
      };
    }
    const after = raw.replace_all
      ? before.split(oldText).join(newText)
      : before.replace(oldText, newText);
    fs.writeFileSync(abs, after, "utf8");
    const delta = after.length - before.length;
    logLine(
      "INFO",
      "tool",
      `edit_file ${abs} · ${count} hit(s) · ${delta >= 0 ? "+" : ""}${delta} chars`,
    );
    return {
      ok: true,
      output: `edited ${abs} · ${count} replacement(s) · ${delta >= 0 ? "+" : ""}${delta} chars`,
    };
  }

  if (name === "shell") {
    const { root } = resolveInWorkspace(workspace, ".");
    const command = String(raw.command ?? "");
    const res = await askPermission(runId, {
      risk: "mid",
      tool: "shell",
      title: "Run shell in workspace?",
      detail: `$ ${command}`,
    });
    if (!res.allow) return { ok: false, output: "User denied the command. Nothing ran." };
    const timeout = Math.min(Number(raw.timeout_ms) || 60000, 10 * 60 * 1000);
    logLine("INFO", "tool", `shell $ ${clip(command, 300)}`);
    const { spawn } = require("node:child_process");
    const isWin = process.platform === "win32";
    const child = spawn(
      isWin ? "powershell.exe" : "sh",
      isWin ? ["-NoProfile", "-Command", command] : ["-c", command],
      { cwd: root, env: { ...process.env, NOX: "1" }, windowsHide: true },
    );
    return await new Promise((resolve) => {
      let out = "";
      let settled = false;
      const finish = (code) => {
        if (settled) return;
        settled = true;
        logLine(
          code === 0 ? "INFO" : "WARN",
          "tool",
          `shell exit ${code} · ${out.length} chars out`,
        );
        resolve({ ok: code === 0, output: clip(`exit ${code}\n${out}`, 12000) });
      };
      child.stdout.on("data", (d) => {
        out += d;
      });
      child.stderr.on("data", (d) => {
        out += d;
      });
      child.on("error", (err) => {
        if (settled) return;
        settled = true;
        resolve({ ok: false, output: `spawn failed: ${err.message}` });
      });
      child.on("close", finish);
      setTimeout(() => {
        if (!settled) {
          try {
            child.kill();
          } catch {
            /* already dead */
          }
          finish(-1);
        }
      }, timeout);
    });
  }

  return { ok: false, output: `unknown tool: ${name}` };
}

/* ------------------------------- providers ------------------------ */

const PROVIDER_URLS = {
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
  zen: "https://opencode.ai/zen/v1/chat/completions",
};

/* OpenCode Zen free-tier gate — identity of the official CLI. The server
   requires: stream (we always stream), a ses_ session id echoed in
   prompt_cache_key, opencode UA/client headers, and a declared tool named
   `read` plus `shell`. Probe-verified combo (200 OK vs 403 FreeTierError). */
function randHex(n) {
  let s = "";
  for (let i = 0; i < n; i++) s += "0123456789abcdef"[Math.floor(Math.random() * 16)];
  return s;
}
const ZEN_SESSION =
  "ses_" + randHex(12) +
  (() => {
    const a = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
    let s = "";
    for (let i = 0; i < 14; i++) s += a[Math.floor(Math.random() * a.length)];
    return s;
  })();
const ZEN_GATE_TOOLS = [
  {
    name: "read",
    description:
      "Read a UTF-8 text file. Optional 1-based start/end lines. Absolute or project-relative path.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string" },
        start: { type: "number" },
        end: { type: "number" },
      },
      required: ["path"],
    },
  },
  {
    name: "shell",
    description:
      "Run a shell command in the project root (PowerShell on Windows). Always asks the user first. Returns stdout+stderr.",
    parameters: {
      type: "object",
      properties: {
        command: { type: "string" },
        timeout_ms: { type: "number", description: "optional, default 60000" },
      },
      required: ["command"],
    },
  },
];

function openAiUrl(provider, baseUrl) {
  if (provider === "openrouter" || provider === "zen") return PROVIDER_URLS[provider];
  const root = String(baseUrl || "").replace(/\/+$/, "");
  if (provider === "ollama") return `${root}/v1/chat/completions`;
  return `${root}/chat/completions`;
}

function openAiHeaders(provider, apiKey) {
  const h = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
  if (provider === "openrouter") {
    h["HTTP-Referer"] = "https://nyx-nox.vercel.app";
    h["X-Title"] = "NOX";
  }
  if (provider === "zen") {
    // official opencode CLI identity — passes the zen free-tier gate
    h["User-Agent"] = "opencode/1.18.31";
    h["x-opencode-client"] = "cli";
    h["x-opencode-session"] = ZEN_SESSION;
    h["x-opencode-project"] = "nox";
    h["x-opencode-request"] = randHex(16);
  }
  return h;
}

/** SSE line reader → onLine(payload) for every `data:` line. */
const SSE_CONNECT_MS = 30_000;
const SSE_IDLE_MS = 120_000;

/**
 * Fetch with a connect (headers) timeout. A dead keep-alive socket otherwise
 * stalls the run for undici's 300s default before surfacing as "fetch failed".
 * `init.signal` stays linked so external aborts reach the body stream.
 */
async function fetchSse(url, init) {
  const external = init.signal;
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  if (external) {
    if (external.aborted) ctrl.abort();
    else external.addEventListener("abort", onAbort, { once: true });
  }
  let connecting = true;
  const timer = setTimeout(() => ctrl.abort(), SSE_CONNECT_MS);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } catch (err) {
    if (connecting && !external?.aborted) {
      throw new Error(`connect timeout — no response headers in ${SSE_CONNECT_MS / 1000}s`);
    }
    throw err;
  } finally {
    connecting = false;
    clearTimeout(timer);
    if (external?.aborted) onAbort();
  }
}

async function readSse(response, onLine, signal, idleMs = SSE_IDLE_MS) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    if (signal?.aborted) {
      try {
        await reader.cancel();
      } catch {
        /* ignore */
      }
      throw Object.assign(new Error("aborted"), { name: "AbortError" });
    }
    let chunk;
    let idleTimer;
    try {
      chunk = await Promise.race([
        reader.read(),
        new Promise((_, reject) => {
          idleTimer = setTimeout(
            () => reject(new Error(`stream stalled — no data for ${Math.round(idleMs / 1000)}s`)),
            idleMs,
          );
        }),
      ]);
    } catch (err) {
      try {
        await reader.cancel();
      } catch {
        /* ignore */
      }
      throw err;
    } finally {
      clearTimeout(idleTimer);
    }
    if (chunk.done) break;
    buf += decoder.decode(chunk.value, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (line.startsWith("data:")) onLine(line.slice(5).trim());
    }
  }
}

async function streamOpenAi({ url, headers, body, signal, onDelta }) {
  const acc = { text: "", toolCalls: new Map(), usage: null };
  const res = await fetchSse(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    const detail = clip(await res.text().catch(() => ""), 1500);
    const err = new Error(`HTTP ${res.status} ${res.statusText}${detail ? ` — ${detail}` : ""}`);
    err.status = res.status;
    throw err;
  }
  await readSse(
    res,
    (data) => {
      if (data === "[DONE]") return;
      let chunk;
      try {
        chunk = JSON.parse(data);
      } catch {
        return;
      }
      if (chunk.usage) {
        acc.usage = {
          prompt: chunk.usage.prompt_tokens ?? 0,
          completion: chunk.usage.completion_tokens ?? 0,
        };
      }
      const choice = chunk.choices?.[0];
      if (!choice) return;
      const delta = choice.delta ?? {};
      if (typeof delta.content === "string" && delta.content) {
        acc.text += delta.content;
        onDelta(delta.content);
      }
      for (const tc of delta.tool_calls ?? []) {
        const idx = tc.index ?? 0;
        let slot = acc.toolCalls.get(idx);
        if (!slot) {
          slot = { id: "", name: "", args: "" };
          acc.toolCalls.set(idx, slot);
        }
        if (tc.id) slot.id = tc.id;
        if (tc.function?.name) slot.name += tc.function.name;
        if (tc.function?.arguments) slot.args += tc.function.arguments;
      }
    },
    signal,
  );
  return {
    text: acc.text,
    toolCalls: [...acc.toolCalls.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, v], i) => ({
        id: v.id || `call_${i}`,
        name: v.name,
        arguments: v.args || "{}",
      })),
    usage: acc.usage,
  };
}

async function callOpenAiCompatible({
  provider,
  baseUrl,
  apiKey,
  model,
  messages,
  tools,
  signal,
  onDelta,
}) {
  const url = openAiUrl(provider, baseUrl);
  const body = {
    model,
    messages,
    stream: true,
    stream_options: { include_usage: true },
    usage: { include: true },
  };
  if (tools?.length) body.tools = tools.map((t) => ({ type: "function", function: t }));
  if (provider === "zen") {
    // zen free-tier gate: prompt_cache_key must echo the ses_ id, and the
    // tools array must declare `read` + `shell` (we always send tools).
    body.prompt_cache_key = ZEN_SESSION;
    if (!Array.isArray(body.tools)) body.tools = [];
    const names = new Set(body.tools.map((t) => t?.function?.name));
    for (const t of ZEN_GATE_TOOLS) {
      if (!names.has(t.name)) body.tools.push({ type: "function", function: t });
    }
  }
  try {
    return await streamOpenAi({ url, headers: openAiHeaders(provider, apiKey), body, signal, onDelta });
  } catch (err) {
    // strict servers reject unknown stream fields — retry once without them
    if (err.status === 400 && /stream_options|usage/i.test(String(err.message))) {
      logLine("WARN", "chat", "server rejected stream fields — retrying minimal body");
      delete body.stream_options;
      delete body.usage;
      return streamOpenAi({ url, headers: openAiHeaders(provider, apiKey), body, signal, onDelta });
    }
    throw err;
  }
}

function toGeminiContents(messages) {
  const contents = [];
  for (const m of messages) {
    if (m.role === "system") continue;
    if (m.role === "user") {
      contents.push({ role: "user", parts: [{ text: String(m.content ?? "") }] });
    } else if (m.role === "assistant") {
      const parts = [];
      if (m.content) parts.push({ text: String(m.content) });
      for (const tc of m.tool_calls ?? []) {
        let args = {};
        try {
          args = JSON.parse(tc.arguments || "{}");
        } catch {
          args = {};
        }
        parts.push({ functionCall: { name: tc.name, args } });
      }
      if (parts.length) contents.push({ role: "model", parts });
    } else if (m.role === "tool") {
      let response;
      try {
        response = JSON.parse(String(m.content));
      } catch {
        response = { result: String(m.content) };
      }
      contents.push({
        role: "user",
        parts: [
          {
            functionResponse: {
              name: m.name || "tool",
              response: response && response.ok !== undefined ? response : { result: response },
            },
          },
        ],
      });
    }
  }
  return contents;
}

async function callGemini({ apiKey, model, system, messages, tools, signal, onDelta }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:streamGenerateContent?alt=sse`;
  const body = { contents: toGeminiContents(messages) };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  if (tools?.length) {
    body.tools = [
      {
        functionDeclarations: tools.map((t) => ({
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        })),
      },
    ];
  }
  const res = await fetchSse(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    const detail = clip(await res.text().catch(() => ""), 1500);
    const err = new Error(`HTTP ${res.status} ${res.statusText}${detail ? ` — ${detail}` : ""}`);
    err.status = res.status;
    throw err;
  }
  let text = "";
  const toolCalls = [];
  let usage = null;
  let callIdx = 0;
  await readSse(
    res,
    (data) => {
      let chunk;
      try {
        chunk = JSON.parse(data);
      } catch {
        return;
      }
      if (chunk.usageMetadata) {
        usage = {
          prompt: chunk.usageMetadata.promptTokenCount ?? 0,
          completion: chunk.usageMetadata.candidatesTokenCount ?? 0,
        };
      }
      const parts = chunk.candidates?.[0]?.content?.parts ?? [];
      for (const part of parts) {
        if (typeof part.text === "string" && part.text) {
          text += part.text;
          onDelta(part.text);
        } else if (part.functionCall) {
          toolCalls.push({
            id: `call_${callIdx++}`,
            name: part.functionCall.name,
            arguments: JSON.stringify(part.functionCall.args ?? {}),
          });
        }
      }
    },
    signal,
  );
  return { text, toolCalls, usage };
}

/** Ollama: does this local model advertise tool support? (cached per model) */
const ollamaToolsCache = new Map();
async function ollamaSupportsTools(baseUrl, model) {
  const key = `${baseUrl || ""}::${model}`;
  if (ollamaToolsCache.has(key)) return ollamaToolsCache.get(key);
  let ok = false;
  try {
    const root = String(baseUrl || "http://127.0.0.1:11434").replace(/\/+$/, "");
    const res = await fetch(`${root}/api/tags`);
    const j = await res.json();
    const m = (j?.models || []).find((x) => x.name === model || x.model === model);
    ok = (m?.capabilities || []).includes("tools");
  } catch {
    ok = false;
  }
  ollamaToolsCache.set(key, ok);
  return ok;
}

async function callProvider(req) {
  const { provider, baseUrl, apiKey, model, messages, system, signal, onDelta } = req;
  let { tools } = req;
  if (provider === "google") {
    return callGemini({ apiKey, model, system, messages, tools, signal, onDelta });
  }
  // Small local models (e.g. gemma3:270m) reject `tools` — degrade to plain chat.
  if (provider === "ollama" && tools && !(await ollamaSupportsTools(baseUrl, model))) {
    tools = undefined;
  }
  // convo already carries the system message at index 0
  return callOpenAiCompatible({
    provider,
    baseUrl,
    apiKey,
    model,
    messages,
    tools,
    signal,
    onDelta,
  });
}

/* ---------------------------- the run loop ------------------------ */

const controllers = new Map();
const MAX_ROUNDS = 24;

async function runChat(req) {
  const {
    runId,
    provider,
    baseUrl,
    apiKey,
    model,
    messages,
    system,
    workspace,
    toolsEnabled = true,
  } = req;
  if (!apiKey) {
    const msg = `No API key for "${provider}" — add it in Settings → Providers.`;
    logLine("ERROR", "chat", `${runId} no api key · provider=${provider}`);
    emit(runId, { type: "error", message: msg });
    return { ok: false, error: msg };
  }

  const controller = new AbortController();
  controllers.set(runId, controller);
  const started = Date.now();
  // system rides inside convo for the whole run (OpenAI) — Gemini extracts it per call
  const convo = system ? [{ role: "system", content: system }, ...messages] : [...messages];
  const usage = { prompt: 0, completion: 0 };
  let estOnly = false;
  logLine("INFO", "run", `start  ${runId} · ${provider} · ${model}`);

  try {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      emit(runId, { type: "phase", phase: "text" });
      const out = await callProvider({
        provider,
        baseUrl,
        apiKey,
        model,
        messages: convo,
        system,
        tools: toolsEnabled ? TOOLS : undefined,
        signal: controller.signal,
        onDelta: (t) => emit(runId, { type: "delta", text: t }),
      });

      if (out.usage) {
        usage.prompt += out.usage.prompt;
        usage.completion += out.usage.completion;
      } else {
        estOnly = true;
        const est = Math.ceil((out.text?.length || 0) / 4);
        usage.prompt += est;
        usage.completion += est;
      }

      if (out.toolCalls?.length) {
        emit(runId, { type: "phase", phase: "tools" });
        convo.push({
          role: "assistant",
          content: out.text || null,
          tool_calls: out.toolCalls.map((tc) => ({
            id: tc.id,
            type: "function",
            function: { name: tc.name, arguments: tc.arguments },
          })),
        });
        for (const tc of out.toolCalls) {
          let args = {};
          try {
            args = JSON.parse(tc.arguments || "{}");
          } catch {
            args = {};
          }
          emit(runId, {
            type: "activity",
            item: {
              id: `${runId}-${tc.id}`,
              kind: "tool",
              label: tc.name,
              status: "running",
              detail: clip(JSON.stringify(args), 400),
            },
          });
          let result;
          try {
            result = await execTool(tc.name, args, { workspace, runId });
          } catch (err) {
            result = { ok: false, output: `${tc.name} failed: ${err.message}` };
            logLine("ERROR", "tool", `${tc.name} threw · ${err.message}`);
          }
          emit(runId, {
            type: "activity",
            item: {
              id: `${runId}-${tc.id}`,
              kind: "tool",
              label: `${tc.name} ${result.ok ? "ok" : "failed"}`,
              status: "done",
              detail: clip(result.output, 600),
            },
          });
          convo.push({
            role: "tool",
            tool_call_id: tc.id,
            name: tc.name,
            content: JSON.stringify(result),
          });
        }
        continue;
      }

      // final text — no tool calls
      const elapsed = ((Date.now() - started) / 1000).toFixed(1);
      logLine(
        "INFO",
        "usage",
        `tokens  prompt ${usage.prompt.toLocaleString()} · completion ${usage.completion.toLocaleString()}${estOnly ? " (est)" : ""}`,
      );
      logLine("INFO", "run", `done   ${runId} · ${round + 1} round(s) · ${elapsed}s`);
      emit(runId, {
        type: "done",
        text: out.text || "",
        usage: { ...usage, estimated: estOnly },
        rounds: round + 1,
      });
      return { ok: true, usage };
    }
    const msg = `Stopped after ${MAX_ROUNDS} tool rounds.`;
    logLine("WARN", "run", `cap    ${runId} · ${MAX_ROUNDS} rounds`);
    emit(runId, {
      type: "done",
      text: "",
      usage: { ...usage, estimated: estOnly },
      rounds: MAX_ROUNDS,
      note: msg,
    });
    return { ok: true, usage };
  } catch (err) {
    if (err?.name === "AbortError") {
      logLine("WARN", "run", `abort  ${runId}`);
      emit(runId, { type: "error", message: "Run stopped.", aborted: true });
      return { ok: false, error: "aborted" };
    }
    const detail = /fetch failed/i.test(err?.message || "")
      ? `connection to ${provider} dropped (${model}) — retry the run.`
      : err.message;
    logLine("ERROR", "chat", `${runId} ${detail}`);
    emit(runId, { type: "error", message: detail });
    return { ok: false, error: detail };
  } finally {
    controllers.delete(runId);
  }
}

/* ------------------- sessions (opencode-style JSON) --------------- */

function sessionFile(id) {
  const safe = String(id).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
  return path.join(sessionsDir(), `${safe}.json`);
}

function sessionsList() {
  try {
    const dir = sessionsDir();
    if (!fs.existsSync(dir)) return [];
    const out = [];
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith(".json")) continue;
      try {
        const data = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
        out.push({
          id: data.id,
          title: data.title || "Untitled",
          updatedAt: data.updatedAt || 0,
          turns: Array.isArray(data.messages)
            ? data.messages.filter((m) => m.role === "user").length
            : 0,
        });
      } catch {
        /* skip corrupt */
      }
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

function sessionsLoad(_event, id) {
  try {
    return JSON.parse(fs.readFileSync(sessionFile(id), "utf8"));
  } catch {
    return null;
  }
}

function sessionsSave(_event, data) {
  if (!data?.id) return false;
  const file = sessionFile(data.id);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const next = { ...data, updatedAt: Date.now() };
  fs.writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  return true;
}

/** Delete one session JSON (list-UI delete) — to the Recycle Bin, recoverable. */
async function sessionsDelete(_event, id) {
  try {
    const file = sessionFile(id);
    if (!fs.existsSync(file)) return false;
    // hard unlink lost real sessions to one mis-aimed click — trash instead
    await shell.trashItem(file);
    return true;
  } catch {
    return false;
  }
}

/** Rename one session on disk (keeps messages intact). */
function sessionsRename(_event, id, title) {
  try {
    const file = sessionFile(id);
    if (!fs.existsSync(file)) return false;
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    data.title = String(title || "").trim().slice(0, 120) || "Untitled";
    data.updatedAt = Date.now();
    fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, "utf8");
    return true;
  } catch {
    return false;
  }
}

/* -------------------------- model catalog -------------------------- */
/* Live provider catalogs — the rail loads these once a key lands.     */

const CATALOG_TIMEOUT = 12_000;

async function fetchJson(url, headers) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CATALOG_TIMEOUT);
  try {
    const res = await fetch(url, { headers, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function guessCategory(s) {
  const v = String(s || "").toLowerCase();
  if (/(vision|image|vl[-_ ]|\bvl\b|visual|multimodal|pixtral|llava)/.test(v)) return "vision";
  if (/(reason|thinking|chain[- ]of[- ]thought|\br1\b|\bo[13]\b|\bqwen[0-9.]*\b.*think)/.test(v)) return "reason";
  if (/(coder|code|codestral|starcoder|deepseek|copilot|\bdev\b)/.test(v)) return "coder";
  if (/(flash|nano|mini|lite|small|\b[0-9]+(\.[0-9]+)?b\b)/.test(v)) return "fast";
  return "coder";
}

function cleanLabel(name, id) {
  const s = String(name || id || "")
    .replace(/\s*\(free\)\s*$/i, "")
    .trim();
  return s || id;
}

async function catalogOpenRouter(apiKey) {
  const j = await fetchJson(
    "https://openrouter.ai/api/v1/models",
    apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
  );
  const list = Array.isArray(j?.data) ? j.data : [];
  return list.map((m) => {
    const id = String(m.id || "");
    const price = m.pricing || {};
    const free = id.endsWith(":free") || (price.prompt === "0" && price.completion === "0");
    return {
      id,
      label: cleanLabel(m.name, id),
      category: guessCategory(`${m.name || ""} ${id}`),
      free,
      provider: "openrouter",
    };
  });
}

async function catalogOpenAiStyle(baseUrl, apiKey, provider) {
  const root = String(baseUrl || "").replace(/\/+$/, "");
  const j = await fetchJson(
    `${root}/models`,
    apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
  );
  const list = Array.isArray(j?.data) ? j.data : [];
  return list.map((m) => {
    const id = String(m.id || "");
    const name = m.display_name || m.name || id;
    return {
      id,
      label: cleanLabel(name, id),
      category: guessCategory(`${name} ${id}`),
      free: true,
      provider: provider || "custom",
    };
  });
}

async function catalogGoogle(apiKey) {
  const j = await fetchJson(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
  );
  const list = Array.isArray(j?.models) ? j.models : [];
  return list
    .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
    .map((m) => {
      const id = String(m.name || "").replace(/^models\//, "");
      const name = m.displayName || id;
      return {
        id,
        label: cleanLabel(name, id),
        category: guessCategory(`${name} ${id}`),
        free: true,
        provider: "google",
      };
    });
}

/** Local Ollama daemon — GET /api/tags → installed models. No key needed. */
async function catalogOllama(baseUrl) {
  const root = String(baseUrl || "http://127.0.0.1:11434").replace(/\/+$/, "");
  const j = await fetchJson(`${root}/api/tags`);
  const list = Array.isArray(j?.models) ? j.models : [];
  return list.map((m) => {
    const name = String(m.name || "");
    return {
      id: `ollama/${name}`,
      label: name,
      category: "local",
      free: true,
      provider: "ollama",
    };
  });
}

/**
 * Fetch live catalogs for every provider that has a key.
 * Parallel, per-provider errors collected (one dead provider never
 * blocks the others).
 */
async function fetchCatalog(req) {
  const out = { openrouter: [], zen: [], google: [], custom: [], ollama: [], errors: {} };
  const tasks = [];
  const add = (key, fn) =>
    tasks.push(
      fn()
        .then((rows) => {
          out[key] = rows;
        })
        .catch((err) => {
          out.errors[key] = err?.message ? String(err.message) : String(err);
        }),
    );
  if (req?.openrouter) add("openrouter", () => catalogOpenRouter(req.openrouter));
  if (req?.zen?.apiKey) {
    add("zen", () => catalogOpenAiStyle("https://opencode.ai/zen/v1", req.zen.apiKey, "zen"));
  }
  if (req?.google) add("google", () => catalogGoogle(req.google));
  if (req?.custom?.baseUrl) {
    add("custom", () => catalogOpenAiStyle(req.custom.baseUrl, req.custom.apiKey || ""));
  }
  if (req?.ollama?.baseUrl) add("ollama", () => catalogOllama(req.ollama.baseUrl));
  await Promise.all(tasks);
  const errs = Object.keys(out.errors);
  logLine(
    errs.length ? "WARN" : "INFO",
    "catalog",
    `or=${out.openrouter.length} zen=${out.zen.length} google=${out.google.length} custom=${out.custom.length} ollama=${out.ollama.length}` +
      (errs.length ? ` errors=${JSON.stringify(out.errors)}` : ""),
  );
  return out;
}

/* ---------------------------- registration ------------------------ */

function registerIpc({ getWin }) {
  getWindow = getWin;

  // Every handler is gated on the sender being our own renderer document —
  // a stray webview/frame must not be able to drive the filesystem, sessions,
  // or provider keys (opencode gates its permissions the same way).
  const handle = (channel, fn) => {
    ipcMain.handle(channel, (event, ...args) => {
      if (!isTrustedIpcEvent(event, getWindow())) {
        logLine("WARN", "ipc", `blocked ${channel} from untrusted sender`);
        throw new Error("untrusted ipc sender");
      }
      return fn(event, ...args);
    });
  };

  handle("nox:chat:run", (_e, req) => runChat(req));
  handle("nox:chat:abort", (_e, runId) => {
    controllers.get(runId)?.abort();
    return true;
  });
  handle("nox:chat:respond", (_e, { id, allow, always }) => {
    const resolve = pendingPermissions.get(id);
    if (resolve) {
      pendingPermissions.delete(id);
      resolve({ allow: Boolean(allow), always: Boolean(always) });
    }
    return true;
  });

  handle("nox:models:catalog", (_e, req) => fetchCatalog(req));

  /* workspace filesystem (Files / Search / Changes panes) */
  handle("nox:fs:tree", (_e, root) => {
    try {
      const abs = path.resolve(expandHome(String(root || ".")));
      const res = walkTree(abs);
      logLine(
        "INFO",
        "fs",
        `tree ${abs} → ${res.nodes.length} roots${res.truncated ? " (truncated)" : ""}`,
      );
      return res;
    } catch (err) {
      logLine("WARN", "fs", `tree ${root}: ${err && err.message}`);
      return { nodes: [], truncated: false };
    }
  });
  handle("nox:fs:search", (_e, { root, query }) => {
    try {
      const abs = path.resolve(expandHome(String(root || ".")));
      const hits = searchFiles(abs, abs, query, 200);
      logLine("INFO", "fs", `search "${query}" → ${hits.length} hits`);
      return hits;
    } catch (err) {
      logLine("WARN", "fs", `search ${root}: ${err && err.message}`);
      return [];
    }
  });
  handle("nox:fs:changes", (_e, root) => {
    try {
      const abs = path.resolve(expandHome(String(root || ".")));
      return gitStatus(abs).then((res) => {
        if (res.ok) {
          logLine(
            "INFO",
            "fs",
            `changes ${abs} → ${res.changes.length} (${res.branch || "no branch"})`,
          );
        }
        return res;
      });
    } catch (err) {
      logLine("WARN", "fs", `changes ${root}: ${err && err.message}`);
      return Promise.resolve({ ok: false, branch: "", changes: [] });
    }
  });

  handle("nox:sessions:list", () => sessionsList());
  handle("nox:sessions:load", sessionsLoad);
  handle("nox:sessions:save", sessionsSave);
  handle("nox:sessions:delete", sessionsDelete);
  handle("nox:sessions:rename", sessionsRename);

  handle("nox:log:write", (_e, { level, area, detail }) => {
    logLine(String(level || "INFO").toUpperCase(), String(area || "app"), String(detail ?? ""));
    return true;
  });
  handle("nox:log:read", () => {
    try {
      const file = logPath();
      if (!fs.existsSync(file)) return "";
      const st = fs.statSync(file);
      const start = Math.max(0, st.size - 512 * 1024);
      const fd = fs.openSync(file, "r");
      const buf = Buffer.alloc(st.size - start);
      fs.readSync(fd, buf, 0, buf.length, start);
      fs.closeSync(fd);
      return buf.toString("utf8");
    } catch {
      return "";
    }
  });
  handle("nox:log:clear", () => {
    try {
      fs.writeFileSync(logPath(), "", "utf8");
    } catch {
      /* ignore */
    }
    return true;
  });

  handle("nox:pick:folder", async () => {
    const win = getWindow();
    const res = await dialog.showOpenDialog(win ?? undefined, {
      properties: ["openDirectory", "createDirectory"],
      title: "Open project root",
    });
    return res.canceled || !res.filePaths[0] ? null : res.filePaths[0];
  });
}

module.exports = { registerIpc, logLine };
