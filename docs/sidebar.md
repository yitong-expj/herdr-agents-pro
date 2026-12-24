# Using the sidebar

[Agents Pro](../README.md) · [All guides](README.md) · [中文](sidebar.zh-CN.md)

[Inbox](#the-list) · [Session titles](#agent-messages-and-session-titles) · [Servers](#server-badge) · [Notifications](#notifications) · [Subagents](subagents.md)

## The list

The agent that needs you is on top, then the ones that finished while you were away, then the ones still running, and last the ones you have already seen. In this recording, Gemini on a remote machine (`vps`) and Claude Code finish and keep a red dot; Codex asks for approval and moves to the top; opening web-app clears its dot and moves it down. web-app and docs-site (on `vps`) each run a preview server (the globe), infra is parked, and the [Usage](usage.md) block sits under the list:

<img src="list.gif" width="400" alt="The Agents list reordering as agents finish and ask for approval, with the Parked row and the Usage block under it">

- **Inbox order**: waiting > unread done > running > read done. Inside one state, the most recent change comes first. Pinned agents stay on top.
- **Unread mark**: an agent that finished while you were looking elsewhere keeps a small red dot on its check mark. The dot goes away when you focus that agent. This is Herdr's own `done` → `idle` change; the mod keeps no read state of its own.
- **Your keys follow the list**: `agent.next`, `agent.prev` and `agent.select` use the order you see. `agent.select {"index":1}` always jumps to the top row.
- **Current agent** — A stripe on the left and a tinted background mark the selected row in your theme’s accent color. Both stay visible as you move the pointer across the list.
- **Readable rows**: a status mark (breathing ring when waiting, turning pixel ring when running, check when done), the agent's icon on a brand-colored tile, the space name, a badge with the machine name for remote agents, a teal globe when the agent has started a server, the session title or status details, and the time in the current state.
- **Every agent Herdr knows**: icons come from Herdr's own program table, so new agents get their icon without an update. 16 agents have a brand color; black-and-white brands and unknown agents use a neutral tile.
- **Parked folder**: hover a row and click the box icon to park an agent you aren't following for now. Parked agents leave the list for the `Parked` row at its bottom (always there, `Parked 0` when empty); click it to show or hide them. They stay there until you move them back (the same button). The `Parked` row shows the most urgent state inside, and turns red when a parked agent needs you.
- Keeps the shipped list's features: pins, child terminal trees, "Grouped by space" sort, and the narrow icon rail.

## Agent messages and session titles

Local and remote agents follow the same title rules. Install Agents Pro only in the Herdr desktop app that shows the list. No changes to agents or remote machines are needed for this feature.

A custom pane name takes priority, followed by a custom tab name if only one agent uses that tab. Next come the agent’s latest status message (`report.msg`), reported title (`report.title`), reason for waiting and terminal title. Messages can include reply excerpts. The list strips common formatting and short acknowledgments and limits report text to 120 characters. When a report clears, the previous message disappears.

When the list sees a Codex turn finish, the gray line and tooltip can show the opening sentence of the reply, up to 64 characters. Manual names and native reports still take priority. This excerpt comes before the terminal title. It clears on the next turn. Cards keep the original title rules. A visible work marker can identify an answer even after the question scrolls away. For longer answers, the list can follow the text as it appears and check it again at completion. Fast output, scrolling, a hidden window or a custom footer may prevent extraction. The list does not backfill turns completed before installation or reload.

For Codex, the gray line can show **Tasks 3/5 · 69% ctx** or **GPT-6.3-Astra · high · 69% ctx** when there is no useful title. `ctx` is the share of the conversation context in use. Plan limits stay in Usage. Which fields appear depends on the terminal title and status line. Hidden or customized status lines may provide none. The last choices are a distinctive Git branch and the agent name alone. Internal terminal IDs are omitted.

## Server badge

Agents often start a server, such as a preview page or a dev server. When a program under an agent's terminal listens on a TCP port, the agent's row gets a small teal globe after the project name, however many ports there are. Hover it to see one line per port: the address and the command that opened it.

- It doesn't check what a port serves. A database, a debugger port (`node --inspect`), an MCP server or an `ssh -L` tunnel that the agent started gets the globe too; the command in the tooltip tells you which it is.
- It works on any platform, for agents on this computer and on your other machines (through Herdr's own connection).
- Every 10 seconds, while the window is on screen, it runs `ps` and `lsof` once on each machine with agents, and finds the programs under each agent's terminal that listen on a TCP port. The agent's own port (Antigravity has one) and a browser a tool drives don't count.
- A server that detaches from the terminal (`nohup … &` in a subshell, a daemon) isn't found.
- Always on; there is no switch for it.

## Notifications

On macOS, click the gear next to the sort button to enable notification cards and the global shortcut. Both are off by default. In this recording Herdr is open on the desktop, but another app has the focus. Codex asks for approval: a card slides in at the top right, and one click takes you to it. Later Claude Code asks too: another card slides in, and this time ⌃⌥O brings Herdr forward on it, at the top of the list:

![A notification card over another app, and the ⌃⌥O shortcut](cards.gif)

- **Notifications**: a small card over every app when an agent needs you, or finishes while you are away. Click it to jump to that agent. Point at it to keep it; × closes it. With [toast integration](install.md#layout), the original notice stays hidden when the helper responds. If the helper stalls, Herdr shows its own notice. A delayed card can still appear after recovery.
- **During bursts**, the helper reuses up to three card windows. It prepares each new window in stages so it can handle shortcuts between steps. For agents reporting a state timestamp, the helper filters repeated deliveries of the same event from multiple windows for 30 seconds (up to 256 recent events). A newer notification for the same terminal replaces the pending one. Only the three most recent pending cards are kept. Invalid or incomplete settings leave the last valid configuration active while the helper retries.
- **Global shortcut** (any app): ⌃⌥O brings Herdr forward on the agent at the top of the list.
- **Shortcuts in Herdr**: ⌃⌥↑ / ⌃⌥↓ select the agent above or below the current one. Changing them in Settings updates Herdr's own `keys.json`.

The agents in both recordings are sample terminals that report their status the way agents do (OSC 7501); the plan limits in the list recording are sample numbers.

## Compatibility

- Tested with Herdr app 0.1.20 and 0.1.21 on macOS. Notifications, shortcuts and Usage: Herdr app 0.1.21, macOS 26. On other systems the list works and Settings says those are macOS only.
- A shortcut another tool (Hammerspoon, Raycast…) also binds may run both; macOS only reports it when it refuses the key.
- Times start at `<1m` after you install it, because the last state-change times are stored per mod.
