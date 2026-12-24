// Updated: 2026-12-23 21:36
// Version: 1.5
// 1.5: plan setup at install time only and preserve disabled hook choices.
// 1.4: combine missing local hooks into one consent snapshot without touching configured clients.
// 1.3: bind explicit approval to two unique named handlers and a snapshot of both files.
// 1.2: keep Herdr filesystem access separate from the portable review checks.
// 1.1: inspect only the two local Agents Pro Codex hook definitions and their saved review state.
import { createHash } from "crypto";

const events = { SubagentStart: "subagent_start", SubagentStop: "subagent_stop" };
const sha = value => createHash("sha256").update(value).digest("hex");

// Codex 0.179 discovery.rs / version_for_toml: one handler per identity,
// sorted JSON keys, default async=false and absent optional fields omitted.
function fingerprint(event, matcher, hook) {
  const command = { async: false };
  for (const key of ["additionalContextLimit", "async", "command", "commandWindows",
    "onFailure", "statusMessage", "timeout", "type"]) {
    if (hook[key] != null) command[key] = hook[key];
  }
  const sorted = Object.fromEntries(Object.keys(command).sort().map(k => [k, command[k]]));
  const identity = { event_name: event, hooks: [sorted] };
  if (matcher?.trim()) identity.matcher = matcher.trim();
  return "sha256:" + sha(JSON.stringify(identity));
}

// Read just Codex's generated TOML tables. A different hook at the same
// array position must not count as approval of the replacement command.
function states(text, file) {
  const entries = new Map();
  let current, features = false, disabled = false;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("[")) {
      features = /^\[features\]\s*(?:#.*)?$/.test(line);
      current = null;
      const m = line.match(/^\[hooks\.state\.("[^"]+"|'[^']+')\]\s*(?:#.*)?$/);
      if (!m) continue;
      const key = m[1].slice(1, -1);
      if (!key.startsWith(file + ":subagent_")) continue;
      current = {};
      entries.set(key, current);
    } else if (features && /^hooks\s*=\s*false\s*(?:#.*)?$/.test(line)) {
      disabled = true;
    } else if (current) {
      if (/^enabled\s*=\s*false\s*(?:#.*)?$/.test(line)) current.disabled = true;
      const m = line.match(/^trusted_hash\s*=\s*["'](sha256:[a-f0-9]{64})["']\s*(?:#.*)?$/);
      if (m) current.hash = m[1];
    }
  }
  return { entries, disabled };
}

function ours(handler, home, appHome) {
  if (handler?.type !== "command" || typeof handler.command !== "string") return false;
  const command = handler.command.replaceAll("${HOME}", home).replaceAll("$HOME", home).replaceAll("~/", home + "/");
  const target = appHome + "/mods/agents-pro/helper/native-event.mjs";
  return command.split(target).slice(1).some(tail => /^["']?\s+["']?codex["']?(?:\s|;|$)/.test(tail));
}

// Discovery tolerates older commands. Only the installed and documented
// templates qualify for installation. Never infer trust from a display name.
function standard(group, name, home, appHome) {
  if (appHome !== home + "/.config/herdr-app" || Object.keys(group).length !== 1 ||
      group.hooks.length !== 1 || /["$`\\\r\n]/.test(home)) return false;
  const h = group.hooks[0];
  const label = "Agents Pro · Subagent " + (name === "SubagentStart" ? "started" : "stopped");
  if (Object.keys(h).length !== 4 || h.timeout !== 5 || h.statusMessage !== label) return false;
  const path = appHome + "/mods/agents-pro/helper/native-event.mjs";
  return ["/opt/homebrew/bin/node", "/usr/local/bin/node", "/usr/bin/node"].some(node =>
    h.command === 'if [ -n "${HC_TERMINAL_ID:-}" ] && [ -f "' + path + '" ] && [ -x "' + node +
      '" ]; then "' + node + '" "' + path + '" codex; fi' ||
    h.command === 'if [ -n "$HC_TERMINAL_ID" ]; then "' + node +
      '" "$HOME/.config/herdr-app/mods/agents-pro/helper/native-event.mjs" codex; fi');
}

// Only include clients that need work. An existing Claude hook is never
// replaced or granted Codex trust. Skip disabled or custom installations.
export function reviewSnapshot(json, toml, home, appHome, claude = null) {
  const report = json == null ? null : hookStatus(JSON.parse(json).hooks, toml, home, appHome);
  if (report && !report.eligible) return report;
  let installClaude = false;
  if (claude != null && appHome === home + "/.config/herdr-app") {
    try {
      const config = JSON.parse(claude);
      const missing = Object.keys(events).some(name => !(config.hooks?.[name] ?? []).some(group =>
        group.hooks.some(h => h.command?.includes("agents-pro/helper/native-event.mjs"))));
      installClaude = missing && !config.disableAllHooks && !config.allowManagedHooksOnly;
    } catch { /* Leave unreadable third-party settings alone. */ }
  }
  if (!report && !installClaude) return null;
  const result = report ?? { checks: [], eligible: true };
  result.codex = Boolean(report);
  result.claude = installClaude;
  result.snapshot = [...(report ? [sha(json), sha(toml)] : ["-", "-"]), installClaude ? sha(claude) : "-"];
  if (installClaude) result.key = sha("claude:" + (result.key ?? ""));
  return result;
}

export function hookStatus(hooks, toml, home, appHome) {
  const file = home + "/.codex/hooks.json";
  const { entries, disabled } = states(toml, file);
  const checks = [];
  let eligible = !disabled && appHome === home + "/.config/herdr-app";
  for (const [name, event] of Object.entries(events)) {
    const matches = [];
    let candidates = 0;
    for (const [i, group] of (hooks?.[name] ?? []).entries()) {
      for (const [j, hook] of group.hooks.entries()) {
        const owned = ours(hook, home, appHome);
        if (owned || hook?.statusMessage?.startsWith?.("Agents Pro · Subagent ")) candidates++;
        if (!owned) continue;
        if (!standard(group, name, home, appHome)) eligible = false;
        const state = entries.get([file, event, i, j].join(":"));
        const hash = fingerprint(event, group.matcher, hook);
        const status = disabled || state?.disabled ? "disabled" :
          state?.hash === hash ? "trusted" : state?.hash ? "changed" : "review";
        if (status === "disabled") eligible = false;
        matches.push({ name, status, hash });
      }
    }
    if (candidates && (candidates !== 1 || matches.length !== 1)) eligible = false;
    checks.push(matches.find(m => m.status !== "trusted") ?? matches[0] ?? { name, status: "missing" });
  }
  if (checks.every(c => c.status === "trusted")) return null;
  return { checks, disabled, eligible, key: sha(JSON.stringify([checks, eligible])) };
}
