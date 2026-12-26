// agents-pro/settings.js: the Settings dialog behind the gear in the Agents header.
// Turns notification cards, the global shortcut and Usage on or off, and records the shortcuts: the global one
// (any app) and the two in-app ones (Herdr in front), each group marked with where it works.
// Updated: 2026-12-26 14:55
// Version: 5.7
// 5.7: make automatic installation an explicit desktop preference on the machines page.
// 5.6: explain hook status in the machine summary.
// 5.5: keep a single status link below Usage and give machines their own scroll view.
// 5.4: keep machine actions within the remote section.
// 5.3: review native tracking per connected machine.
// 5.2: keep newly opened Settings consistent with the active list.
// 5.1: refresh the open provider grid when installed clients change.
// 4.4: load detectUsageAgents inside Settings constructor task with per-step try/catch so Settings opens reliably.
// 4.3: show only locally installed Usage agents and wrap grid slots in zero-chrome flex_1 containers so
//      odd rows align flush with two-column rows.
// 4.2: add per-agent Usage switches in a 2-column grid and make Settings body scrollable on overflow.
// 4.1: update Usage description for the passive local relay tap (no synthetic relay probe messages).
// 3.8: the note at the bottom is one short sentence.
// 3.7: no "Web servers" group: the badge is always on; the note at the bottom no longer mentions it.
// 3.6: shorter "Web servers" text, so it stays on two lines in the dialog.
// 3.5: the "Web servers" text: the badge shows no port; its tooltip has the ports and commands.
// 3.4: a "Web servers" group with its own switch (on by default): the badge for agents' servers; the note
//      at the bottom says how they are found (ps and lsof, here and on other machines through Herdr).
// 3.3: the Usage text and the note at the bottom mention relays (checked every 15 minutes).
// 3.2: the Usage text names Antigravity instead of Gemini.
// 3.1: a "Usage" group with its own switch (off by default): plan limits under the Agents list. The
//      note at the bottom says the helper goes online for it, and only for it.
// 2.1: while the layout doesn't use this mod for Herdr's notices, the Notifications group says how
//      (toastHint): otherwise Herdr shows its own notice in its window next to each card.
// 1.11: Esc while recording only cancels it; Herdr's own Esc binding used to close the whole dialog.
// 1.10: guards again at every recording start; a keys.json reload drops them (seen after our own save).
// 1.9: guard actions are named after the chord, a newly saved chord is guarded too, one save at a time.
// 1.8: while recording, a chord Herdr binds no longer also runs its command: the dialog takes the key
//      context "AgentsProRecorder", and every chord in keys.json is bound there to an action of this
//      dialog (the more specific context wins), which records that chord instead.
// 1.7: the in-app rows say what they do in the list: "Move up" and "Move down" (were Previous, Next);
//      the group's text names the Agents list.
// 1.6: two groups, each with a scope tag: "Global shortcut" (ANY APP: Top agent, behind the switch) and
//      "Shortcuts in Herdr" (IN HERDR: Previous and Next, saved to Herdr's keys.json, no switch); a
//      chord Herdr already uses, or the other group's, is refused; a keys.json line gone missing shows.
// 1.5: three shortcuts, one row each (Top agent, Previous, Next; ⌃⌥O, ⌃⌥↑, ⌃⌥↓ by default) with its own
//      Reset link and its own warning when macOS refuses it; a shortcut already used by another row is
//      refused; no status line when all is well, only a red line when something went wrong.
// 1.4: the status line says what works ("Cards will show. ⌃⌥J works from any app.") after a colored
//      dot, instead of "Helper running." in link blue; no more compiler messages: the helper is a
//      script that macOS runs as it is.
// 1.3: the shortcut is a recorder field (a "Shortcut" label, key caps, "Click to change", a dashed
//      accent border while recording) instead of a plain button; "Herdr's alert settings" is a link
//      on the right, since it leaves this dialog, and Reset is a link too.
// 1.2: loads the saved settings from settings.json before showing the switches (they always read "off"
//      from this dialog's own, empty localStorage); setPref takes the prefs() field names.
// 1.1: first version.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, closeOverlay, layout, props, run } from "herdr";
import {
  APP_DEFAULTS, APP_SHORTCUTS, GLOBAL_DEFAULT, appKeyState, boundChords, canonKeys, cardFor,
  watchClients, inventory, ensure, loadPrefs, prefs, sendCard, setAppKey, setPref, setUsageAgent, status, supported,
} from "./alerts.js";
import { RemoteHooks } from "./remote.js";
import { USAGE_NAMES, usageIcon } from "./usage.js";

