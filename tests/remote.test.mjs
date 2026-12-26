// Updated: 2026-12-26 15:01
// Version: 1.4
// 1.4: exercise missing preferences and persisted opt-outs independently.
// 1.3: require express opt-in, fresh Core identity and respect removal across scans.
// 1.2: cover the header, separate machines, dismissal, reconnection and read-only health checks.
// 1.1: verify identity binding, consent, deferred setup and scoped cleanup in a disposable Core.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { join } from "node:path";
import { findPython } from "../installer/python.mjs";

const core = "a".repeat(32);
const root = new URL("../mods/agents-pro/", import.meta.url);
const read = file => readFileSync(new URL(file, root), "utf8");
const program = read("helper/trust-codex.py") + "\n" + read("helper/remote.py");
const handler = read("helper/native-event.mjs");
const python = findPython(homedir());
const skip = !python || !["/opt/homebrew/bin/node", "/usr/local/bin/node", "/usr/bin/node"].some(existsSync);

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), "ap remote-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const path = name => join(home, name);
  const mkdir = name => mkdirSync(path(name), { recursive: true });
  const load = name => readFileSync(path(name), "utf8");
  const put = (name, text) => writeFileSync(path(name), text, { mode: 0o600 });
  mkdir(".local/bin");
  writeFileSync(path(".local/bin/hc"), "#!/bin/sh\necho '" + JSON.stringify({ core: { id: core } }) + "'\n", { mode: 0o700 });
  const run = (action, id = core, data = handler) => {
    const res = spawnSync(python, ["-ISB", "-c", program, "--remote", action, id, action === "install" ? data : ""],
      { env: { HOME: home }, encoding: "utf8", timeout: 6000 });
    assert.equal(res.status, 0, res.stderr);
    return JSON.parse(res.stdout);
  };
  return { mkdir, path, put, load, run };
}

const script = ".config/herdr-app/mods/agents-pro/helper/native-event.mjs";
const receipt = ".config/herdr-app/data/agents-pro/remote-hooks.json";

test("review does not write and sync cannot grant initial consent or follow a changed Core", { skip }, t => {
  const f = fixture(t);
  f.mkdir(".codex");
  assert.deepEqual(f.run("review"), { state: "ready", clients: ["codex"] });
  assert.equal(f.run("sync").state, "conflict");
  assert.equal(f.run("install", "b".repeat(32)).state, "identity");
  assert.equal(f.run("install", core, handler + " ").state, "conflict");
  assert.ok(!existsSync(f.path(".config")) && !existsSync(f.path(".codex/hooks.json")));
});

test("install, add a late client once, preserve other settings and remove owned hooks", { skip }, t => {
  const f = fixture(t);
  f.mkdir(".codex");
  f.put(".codex/config.toml", 'model = "fixture"\n');
  f.mkdir(".claude");
  f.put(".claude/settings.json", '{"disableAllHooks":true}');
  const setup = f.run("install");
  assert.deepEqual(setup.clients, ["codex"]);
  assert.deepEqual(setup.skipped, ["claude-code"]);
  assert.equal(setup.pending, true);
  assert.equal(f.load(script), handler);
  assert.equal(f.load(".codex/config.toml").match(/trusted_hash/g).length, 2);
  f.mkdir(".gemini/antigravity-cli");
  assert.deepEqual(f.run("sync").clients, ["codex", "antigravity"]);
  assert.equal(f.run("review").pending, false);
  assert.ok(JSON.parse(f.load(".gemini/config/hooks.json"))["agents-pro"]);
  f.put(".gemini/config/hooks.json", '{"mine":{}}');
  f.run("sync");
  assert.equal(f.load(".gemini/config/hooks.json"), '{"mine":{}}');
  assert.equal(f.run("remove").state, "removed");
  assert.equal(f.load(".claude/settings.json"), '{"disableAllHooks":true}');
  assert.equal(f.load(".codex/config.toml").trim(), 'model = "fixture"');
  assert.equal(f.run("sync").state, "conflict");
  assert.ok(!existsSync(f.path(script)) && !existsSync(f.path(receipt)));
});

test("changed hook commands abort removal across all clients", { skip }, t => {
  const f = fixture(t);
  f.mkdir(".codex");
  f.mkdir(".claude");
  assert.equal(f.run("install").clients.length, 2);
  const codex = f.load(".codex/hooks.json");
  f.put(".claude/settings.json", f.load(".claude/settings.json").replace("claude-code; fi", "claude-code extra; fi"));
  assert.equal(f.run("remove").state, "conflict");
  assert.equal(f.load(".codex/hooks.json"), codex);
  assert.ok(existsSync(f.path(script)) && existsSync(f.path(receipt)));
});

