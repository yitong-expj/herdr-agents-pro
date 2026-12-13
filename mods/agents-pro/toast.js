// agents-pro/toast.js: Herdr's notices (toasts), when a layout names this mod as its toast mod
// ("toast": "agents-pro" at the layout's root). It draws them like Herdr's shipped `toast` mod, except
// an agent's own notice ("<Agent> finished" / "<Agent> needs you") while a card shows it already.
// Modified from the toast mod shipped with Herdr 0.1.20 (Apache-2.0).
// Updated: 2026-12-13 16:05
// Version: 1.1
// 1.1: first version. A notice whose action is agent.focus closes at once when cards are on, on macOS,
//      and the helper runs; any other notice, or that one when cards can't show, looks like Herdr's own.

import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, props, run } from "herdr";
import { loadPrefs, status, supported } from "./alerts.js";

const DOT = { error: "blocked", warning: "working", success: "done", info: "accent" };

// Toast props are { title, body, level, icon, action, timeout, overlay, fitHeight }; the Settings
// dialog's are { settings, overlay }; the list block in a layout has neither.
export const isToast = p => !!p && !p.settings && p.overlay != null && typeof p.title === "string";

// Herdr posts agent.focus notices only for an agent that needs you or finished while you weren't looking.
const isAgentNotice = p => p.action?.name === "agent.focus";

export class Toast {
  constructor(cx) {
    const p = props() ?? {};
    this.copied = false;
    this.shown = !isAgentNotice(p);
    if (this.shown) return;
    // Decide before drawing anything, so a notice the card covers never flashes.
    // status() runs /bin/kill -0, so it is asked only once cards are on (the README's promise).
    cx.spawn(async cx => {
      let covered = false;
      try { covered = supported() && (await loadPrefs()).cards && !!(await status()); } catch {}
      if (covered) { closeOverlay(p.overlay); return; }
      this.shown = true;
      cx.notify();
    });
  }

  render(t) {
    if (!this.shown) return div();
    const p = props() ?? {};
    const login = /^([a-z0-9][a-z0-9_.-]{0,31}) needs login; run hc machine login \1$/.exec(p.body ?? "");
    const command = login ? `hc machine login ${login[1]}` : null;
    const text = (value) => p.fitHeight
      ? div().child(value)
      : div().truncate().child(typeof value === "string" ? value.split("\n", 1)[0] : value);
    return h_flex()
      .id("toast")
      .when(p.fitHeight, (el) => el.w_full().min_h(70).flex_none().py(12))
      .when(!p.fitHeight, (el) => el.size_full())
      .px(18)
      .gap(12)
      .items_center()
      .bg(t.popover)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click(() => {
        if (p.action?.name) run(p.action.name, p.action.args ?? {});
        closeOverlay(p.overlay);
      })
      .child(p.icon ? image(p.icon).w(18).h(18).flex_none() : div().size(8).rounded(4).flex_none().bg(t[DOT[p.level] ?? "accent"]))
      .child(
        v_flex()
          .flex_1()
          .overflow_hidden()
          .child(text(login ? `${login[1]} needs a login: run` : p.title ?? "").font_semibold().text_size(13).text_color(t.foreground))
          .when(!login && Boolean(p.body), (el) => el.child(text(p.body).text_size(12).text_color(t.muted)))
          .when(Boolean(login), (el) => el.child(h_flex().gap(8).items_center()
            .child(div().flex_1().min_w(0).truncate().tooltip(command).text_size(12).text_color(t.muted).child(command))
            .child(div().id("toast-login-copy").flex_none().px(6).py(3).rounded(4).bg(t.raised)
              .text_size(12).text_color(t.foreground).cursor_pointer().hover(s => s.bg(t.hover))
              .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(command); this.copied = true; cx.notify(); })
              .child(this.copied ? "Copied" : "Copy")))),
      );
  }
}
