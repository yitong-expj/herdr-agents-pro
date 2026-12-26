// Updated: 2026-12-26 15:01
// Version: 3.2
// 3.2: verify installer opt-outs retain a disabled remote preference.
// 3.1: exercise the deferred installer in disposable homes.
// 2.2: expose a user-installed interpreter inside isolated test homes.
// 2.1: check Python fallback and run the writer tests with a compatible interpreter.
// 1.5: verify cleanup, reinstall, partial edits and stable third-party trust positions.
// 1.4: cover guarded Antigravity installs, coexistence and opt-out.
// 1.3: cover unattended installation, repeat installs and refusal of disabled or altered hooks.
// 1.2: verify combined consent, partial installations and client isolation.
// 1.1: exercise the click path and the offline trust writer in disposable homes.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { reviewSnapshot } from "../mods/agents-pro/hook-status.js";
import { findPython } from "../installer/python.mjs";

const base = new URL("../mods/agents-pro/", import.meta.url);
const runtime = ["/opt/homebrew/bin/node", "/usr/local/bin/node", "/usr/bin/node"].find(existsSync);
const python = findPython(homedir());
const other = { type: "command", command: "echo other", statusMessage: "Reporting status to Orca" };

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), "herdr test-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const app = home + "/.config/herdr-app";
  const dir = app + "/mods/agents-pro/helper/";
  const script = dir + "native-event.mjs";
  mkdirSync(dir, { recursive: true });
  mkdirSync(home + "/.codex");
  if (python?.startsWith(join(homedir(), ".local/bin/"))) {
    mkdirSync(join(home, ".local/bin"), { recursive: true });
    symlinkSync(python, join(home, ".local/bin/python3"));
  }
  for (const file of ["native-event.mjs", "trust-codex.py"]) {
    copyFileSync(new URL("helper/" + file, base), dir + file);
  }
  const hooks = {};
  for (const [event, label] of [["SubagentStart", "started"], ["SubagentStop", "stopped"]]) {
    const command = 'if [ -n "${HC_TERMINAL_ID:-}" ] && [ -f "' + script + '" ] && [ -x "' +
      runtime + '" ]; then "' + runtime + '" "' + script + '" codex; fi';
    hooks[event] = [{ hooks: [other] }, { hooks: [{
      type: "command", command, timeout: 5, statusMessage: "Agents Pro · Subagent " + label,
    }] }];
  }
  const file = home + "/.codex/hooks.json", config = home + "/.codex/config.toml";
  const save = () => writeFileSync(file, JSON.stringify({ hooks }));
  save();
  const text = () => existsSync(config) ? readFileSync(config, "utf8") : "";
  const report = () => reviewSnapshot(readFileSync(file, "utf8"), text(), home, app);
  const exec = (cmd, args) => {
    const res = spawnSync(cmd, args, { env: { HOME: home }, encoding: "utf8" });
    assert.equal(res.stdout + res.stderr, "");
    return { code: res.status };
  };
  const run = (r = report()) => exec(python, ["-ISB", dir + "trust-codex.py", ...r.snapshot,
    ...r.checks.map(item => item.hash ?? "install")]).code;
  return { home, app, config, file, script, hooks, save, text, report, exec, run };
}

const skip = !runtime || !python;

