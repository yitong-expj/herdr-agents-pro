// Updated: 2026-12-24 08:50
// Version: 2.1
// 2.1: cover lazy hc indexing, nested priority, pinned branches and cyclic snapshots.
// 1.4: cover consecutive Codex turns, delayed sampling and orphaned lifecycle records.
// 1.3: exercise Antigravity child IDs and local Codex marker fallback with exact expiry boundaries.
// 1.2: verify mixed trees preserve their real focus targets and connector lines.
// 1.1: exercise both native hook feeds with isolated synthetic event payloads.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { NativeEvents, helperTree } from "../mods/agents-pro/native.js";

const script = fileURLToPath(new URL("../mods/agents-pro/helper/native-event.mjs", import.meta.url));
const terminal = { address: "t7", state: "live", report: { app: "codex" }, created_ms: 1 };

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), "herdr-native-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const dir = join(home, "data", "agents-pro", "native");
  function send(id, type = "SubagentStart", app = "codex", address = "t7", role = "explorer", input) {
    const result = spawnSync(process.execPath, [script, app], {
      env: { HC_TERMINAL_ID: address, HERDR_APP_HOME: home },
      input: JSON.stringify(input ?? { agent_id: id, agent_type: role, hook_event_name: type,
        last_assistant_message: "private", transcript_path: "/secret", session_id: "sensitive" })
    });
    assert.equal(result.status, 0);
    assert.equal(result.stdout.length + result.stderr.length, 0);
  }
  return { dir, send, events: new NativeEvents() };
}

test("scope native roles to live matching terminals and never persist hook text", async t => {
  const { send, events, dir } = fixture(t);
  send("secret-child");
  send("second-child");
  send("secret-child", "SubagentStart", "claude-code", "t8", "Plan");
  send("third", "SubagentStart", "codex", "../t7");
  send("fourth", "Stop");
  assert.equal(await events.refresh(dir), true);
  assert.equal(await events.refresh(dir), false);
  assert.equal(events.forTerminal(terminal).length, 2);
  assert.equal(events.forTerminal({ ...terminal, address: "mini/t7" }).length, 0);
  assert.equal(events.forTerminal({ ...terminal, created_ms: Date.now() + 1 }).length, 0);
  assert.equal(events.forTerminal({ ...terminal, state: "finished" }).length, 0);
  assert.equal(events.forTerminal({ ...terminal, address: "t8" }).length, 0);
  assert.equal(events.forTerminal({ ...terminal, address: "t8", report: { app: "claude-code" } })[0].role, "Plan");
  assert.equal(readdirSync(dir).length, 3);
  for (const file of readdirSync(dir)) {
    assert.doesNotMatch(file, /secret|sensitive/);
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(dir, file)))), ["role"]);
  }
});

test("stop, resume, duplicate roles, expiry and unrelated files", async t => {
  const { send, events, dir } = fixture(t);
  assert.equal(await events.refresh(dir), false);
  send("a");
  send("b");
  send("a", "SubagentStop");
  writeFileSync(join(dir, "other.json"), "{}");
  await events.refresh(dir);
  assert.deepEqual(events.forTerminal(terminal).map(e => e.ended), [false, true]);
  send("a");
  send("b", "SubagentStop");
  await events.refresh(dir, Date.now() + 20001);
  assert.equal(events.forTerminal(terminal).length, 1);
  assert.equal(events.forTerminal(terminal)[0].ended, false);
  assert.equal(await events.refresh(dir, Date.now() + 7200001), true);
  assert.deepEqual(readdirSync(dir), ["other.json"]);
});

test("combine hc and native descendants without turning the parent into its own child", async t => {
  const { send, events, dir } = fixture(t);
  send("a");
  send("b", "SubagentStop", "claude-code", "t8", "Plan");
  await events.refresh(dir);
  const child = { ...terminal, address: "t8", parent: "t7", report: { app: "claude-code" }, status: "working" };
  const listed = new Map([["t7", "done"], ["t8", "blocked"]]);
  const tree = helperTree([terminal, child], listed, events);
  assert.deepEqual(tree.get("t7").map(k => [k.terminal.address, k.native?.role, k.status, k.lines.join("")]), [
    ["t8", undefined, "blocked", "├"], ["t8", "Plan", "idle", "│└"], ["t7", "explorer", "working", "└"]
  ]);
  assert.equal(tree.get("t8")[0].terminal, child);
  assert.deepEqual(helperTree([terminal], listed, new NativeEvents()).get("t7"), []);
});

