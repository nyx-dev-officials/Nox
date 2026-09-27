/**
 * NOX window geometry persistence — userData/window-state.json.
 *
 * opencode keeps window bounds per window id (electron-window-state). We have a
 * single window, so one file. A saved rect is only restored when it still lands
 * on a connected display — otherwise unplugging a monitor would reopen NOX
 * offscreen with no way to reach it.
 */
const { app, screen } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const DEFAULT_SIZE = { width: 1440, height: 900 };
const MIN_SIZE = { width: 960, height: 640 };
const SAVE_DEBOUNCE_MS = 400;

function statePath() {
  return path.join(app.getPath("userData"), "window-state.json");
}

function num(value, fallback) {
  return typeof value === "number" && Number.isFinite(value) ? Math.round(value) : fallback;
}

function intersectsDisplay(state) {
  return screen.getAllDisplays().some((display) => {
    const area = display.workArea;
    return (
      state.x < area.x + area.width &&
      state.x + state.width > area.x &&
      state.y < area.y + area.height &&
      state.y + state.height > area.y
    );
  });
}

function read() {
  const fallback = { ...DEFAULT_SIZE, maximized: false };
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(statePath(), "utf8"));
  } catch {
    return fallback;
  }
  const state = {
    x: num(raw.x, null),
    y: num(raw.y, null),
    width: Math.max(MIN_SIZE.width, num(raw.width, DEFAULT_SIZE.width)),
    height: Math.max(MIN_SIZE.height, num(raw.height, DEFAULT_SIZE.height)),
    maximized: raw.maximized === true,
  };
  if (state.x === null || state.y === null) return { ...state, x: undefined, y: undefined };
  if (!intersectsDisplay(state)) return { ...state, x: undefined, y: undefined };
  return state;
}

function capture(win) {
  if (!win || win.isDestroyed() || win.isMinimized()) return null;
  const maximized = win.isMaximized();
  const bounds = maximized ? win.getNormalBounds() : win.getBounds();
  return {
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    maximized,
  };
}

function write(state) {
  try {
    fs.writeFileSync(statePath(), `${JSON.stringify(state, null, 2)}\n`, "utf8");
  } catch {
    /* geometry is best-effort */
  }
}

/** Persist bounds (debounced) plus the pre-maximize rect, restore-friendly. */
function track(win) {
  let timer = null;
  const save = () => {
    const state = capture(win);
    if (state) write(state);
  };
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(save, SAVE_DEBOUNCE_MS);
  };
  for (const event of ["resize", "move", "maximize", "unimize", "restore"]) {
    win.on(event, schedule);
  }
  win.on("close", () => {
    if (timer) clearTimeout(timer);
    save();
  });
}

module.exports = { read, track, statePath };
