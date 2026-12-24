// agents-pro/usage.js: the Usage block at the bottom of the Agents list, under Parked.
// Plan limits of Claude Code, Codex, Antigravity, Grok and Kimi, one group per agent, as the helper last fetched
// them (data/agents-pro/usage.json). On by default, until the person turns Usage off in Settings; macOS only.
// Updated: 2026-12-23 23:26
// Version: 3.1
// 3.1: skip polling the usage files while the window is hidden.
// 2.3: use detectUsageAgents so empty/all-disabled Usage messages only consider agents installed on this Mac.
// 2.2: support per-agent Usage switches (usageAgents), filter disabled agents from block and collapsed summary,
//      and export USAGE_NAMES / usageIcon for Settings.
// 2.1: passive relay tap display: always show error notes in red even when cached bars remain, fade bars on
//      error, treat expired passive windows as locally reset, and distinguish passive tap stale/tooltip text.
// 1.6: comment only: Usage is on by default (alerts.js 2.2).
// 1.5: checks the switch and usage.json every 0.5 s (was 2 s), so the block comes and goes with the Settings
//      switch; usage.json stays as a cache while Usage is off, so turning it on shows the last limits at once.
// 1.4: the time to a reset shows to the hour or minute (5d20h, 3h20m, 45m), in a wider column; the name
//      column is wider too, for "Sonnet" and "Month".
// 1.3: limits turn stale after the agent's own pace plus a minute (a relay is checked every 15 minutes), not
//      a flat 5 minutes; a relay's plan ("CRS relay") says in its tooltip how it is checked.
// 1.2: Antigravity instead of Gemini; a limit may name its group (Antigravity's "Gemini" and "Claude and
//      GPT"), shown as a small line above that group's limits.
// 1.1: first version.

import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, window } from "herdr";
import { mkdir, readFile, writeFile } from "fs/promises";
import { DIR, USAGE_AGENTS, detectUsageAgents, loadPrefs, supported } from "./alerts.js";

const ORDER = USAGE_AGENTS;
export const USAGE_NAMES = { claude: "Claude Code", codex: "Codex", antigravity: "Antigravity", grok: "Grok", kimi: "Kimi" };
// Program keys (and apps) Herdr gives each one, to tell which run in Herdr now.
const KEYS = { claude: ["claude", "claude-code"], codex: ["codex"], antigravity: ["antigravity", "agy"], grok: ["grok"], kimi: ["kimi"] };
// Herdr's own program icons, in its home folder; Grok's is one-color, so it takes the text color.
const ICONS = { claude: "icons/claude.svg", codex: "icons/codex.svg", antigravity: "icons/antigravity.svg", grok: "icons/grok.svg", kimi: "icons/kimi.svg" };
const TINTED = new Set(["grok"]);

export function usageIcon(id, t) {
  const live = agents().find(a => KEYS[id].includes(a.program?.key) && a.program?.icon);
  const path = live?.program.icon ?? ICONS[id];
  const tint = live ? live.program.tint : TINTED.has(id);
  return tint ? svg(path).size(14).flex_none().text_color(t.foreground) : image(path).size(14).flex_none();
}
// The status colors of the list: green, amber from 70% used, red from 90%.
const LEVEL = { ok: "#6B9A7A", warm: "#D4A036", hot: "#E63946" };
// Limits older than this (or than the agent's pace plus a minute, if longer; 15m for passive tap) fade.
const STALE = 5 * 60000;
const PASSIVE_STALE = 15 * 60000;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const levelOf = used => (used >= 90 ? LEVEL.hot : used >= 70 ? LEVEL.warm : LEVEL.ok);
const clamp = v => Math.max(0, Math.min(100, Number(v) || 0));
const capital = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
// 45m, 5h, 3d
function span(ms) {
  const m = Math.max(1, Math.round(ms / 60000));
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h}h` : `${Math.round(h / 24)}d`;
}
// Time left to a reset, rounded down: 45m, 3h20m, 5d20h (minutes dropped from a day on).
function until(ms) {
  const m = Math.max(1, Math.floor(ms / 60000));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h}h${m % 60}m` : `${h}h`;
  return h % 24 ? `${Math.floor(h / 24)}d${h % 24}h` : `${Math.floor(h / 24)}d`;
}
// "15:20" today, else "Thu 15:20"
function clock(ms) {
  const d = new Date(ms), now = new Date();
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return d.toDateString() === now.toDateString() ? hm : `${DAYS[d.getDay()]} ${hm}`;
}

