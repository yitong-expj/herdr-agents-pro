// agents-pro/main.js: the Agents list block (Agents part of Herdr's sheet-side, on its own)
// Modified from the sheet-side mod shipped with Herdr (Apache-2.0).
// Updated: 2026-12-26 15:09
// Version: 8.9
// 8.9: leave Codex launches to the Herdr menu and keep sort and settings in the header.
// 8.8: distinguish the remote reminder from the retired local installer prompt.
// 8.7: restore the event reminder below the header, with a direct action and dismissal.
// 8.6: wrap setup reminders before displacing existing header controls.
// 8.5: open actionable remote status directly from the Agents header.
// 8.4: resume explicitly authorized remote setup after reconnect.
// 8.3: seed Settings with observed launcher changes while Herdr caches its menu.
// 8.2: share local client changes with Usage and the Codex launcher.
// 8.1: pass the actual sidebar width to the owner rows.
// 7.1: offer a dedicated Codex tab in the current local space without changing launch defaults.
// 6.2: leave subagent setup to installation, with no runtime prompts or trust polling.
// 6.1: add a dismissible Codex subagent hook reminder and review guide.
// 5.3: call openOverlay synchronously in gear on_click (using cached usage.installed for height) so clicks never drop.
// 5.2: size Settings dialog to match the number of locally installed Usage agents and pass foundAgents.
// 5.1: the Settings dialog is 790 / 750 for the per-agent Usage switch grid.
// 4.5: the Settings dialog is 680 / 640 (measured) for the one-sentence note at its bottom.
// 4.4: the Settings dialog is back to 736 / 686: the "Web servers" group and its note are gone.
// 4.3: a ServerWatch (servers.js) feeds the list's web-server badges; the Settings dialog is 132 taller
//      (868 / 828, measured) for the "Web servers" group and the longer note at its bottom.
// 4.2: the Settings dialog is 16 taller (736 / 686) for the longer note at its bottom (relays).
// 4.1: the Usage block (usage.js) under the list, after Parked, while Usage is on; the Settings dialog
//      is 80 taller (720 / 670) for its switch.
// 3.1: also Herdr's toast mod: opened with toast props (a layout's root "toast": "agents-pro"), it draws
//      the notice with Toast (toast.js), which drops an agent's notice while a card shows it. The
//      Settings dialog is 640 tall (was 590) while the layout doesn't use it, for the line that says so.
// 2.6: Settings dialog 590 tall (was 500), for the separate "Shortcuts in Herdr" group.
// 2.5: Settings dialog 500 tall (was 440), for three shortcut rows.
// 2.4: the watcher runs whatever window() says at init (it isn't known yet at Herdr's start); the
//      watcher checks the platform and starts the helper on its first poll.
// 2.3: reads the saved settings (settings.json) before deciding to start the helper.
// 2.2: Settings dialog 440 tall (was 470: empty space at the bottom).
// 2.1: a gear in the header opens Settings (notification cards and a global shortcut, macOS); the same
//      mod draws that dialog when opened with props { settings: true }. Each shown list polls the
//      agents once a second for cards, and starts the helper when either feature is on.
// 1.2: license notice in the header.
// 1.1: split out of a sheet-side 0.1.20 clone; only the "agents" part is kept (spaces, top bar,
//      footer and menus stay with sheet-side). Layout use: { "mod": "agents-pro" } in the agents block.

import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, layout, openOverlay, props, theme } from "herdr";
import { AgentList, groupedBySpace } from "./agents.js";
import { Watcher, inventory, supported, watchClients } from "./alerts.js";
import { Settings, toastHint } from "./settings.js";
import { Toast, isToast } from "./toast.js";
import { UsagePanel } from "./usage.js";
import { RemoteHooks } from "./remote.js";
import { ServerWatch } from "./servers.js";
import { SIDEBAR, DEFAULT_SIDEBAR_WIDTH, expanded, findNode, toggleSidebar } from "./sidebar.js";

const icon = (name, size) => svg(`mods/workspace-chrome/${name}.svg`).size(size).flex_none();

export default class AgentsPro extends View {
  init(_props, cx) {
    if (isToast(props())) { this.toast = new Toast(cx); return; }
    if (props()?.settings) { this.settings = new Settings(cx); return; }
    this.agents = new AgentList(cx, !checking());
    if (checking()) return;
    this.remotes = new RemoteHooks(cx);
    this.watcher = new Watcher();
    cx.timer.every(1000, () => this.watcher.poll());
    this.usage = new UsagePanel(cx);
    watchClients(cx, installed => {
      this.usage.installed = installed;
    }, true);
    this.agents.servers = new ServerWatch(cx);
  }

