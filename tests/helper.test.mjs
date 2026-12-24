// Updated: 2026-12-24 09:24
// Version: 2.1
// 2.1: cover interrupted first loads and clock suspension after a failed initialization.
// 1.3: verify click targets and shortcut timing with synthetic app events.
// 1.2: cover lifecycle handoff, late slot release and timeout behavior.
// 1.1: exercise the shipped JXA state transitions with offline clocks, providers and files.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../mods/agents-pro/helper/helper.js", import.meta.url), "utf8");
// JXA cannot import ES modules. Run the same functions without evaluating native bindings.
function section(start, end) {
  const from = source.indexOf(start), to = source.indexOf(end, from + 1);
  assert.ok(from >= 0 && to > from, start);
  return source.slice(from, to);
}
function compile(env, code) {
  return Function(...Object.keys(env), '"use strict";\n' + code)(...Object.values(env));
}
const noop = () => {};
const clock = () => ({ value: 1000000, now() { return this.value; } });

test("partial, missing and invalid config never disable a valid shortcut", () => {
  let text, quits = 0;
  const keys = [];
  const load = compile({
    readText: () => text, dataDir: "", log: noop, ACTIONS: { top: [] }, PROVIDERS: {},
    pending: new Map(), shown: [], setHotkeys: k => keys.push(k), setUsage: noop,
    quit: () => { quits++; throw new Error("exit"); }, writeStatus: noop,
  }, "let cardsOn = false, lastConfig, badConfig = false;\n" +
    section("function loadConfig()", "// MARK: Herdr") + "return loadConfig;");
  text = JSON.stringify({ cards: false, usage: false, hotkeys: { top: "ctrl-alt-o" } });
  load();
  for (text of [null, "", "{}", '{"cards":', '{"cards":false,"usage":false,"hotkeys":3}']) load();
  assert.deepEqual(keys, [{ top: "ctrl-alt-o" }]);
  assert.equal(quits, 0);
  text = JSON.stringify({ cards: false, usage: false, hotkeys: null });
  assert.throws(load, /exit/);
});

test("burst work is bounded, preserves newest state and retries partial files in order", () => {
  const files = new Map(), seen = [];
  const inbox = compile({
    Date: clock(), dataDir: "", MAX_CARDS: 3, cardsOn: true, log: noop, ageOf: () => 0,
    listDir: () => [...files.keys()], readText: p => files.get(p.split("/").pop()),
    remove: p => files.delete(p.split("/").pop()), show: d => seen.push(d.summary),
  }, section("const pending = new Map()", "// MARK: shortcut") + "return drainInbox;");
  const row = (terminal, summary) => JSON.stringify({ action: { args: { terminal } }, summary });
  files.set("00.json", "{");
  for (let n = 1; n <= 40; n++) files.set(String(n).padStart(2, "0") + ".json", row("t1", n));
  inbox();
  assert.deepEqual(seen, []);
  files.set("00.json", row("t1", 0));
  inbox();
  assert.deepEqual(seen, [23]);
  assert.equal(files.size, 17);
  inbox();
  assert.deepEqual(seen, [23, 40]);
  for (let i = 1; i <= 5; i++) files.set(i + ".json", row("t" + i, i));
  inbox(); inbox(); inbox(); inbox();
  assert.deepEqual(seen.slice(2), [3, 4, 5]);
});

function fakeUsage() {
  const Date = clock(), callbacks = [], usage = {}, cancels = [];
  const provider = { found: () => true, creds: done => done({ token: "fixture" }),
    fetch: (_, done) => callbacks.push(done) };
  const env = { Date, usage, PROVIDERS: { codex: provider }, usageAgents: { codex: true },
    USAGE_EVERY: { codex: 60 }, guarded: (_, fn) => fn, log: noop, writeUsage: noop,
    stopCaptures: id => cancels.push(id), reapCaptures: noop, exists: () => false,
    dataDir: "", lastUsage: null };
  const api = compile(env, section("function cancelUsage(", "function writeUsage()") +
    section("function usageTick()", "// MARK: life") + "return {usageTick,cancelUsage};");
  return { ...api, Date, callbacks, usage, cancels, provider };
}

