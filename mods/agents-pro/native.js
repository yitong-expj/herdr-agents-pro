// Updated: 2026-12-26 15:09
// Version: 4.3
// 4.3: remove the local tab builder and retain Codex ownership checks.
// 4.2: ignore cached labels from unavailable Cores until their live snapshot returns.
// 4.1: keep native counts separate from the hc tree and its fold state.
// 3.4: provide per-owner totals without role data on the wire.
// 3.3: merge local files and Core lifecycle labels by full terminal address.
// 3.2: allow starting a dedicated tab in a local space before its first agent.
// 3.1: bind Codex hooks only to local terminals started with a dedicated foreground client.
// 2.1: aggregate terminal priority once and build connector rows only for requested parents.
// 1.5: retain earlier checks alongside new Codex tasks and clean up exited terminal records.
// 1.4: prefer hook rows over the local Codex screen fallback.
// 1.3: normalize both agy terminal identifiers for Antigravity subagent rows.
// 1.2: attach native leaves to their owning terminal, including nested hc terminals.
// 1.1: merge immutable native lifecycle events by local terminal, provider and child.
import { readFile, readdir, unlink } from "fs/promises";

const filename = /^(t[a-z0-9]{1,30})\.(codex|claude-code|antigravity)\.([a-f0-9]{24})\.(\d{13})\.(start|stop)\.json$/;
const labelPattern = /^agents-pro\.n\.([cag])\.([a-f0-9]{24})\.(\d{13})\.(start|stop)$/;
const providers = { c: "codex", a: "claude-code", g: "antigravity" };
const addressPattern = /^(?:[a-z0-9][a-z0-9_.-]{0,31}\/)?t[a-z0-9]{1,30}$/;
const stoppedMs = 20000;
const runningMs = 2 * 3600000;

// A shared daemon can keep the first terminal's ID after that terminal exits.
export function dedicatedCodex(t) {
  // Herdr may wrap the original launch in a login shell. Check the live
  // process too: that shell can be reused after the initial client exits.
  const argv = t.foreground?.argv;
  const codex = /(?:^|[/\\])codex(?:\.exe)?$/i;
  return t.state === "live" && t.report?.app === "codex" && addressPattern.test(t.address) &&
    t.argv?.at(-1) === "--no-daemon" && codex.test(t.argv.at(-2)) &&
    argv?.[1] === "--no-daemon" && codex.test(argv[0]);
}

export class NativeEvents {
  constructor(hc) {
    this.hc = hc;
    this.events = new Map();
    this.busy = false;
  }

  async refresh(dir, now = Date.now(), terminals = null, online = null) {
    const latest = new Map(), removals = new Map();
    const owners = new Map((terminals ?? []).map(t => [t.address, t]));
    const discard = e => {
      if (e.file) return unlink(dir + "/" + e.file).catch(() => {});
      if (!removals.has(e.address)) removals.set(e.address, []);
      removals.get(e.address).push(e.label + "=");
    };
    // Keys carry a timestamp so a late cleanup cannot erase a newer event.
    const accept = async e => {
      if (e.at > now + 5000) return;
      const old = latest.get(e.key);
      if (old && (old.at > e.at || (old.at === e.at && (old.ended || !e.ended)))) {
        await discard(e);
        return;
      }
      if (old) await discard(old);
      latest.set(e.key, e);
    };
    for (const t of owners.values()) {
      if (!addressPattern.test(t.address)) continue;
      if (online && t.address.includes("/") && !online.has(t.address.split("/")[0])) continue;
      for (const [label, value] of Object.entries(t.labels ?? {})) {
        const m = value === "1" && label.match(labelPattern);
        if (!m) continue;
        const [, code, id, stamp, state] = m;
        const address = t.address, app = providers[code];
        await accept({ address, app, key: address + "." + app + "." + id,
          label, role: "Subagent", at: Number(stamp), ended: state === "stop" });
      }
    }
    let files;
    try { files = await readdir(dir); } catch { files = []; }
    for (const file of files) {
      const m = file.match(filename);
      if (!m) continue;
      const [, address, app, id, stamp, state] = m;
      const key = address + "." + app + "." + id;
      const cached = this.events.get(key);
      if (cached?.file === file) {
        await accept(cached);
        continue;
      }
      try {
        const { role } = JSON.parse(await readFile(dir + "/" + file, "utf8"));
        if (typeof role === "string" && /^[\p{L}\p{N}_.:/ -]{1,64}$/u.test(role)) {
          await accept({ address, app, key, file, role, at: Number(stamp), ended: state === "stop" });
        }
      } catch {}
    }
    const next = new Map();
    for (const e of latest.values()) {
      const t = owners.get(e.address);
      if ((t?.state === "finished" && t.created_ms <= e.at && e.at <= t.finished_ms) ||
          now - e.at >= (e.ended ? stoppedMs : runningMs)) {
        await discard(e);
        continue;
      }
      if (e.app === "codex" && terminals && (!t || !dedicatedCodex(t))) continue;
      const cached = this.events.get(e.key);
      next.set(e.key, e.label && cached?.label === e.label ? cached : e);
    }
    const changed = next.size !== this.events.size ||
      [...next].some(([key, event]) => this.events.get(key) !== event);
    this.events = next;
    if (this.hc) {
      for (const [address, keys] of removals) {
        try { await this.hc(["label", address, ...keys]); } catch { /* Retry on a later snapshot. */ }
      }
    }
    return changed;
  }

  forTerminal(terminal, records = this.events.values()) {
    if (!terminal || terminal.state !== "live" || !Number.isFinite(terminal.created_ms)) return [];
    const app = terminal.report?.app || terminal.app || terminal.program?.key;
    return [...records].filter(e => e.address === terminal.address &&
      e.app === (app === "claude" ? "claude-code" : app === "agy" ? "antigravity" : app) && e.at >= terminal.created_ms)
      .sort((a, b) => a.at - b.at);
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

  // A pinned descendant can appear twice. Count each terminal's own events once.
  const byOwner = new Map(), totals = new Map();
  for (const event of native.events.values()) {
    if (!byOwner.has(event.address)) byOwner.set(event.address, []);
    byOwner.get(event.address).push(event);
  }
  function counts(address) {
    if (!byOwner.has(address)) return null;
    if (!totals.has(address)) {
      const events = native.forTerminal(owners.get(address), byOwner.get(address));
      const stopped = events.filter(e => e.ended).length;
      totals.set(address, events.length ? { running: events.length - stopped, stopped } : null);
    }
    return totals.get(address);
  }
  function append(parent, lead, rows) {
    const members = families.get(parent) ?? [];
    for (const [i, k] of members.entries()) {
      const last = i === members.length - 1;
      rows.push({ terminal: k, status: status(k), lines: [...lead, last ? "└" : "├"] });
      lead.push(last ? "" : "│");
      append(k.address, lead, rows);
      lead.pop();
    }
  }
  return {
    nested,
    counts,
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
