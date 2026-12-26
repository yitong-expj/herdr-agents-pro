// Updated: 2026-12-26 13:59
// Version: 4.2
// 4.2: cover an offline Core retaining stale terminals during a remote stop.
// 4.1: assert owner-only totals, fold counts, and connector depth for real terminals.
// 3.2: exercise the hook executable and its private local fallback.
// 3.1: verify label transport, expiration, reconnects and isolated terminal counts.
// 2.1: cover lazy hc indexing, nested priority, pinned branches and cyclic snapshots.
// 1.4: cover consecutive Codex turns, delayed sampling and orphaned lifecycle records.
// 1.3: exercise Antigravity child IDs and local Codex marker fallback with exact expiry boundaries.
// 1.2: verify mixed trees preserve their real focus targets and connector lines.
// 1.1: exercise both native hook feeds with isolated synthetic event payloads.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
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
  assert.deepEqual(tree.get("t7"), [{ terminal: child, status: "blocked", lines: ["└"] }]);
  assert.deepEqual(tree.get("t8"), []);
  assert.deepEqual(tree.counts("t7"), { running: 1, stopped: 0 });
  assert.deepEqual(tree.counts("t8"), { running: 0, stopped: 1 });
  assert.equal(tree.counts("missing"), null);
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

test("discard orphan starts only for the matching finished local terminal lifetime", async t => {
  const { send, dir, events } = fixture(t);
  for (const address of ["t7", "t8", "t9", "ta"]) send(address, "SubagentStart", "claude-code", address, "Explore");
  const now = Date.now();
  const finished = { ...terminal, state: "finished", finished_ms: now };
  await events.refresh(dir, now, [finished, { ...finished, address: "mini/t8" },
    { ...finished, address: "t9", finished_ms: 5 }, { ...finished, address: "ta", state: "live" }]);
  assert.deepEqual(readdirSync(dir).map(file => file.split(".")[0]).sort(), ["t8", "t9", "ta"]);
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
  assert.equal(root.length, 99);
  assert.equal(root.at(-1).terminal.address, "t99");
  assert.equal(root.at(-1).lines.length, 99);
  assert.equal(tree.get("t75").at(-1).lines.length, 24);
  assert.equal(tree.counts("t0"), null);
  assert.deepEqual(tree.counts("t99"), { running: 1, stopped: 0 });
  assert.equal(tree.counts("t99"), tree.counts("t99"));
  assert.equal(reads, 1);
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

const stamp = 1798211200000;
const key = (id, state, time = stamp, app = "c") =>
  `agents-pro.n.${app}.${id.repeat(24)}.${time}.${state}`;
const owner = (address, labels) => ({ ...terminal, address, labels, argv: ["codex", "--no-daemon"],
  foreground: { argv: ["/bin/codex", "--no-daemon"] } });

test("same-numbered terminals, duplicate sources and reconnects preserve independent native counts", async t => {
  const { dir, send } = fixture(t);
  send("a");
  const file = readdirSync(dir)[0];
  const [, , id, at] = file.split(".");
  const start = `agents-pro.n.c.${id}.${at}.start`;
  const stop = start.replace(".start", ".stop");
  const local = owner("t7", { [start]: "1" });
  const remote = owner("mini/t7", { [stop]: "1", [start]: "1", [key("b","start",+at)]: "1" });
  const writes = [];
  const n = new NativeEvents(async args => writes.push(args));
  const list = new Map([["t7", "working"], ["mini/t7", "working"]]);
  const tree = terms => helperTree(terms, list, n);
  const both = [local, remote];
  assert.equal(await n.refresh(dir, +at, both), true);
  assert.equal(n.events.size, 3);
  assert.deepEqual(tree(both).counts("t7"), { running: 1, stopped: 0 });
  assert.deepEqual(tree(both).counts("mini/t7"), { running: 1, stopped: 1 });
  assert.deepEqual(writes, [["label", "mini/t7", start + "="]]);
  delete remote.labels[start];
  assert.equal(await n.refresh(dir, +at, both), false);
  await n.refresh(dir, +at + 1, [local]);
  assert.equal(n.events.size, 1);
  await n.refresh(dir, +at + 20000, both);
  assert.deepEqual(tree(both).counts("mini/t7"), { running: 1, stopped: 0 });
  assert.deepEqual(writes.at(-1), ["label", "mini/t7", stop + "="]);
  await n.refresh(dir, +at + 7200000, both);
  assert.equal(n.events.size, 0);
  assert.equal(tree(both).counts("mini/t7"), null);
});

test("ignore shared Codex, unknown labels, wrong providers and older terminal lifetimes", async t => {
  const { dir } = fixture(t);
  const good = key("a", "start");
  const labels = { [good]: "1", [key("e","start")]: "0", [key("b","start",stamp,"a")]: "1",
    [key("f","start",stamp+6000)]: "1", "agents-pro.n.invalid": "1", "herdr.pinned": "1" };
  const shared = { ...owner("t1", labels), argv: ["codex"] };
  const replaced = { ...owner("mini/t2", labels), created_ms: stamp + 1 };
  const native = new NativeEvents();
  const claude = { ...owner("mini/t3", labels), report: { app: "claude" } };
  const valid = owner("t4", labels);
  const terms = [shared, replaced, claude, valid];
  await native.refresh(dir, stamp, terms);
  assert.deepEqual(terms.map(t => native.forTerminal(t).length), [0, 0, 1, 1]);
  assert.equal(native.forTerminal(claude)[0].app, "claude-code");
  assert.equal(native.forTerminal(valid)[0].app, "codex");
});

test("stale cleanup cannot delete a resumed child or remove unrelated labels", async t => {
  const { dir } = fixture(t);
  const expired = key("a","stop");
  const resumed = key("a","start",stamp + 1);
  const remote = owner("mini/t9", { [expired]: "1", [resumed]: "1", "herdr.pinned": "1" });
  const attempts = [];
  const n = new NativeEvents(async args => { attempts.push(args); throw new Error("offline"); });
  await n.refresh(dir, stamp + 2, [remote]);
  await n.refresh(dir, stamp + 3, [remote]);
  assert.deepEqual(attempts, Array(2).fill(["label", "mini/t9", expired + "="]));
  assert.equal(n.forTerminal(remote)[0].ended, false);
});

test("the hook publishes minimal arguments to the local Core and falls back on failure",
  { skip: process.platform === "win32" }, t => {
    const home = mkdtempSync(join(tmpdir(), "herdr label-"));
    t.after(() => rmSync(home, { recursive: true, force: true }));
    const app = join(home, "app");
    const bin = join(home, ".local/bin");
    mkdirSync(bin, { recursive: true });
    const output = join(home, "label");
    writeFileSync(join(bin, "hc"), '#!/bin/sh\nprintf "%s\\n" "$@" > "$HOME/label"\nexit "$RESULT"\n', { mode: 0o700 });
    function send(result, event) {
      const run = spawnSync(process.execPath, [script, "codex"], {
        env: { HOME: home, HERDR_APP_HOME: app, HC_TERMINAL_SOCKET: "fixture", HC_TERMINAL_ID: "t7", RESULT: result },
        input: JSON.stringify({ agent_id: "private-child", agent_type: "private-role",
          hook_event_name: event, last_assistant_message: "private text" }),
      });
      assert.equal(run.status, 0);
      assert.equal(run.stdout.length + run.stderr.length, 0);
      return readFileSync(output, "utf8").trim().split("\n");
    }
    const args = send("0", "SubagentStart");
    assert.deepEqual(args.slice(0, 2), ["label", "t7"]);
    assert.equal(args.length, 3);
    assert.match(args[2], /^agents-pro\.n\.c\.[a-f0-9]{24}\.\d{13}\.start=1$/);
    assert.deepEqual(readdirSync(home).sort(), [".local", "label"]);
    const stop = send("1", "SubagentStop");
    assert.match(stop[2], /\.stop=1$/);
    const files = readdirSync(join(app, "data/agents-pro/native"));
    assert.equal(files.length, 1);
    assert.equal(files[0], "t7.codex." + stop[2].slice("agents-pro.n.c.".length, -2) + ".json");
  });

test("cached offline terminals contribute no counts and recover a stop after reconnect", async t => {
  const { dir } = fixture(t);
  const local = owner("t7", { [key("a", "start")]: "1" });
  const remote = { ...owner("mini/t7", { [key("b", "start", stamp, "g")]: "1" }), report: { app: "agy" } };
  const writes = [];
  const n = new NativeEvents(async args => writes.push(args));
  const scan = (time, ready) => n.refresh(dir, stamp + time, [local, remote], new Set(ready ? ["mini"] : []));
  await scan(0, true);
  assert.equal(n.forTerminal(remote).length, 1);
  await scan(1000, false);
  assert.equal(n.forTerminal(local).length, 1);
  assert.equal(n.forTerminal(remote).length, 0);
  assert.deepEqual(writes, []);
  remote.labels[key("b", "stop", stamp + 2000, "g")] = "1";
  await scan(3000, true);
  assert.equal(n.forTerminal(remote)[0].ended, true);
  await scan(22000, true);
  assert.equal(n.forTerminal(remote).length, 0);
});
