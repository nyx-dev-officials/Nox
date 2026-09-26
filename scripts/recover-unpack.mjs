#!/usr/bin/env node
/**
 * Recover win-unpacked from win-unpacked.tmp after electron-builder EPERM.
 * Uses path module only (no string concat that can mangle backslashes).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const release = path.join(root, "release");
const from = path.join(release, "win-unpacked.tmp");
const to = path.join(release, "win-unpacked");

console.log("from:", from);
console.log("to:", to);

if (!fs.existsSync(from)) {
  console.error("no tmp to recover");
  process.exit(1);
}

// clear destination
try {
  fs.rmSync(to, { recursive: true, force: true });
} catch (e) {
  console.warn("rm dest:", e.message);
}

try {
  fs.renameSync(from, to);
  console.log("renamed tmp -> win-unpacked");
} catch (e) {
  console.warn("rename failed, falling back to copy:", e.message);
  fs.cpSync(from, to, { recursive: true });
  console.log("copied tmp -> win-unpacked");
  try {
    fs.rmSync(from, { recursive: true, force: true });
    console.log("removed tmp");
  } catch (e2) {
    console.warn("rm tmp:", e2.message);
  }
}

const exe = path.join(to, "electron.exe");
const resources = path.join(to, "resources");
console.log("electron.exe:", fs.existsSync(exe));
console.log("resources/:", fs.existsSync(resources));
if (fs.existsSync(resources)) {
  console.log("resources:", fs.readdirSync(resources));
}
process.exit(fs.existsSync(exe) && fs.existsSync(resources) ? 0 : 1);
