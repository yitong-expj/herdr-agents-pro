// Updated: 2026-12-18 23:54
// Version: 1.6
// 1.6: cover real compaction and footer layouts, including a pinned prompt gutter.
// 1.5: reproduce a burst larger than the initial sampling window.
// 1.4: verify prompt clipping and bounded streaming across multiple frames.
// 1.3: cover the extra footer row and ambiguous input.
// 1.2: pass the screen mutation and use the same tab identity throughout the fixture.
// 1.1: exercise Codex reply extraction, turn identity, privacy and title precedence.
import assert from "node:assert/strict";
import test from "node:test";
import { CodexReplies, replyPreview } from "../mods/agents-pro/codex-replies.js";
import { titleResolver } from "../mods/agents-pro/titles.js";

const agent = { address: "t2", pane: "p2", tab: "x", app: "codex", status: "done", title: "会话标题" };
const pane = { pane: "p2", terminal: "t2" };
const terminal = { address: "t2", created_ms: 100, turn: 7, state: "live", rows: 70,
  report: { app: "codex", state: "done" } };
const working = { ...agent, status: "working" };
const before = { ...terminal, turn: 6, report: { app: "codex", state: "working" } };
const sample = (text = "已修复排序。测试通过。") => [
  "› 修改排序", "", "▸ Worked for 1m 2s • 10:00 PM", "", "• " + text, "  详情", "",
  "› Edit something", "", "  GPT-6 high · Context 0% used", "",
];
const preview = text => replyPreview(sample(text), agent, pane);
const screen = lines => Array.from({ length: 64 }, (_, i) => ({
  cells: Array.from(lines[i - 64 + lines.length] ?? "", text => ({ text })), wrapped: false,
}));
function fixture(transform = v => v) {
  const calls = [];
  const replies = new CodexReplies((address, from, count) => {
    calls.push([address, from, count]);
    const lines = address.startsWith("mini/") ? sample("远程已完成。") : sample();
    return count === 0 ? { total: 171 } : transform({ total: 171, rows: screen(lines) });
  });
  const start = () => replies.observe([working], [before], 0);
  const finish = () => replies.observe([agent], [terminal], 500);
  const capture = (time = 900) => replies.capture([agent], [terminal], [pane], time);
  return { replies, calls, start, finish, capture };
}

test("take the first useful sentence and limit it to 64 code points", () => {
  assert.equal(preview("好的，**排序已修复**。继续检查。"), "排序已修复。");
  assert.equal(preview("Version 1.2 works! Next step."), "Version 1.2 works!");
  assert.equal(preview("布局" + "😀".repeat(80)), "布局" + "😀".repeat(61) + "…");
  assert.equal(preview("已完成"), "");
});

test("reject tools, shell fragments, secrets, paths and formatting controls", () => {
  for (const text of ["Ran npm test", "Explored files", "Updated Plan", "Error creating", "$ npm test",
    "/tmp/out", "api_key: xyz", "访问令牌 token=123", "密码：abc", "Bearer abc", "内容\u202e伪造",
    "结果 https://example.org", "-----BEGIN PRIVATE KEY-----", "SECRET=abc"]) assert.equal(preview(text), "", text);
});

test("require the latest complete group, composer and footer, never pick an older reply", () => {
  const lines = sample();
  const body = lines.slice(0, -4), tail = lines.slice(-4);
  for (const bad of [lines.slice(3), lines.slice(0, -3), lines.filter(l => !l.startsWith("▸")),
    lines.map(l => l.replace("▸", "▾")), lines.map(l => l.replace("Context", "Weekly")),
    ...["› 继续", "• Running tests", "■ Interrupted", "  ↓ Bottom", "  New activity"].map(l => [...body, l, ...tail])]) {
    assert.equal(replyPreview(bad, agent, pane), "");
  }
  assert.equal(replyPreview([...body, ...sample("新结果。")], agent, pane), "新结果。");
});

test("accept a work marker at the screen edge without a submitted prompt", () => {
  for (const cut of [1, 2]) assert.equal(replyPreview(sample().slice(cut), agent, pane), "已修复排序。");
  for (const line of ["  earlier output", "• Ran test", "■ Interrupted"]) {
    assert.equal(replyPreview([line, ...sample().slice(2)], agent, pane), "");
  }
});

