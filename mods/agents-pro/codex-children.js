// Updated: 2026-12-24 09:12
// Version: 2.1
// 2.1: reuse only parsed task markers from a recent matching working screen.
// 1.3: scope hook precedence to the observed Codex turn, including delayed first samples.
// 1.2: drop stale turns, require usable terminal metadata and release expired idle rows.
// 1.1: recognize local Codex lifecycle markers when the hook environment omits Herdr's terminal ID.

// Look only in the attached screen, never in scrollback. Keep just task names,
// not prompts or replies. Reject ambiguous, wrapped or nested marker lines.
function markers(read, terminal, pane) {
  if (!pane || pane.scroll?.from_bottom > 0 || terminal.selection || !(terminal.rows >= 6)) return [];
  try {
    const { address } = terminal;
    const total = read(address, 0, 0)?.total;
    if (!Number.isInteger(total) || total < terminal.rows) return [];
    const count = Math.min(terminal.rows, 24);
    const view = read(address, total - count, count);
    if (view?.total !== total || view.rows.length !== count) return [];
    const lines = view.rows.map(row => row.cells.map(cell => cell.text || " ").join("").trimEnd());
    return parseMarkers(lines, view.rows);
  } catch { return []; }
}

function parseMarkers(lines, rows) {
  const end = lines.findLastIndex(line => /^›(?: |$)/.test(line));
  if (end < 1 || end < lines.length - 7 ||
      !lines.slice(end + 1).some(line => /Context \d+% (used|left)/i.test(line))) return [];
  const first = lines.slice(0, end).findLastIndex(line => /^›(?: |$)/.test(line));
  const active = first >= 0 && lines.slice(first + 1, end).some(line => /^• Working \(/.test(line));
  const result = [];
  for (let i = first + 1; i < end; i++) {
    if (rows?.[i].wrapped || rows?.[i - 1]?.wrapped) continue;
    const m = lines[i].match(/^• (Started|Completed|Stopped|Failed) `\/root\/([a-zA-Z0-9_-]{1,64})`$/);
    if (m && !/^(?:sk-|token_|secret_)/i.test(m[2])) result.push([m[2], m[1] !== "Started", active]);
  }
  return result;
}

export class CodexChildren {
  constructor() {
    this.sessions = new Map();
    this.samples = new Map();
  }

  // Replies already rejected wrapped screens. Parse the same 24-row suffix
  // as a stand-alone read, even if the reply needed a larger overlap window.
  remember(t, pane, lines, now) {
    if (!/^t[a-z0-9]+$/.test(t.address)) return;
    const session = this.sessions.get(t.address);
    if (session?.reported && session.created === t.created_ms && session.turn === t.turn) return;
    this.samples.set(t.address, {
      at: now, created: t.created_ms, turn: t.turn, pane: pane.pane, rows: t.rows, cols: t.cols,
      tasks: parseMarkers(lines.slice(-24)),
    });
  }

  sample(terminals, panes, read, events, now = Date.now(), agents = []) {
    let changed = false;
    const next = new Map();
    const samples = this.samples;
    this.samples = new Map();
    for (const t of terminals) {
      if (t.state !== "live" || t.report?.app !== "codex" || !/^t[a-z0-9]+$/.test(t.address)) continue;
      if (!Number.isFinite(t.created_ms) || !Number.isInteger(t.turn)) continue;
      const working = t.report.state === "working";
      let session = this.sessions.get(t.address);
      if (session?.created !== t.created_ms || (working && session.turn !== t.turn)) {
        if (!working) continue;
        const start = t.status_ms ?? agents.find(a => a.address === t.address && a.status === "working")?.since;
        const since = Number.isFinite(start) && start >= t.created_ms && start <= now
          ? start : Math.max(t.created_ms, now - 1500);
        session = { created: t.created_ms, turn: t.turn, rows: new Map(), since };
        changed = true;
      }
      // Once a hook arrives for this turn it owns the entire turn, even after expiry.
      if (events.some(e => e.app === "codex" && e.address === t.address && e.at >= session.since)) {
        if (session.rows.size) changed = true;
        session.rows.clear();
        session.reported = true;
      }
      if (!session.reported && (working || session.working)) {
        const pane = panes.find(p => p.terminal === t.address);
        const sample = samples.get(t.address);
        const reuse = working && sample && now >= sample.at && now - sample.at < 800 &&
          sample.created === t.created_ms && sample.turn === t.turn && sample.rows === t.rows &&
          sample.cols === t.cols && pane && pane.pane === sample.pane && !t.selection && !(pane.scroll?.from_bottom > 0);
        const tasks = reuse ? sample.tasks : markers(read, t, pane);
        for (const [role, ended, bounded] of tasks) {
          const entry = session.rows.get(role);
          if (!entry && !ended && bounded && working) {
            session.rows.set(role, { key: t.address + ".screen." + role, app: "codex", role, ended: false, at: now });
            changed = true;
          } else if (entry && ended && !entry.ended) {
            entry.at = now;
            entry.ended = true;
            changed = true;
          }
        }
      }
      session.working = working;
      for (const [role, row] of session.rows) {
        if (!row.ended && !working && ["idle", "done"].includes(t.report.state)) {
          session.rows.delete(role);
          changed = true;
        } else if (!row.expired && now - row.at >= (row.ended ? 20000 : 7200000)) {
          row.expired = true;
          changed = true;
        }
      }
      if (working || [...session.rows.values()].some(row => !row.expired)) next.set(t.address, session);
    }
    if (next.size !== this.sessions.size) changed = true;
    this.sessions = next;
    return changed;
  }

  forTerminal(t) {
    const session = this.sessions.get(t.address);
    if (!session || session.created !== t.created_ms) return [];
    return [...session.rows.values()].filter(row => !row.expired);
  }
}