test("Antigravity uses only child sessions, with a private ID and the correct owner", async t => {
  const { send, dir, events } = fixture(t);
  const emit = (conversationId, rootConversationId, hookEventName) =>
    send(null, null, "antigravity", "t7", null, { conversationId, rootConversationId, hookEventName,
      lastUserInput: "private prompt", transcriptPath: "/private", agent_type: "sensitive" });
  emit("root", "root", "SessionStart");
  emit("root", "root", "Stop");
  emit("child", undefined, "SessionStart");
  emit("child", "root", "PreInvocation");
  assert.equal(await events.refresh(dir), false);
  const owner = { ...terminal, report: { app: "antigravity" } };
  emit("child", "root", "SessionStart");
  await events.refresh(dir);
  assert.equal(events.forTerminal(terminal).length, 0);
  assert.equal(events.forTerminal(owner)[0].ended, false);
  assert.equal(events.forTerminal({ ...owner, report: { app: "agy" } }).length, 1);
  emit("child", "root", "Stop");
  await events.refresh(dir);
  const [stop] = events.forTerminal(owner);
  assert.equal(stop.ended, true);
  assert.equal(readdirSync(dir).length, 1);
  assert.doesNotMatch(stop.file, /root|child/);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, stop.file))), { role: "Subagent" });
  await events.refresh(dir, stop.at + 19999);
  assert.equal(events.forTerminal(owner).length, 1);
  await events.refresh(dir, stop.at + 20000);
  assert.equal(events.forTerminal(owner).length, 0);
  emit("child2", "root", "SessionStart");
  await events.refresh(dir);
  await events.refresh(dir, events.forTerminal(owner)[0].at + 7200000);
  assert.equal(events.forTerminal(owner).length, 0);
});

function screenFixture() {
  const owner = { ...terminal, turn: 0, rows: 40, report: { app: "codex", state: "working" } };
  const events = new NativeEvents();
  const pane = { terminal: "t7" };
  const step = (now, lines, hooks = []) => {
    const screen = ["› test", ...lines, "› Ask Codex to do anything", "", "  GPT-6 · Context 2% used", ""];
    const read = (_, from, count) => {
      assert.ok(count <= 24);
      return { total: 40, rows: [...Array(40 - screen.length).fill(""), ...screen].slice(from, from + count)
        .map(text => ({ cells: [{ text }], wrapped: false })) };
    };
    events.codex.sample([owner], [pane], read, hooks, now);
    return events.forTerminal(owner);
  };
  return { owner, pane, step, events };
}

const started = '• Started `/root/verify_expiry`';
const completed = '• Completed `/root/verify_expiry`';
const working = "• Working (10s • esc to interrupt)";

test("a previous turn's check never masks the next Codex screen task", () => {
  const { owner, step, events } = screenFixture();
  owner.status_ms = 5000;
  const previous = { app: "codex", address: "t7", at: 4900, ended: true, role: "old" };
  events.events.set("old", previous);
  const rows = [started, working];
  assert.deepEqual(step(6000, rows, [previous]).map(r => r.role), ["old", "verify_expiry"]);
  events.events.clear();
  assert.deepEqual(step(26000, rows).map(r => r.role), ["verify_expiry"]);
  const current = { ...previous, at: 26500, role: "new" };
  events.events.set("new", current);
  assert.deepEqual(step(27000, rows, [current]).map(r => r.role), ["new"]);
});

test("a current Codex hook still owns the turn after a late first sample and expiry", () => {
  const { owner, step, events } = screenFixture();
  owner.status_ms = 5000;
  const stop = { app: "codex", address: "t7", at: 5500, ended: true, role: "explorer" };
  events.events.set("stop", stop);
  assert.deepEqual(step(12000, [started, working], [stop]).map(r => r.role), ["explorer"]);
  events.events.clear();
  assert.deepEqual(step(26000, [started, working]), []);
});

