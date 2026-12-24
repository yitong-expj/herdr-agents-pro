// Updated: 2026-12-24 09:12
// Version: 2.1
// 2.1: share validated working screens synchronously with the task marker parser.
// 1.5: handle a compaction notice, a split status line and the pinned prompt gutter.
// 1.4: widen the overlap window only after a plausible opening is found.
// 1.3: follow long in-flight replies with bounded line fingerprints until completion.
// 1.2: accept the extra footer row seen on mini and reject ambiguous composer content.
// 1.1: recognize a completed Codex answer on the active screen, once per observed turn.

import { isCodex, statusFields } from "./codex-status.js";
import { reportText } from "./titles.js";

const prompt = /^›(?: |$)/u;
const worked = /^▸ Worked for (?:\d+h )?(?:\d+m )?<?\d+s(?:\s|$)/u;
const compacted = /^• Context compacted(?: · [a-zA-Z0-9]+)?$/u;
const tool = /^(?:Ran|Running|Explored|Edited|Added|Deleted|Called|Calling|Updated Plan|Searched|Reading|Viewed|Waiting|Opened|Working|Used|Reconnecting|Error|Interrupted|Thinking)\b/i;
const unsafe = /(?:https?:\/\/|(?:token|api[_ -]?key|secret|password|密码|密钥)\s*[:：=]|Bearer\s+\S+|sk-[\w-]{12,}|-----BEGIN |(?:^|\s)[A-Z_][A-Z0-9_]*=|[\x00-\x1f\u202a-\u202e\u2066-\u2069])/i;

function transcript(lines) {
  if (!lines || lines.some(line => line.includes("↓") || /New activity|Back to bottom/i.test(line))) return [];
  const end = lines.findLastIndex(line => prompt.test(line));
  if (end < 0 || end < lines.length - 7) return [];
  // Some layouts add a second line below the context meter.
  const footer = lines.findLastIndex((line, i) => i > end && i >= lines.length - 3 && i <= lines.length - 2 &&
    line.startsWith("  ") && statusFields(line.trim().split(/\s+·\s+/)).context != null);
  if (lines[end + 1]?.trim()) return [];
  if (footer !== end + 2) {
    // On narrow panes the model can sit one row above the context meter.
    const first = lines[end + 2];
    if (footer !== end + 3 || !first?.startsWith("  ") ||
        !statusFields(first.trim().split(/\s+·\s+/)).model) return [];
  }
  const gutter = /^ {8,}‹$/u.test(lines[0]) && prompt.test(lines[1]);
  return lines.slice(gutter ? 1 : 0, end);
}

