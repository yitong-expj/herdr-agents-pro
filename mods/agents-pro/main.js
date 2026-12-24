// agents-pro/main.js: the Agents list block (Agents part of Herdr's sheet-side, on its own)
// Modified from the sheet-side mod shipped with Herdr (Apache-2.0).
// Updated: 2026-12-23 21:36
// Version: 6.2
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
import { Watcher, supported } from "./alerts.js";
import { Settings, toastHint } from "./settings.js";
import { Toast, isToast } from "./toast.js";
import { UsagePanel } from "./usage.js";
import { ServerWatch } from "./servers.js";
import { SIDEBAR, DEFAULT_SIDEBAR_WIDTH, expanded, findNode, toggleSidebar } from "./sidebar.js";

const icon = (name, size) => svg(`mods/workspace-chrome/${name}.svg`).size(size).flex_none();

export default class AgentsPro extends View {
  init(_props, cx) {
    if (isToast(props())) { this.toast = new Toast(cx); return; }
    if (props()?.settings) { this.settings = new Settings(cx); return; }
    this.agents = new AgentList(cx, !checking());
    if (checking()) return;
    this.watcher = new Watcher();
    cx.timer.every(1000, () => this.watcher.poll());
    this.usage = new UsagePanel(cx);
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
    return h_flex().gap(6).items_center().child("Agents")
      .when(list.length > 0, el => el.child(div().text_color(t.dim).opacity(0.8).child(String(list.length))))
      .when(needs > 0, el => el.child(div().text_color(t.blocked).child(`${needs} ${needs === 1 ? "needs" : "need"} you`)));
  }

  render() {
    const t = theme();
    if (this.toast) return this.toast.render(t);
    if (this.settings) return this.settings.render(t);
    const node = findNode(layout(), SIDEBAR.id);
    const narrow = !expanded(node?.size?.px ?? DEFAULT_SIDEBAR_WIDTH);
    const grouped = groupedBySpace();
    // The sort menu is the shipped agents mod's popup; both lists read the same "agents.sort".
    const sort = this.button(t, "agents-pro-sort", grouped ? "layers" : "clock",
      `Sort agents: ${grouped ? "Grouped by space" : "Priority"}`,
      () => openOverlay({ mod: "agents", kind: "popup", width: 200, height: 140, props: { sortMenu: true } }));
    const gear = this.button(t, "agents-pro-settings", "settings", "Agents Pro settings", () => {
      const found = this.usage?.installed;
      const rows = found ? Math.ceil(found.length / 2) : 2;
      const extra = !supported() ? 0 : rows ? 8 + rows * 30 + (rows - 1) * 6 : 24;
      openOverlay({
        mod: "agents-pro",
        kind: "dialog",
        width: 460,
        height: (toastHint() ? 680 : 640) + extra,
        props: { settings: true },
      });
    });
    return v_flex().size_full().min_h(0).text_size(13)
      .when(!narrow, el => el.child(h_flex().h(30).flex_none().px(8).mx(8).mt(6).items_center().justify_between()
        .text_size(11.5).font_medium().text_color(t.dim).child(this.title(t))
        .child(h_flex().gap(2).items_center()
          .child(sort).child(gear))))
      .when(!narrow && agents().length === 0, el => el.child(div().px(16).text_size(12).line_height("18px").text_color(t.dim)
        .tooltip("Older versions and agents inside tmux may not report it.")
        .child("Agents show up here once they report their status.")))
      .child(v_flex().id("agents-pro-list").flex_1().min_h(0).px(narrow ? 0 : 8)
        .overflow_y_scrollbar().mode("hover")
        .children([...this.agents.rows(t, narrow), ...(narrow || !this.usage ? [] : this.usage.rows(t))]))
      .when(narrow, el => el.child(h_flex().h(28).flex_none().items_center().justify_center()
        .child(div().id("agents-pro-expand").text_color(t.dim).hover(s => s.text_color(t.foreground)).tooltip("Expand sidebar")
          .on_click(toggleSidebar).child("»"))));
  }
}