test("discard orphan starts only for the matching finished local terminal lifetime", async t => {
  const { send, dir, events } = fixture(t);
  for (const address of ["t7", "t8", "t9", "ta"]) send(address, "SubagentStart", "claude-code", address, "Explore");
  const now = Date.now();
  const finished = { ...terminal, state: "finished", finished_ms: now };
  await events.refresh(dir, now, [finished, { ...finished, address: "mini/t8" },
    { ...finished, address: "t9", finished_ms: 5 }, { ...finished, address: "ta", state: "live" }]);
  assert.deepEqual(readdirSync(dir).map(file => file.split(".")[0]).sort(), ["t8", "t9", "ta"]);
});

test("Codex marker fallback follows an observed task and expires without resurrecting it", () => {
  const { owner, step } = screenFixture();
  assert.equal(step(5000, [started, working])[0].role, "verify_expiry");
  assert.equal(step(5500, [started, working]).length, 1);
  owner.report.state = "done";
  owner.turn++;
  assert.equal(step(6000, [started, completed])[0].ended, true);
  assert.equal(step(25999, [started, completed]).length, 1);
  assert.equal(step(26000, [started, completed]).length, 0);
  owner.report.state = "working";
  assert.equal(step(27000, [started, completed]).length, 0);
});

test("Codex screen fallback respects provider, scroll, user prompts, remote sessions and hook precedence", () => {
  const { owner, pane, step } = screenFixture();
  const rows = [started, working];
  assert.equal(step(1000, [started, "› another task", working]).length, 0);
  assert.equal(step(2000, ["  " + started, working]).length, 0);
  pane.scroll = { from_bottom: 8 };
  assert.equal(step(3000, rows).length, 0);
  pane.scroll.from_bottom = 0;
  owner.address = pane.terminal = "mini/t7";
  assert.equal(step(4000, rows).length, 0);
  owner.address = pane.terminal = "t7";
  assert.equal(step(5000, rows).length, 1);
  assert.equal(step(5500, rows, [{ app: "codex", address: "t7", at: 5500 }]).length, 0);
  assert.equal(step(26500, rows).length, 0);
});

test("build only requested trees, preserve pinned depth and ignore native leaves for priority", () => {
  const chain = Array.from({ length: 100 }, (_, i) => ({
    ...terminal, address: "t" + i, parent: i ? "t" + (i - 1) : null, status: "idle",
  }));
  const listed = new Map(chain.map(t => [t.address, t.status]));
  const native = new NativeEvents();
  let reads = 0;
  const original = native.forTerminal.bind(native);
  native.forTerminal = (...args) => { reads++; return original(...args); };
  native.events.set("a", { address: "t99", app: "codex", role: "review", at: 100, ended: false });
  listed.set("t75", "done");
  const tree = helperTree(chain, listed, native);
  assert.equal(tree.nested.size, 99);
  assert.equal(tree.priority(chain[0]), "idle");
  assert.equal(tree.priority({ address: "t75", status: "done" }), "done");
  assert.equal(reads, 0);
  const root = tree.get("t0");
  assert.equal(root.length, 100);
  assert.equal(root.at(-1).native.role, "review");
  assert.equal(root.at(-1).lines.length, 100);
  assert.equal(tree.get("t75").at(-1).lines.length, 25);
  assert.equal(reads, 100);
  listed.set("t99", "blocked");
  const waiting = helperTree(chain, listed, native);
  assert.equal(waiting.priority(chain[0]), "blocked");
  assert.equal(waiting.priority({ address: "t75", status: "done" }), "blocked");
});

test("skip cyclic parent edges and propagate unlisted errors through intermediate terminals", () => {
  const listed = new Map([["t1", "working"], ["t2", "done"]]);
  const [one, two, three] = ["t1", "t2", "t3"].map(address => ({ ...terminal, address }));
  const tree = helperTree([{ ...one, parent: "t2" }, { ...two, parent: "t1" },
    { ...three, parent: "t2", status: "error" }], listed, new NativeEvents());
  assert.equal(tree.nested.has("t1"), false);
  assert.equal(tree.priority({ address: "t1", status: "working" }), "blocked");
  assert.deepEqual(tree.get("t1").map(k => k.terminal.address), ["t2", "t3"]);
});
