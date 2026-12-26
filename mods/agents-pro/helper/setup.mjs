// Updated: 2026-12-26 13:19
// Version: 1.1
// 1.1: share the offline installer and consume a pending client only once.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { reviewSnapshot } from "../hook-status.js";
import { findPython } from "./python.mjs";

export const home = homedir();
export const app = join(home, ".config", "herdr-app");
const folder = fileURLToPath(new URL(".", import.meta.url));
let python;
export function configure(options) {
  python ??= findPython(home) ?? false;
  if (!python) return false;
  return spawnSync(python, ["-ISB", join(folder, "trust-codex.py"), ...options],
    { timeout: 10000, stdio: "ignore" }).status === 0;
}

export const clients = { codex: "Codex", claude: "Claude Code", antigravity: "Antigravity" };
export const homes = { codex: ".codex", claude: ".claude", antigravity: ".gemini/antigravity-cli" };
export const pending = id => join(app, "data", "agents-pro", "pending-" + id);
const read = (path, fallback) => existsSync(path) ? readFileSync(path, "utf8") : fallback;

export function install(client) {
  const agy = client === "Antigravity";
  if (agy && !existsSync(join(home, ".gemini/antigravity-cli"))) return;
  const folder = join(home, agy ? ".gemini/config" : client === "Codex" ? ".codex" : ".claude");
  if (!agy && !existsSync(folder)) return;
  const agyPlan = () => {
    const raw = read(join(folder, "hooks.json"), "{}");
    const groups = JSON.parse(raw);
    if (Object.hasOwn(groups, "agents-pro")) return null;
    return { eligible: true, checks: [], snapshot: ["--antigravity", createHash("sha256").update(raw).digest("hex")] };
  };
  const plan = () => agy ? agyPlan() : client === "Codex"
    ? reviewSnapshot(read(join(folder, "hooks.json"), "{}"), read(join(folder, "config.toml"), ""), home, app)
    : reviewSnapshot(null, "", home, app, read(join(folder, "settings.json"), "{}"));
  const report = plan();
  if (!report || report.disabled || report.checks.some(item => item.status === "disabled")) return;
  if (!report.eligible) throw new Error();
  if (!configure([...report.snapshot, ...report.checks.map(item => item.hash ?? "install")]) || plan()) throw new Error();
}

// Only the default installer can enqueue an absent client. An atomic unlink
// claims the single attempt across windows, even when the user disabled hooks.
export function finishPending(id) {
  if (!Object.hasOwn(clients, id) || !existsSync(join(home, homes[id]))) return;
  const file = pending(id);
  try { unlinkSync(file); } catch (e) { if (e.code === "ENOENT") return; throw e; }
  install(clients[id]);
}
