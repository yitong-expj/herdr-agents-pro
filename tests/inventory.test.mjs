// Updated: 2026-12-26 13:29
// Version: 1.2
// 1.2: cover partial read grants without treating denial as a removal.
// 1.1: verify discovery, fast path changes, cache filtering and effective helper settings.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Inventory, installedClients, runningClients } from "../mods/agents-pro/inventory.js";

const menu = (key, installed, command = key) => ({ key, installed, run: [command] });
const active = (key, address) => ({ program: { key }, address });
const read = name => readFileSync(new URL("../mods/agents-pro/" + name + ".js", import.meta.url), "utf8");

test("live local agents override menu lag without bringing remote usage into the list", () => {
  const programs = [menu("kimi", true), menu("grok", false), menu("codex", true), menu("other", true)];
  const list = [active("agy", "t1"), active("claude-code", "t2"), active("grok", "mini/t1")];
  assert.deepEqual(installedClients(programs, list), ["claude", "codex", "antigravity", "kimi"]);
  assert.deepEqual(installedClients(programs, []), ["codex", "kimi"]);
});

test("path transitions bridge stale shell answers in both directions, including an open dialog", async () => {
  const paths = new Set(["/home/.local/bin/codex", "/opt/homebrew/bin/agy"]);
  const programs = [menu("codex", true), menu("antigravity", false, "agy"), menu("kimi", false, "/custom/kimi")];
  const scan = (state, now) => state.scan(() => programs, [], "/home", p => paths.has(p), now);
  const state = new Inventory();
  assert.deepEqual(await scan(state, 0), ["codex"]);
  paths.delete("/home/.local/bin/codex");
  paths.add("/custom/kimi");
  assert.deepEqual(await scan(state, 5000), ["kimi"]);
  const dialog = new Inventory();
  dialog.files = structuredClone(state.files);
  assert.deepEqual(await scan(dialog, 10000), ["kimi"]);
  assert.deepEqual(await scan(state, 70000), ["codex"]);
  programs[0].installed = false;
  programs[2].installed = true;
  assert.deepEqual(await scan(state, 75000), ["kimi"]);
  paths.add("/usr/local/bin/codex");
  assert.deepEqual(await scan(state, 80000), ["codex", "kimi"]);
});

test("failed probes leave the last successful result alone", async () => {
  const state = new Inventory();
  await state.scan(() => [menu("grok", true)], []);
  await assert.rejects(state.scan(() => Promise.reject(new Error("offline")), []));
  assert.deepEqual(state.installed, ["grok"]);
});

test("effective helper flags respect preferences and shutdown after the last removal without saving switches", async () => {
  const code = read("alerts");
  const p = { cards: false, hotkeyOn: false, usage: true, usageAgents: { codex: true, claude: false, grok: true } };
  const original = structuredClone(p);
  let config;
  const env = {
    supported: () => true, DIR: () => "/test", mkdir: async () => {}, loadPrefs: async () => p,
    prefs: () => p, savePrefs: () => assert.fail(), readFile: async () => "",
    writeFile: async (_file, text) => { config = JSON.parse(text); },
    unlink: async () => {}, sourceVersion: async () => "test", checkStatus: async () => ({ version: "test" }),
    usageEnabled: (prefs, installed) => prefs.usage && installed.some(id => prefs.usageAgents[id]),
  };
  const apply = Function(...Object.keys(env), code.slice(code.indexOf("async function apply("), code.indexOf("let queue =")) + "return apply;")(...Object.values(env));
  assert.equal((await apply(["codex", "claude"])).state, "on");
  assert.deepEqual(config.usageAgents, { codex: true, claude: false, grok: false });
  assert.equal((await apply(["claude"])).state, "off");
  assert.equal(config.usage, false);
  assert.equal((await apply(["grok"])).state, "on");
  assert.deepEqual(config.usageAgents, { codex: false, claude: false, grok: true });
  assert.deepEqual(p, original);
});

test("an uninstalled provider cannot contribute cached bars to the collapsed percentage", () => {
  const code = read("usage");
  const summary = Function("agents", "runningClients", "clamp", "usageOpen",
    code.slice(code.indexOf("    if (!this.on) return [];"), code.indexOf("    const check = h_flex()")) + "return {ids, worst};");
  const panel = { on: true, installed: ["codex", "kimi"], enabled: { codex: true, kimi: true, grok: true },
    data: { providers: { codex: { found: true, windows: [{ used: 20 }] }, grok: { found: true, windows: [{ used: 99 }] } } } };
  assert.deepEqual(summary.call(panel, () => [], runningClients, Number, () => false), { ids: ["codex", "kimi"], worst: 20 });
});

test("missing read grants do not erase other clients or impersonate a removal", async () => {
  const state = new Inventory();
  const programs = [menu("claude", true), menu("codex", true), menu("kimi", false)];
  const readable = new Set(["/home/.local/bin/claude", "/home/.local/bin/kimi"]);
  const files = new Set(["/home/.local/bin/claude"]);
  const scan = () => state.scan(() => programs, [], "/home", path => {
    if (!readable.has(path)) throw new TypeError("outside granted read roots");
    return files.has(path);
  });
  assert.deepEqual(await scan(), ["claude", "codex"]);
  readable.delete("/home/.local/bin/claude");
  files.add("/home/.local/bin/kimi");
  assert.deepEqual(await scan(), ["claude", "codex", "kimi"]);
});