function opening(line, agent, pane) {
  if (!/^• \S/u.test(line) || compacted.test(line)) return "";
  const raw = line.slice(2).trim();
  if (tool.test(raw) || unsafe.test(raw) || /^[>$#|{[\x60/~]/u.test(raw)) return "";
  const clean = reportText(agent, pane, raw);
  const sentence = clean.match(/^.*?(?:[。！？]|[.!?](?=\s|$)|$)/u)?.[0] ?? "";
  if (tool.test(sentence) || !/[\p{L}]/u.test(sentence)) return "";
  const chars = Array.from(sentence);
  return chars.length > 64 ? chars.slice(0, 63).join("") + "…" : sentence;
}

const marker = line => line.trim() && !line.startsWith("  ");

// The submitted prompt may have scrolled away. The work group and answer
// still have to be adjacent, with no later tool, interruption or new input.
export function replyPreview(lines, agent, pane) {
  const body = transcript(lines);
  const start = body.findLastIndex(line => prompt.test(line));
  const group = body.slice(start + 1);
  if (start < 0 && !worked.test(group.find(line => line.trim()) ?? "")) return "";
  const markers = group.filter(marker);
  if (!worked.test(markers[0])) return "";
  if (markers.length === 3 && compacted.test(markers[1])) return opening(markers[2], agent, pane);
  return markers.length === 2 ? opening(markers[1], agent, pane) : "";
}

// Retain only short-lived fingerprints of substantial continuation lines.
// A single recurring table heading or separator cannot establish continuity.
function fingerprints(lines) {
  return lines.filter(line => line.trim().length >= 6 && /[\p{L}\p{N}]/u.test(line)).map(line => {
    let hash = 2166136261;
    for (let i = 0; i < line.length; i++) hash = Math.imul(hash ^ line.charCodeAt(i), 16777619);
    return hash;
  });
}

function overlaps(previous, current) {
  // The last streaming row can be incomplete. Anchor near the end of the
  // previous sample and require three distinct, consecutive rows in order.
  for (let i = previous.length - 3; i >= Math.max(0, previous.length - 5); i--) {
    const [a, b, c] = previous.slice(i, i + 3);
    if (a === b || b === c || a === c) continue;
    if (current.some((v, j) => v === a && current[j + 1] === b && current[j + 2] === c)) return true;
  }
  return false;
}

function trackOpening(lines, agent, pane, previous, now, finished) {
  const body = transcript(lines);
  if (!body.length) return;
  const last = body.findLastIndex(marker);
  if (!finished && last >= 0 && body[last].startsWith("• ")) {
    const text = opening(body[last], agent, pane);
    if (!text || /^(?:我(?:会|先|将|来|正在)|接下来我|I(?:'ll|’ll| will| am going to)\b)/i.test(text)) return;
    const hashes = fingerprints(body.slice(last + 1));
    if (hashes.length >= 3) return { text, hashes, at: now };
    return;
  }
  // A clipped answer may have a sticky user prompt in row zero. Any other
  // top-level marker means the candidate no longer describes this output.
  if (!previous || now < previous.at || now - previous.at > 2500 ||
      (last !== -1 && !(last === 0 && prompt.test(body[0])))) return;
  const hashes = fingerprints(body.slice(last + 1));
  if (overlaps(previous.hashes, hashes)) return { text: previous.text, hashes, at: now };
}

function readScreen(readRows, terminal, agent, pane, limit) {
  if (!pane || pane.terminal !== agent.address || pane.scroll?.from_bottom > 0 || terminal.selection) return;
  const { address, rows } = terminal;
  if (!Number.isInteger(rows) || rows < 6) return;
  try {
    const total = readRows(address, 0, 0)?.total;
    if (!Number.isInteger(total) || total < rows) return;
    const count = Math.min(limit, rows);
    const view = readRows(address, total - count, count);
    if (view?.total !== total || view.rows.length !== count || view.rows.some(r => r.wrapped)) return;
    return view.rows.map(row => row.cells.map(c => c.text || " ").join("").trimEnd());
  } catch {
    return;
  }
}

// Never backfill idle sessions. Herdr increments turn on leaving working, even
// for a blocked turn. Only a direct transition to a finished state qualifies.
export class CodexReplies {
  constructor(readRows, onWorkingScreen) {
    this.onWorkingScreen = onWorkingScreen;
    this.readRows = readRows;
    this.entries = new Map();
    this.pending = false;
    this.working = false;
  }

  get(address) {
    return this.entries.get(address)?.preview;
  }

  observe(agents, terminals, now = Date.now()) {
    const byAddress = new Map(terminals.map(t => [t.address, t]));
    const next = new Map();
    this.pending = false;
    this.working = false;
    for (const a of agents) {
      if (!isCodex(a) || a.pane_name?.trim()) continue;
      const t = byAddress.get(a.address);
      if (t?.state !== "live" || t.report?.app !== "codex" ||
          !Number.isInteger(t.turn) || !Number.isFinite(t.created_ms)) continue;
      const old = this.entries.get(a.address);
      const entry = { created: t.created_ms, turn: t.turn, pane: a.pane };
      const same = old?.created === entry.created && old.pane === entry.pane;
      if (a.status === "working" && t.report.state === "working") {
        this.working = true;
        next.set(a.address, same && old.working && old.turn === t.turn ? old : { ...entry, working: true });
        continue;
      }
      if (!["idle", "done"].includes(a.status) || !["idle", "done"].includes(t.report.state) ||
          !same) continue;
      if (old.working && t.turn === old.turn + 1) {
        entry.candidate = old.candidate;
        entry.finished = now;
        next.set(a.address, entry);
        this.pending = true;
      } else if (!old.working && t.turn === old.turn) {
        next.set(a.address, old);
        if (old.finished != null) this.pending = true;
      }
    }
    this.entries = next;
  }

  capture(agents, terminals, panes, now = Date.now(), sample = false) {
    // Revalidate after the final screen paint. Never retry on a later scroll.
    this.observe(agents, terminals, now);
    let changed = false;
    this.pending = false;
    for (const [address, entry] of this.entries) {
      if (entry.working ? !sample : entry.finished == null) continue;
      if (!entry.working) {
        const age = now - entry.finished;
        if (age >= 0 && age < 150) { this.pending = true; continue; }
        delete entry.finished;
        if (age < 0 || age > 1800) { delete entry.candidate; continue; }
      }
      const terminal = terminals.find(t => t.address === address);
      const agent = agents.find(a => a.address === address);
      const pane = panes.find(p => p.pane === agent.pane);
      const limit = entry.working && !entry.candidate ? 24 : 64;
      const lines = readScreen(this.readRows, terminal, agent, pane, limit);
      if (entry.working) {
        if (lines) this.onWorkingScreen?.(terminal, pane, lines, now);
        entry.candidate = trackOpening(lines, agent, pane, entry.candidate, now, false);
        continue;
      }
      entry.preview = replyPreview(lines, agent, pane) ||
        trackOpening(lines, agent, pane, entry.candidate, now, true)?.text;
      delete entry.candidate;
      if (entry.preview) changed = true;
    }
    return changed;
  }
}
