// Updated: 2026-12-18 23:20
// Version: 1.4
// 1.4: cover wait reasons, Codex metrics and fallbacks without terminal identifiers.
// 1.3: cover root reports, formatting, state transitions and machine boundaries.
// 1.2: cover Codex titles while waiting for user input.
// 1.1: exercise title selection using Herdr snapshots without running the app.
import assert from "node:assert/strict";
import test from "node:test";
import { FooterCache, readFooter } from "../mods/agents-pro/codex-status.js";
import { titleResolver } from "../mods/agents-pro/titles.js";

const codex = {
  address: "t2q", pane: "p1", tab: "tab", space_name: "skill-repo",
  program: { name: "Codex", key: "codex" }, title: "⠹ skill-repo",
};
const other = { ...codex, address: "t3", pane: "p2", title: "Fix the sidebar" };
const spaces = [{ tabs: [{ id: "tab", named: true, name: "Release" }] }];
const resolve = (a, pane = {}) => titleResolver([a], [{ pane: a.pane, ...pane }], [])(a);

test("explicit names are local to their pane or single-agent tab", () => {
  const single = titleResolver([other], [], spaces);
  assert.equal(single({ ...other, pane_name: "  Review  " }), "Review");
  assert.equal(single(other), "Release");
  const both = titleResolver([codex, other], [{ pane: other.pane, name: "Second" }], spaces);
  assert.equal(both(codex), "Codex");
  assert.equal(both(other), "Second");
  assert.equal(titleResolver([codex, other], [], spaces)(other), "Fix the sidebar");
});

test("reject repeated projects, paths, machine prompts, spinners and default labels", () => {
  for (const title of ["⠹ skill-repo", "⠇", "⠧ /tmp/work", "~/src", "C:\\work", "user@host:~/src",
    "⠋ Codex", "t2q", "1", "", "new chat", "08f215e5-0afe-4db3-80d3-87d2fc556616",
    "codex --dangerously-bypass-approvals-and-sandbox", "codex resume --last", "shell-dir"]) {
    assert.equal(resolve({ ...codex, title }, { cwd: "/home/shell-dir", branch: "main" }), "Codex", title);
  }
});

test("Codex activity changes retain the task but never repeat the project", () => {
  assert.equal(resolve({ ...codex, title: "[ . ] Action Required | skill-repo" }), "Codex");
  assert.equal(resolve({ ...codex, title: "[ ! ] Action Required | 修复登录 | skill-repo" }), "修复登录");
  assert.equal(resolve({ ...codex, title: "⠹ 修复登录 | skill-repo" }), "修复登录");
});

test("remote IDs stay hidden and meaningful text survives cleanup", () => {
  const a = { ...codex, address: "mini/t1c", space_name: "flowquill", title: "⠇ flowquill" };
  assert.equal(resolve(a), "Codex");
  for (const title of ["修复 @scope/pkg", "Codex review fixes", "本地 Mac 获取参考 product-growth"]) {
    assert.equal(resolve({ ...a, title: "✋ " + title }), title);
  }
  const agy = { ...codex, program: { name: "Antigravity" }, title: "agy --dangerously-skip-permissions" };
  assert.equal(resolve(agy), "Antigravity");
  assert.equal(resolve({ ...agy, title: "修复通知" }), "修复通知");
});

test("only a distinctive branch in the right pane can substitute for a title", () => {
  const panes = [{ pane: "p2", branch: "fix/login" }, { pane: "p1", branch: "fix/login" }];
  assert.equal(resolve(codex, panes[1]), "fix/login");
  assert.equal(titleResolver([codex, other], panes, [])(codex), "Codex");
  assert.equal(titleResolver([codex, other], panes, [])(other), "Fix the sidebar");
  assert.equal(titleResolver([codex], [panes[0]], [])(codex), "Codex");
  assert.equal(titleResolver([codex, { ...other, address: "mini/t3" }], panes, [])(codex), "fix/login");
});

