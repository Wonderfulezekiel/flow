#!/usr/bin/env node
// Installs Web Designer into your personal Claude Code skills folder and
// checks that it can render. Same steps on macOS, Windows and Linux.
//
//   node install.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, "web-designer");
const dest = path.join(os.homedir(), ".claude", "skills", "web-designer");

const major = +process.versions.node.split(".")[0];
if (major < 18) {
  console.error(`Node ${process.versions.node} is too old. Install the LTS from https://nodejs.org and run this again.`);
  process.exit(1);
}
if (!fs.existsSync(path.join(src, "SKILL.md"))) {
  console.error("Run this from the unzipped Web Designer folder (the one with the web-designer folder inside).");
  process.exit(1);
}

console.log(`Installing Web Designer to ${dest}`);
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.rmSync(dest, { recursive: true, force: true });
fs.cpSync(src, dest, { recursive: true, filter: (p) => !p.includes(`${path.sep}node_modules`) });

const doctor = spawnSync(process.execPath, [path.join(dest, "scripts", "doctor.mjs"), "--fix"], { stdio: "inherit" });
if (doctor.status !== 0) {
  console.error("\nInstalled, but the check did not pass. Fix the lines marked !! above, then run:");
  console.error(`  node "${path.join(dest, "scripts", "doctor.mjs")}" --fix`);
  process.exit(1);
}
console.log("\nWeb Designer is installed. In any Claude Code session, type /web-designer or ask Claude to design your site.");