  button(t, id, glyph, label, action) {
    return h_flex().id(id).size(26).flex_none().items_center().justify_center().rounded(7)
      .text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip(label)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action).child(icon(glyph, 15));
  }

  // "Agents 12": the window has no status row to count them. Grouped by space, no
  // "Needs you" group says how many need you, so the heading does.
  title(t) {
    const list = agents();
    const needs = groupedBySpace() ? list.filter(a => a.status === "blocked").length : 0;
    return h_flex().min_w(0).gap(6).items_center().child("Agents")
      .when(list.length > 0, el => el.child(div().text_color(t.dim).opacity(0.8).child(String(list.length))))
      .when(needs > 0, el => el.child(div().text_color(t.blocked).child(`${needs} ${needs === 1 ? "needs" : "need"} you`)));
  }

  reminder(t, rows, narrow, open) {
    const row = rows[0];
    const more = rows.length - 1;
    const event = row.name + " · " + row.text;
    const action = more ? "View all " + rows.length + " machines ›" : "Manage hooks ›";
    const dismiss = (_e, cx) => cx.spawn(cx => this.remotes.run(row.name, "mute", row.id, cx));
    const mark = h_flex().size(15).flex_none().rounded_full().justify_center().items_center()
      .border(1).border_color("#B98422").bg("#E1A83B26").text_size(11).font_medium().child("!");
    if (narrow) return h_flex().id("agents-pro-remote-reminder").flex_none().py(5).justify_center()
      .cursor_pointer().tooltip(event).on_click(open).child(mark);
    return h_flex().flex_none().mx(10).mt(3).mb(5).p(7).gap(5).items_center()
      .rounded(7).border(1).border_color("#D59E3159").bg("#D59E3112")
      .child(h_flex().id("agents-pro-remote-reminder").flex_1().min_w(0).gap(6).cursor_pointer()
        .tooltip(event).on_click(open).child(mark)
        .child(v_flex().flex_1().min_w(0).gap(4)
          .child(div().text_size(12).line_height("16px").font_medium().truncate().child(event))
          .child(div().text_size(12).line_height("16px").text_color(t.accent).child(action))))
      .child(h_flex().id("agents-pro-remote-dismiss").size(22).flex_none().items_center().justify_center()
        .rounded(5).cursor_pointer().text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
        .tooltip("Dismiss reminders for " + row.name).on_click(dismiss).child("✕"));
  }

  render() {
    const t = theme();
    if (this.toast) return this.toast.render(t);
    if (this.settings) return this.settings.render(t);
    const node = findNode(layout(), SIDEBAR.id);
    const width = node?.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
    const narrow = !expanded(width);
    const grouped = groupedBySpace();
    // The sort menu is the shipped agents mod's popup; both lists read the same "agents.sort".
    const sort = this.button(t, "agents-pro-sort", grouped ? "layers" : "clock",
      `Sort agents: ${grouped ? "Grouped by space" : "Priority"}`,
      () => openOverlay({ mod: "agents", kind: "popup", width: 200, height: 140, props: { sortMenu: true } }));
    const rows = this.remotes?.list() ?? [];
    const pending = rows.filter(row => row.attention);
    const open = (remote = false) => {
      const found = this.usage?.installed;
      const pairs = found ? Math.ceil(found.length / 2) : 2;
      const extra = !supported() ? 0 : pairs ? 8 + pairs * 30 + (pairs - 1) * 6 : 24;
      openOverlay({
        mod: "agents-pro",
        kind: "dialog",
        width: 460,
        height: remote ? Math.min(640, 218 + rows.length * 138) : (toastHint() ? 680 : 640) + extra,
        props: { settings: true, remote, files: inventory.files, machines: [...(this.remotes?.rows ?? [])] },
      });
    };
    const gear = this.button(t, "agents-pro-settings", "settings", "Agents Pro settings", () => open());
    return v_flex().size_full().min_h(0).text_size(13)
      .when(!narrow, el => el.child(h_flex().h(30).flex_none().px(8).mx(8).mt(6).items_center().justify_between()
        .text_size(11.5).font_medium().text_color(t.dim).child(this.title(t))
        .child(h_flex().gap(2).items_center().child(sort).child(gear))))
      .when(pending.length > 0, el => el.child(this.reminder(t, pending, narrow, () => open(true))))
      .when(!narrow && agents().length === 0, el => el.child(div().px(16).text_size(12).line_height("18px").text_color(t.dim)
        .tooltip("Older versions and agents inside tmux may not report it.")
        .child("Agents show up here once they report their status.")))
      .child(v_flex().id("agents-pro-list").flex_1().min_h(0).px(narrow ? 0 : 8)
        .overflow_y_scrollbar().mode("hover")
        .children([...this.agents.rows(t, narrow, width), ...(narrow || !this.usage ? [] : this.usage.rows(t))]))
      .when(narrow, el => el.child(h_flex().h(28).flex_none().items_center().justify_center()
        .child(div().id("agents-pro-expand").text_color(t.dim).hover(s => s.text_color(t.foreground)).tooltip("Expand sidebar")
          .on_click(toggleSidebar).child("»"))));
  }
}