const GLYPH = { ctrl: "⌃", alt: "⌥", shift: "⇧", cmd: "⌘" };
const NAMES = { space: "Space", enter: "↩", tab: "⇥", escape: "⎋", backspace: "⌫", left: "←", right: "→", up: "↑", down: "↓" };
const MODIFIER_KEYS = new Set(["shift", "control", "ctrl", "alt", "option", "cmd", "platform", "super", "function", "fn"]);

// True while the shown layout doesn't name this mod as its toast mod: Herdr's own notice would then
// show in its window too, for every agent a card already shows.
export const toastHint = () => layout()?.toast !== "agents-pro";

// "ctrl-alt-j" -> ["⌃", "⌥", "J"]
export function keyParts(s) {
  const parts = s.split("-");
  let key = parts.pop();
  if (key === "" && parts.at(-1) === "") { parts.pop(); key = "-"; }
  const mods = ["ctrl", "alt", "shift", "cmd"].filter(m => parts.includes(m)).map(m => GLYPH[m]);
  return [...mods, NAMES[key] ?? key.toUpperCase()];
}
// "ctrl-alt-j" -> "⌃⌥J"
export const formatKeys = s => keyParts(s).join("");

const glyph = (name, size, color) => svg(`mods/workspace-chrome/${name}.svg`).size(size).flex_none().text_color(color);

const LABELS = { top: "Top agent", prev: "Move up", next: "Move down" };
const RECORDING_CONTEXT = "AgentsProRecorder";
// The action a guarded chord dispatches, named after the chord itself (hex), so bindings left in the
// app's keymap by an earlier opening of this dialog still mean the same chord.
const CANCEL_ACTION = "agents-pro-record-cancel"; // Esc while recording: Herdr would close the whole dialog
const recordAction = chord => `agents-pro-record-${[...chord].map(c => c.charCodeAt(0).toString(16)).join("")}`;

export class Settings {
  constructor(cx) {
    this.remotePage = !!props()?.remote;
    this.remotes = new RemoteHooks(cx, props()?.machines ?? []);
    this.focus = cx.focus_handle();
    this.recording = null; // the shortcut being recorded: "top", "prev" or "next"
    this.hint = null;      // why the last chord pressed while recording was refused
    this.busy = false;
    this.result = null;
    this.helper = null;
    this.appKeys = null;   // appKeyState(): what keys.json does with Previous and Next
    this.ready = false;
    this.foundAgents = null;
    inventory.files = props()?.files ?? {};
    if (supported()) watchClients(cx, found => { this.foundAgents = found; });
    this.chords = [];      // keys.json's chords, each bound in RECORDING_CONTEXT to recordAction(chord)
    cx.spawn(async cx => {
      try { await loadPrefs(); } catch {}
      try { this.appKeys = await appKeyState(); } catch {}
      this.ready = true;
      cx.notify();
    });
    this.refresh(cx);
  }

  refresh(cx) {
    cx.spawn(async cx => { this.helper = await status(); cx.notify(); });
  }

  // Writes the change, then starts/stops the helper to match; the helper reports back in a moment.
  apply(cx) {
    this.busy = true;
    cx.notify();
    cx.spawn(async cx => {
      this.result = await ensure();
      this.busy = false;
      cx.notify();
      cx.timer.after(700, cx => this.refresh(cx));
    });
  }

  // Rewrites the keys.json line of an in-app shortcut; a refusal keeps recording, with the reason shown.
  saveAppKey(name, keys, cx) {
    if (this.saving) return;
    this.saving = true;
    cx.spawn(async cx => {
      try {
        const r = await setAppKey(name, keys);
        if (r.ok) { this.recording = null; this.hint = null; }
        else this.hint = `${formatKeys(keys)}: ${r.why}. Press another.`;
        this.appKeys = await appKeyState();
      } finally { this.saving = false; }
      cx.notify();
    });
  }

