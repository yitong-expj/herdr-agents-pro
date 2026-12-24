// Updated: 2026-12-24 08:49
// Version: 2.1
// 2.1: aggregate terminal priority once and build connector rows only for requested parents.
// 1.5: retain earlier checks alongside new Codex tasks and clean up exited terminal records.
// 1.4: prefer hook rows over the local Codex screen fallback.
// 1.3: normalize both agy terminal identifiers for Antigravity subagent rows.
// 1.2: attach native leaves to their owning terminal, including nested hc terminals.
// 1.1: merge immutable native lifecycle events by local terminal, provider and child.
import { CodexChildren } from "./codex-children.js";
import { readFile, readdir, unlink } from "fs/promises";

const filename = /^(t[a-z0-9]{1,30})\.(codex|claude-code|antigravity)\.([a-f0-9]{24})\.(\d{13})\.(start|stop)\.json$/;
const stoppedMs = 20000;
const runningMs = 2 * 3600000;

export class NativeEvents {
  constructor() {
    this.events = new Map();
    this.codex = new CodexChildren();
    this.busy = false;
  }

  async refresh(dir, now = Date.now(), terminals = []) {
    let files;
    try { files = await readdir(dir); } catch { files = []; }
    const latest = new Map();
    const discard = file => unlink(dir + "/" + file).catch(() => {});
    // Sort first: at identical millisecond timestamps, stop wins over start.
    for (const file of files.sort()) {
      const m = file.match(filename);
      if (!m) continue;
      const [, address, app, id, stamp, state] = m;
      const key = address + "." + app + "." + id;
      const at = Number(stamp);
      if (at > now + 5000) continue;
      const prior = latest.get(key);
      if (prior) await discard(prior.file);
      latest.set(key, { key, file, address, app, at, ended: state === "stop" });
    }
    const finished = new Map(terminals.filter(t => t.state === "finished" &&
      Number.isFinite(t.created_ms) && Number.isFinite(t.finished_ms)).map(t => [t.address, t]));
    const next = new Map();
    for (const e of latest.values()) {
      const owner = finished.get(e.address);
      if ((owner && owner.created_ms <= e.at && e.at <= owner.finished_ms) ||
          now - e.at >= (e.ended ? stoppedMs : runningMs)) {
        await discard(e.file);
        continue;
      }
      const cached = this.events.get(e.key);
      if (cached?.file === e.file) {
        next.set(e.key, cached);
        continue;
      }
      try {
        const { role } = JSON.parse(await readFile(dir + "/" + e.file, "utf8"));
        if (typeof role === "string" && /^[\p{L}\p{N}_.:/ -]{1,64}$/u.test(role)) {
          next.set(e.key, { ...e, role });
        }
      } catch {}
    }
    const changed = next.size !== this.events.size ||
      [...next].some(([key, event]) => this.events.get(key) !== event);
    this.events = next;
    return changed;
  }

  forTerminal(terminal, records = this.events.values()) {
    if (!terminal || terminal.state !== "live" || !Number.isFinite(terminal.created_ms)) return [];
    const app = terminal.report?.app || terminal.app || terminal.program?.key;
    const rows = [...records].filter(e => e.address === terminal.address &&
      e.app === (app === "claude" ? "claude-code" : app === "agy" ? "antigravity" : app) && e.at >= terminal.created_ms)
      .sort((a, b) => a.at - b.at);
    if (app !== "codex" || rows.some(row => !row.ended)) return rows;
    return rows.concat(this.codex.forTerminal(terminal));
  }
}

const rank = { blocked: 4, done: 3, working: 2, idle: 1 };
export const urgency = status => rank[status] ?? 0;

// Only real hc terminals participate in inbox priority and nesting. A child's
// unread "done" affects its own row, but remains "idle" for all ancestors.
export function helperTree(all, listed, native) {
  const families = new Map(), owners = new Map();
  for (const k of all) {
    if (k.state !== "live") continue;
    owners.set(k.address, k);
    if (!k.parent) continue;
    if (!families.has(k.parent)) families.set(k.parent, []);
    families.get(k.parent).push(k);
  }
  const status = k => listed.get(k.address) ??
    (k.status === "error" ? "blocked" : k.status === "done" ? "idle" : k.status);
  const nested = new Set(), priorities = new Map(), visiting = new Set();
  function summarize(address) {
    if (priorities.has(address)) return priorities.get(address);
    visiting.add(address);
    let top = null;
    const members = families.get(address) ?? [];
    for (const k of members) {
      // Ignore a back edge in a transient, inconsistent terminal snapshot.
      if (visiting.has(k.address)) {
        families.set(address, members.filter(m => m !== k));
        continue;
      }
      nested.add(k.address);
      const child = status(k);
      const own = child === "done" ? "idle" : child;
      const below = summarize(k.address);
      if (urgency(own) > urgency(top)) top = own;
      if (urgency(below) > urgency(top)) top = below;
    }
    visiting.delete(address);
    priorities.set(address, top);
    return top;
  }
  for (const address of listed.keys()) summarize(address);

  // A rail render needs only priorities. Delay hook indexing and row creation
  // until a row is actually requested, including separately pinned descendants.
  const events = new Map(), leavesByOwner = new Map();
  function leavesFor(address) {
    if (!leavesByOwner.has(address)) {
      if (!leavesByOwner.size) {
        for (const event of native.events.values()) {
          if (!events.has(event.address)) events.set(event.address, []);
          events.get(event.address).push(event);
        }
      }
      leavesByOwner.set(address, native.forTerminal(owners.get(address), events.get(address) ?? []));
    }
    return leavesByOwner.get(address);
  }
  function append(parent, lead, rows) {
    const members = families.get(parent) ?? [];
    const leaves = leavesFor(parent);
    for (const [i, k] of members.entries()) {
      const last = i === members.length - 1 && !leaves.length;
      rows.push({ terminal: k, status: status(k), lines: [...lead, last ? "└" : "├"] });
      lead.push(last ? "" : "│");
      append(k.address, lead, rows);
      lead.pop();
    }
    for (const [i, event] of leaves.entries()) {
      rows.push({ terminal: owners.get(parent), native: event, status: event.ended ? "idle" : "working",
        lines: [...lead, i === leaves.length - 1 ? "└" : "├"] });
    }
  }
  return {
    nested,
    priority(agent) {
      const below = priorities.get(agent.address);
      return urgency(below) > urgency(agent.status) ? below : agent.status;
    },
    get(address) {
      if (!listed.has(address)) return undefined;
      const rows = [];
      append(address, [], rows);
      return rows;
    },
  };
}
