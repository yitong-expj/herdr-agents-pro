// Updated: 2026-12-18 22:54
// Version: 1.2
// 1.2: sweep overlapping starts with bounded jitter and partial visibility.
// 1.1: synthetic collisions, delayed observations, replay and a known counterexample.
import { test } from "node:test";
import assert from "node:assert/strict";
import { matcher, uuidTime } from "./codex-match.mjs";

const T = 1700000000000;
const terminal = (address, event, pid = 1) => ({ address, event, pid, cwd: "project", status: "working" });
const session = (id, start, named = true) =>
  ({ id, start, startedSeconds: Math.floor(start / 1000), cwd: "project", status: "inProgress", named });
const snapshot = (terminals, sessions) => ({ host: "A", complete: true, terminals, sessions });
const sample = (at, id = "S") => snapshot([terminal("t1", at)], [session(id, at + 4)]);
const reasons = rows => rows.map(r => r.reason);

test("parse only UUIDv7 timestamps", () => {
  assert.equal(uuidTime("018bcfe5-6800-7000-8000-000000000000"), T);
  assert.equal(uuidTime("018bcfe5-6800-4000-8000-000000000000"), null);
  assert.equal(uuidTime(null), null);
});
test("polling a snapshot twice never counts as an independent observation", () => {
  const match = matcher();
  for (let i = 0; i < 5; i++) assert.equal(match(sample(T))[0].rounds, 1);
  assert.equal(match(sample(T + 5000))[0].reason, "corroborated");
});
test("only one terminal and one session in a time window, regardless of order", () => {
  const terminals = [terminal("a", T), terminal("b", T + 3000)];
  const sessions = [session("B", T + 3004), session("A", T + 5)];
  assert.deepEqual(matcher()(snapshot(terminals, sessions)).map(r => r.candidate), ["A", "B"]);
});
test("simultaneous terminals and delayed competing sessions are ambiguous", () => {
  for (const offset of [0, 1, 4, 20, 50, 300, 999]) {
    const terminals = [terminal("a", T), terminal("b", T + offset)];
    const sessions = [session("A", T + 4), session("B", T + offset + 5, false)];
    assert.deepEqual(reasons(matcher()(snapshot(terminals, sessions.slice(0, 1)))), ["terminal-collision", "terminal-collision"]);
    assert.equal(matcher()(snapshot(terminals.slice(0, 1), sessions))[0].reason, "session-collision");
  }
});
test("timestamps outside the threshold and mismatched states are rejected", () => {
  for (const patch of [{ start: T + 51 }, { start: null }, { status: "completed" }, { startedSeconds: T/1000 - 1 }]) {
    const s = sample(T);
    Object.assign(s.sessions[0], patch);
    assert.equal(matcher()(s)[0].candidate, undefined);
  }
});
test("switches, restarts, incomplete samples and host changes reset evidence", () => {
  for (const change of ["session", "pid", "host", "incomplete", "missing", "cwd"]) {
    const match = matcher();
    match(sample(T));
    const second = sample(T + 5000, change === "session" ? "other" : "S");
    if (change === "pid") second.terminals[0].pid++;
    if (change === "host") second.host = "B";
    if (change === "cwd") second.terminals[0].cwd = second.sessions[0].cwd = "new";
    if (change === "incomplete") match({ ...sample(T), complete: false });
    if (change === "missing") match(snapshot([], []));
    assert.equal(match(second)[0].reason, "single", change);
  }
});
test("idle, finished and blocked statuses supply no new start evidence", () => {
  const match = matcher();
  match(sample(T));
  for (const status of ["done", "idle", "blocked"]) {
    const s = sample(T);
    s.terminals[0].status = status;
    assert.equal(match(s)[0].candidate, undefined);
  }
  assert.equal(match(sample(T + 5000))[0].rounds, 2);
});
test("a blank name is not a usable title", () => {
  const s = sample(T);
  s.sessions[0].named = false;
  assert.equal(matcher()(s)[0].reason, "unnamed");
});
test("counterexample: a silently missing record can make the wrong thread look unique twice", () => {
  const match = matcher();
  // The real t1 thread A is missing. Only thread B, from another client, is visible.
  for (const start of [T, T + 5000]) {
    const r = match(sample(start, "B"))[0];
    assert.equal(r.candidate, "B");
    if (start > T) assert.equal(r.reason, "corroborated");
  }
});

test("bounded skew sweep with the target visible on both sides", t => {
  const counts = { cases: 0, rejected: 0, wrong: 0, right: 0 };
  const gaps = [0, 1, 4, 10, 20, 50, 100, 500, 950, 999, 1000, 1001, 1050, 1100, 1200, 5000];
  for (const gap of gaps) {
    for (let d1 = -50; d1 <= 50; d1 += 5) {
      for (let d2 = -50; d2 <= 50; d2 += 5) {
        for (const omit of ["none", "terminalB", "sessionB"]) {
          const terminals = [terminal("A", T), terminal("B", T + gap, 2)];
          const sessions = [session("B", T + gap + d2), session("A", T + d1)];
          if (omit === "terminalB") terminals.pop();
          if (omit === "sessionB") sessions.shift();
          const results = matcher()(snapshot(terminals, sessions));
          counts.cases++;
          if (results.some(r => r.candidate && r.candidate !== r.address)) counts.wrong++;
          else if (results.every(r => !r.candidate)) counts.rejected++;
          else counts.right++;
          if (gap <= 1000) assert.ok(results.every(r => !r.candidate));
        }
      }
    }
  }
  t.diagnostic(JSON.stringify(counts));
  assert.equal(counts.wrong, 0);
  assert.ok(counts.right > 0);
});