  startRecording(name, cx) {
    if (!this.ready) return;
    this.recording = name;
    this.hint = null;
    this.focus.focus();
    cx.notify();
    cx.spawn(async cx => { this.guard(cx, await boundChords()); cx.notify(); });
  }

  // A key event does reach on_key_down, but a chord Herdr binds would run its command as well. So, while
  // recording, the dialog sits in RECORDING_CONTEXT, where each of those chords is bound to an action of
  // this dialog instead: GPUI prefers the binding of the deeper context, and the action records the chord.
  // Done again at every recording start: Herdr rebuilds its keymap whenever keys.json changes (our own
  // save included) and drops these bindings with it.
  guard(cx, chords) {
    this.chords = chords.filter(c => c !== "escape");
    try {
      cx.bind_keys([
        { keystroke: "escape", action: CANCEL_ACTION, context: RECORDING_CONTEXT },
        ...this.chords.map(keystroke => ({ keystroke, action: recordAction(keystroke), context: RECORDING_CONTEXT })),
      ]);
    } catch (e) {
      console.log(`agents-pro: couldn't guard recording keys: ${e}`);
      this.chords = [];
    }
  }

  cancel(cx) {
    this.recording = null;
    this.hint = null;
    cx.notify();
  }

  key(e, cx) {
    if (!this.recording) return;
    cx.stop_propagation();
    const key = (e.key ?? "").toLowerCase();
    if (key === "escape") { this.cancel(cx); return; }
    if (MODIFIER_KEYS.has(key)) return;
    const m = e.modifiers ?? {};
    this.record([m.control && "ctrl", m.alt && "alt", m.shift && "shift", m.platform && "cmd", key].filter(Boolean).join("-"), cx);
  }

  record(keys, cx) {
    const name = this.recording;
    if (!name || this.saving) return;
    keys = canonKeys(keys);
    if (!/(^|-)(ctrl|alt|cmd)-/.test(keys)) { this.hint = "Use ⌃, ⌥ or ⌘ with the key, so it doesn't take a plain letter."; cx.notify(); return; }
    const p = prefs();
    // The global shortcut is taken from every app, Herdr included, so it can't share a chord with an in-app one.
    const same = k => canonKeys(k) === keys;
    const taken = name === "top" ? APP_SHORTCUTS.find(n => same(p.appKeys[n]))
      : same(p.globalKey) ? "top" : APP_SHORTCUTS.find(n => n !== name && same(p.appKeys[n]));
    if (taken) { this.hint = `${formatKeys(keys)} is already "${LABELS[taken]}". Press another.`; cx.notify(); return; }
    if (name !== "top") { this.saveAppKey(name, keys, cx); return; }
    this.recording = null;
    this.hint = null;
    setPref("globalKey", keys);
    setPref("hotkeyOn", true);
    this.apply(cx);
  }

  toggle(t, id, on, flip, local = true, ready = this.ready) {
    return h_flex().id(id).w(34).h(20).p(2).flex_none().rounded_full().cursor_pointer()
      .bg(on ? t.accent : t.input).when(on, el => el.justify_end())
      .when(!ready, el => el.opacity(0.45))
      .on_click((_e, cx) => { if (!ready) return; flip(cx); if (local) this.apply(cx); })
      .child(div().size(16).rounded_full().bg("#FFFFFF"));
  }

  button(t, id, label, onClick, enabled = true) {
    return div().id(id).px(10).py(4).rounded(6).flex_none().text_size(12).border(1).border_color(t.border)
      .when(enabled, el => el.cursor_pointer().hover(s => s.bg(t.hover)).on_click(onClick))
      .when(!enabled, el => el.opacity(0.45))
      .child(label);
  }