test("timeout cancels the previous task and late or duplicate results cannot overwrite a new one", () => {
  const { usageTick, Date, callbacks, usage, cancels } = fakeUsage();
  usageTick();
  let cancelled = 0;
  usage.codex.request.task = { get cancel() { cancelled++; } };
  Date.value += 120001;
  usageTick();
  assert.equal(cancelled, 1);
  assert.deepEqual(cancels, ["codex"]);
  callbacks[1]({ status: 200, windows: ["fresh"] });
  for (const old of callbacks) old({ status: 200, windows: ["stale"] });
  assert.deepEqual(usage.codex.windows, ["fresh"]);
  assert.equal(usage.codex.busy, false);
});

test("a cancelled login cannot start a provider request", () => {
  const { provider, usageTick, cancelUsage, callbacks } = fakeUsage();
  let finish;
  provider.creds = fn => { finish = fn; };
  usageTick();
  cancelUsage("codex");
  finish({ token: "fixture" });
  assert.equal(callbacks.length, 0);
});

test("a stale exit cannot hide a new owner, and a missing ready signal expires", () => {
  const Date = clock(), closed = [];
  const stale = { entry: { owner: {} } };
  const shown = [{ last: Date.now(), left: 8000, ready: false }];
  const logic = compile({ Date, shown, $: { NSEvent: { mouseLocation: {} } },
    dismiss: card => closed.push(card) }, section("function release(card)", "function dismiss(card)") +
    section("function hoverTick()", "// MARK: folders") + "return {release,hoverTick};");
  logic.release(stale);
  assert.ok(stale.entry.owner);
  Date.value += 8001;
  logic.hoverTick();
  assert.deepEqual(closed, shown);
});

function launcher({ old, shutdown, report = true }) {
  const alerts = readFileSync(new URL("../mods/agents-pro/alerts.js", import.meta.url), "utf8");
  const code = alerts.slice(alerts.indexOf("let checking ="), alerts.indexOf("let queue =")).replace("export ", "");
  const Date = clock(), calls = [];
  let status = old, exiting = false;
  const env = {
    Date, DIR: () => "/local", HELPER: () => "helper.js", SRC: () => "helper", q: x => x,
    supported: () => true, savePrefs: noop, detectUsageAgents: () => [], usageEnabled: () => false,
    prefs: () => ({ cards: true }), mkdir: noop, writeFile: noop, unlink: async () => {},
    readFile: async p => p === "helper.js" ? 'const VERSION = "5.3"' : JSON.stringify(status),
    run: async (cmd, args) => {
      if (cmd === "/bin/sleep") {
        Date.value += 200;
        if (exiting && Date.value >= 1000000 + shutdown) { status = null; exiting = false; }
      } else if (cmd === "/bin/kill" && args[0] === "-0") {
        return { code: status ? 0 : 1 };
      } else if (cmd === "/bin/kill") {
        calls.push("stop");
        exiting = true;
      } else if (cmd === "/bin/sh") {
        assert.ok(!exiting);
        calls.push("start");
        if (report) status = { version: "5.3", pid: 33 };
      }
      return { code: 0 };
    },
  };
  return { apply: compile(env, code + "return apply;"), calls };
}

test("a slow upgrade waits for the lock holder and reuses its replacement", async () => {
  const { apply, calls } = launcher({ old: { pid: 27, version: "4.4" }, shutdown: 12000 });
  assert.equal((await apply()).state, "on");
  assert.equal((await apply()).state, "on");
  assert.deepEqual(calls, ["stop", "start"]);
});

test("a failed startup is reported and an invalid PID is never signalled", async () => {
  const { apply, calls } = launcher({ old: { pid: -1, version: "4.4" }, report: false });
  await assert.rejects(apply, /did not report/);
  assert.deepEqual(calls, ["start"]);
});

