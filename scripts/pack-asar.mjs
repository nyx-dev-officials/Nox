#!/usr/bin/env node
/**
 * Pack NOX desktop payload into app.asar (works around Windows EPERM on electron-builder rename).
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const stage = path.join(root, "release", "app-stage");
const outAsar = path.join(root, "release", "app.asar");
const unpacked = path.join(root, "release", "win-unpacked");

fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(path.join(stage, "electron"), { recursive: true });
fs.mkdirSync(path.join(stage, "dist"), { recursive: true });

fs.cpSync(path.join(root, "dist"), path.join(stage, "dist"), { recursive: true });
fs.cpSync(path.join(root, "electron"), path.join(stage, "electron"), { recursive: true });
fs.copyFileSync(path.join(root, "package.json"), path.join(stage, "package.json"));

execSync(`npx --yes asar pack "${stage}" "${outAsar}"`, { stdio: "inherit", cwd: root });

const resDir = path.join(unpacked, "resources");
if (fs.existsSync(resDir)) {
  fs.copyFileSync(outAsar, path.join(resDir, "app.asar"));
  console.log(`→ ${path.join(resDir, "app.asar")}`);
} else {
  console.log(`→ ${outAsar} (win-unpacked/resources missing — run electron-builder --dir first)`);
}
