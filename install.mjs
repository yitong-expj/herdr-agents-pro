// Updated: 2026-12-24 10:02
// Version: 2.1
// 2.1: use the term subagent consistently in Chinese installer messages.
// 1.4: remove verified subagent integration settings without copying the mod.
// 1.3: allow a new Antigravity configuration directory when only the CLI home exists.
// 1.2: detect the local agy CLI separately from Gemini and keep third-party groups intact.
// 1.1: install the mod and its local subagent integrations together, outside the Herdr runtime.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, lstatSync, readFileSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { reviewSnapshot } from "./mods/agents-pro/hook-status.js";

const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || !["--without-subagents", "--remove-subagents"].includes(args[0]))) {
  console.error("Usage: node install.mjs [--without-subagents | --remove-subagents]");
  process.exit(2);
}
const home = homedir();
const app = join(home, ".config", "herdr-app");
const source = fileURLToPath(new URL("./mods/agents-pro/", import.meta.url));
const python = ["/opt/homebrew/bin/python3", "/usr/local/bin/python3", "/usr/bin/python3"].find(existsSync);
function configure(options) {
  if (!python) return false;
  return spawnSync(python, ["-ISB", join(source, "helper", "trust-codex.py"), ...options],
    { timeout: 10000, stdio: "ignore" }).status === 0;
}
if (args[0] === "--remove-subagents") {
  if (!configure(args)) {
    console.error("无法安全移除 subagent 钩子。请检查 Python 版本、钩子顺序和自定义配置。");
    process.exit(1);
  }
  process.exit(0);
}
const target = join(app, "mods", "agents-pro");
const read = (path, fallback) => existsSync(path) ? readFileSync(path, "utf8") : fallback;
const digest = path => createHash("sha256").update(readFileSync(path)).digest("hex");
if (existsSync(target) && lstatSync(target).isSymbolicLink()) throw new Error("Expected a mod directory");
cpSync(source, target, { recursive: true, filter: path => !/\/(gpui-kit\.d\.ts|jsconfig\.json|__pycache__|\.DS_Store)$/.test(path) });
// Only retire the exact obsolete panel shipped with the previous build.
const obsolete = join(target, "hook-notice.js");
if (existsSync(obsolete) && digest(obsolete) === "7032187273bd006732ab073e67351f9073e6df208d265ed3e44067ec4cb3835d") {
  unlinkSync(obsolete);
}

function install(client) {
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

if (!args.length) {
  for (const client of ["Codex", "Claude Code", "Antigravity"]) {
    try { install(client); }
    catch {
      console.error(client + " 的 subagent 跟踪配置未完成。请检查运行环境及已有的钩子设置。");
      process.exitCode = 1;
    }
  }
}
