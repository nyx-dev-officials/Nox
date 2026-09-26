# NOX — coding desk

Desktop + web app for NOX: free-model agentic coding desk.

- Live web: https://nyx-nox.vercel.app
- Vercel project: `nyx-nox`

## Run (web)

```bash
npm install
npm run dev
```

## Build Windows setup (.exe)

```bash
npm run desktop
```

Produces:

- `release/NOX-Setup-0.1.0.exe` — NSIS installer (per-user, Desktop + Start Menu shortcuts)
- `release/win-unpacked/NOX.exe` — portable unpacked app

Install (GUI): double-click `NOX-Setup-0.1.0.exe`.  
Install (silent):

```bash
release\\NOX-Setup-0.1.0.exe /S /D=%LOCALAPPDATA%\\Programs\\NOX
```

> Note: packaging runs in a temp dir without spaces (`%TEMP%\\nox-release`) because
> electron-builder EPERM-renames fail under `C:\X agents`. Artifacts are copied to `release/`.
> Vite `base` is `./` so packaged `file://` loads resolve `dist/assets/*`.

## Run (desktop dev)

```bash
npm run electron:dev   # vite + electron
npm run electron       # load built dist/
npm run asar:pack      # repack app.asar only
npm run desktop:dir    # unpacked dir only (no installer)
```

## Config

Desktop: `%APPDATA%/NOX/nox-config.json` (path in Settings → About).  
Web: `localStorage` key `nox-config-v1`.

Covers default turn mode, cascade slots (draft/improve/critic/merge), write-confirm, pause-on-quota, provider API keys, density, panels, workspace path.

## Verify

```bash
npm run typecheck
npm run lint
npm run build
```

## Scope

UI/UX locked to the NOX prototype. Cascade stream is still mocked; config + Electron shell + NSIS setup are live.