  // A quiet text link, for actions that leave this dialog or are secondary.
  link(t, id, label, onClick, trailing) {
    return h_flex().id(id).gap(3).items_center().flex_none().text_size(12).text_color(t.dim).cursor_pointer()
      .hover(s => s.text_color(t.foreground).underline())
      .on_click(onClick)
      .child(label)
      .when(Boolean(trailing), el => el.child(glyph(trailing, 12, t.dim)));
  }

  // Where a group of shortcuts works, as a small tag after its title.
  scope(t, label) {
    return div().px(5).h(16).flex().items_center().rounded(4).border(1).border_color(t.border)
      .text_size(9.5).font_medium().text_color(t.dim).child(label);
  }

  // Click to record; shows the shortcut as key caps.
  recorder(t, name, keys) {
    const cap = k => div().min_w(22).h(22).px(6).flex().items_center().justify_center().rounded(5)
      .bg(t.surface).border(1).border_color(t.border).text_size(12).font_medium().child(k);
    const field = h_flex().id(`agents-pro-shortcut-${name}`).h(32).pl(5).pr(10).gap(8).rounded(7).items_center().cursor_pointer()
      .bg(t.background).border(1)
      .on_click((_e, cx) => this.startRecording(name, cx));
    if (this.recording === name) {
      return field.border_dashed().border_color(t.accent).pl(10)
        .child(div().text_size(12).text_color(t.accent).child("Press the new shortcut…"))
        .child(div().text_size(11).text_color(t.dim).child("Esc to cancel"));
    }
    return field.border_color(t.border).hover(s => s.border_color(t.accent))
      .child(h_flex().gap(3).children(keyParts(keys).map(cap)))
      .child(h_flex().gap(4).items_center().text_size(11.5).text_color(t.dim)
        .child(glyph("square-pen", 12, t.dim)).child("Click to change"));
  }

  // One shortcut: its name, the recorder, a Reset link when it isn't the default, and what's wrong.
  shortcutRow(t, name, keys, fallback, problem, reset) {
    const hint = this.recording === name ? this.hint : null;
    return v_flex().gap(4)
      .child(h_flex().gap(10).items_center()
        .child(div().text_size(12).text_color(t.dim).w(64).flex_none().child(LABELS[name]))
        .child(this.recorder(t, name, keys))
        .when(keys !== fallback && this.recording !== name, el => el.child(this.link(t, `agents-pro-shortcut-${name}-reset`, "Reset", reset))))
      .when(Boolean(hint || problem), el => el.child(div().pl(74).text_size(11.5).text_color(t.blocked ?? t.dim).child(hint || problem)));
  }

  topRow(t, p) {
    const mine = this.helper?.hotkeys?.top;
    const state = p.hotkeyOn && mine?.keys === p.globalKey ? mine.state : null;
    const problem = state === "taken" ? "Taken by another app. Pick another."
      : state === "unsupported" ? "Can't be a global shortcut. Pick another." : null;
    return this.shortcutRow(t, "top", p.globalKey, GLOBAL_DEFAULT, problem,
      (_e, cx) => { setPref("globalKey", GLOBAL_DEFAULT); this.apply(cx); });
  }

  appRow(t, p, name) {
    const state = this.appKeys?.[name];
    const problem = state && !state.bound ? "Not in keys.json any more. Click to set it again." : null;
    return this.shortcutRow(t, name, p.appKeys[name], APP_DEFAULTS[name], problem,
      (_e, cx) => this.saveAppKey(name, APP_DEFAULTS[name], cx));
  }

  usageAgentCell(t, p, id) {
    const on = p.usageAgents[id] !== false;
    const interactive = this.ready && p.usage;
    return h_flex().id(`agents-pro-usage-${id}`).w_full().h(30).px(8).gap(7).rounded(7).items_center().justify_between()
      .bg(t.background).border(1).border_color(t.border)
      .when(interactive, el => el.cursor_pointer().hover(s => s.bg(t.hover))
        .on_click((_e, cx) => { setUsageAgent(id, !on); this.apply(cx); }))
      .child(h_flex().gap(6).min_w(0).items_center()
        .child(usageIcon(id, t).when(!on, el => el.opacity(0.45)))
        .child(div().min_w(0).truncate().text_size(12).text_color(on ? t.foreground : t.dim).child(USAGE_NAMES[id])))
      .child(h_flex().w(26).h(15).p(2).flex_none().rounded_full().bg(on ? t.accent : t.input)
        .when(on, el => el.justify_end())
        .child(div().size(11).rounded_full().bg("#FFFFFF")));
  }

