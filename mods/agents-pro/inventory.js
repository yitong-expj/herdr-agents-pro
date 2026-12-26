// Updated: 2026-12-26 13:28
// Version: 1.3
// 1.3: isolate inaccessible directories without changing the granted read roots.
// 1.2: bridge the shell cache only for observed launcher path changes.
// 1.1: derive local clients from Herdr programs and live local sessions.

export const USAGE_AGENTS = ["claude", "codex", "antigravity", "grok", "kimi"];
const canonical = key => key === "claude-code" ? "claude" : key === "agy" ? "antigravity" : key;

export function runningClients(list) {
  const live = new Set();
  for (const a of list) {
    if (!a.address || a.address.includes("/")) continue;
    for (const key of [a.program?.key, a.app]) {
      const id = canonical(key);
      if (USAGE_AGENTS.includes(id)) live.add(id);
    }
  }
  return live;
}

export function installedClients(programs, list) {
  const found = runningClients(list);
  for (const program of programs) {
    if (program.installed) found.add(canonical(program.key));
  }
  return USAGE_AGENTS.filter(id => found.has(id));
}

// Herdr caches the shell answer for one minute. Observe changes to the
// actual launch files in the meantime. Static files alone (including
// non-executable leftovers) do not override the shell at startup.
function paths(program, home) {
  const bin = program.run?.[0];
  if (!bin || !home) return [];
  if (bin.startsWith("/")) return [bin];
  if (!["claude", "codex", "agy", "grok", "kimi"].includes(bin)) return [];
  return [home + "/.local/bin", "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"].map(dir => dir + "/" + bin);
}

export class Inventory {
  constructor() { this.files = {}; }

  async scan(probe, list, home, exists, now = Date.now()) {
    const programs = await probe();
    const files = {};
    const current = await Promise.all(programs.map(async p => {
      const id = canonical(p.key);
      if (!USAGE_AGENTS.includes(id)) return p;
      const candidates = paths(p, home);
      if (!candidates.length) return p;
      const results = await Promise.all(candidates.map(async path => {
        try { return Boolean(await exists(path)); } catch { return null; }
      }));
      const readable = results.map(v => v !== null).join(",");
      const present = results.some(Boolean);
      const before = this.files[id];
      const same = before?.bin === p.run[0] && before.readable === readable;
      const changed = same && present !== before.present;
      let until = changed ? now + 65000 : same ? before.until : 0;
      if (present === p.installed) until = 0;
      files[id] = { bin: p.run[0], readable, present, until };
      return until > now ? { ...p, installed: present } : p;
    }));
    this.files = files;
    this.installed = installedClients(current, list);
    return this.installed;
  }
}
