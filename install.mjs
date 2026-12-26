// Updated: 2026-12-26 15:01
// Version: 4.2
// 4.2: honor explicit hook opt-outs on first remote connections as well.
// 4.1: queue only absent clients for one-time local hook setup.
// 3.1: locate compatible Python once, only when configuring or removing hooks.
// 2.1: use the term subagent consistently in Chinese installer messages.
// 1.4: remove verified subagent integration settings without copying the mod.
// 1.3: allow a new Antigravity configuration directory when only the CLI home exists.
// 1.2: detect the local agy CLI separately from Gemini and keep third-party groups intact.
// 1.1: install the mod and its local subagent integrations together, outside the Herdr runtime.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync, lstatSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { app, clients, configure, home, homes, install, pending } from "./mods/agents-pro/helper/setup.mjs";

const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || !["--without-subagents", "--remove-subagents"].includes(args[0]))) {
  console.error("Usage: node install.mjs [--without-subagents | --remove-subagents]");
  process.exit(2);
}
const source = fileURLToPath(new URL("./mods/agents-pro/", import.meta.url));
for (const id of Object.keys(clients)) rmSync(pending(id), { force: true });
// A copy-only or removal request must not silently enroll new remote clients.
// Preserve any explicit remote preference already saved by this desktop.
if (args.length) {
  const dir = join(app, "data", "agents-pro");
  const policy = join(dir, "remote-auto");
  mkdirSync(dir, { recursive: true });
  if (!existsSync(policy)) writeFileSync(policy, "off", { flag: "wx", mode: 0o600 });
}
if (args[0] === "--remove-subagents") {
  if (!configure(args)) {
    console.error("无法安全移除 subagent 钩子。请检查 Python 版本、钩子顺序和自定义配置。");
    process.exit(1);
  }
  process.exit(0);
}
const target = join(app, "mods", "agents-pro");
const digest = path => createHash("sha256").update(readFileSync(path)).digest("hex");
if (existsSync(target) && lstatSync(target).isSymbolicLink()) throw new Error("Expected a mod directory");
cpSync(source, target, { recursive: true, filter: path => !/\/(gpui-kit\.d\.ts|jsconfig\.json|__pycache__|\.DS_Store)$/.test(path) });
// Only retire the exact obsolete panel shipped with the previous build.
const obsolete = join(target, "hook-notice.js");
if (existsSync(obsolete) && digest(obsolete) === "7032187273bd006732ab073e67351f9073e6df208d265ed3e44067ec4cb3835d") {
  unlinkSync(obsolete);
}

if (!args.length) {
  for (const [id, client] of Object.entries(clients)) {
    if (!existsSync(join(home, homes[id]))) {
      mkdirSync(join(app, "data", "agents-pro"), { recursive: true });
      writeFileSync(pending(id), "", { flag: "wx", mode: 0o600 });
      continue;
    }
    try { install(client); }
    catch {
      console.error(client + " 的 subagent 跟踪配置未完成。请检查运行环境及已有的钩子设置。");
      process.exitCode = 1;
    }
  }
}
