# Agents Pro

Never miss the agent that needs you. Herdr's Agents list becomes an inbox: the agent waiting on you sits on top, then the ones that finished while you were away (with a red dot), then the ones still running, then the ones you've seen. Your agent keys follow the same order. On macOS it can also show a card over every app when an agent needs you, and bring Herdr forward with a global shortcut; both are off until turned on in its Settings.

![Agents Pro](preview.png)

## What you see

The mod fills one layout block: the `agents` block under the spaces list in the left sidebar:

![Agents Pro in the Herdr window](docs/in-context.png)

Top to bottom:

- **Heading row**, 30px high, 8px side padding plus 8px margin, 6px from the top: `Agents` and the agent count (11.5px, medium weight, theme `dim`, the count at 80% opacity). When the list is grouped by space, it also says `N needs you` / `N need you` in theme `blocked`. At the right, two 26px square buttons (7px corners, 2px apart) with 15px icons: the sort button (`clock` for priority order, `layers` for grouped by space), then a `settings` gear that opens the Settings dialog.
- **Empty state** (no agents): "Agents show up here once they report their status." in 12px `dim`, 16px side padding.
- **The list**, scrolling, scrollbar on hover, 8px side padding. One row per agent:
  - Row: 46px high, 8px padding, 9px gaps, 8px corners. A waiting (blocked) row has a `#E63946` fill at 14% (`#E6394624`). The focused agent's row uses theme `selected`; hover uses theme `hover`.
  - **Status mark**, in a 22px slot on the left:
    - waiting (blocked): a 20px ring, 3px border `#E6394659`, with a 10px `#E63946` dot inside; the ring breathes between 55% and 100% opacity every 1600ms.
    - running (working): a 19px "pixel ring": 12 dots on a 6.5px radius. Each has a 2px track dot in `#D4A03640`. A 4-step comet tail (100%, `B8`, `7A`, `4D` alpha of `#D4A036`) moves one dot every 80ms.
    - unread done: a 19px disc `#2B4635` with a 1px `#8FD8A847` border and an 11px check (stroke 3.4) in `#9FE0B4`. A 6px `#E63946` dot sits on its top-right corner.
    - read done (idle): the same disc faded: fill `#2B46358C`, border `#8FD8A826`, check `#9FE0B48C`, no red dot.
  - **Icon tile**: 28px, 7px corners. The brand color at 11% (`<color>1C`) fills it, with a 1px border at 45% (`<color>73`). On it sits Herdr's own 16px program icon (one-color icons drawn in theme `foreground`). Brand colors: Claude Code `#D97757`, Codex `#10A37F`, Cursor `#EDE3D0`, Copilot `#B0A38A`, Cline `#9F7CED`, OpenCode `#A8C09A`, Pi `#D9A75F`, Qoder `#7DA2FF`, Antigravity `#78B7FF`, Amp `#F34E3F`, Crush `#FF388B`, DeepSeek Harness `#4D6BFE`, Gemini `#8E75B2`, Kimi `#1783FF`, Kiro `#9046FF`, PiG `#64BE9E`. Any other agent (goose, Grok, Hermes, oh-my-pi, ones Herdr adds later) gets a theme `background` tile with a theme `border` border. An agent with no icon shows the first letter of its program name in 11px `dim`.
  - **Text**, two lines:
    - Line 1: the space name in medium weight, theme `foreground`; idle and not focused rows use theme `muted`. For an agent on another machine, a badge follows with the machine name: 10px medium text in theme `accent`, `accent` at 15% fill, `accent` at 40% border, 5px side padding, 4px corners.
    - Line 2: the session title (11.5px, `dim`). This is the terminal's live title (for example Claude Code's task summary), else the tab name, else the program name.
  - **Right end**: the time in the current state, 11.5px `dim`: `<1m`, `12m`, `3h`, `2d`. On hover it changes to a 13px pin / unpin button. If the agent has helpers (sub-agents), a chevron button (11px) sits before it; when folded it also shows how many.
  - **Helper rows** under an agent: 26px high, indented 28px, with tree lines (`├`, `└`, `│`) drawn as 1.5px borders, a 14px program icon, the helper's name, and a 70% size status mark.
- **Narrow sidebar** (block narrower than 160px): no heading. Each agent is a 36×26 cell with its 15px icon (or its position number) and a small status mark. A `»` at the bottom expands the sidebar.

