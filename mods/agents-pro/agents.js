// agents-pro/agents.js: Herdr's Agents list as a flat, priority-ordered inbox
// Order: waiting (blocked) > unread done > running (working) > read done (idle); same state: latest change first.
// Unread = Herdr's own "done" (finished while you were not looking); Herdr turns it into "idle" once you look.
// Modified from the sheet-side mod shipped with Herdr (Apache-2.0).
// Updated: 2026-12-26 14:07
// Version: 10.5
// 10.5: retry one repaint after native transitions and refresh when visibility returns.
// 10.4: age out native events in hidden windows without sampling terminal text.
// 10.3: hide cached remote counts when the owning Core goes offline.
// 10.2: keep counts legible on compact rows by moving age into the tooltip.
// 10.1: show native activity on its owner, reserving interactive rows for hc.
// 9.2: consume Core labels without inferring subagents from the screen.
// 9.1: keep screen observations separate from dedicated Codex lifecycle events.
// 8.2: share Codex task observations and recheck visibility after asynchronous hook reads.
// 8.1: sort by cached descendant priority without materializing hidden helper rows.
// 7.5: supply terminal lifetime and reported turn timestamps to subagent tracking.
// 7.4: sample visible local Codex task markers alongside the hook refresh.
// 7.3: label Antigravity children with the correct provider.
// 7.2: label internal tasks Subagent and avoid repeating the badge for unnamed roles.
// 7.1: show native Claude Code and Codex helpers under their owning terminal.
// 6.1: keep the focused row's accent stripe and tint visible through hover, including helpers and the rail.
// 5.5: sample visible-window Codex work every other reply timer tick.
// 5.4: capture one bounded Codex reply preview after an observed completion.
// 5.3: refresh parsed Codex footer fields for visible rows every three seconds.
// 5.2: reuse the terminal snapshot for agent messages in rows and tooltips.
// 5.1: use per-pane session titles in rows and tooltips, including the narrow rail.
// 4.2: the web-server badge is the globe alone (no port), however many ports; its tooltip has one line per
//      port with the address and the command that serves it.
// 4.1: a web-server badge after the project name (globe and ":5173", "+1" for more) when the agent or one
//      of its helpers has a program listening on a port (servers.js); its tooltip lists the addresses.
// 3.2: the Parked row always shows while there are agents, "Parked 0" included (no chevron, no click,
//      a tooltip says how to park).
// 3.1: "Parked" folder. A row's hover button parks an agent (core label agents-pro.parked, written with
//      hc label like a pin); parked agents leave the list for one folding row at its bottom, with the
//      most urgent state inside on it. They come back only by hand. Pins and parks share one writer.
// 2.1: exports cleanTitle for the notification cards (alerts.js).
// 1.4: removed sheet-side's status sections and "idle.open" (never reached: grouped mode groups by space);
//      helper rows always use the 70% status mark, in both sort modes.
// 1.3: license notice in the header; comments in English.
// 1.2: brand colors for every agent in Herdr's program table that has a hue of its own (amp, crush,
//      deepseek harness, gemini, kimi, kiro, pig added). Black/white brands and agents Herdr adds later
//      keep Herdr's icon on a neutral tile.
// 1.1: split out of a local sheet-side 0.1.20 clone. Agent icons now come from Herdr's own program
//      table (program.icon) on a brand-colored tile; no bundled brand logos.

import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appHome, agents, machines, terminals, terminalRows, panes, focused, spaces, hc, run, shared, setAgentOrder, window, layoutOptions } from "herdr";
import { NativeEvents, helperTree, urgency } from "./native.js";
import { FooterCache } from "./codex-status.js";
import { CodexReplies } from "./codex-replies.js";
import { titleResolver } from "./titles.js";

// Status colors
const PB = { blocked: "#E63946", working: "#D4A036", done: "#6B9A7A" };
// The web-server badge: teal, apart from the status colors and the accent of the machine badge.
const SERVER = "#2BA3A3";