// The block is open (default) or closed, as the person last left it.
function usageOpen() {
  try { return localStorage.getItem("usage.open") !== "0"; } catch { return true; }
}

export class UsagePanel {
  constructor(cx) {
    this.on = false;
    this.enabled = Object.fromEntries(ORDER.map(id => [id, true]));
    this.enabledKey = "";
    this.installed = null;
    this.installedKey = "";
    this.data = null;
    this.text = undefined;
    this.tick = 0;
    this.asked = 0;   // when "Check now" was last clicked
    this.waiting = false;
    this.poll(cx);
    cx.timer.every(500, cx => this.poll(cx));
  }

  // Every 0.5 s: is Usage on (the Settings dialog is another instance, so settings.json is read again),
  // and what did the helper last write. Redraws on a change, and every 30 s for the times.
  poll(cx) {
    if (this.busy || window()?.visible === false) return;
    this.busy = true;
    cx.spawn(async cx => {
      try {
        const p = await loadPrefs();
        const on = supported() && p.usage;
        const enabled = p.usageAgents;
        const enabledKey = ORDER.map(id => (enabled[id] ? "1" : "0")).join("");
        const tick = Math.floor(Date.now() / 30000);
        const installed = on && (this.installed === null || tick !== this.tick) ? await detectUsageAgents() : this.installed;
        const installedKey = (installed ?? []).join(",");
        let text = null;
        if (on) { try { text = await readFile(`${DIR()}/usage.json`, "utf8"); } catch {} }
        const waiting = Date.now() - this.asked < 6000;
        if (on === this.on && enabledKey === this.enabledKey && installedKey === this.installedKey && text === this.text && tick === this.tick && waiting === this.waiting) return;
        this.on = on;
        this.enabled = enabled;
        this.enabledKey = enabledKey;
        this.installed = installed;
        this.installedKey = installedKey;
        this.text = text;
        this.tick = tick;
        this.waiting = waiting;
        try { this.data = text ? JSON.parse(text) : null; } catch { this.data = null; }
        cx.notify();
      } finally { this.busy = false; }
    });
  }

  // Asks the helper to check every agent now (it keeps each one's shortest gap).
  refresh(cx) {
    this.asked = Date.now();
    this.waiting = true;
    cx.notify();
    cx.spawn(async () => {
      try {
        await mkdir(DIR(), { recursive: true });
        await writeFile(`${DIR()}/usage-refresh`, String(this.asked));
      } catch {}
    });
  }

  // One limit: its name, a bar of the share used, the share, and the time left until it resets.
  bar(t, id, i, w, now, faded, passive) {
    const expired = Boolean(passive && w.resetsAt && w.resetsAt <= now);
    const used = expired ? 0 : clamp(w.used);
    const left = w.resetsAt ? w.resetsAt - now : null;
    const dimRow = faded || expired;
    const tip = expired
      ? `${w.group ? `${w.group} ` : ""}${w.label}: reset ${clock(w.resetsAt)} (updates on next turn)`
      : `${w.group ? `${w.group} ` : ""}${w.label}: ${Math.round(used)}% used${w.resetsAt ? `, resets ${clock(w.resetsAt)}` : ""}`;
    return h_flex().id(`agents-usage-${id}-${i}`).h(18).pl(29).pr(8).gap(6).flex_none().items_center().text_size(11)
      .tooltip(tip)
      .child(div().w(40).flex_none().truncate().text_color(t.dim).child(w.label))
      .child(div().flex_1().min_w(0).h(4).rounded_full().bg(t.border).overflow_hidden()
        .child(div().h_full().w(`${used}%`).rounded_full().bg(levelOf(used)).when(dimRow, el => el.opacity(0.5))))
      .child(div().w(30).flex_none().text_right().text_color(dimRow ? t.dim : t.foreground).child(`${Math.round(used)}%`))
      .child(div().w(42).flex_none().text_right().text_color(t.dim)
        .child(left === null ? "" : expired ? "reset" : left <= 0 ? "now" : until(left)));
  }

