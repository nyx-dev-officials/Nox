# NOX — coding desk

Free-model agentic coding desk for Windows. Electron + React + TypeScript desktop
app that runs coding agents against free LLM tiers (OpenRouter, OpenCode Zen,
Google Gemini), with real filesystem access, streaming runs, and an NSIS
installer.

## Highlights

- **Sessions** — new, rename, export to Markdown, share to clipboard, two-step
  delete (deletes go to the Recycle Bin, recoverable)
- **Projects** — pick a workspace folder, rename / close / delete from the list
  (list UI only — files on disk are never touched)
- **Streaming** — token-by-token output with a one-click interrupt (the send
  button turns into `Running` while a turn is live)
- **Debate mode** — two models, four turns (`answer → critique → fix → finale`)
  with hard brevity caps on every turn
- **Tools** — files tree, project search, git changes, permissions with an
  Always-allow tier
- **Keys stay local** — provider keys are entered in Settings and stored at
  `%APPDATA%/NOX/nox-config.json`; they are never committed to this repo

## Install

Grab `NOX-Setup-0.1.0.exe` from [Releases](../../releases):

- GUI: double-click the installer (per-user, Desktop + Start Menu shortcuts)
- Silent: `NOX-Setup-0.1.0.exe /S`

## Build from source

```bash
npm install
npm run desktop        # → release/NOX-Setup-0.1.0.exe (+ win-unpacked/)
```

> Packaging runs in `%TEMP%\nox-release` because electron-builder EPERM-renames
> fail under paths with spaces (e.g. `C:\X agents`); artifacts are copied back
> to `release/`. Vite `base` is `./` so packaged `file://` loads resolve
> `dist/assets/*`.

## Develop

```bash
npm run dev            # vite only (web UI, mock data)
npm run electron:dev   # vite + electron
npm run electron       # load built dist/
```

## Verify

```bash
npm run typecheck      # tsc
npm run lint           # oxlint — must be 0 warnings / 0 errors
npm run build          # vite build
```

## Config

Desktop: `%APPDATA%/NOX/nox-config.json` (path shown in Settings → About).
Covers turn mode, model slots, write-confirm, provider API keys, density,
panels, workspace path. Session transcripts live alongside it in
`%APPDATA%/NOX/sessions/`.

## Branches

- `main` — release line, always green (CI required)
- `dev` — day-to-day development
- `release/*` — cut per version
- `feat/*`, `fix/*`, `chore/*`, `docs/*` — topic branches, merged via `dev`