test("remote deployment cannot overwrite an existing installation or follow a linked data path", { skip }, t => {
  const f = fixture(t);
  f.mkdir(".config/herdr-app/mods/agents-pro/helper");
  f.put(script, "local");
  assert.equal(f.run("install").state, "local");
  assert.equal(f.load(script), "local");
  symlinkSync(f.path(".local"), f.path(".config/herdr-app/data"));
  assert.equal(f.run("install").state, "conflict");
  assert.ok(!existsSync(f.path(receipt)));
});

test("live review catches changed commands and revoked trust without repairing them", { skip }, t => {
  const f = fixture(t);
  for (const folder of [".codex", ".claude", ".gemini/antigravity-cli"]) f.mkdir(folder);
  assert.deepEqual(f.run("install").changed, []);
  const config = ".codex/config.toml", claude = ".claude/settings.json", agy = ".gemini/config/hooks.json";
  f.put(config, f.load(config).replace("sha256:", "revoked:"));
  f.put(claude, f.load(claude).replace("claude-code; fi", "other; fi"));
  f.put(agy, "{}");
  const before = [config, claude, agy, receipt].map(f.load);
  for (const action of ["review", "sync"]) {
    assert.deepEqual(f.run(action).changed, ["codex", "claude-code", "antigravity"]);
    assert.deepEqual([config, claude, agy, receipt].map(f.load), before);
  }
});

function desktop(auto = false) {
  const files = new Map(), machines = [{ name: null, layout: "ready" }], calls = [], tasks = [];
  if (!auto) files.set("/data/agents-pro/remote-auto", "off");
  const cx = { notify() {}, spawn: fn => tasks.push(fn(cx)), timer: { every() {} } };
  const results = new Map();
  const env = {
    machines: () => machines, appHome: () => "", mkdir: async () => {},
    exists: async path => files.has(path), unlink: async path => files.delete(path),
    readdir: async () => [...files.keys()].map(k => k.split("/").at(-1)),
    readFile: async p => files.get(p) || "", writeFile: async (p, s) => files.set(p, s),
    hc: async () => ({ code: 0, stdout: JSON.stringify({ machines: machines.map(m => ({
      ...m, state: m.layout === "ready" ? "connected" : "offline",
    })) }) }),
    exec: async (_, args, { on }) => {
      const action = args.at(-3);
      calls.push([on, action]);
      if (action === "remove") { results.delete(on); return { code: 0, stdout: JSON.stringify({ state: "removed" }) }; }
      if (action === "install") results.set(on, { state: "managed", clients: ["codex"], pending: true });
      return { code: 0, stdout: JSON.stringify(results.get(on) ?? { state: "ready", clients: ["codex"] }) };
    },
  };
  const source = read("remote.js").replace(/^import .*$/gm, "").replaceAll("export ", "");
  const { RemoteHooks, describe } = Function(...Object.keys(env), source + "\nreturn {RemoteHooks, describe};")(...Object.values(env));
  const monitor = new RemoteHooks(cx);
  const poll = async () => { monitor.poll(cx); await Promise.all(tasks.splice(0)); };
  const pending = () => monitor.list().filter(r => r.attention).map(r => r.name);
  return { monitor, describe, calls, cx, machines, files, poll, results, pending };
}

test("no remote is silent, mixed machines count once, reconnect rechecks without enrolling", async () => {
  const f = desktop();
  await f.poll();
  assert.deepEqual(f.monitor.list(), []);
  assert.deepEqual(f.calls, []);
  f.machines.push({ name: "mini", id: core, layout: "ready" },
    { name: "work", id: "b".repeat(32), layout: "unavailable" },
    { name: "lab", id: "c".repeat(32), layout: "ready" });
  f.results.set("lab", { state: "managed", clients: ["codex"], skipped: ["antigravity"], changed: ["codex"] });
  await f.poll();
  assert.deepEqual(f.pending(), ["mini", "lab"]);
  assert.equal(f.monitor.list()[1].state, "offline");
  assert.deepEqual(f.calls, [["mini", "review"], ["lab", "review"]]);
  f.machines[1].layout = "unavailable";
  await f.poll();
  assert.deepEqual(f.pending(), ["lab"]);
  f.machines[1].layout = "ready";
  f.results.set("mini", { state: "managed", clients: ["codex"] });
  await f.poll();
  assert.equal(f.monitor.list()[0].enabled, true);
  assert.deepEqual(f.pending(), ["lab"]);
  assert.ok(f.calls.every(([, action]) => action === "review"));
  f.machines.splice(1);
  await f.poll();
  assert.deepEqual(f.monitor.list(), []);
});