// Brand tile colors by agent app / program key. The glyph is always Herdr's own program icon, so every
// agent Herdr knows shows its icon; this table only adds the colored tile. Colors come from the icon's own
// fill where it has one. Brands that sign in black or white (goose, grok, hermes, oh-my-pi) have no hue
// to borrow and stay on the neutral tile, like any agent missing here.
const BRANDS = {
  "claude-code": "#D97757", claude: "#D97757", codex: "#10A37F",
  cursor: "#EDE3D0", "cursor-agent": "#EDE3D0", copilot: "#B0A38A", "copilot-cli": "#B0A38A",
  cline: "#9F7CED", opencode: "#A8C09A", pi: "#D9A75F", qoder: "#7DA2FF", antigravity: "#78B7FF",
  amp: "#F34E3F", crush: "#FF388B", "dsh-tui": "#4D6BFE", gemini: "#8E75B2",
  kimi: "#1783FF", kiro: "#9046FF", pig: "#64BE9E",
};
const brandOf = a => BRANDS[a.app] ?? BRANDS[a.program?.key] ?? null;
export const groupedBySpace = () => shared("agents.sort") === "grouped";

function age(ms) {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

function appIcon(program, size, t) {
  if (!program?.icon) return null;
  return program.tint
    ? svg(program.icon).size(size).flex_none().text_color(t.foreground)
    : image(program.icon).size(size).flex_none();
}

function agentCell(t, id, selected, height, rail = false) {
  const cell = h_flex().id(id).h(height).flex_none().items_center();
  if (!selected) return cell.hover(s => s.bg(t.hover));
  // Keep the marker in the existing gutter so focus never shifts the icons or text.
  const inset = height === 46 ? 9 : 5;
  return cell.relative().bg(t.accent + "2E")
    .child(div().absolute().left(rail ? 0 : 2).top(inset).w(rail ? 2 : 3).h(height - 2 * inset).rounded_full().bg(t.accent));
}

// Status marks: waiting = red dot in a breathing ring; running = amber pixel ring;
// done = dark green disc with a mint check (idle = a done you have seen, faded).
// Pixel ring: N dots on a circle; a comet tail moves one dot every STEP ms, brightest at the head.
// frames() can swap text but not color, so each dot stacks one text layer per brightness step:
// layer d (d = 0 is the head) is lit in frame i when (i - j) mod N == d.
// All frames share one clock, so the whole ring stays in step.
const RING_N = 12, RING_STEP = 80;
const RING_ALPHA = ["", "B8", "7A", "4D"]; // head 100%, then about 72% / 48% / 30%; the length is the tail
const RING_FRAMES = Array.from({ length: RING_N }, (_, j) => RING_ALPHA.map((_, d) =>
  Array.from({ length: RING_N }, (_, i) => ((i - j + RING_N) % RING_N) === d ? "●" : " ")));

function mark(_t, status, compact = false) {
  const k = compact ? 0.7 : 1;
  const box = Math.round(22 * k);
  const slot = h_flex().w(box).h(box).flex_none().items_center().justify_center();
  if (status === "blocked") return slot.child(h_flex().size(Math.round(20 * k)).rounded_full().items_center().justify_center()
    .border(compact ? 2 : 3).border_color(PB.blocked + "59")
    .loop("opacity", { from: 0.55, to: 1, period: 1600 })
    .child(div().size(Math.round(10 * k)).rounded_full().bg(PB.blocked)));
  // working: 12 faint track dots, and over each one 4 text layers (one per brightness) that frames() lights
  // in turn. Stepping is the pixel look, so the ~30fps native animation never reads as stutter; it keeps
  // running when the window loses focus.
  if (status === "working") {
    const s = Math.round(19 * k), r = 6.5 * k, dot = 2 * k, cell = 6 * k, c = s / 2;
    const box = div().relative().w(s).h(s).flex_none();
    RING_FRAMES.forEach((layers, j) => {
      const a = -Math.PI / 2 + (2 * Math.PI * j) / RING_N, x = c + r * Math.cos(a), y = c + r * Math.sin(a);
      box.child(div().absolute().left(x - dot / 2).top(y - dot / 2).w(dot).h(dot).rounded_full().bg(PB.working + "40"));
      layers.forEach((list, d) => box.child(h_flex().absolute().left(x - cell / 2).top(y - cell / 2).w(cell).h(cell)
        .items_center().justify_center().text_size(3.4 * k).line_height(`${cell}px`)
        .text_color(PB.working + RING_ALPHA[d]).frames(list, RING_STEP).child(list[0])));
    });
    return slot.child(box);
  }
  // done = unread (Herdr turns it into idle once you focus the agent or its status changes): red dot on
  // the check's top-right corner. idle = read: the check fades.
  if (status === "done" || status === "idle") {
    const seen = status === "idle";
    return slot.relative().child(h_flex().size(Math.round(19 * k)).rounded_full().items_center().justify_center()
      .bg(seen ? "#2B46358C" : "#2B4635").border(1).border_color(seen ? "#8FD8A826" : "#8FD8A847")
      .child(svg("mods/agents-pro/icons/check.svg").size(Math.round(11 * k)).text_color(seen ? "#9FE0B48C" : "#9FE0B4")))
      .when(!seen, el => el.child(div().absolute().top(0).right(0).size(Math.round(6 * k)).rounded_full().bg(PB.blocked)));
  }
  return slot;
}

// Stop is a lifecycle event, not a successful outcome. Keep the two counts distinct.
function nativeHint(counts) {
  if (!counts) return "";
  const parts = [];
  if (counts.running) parts.push(counts.running + " running");
  if (counts.stopped) parts.push(counts.stopped + " stopped in the last 20s");
  return "Native subagents · " + parts.join(" · ");
}

function nativeBadge(t, counts) {
  return h_flex().flex_none().items_center().gap(5).px(4).h(15).rounded(4)
    .bg(t.accent + "14").text_size(11).line_height("14px").font_medium().text_color(t.foreground)
    .tooltip(nativeHint(counts))
    .when(counts.running > 0, el => el.child(h_flex().items_center().gap(3)
      .child(div().size(6).rounded_full().bg(PB.working)).child(String(counts.running))))
    .when(counts.stopped > 0, el => el.child(h_flex().items_center().gap(2)
      .child(svg("mods/agents-pro/icons/check.svg").size(11).text_color(PB.done)).child(String(counts.stopped))));
}

// Agent address -> helpers folded (true) or shown (false), as the person last chose. Read fresh
// each time: several copies of this mod share the store, and none may write over another's click.
function helperChoices() {
  try {
    const value = JSON.parse(localStorage.getItem("helpers.folded") ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
const saveHelperChoices = choices => localStorage.setItem("helpers.folded", JSON.stringify(choices));

// Core labels behind the two row flags. An empty value removes the label.
const FLAGS = { pin: "herdr.pinned", park: "agents-pro.parked" };

// The Parked folder is open ("1") or closed (default), as the person last left it.
function parkedOpen() {
  try { return localStorage.getItem("parked.open") === "1"; } catch { return false; }
}

export class AgentList {
  constructor(cx, persist) {
    this.persist = persist;
    this.folded = new Set();
    // Per flag: address -> the click not yet confirmed by the core, and rows with a write in flight.
    this.pending = { pin: new Map(), park: new Map() };
    this.writing = { pin: new Set(), park: new Set() };
    this.restoringPins = new Set();
    try { this.changed = JSON.parse(localStorage.getItem("agents.changed") ?? "{}"); }
    catch { this.changed = {}; }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};

    this.native = new NativeEvents(hc);
    if (persist) cx.timer.every(1000, cx => {
      const now = Date.now();
      const visible = !!window()?.visible;
      if (this.repaintNative || (visible && this.nativeVisible === false)) {
        this.repaintNative = false;
        cx.notify();
      }
      this.nativeVisible = visible;
      if (this.native.busy || (!visible && now - (this.lastNative ?? 0) < 5000)) return;
      this.lastNative = now;
      this.native.busy = true;
      cx.spawn(async cx => {
        try {
          const online = new Set(machines().filter(m => m.layout === "ready").map(m => m.name));
          const changed = await this.native.refresh(appHome() + "/data/agents-pro/native", Date.now(), terminals(), online);
          if (changed) {
            // Herdr can keep the previous frame if a render is interrupted.
            this.repaintNative = true;
            cx.notify();
          }
        } finally { this.native.busy = false; }
      });
    });
    this.footers = new FooterCache(terminalRows);
    this.replies = new CodexReplies(terminalRows);
    let sampleTick = false;
    if (persist) cx.timer.every(400, cx => {
      sampleTick = !sampleTick;
      const sample = sampleTick && this.replies.working && window()?.visible;
      if (!this.replies.pending && !sample) return;
      if (this.replies.capture(agents(), terminals(), panes(), Date.now(), sample)) cx.notify();
    });
    if (persist) cx.timer.every(3000, cx => {
      if (window()?.visible && this.footers.refresh()) cx.notify();
    });
    if (persist) cx.timer.every(30000, cx => { if (window()?.visible && agents().length) cx.notify(); });
  }

  restorePins(all) {
    const stored = localStorage.getItem("agents.pendingPins");
    if (!stored) return;
    let pins;
    try { pins = JSON.parse(stored); } catch { return; }
    if (!Array.isArray(pins) || !pins.length) return;

    const live = new Map(all.filter(terminal => terminal.state === "live").map(terminal => [terminal.address, terminal]));
    // The core's label is the confirmation, even if the write was sent earlier.
    const pending = pins.filter(address => {
      if (typeof address !== "string" || !address) return false;
      const terminal = live.get(address);
      if (!terminal || terminal.labels?.["herdr.pinned"]) {
        this.restoringPins.delete(address);
        return !terminal;
      }
      if (!this.restoringPins.has(address)) {
        this.restoringPins.add(address);
        run("terminal.pin", { terminal: address, pinned: true });
      }
      return true;
    });
    if (pending.length !== pins.length) localStorage.setItem("agents.pendingPins", JSON.stringify(pending));
  }

  // Set a row flag (pin or park). The row changes at once; the core label confirms it, and a failed
  // write puts the row back as soon as the call returns.
  writeFlag(kind, address, on, cx) {
    const pending = this.pending[kind], writing = this.writing[kind];
    const request = { on, accepted: false, visible: true };
    pending.set(address, request);
    this.hovered = null;
    cx.notify();
    // The feedback can expire while an older request still holds up this one.
    cx.timer.after(4000, cx => {
      if (pending.get(address) !== request) return;
      request.visible = false;
      if (request.accepted) pending.delete(address);
      cx.notify();
    });

    // A pin uses the same core label as terminal.pin, with a result we can check.
    // Serialize clicks on one row so a slow write cannot overwrite a newer one.
    if (writing.has(address)) return;
    writing.add(address);
    cx.spawn(async cx => {
      try {
        for (let next = pending.get(address); next; next = pending.get(address)) {
          let accepted = false;
          try {
            const result = await hc(["label", address, `${FLAGS[kind]}=${next.on ? "1" : ""}`]);
            accepted = result.code === 0;
          } catch {}
          if (pending.get(address) !== next) continue;
          if (accepted && next.visible) next.accepted = true;
          else pending.delete(address);
          cx.notify();
          break;
        }
      } finally {
        writing.delete(address);
      }
    });
  }

  // What a row shows for a flag: the unconfirmed click while it is fresh, else the core's value.
  flag(kind, address, actual) {
    const request = this.pending[kind].get(address);
    if (!request?.visible) return actual;
    if (request.accepted && actual === request.on) {
      this.pending[kind].delete(address);
      return actual;
    }
    return request.on;
  }

  rowButton(t, id, icon, label, action) {
    return div().id(id).p(2).rounded(4).flex_none().text_color(t.dim).cursor_pointer()
      .hover(s => s.bg(t.hover).text_color(t.foreground)).tooltip(label)
      .on_click((_e, cx) => { cx.stop_propagation(); action(cx); })
      .child(svg(`mods/workspace-chrome/${icon}.svg`).size(13));
  }

  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const status = a.status === "done" ? "idle" : a.status;
      const previous = this.changed[a.address];
      if ((previous?.s ?? previous?.status) === status) continue;
      this.changed[a.address] = { s: status, at: now };
      dirty = true;
    }
    if (!dirty) return;
    const addresses = new Set(list.map(a => a.address));
    for (const [address, entry] of Object.entries(this.changed)) {
      if (!addresses.has(address) && now - entry.at > 30 * 86400000) {
        delete this.changed[address];
      }
    }
    // A fold outlives its agent only as long as the agent's age record does.
    if (this.persist) {
      const choices = helperChoices();
      const stale = Object.keys(choices).filter(a => !addresses.has(a) && !(a in this.changed));
      if (stale.length) { for (const a of stale) delete choices[a]; saveHelperChoices(choices); }
    }
    if (this.persist) localStorage.setItem("agents.changed", JSON.stringify(this.changed));
  }

  row(t, a, session, members, now, counts, folded, forced, width) {
    const compact = Boolean(counts) && width < 240;
    const toggle = (_e, cx) => {
      cx.stop_propagation();
      saveHelperChoices({ ...helperChoices(), [a.address]: !folded });
      cx.notify();
    };
    const duration = age(now - this.changed[a.address].at);
    const machine = a.address.includes("/") ? a.address.split("/")[0] : null;
    const pic = appIcon(a.program, 16, t);
    const project = a.space_name || a.program?.name || a.app || "Agent";
    const muted = a.status === "idle" && !a.focused;
    const helperStatus = members.reduce((top, kid) => urgency(kid.status) > urgency(top) ? kid.status : top, null);
    // Icon tile: brand color at ~11% fill + 45% border, Herdr's program icon on it; unknown agents get a plain tile
    const brand = brandOf(a);
    const served = this.servers?.ports([a.address, ...members.map(m => m.terminal.address)]) ?? [];
    const tile = h_flex().id(`agent-icon-${a.address}`).size(28).flex_none().items_center().justify_center().rounded(7)
      .bg(brand ? brand + "1C" : t.background).border(1).border_color(brand ? brand + "73" : t.border)
      .child(pic ?? div().text_size(11).text_color(t.dim).child((a.program?.name ?? "?").slice(0, 1)))
      .when(members.length > 0 && !forced, icon => icon.on_click(toggle));
    return agentCell(t, `agent-${a.address}`, a.focused, 46).px(compact ? 5 : 8).gap(compact ? 5 : 9).rounded(8).cursor_pointer()
      .when(!a.focused && a.status === "blocked", el => el.bg(PB.blocked + "24"))
      .tooltip([a.space_name, session, machine, compact && duration, nativeHint(counts)].filter(Boolean).join(" · "))
      .on_hover((over, cx) => {
        if (over) this.hovered = a.address;
        else if (this.hovered === a.address) this.hovered = null;
        cx.notify();
      })
      .on_click(() => run("pane.focus", { pane: a.pane }))
      .child(mark(t, a.status))
      .child(tile)
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(h_flex().min_w(0).items_center().gap(5)
          .child(div().min_w(0).truncate().font_medium().text_color(muted ? t.muted : t.foreground).child(project))
          // Remote machine name as a badge: faint accent fill and a thin border
          .when(Boolean(machine), el => el.child(div().flex_none().px(5).rounded(4).border_1().border_color(t.accent + "66")
            .bg(t.accent + "26").text_size(10).font_medium().line_height("14px").text_color(t.accent).child(machine)))
          .when(served.length > 0, el => el.child(this.serverBadge(a, served))))
        .child(h_flex().min_w(0).items_center().gap(5)
          .when(Boolean(counts), el => el.child(nativeBadge(t, counts)))
          .when(!compact || width >= 195, el => el.child(div().min_w(0).truncate().text_size(11.5)
            .text_color(a.focused ? t.muted : t.dim).child(session)))))
      .when(members.length > 0, el => el.child(h_flex().id(`helper-fold-${a.address}`).gap(2).flex_none().items_center()
        .text_size(11.5).text_color(folded ? t[helperStatus] ?? t.dim : t.dim)
        .when(!forced, btn => btn.h(18).px(3).rounded(4).cursor_pointer()
          .hover(s => s.bg(t.hover).text_color(t.foreground))
          .on_click(toggle).tooltip(folded ? "Show helpers" : "Hide helpers"))
        .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(11))
        .when(folded, btn => btn.child(String(members.length)))))
      // Hover: park / move back, and (outside the folder) pin / unpin
      .when(this.hovered === a.address, el => el.child(h_flex().gap(1).flex_none().items_center()
        .child(this.rowButton(t, `park-${a.address}`, "archive", a.parked ? "Move back to the list" : "Park",
          cx => this.writeFlag("park", a.address, !a.parked, cx)))
        .when(!a.parked, el => el.child(this.rowButton(t, `pin-${a.address}`, a.pinned ? "pin-off" : "pin",
          a.pinned ? "Unpin" : "Pin to the top", cx => this.writeFlag("pin", a.address, !a.pinned, cx))))))
      .when(!compact && this.hovered !== a.address, el => el.child(div().flex_none().text_size(11.5).text_color(t.dim).child(duration)));
  }

  // Web servers the agent (or a helper) started: a teal badge with only a globe, however many there are.
  // The tooltip has the details, one line per port: its addresses and the command that serves it.
  serverBadge(a, served) {
    const where = s => s.hosts.map(h => (h === "*" || h === "0.0.0.0" || h === "::" ? `*:${s.port}` : `${h.includes(":") ? `[${h}]` : h}:${s.port}`)).join(", ");
    return h_flex().id(`agent-servers-${a.address}`).h(16).px(4).flex_none().items_center().rounded(4).border_1()
      .border_color(SERVER + "66").bg(SERVER + "26").text_color(SERVER)
      .tooltip(served.map(s => `${where(s)}  ·  ${s.command ?? s.name}`).join("\n"))
      .child(svg("mods/agents-pro/icons/globe.svg").size(10).flex_none());
  }

  subRow(t, parent, { terminal: k, status, lines }, shown, listed, counts) {
    const selected = k.address === shown;
    const pic = appIcon(k.program, 14, t);
    const name = k.name || k.template || k.program?.name || k.app || "Agent";
    const id = `helper-${parent}-${k.address}`;
    return agentCell(t, id, selected, 26).pl(28).pr(8).rounded(7).cursor_pointer()
      .on_click(() => run(listed.has(k.address) ? "pane.focus" : "terminal.peek", { terminal: k.address }))
      .children(lines.map(line => div().self_start().mt(-4).w(9).h(17).mr(4).flex_none()
        .when(Boolean(line), el => el.border_l(1.5).border_color(t.input))
        .when(line === "└" || line === "├", el => el.border_b(1.5).rounded_bl(6))))
      .when(Boolean(pic), el => el.child(div().mr(8).child(pic)))
      .child(div().flex_1().min_w(0).truncate().text_color(selected ? t.foreground : t.muted).child(name))
      .when(Boolean(counts), el => el.child(div().mr(5).flex_none().child(nativeBadge(t, counts))))
      .child(mark(t, status, true));
  }

  rows(t, rail, width) {
    const all = terminals();
    if (this.persist) this.restorePins(all);
    const labels = new Map(all.map(k => [k.address, k.labels ?? {}]));
    const list = agents().map(agent => ({ ...agent,
      pinned: this.flag("pin", agent.address, agent.pinned),
      parked: this.flag("park", agent.address, Boolean(labels.get(agent.address)?.[FLAGS.park])) }));
    const listed = new Map(list.map(a => [a.address, a.status]));
    const helpers = helperTree(all, listed, this.native);
    const now = Date.now();
    this.track(list, now);
    const top = list.filter(a => rail || a.pinned || !helpers.nested.has(a.address)).map(a => ({ agent: a, state: helpers.priority(a) }));
    const byPriority = !groupedBySpace();
    if (byPriority) top.sort((a, b) => urgency(b.state) - urgency(a.state)
      || this.changed[b.agent.address].at - this.changed[a.agent.address].at
      || b.agent.seq - a.agent.seq);
    // Parked agents leave the list for the folder at its bottom, pinned or not.
    const parked = top.filter(item => item.agent.parked);
    const pinned = top.filter(item => item.agent.pinned && !item.agent.parked);
    const rest = top.filter(item => !item.agent.pinned && !item.agent.parked);

    const ordered = [...pinned, ...rest];
    // Agent keys reach parked agents last, in the folder's order.
    setAgentOrder([...ordered, ...parked].map(({ agent }) => agent.address));
    this.replies.observe(list, all);
    const titleFor = titleResolver(list, panes(), spaces(), all, this.footers.reader(), this.replies);
    // A fixed cell centered in the rail: the rail is wider where window buttons sit above it.
    if (rail) return ordered.map(({ agent: a }, i) => h_flex().flex_none().justify_center().child(
      agentCell(t, `agent-${a.address}`, a.focused, 26, true).w(36).px(1).gap(3).rounded(6)
      .tooltip([a.space_name, titleFor(a), nativeHint(helpers.counts(a.address))].filter(Boolean).join(" · ")).on_click(() => run("pane.focus", { pane: a.pane }))
      .child(h_flex().flex_1().min_w(0).justify_end().child(appIcon(a.program, 15, t) ?? div().text_color(a.focused ? t.foreground : t.muted).child(String(i + 1))))
      .child(mark(t, a.status, true))));

    const shown = focused()?.agent;
    const choices = helperChoices();
    const expand = ({ agent: a }) => {
      const kids = helpers.get(a.address);
      const forced = kids.some(k => k.status === "blocked");
      // Until the person chooses, the layout's option decides; a helper that needs you always shows.
      const folded = (choices[a.address] ?? layoutOptions().helpers === "folded") && !forced;
      return [this.row(t, a, titleFor(a), kids, now, helpers.counts(a.address), folded, forced, width),
        ...(folded ? [] : kids.map(k => this.subRow(t, a.address, k, shown, listed, helpers.counts(k.terminal.address))))];
    };
    // The Parked folder: one row with the count and the most urgent state inside (a read done shows
    // nothing), open or closed as last left. Nothing comes out by itself, so the row carries the news.
    // It shows whenever there are agents, empty too, so the place to park is always in sight.
    const folder = () => {
      if (!top.length) return [];
      const empty = parked.length === 0;
      const open = parkedOpen() && !empty;
      const urgent = parked.reduce((top, { state }) => urgency(state) > urgency(top) ? state : top, null);
      const header = h_flex().id("agents-parked").mt(4).h(30).px(8).gap(7).flex_none().items_center().rounded(7)
        .text_size(11.5).text_color(t.dim)
        .when(urgent === "blocked", el => el.bg(PB.blocked + "24"))
        .tooltip(empty ? "Hover a row and click its box icon to park it here"
          : open ? "Hide parked agents" : "Show parked agents")
        .when(!empty, el => el.hover(s => s.bg(t.hover)).cursor_pointer()
          .on_click((_e, cx) => {
            try { localStorage.setItem("parked.open", open ? "0" : "1"); } catch {}
            cx.notify();
          }))
        .child(svg("mods/workspace-chrome/archive.svg").size(13).flex_none())
        .child(div().font_medium().child("Parked"))
        .child(div().opacity(0.8).child(String(parked.length)))
        .child(div().flex_1())
        .when(Boolean(urgent) && urgent !== "idle", el => el.child(mark(t, urgent, true)))
        .when(!empty, el => el.child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(13).flex_none()));
      return [header, ...(open ? parked.flatMap(expand) : [])];
    };

    // Priority order: one flat list, no group headers (pinned agents still lead)
    if (byPriority) return [...ordered.flatMap(expand), ...folder()];

    // Grouped by space: Pinned first, then one group per space; a header click folds it for the session.
    const groups = pinned.length ? [{ id: "pinned", label: "Pinned", members: pinned }] : [];
    for (const item of rest) {
      const id = `space-${item.agent.space}`;
      if (groups.at(-1)?.id === id) groups.at(-1).members.push(item);
      else groups.push({ id, label: item.agent.space_name, members: [item] });
    }
    return groups.flatMap(({ id, label, members }) => {
      const open = !this.folded.has(id);
      const top = members.reduce((top, { agent }) => urgency(agent.status) > urgency(top) ? agent.status : top, null);
      const header = h_flex().id(`agent-section-${id}`).mt(4).h(26).px(8).gap(7).flex_none().items_center().text_size(11.5)
        .text_color(t.dim).child(div().font_medium().truncate().child(label))
        .when(!open, el => el.child(div().text_color(t.dim).child(String(members.length))))
        .rounded(7).hover(s => s.bg(t.hover)).cursor_pointer()
        .on_click((_e, cx) => {
          if (open) this.folded.add(id);
          else this.folded.delete(id);
          cx.notify();
        })
        .child(div().flex_1())
        .when(!open && top && top !== "idle", el => el.child(mark(t, top, true)))
        .when(!open, el => el.child(svg("mods/workspace-chrome/chevron-right.svg").size(13).text_color(t.dim)));
      return [header, ...(open ? members.flatMap(expand) : [])];
    }).concat(folder());
  }
}