  usageRows(t, p) {
    if (!this.foundAgents) return null;
    if (!this.foundAgents.length) {
      return div().text_size(11.5).line_height("16px").text_color(t.dim)
        .child("No Claude Code, Codex, Antigravity, Grok or Kimi on this Mac.");
    }
    const rows = [];
    // Wrap both left and right slots in identical zero-padding containers so odd rows align with 2-up rows.
    for (let i = 0; i < this.foundAgents.length; i += 2) {
      const pair = this.foundAgents.slice(i, i + 2);
      rows.push(h_flex().w_full().gap(8)
        .child(div().flex_1().min_w(0).child(this.usageAgentCell(t, p, pair[0])))
        .child(pair[1]
          ? div().flex_1().min_w(0).child(this.usageAgentCell(t, p, pair[1]))
          : div().flex_1().min_w(0)));
    }
    return v_flex().w_full().gap(6).when(!p.usage, el => el.opacity(0.45)).children(rows);
  }

  section(t, title, tag, about, control, extra) {
    return v_flex().gap(8).p(12).rounded(10).bg(t.surface)
      .child(h_flex().items_center().justify_between().gap(12)
        .child(v_flex().gap(3).flex_1().min_w(0)
          .child(h_flex().gap(6).items_center().child(div().font_medium().child(title)).when(Boolean(tag), el => el.child(tag)))
          .child(div().text_size(12).line_height("17px").text_color(t.dim).child(about)))
        .when(Boolean(control), el => el.child(control)))
      .when(Boolean(extra), el => el.child(extra));
  }

  // What went wrong, in the person's terms; null when all is well.
  problem() {
    if (!supported()) return "Notification cards, the global shortcut and Usage work on macOS only, for now.";
    const r = this.result;
    if (r?.reason === "error") return `Couldn't start the background script. ${r.detail ?? ""}`.trim();
    return null;
  }

