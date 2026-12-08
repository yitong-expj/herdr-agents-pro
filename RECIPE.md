# Agents Pro

The Agents list in Herdr's left sidebar, turned into an inbox: one flat list where the agent that needs you is on top, then the ones that finished while you were away, then the ones still running, and last the ones you have already seen. Each row shows a status mark, the agent's icon on a brand-colored tile, the space name with a machine badge for remote agents, the session title, and how long it has been in that state. A finished agent keeps a small red dot until you look at it.

![Agents Pro](preview.png)

## What you see

The mod fills one layout block: the `agents` block under the spaces list in the left sidebar:

![Agents Pro in the Herdr window](docs/in-context.png)

Top to bottom:

- **Heading row**, 30px high, 8px side padding plus 8px margin, 6px from the top: `Agents` and the agent count (11.5px, medium weight, theme `dim`, the count at 80% opacity). When the list is grouped by space, it also says `N needs you` / `N need you` in theme `blocked`. At the right, a 26px square sort button (7px corners) with a 15px icon: `clock` for priority order, `layers` for grouped by space.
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

## How it behaves

- **Order** (the default "Priority" sort): pinned agents first. Then by state: waiting > unread done > running > read done. Inside one state, the most recent state change comes first; equal times fall back to the newest agent. A row with helpers ranks by the most urgent of itself and its helpers.
- **Unread** is Herdr's own `done` status. It means the agent finished while you were not looking. Herdr turns it into `idle` (read) by itself when you focus that agent, or when its status changes. The mod keeps no read state of its own.
- The list publishes its order with `setAgentOrder`, so `agent.next`, `agent.prev` and `agent.select {"index":1}` follow what you see. `agent.select 1` always jumps to the top row.
- **Click** a row: `pane.focus` on that agent. Click a helper row: `pane.focus` if the helper is a listed agent, else `terminal.peek`.
- **Hover** a row: the time turns into a pin button. Clicking it writes the core label `herdr.pinned` with `hc label`. The row moves at once; if `hc label` fails, it moves back as soon as the call returns.
- **Helpers**: click the icon tile or the chevron to fold or show them. The choice is kept per agent. A helper that is waiting always shows. Until the person chooses, the layout option `helpers: "folded"` decides.
- **Sort button**: opens the shipped `agents` mod's sort popup (200×140, `sortMenu: true`). "Grouped by space" groups rows under space headers, with Pinned on top. Clicking a space header folds that group for the session.
- **Times** update every 30 seconds while the window is visible and has agents. `done` → `idle` does not reset an agent's time.
- **Motion**: the running ring and the waiting breath are native animations (`frames`, `loop`). They keep running when the window loses focus.

## Built from

- `mods/agents-pro/`, `mod.json` `{ "place": "none", "cloned_from": { "name": "sheet-side", "version": "0.1.20" } }`. It is the `agents` part of the shipped `sheet-side` mod, on its own.
  - `main.js`: the view. Heading, sort button, list, narrow-rail expander.
  - `agents.js`: `AgentList`. Rows, ordering, pins, helpers, status marks, brand colors.
  - `sidebar.js`: sidebar width helpers and `toggleSidebar`, unchanged from `sheet-side`.
  - `icons/check.svg`: the check mark (24×24, `M19 7 9.5 16.5 5 12`, stroke 3.4, round caps).
- **Layout**: any layout whose sidebar has a block `{ "mod": "agents-pro" }`. In Herdr's `main` layout that is the block with id `agents` (shipped as `{ "mod": "sheet-side", "props": { "part": "agents" } }`). The sidebar node id must be `sidebar` for narrow mode and `»` to work.
- **`herdr` functions**: `agents`, `terminals`, `panes`, `focused`, `spaces`, `hc`, `run`, `shared`, `setAgentOrder`, `window`, `layoutOptions`, `layout`, `openOverlay`, `theme`, `checking`.
- **Commands**: `pane.focus`, `terminal.peek`, `terminal.pin` (restoring pins after a restart), `layout.resize`, `layout.show`, `layout.hide` (the `»` button).
- **Programs**: `hc label <terminal> herdr.pinned=1|` through `hc()`. No `exec`, no network.
- **Art**: program icons from Herdr's own table (`program.icon` under `~/.config/herdr-app/icons/`, LobeHub icons, MIT). Chevron, pin, pin-off, clock and layers icons from the shipped `workspace-chrome` mod. `icons/check.svg` is the mod's own.
- **State** (`localStorage`, per mod): `agents.changed` (last state change per agent, kept 30 days after the agent is gone), `helpers.folded`, `agents.pendingPins`. The sort choice is the shared `agents.sort`, the same one the shipped list uses.

## Watch out

- **Brand logos**: the mod draws Herdr's program icons, not its own logo files. Add a color for a new agent in `BRANDS`, keyed by `agent.app` or `program.key`. Don't give a black-and-white brand an invented hue.
- **Running ring**: a large `svg().spin()` stutters (native spin is about 30fps). Slowing it down makes it worse, and an animated WebP stops when the window loses focus. The dot ring with `frames()` steps on purpose, so the low frame rate is not visible. `frames()` can swap text but not color, which is why each brightness step is its own text layer.
- **Unread** depends on Herdr's `done` → `idle` change. Don't add a seen-list of your own. `track()` must treat `done` → `idle` as no change, or reading an agent moves it to the top of "read".
- **`localStorage` belongs to the mod name.** Renaming the folder, or moving from another agents mod, starts every time at `<1m`.
- **Copy, don't symlink**, the folder into `~/.config/herdr-app/mods/`. Hot reload is reported not to follow symlinks (not verified here).
- **`herdr-app check`** renders the default layout, so it does not show this block. Check the real window after switching the layout.
- Tested with Herdr app 0.1.20 on macOS.

## Done when

1. `herdr-app check ~/.config/herdr-app/mods/agents-pro` passes, and `herdr-app status` shows `errors: []` with the layout using `agents-pro`.
2. With agents in all four states, the rows read top to bottom: waiting (red fill, breathing ring), unread done (check with red dot), running (pixel ring turning), read done (faded check).
3. An agent that finishes while another pane is focused shows the red dot. Focusing it removes the dot, and the row drops below running agents.
4. `herdr-app do agent.select '{"index":1}'` focuses the top row.
5. A Claude Code row shows Herdr's Claude Code icon on a `#D97757` tile. An agent on a remote machine shows the machine badge.
6. Hovering a row shows the pin button. Pinning moves the row to the top, and it stays there after reopening the window.
7. Narrowing the sidebar below 160px shows the icon rail and `»`. Clicking `»` expands the sidebar.