  // One agent: icon, name, plan, a green dot while it runs in Herdr, the age of stale limits; its limits;
  // and a note when it has no limits to show or the last check failed.
  block(t, id, p, live, now) {
    const passive = Boolean(p.passive);
    const stale = Boolean(p.at) && (passive
      ? now - p.at > PASSIVE_STALE
      : now - p.at > Math.max(STALE, (Number(p.every) || 0) * 1000 + 60000));
    const faded = stale || Boolean(p.error);
    const windows = p.windows ?? [];
    const relay = /relay$/i.test(String(p.plan ?? ""));
    const plan = div().id(`agents-usage-${id}-plan`).min_w(0).truncate().text_size(11).text_color(t.dim).child(capital(String(p.plan)))
      .when(relay, el => el.tooltip(passive
        ? "Read passively from Claude Code responses through the local tap (no extra requests)"
        : "Read-only relay status (no extra messages sent)"));
    const head = h_flex().h(24).px(8).gap(7).flex_none().items_center()
      .child(usageIcon(id, t))
      .child(div().flex_none().text_size(12.5).text_color(t.foreground).child(USAGE_NAMES[id]))
      .when(Boolean(p.plan), el => el.child(plan))
      .child(div().flex_1())
      .when(stale, el => el.child(div().flex_none().text_size(10.5).text_color(t.dim).child(`${span(now - p.at)} ago`)))
      .when(live, el => el.child(h_flex().id(`agents-usage-${id}-live`).size(14).flex_none().items_center().justify_center()
        .tooltip("Running in Herdr").child(div().size(6).rounded_full().bg(LEVEL.ok))));
    // A limit that names its group gets that name above it once, where the group starts.
    const lines = windows.flatMap((w, i) => [
      ...(w.group && w.group !== windows[i - 1]?.group
        ? [div().pl(29).pr(8).pt(i ? 2 : 0).h(16).flex_none().text_size(10.5).text_color(t.dim).truncate().child(w.group)] : []),
      this.bar(t, id, i, w, now, faded, passive),
    ]);
    return v_flex().pb(4).flex_none().child(head)
      .children(lines)
      .when(Boolean(p.note), el => el.child(div().pl(29).pr(8).text_size(11).line_height("15px")
        .text_color(p.error ? t.blocked ?? LEVEL.hot : t.dim).child(p.note)));
  }

  rows(t) {
    if (!this.on) return [];
    const open = usageOpen();
    const all = this.data?.providers ?? {};
    const running = new Set(agents().flatMap(a => [a.program?.key, a.app]).filter(Boolean));
    const live = id => KEYS[id].some(k => running.has(k));
    // Agents running in Herdr first, then the rest, each in ORDER.
    const installed = this.installed ?? ORDER;
    const anyEnabled = installed.some(id => this.enabled[id]);
    const ids = ORDER.filter(id => this.enabled[id] && all[id]?.found).sort((a, b) => Number(live(b)) - Number(live(a)));
    const now = Date.now();
    const worst = ids.flatMap(id => {
      const p = all[id];
      return (p.windows ?? []).map(w => (p.passive && w.resetsAt && w.resetsAt <= now ? 0 : clamp(w.used)));
    }).reduce((top, v) => (top === null || v > top ? v : top), null);
    const check = h_flex().id("agents-usage-refresh").size(20).flex_none().items_center().justify_center().rounded(5)
      .tooltip("Check now")
      .when(this.waiting, el => el.opacity(0.4))
      .when(!this.waiting, el => el.cursor_pointer().hover(s => s.bg(t.hover).text_color(t.foreground)))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); if (!this.waiting) this.refresh(cx); })
      .child(svg("mods/agents-pro/icons/refresh.svg").size(12).flex_none());
    const header = h_flex().id("agents-usage").mt(4).h(30).px(8).gap(7).flex_none().items_center().rounded(7)
      .text_size(11.5).text_color(t.dim).hover(s => s.bg(t.hover)).cursor_pointer()
      .tooltip(open ? "Hide usage" : "Show usage")
      .on_click((_e, cx) => {
        try { localStorage.setItem("usage.open", open ? "0" : "1"); } catch {}
        cx.notify();
      })
      .child(svg("mods/agents-pro/icons/gauge.svg").size(13).flex_none())
      .child(div().font_medium().child("Usage"))
      .child(div().flex_1())
      .when(!open && worst !== null, el => el.child(div().text_color(levelOf(worst)).child(`${Math.round(worst)}%`)))
      .child(check)
      .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(13).flex_none());
    if (!open) return [header];
    const quiet = text => div().px(8).pb(4).text_size(11.5).line_height("16px").text_color(t.dim).child(text);
    if (this.installed && !this.installed.length) return [header, quiet("No Claude Code, Codex, Antigravity, Grok or Kimi on this Mac.")];
    if (!anyEnabled) return [header, quiet("No agents selected in Settings.")];
    if (!this.data) return [header, quiet("Checking…")];
    if (!ids.length) return [header, quiet("No Claude Code, Codex, Antigravity, Grok or Kimi on this Mac.")];
    return [header, ...ids.map(id => this.block(t, id, all[id], live(id), now))];
  }
}
