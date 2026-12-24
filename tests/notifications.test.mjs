// Updated: 2026-12-24 09:13
// Version: 1.2
// 1.2: verify acknowledgement, timeout, cleanup, probe isolation and expiry.
// 1.1: exercise independent watchers, staggered inbox delivery and the main-loop receipt.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = name => readFileSync(new URL("../mods/agents-pro/" + name, import.meta.url), "utf8");
const alerts = source("alerts.js");
const helper = source("helper/helper.js");
function compile(env, code) {
  return Function(...Object.keys(env), '"use strict";\n' + code)(...Object.values(env));
}

function fixture() {
  const files = new Map(), shown = [], sent = [];
  const agent = { address: "t7", status: "working", since: 100 };
  let seen = "{}", reads = 0, now = 10000;
  const Date = { now: () => now };
  const env = {
    Date, agents: () => [{ ...agent }], window: () => ({}), DIR: () => "",
    loadPrefs: async () => { reads++; return { cards: true }; },
    readFile: async () => seen, writeFile: async (_, text) => { seen = text; },
    cardFor: a => ({ state: a.status === "done" ? "done" : "wait", action: { args: { terminal: a.address } } }),
    sendCard: async card => sent.push(card),
  };
  const watcher = () => compile(env, alerts.slice(alerts.indexOf("async function claimed()"))
    .replace("export class", "class") + "\nreturn new Watcher();");
  const drain = compile({
    Date, dataDir: "", MAX_CARDS: 3, cardsOn: true, log: () => {}, ageOf: () => 0,
    listDir: () => [...files.keys()], readText: p => files.get(p.split("/").pop()),
    remove: p => files.delete(p.split("/").pop()), show: d => shown.push(d),
  }, helper.slice(helper.indexOf("const pending = new Map()"), helper.indexOf("// MARK: shortcut")) +
    "return drainInbox;");
  function deliver(card) {
    now += 250;
    files.set(now + ".json", JSON.stringify(card));
    drain();
  }
  return { agent, watcher, sent, shown, deliver, reads: () => reads, files, drain };
}

test("four windows can race on seen.json but the helper only presents one card across drains", async () => {
  const f = fixture(), watchers = Array.from({ length: 4 }, f.watcher);
  const poll = () => Promise.all(watchers.map(w => w.check()));
  await poll();
  f.agent.status = "done";
  f.agent.since++;
  await poll();
  assert.equal(f.sent.length, 4);
  f.sent.forEach(f.deliver);
  assert.equal(f.shown.length, 1);
  const first = f.sent[0];
  f.deliver({ ...first, since: first.since + 1 });
  f.deliver(first);
  f.deliver({ ...first, state: "wait" });
  f.deliver({ ...first, action: { args: { terminal: "remote/t7" } } });
  assert.equal(f.shown.length, 4);
});

test("steady polls skip preference reads and a new turn survives a stale done claim", async () => {
  const f = fixture(), watcher = f.watcher();
  await watcher.check();
  for (let i = 0; i < 60; i++) await watcher.check();
  assert.equal(f.reads(), 0);
  f.agent.status = "done";
  await watcher.check();
  const second = f.watcher();
  f.agent.status = "working";
  await second.check();
  f.agent.status = "done";
  f.agent.since++;
  await second.check();
  assert.equal(f.sent.length, 2);
});

test("untimestamped legacy and test cards are never suppressed across drains", () => {
  const f = fixture();
  for (const since of [null, null, undefined, undefined, 0, 0])
    f.deliver({ since, state: "done", action: { args: { terminal: "t7" } } });
  assert.equal(f.shown.length, 6);
});

test("a stalled main loop keeps the original toast and an acknowledgement never creates a card", async () => {
  for (const responsive of [true, false]) {
    const f = fixture();
    const name = p => p.split("/").pop();
    const probe = compile({
      DIR: () => "", writeFile: async (path, data) => f.files.set(name(path), data),
      exists: async path => f.files.has(name(path)), unlink: async path => f.files.delete(name(path)),
    }, alerts.slice(alerts.indexOf("export async function cardsResponding"), alerts.indexOf("async function claimed()"))
      .replace("export ", "") + "return cardsResponding;");
    let elapsed = 0;
    f.files.set(".unknown", "");
    const result = await probe({ sleep: async ms => { elapsed += ms; if (responsive) f.drain(); } });
    assert.equal(result, responsive);
    assert.equal(elapsed, responsive ? 200 : 600);
    assert.deepEqual([...f.files.keys()], [".unknown"]);
    assert.equal(f.shown.length, 0);
  }
});

test("the helper bounds event history and releases old event identities", () => {
  const f = fixture(), event = { since: 1, state: "done", action: { args: { terminal: "t7" } } };
  f.deliver(event);
  for (let i = 0; i < 120; i++) f.deliver({ state: "wait" });
  f.deliver(event);
  assert.equal(f.shown.length, 122);
  const size = compile({}, helper.slice(helper.indexOf("const pending = new Map()"), helper.indexOf("function drainInbox")) +
    "for (let i = 1; i <= 500; i++) duplicateCard({since:i, action:{args:{terminal:'t7'}}}, 1); return recent.size;");
  assert.equal(size, 256);
});