### Settings dialog

The gear opens `openOverlay({ mod: "agents-pro", kind: "dialog", width: 460, height: 590, props: { settings: true } })`. The same mod draws it: `init` sees `props().settings` and builds `Settings` instead of the list. 16px padding, 12px gaps, 13px text. A header row: "Agents Pro" (15px, medium) and a `✕` that calls `closeOverlay(props().overlay)`. Then three groups, each a theme `surface` box (12px padding, 10px corners) with a medium title, a 12px `dim` line under it (17px line height) and, where it has one, a switch on the right (34×20, round, theme `accent` on / `input` off, a 16px white knob; at 45% opacity until the saved settings are read):

1. **Notifications** (switch). Under it: a bordered "Send a test card" button (12px, 6px corners; dimmed until cards are on and the helper runs) and, on the right, a quiet link "Herdr's alert settings ›" (12px `dim`, underline on hover) that runs `app.settings {section: "alerts"}`.
2. **Global shortcut**, with a scope tag `ANY APP` (9.5px medium `dim`, 1px `border`, 4px corners, 16px high) after the title. Text: "From any app, bring Herdr forward on the agent at the top of the list." (switch). One row: **Top agent**.
3. **Shortcuts in Herdr**, tag `IN HERDR`, no switch. Text: "While Herdr is in front, select the agent above or below the current one in the Agents list. Saved in Herdr's keys.json." Rows: **Move up**, **Move down**.

A shortcut row: the name (12px `dim`, 64px wide), then a recorder field: 32px high, 7px corners, theme `background`, 1px `border` (`accent` on hover), the chord as key caps (22px, 5px corners, `surface` fill, `border` border, 12px medium: `⌃ ⌥ O`) and "✎ Click to change" (`square-pen` icon, 11.5px `dim`). Clicking it records: the border turns dashed `accent`, the field says "Press the new shortcut…" and "Esc to cancel". While recording, a chord Herdr binds is only recorded (its command doesn't run), and Esc only stops recording (the dialog stays open). A chord needs ⌃, ⌥ or ⌘. A "Reset" link follows the field when the chord isn't the default. Problems show under the row, 74px in, 11.5px in theme `blocked`: a refused chord ("⌃⌥↑ is already "Move up". Press another." / "⌃⌥W: Herdr already uses it for tab.close. Press another."), "Taken by another app. Pick another." or "Can't be a global shortcut. Pick another." (from the helper), or "Not in keys.json any more. Click to set it again."

Only when something is wrong, a 12px `blocked` line follows the groups: "…work on macOS only, for now." or "Couldn't start the background script. …". Last, an 11.5px `dim` footnote: the helper runs with macOS's own osascript, nothing to install, never online; a Herdr shortcut change rewrites only its own line in keys.json.

### Notification card

A capsule drawn by the helper over every app (`helper/card.html` in a borderless, non-activating panel with a web view): 360×54, 27px corners, `#1d1a17`. Left: the agent's program icon on a 36px tile tinted with its brand color (read from the icon's first `fill="#…"`, else `201,168,90`), inside a 42px ring (1.6px stroke) that empties over 8 seconds. Middle: the space name (13px, weight 650, `#F1E6D2`) with the program, and `· machine` for a remote one, in 10.5px mono `#8C7C62`; under it one line of summary (12px): the live session title, else the tab name. Right: `WAITING` (`#FF4D5C`) or `DONE` (`#6BB387`) in 9.5px bold mono with a glowing 7px dot. Cards sit at the top right of the screen the pointer is on (14px margin, 8px apart, up to 3, newest on top), slide in from the right (0.28s, ease-out cubic) and out (0.22s). Hover pauses the ring and turns the state into a `×`.

## How it behaves