  render(t) {
    const rows = this.remotes.list();
    const count = rows.filter(r => r.attention).length;
    const online = rows.filter(r => r.state !== "offline").length;
    const summary = count ? (count === 1 ? "Check hooks" : "Check " + count + " machines") : !online ? "Offline"
      : rows.some(r => r.state === "checking") ? "Checking…"
      : rows.length === 1 ? (rows[0].enabled ? "Hooks installed" : "View status")
      : "Hooks installed on " + rows.filter(r => r.enabled).length + " of " + rows.length;
    const page = value => (_e, cx) => {
      this.remotePage = value;
      this.remotes.confirm = null;
      cx.notify();
    };
    const p = prefs();
    const mac = supported();
    const problem = this.problem();
    const test = () => {
      const a = agents().find(x => x.status === "blocked") ?? agents()[0];
      sendCard(a ? { ...cardFor(a), state: "wait", summary: "Test card: click to jump to this agent" }
        : { state: "done", project: "Agents Pro", meta: "Test", summary: "No agent open: this card only closes", icon: null, action: null });
    };
    const root = v_flex().id("agents-pro-settings").size_full().p(16).gap(12).text_size(13)
      .track_focus(this.focus).on_key_down((e, cx) => this.key(e, cx))
      .when(Boolean(this.recording), el => el.key_context(RECORDING_CONTEXT));
    const frame = this.chords.reduce((el, chord) => el.on_action(recordAction(chord), (_e, cx) => this.record(chord, cx)),
      root.on_action(CANCEL_ACTION, (_e, cx) => this.cancel(cx)))
      .child(h_flex().flex_none().items_center().justify_between()
        .child(h_flex().gap(8).items_center()
          .when(this.remotePage && !props()?.remote, el => el.child(this.button(t, "settings-back", "‹ Back", page(false))))
          .child(div().text_size(15).font_medium().child(this.remotePage ? "Remote machines" : "Agents Pro")))
        .child(div().id("agents-pro-settings-close").px(6).rounded(6).text_color(t.dim).cursor_pointer()
          .hover(s => s.bg(t.hover).text_color(t.foreground))
          .on_click(() => closeOverlay(props().overlay)).child("✕")));
    if (this.remotePage) {
      const sorted = [...rows].sort((a, b) => Number(b.attention) - Number(a.attention));
      return frame.child(div().text_size(12).line_height("17px").text_color(t.dim)
        .child(rows.length ? "Native subagent tracking · " + summary : "No remote machines configured"))
        .child(v_flex().id("remote-machines").flex_1().min_h(0).gap(8).overflow_y_scrollbar().mode("hover")
          .children(sorted.map(row => this.remotes.card(this, t, row)))
          .when(rows.length > 0, el => el.child(this.section(t, "Auto-install hooks", null,
            "Install hooks and two Codex trust entries on all current and future machines. Skip dismissed or removed machines.",
            this.toggle(t, "remote-auto", this.remotes.auto === true,
              cx => cx.spawn(cx => this.remotes.setAuto(!this.remotes.auto, cx)), false,
              this.remotes.auto !== null && !this.remotes.saving),
            this.remotes.saveError && div().text_size(12).child("Could not save this setting. Try again.")))));
    }
    return frame.child(v_flex().id("agents-pro-settings-body").flex_1().min_h(0).gap(12).overflow_y_scrollbar().mode("hover")
        .child(this.section(t, "Notifications", null,
          "A card over every app when an agent needs you, or finishes while you're away. Click it to jump to that agent.",
          this.toggle(t, "agents-pro-cards", p.cards, () => setPref("cards", !p.cards)),
          mac && v_flex().gap(8)
            .child(h_flex().gap(8).items_center().justify_between()
              .child(this.button(t, "agents-pro-test", "Send a test card", test, p.cards && !!this.helper))
              .child(this.link(t, "agents-pro-herdr-alerts", "Herdr's alert settings", () => run("app.settings", { section: "alerts" }), "chevron-right")))
            .when(toastHint(), el => el.child(div().text_size(11.5).line_height("16px").text_color(t.dim)
              .child('Herdr also shows its own notice in its window. To see only the card, add "toast": "agents-pro" at the top level of your layout file.')))))
        .child(this.section(t, "Global shortcut", this.scope(t, "ANY APP"),
          "From any app, bring Herdr forward on the agent at the top of the list.",
          this.toggle(t, "agents-pro-hotkey", p.hotkeyOn, () => setPref("hotkeyOn", !p.hotkeyOn)),
          mac && this.topRow(t, p)))
        .child(this.section(t, "Shortcuts in Herdr", this.scope(t, "IN HERDR"),
          "While Herdr is in front, select the agent above or below the current one in the Agents list. Saved in Herdr's keys.json.",
          null,
          v_flex().gap(6).children(APP_SHORTCUTS.map(name => this.appRow(t, p, name)))))
        .child(this.section(t, "Usage", null,
          "Plan limits of Claude Code, Codex, Antigravity, Grok and Kimi under the list (for a Claude relay, read passively through the local tap).",
          this.toggle(t, "agents-pro-usage", p.usage, () => setPref("usage", !p.usage)),
          mac && this.usageRows(t, p)))
        .when(rows.length > 0, el => el.child(h_flex().id("agents-pro-machines").flex_none().items_center()
          .justify_between().p(12).rounded(10).bg(t.surface).cursor_pointer().hover(s => s.bg(t.hover))
          .on_click(page(true)).child(div().font_medium().child("Remote machines"))
          .child(h_flex().items_center().gap(5).text_size(12).text_color(count ? t.foreground : t.dim)
            .child(summary).child(glyph("chevron-right", 12, t.dim)))))
        .when(Boolean(problem), el => el.child(div().text_size(12).line_height("17px").text_color(t.blocked ?? "#E63946").child(problem)))
        .child(div().text_size(11.5).line_height("16px").text_color(t.dim)
          .child("Only Usage goes online. It uses each agent's own login and never changes it.")));
  }
}
