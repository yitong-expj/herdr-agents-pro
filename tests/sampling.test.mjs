// Updated: 2026-12-24 09:13
// Version: 1.1
// 1.1: compare isolated and shared reads, including turn boundaries and input privacy.
import assert from "node:assert/strict";
import test from "node:test";
import { CodexReplies } from "../mods/agents-pro/codex-replies.js";
import { CodexChildren } from "../mods/agents-pro/codex-children.js";
import { FooterCache } from "../mods/agents-pro/codex-status.js";

function fixture(share = true) {
  const agent = { address: "t1", status: "working", app: "codex", pane: "p1" };
  const t = { address: "t1", created_ms: 1, turn: 0, state: "live", report: { app: "codex", state: "working" },
    rows: 80, cols: 120 };
  const pane = { pane: "p1", terminal: "t1" };
  const lines = ["› private question", '• Started `/root/check`', "• Working (2s)", "› Ask", "", "  Context 1% used", ""];
  const stats = { calls: 0, rows: 0 };
  const read = (_, from, count) => {
    stats.calls++;
    stats.rows += count;
    return { total: 100, rows: Array.from({ length: count }, (_, i) => ({
      wrapped: false, cells: [{ text: lines[from + i - 100 + lines.length] ?? "" }],
    })) };
  };
  const tasks = new CodexChildren();
  const replies = new CodexReplies(read, share ? (...args) => tasks.remember(...args) : undefined);
  const footers = new FooterCache(read);
  const capture = now => replies.capture([agent], [t], [pane], now, true);
  const sample = (now, hooks = []) => {
    tasks.sample([t], [pane], read, hooks, now);
    return tasks.forTerminal(t).map(r => r.role);
  };
  return { agent, t, pane, capture, sample, footers, stats, lines, tasks };
}

test("one minute of overlapping visible Codex reads reuses parsed tasks only", () => {
  for (const share of [false, true]) {
    const f = fixture(share);
    f.footers.reader()("t1");
    f.stats.calls = f.stats.rows = 0;
    for (let ms = 200; ms <= 60000; ms += 200) {
      if (ms % 800 === 400) f.capture(ms);
      if (ms % 1000 === 0) assert.deepEqual(f.sample(ms), ["check"]);
      if (ms % 3000 === 0) f.footers.refresh();
    }
    assert.deepEqual(f.stats, share ? { calls: 190, rows: 1820 } : { calls: 310, rows: 3260 });
  }
});

test("a marker sample contains no transcript and expires after a single poll", () => {
  const f = fixture();
  f.capture(100);
  assert.doesNotMatch(JSON.stringify([...f.tasks.samples]), /private|question|Context/);
  assert.deepEqual(f.sample(899), ["check"]);
  assert.equal(f.stats.calls, 2);
  assert.equal(f.tasks.samples.size, 0);
  f.sample(899);
  assert.equal(f.stats.calls, 4);
});

test("switches, resizing, selections, history and expiry invalidate observations", () => {
  for (const mutate of [
    f => f.t.turn++, f => f.t.created_ms++, f => f.t.cols++, f => f.t.rows++,
    f => f.pane.pane = "p2", f => f.t.selection = {}, f => f.pane.scroll = { from_bottom: 1 },
    f => f.t.report.state = "done", f => f.t.address = "remote/t1",
    f => f.time = 900, f => f.time = 99,
  ]) {
    const f = fixture();
    f.capture(100);
    f.lines[1] = "";
    mutate(f);
    assert.deepEqual(f.sample(f.time ?? 200), [], String(mutate));
  }
});

test("current-turn hooks supersede parsed markers and the 64-row follow-up stays limited to 24 task rows", () => {
  const f = fixture();
  f.capture(100);
  assert.deepEqual(f.sample(200, [{ address: "t1", app: "codex", at: 150 }]), []);
  f.capture(900);
  assert.equal(f.tasks.samples.size, 0);
  assert.deepEqual(f.sample(1000), []);
  const g = fixture();
  g.lines.splice(3, 0, ...Array(30).fill("  details"));
  g.tasks.remember(g.t, g.pane, g.lines, 100);
  assert.deepEqual(g.sample(101), []);
});