- **Order** (the default "Priority" sort): pinned agents first. Then by state: waiting > unread done > running > read done. Inside one state, the most recent state change comes first; equal times fall back to the newest agent. A row with helpers ranks by the most urgent of itself and its helpers.
- **Unread** is Herdr's own `done` status. It means the agent finished while you were not looking. Herdr turns it into `idle` (read) by itself when you focus that agent, or when its status changes. The mod keeps no read state of its own.
- The list publishes its order with `setAgentOrder`, so `agent.next`, `agent.prev` and `agent.select {"index":1}` follow what you see. `agent.select 1` always jumps to the top row.
- **Click** a row: `pane.focus` on that agent. Click a helper row: `pane.focus` if the helper is a listed agent, else `terminal.peek`.
- **Hover** a row: the time turns into a pin button. Clicking it writes the core label `herdr.pinned` with `hc label`. The row moves at once; if `hc label` fails, it moves back as soon as the call returns.
- **Helpers**: click the icon tile or the chevron to fold or show them. The choice is kept per agent. A helper that is waiting always shows. Until the person chooses, the layout option `helpers: "folded"` decides.
- **Sort button**: opens the shipped `agents` mod's sort popup (200×140, `sortMenu: true`). "Grouped by space" groups rows under space headers, with Pinned on top. Clicking a space header folds that group for the session.
- **Times** update every 30 seconds while the window is visible and has agents. `done` → `idle` does not reset an agent's time.
- **Notification cards** (macOS, off by default): each shown list polls `agents()` once a second. An agent that changes to `blocked` (unless you're looking at it: window active and visible, agent focused) or to `done` gets a card. The first poll only learns the states, so opening Herdr replays nothing. Several copies of the list share `data/agents-pro/seen.json` (address → last status acted on) so one change makes one card. A newer card for the same terminal replaces the older one. Click a card: `agent.focus {terminal}` and Herdr comes forward. Click its right 44px, or wait 8s: it slides away.
- **Global shortcut** (macOS, off by default; ⌃⌥O): from any app, Herdr comes forward (`NSRunningApplication.activateWithOptions`), then `herdr-app do agent.select {"index":1}`. It works only while Herdr runs.
- **Shortcuts in Herdr** (⌃⌥↑ / ⌃⌥↓ by default): Herdr's own `keys.json` bindings `"ctrl-alt-up": "agent.prev"` and `"ctrl-alt-down": "agent.next"` in `global`. Recording a new chord rewrites that one line in place (the line the mod wrote before, if it still runs that action); every other line and the file's formatting stay. A chord that any other line in any section already binds is refused, not replaced, even one for the same action (taking over `cmd-]` → `agent.next` would let a later Reset rewrite the person's own line). Before each write the old file is saved as `data/agents-pro/keys.json.bak`. Herdr reloads keys.json live. Its menu shows only the first chord bound to an action, so with `cmd-[` also bound to `agent.prev` the menu keeps showing ⌘[.
- **The helper** (`helper/helper.js`, run as `/usr/bin/osascript -l JavaScript helper.js --dir <data/agents-pro> --template <helper/card.html>`, through `exec("/bin/sh", ["-c", "… &"])`) does the two macOS parts: the cards and the system-wide shortcut. The mod starts it when either is on: from the Settings switches, or from the list's first poll after Herdr starts. It keeps one copy per folder (`flock` on `helper.lock`), follows `config.json` (polled every 0.5s), reads cards from `inbox/*.json` (every 0.2s), writes `status.json` and `helper.log`, and exits when both features are off or Herdr quits. A running helper whose `VERSION` differs from `helper.js`'s is stopped and replaced.
- **Motion**: the running ring and the waiting breath are native animations (`frames`, `loop`). They keep running when the window loses focus.

## Built from

- `mods/agents-pro/`, `mod.json` `{ "place": "none", "cloned_from": { "name": "sheet-side", "version": "0.1.20" } }`. It is the `agents` part of the shipped `sheet-side` mod, on its own.
  - `main.js`: the view. Heading, sort and settings buttons, list, narrow-rail expander; the Settings dialog when opened with `props.settings`; one `Watcher` poll a second.
  - `agents.js`: `AgentList`. Rows, ordering, pins, helpers, status marks, brand colors.
  - `alerts.js`: settings (`settings.json`), the helper's start/stop and status, cards (`cardFor`, `sendCard`), the `Watcher`, and the keys.json rewrite (`appKeyState`, `setAppKey`).
  - `settings.js`: the Settings dialog.
  - `helper/helper.js`: the helper (JXA). `helper/card.html`: the card, with `{{state}} {{label}} {{brand}} {{icon}} {{project}} {{meta}} {{summary}} {{duration}}` filled in per card; `<meta name="pm-size" content="360x54">` sets the panel size.
  - `sidebar.js`: sidebar width helpers and `toggleSidebar`, unchanged from `sheet-side`.
  - `icons/check.svg`: the check mark (24×24, `M19 7 9.5 16.5 5 12`, stroke 3.4, round caps).
- **Layout**: any layout whose sidebar has a block `{ "mod": "agents-pro" }`. In Herdr's `main` layout that is the block with id `agents` (shipped as `{ "mod": "sheet-side", "props": { "part": "agents" } }`). The sidebar node id must be `sidebar` for narrow mode and `»` to work.
- **`herdr` functions**: `agents`, `terminals`, `panes`, `focused`, `spaces`, `hc`, `run`, `shared`, `setAgentOrder`, `window`, `layoutOptions`, `layout`, `openOverlay`, `closeOverlay`, `props`, `theme`, `checking`, `appHome`, `exec`. Files through `fs/promises` (`readFile`, `writeFile`, `mkdir`, `unlink`).
- **Commands**: `pane.focus`, `terminal.peek`, `terminal.pin` (restoring pins after a restart), `layout.resize`, `layout.show`, `layout.hide` (the `»` button), `app.settings` (the alerts link). The helper runs `agent.focus` and `agent.select` through `herdr-app do`.
- **Programs**: `hc label <terminal> herdr.pinned=1|` through `hc()`. With `exec`, only on macOS and only when a feature is on: `/bin/sh` (to start the helper in the background), `/bin/kill` (is it running; stop an old one), `/bin/sleep`. The helper brings Herdr forward itself and runs Herdr's own CLI (`open -b dev.herdr.app` only if Herdr isn't running). No network.
- **Art**: program icons from Herdr's own table (`program.icon` under `~/.config/herdr-app/icons/`, LobeHub icons, MIT). Chevron, pin, pin-off, clock and layers icons from the shipped `workspace-chrome` mod. `icons/check.svg` is the mod's own.
- **State** (`localStorage`, per mod): `agents.changed` (last state change per agent, kept 30 days after the agent is gone), `helpers.folded`, `agents.pendingPins`. The sort choice is the shared `agents.sort`, the same one the shipped list uses.
- **Files** in `~/.config/herdr-app/data/agents-pro/`: `settings.json` (`{cards, hotkeyOn, globalKey, appKeys: {prev, next}}`), `config.json` (what the helper follows: `{cards, hotkeys: {top} | null}`), `status.json` (written by the helper: `{pid, version, cards, hotkeys: {top: {keys, state: ok|taken|unsupported}}}`), `seen.json`, `inbox/`, `helper.log`, `helper.lock`, `keys.json.bak`. Outside it, only `~/.config/herdr-app/keys.json`, and only the two lines above.

## Watch out

- **Brand logos**: the mod draws Herdr's program icons, not its own logo files. Add a color for a new agent in `BRANDS`, keyed by `agent.app` or `program.key`. Don't give a black-and-white brand an invented hue.
- **Running ring**: a large `svg().spin()` stutters (native spin is about 30fps). Slowing it down makes it worse, and an animated WebP stops when the window loses focus. The dot ring with `frames()` steps on purpose, so the low frame rate is not visible. `frames()` can swap text but not color, which is why each brightness step is its own text layer.
- **Unread** depends on Herdr's `done` → `idle` change. Don't add a seen-list of your own. `track()` must treat `done` → `idle` as no change, or reading an agent moves it to the top of "read".
- **`localStorage` belongs to the mod name.** Renaming the folder, or moving from another agents mod, starts every time at `<1m`.
- **Copy, don't symlink**, the folder into `~/.config/herdr-app/mods/`. Hot reload is reported not to follow symlinks (not verified here).
- **`herdr-app check`** renders the default layout, so it does not show this block. Check the real window after switching the layout.
- **Settings live in files, not `localStorage`.** Herdr gives each instance of a mod its own `localStorage`: the list, and every opening of the dialog. Settings kept there always read "off" in the dialog and never reach the list.
- **Start the helper from the first poll, not from `init`.** At Herdr's start the list's `init` runs before `window()` knows the platform.
- **JXA traps** are listed at the top of `helper/helper.js`. The ones that cost most: a callback that throws fails silently (wrap them); bridged values aren't plain JS values: an event's `type`, `data1` and a window's `windowNumber` can arrive as strings and two wrappers of one window aren't `isEqual`, so compare with `Number(...)` (clicks and the hotkey silently did nothing until this); a click must be swallowed by the app-level monitor or the card takes focus; never pass `null` or `$()` as a WebKit completion handler (osascript crashes); blocks AppKit calls off the main thread must not be JS functions (poll tasks).
- **Bring Herdr forward with `NSRunningApplication.activateWithOptions`, not `open -b`.** From the background helper, `open -b` returns 0 but macOS leaves the other app in front. Activation works right after a click or a hot key.
- **A card file can be read half written** (the mod writes it in place, the helper polls every 0.2s). The helper retries a card that doesn't parse for 2 seconds before dropping it.
- **Carbon `RegisterEventHotKey` doesn't see other apps' shortcuts.** A chord Hammerspoon or another tool also binds registers "ok" and both run. "Taken" shows only when macOS refuses.
- **The global shortcut is taken from Herdr too**, so it must not share a chord with an in-app one; the dialog refuses that.
- **Herdr's keymap fires before the dialog's `on_key_down`**, and `stop_propagation` there doesn't stop it: pressing ⌃⌥↓ or ⌘] while recording would also move the selection, and Esc would close the dialog. While recording, the dialog's root sets `key_context("AgentsProRecorder")`; in that context every single chord keys.json binds, and `escape`, are bound with `cx.bind_keys` to the dialog's own actions (`agents-pro-record-<hex of the chord>`, `agents-pro-record-cancel`), which record the chord or cancel. GPUI prefers the deeper context, so these win. Bind them again at every recording start, not once: Herdr rebuilds its keymap whenever keys.json changes, including after the dialog's own save, and drops them. `bind_keys` is illegal in `render`; call it from a click handler or a spawned task. Compare chords in one spelling (`canonKeys`: ctrl, alt, shift, cmd order): keys.json may say `cmd-alt-h` where the recorder says `alt-cmd-h`.
- **keys.json is the person's file.** Rewrite only the line this mod owns, keep order and formatting (`JSON.stringify(json, null, 2)` plus the original trailing newline gives the same text back), and never replace a chord they use.
- Tested with Herdr app 0.1.20 and 0.1.21 on macOS; the notification cards and shortcuts with 0.1.21 on macOS 26.

## Done when

1. `herdr-app check ~/.config/herdr-app/mods/agents-pro` passes, and `herdr-app status` shows `errors: []` with the layout using `agents-pro`.
2. With agents in all four states, the rows read top to bottom: waiting (red fill, breathing ring), unread done (check with red dot), running (pixel ring turning), read done (faded check).
3. An agent that finishes while another pane is focused shows the red dot. Focusing it removes the dot, and the row drops below running agents.
4. `herdr-app do agent.select '{"index":1}'` focuses the top row.
5. A Claude Code row shows Herdr's Claude Code icon on a `#D97757` tile. An agent on a remote machine shows the machine badge.
6. Hovering a row shows the pin button. Pinning moves the row to the top, and it stays there after reopening the window.
7. Narrowing the sidebar below 160px shows the icon rail and `»`. Clicking `»` expands the sidebar.
8. The gear opens Settings. Both switches start off. Turning one on starts one `osascript … helper.js` process; turning both off ends it within a second. The switches still read "on" after reopening the dialog and after restarting Herdr, and the helper comes back by itself.
9. With Notifications on, "Send a test card" shows a capsule at the top right. Hover pauses the ring and shows `×`; clicking the card focuses that agent; clicking `×` closes it. An agent that turns `blocked` while you're in another app shows a `WAITING` card.
10. With the global shortcut on, pressing ⌃⌥O in another app brings Herdr forward on the top row. `status.json` shows `top` `ok`.
11. Recording a new chord for Move up rewrites `ctrl-alt-up` in keys.json in place (one line differs, same position), saves the old file as `keys.json.bak`, and the new chord moves up the list in Herdr; Reset brings back a byte-identical keys.json. A chord Herdr already uses is refused (⌘], even though it also runs `agent.next`). While recording, ⌃⌥↓, ⌘] and a chord saved a moment ago show the refusal and the selected agent doesn't change; Esc stops recording and the dialog stays open.
