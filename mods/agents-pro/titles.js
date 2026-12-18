// agents-pro/titles.js: session text shared by the inbox and notification cards.
// Updated: 2026-12-18 23:31
// Version: 1.7
// 1.7: allow a current Codex reply in the list only, after names and reports.
// 1.6: show blocking reasons and Codex status before the branch. Never append terminal IDs.
// 1.5: skip acknowledgment prefixes and reports from a different state.
// 1.4: prefer a short, useful message or title from this terminal's current root report.
// 1.3: strip Codex activity and project fields around a thread name.
// 1.2: recognize resume commands and launchers with flags after a subcommand.
// 1.1: prefer explicit names and useful terminal titles, then a distinct branch or terminal ID.

import { isCodex, isStatusField, statusFields } from "./codex-status.js";

// Keep paths intact until we can reject them. Preserve emoji and opening punctuation in actual titles.
const prefix = /^(?:\[ [!.] \] |[✋⏳]\uFE0F?(?=\s)|(?!(?:\p{Emoji}\uFE0F|[#*]\u20E3))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}~/.\\])+/u;
const path = /^(?:~(?:[/\\]|$)|\.{1,2}[/\\]|[/\\]|[a-z]:[/\\]|\S+@\S+:)/i;
const placeholder = /^(?:\d+|untitled|new (?:chat|session|conversation)|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i;
const genericBranch = /^(?:main|master|develop|development|trunk|head|default)$/i;
const launcher = /^(?:agy|antigravity|codex|claude|claude-code|gemini|opencode|grok|kimi)(?:\.exe)?\s+(?:resume(?:\s|$)|(?:\w+\s+)?-\S)/i;

function liveTitle(a, pane, title, metrics) {
  const cwdName = pane?.cwd?.split(/[/\\]/).pop();
  let text = (title ?? "").trim().replace(prefix, "").trim();
  if (isCodex(a)) {
    const parts = text.split(" | ");
    if (/^(?:action required|working|idle|done)$/i.test(parts[0])) parts.shift();
    if (parts.length > 1 && [a.space_name, cwdName].includes(parts[parts.length - 1])) parts.pop();
    if (metrics) Object.assign(metrics, statusFields(parts));
    text = parts.filter(part => !isStatusField(part) && part !== a.space_name && part !== cwdName &&
      part !== pane?.branch && part !== "Codex").join(" | ").trim();
  }
  if (!text || path.test(text) || placeholder.test(text) || launcher.test(text)) return "";
  const lower = text.toLowerCase();
  if ([cwdName, a.space_name, a.address, a.address.split("/").pop(), a.app, a.program?.name, a.program?.key]
    .some(value => value && value.toLowerCase() === lower)) return "";
  return lower === "agy" ? "" : text;
}

// A report may contain Markdown or an excerpt of the reply. Keep a single plain-text line.
const greeting = /^(?:好的?|收到|明白了?|了解了?|ok(?:ay)?|sure|got it|understood)(?:[，,。!！.…]+\s*|$)/i;
const acknowledgment = /^我(?:这就|马上|现在)?来(?:处理|看看|检查|执行|操作|解决)(?:一下)?(?:[。！!… .]+|$)/;
const generic = /^(?:working|thinking|running|idle|done|completed|处理中|思考中|已完成)[.!！。… ]*$/i;

export function reportText(a, pane, value) {
  if (typeof value !== "string" || !value) return "";
  const plain = value.slice(0, 1024)
    .replace(/\x1b\[[0-9;]*m/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/^```[^\n]*(?:\n[\s\S]*?(?:\n```|$))?/gm, " ")
    .replace(/^\s*(?:#{1,6}|>|[-+*])\s+/gm, "")
    .replace(/!?\[([^\]\n]+)\]\([^\n)]*\)/g, "$1")
    .replace(/\*\*|__|~~|`/g, "")
    .replace(/[\s\x00-\x1f\x7f]+/g, " ").trim();
  const text = liveTitle(a, pane, plain.replace(greeting, "").replace(acknowledgment, ""));
  if (!text || generic.test(text)) return "";
  const chars = Array.from(text);
  return chars.length > 120 ? chars.slice(0, 119).join("") + "…" : text;
}

// Build once per snapshot. Same-named spaces can hold different sessions of the same project.
export function titleResolver(agents, panes, spaces, terminals = [], footer, replies) {
  const reports = new Map(terminals.map(t => [t.address, t.report]));
  const byPane = new Map(panes.map(p => [p.pane, p]));
  const tabs = new Map(spaces.flatMap(s => s.tabs.map(t => [t.id, t])));
  const tabCounts = new Map();
  const branches = new Map();
  const branchKey = (a, branch) => JSON.stringify([a.address.split("/").slice(0, -1), a.space_name, branch]);
  for (const a of agents) {
    tabCounts.set(a.tab, (tabCounts.get(a.tab) ?? 0) + 1);
    const branch = byPane.get(a.pane)?.branch;
    if (branch) {
      const key = branchKey(a, branch);
      branches.set(key, (branches.get(key) ?? 0) + 1);
    }
  }

  return a => {
    const pane = byPane.get(a.pane);
    const tab = tabs.get(a.tab);
    const namedPane = a.pane_name?.trim() || pane?.name?.trim();
    if (namedPane) return namedPane;
    if (tab?.named && tabCounts.get(a.tab) === 1 && tab.name.trim()) return tab.name.trim();
    const report = reports.get(a.address);
    // Reading a finished agent changes the app's status to idle while the core still reports done.
    if (report && (!a.app || !report.app || a.app === report.app) &&
        (!a.status || !report.state || a.status === report.state || (a.status === "idle" && report.state === "done"))) {
      const label = reportText(a, pane, report.msg) || reportText(a, pane, report.title);
      if (label) return label;
      if (a.status === "blocked") {
        if (report.kind === "permission") return "等待授权";
        if (report.kind === "question") return "等待回答";
        if (report.kind === "auth") return "等待登录";
      }
    }
    const metrics = isCodex(a) ? {} : null;
    if (metrics && (a.status === "idle" || a.status === "done")) {
      const reply = replies?.get(a.address);
      if (reply) return reply;
    }
    const live = liveTitle(a, pane, a.title || pane?.title, metrics);
    if (live) return live;
    if (metrics) {
      const info = { ...footer?.(a.address), ...metrics };
      const status = [info.tasks || info.model, info.context].filter(Boolean).join(" · ");
      if (status) return status;
    }
    const branch = pane?.branch;
    if (branch && !genericBranch.test(branch) && branch !== a.space_name && branches.get(branchKey(a, branch)) === 1) return branch;
    return a.program?.name || a.app || "Agent";
  };
}