const agy = { ...codex, app: "antigravity", program: { name: "Antigravity" }, title: "任务标题", status: "idle" };
const withReport = (report, a = agy) =>
  titleResolver([a], [], [], [{ address: a.address, report }])(a);

test("manual labels override messages, then root title, then terminal title", () => {
  const report = { app: agy.app, state: "done", msg: "导出成功", title: "导出报表" };
  const terminals = [{ address: agy.address, report }];
  const named = titleResolver([agy], [], spaces, terminals);
  assert.equal(named({ ...agy, pane_name: "手动命名" }), "手动命名");
  assert.equal(named(agy), "Release");
  assert.equal(withReport(report), "导出成功");
  assert.equal(withReport({ ...report, msg: "  " }), "导出报表");
  assert.equal(withReport({ ...report, msg: "  ", title: "Antigravity" }), "任务标题");
});

test("only the matching terminal's current root report can supply text", () => {
  const remote = { ...agy, address: "mini/t2q", pane: "p2" };
  const terminals = [
    { address: remote.address, report: { msg: "远程任务" } },
    { address: agy.address, records: { sub: { title: "其他任务" } } },
  ];
  const resolve = titleResolver([agy, remote], [], spaces, terminals);
  assert.equal(resolve(agy), "任务标题");
  assert.equal(resolve(remote), "远程任务");
  assert.equal(withReport({ app: "codex", msg: "Wrong app" }), "任务标题");
  assert.equal(withReport({ state: "working", msg: "Old state" }), "任务标题");
  assert.equal(withReport({ state: "blocked", msg: "允许执行测试吗？" }, { ...agy, status: "blocked" }), "允许执行测试吗？");
});

test("remove Markdown, ANSI colors, filler, fenced code and line breaks", () => {
  const msg = "收到，**已修复** `login.js`。\n- [报告](https://example.org)\n\x1b[32m测试通过\x1b[0m";
  assert.equal(withReport({ msg }), "已修复 login.js。 报告 测试通过");
  assert.equal(withReport({ msg: "好的，我来处理。\n### 更新结果\n```sh\necho secret\n```\n已完成" }), "更新结果 已完成");
  assert.equal(withReport({ msg: "收到请求后返回 403" }), "收到请求后返回 403");
  for (const msg of ["好的，我来处理。", "收到", "**明白了！**", "OK.", "Working…", "skill-repo",
    "agy --dangerously-skip-permissions", "  ", null, 1, {}, "```sh\nunfinished"]) {
    assert.equal(withReport({ msg, title: "核对结果" }), "核对结果");
  }
});

test("bound report previews and never replay a previous turn after the report clears", () => {
  const text = withReport({ msg: "测试" + "🟢".repeat(160) });
  assert.equal(Array.from(text).length, 120);
  assert.ok(text.endsWith("🟢…"));
  assert.equal(withReport({ msg: "新一轮完成" }), "新一轮完成");
  assert.equal(withReport(undefined), "任务标题");
});

const footerRows = text => (address, from, count) => ({
  total: 64,
  rows: count === 0 ? [] : [{ cells: Array.from(text, text => ({ text })), wrapped: false }],
});
const footer = text => address => readFooter(footerRows(text), address);
const codexLabel = (line, a = codex, branch = "main") =>
  titleResolver([a], [{ pane: a.pane, branch }], [], [], footer(line))(a);

test("blocked reasons follow messages and reported titles and override the session title", () => {
  const blocked = { ...codex, status: "blocked", title: "修复登录" };
  for (const [kind, reason] of [["permission", "等待授权"], ["question", "等待回答"], ["auth", "等待登录"]]) {
    const report = { app: "codex", state: "blocked", kind };
    assert.equal(withReport(report, blocked), reason);
    assert.equal(withReport({ ...report, title: "请确认" }, blocked), "请确认");
    assert.equal(withReport({ ...report, msg: "允许测试？" }, blocked), "允许测试？");
    assert.equal(withReport(report, { ...blocked, status: "working" }), "修复登录");
  }
  assert.equal(withReport({ kind: "unknown" }, blocked), "修复登录");
});