test("dismissal follows the Core and installation rejects a replacement with the same name", async () => {
  const f = desktop();
  f.machines.push({ name: "mini", id: core, layout: "ready" });
  await f.poll();
  await f.monitor.run("mini", "mute", core, f.cx);
  assert.deepEqual(f.pending(), []);
  f.machines[1].id = "d".repeat(32);
  await f.monitor.run("mini", "install", core, f.cx);
  assert.ok(!f.calls.some(([, action]) => action === "install"));
  f.monitor.due = 0;
  await f.poll();
  assert.deepEqual(f.pending(), ["mini"]);
  await f.monitor.run("mini", "install", f.machines[1].id, f.cx);
  assert.deepEqual(f.pending(), []);
  f.monitor.due = 0;
  await f.poll();
  assert.deepEqual(f.calls.slice(-3), [["mini", "install"], ["mini", "review"], ["mini", "sync"]]);
});

test("inactive and transient states are quiet, setup and configuration issues are actionable", () => {
  const { describe } = desktop();
  for (const state of ["local", "checking", "offline", "ready", "error", "identity", "removed"]) {
    assert.equal(describe({ state }).attention, false);
  }
  for (const state of ["node", "python", "conflict"]) {
    assert.equal(describe({ state }).attention, true);
    assert.equal(describe({ state, muted: true }).attention, false);
  }
});

test("manual opt-in overrides a saved opt-out and respects exclusions", async () => {
  const f = desktop();
  const add = (name, digit) => f.machines.push({ name, id: digit.repeat(32), layout: "ready" });
  const scan = async () => { f.monitor.due = 0; await f.poll(); };
  const installs = () => f.calls.filter(([, op]) => op === "install").map(([name]) => name);
  add("mini", "a");
  add("shared", "b");
  await scan();
  assert.equal(f.monitor.auto, false);
  assert.deepEqual(installs(), []);
  await f.monitor.run("shared", "mute", "b".repeat(32), f.cx);
  await f.monitor.setAuto(true, f.cx);
  await scan();
  assert.deepEqual(installs(), ["mini"]);
  assert.equal(f.monitor.list()[0].text, "Hooks installed");
  assert.deepEqual(f.pending(), []);
  await f.monitor.run("mini", "remove", core, f.cx);
  await f.monitor.run("mini", "unmute", core, f.cx);
  add("build", "c");
  add("empty", "d");
  f.results.set("empty", { state: "ready", clients: [] });
  await scan();
  assert.deepEqual(installs(), ["mini", "build"]);
  f.machines[1].id = "e".repeat(32);
  await scan();
  assert.deepEqual(installs(), ["mini", "build"]);
  assert.deepEqual(f.pending(), ["mini"]);
  await f.monitor.setAuto(false, f.cx);
  add("later", "f");
  await scan();
  assert.deepEqual(installs(), ["mini", "build"]);
  assert.deepEqual(f.pending(), ["mini", "later"]);
});

test("invalid consent and unreadable machine bindings never authorize installation", async () => {
  const f = desktop();
  f.machines.push({ name: "mini", id: core, layout: "ready" });
  f.files.set("/data/agents-pro/remote-auto", "yes");
  await f.poll();
  assert.equal(f.monitor.auto, false);
  await f.monitor.setAuto(true, f.cx);
  f.files.set("/data/agents-pro/remote-cores.json", "{");
  f.monitor.due = 0;
  await f.poll();
  assert.deepEqual(f.pending(), ["mini"]);
  assert.ok(f.calls.every(([, op]) => op === "review"));
});


test("without a saved setting automatic setup starts on the first connection and respects later opt-out", async () => {
  const f = desktop(true);
  f.machines.push({ name: "mini", id: core, layout: "ready" });
  await f.poll();
  assert.equal(f.monitor.auto, true);
  assert.deepEqual(f.calls.map(([, action]) => action), ["review", "install", "review"]);
  assert.deepEqual(f.pending(), []);
  await f.monitor.setAuto(false, f.cx);
  assert.equal(f.files.get("/data/agents-pro/remote-auto"), "off");
  f.machines.push({ name: "later", id: "b".repeat(32), layout: "ready" });
  await f.poll();
  assert.equal(f.monitor.auto, false);
  assert.deepEqual(f.pending(), ["later"]);
  assert.equal(f.calls.filter(([, action]) => action === "install").length, 1);
});