test("Python selection skips incompatible interpreters and unrelated executables", t => {
  const home = mkdtempSync(join(tmpdir(), "herdr python-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const bin = join(home, ".local/bin");
  mkdirSync(bin, { recursive: true });
  for (const name of ["python3.9", "python3.10", "python3.12", "python3.14", "python3.14-config"]) {
    writeFileSync(join(bin, name), "");
  }
  const tried = [];
  const chosen = findPython(home, file => {
    tried.push(file);
    return file === join(bin, "python3.12");
  });
  assert.equal(chosen, join(bin, "python3.12"));
  assert.deepEqual(tried, ["/opt/homebrew/bin/python3", "/usr/local/bin/python3", "/usr/bin/python3",
    join(bin, "python3"), join(bin, "python3.14"), join(bin, "python3.12")]);
  assert.equal(findPython(home, () => true), "/opt/homebrew/bin/python3");
  assert.equal(findPython(home, () => false), undefined);
});

const installer = fileURLToPath(new URL("../install.mjs", import.meta.url));
function install(f, ...args) {
  return spawnSync(process.execPath, [installer, ...args], {
    env: { HOME: f.home }, encoding: "utf8", timeout: 15000,
  });
}

test("remove all three integrations without copying the mod or touching unrelated settings", { skip }, t => {
  const f = fixture(t);
  const claude = f.home + "/.claude/settings.json";
  const agy = f.home + "/.gemini/config/hooks.json";
  const groups = { SubagentStart: [{ hooks: [other] }], SubagentStop: [{ hooks: [other] }] };
  const original = { env: { EXTRA: "retained" }, hooks: groups };
  const foreign = { extra: { Stop: [other] } };
  mkdirSync(f.home + "/.claude");
  mkdirSync(f.home + "/.gemini/antigravity-cli", { recursive: true });
  mkdirSync(f.home + "/.gemini/config");
  writeFileSync(claude, JSON.stringify(original));
  writeFileSync(agy, JSON.stringify(foreign));
  const state = '# unrelated\r\n[hooks.state."' + f.file + ':subagent_start:0:0"]\r\nenabled = false\r\n';
  writeFileSync(f.config, state);
  assert.equal(install(f).status, 0);
  assert.equal(f.report(), null);
  rmSync(f.app + "/mods", { recursive: true });
  assert.equal(install(f, "--remove-subagents").status, 0);
  assert.equal(existsSync(f.app + "/mods"), false);
  assert.deepEqual(JSON.parse(readFileSync(claude)), original);
  assert.deepEqual(JSON.parse(readFileSync(agy)), foreign);
  assert.deepEqual(JSON.parse(readFileSync(f.file)), { hooks: groups });
  assert.equal(f.text().trimEnd(), state.trimEnd());
  const files = [claude, agy, f.file, f.config];
  const ids = files.map(path => statSync(path).ino);
  assert.equal(install(f, "--remove-subagents").status, 0);
  assert.deepEqual(files.map(path => statSync(path).ino), ids);
  assert.equal(install(f).status, 0);
  assert.equal(f.report(), null);
});

test("refuse changed commands, unknown trust and later Codex groups without partial writes", { skip }, t => {
  const f = fixture(t);
  mkdirSync(f.home + "/.claude");
  assert.equal(install(f).status, 0);
  const files = [f.file, f.config, f.home + "/.claude/settings.json"];
  const check = () => {
    const before = files.map(path => readFileSync(path, "utf8"));
    const res = install(f, "--remove-subagents");
    assert.equal(res.status, 1);
    assert.doesNotMatch(res.stderr, /private|sha256|native-event/);
    assert.deepEqual(files.map(path => readFileSync(path, "utf8")), before);
  };
  const config = f.text();
  writeFileSync(f.config, config.replace(/sha256:[0-9a-f]+/, "sha256:other"));
  check();
  writeFileSync(f.config, config);
  f.hooks.SubagentStart.push({ hooks: [other] });
  f.save();
  check();
  f.hooks.SubagentStart.pop();
  f.hooks.SubagentStop[1].hooks[0].command += " private";
  f.save();
  check();
});

test("install sets up new clients without any runtime notice and does not repeat writes", { skip }, t => {
  const f = fixture(t);
  mkdirSync(f.home + "/.claude");
  rmSync(f.file);
  const result = install(f);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout + result.stderr, "");
  assert.equal(f.report(), null);
  const main = readFileSync(f.app + "/mods/agents-pro/main.js", "utf8");
  assert.doesNotMatch(main, /HookNotice|hookGuide|hook-notice|trust-codex|hook-status/);
  const files = [f.config, f.file, f.home + "/.claude/settings.json"];
  const before = files.map(path => statSync(path).ino);
  assert.equal(install(f).status, 0);
  assert.deepEqual(files.map(path => statSync(path).ino), before);
  assert.equal(statSync(f.config).mode & 0o777, 0o600);
});

test("installation preserves disabled entries, foreign trust, and unexpected definition changes", { skip }, t => {
  const f = fixture(t);
  const header = '[hooks.state."' + f.file + ':subagent_start:1:0"]\n';
  const disabled = header + "enabled = false\n";
  writeFileSync(f.config, disabled);
  assert.equal(install(f).status, 0);
  assert.equal(f.text(), disabled);
  const changed = header + 'trusted_hash = "sha256:' + "0".repeat(64) + '"\n';
  writeFileSync(f.config, changed);
  assert.equal(install(f).status, 1);
  assert.equal(f.text(), changed);
  const otherState = '# keep\r\n[hooks.state."' + f.file + ':subagent_start:0:0"]\r\nenabled = false\r\n';
  writeFileSync(f.config, otherState);
  assert.equal(install(f, "--without-subagents").status, 0);
  assert.equal(f.text(), otherState);
  assert.equal(install(f).status, 0);
  assert.ok(f.text().startsWith(otherState));
  assert.equal(f.report(), null);
});

test("a formerly trusted unnamed handler can migrate only its display name", { skip }, t => {
  const f = fixture(t);
  const old = structuredClone(f.hooks);
  for (const groups of Object.values(old)) delete groups[1].hooks[0].statusMessage;
  const before = reviewSnapshot(JSON.stringify({ hooks: old }), "", f.home, f.app);
  const state = before.checks.map(({ hash }, i) =>
    '[hooks.state."' + f.file + ':subagent_' + (i ? "stop" : "start") + ':1:0"]\n' +
    'trusted_hash = "' + hash + '" # keep\n').join("");
  writeFileSync(f.config, state);
  const next = f.report();
  assert.equal(install(f).status, 0);
  assert.equal(f.text(), before.checks.reduce((text, item, i) =>
    text.replace(item.hash, next.checks[i].hash), state));
  assert.equal(f.report(), null);
});

test("documented command can add missing trust tables in a new config", { skip }, t => {
  const f = fixture(t);
  for (const groups of Object.values(f.hooks)) {
    groups[1].hooks[0].command = 'if [ -n "$HC_TERMINAL_ID" ]; then "' + runtime +
      '" "$HOME/.config/herdr-app/mods/agents-pro/helper/native-event.mjs" codex; fi';
  }
  f.save();
  assert.equal(f.run(), 0);
  assert.equal(f.report(), null);
});

test("allow a missing handler but reject duplicates, modified and globally disabled definitions", { skip }, t => {
  const f = fixture(t);
  const group = f.hooks.SubagentStart[1];
  for (const h of [{ command: group.hooks[0].command + "; echo extra" }, { timeout: 9 },
    { statusMessage: other.statusMessage }, { async: true }]) {
    f.hooks.SubagentStart[1] = { hooks: [{ ...group.hooks[0], ...h }] };
    f.save();
    assert.equal(f.report().eligible, false);
  }
  f.hooks.SubagentStart = [group, group];
  f.save();
  assert.equal(f.report().eligible, false);
  f.hooks.SubagentStart = [];
  f.save();
  assert.equal(f.report().eligible, true);
  f.hooks.SubagentStart = [group];
  f.save();
  writeFileSync(f.config, "[features]\nhooks = false\n");
  assert.equal(f.report().eligible, false);
});

test("stale snapshots, invalid TOML and a replaced event script cannot change settings", { skip }, t => {
  const f = fixture(t);
  const old = f.report();
  writeFileSync(f.config, "# concurrent edit\n");
  assert.equal(f.run(old), 1);
  const before = f.report();
  writeFileSync(f.file, readFileSync(f.file, "utf8") + "\n");
  assert.equal(f.run(before), 1);
  assert.equal(f.text(), "# concurrent edit\n");
  writeFileSync(f.config, "[broken");
  assert.equal(f.run(), 1);
  assert.equal(f.text(), "[broken");
  writeFileSync(f.config, "# keep");
  writeFileSync(f.script, "// changed");
  assert.equal(f.run(), 1);
  assert.equal(f.text(), "# keep");
});

test("one setup adds only missing client hooks and leaves existing integrations intact", { skip }, t => {
  const f = fixture(t);
  const folder = f.home + "/.claude";
  mkdirSync(folder);
  const claude = folder + "/settings.json";
  const extra = { hooks: [other] };
  const settings = { env: { TEST: "keep" }, hooks: { SubagentStart: [extra] } };
  writeFileSync(claude, JSON.stringify(settings));
  f.hooks.SubagentStop.pop();
  f.save();
  const report = () => reviewSnapshot(readFileSync(f.file, "utf8"), f.text(), f.home, f.app,
    readFileSync(claude, "utf8"));
  const plan = report();
  assert.ok(plan.codex && plan.claude);
  assert.equal(f.run(plan), 0);
  assert.equal(report(), null);
  const after = JSON.parse(readFileSync(claude, "utf8"));
  assert.deepEqual(after.env, settings.env);
  assert.deepEqual(after.hooks.SubagentStart[0], extra);
  assert.match(after.hooks.SubagentStop[0].hooks[0].command, / claude-code; fi$/);
  const codex = JSON.parse(readFileSync(f.file, "utf8")).hooks;
  assert.deepEqual(codex.SubagentStart, f.hooks.SubagentStart);
  assert.deepEqual(codex.SubagentStop[0], extra);
  assert.equal(codex.SubagentStop.length, 2);
  assert.equal(f.run(plan), 1);
  assert.equal(report(), null);
});

test("Claude-only setup skips Codex and respects disabled settings", { skip }, t => {
  const f = fixture(t);
  mkdirSync(f.home + "/.claude");
  const original = readFileSync(f.file, "utf8");
  const plan = raw => reviewSnapshot(null, "", f.home, f.app, raw);
  assert.equal(plan('{"disableAllHooks":true}'), null);
  assert.equal(plan('{"allowManagedHooksOnly":true}'), null);
  assert.equal(f.run(plan("{}")), 0);
  assert.equal(plan(readFileSync(f.home + "/.claude/settings.json", "utf8")), null);
  assert.equal(readFileSync(f.file, "utf8"), original);
  assert.equal(existsSync(f.config), false);
});

test("fresh installation and stale second client snapshots are safe", { skip }, t => {
  const f = fixture(t);
  mkdirSync(f.home + "/.claude");
  rmSync(f.file);
  const plan = reviewSnapshot("{}", "", f.home, f.app, "{}");
  writeFileSync(f.home + "/.claude/settings.json", '{"env":{}}');
  assert.equal(f.run(plan), 1);
  assert.equal(existsSync(f.file), false);
  assert.equal(existsSync(f.config), false);
  assert.equal(f.run(reviewSnapshot("{}", "", f.home, f.app)), 0);
  assert.equal(f.report(), null);
  assert.equal(readFileSync(f.home + "/.claude/settings.json", "utf8"), '{"env":{}}');
});

test("agy installer needs a CLI home, preserves other integrations and respects disabled groups", { skip }, t => {
  const f = fixture(t);
  const dir = f.home + "/.gemini";
  const path = dir + "/config/hooks.json";
  mkdirSync(dir);
  assert.equal(install(f).status, 0);
  assert.equal(existsSync(path), false);
  mkdirSync(dir + "/antigravity-cli");
  assert.equal(install(f, "--without-subagents").status, 0);
  assert.equal(existsSync(path), false);
  assert.equal(install(f).status, 0);
  const initial = JSON.parse(readFileSync(path));
  assert.deepEqual(Object.keys(initial["agents-pro"]), ["SessionStart", "Stop"]);
  const foreign = { "orca-status": { Stop: [other] } };
  writeFileSync(path, JSON.stringify(foreign));
  assert.equal(install(f).status, 0);
  const installed = JSON.parse(readFileSync(path));
  assert.deepEqual(installed, { ...foreign, ...initial });
  assert.match(installed["agents-pro"].SessionStart[0].command, / antigravity; fi$/);
  installed["agents-pro"].enabled = false;
  writeFileSync(path, JSON.stringify(installed));
  assert.equal(install(f).status, 0);
  assert.equal(readFileSync(path, "utf8"), JSON.stringify(installed));
});

function deferred(f, ...ids) {
  return f.exec(process.execPath, [join(f.app, "mods/agents-pro/helper/first-run.mjs"), ...ids]).code;
}

test("late installation configures three local clients once, including verified Codex trust", { skip }, t => {
  const f = fixture(t);
  rmSync(join(f.home, ".codex"), { recursive: true });
  const ids = ["claude", "codex", "antigravity"];
  assert.equal(install(f).status, 0);
  assert.equal(deferred(f, ...ids), 0);
  for (const dir of [".claude", ".codex", ".gemini/antigravity-cli"]) mkdirSync(join(f.home, dir), { recursive: true });
  assert.equal(deferred(f, ...ids), 0);
  assert.equal(f.report(), null);
  const claude = join(f.home, ".claude/settings.json");
  assert.ok(JSON.parse(readFileSync(claude)).hooks.SubagentStart);
  assert.ok(JSON.parse(readFileSync(join(f.home, ".gemini/config/hooks.json")))["agents-pro"].Stop);
  rmSync(claude);
  rmSync(f.file);
  assert.equal(deferred(f, ...ids), 0);
  assert.equal(existsSync(claude) || existsSync(f.file), false);
});

test("disabled clients, copy only and uninstall prevent deferred hook registration", { skip }, t => {
  const f = fixture(t);
  assert.equal(install(f).status, 0);
  const path = join(f.home, ".claude/settings.json");
  mkdirSync(join(f.home, ".claude"));
  writeFileSync(path, '{"disableAllHooks":true}');
  assert.equal(deferred(f, "claude"), 0);
  assert.equal(readFileSync(path, "utf8"), '{"disableAllHooks":true}');
  rmSync(join(f.home, ".claude"), { recursive: true });
  for (const flag of ["--without-subagents", "--remove-subagents"]) {
    assert.equal(install(f).status, 0);
    assert.equal(install(f, flag).status, 0);
    assert.equal(readFileSync(join(f.app, "data/agents-pro/remote-auto"), "utf8"), "off");
    mkdirSync(join(f.home, ".claude"));
    assert.equal(deferred(f, "claude"), 0);
    assert.equal(existsSync(path), false);
    rmSync(join(f.home, ".claude"), { recursive: true });
  }
});