test("only skip a known compaction notice between the work group and the answer", () => {
  const withNotice = notice => [...sample().slice(0, 4), notice, "", ...sample().slice(4)];
  assert.equal(replyPreview(withNotice("• Context compacted · abc"), agent, pane), "已修复排序。");
  assert.equal(replyPreview(withNotice("• Another message"), agent, pane), "");
  assert.equal(preview("Context compacted"), "");
  const narrow = [...sample().slice(0, -2), "  GPT-6 high · project", "  branch · Context 30% used", ""];
  assert.equal(replyPreview(narrow, agent, pane), "已修复排序。");
  narrow[narrow.length - 3] = "  someone else's text";
  assert.equal(replyPreview(narrow, agent, pane), "");
});

const tail = sample().slice(-4);
const bodyLines = (first, n) => Array.from({ length: n }, (_, i) => "  排序验证记录 " + (first + i));
const streaming = (text = "排序已通过验证。两个列表一致。") =>
  ["› 排序", "• " + text, ...bodyLines(1, 12), ...tail];
const clipped = ["› 排序", ...bodyLines(5, 59), ...tail];

function streamFixture() {
  let lines;
  const calls = [];
  const replies = new CodexReplies((address, from, count) => {
    calls.push([from, count]);
    return { total: 150, rows: count ? screen(lines).slice(-count) : [] };
  });
  const step = (frame, now, term = before, p = pane) => {
    lines = frame;
    replies.capture([working], [term], [p], now, true);
    assert.equal(replies.get(agent.address), undefined);
  };
  const finish = (frame, now = 2000) => {
    lines = frame;
    replies.observe([agent], [terminal], now);
    replies.capture([agent], [terminal], [pane], now + 200);
    return replies.get(agent.address);
  };
  return { step, finish, calls, replies };
}

test("follow a long answer through several overlapping screens, publish only on completion", () => {
  const { step, finish, calls, replies } = streamFixture();
  step(streaming(), 0);
  replies.observe([working], [before], 300);
  step([...bodyLines(5, 20), ...tail], 800);
  step([...bodyLines(18, 20), ...tail], 1600);
  assert.equal(finish(["› 排序", ...bodyLines(29, 59), ...tail]), "排序已通过验证。");
  assert.deepEqual(calls.filter(([, n]) => n), [[126, 24], [86, 64], [86, 64], [86, 64]]);
  assert.equal(replies.entries.get(agent.address).candidate, undefined);
  assert.equal(replies.working, false);
});

test("keep continuity across a sudden 42-line burst without reading scrollback", () => {
  const { step, finish } = streamFixture();
  step(streaming(), 0);
  step(["› 排序", "• 排序已通过验证。两个列表一致。", ...bodyLines(1, 54), ...tail], 800);
  step(["› 排序", ...bodyLines(30, 59), ...tail], 1600);
  assert.equal(finish(["› 排序", ...bodyLines(45, 59), ...tail]), "排序已通过验证。");
});

test("recognize the pinned prompt below an empty gutter on a remote screen", () => {
  const { step, finish } = streamFixture();
  step(streaming(), 0);
  assert.equal(finish(["          ‹", "› 排序", ...bodyLines(5, 58), ...tail]), "排序已通过验证。");
});

test("discard unrelated content, repeated headings and expired streams", () => {
  for (const frame of [[...bodyLines(100, 60), ...tail], [...bodyLines(1, 60).reverse(), ...tail],
    [...Array(60).fill("  排序验证记录 12"), ...tail], [...bodyLines(1, 58), "› 新问题", "", ...tail],
    [...bodyLines(1, 59), "• Ran a command", ...tail], [...bodyLines(1, 59), "  ↓ Bottom", ...tail]]) {
    const { step, finish } = streamFixture();
    step(streaming(), 0);
    assert.equal(finish(frame), undefined);
  }
  const { step, finish } = streamFixture();
  step(streaming(), 0);
  assert.equal(finish(clipped, 3000), undefined);
});

test("never promote progress, a tool, or a candidate lost to interruption or terminal replacement", () => {
  for (const text of ["我先检查一下。", "Running tests", "密钥：123", "I will check the status."]) {
    const { step, finish } = streamFixture();
    step(streaming(text), 0);
    assert.equal(finish(clipped), undefined);
  }
  for (const reset of [
    f => f.step(["• Ran a command", ...tail], 800),
    f => f.step(streaming(), 800, before, { ...pane, scroll: { from_bottom: 2 } }),
    f => f.replies.observe([{ ...agent, status: "blocked" }], [terminal], 800),
    f => f.replies.observe([working], [{ ...before, created_ms: 200 }], 800),
    f => f.replies.observe([], [], 800),
  ]) {
    const f = streamFixture();
    f.step(streaming(), 0);
    reset(f);
    assert.equal(f.finish(clipped), undefined);
  }
});

