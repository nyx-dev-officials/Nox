#!/usr/bin/env node
/**
 * Build NOX Windows NSIS setup.
 *
 * Root cause of EPERM: electron-builder fails renaming win-unpacked.tmp →
 * win-unpacked when the project path contains a space ("C:\X agents").
 * Workaround: pack into a no-space output dir, then copy artifacts to release/.
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const release = path.join(root, "release");
const outDir = path.join(os.tmpdir(), "nox-release");
const eb = path.join(root, "node_modules", "electron-builder", "out", "cli", "cli.js");

function run(cmd, args) {
  console.log(`\n> node ${[cmd, ...args].join(" ")}`);
  const r = spawnSync(process.execPath, [cmd, ...args], {
    cwd: root,
    stdio: "inherit",
    shell: false,
    env: {
      ...process.env,
      NOX_BUILD_OUT: outDir,
    },
  });
  return r.status ?? 1;
}

// ensure no-space out
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

// Do NOT pass --config package.json: electron-builder would validate the whole
// package.json as Configuration schema. Auto-detect "build" from cwd package.json.
const outWin = outDir.replace(/\//g, "\\");
const code = run(eb, [
  "--win",
  "--x64",
  `-c.directories.output=${outWin}`,
  `-c.directories.buildResources=${path.join(root, "public")}`,
]);

if (code !== 0) {
  console.error("electron-builder failed", code);
  process.exit(code);
}

// copy into project release/
fs.rmSync(release, { recursive: true, force: true });
fs.mkdirSync(release, { recursive: true });
fs.cpSync(outDir, release, { recursive: true });

console.log("\n=== release/ ===");
const entries = fs.readdirSync(release);
for (const name of entries) {
  const p = path.join(release, name);
  const st = fs.statSync(p);
  console.log(`  ${st.isDirectory() ? "d" : "f"} ${name}${st.isFile() ? ` (${st.size} B)` : ""}`);
}

const setups = entries.filter((f) => f.toLowerCase().endsWith(".exe") && f.toLowerCase().includes("setup"));
if (!setups.length) {
  console.error("No setup exe produced");
  process.exit(1);
}

// ASAR gate: the shipped app must be a real archive containing the renderer
// bundle + main process, not a loose directory that silently bloats the
// installer or breaks path resolution at runtime.
const asarPath = path.join(release, "win-unpacked", "resources", "app.asar");
if (!fs.existsSync(asarPath)) {
  console.error(`ASAR missing: ${asarPath}`);
  process.exit(1);
}
const required = ["/dist/index.html", "/electron/main.cjs", "/electron/preload.cjs", "/electron/runtime.cjs"];
try {
  const { listPackage } = require("@electron/asar");
  // asar lists entries with the host separator — normalize before comparing.
  const listing = new Set(listPackage(asarPath).map((entry) => entry.replace(/\\/g, "/")));
  const missing = required.filter((entry) => !listing.has(entry));
  if (missing.length) {
    console.error(`ASAR incomplete, missing: ${missing.join(", ")}`);
    process.exit(1);
  }
  const strays = [...listing].filter((entry) => entry.startsWith("/node_modules/"));
  if (strays.length) {
    console.error(`ASAR ships ${strays.length} node_modules entries — dead weight, drop them from build.files`);
    process.exit(1);
  }
  console.log(
    `ASAR OK: ${path.relative(release, asarPath)} (${(fs.statSync(asarPath).size / 1024 / 1024).toFixed(1)} MB, ${listing.size} entries)`,
  );
} catch (err) {
  console.error(`ASAR verification failed: ${err && err.message}`);
  process.exit(1);
}

for (const f of setups) {
  const st = fs.statSync(path.join(release, f));
  console.log(`SETUP: release/${f} (${(st.size / 1024 / 1024).toFixed(1)} MB)`);
}
process.exit(0);