test("pending views ignore clicks, the close zone dismisses and the shortcut selects row one", () => {
  const events = [], seen = [], logs = [];
  const $ = () => null;
  $.NSEvent = { addLocalMonitorForEventsMatchingMaskHandler: (_, fn) => events.push(fn) };
  $.NSProcessInfo = { processInfo: { systemUptime: 120 } };
  const card = { ready: false, panel: { windowNumber: 5 }, size: { w: 360 }, action: ["agent.focus", "fixture"] };
  compile({ $, CLOSE_ZONE: 44, shown: [card], guarded: (_, fn) => fn, log: s => logs.push(s),
    hotkeys: { top: { addr: 99 } }, dismiss: c => seen.push(c === card ? "dismiss" : "wrong"),
    goToHerdr: command => seen.push(command),
  }, section("const ACTIONS =", "// name ->") + section("const cardAt =", "// Hover:") +
    section("// Clicks: an app-level", "$.NSWorkspace.sharedWorkspace.notificationCenter"));
  const [click, shortcut] = events;
  const mouse = x => ({ type: "2", window: { isNil: () => false, windowNumber: "5" }, locationInWindow: { x } });
  const pending = mouse(15);
  assert.equal(click(pending), pending);
  card.ready = true;
  click(mouse(354));
  assert.deepEqual(seen, ["dismiss"]);
  click(mouse(15));
  assert.deepEqual(seen, ["dismiss", "dismiss", card.action]);
  shortcut({ subtype: 6, data1: "99", timestamp: 119.925 });
  assert.deepEqual(seen.at(-1), ["agent.select", '{"index":1}']);
  assert.match(logs.at(-1), /estimate=75ms/);
});

function coldCards() {
  const loads = [], logs = [], timers = [];
  const $ = value => value;
  const panel = { orderOut: noop };
  const web = {
    setValueForKey: noop,
    loadHTMLStringBaseURL(page) { loads.push(page); },
  };
  Object.assign($, {
    NSPanel: { alloc: { initWithContentRectStyleMaskBackingDefer: () => panel } },
    NSColor: {}, NSMakeRect: noop,
    NSDate: { dateWithTimeIntervalSinceNow: s => s, distantFuture: Infinity, date: 0 },
    NSTimer: { scheduledTimerWithTimeIntervalRepeatsBlock(_s, _r, fn) {
      const timer = { fn }; timers.push(timer); return timer;
    } },
    WKWebViewConfiguration: { alloc: { init: { userContentController: { addScriptMessageHandlerName: noop } } } },
    WKWebView: { alloc: { initWithFrameConfiguration: () => web } },
  });
  const env = {
    $, MAX_CARDS: 3, DURATION: 8, SHIFT: 0.2, messages: {}, guarded: (_, fn) => fn, log: s => logs.push(s),
    pointerScreen: () => ({}), slot: noop, render: d => ({ html: d.summary, size: { w: 360, h: 54 } }),
  };
  const logic = compile(env, section("const shown = []", "// The screen under") +
    section("let clock = null;", "// Matched by window") + "return { show, shown, pool, dismiss };");
  return { ...logic, web, timers, loads, logs, frame: () => timers[0].fn(),
    send: summary => logic.show({ summary, action: { name: "agent.focus", args: { terminal: "t1" } } }) };
}

test("replace a card before creation and before loading without reviving stale pages", () => {
  const f = coldCards();
  f.send("obsolete");
  assert.equal(f.pool[0].web, null);
  f.send("discarded");
  f.frame();
  assert.equal(f.pool[0].web, f.web);
  assert.deepEqual(f.loads, []);
  f.send("latest");
  f.frame();
  assert.equal(f.pool.length, 1);
  assert.equal(f.loads.length, 1);
  assert.match(f.loads[0], /^latest.*ready-3/);
  assert.equal(f.timers.length, 1);
  assert.equal(f.timers[0].fireDate, Infinity);
});

test("turning cards off during setup releases ownership and stops the shared clock", () => {
  for (const steps of [0, 1]) {
    const f = coldCards();
    f.send("cancel");
    if (steps) f.frame();
    f.dismiss(f.shown[0]);
    f.frame();
    assert.deepEqual(f.loads, []);
    assert.equal(f.pool[0].owner, null);
    assert.equal(f.timers[0].fireDate, Infinity);
    f.send("resume");
    f.frame(); f.frame();
    assert.equal(f.loads.length, 1);
    assert.match(f.loads[0], /^resume/);
    assert.equal(f.timers.length, 1);
  }
});

test("a failed WebView initialization does not loop on every frame", () => {
  const f = coldCards();
  f.send("failed");
  f.web.setValueForKey = () => { throw new Error("fixture"); };
  f.frame(); f.frame();
  assert.equal(f.shown.length, 0);
  assert.equal(f.logs.length, 1);
  assert.match(f.logs[0], /card create/);
  assert.equal(f.timers[0].fireDate, Infinity);
  f.web.setValueForKey = noop;
  f.send("fresh");
  f.frame(); f.frame();
  assert.equal(f.loads.length, 1);
  assert.equal(f.pool.length, 1);
});
