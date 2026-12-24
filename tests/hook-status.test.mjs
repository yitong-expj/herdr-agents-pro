// Updated: 2026-12-23 18:53
// Version: 1.1
// 1.1: cover local Codex trust changes without touching user hook settings.
import { test } from "node:test";
import assert from "node:assert/strict";
import { hookStatus } from "../mods/agents-pro/hook-status.js";

const home = "/Users/example";
const app = home + "/.config/herdr-app";
const command = 'node "$HOME/.config/herdr-app/mods/agents-pro/helper/native-event.mjs" codex';
const own = { type: "command", command, timeout: 5 };
const other = { type: "command", command: "node /unrelated/native-event.mjs codex" };
const hooks = {
  SubagentStart: [{ hooks: [other] }, { hooks: [own] }],
  SubagentStop: [{ hooks: [other, own] }],
};
const inspect = (config, toml = "") => hookStatus(config, toml, home, app);
const states = report => report?.checks.map(c => c.status);
const initial = inspect(hooks);
const trusted = initial.checks.map(({hash}, i) =>
  '[hooks.state."' + home + '/.codex/hooks.json:subagent_' + (i ? 'stop:0:1' : 'start:1:0') +
  '"]\nenabled = true\ntrusted_hash = "' + hash + '"\n').join("");

test("approval is specific to both event keys and disappears only when complete", () => {
  assert.deepEqual(states(initial), ["review", "review"]);
  assert.deepEqual(states(inspect(hooks, trusted.replace('stop:0:1', 'stop:0:0'))), ["trusted", "review"]);
  assert.equal(inspect(hooks, trusted), null);
  assert.equal(inspect(hooks, trusted.replaceAll("\n","\r\n")), null);
  assert.notEqual(initial.checks[0].hash, initial.checks[1].hash);
});

test("ignore unrelated integrations and distinguish absent and changed commands", () => {
  assert.deepEqual(states(inspect({})), ["missing", "missing"]);
  const stop = h => ({ ...hooks, SubagentStop: [{hooks:[other, h]}] });
  assert.deepEqual(states(inspect(stop({ ...own, command: command.replace("codex", "claude-code") }), trusted)), ["trusted", "missing"]);
  const changed = inspect(stop({ ...own, timeout: 6 }), trusted);
  assert.deepEqual(states(changed), ["trusted", "changed"]);
  assert.notEqual(changed.key, initial.key);
  assert.equal(inspect(stop({timeout:5, command, type:"command", async:false}), trusted), null);
});

test("disabled hooks need attention even if previously trusted", () => {
  assert.deepEqual(states(inspect(hooks, trusted.replace("enabled = true","enabled = false"))), ["disabled", "trusted"]);
  assert.deepEqual(states(inspect(hooks, trusted + "[features]\nhooks = false # off")), ["disabled", "disabled"]);
  assert.equal(inspect(hooks, trusted + "[unrelated]\nhooks=false"), null);
});
