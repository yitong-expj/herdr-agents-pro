// Updated: 2026-12-18 22:54
// Version: 1.2
// 1.2: allow for capture skew on both sides of the collision guard.
// 1.1: offline correlation experiment. No I/O, title text or production integration.

// A UUIDv7 timestamp marks ID generation. It is not a terminal identifier.
export function uuidTime(id) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return null;
  return parseInt(id.slice(0, 8) + id.slice(9, 13), 16);
}

// Experimental thresholds in ms. Never select the nearest of several plausible starts.
const MATCH = 50;
const GUARD = 1000;
const near = (a, b) => Math.abs(a - b) <= GUARD + MATCH;
const validTime = x => Number.isSafeInteger(x) && x > 0;

// One instance per machine. Each sample covers all known Codex terminals and open
// sessions on that machine. Keep evidence across idle periods, never display it as a title.
export function matcher() {
  let previous = new Map();
  return ({ host, terminals, sessions, complete }) => {
    const next = new Map();
    const results = terminals.map(t => {
      const skip = reason => ({ address: t.address, reason });
      if (!complete || !host || !t.cwd || !t.pid || !t.address || !validTime(t.event)) return skip("incomplete");
      const key = JSON.stringify([host, t.address, t.pid, t.cwd]);
      const prior = previous.get(key);
      if (t.status !== "working") {
        if (prior && sessions.some(s => s.id === prior.id && s.cwd === t.cwd && s.start === prior.start))
          next.set(key, prior);
        return skip("not-starting");
      }
      const peers = terminals.filter(p => p.cwd === t.cwd && p.status === "working");
      if (peers.some(p => !validTime(p.event)) || peers.filter(p => near(p.event, t.event)).length !== 1)
        return skip("terminal-collision");
      // Count unnamed threads and recently completed turns too. A title is never matching evidence.
      const group = sessions.filter(s => s.cwd === t.cwd);
      if (group.some(s => !validTime(s.start))) return skip("unknown-time");
      const candidates = group.filter(s => near(s.start, t.event));
      if (candidates.length !== 1) return skip(candidates.length ? "session-collision" : "no-candidate");
      const s = candidates[0];
      if (!s.id || s.status !== "inProgress" || Math.abs(s.start - t.event) > MATCH ||
          Math.floor(s.start / 1000) !== s.startedSeconds) return skip("inconsistent");
      if (peers.filter(p => near(p.event, s.start)).length !== 1) return skip("terminal-collision");
      const same = prior && prior.id === s.id;
      const repeat = same && prior.start === s.start && prior.event === t.event;
      const independent = same && t.event > prior.event && s.start > prior.start &&
        !near(t.event, prior.event) && !near(s.start, prior.start);
      const rounds = repeat ? prior.rounds : independent ? prior.rounds + 1 : 1;
      next.set(key, { id: s.id, event: t.event, start: s.start, rounds });
      return { address: t.address, candidate: s.id, delta: s.start - t.event, rounds,
        reason: !s.named ? "unnamed" : rounds < 2 ? "single" : "corroborated" };
    });
    previous = next;
    return results;
  };
}