test("a complete final answer overrides any earlier candidate", () => {
  const { step, finish } = streamFixture();
  step(streaming("还在检查进度。"), 0);
  assert.equal(finish(sample().slice(2)), "已修复排序。");
});

test("accept the extra footer row on mini, but never mistake a draft for status", () => {
  assert.equal(replyPreview([...sample(), "  extra"], agent, pane), "已修复排序。");
  const draft = sample();
  draft[draft.length - 3] = "  unfinished draft";
  assert.equal(replyPreview(draft, agent, pane), "");
  assert.equal(replyPreview([...sample(), "", ""], agent, pane), "");
});

test("read one bounded screen after the final paint, keep through idle and drop on next work", () => {
  const { replies, calls, start, finish, capture } = fixture();
  finish();
  assert.equal(capture(), false);
  assert.deepEqual(calls, []);
  start(); finish();
  assert.equal(capture(520), false);
  assert.equal(replies.pending, true);
  assert.equal(capture(), true);
  assert.equal(replies.get("t2"), "已修复排序。");
  assert.equal(replies.pending, false);
  assert.equal(capture(), false);
  replies.observe([{ ...agent, status: "idle" }], [terminal]);
  assert.equal(replies.get("t2"), "已修复排序。");
  assert.deepEqual(calls, [["t2", 0, 0], ["t2", 107, 64]]);
  replies.observe([working], [{ ...before, turn: 7 }]);
  assert.equal(replies.get("t2"), undefined);
});

test("idle on completion works, and machine names keep same-numbered terminals separate", () => {
  const { replies } = fixture();
  const pair = x => [x, { ...x, address: "mini/t2", pane: "remote" }];
  replies.observe(pair(working), pair(before), 0);
  const agents = pair({ ...agent, status: "idle" });
  const terms = pair({ ...terminal, report: { app: "codex", state: "idle" } });
  replies.observe(agents, terms, 100);
  replies.capture(agents, terms, [pane, { terminal: "mini/t2", pane: "remote" }], 500);
  assert.equal(replies.get("mini/t2"), "远程已完成。");
  assert.equal(replies.get("t2"), "已修复排序。");
  replies.observe([], []);
  assert.equal(replies.get("mini/t2"), undefined);
});

test("discard delayed, interrupted, mismatched and replaced turns without reading", () => {
  for (const [a, t, p, time] of [
    [working, before], [{ ...agent, status: "blocked" }, terminal], [agent, { ...terminal, turn: 8 }],
    [agent, { ...terminal, created_ms: 200 }], [agent, { ...terminal, report: { app: "claude", state: "done" } }],
    [agent, { ...terminal, report: { app: "codex", state: "error" } }],
    [{ ...agent, pane_name: "Review" }, terminal], [agent, { ...terminal, selection: {} }],
    [agent, terminal, { ...pane, scroll: { from_bottom: 1 } }], [agent, terminal, { ...pane, terminal: "t3" }],
    [agent, terminal, pane, 2500],
  ]) {
    const { replies, calls, start, finish } = fixture();
    start(); finish();
    assert.equal(replies.capture([a], [t], [p ?? pane], time ?? 850), false);
    assert.deepEqual(calls, []);
  }
});

test("reject partial, resized, wrapped or detached screens and never retry", () => {
  for (const change of [() => null, v => ({ ...v, total: 173 }), v => ({ ...v, rows: v.rows.slice(1) }),
    v => { v.rows[55].wrapped = true; return v; }, () => { throw new Error("detached"); }]) {
    const { start, finish, capture, calls } = fixture(change);
    start(); finish();
    assert.equal(capture(), false);
    assert.equal(capture(), false);
    assert.equal(calls.length, 2);
  }
});

test("explicit names and native reports win, cards never receive screen excerpts", () => {
  const { replies, start, finish, capture } = fixture();
  start(); finish(); capture();
  const resolve = (t = terminal, tabs = []) => titleResolver([agent], [pane], [{ tabs }], [t], undefined, replies);
  assert.equal(resolve()(agent), "已修复排序。");
  assert.equal(resolve()({ ...agent, pane_name: "Manual" }), "Manual");
  assert.equal(resolve(terminal, [{ id: "x", named: true, name: "Tab" }])({ ...agent, tab: "x" }), "Tab");
  assert.equal(resolve({ ...terminal, report: { ...terminal.report, msg: "原生消息" } })(agent), "原生消息");
  assert.equal(titleResolver([agent], [pane], [], [terminal])(agent), "会话标题");
});