test("Codex recognizes the model, effort and context independently of quota fields", () => {
  assert.equal(codexLabel("  GPT-6.3-Astra high · skill-repo · main · Context 69% used · Weekly 98% left "),
    "GPT-6.3-Astra · high · 69% ctx");
  assert.equal(codexLabel("Context 100% left · GPT-5.4 xhigh"), "GPT-5.4 · xhigh · 0% ctx");
  assert.equal(codexLabel("Context 72% left"), "28% ctx");
  assert.equal(codexLabel("o3-mini medium · Weekly 40% left"), "o3-mini · medium");
  assert.equal(codexLabel("GPT-5.4 · Context 113% used"), "GPT-5.4");
});

test("Codex progress precedes model, but a real title or user name always wins", () => {
  const line = "GPT-5.4 high · Tasks 2/3 · Context 70% used";
  assert.equal(codexLabel(line), "Tasks 2/3 · 70% ctx");
  assert.equal(codexLabel(line, { ...codex, title: "⠹ Tasks 3/4 | skill-repo" }), "Tasks 3/4 · 70% ctx");
  assert.equal(codexLabel(line, { ...codex, title: "修复登录 | Tasks 2/3 | skill-repo" }), "修复登录");
  assert.equal(codexLabel(line, { ...codex, pane_name: "手动命名" }), "手动命名");
  assert.equal(codexLabel("Tasks 4/3 · Tasks 0/0 · Weekly 20% left"), "Codex");
});

test("read only the expected footer row, or fall back without surfacing arbitrary screen text", () => {
  const calls = [];
  const reader = (address, from, count) => {
    calls.push([address, from, count]);
    return footerRows("GPT-6.3-Astra high · Context 0% used")(address, from, count);
  };
  assert.deepEqual(readFooter(reader, "mini/t2q"), { model: "GPT-6.3-Astra · high", context: "0% ctx" });
  assert.deepEqual(calls, [["mini/t2q", 0, 0], ["mini/t2q", 62, 1]]);
  for (const read of [undefined, () => null, () => { throw Error("detached"); },
    () => ({ total: 64, rows: [] }), (_, from) => ({ total: from ? 67 : 64, rows: [] })])
    assert.deepEqual(readFooter(read, "t2q"), {});
  for (const line of ["", "› GPT-5.4 high · Context 80% used", "Context 4% us…", "Weekly 95% left", "arbitrary text"])
    assert.equal(codexLabel(line, codex, "fix/login"), "fix/login");
  assert.equal(codexLabel(""), "Codex");
});

test("non-Codex agents and usable native names need no screen access", () => {
  const lookup = titleResolver([codex], [], [], [], () => assert.fail("unexpected footer access"));
  assert.equal(lookup(agy), "任务标题");
  assert.equal(lookup({ ...codex, title: "修复登录" }), "修复登录");
  assert.equal(lookup({ ...agy, title: "" }), "Antigravity");
});

test("cached fields separate machines, update in place and disappear with the row or footer", () => {
  const lines = { t1: "Context 5% used", "mini/t1": "Context 40% used" };
  const seen = [];
  const cache = new FooterCache((address, ...args) => {
    seen.push(address);
    return footerRows(lines[address])(address, ...args);
  });
  let read = cache.reader();
  assert.equal(read("t1").context, "5% ctx");
  assert.equal(read("mini/t1").context, "40% ctx");
  assert.equal(cache.refresh(), false);
  lines.t1 = "";
  lines["mini/t1"] = "Context 20% used";
  assert.equal(cache.refresh(), true);
  read = cache.reader();
  assert.deepEqual(read("t1"), {});
  assert.equal(read("mini/t1").context, "20% ctx");
  cache.reader()("mini/t1");
  seen.length = 0;
  cache.refresh();
  assert.deepEqual(seen, ["mini/t1", "mini/t1"]);
});
