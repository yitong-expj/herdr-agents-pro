# Agents Pro

[![Release](https://img.shields.io/github/v/release/yitong-expj/herdr-agents-pro?style=flat-square&label=Release&color=2563eb)](https://github.com/yitong-expj/herdr-agents-pro/releases/latest)
[![Tests](https://img.shields.io/github/actions/workflow/status/yitong-expj/herdr-agents-pro/tests.yml?branch=main&style=flat-square&label=Tests)](https://github.com/yitong-expj/herdr-agents-pro/actions/workflows/tests.yml)
[![License](https://img.shields.io/github/license/yitong-expj/herdr-agents-pro?style=flat-square&label=License&color=147d73)](LICENSE)
[![Herdr Mod](https://img.shields.io/badge/Herdr-Mod-7c3aed?style=flat-square)](https://herdr.dev)

**English** · [中文](#中文)

Never miss the agent that needs you. Agents Pro is a mod for the [Herdr](https://herdr.dev) desktop app. It turns the Agents list in the left sidebar into an inbox, shows your plan limits under it, and marks agents that started a server. On macOS it can also call you back from any app.

**[What's new in 1.7.0](https://github.com/yitong-expj/herdr-agents-pro/releases/tag/v1.7.0)** · See local subagents under their parent, distinguish them from `hc` terminals and keep macOS notification windows bounded during long sessions. [Upgrade from 1.6](#upgrade-from-16) · [First install](#install)

![Agents Pro](preview.png)

## The list

The agent that needs you is on top, then the ones that finished while you were away, then the ones still running, and last the ones you have already seen. In this recording, Gemini on a remote machine (`vps`) and Claude Code finish and keep a red dot; Codex asks for approval and moves to the top; opening web-app clears its dot and moves it down. web-app and docs-site (on `vps`) each run a preview server (the globe), infra is parked, and the [Usage](#usage-macos) block sits under the list:

<img src="docs/list.gif" width="400" alt="The Agents list reordering as agents finish and ask for approval, with the Parked row and the Usage block under it">

- **Inbox order**: waiting > unread done > running > read done. Inside one state, the most recent change comes first. Pinned agents stay on top.
- **Unread mark**: an agent that finished while you were looking elsewhere keeps a small red dot on its check mark. The dot goes away when you focus that agent. This is Herdr's own `done` → `idle` change; the mod keeps no read state of its own.
- **Your keys follow the list**: `agent.next`, `agent.prev` and `agent.select` use the order you see. `agent.select {"index":1}` always jumps to the top row.
- **Current agent** — A stripe on the left and a tinted background mark the selected row in your theme’s accent color. Both stay visible as you move the pointer across the list.
- **Readable rows**: a status mark (breathing ring when waiting, turning pixel ring when running, check when done), the agent's icon on a brand-colored tile, the space name, a badge with the machine name for remote agents, a teal globe when the agent has started a server, the session title or status details, and the time in the current state.
- **Every agent Herdr knows**: icons come from Herdr's own program table, so new agents get their icon without an update. 16 agents have a brand color; black-and-white brands and unknown agents use a neutral tile.
- **Parked folder**: hover a row and click the box icon to park an agent you aren't following for now. Parked agents leave the list for the `Parked` row at its bottom (always there, `Parked 0` when empty); click it to show or hide them. They stay there until you move them back (the same button). The `Parked` row shows the most urgent state inside, and turns red when a parked agent needs you.
- Keeps the shipped list's features: pins, sub-agent (helper) trees, "Grouped by space" sort, and the narrow icon rail.

### Running a helper with hc

From an agent inside Herdr, run `hc run --bg --name tree-demo --no-notify --rm sleep 60` to see a temporary child without starting a model. The parent must be in the Agents list. Expand its chevron to see the child. Use `hc --skill` for the installed manual, or see the [official guide](https://github.com/herdrdev/herdr-core/blob/master/crates/herdr-core/src/SKILL.md) and the [Chinese walkthrough](docs/hc-guide.zh-CN.md).

### Native subagents (optional, local)

<img src="docs/subagents.png" width="337" alt="Claude Code showing an hc terminal named test-runner and an Explore subagent" />

In this test, `test-runner` opens its own terminal. The simulated `Explore` event shows how a subagent links back to Claude Code.

Claude Code, Codex and Antigravity CLI subagents have a **Subagent** badge and a role under the terminal running them. If the role is missing, the client name appears instead. The amber spinner indicates a start event. A faded check means the subagent stopped, without implying success. The check clears after 20 seconds. A missing stop can leave the spinner for up to two hours. The list removes leftover events when Herdr reports the owning terminal has exited and confirms its lifetime. Click a native row to open the owning terminal. The parent's chevron folds both kinds of children. A native row has no separate terminal, unread mark or keyboard slot.

**Setup during installation.** `node install.mjs` copies the mod and sets up local Codex, Claude Code and Antigravity CLI subagent tracking for existing client folders. It adds the two missing Agents Pro hooks as needed and records trust only for its own verified Codex commands. There is no setup panel, prompt or repeated trust check in Herdr. Open new local sessions after installation. Claude Code still uses workspace trust.

Use Node.js 22.12+ and Python 3.11+ with default homes. The installer looks for Node and Python in `/opt/homebrew/bin`, `/usr/local/bin` and `/usr/bin`. Use `node install.mjs --without-subagents` for a copy without client configuration changes. Running the installer again picks up newly installed clients. For custom configurations, follow the manual steps below.

**Manual installation.** On macOS or Linux, back up your settings first. For Codex and Claude Code, append one group to each of `hooks.SubagentStart` and `hooks.SubagentStop`. Keep existing groups. Use an absolute Node.js path if needed. The examples assume the default Herdr home.

**Claude Code** — Append this group to both arrays in `~/.claude/settings.json`.

```json
{"hooks":[{"type":"command","command":"if [ -n \"$HC_TERMINAL_ID\" ]; then node \"$HOME/.config/herdr-app/mods/agents-pro/helper/native-event.mjs\" claude-code; fi","timeout":5}]}
```

**Codex** — Merge these groups into `~/.codex/hooks.json`. Check `command -v node` first and substitute the installed absolute path in both commands. The two `statusMessage` values identify the entries in `/hooks`. If upgrading unnamed entries, add just the matching `statusMessage` to each existing handler. Renaming requires a new review.

```json
{
  "hooks": {
    "SubagentStart": [
      {
        "hooks": [
          {
            "type": "command",
            "statusMessage": "Agents Pro · Subagent started",
            "command": "if [ -n \"$HC_TERMINAL_ID\" ]; then \"/opt/homebrew/bin/node\" \"$HOME/.config/herdr-app/mods/agents-pro/helper/native-event.mjs\" codex; fi",
            "timeout": 5
          }
        ]
      }
    ],
    "SubagentStop": [
      {
        "hooks": [
          {
            "type": "command",
            "statusMessage": "Agents Pro · Subagent stopped",
            "command": "if [ -n \"$HC_TERMINAL_ID\" ]; then \"/opt/homebrew/bin/node\" \"$HOME/.config/herdr-app/mods/agents-pro/helper/native-event.mjs\" codex; fi",
            "timeout": 5
          }
        ]
      }
    ]
  }
}
```

Open new Herdr sessions after setup. Claude Code uses its own workspace trust and hook settings. See [Codex hooks](https://developers.openai.com/codex/hooks/) and [Claude Code hooks](https://code.claude.com/docs/en/hooks). Remove just those groups to disable reporting. No remote installation or history import is included. Events require the terminal ID in the hook environment and a shared local Herdr data folder.

**Manual review for custom setups.** In a local Codex session, enter `/hooks`. **The t key on the Event list trusts all pending hooks.** Select SubagentStart and press Enter. Select the Agents Pro entry and check the entire command against your installed template. Press `t` to trust the selected entry. Press Esc and repeat for SubagentStop. You can disable individual entries here.

**Antigravity CLI (agy).** The installer detects `~/.gemini/antigravity-cli` and adds one `agents-pro` group to `~/.gemini/config/hooks.json`. It leaves other groups and existing disabled groups alone. [Antigravity hooks](https://antigravity.google/docs/hooks/?tab=cli) use `SessionStart` and `Stop`. Only conversations with distinct child and root IDs appear. These rows use the client name. Use the removal command below for standard installations. This integration is separate from Gemini CLI. Child terminals created with `hc run --parent` work independently of all three integrations.

**Codex fallback.** If a local Codex hook lacks the terminal ID, the visible list can still show the task name from a matching pair of CLI start and finish markers. Hooks take precedence for the current turn. A check from the previous turn can remain next to a new task until its 20 seconds are up. This best-effort fallback needs the English CLI layout and an attached pane at the bottom. Hidden or wrapped markers, long output or a very short task can be missed. It does not change the shell environment policy.

### Agent messages and session titles

Local and remote agents follow the same title rules. Install Agents Pro only in the Herdr desktop app that shows the list. No changes to agents or remote machines are needed for this feature.

A custom pane name takes priority, followed by a custom tab name if only one agent uses that tab. Next come the agent’s latest status message (`report.msg`), reported title (`report.title`), reason for waiting and terminal title. Messages can include reply excerpts. The list strips common formatting and short acknowledgments and limits report text to 120 characters. When a report clears, the previous message disappears.

When the list sees a Codex turn finish, the gray line and tooltip can show the opening sentence of the reply, up to 64 characters. Manual names and native reports still take priority. This excerpt comes before the terminal title. It clears on the next turn. Cards keep the original title rules. A visible work marker can identify an answer even after the question scrolls away. For longer answers, the list can follow the text as it appears and check it again at completion. Fast output, scrolling, a hidden window or a custom footer may prevent extraction. The list does not backfill turns completed before installation or reload.

For Codex, the gray line can show **Tasks 3/5 · 69% ctx** or **GPT-6.3-Astra · high · 69% ctx** when there is no useful title. `ctx` is the share of the conversation context in use. Plan limits stay in Usage. Which fields appear depends on the terminal title and status line. Hidden or customized status lines may provide none. The last choices are a distinctive Git branch and the agent name alone. Internal terminal IDs are omitted.

## Cards and ⌃⌥O (macOS)

Both are off until you turn them on with the gear next to the sort button. In this recording Herdr is open on the desktop, but another app has the focus. Codex asks for approval: a card slides in at the top right, and one click takes you to it. Later Claude Code asks too: another card slides in, and this time ⌃⌥O brings Herdr forward on it, at the top of the list:

![A notification card over another app, and the ⌃⌥O shortcut](docs/cards.gif)

- **Notifications**: a small card over every app when an agent needs you, or finishes while you are away. Click it to jump to that agent. Point at it to keep it; × closes it. With install step 4, the original notice stays hidden when the helper responds. If the helper stalls, Herdr shows its own notice. A delayed card can still appear after recovery.
- **During bursts**, the helper reuses up to three card windows. It prepares each new window in stages so it can handle shortcuts between steps. For agents reporting a state timestamp, the helper filters repeated deliveries of the same event from multiple windows for 30 seconds (up to 256 recent events). A newer notification for the same terminal replaces the pending one. Only the three most recent pending cards are kept. Invalid or incomplete settings leave the last valid configuration active while the helper retries.
- **Global shortcut** (any app): ⌃⌥O brings Herdr forward on the agent at the top of the list.
- **Shortcuts in Herdr**: ⌃⌥↑ / ⌃⌥↓ select the agent above or below the current one. Changing them in Settings updates Herdr's own `keys.json`.

The agents in both recordings are sample terminals that report their status the way agents do (OSC 7501); the plan limits in the list recording are sample numbers.

## Usage (macOS)

On by default on macOS; turn it off in Settings, where you can also toggle each agent installed on this Mac (`Claude Code`, `Codex`, `Antigravity`, `Grok`, `Kimi`) individually. Disabled agents are neither shown in the Usage block nor read or queried by the helper. A `Usage` block under `Parked` shows your plan limits, one group per enabled agent on this Mac.

- The helper reuses its network and command readers. If an HTTP response or agy output exceeds 2 MiB, the helper stops reading it and keeps the previous limits.
- Each limit (for example `5h` and `Week`) has a bar, the share used, and the time until it resets. Bars turn amber at 70% and red at 90%. Only the limits your plan has are shown: some plans have no 5h limit (for example Codex Pro or Antigravity Free) and Kimi's newer plans have a month instead of a week. A green dot marks an agent that runs in Herdr now.
- It checks about once a minute (Claude Code native OAuth and Antigravity every 2 minutes; local passive tap status every 15 seconds with zero upstream requests). The arrow on the `Usage` row checks now. The last limits are kept when you turn Usage off or quit Herdr: turning it on again shows them at once, faded with their age, and each agent is checked again only when its turn comes.
- Antigravity's limits come from its own CLI, `agy usage --json` (agy 1.5.22 or later), with agy's own sign-in: the way Google supports for scripts. It shows them per model group (Gemini; Claude and GPT).
- For the others it uses the login that each agent's own CLI keeps on this Mac. It never signs in, renews or changes that login. When a login has expired, the row says so; run that agent and it renews it. If an endpoint rejects the token (`401`/`403`), polling stops automatically until the token changes or you click **Check now**. Errors show in red even while cached limits remain visible.
- Claude Code set to a relay (`ANTHROPIC_BASE_URL` in `~/.claude/settings.json`): Agents Pro **never** sends synthetic messages to your relay. Instead, it includes an opt-in local passive tap (`helper/relay-tap.mjs`, requires Node.js) that listens only on `127.0.0.1` (port `47821`), respects `HTTPS_PROXY`/`HTTP_PROXY`/`NO_PROXY` and macOS system proxy (`scutil --proxy`), and transparently forwards your real Claude Code traffic to the relay, reading `anthropic-ratelimit-unified-*` headers (`5h`, `Week`, `Fable`) and any real error messages directly from your real responses. When you aren't running Claude Code, zero requests are sent; once a cached window's reset time passes, it displays as locally reset (`0%`) until your next turn. To enable it, run `node ~/.config/herdr-app/mods/agents-pro/helper/relay-tap.mjs install` and open a new Claude Code session (check with `status`; run `uninstall` to remove the LaunchAgent and restore `~/.claude/settings.json` from backup). Without the tap, `sub2api` relays still read `/v1/usage` (read-only), while CRS and generic relays show a setup hint without probing.
- Signed in with an API key, or Codex set to a relay (`model_provider`), an agent shows no plan limits; its row says so.
- So far Codex, Antigravity and Claude Code through a CRS relay have been checked against real accounts; the passive local tap has also been verified against local mock relays (including proxy tunneling and error capture), live CRS `/health`, and macOS LaunchAgent lifecycle, and updates limits on live turns as Claude Code runs. Claude Code with a plan login, sub2api, Grok and Kimi follow what their services answer today, but haven't been seen working yet.

## Server badge

Agents often start a server, such as a preview page or a dev server. When a program under an agent's terminal listens on a TCP port, the agent's row gets a small teal globe after the project name, however many ports there are. Hover it to see one line per port: the address and the command that opened it.

- It doesn't check what a port serves. A database, a debugger port (`node --inspect`), an MCP server or an `ssh -L` tunnel that the agent started gets the globe too; the command in the tooltip tells you which it is.
- It works on any platform, for agents on this computer and on your other machines (through Herdr's own connection).
- Every 10 seconds, while the window is on screen, it runs `ps` and `lsof` once on each machine with agents, and finds the programs under each agent's terminal that listen on a TCP port. The agent's own port (Antigravity has one) and a browser a tool drives don't count.
- A server that detaches from the terminal (`nohup … &` in a subshell, a daemon) isn't found.
- Always on; there is no switch for it.

## Upgrade from 1.6

Keep your existing sidebar layout and settings. [Download 1.7.0](https://github.com/yitong-expj/herdr-agents-pro/archive/refs/tags/v1.7.0.zip), extract it and open a terminal in the folder containing `install.mjs`. Use Node.js 22.12 or later.

**Choose one command.** The default installer adds local hooks for detected clients and records trust for the two verified Agents Pro Codex hooks. [Review the files it changes](#before-you-install).

| What you want | Run |
| --- | --- |
| Upgrade only and leave client settings untouched | `node install.mjs --without-subagents` |
| Upgrade and set up local subagent tracking (also requires Python 3.11+) | `node install.mjs` |

If you added hooks, start new local agent sessions. The copy-only option leaves existing hooks in place. The sidebar can still recognize [visible Codex task markers](#native-subagents-optional-local).

## Install

Ask the agent in your Herdr window:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/yitong-expj/herdr-agents-pro
Run node install.mjs from the repository to set up local Claude Code, Codex and Antigravity CLI subagent hooks, including trust for the two verified Agents Pro Codex commands.
Use the mod for the agents block of my sidebar layout and as that layout's toast mod.
```

Or by hand:

1. From the repository, run `node install.mjs` to copy the mod and configure local subagent hooks, including Codex trust. Add `--without-subagents` to skip hook setup.
2. If you still use the shipped `main` layout, duplicate it first:
   `herdr-app do layout.clone '{"name":"main","as":"my-main"}'`
3. In your layout file (for example `~/.config/herdr-app/layouts/my-main.json`), find the block with `"id": "agents"` and change its `content` to:
   ```json
   "content": { "mod": "agents-pro" }
   ```
4. In the same file, add this line at the top level (next to `"name"`):
   ```json
   "toast": "agents-pro",
   ```
   Agents Pro then draws Herdr's notices. They look the same as before, except one: while notification cards are on, Herdr's own notice for an agent ("Claude Code finished", "… needs you") closes when the card helper responds. Without this line you get both. Settings says so while the line is missing.
5. Run `herdr-app check ~/.config/herdr-app/mods/agents-pro`, then `herdr-app status` and look for `"errors": []`.

To undo, first run `node ~/.config/herdr-app/mods/agents-pro/helper/relay-tap.mjs uninstall` if you installed the optional local relay tap (so `~/.claude/settings.json` is restored). From the repository run `node install.mjs --remove-subagents` to remove the standard subagent integrations. For custom setups, review the matching commands and trust entries manually. Keep other clients’ hooks in their original order. Then set the block back to `{ "mod": "sheet-side", "props": { "part": "agents" } }`, remove the `"toast": "agents-pro"` line, and delete the `agents-pro` folder.

## Before you install

Mods run as trusted code, so here is what this one does:

- `node install.mjs --remove-subagents` removes matching groups in the three clients and their verified Codex trust entries. It leaves the mod and its data in place. It stops before writing if a matching definition is modified, a trust entry is unexpected or removing a group would shift a later Codex group. Run it before manually deleting any hooks. It cannot identify trust entries whose hook definitions are already gone.
- The repository installer `node install.mjs` reads `~/.codex/hooks.json`, `~/.codex/config.toml`, `~/.claude/settings.json` and `~/.gemini/config/hooks.json` for installed clients. These files can contain other settings. Its offline helper `helper/trust-codex.py` checks the commands, script digest and file snapshots. It appends missing Agents Pro hook groups to the JSON files, which can change JSON formatting. It writes only the two associated Codex `trusted_hash` values in the TOML file. A renamed command may retain its earlier review only when the previous hash matches that exact definition without its name. It leaves disabled entries and unrelated trust records alone. Each changed file is replaced atomically. There are no network calls or hook executions during setup. Use `--without-subagents` to skip this step. The running mod never manages hook settings.

- Once per second and on leaving the working state, the visible list checks the bottom 24 active rows of attached local Codex panes for task markers. During work it can reuse markers parsed from a reply sample less than 800 ms old. No raw rows are cached. It keeps only matching child task names and state in memory. A task name can be visible when screen sharing. There is no scrollback read or disk log. This fallback runs independently of hook installation.
- The optional **Subagent** integration runs a Node.js command from the client's hooks. A hook payload may include a final reply. The script reads up to 4 MiB of input and writes only the role, terminal address, provider, hashed child identifier, event kind and time to `data/agents-pro/native/`. The visible list checks that folder once per second and removes superseded or expired event files. Files can remain while the list is closed or hidden. No messages or transcript paths are saved. The hook does not access the network.
- **Codex reply excerpts** can expose private text in the sidebar, including when sharing your screen. While the Herdr window is visible, the list can read up to 24 rows from the bottom of each working Codex terminal every 800 ms. When following a candidate sentence, that limit increases to 64 rows to handle fast output. On completion it may check up to 64 rows once, even if the window is hidden. These reads can include prompts and other visible output. During generation it keeps a candidate sentence and temporary numeric fingerprints of text lines in memory to check that successive screens overlap. Only the current excerpt remains after the check. It never writes this excerpt to disk or passes it to notification cards. It does not request scrollback or open session files.
- For Codex rows without a useful title, the mod checks the second-to-last row in Herdr’s attached terminal view for task progress, model, reasoning effort and context use. The list refreshes these fields every three seconds while visible. A notification may check the row when it is created. The mod discards the raw line, does not scan chat history or read agent databases, and runs no extra commands for this.
- Agent messages may contain reply text. If you enable cards, that text can appear over other apps. The card summary passes through a local JSON file in `data/agents-pro/inbox/` that the helper removes when it processes the card. The list keeps no message history.
- The list makes no network requests. Only Usage goes online, and it is on by default (turn it off in Settings before the first check if you don't want this): the script asks `api.anthropic.com` (native OAuth only), `chatgpt.com`, `cli-chat-proxy.grok.com` and `api.kimi.com` for your plan limits, each with that agent's own login, and runs `agy usage --json` for Antigravity's. If Claude Code is set to a relay (`ANTHROPIC_BASE_URL` in `~/.claude/settings.json`), it **never** sends `/v1/messages` requests: it only sends read-only `GET /health` (and for `sub2api`, `/setup/status` and `/v1/usage`), or reads passive state recorded by the opt-in local tap (`helper/relay-tap.mjs`) from your own real Claude Code traffic.
- To pin an agent it calls `hc label <terminal> herdr.pinned=1`, the same core label that Herdr's own pin uses. To park one it calls `hc label <terminal> agents-pro.parked=1`; moving it back removes that label.
- For the server badge (always on, any platform), the mod runs `/bin/sh -c 'ps …; lsof …; ps …'` through `exec`, every 10 seconds while the window shows, on each machine that has agents (remote ones through Herdr), and `hc get <terminal> --json` for each agent's process id. The last `ps` reads the command lines of the listening programs only, for the tooltip; they stay on your screen. Both only read. There is no switch for it.
- Apart from explicit setup actions and local subagent event cleanup, with notifications, the global shortcut and Usage off, the list runs only the server badge's `ps` and `lsof` and `hc get`, and writes only its own `localStorage` (state-change times, folded helpers, pending pins, whether the Parked folder and the Usage block are open).
- Notifications and the global shortcut are off until you turn them on; Usage is on until you turn it off. On macOS, while any of them is on, the mod runs `helper/helper.js` (so, by default, as soon as the list first shows), a script in this folder, in the background with macOS's own `osascript` (nothing to download or build). For the script, the mod uses `exec` only to start and stop it (`/bin/sh`, `/bin/kill`, `/bin/sleep`). The script draws the cards, listens for the one shortcut, brings Herdr forward, and runs Herdr's own CLI. For Usage it also reads the agents' logins: `~/.codex/auth.json`, `~/.grok/auth.json`, `~/.kimi-code/` or `~/.kimi/credentials/kimi-code.json`, and Claude Code's Keychain item (through `/usr/bin/security`) or `~/.claude/.credentials.json`; and, for relays, the `env` of `~/.claude/settings.json` and the top of `~/.codex/config.toml`. It never writes them. For Antigravity it runs `agy usage --json` (with auto-update off for that run). It exits when all three are off or Herdr quits. It needs no Accessibility permission.
- As your layout's toast mod, it draws Herdr's notices the way the shipped `toast` mod does. It hides an agent’s own notice only when cards are enabled and the helper removes a temporary empty file from `data/agents-pro/inbox/` within three checks spaced 200 ms apart. There is no extra polling while idle.
- It keeps its settings and the script's files in `~/.config/herdr-app/data/agents-pro/`, Usage's last limits (`usage.json`) included. Only if you explicitly run `node ~/.config/herdr-app/mods/agents-pro/helper/relay-tap.mjs install`, it installs a `127.0.0.1` Node.js LaunchAgent (`~/Library/LaunchAgents/dev.herdr.agents-pro.relay-tap.plist`), backs up `~/.claude/settings.json` to `data/agents-pro/claude-settings.json.bak`, sets `env.ANTHROPIC_BASE_URL` to `http://127.0.0.1:47821`, and ensures `127.0.0.1`/`localhost` are included in any existing `NO_PROXY`/`no_proxy` env entry (`uninstall` removes the LaunchAgent and restores `env.ANTHROPIC_BASE_URL`).
- Changing a "Shortcuts in Herdr" key rewrites only that key's line in `~/.config/herdr-app/keys.json`; it saves the old file as `data/agents-pro/keys.json.bak` first, and refuses a key you already use.

## Notes

- The Tests badge tracks the latest run on `main`. GitHub Actions runs `node --test tests/*.test.mjs experiments/*.test.mjs` on Ubuntu for branch pushes and pull requests. The four macOS desktop tests run separately. See [RECIPE.md](RECIPE.md#done-when) for instructions.
- Tested with Herdr app 0.1.20 and 0.1.21 on macOS. Notifications, shortcuts and Usage: Herdr app 0.1.21, macOS 26. On other systems the list works and Settings says those are macOS only.
- A shortcut another tool (Hammerspoon, Raycast…) also binds may run both; macOS only reports it when it refuses the key.
- Times start at `<1m` after you install it, because the last state-change times are stored per mod.
- Brand colors live in `BRANDS` in `mods/agents-pro/agents.js`, keyed by agent app or program key.
- `RECIPE.md` describes the mod in full, so an agent can rebuild it if a Herdr update breaks these files.
- Run `node --test tests/recipe-size.test.mjs` before publishing. The repository warns above 55,000 bytes and fails at 64,000 bytes to leave room for the gallery's size limit.

## License

Apache License 2.0. This mod is modified from the `sheet-side` mod shipped with Herdr, which is also Apache-2.0; see `LICENSE`. Program icons are Herdr's own and are not included here.

---

## 中文

不再错过等你处理的 agent。Agents Pro 是 [Herdr](https://herdr.dev) 桌面 App 的 mod。它把左侧栏的 Agents 列表改成收件箱，在列表下面显示套餐额度，并标出开了服务的 agent。在 macOS 上，你在别的 App 里时，它也能叫你回来。

**[1.7.0 更新说明](https://github.com/yitong-expj/herdr-agents-pro/releases/tag/v1.7.0)** · 侧栏现在可以区分本机 subagent 与 `hc` 子终端。macOS 通知窗口会重复使用，避免长时间运行后越积越多。[从 1.6 升级](#从-16-升级) · [首次安装](#安装)

## 列表

列表按下面的顺序排：

- 等你处理的 agent 排在最上面。
- 接着是你离开时已经完成的 agent。
- 然后是还在运行的 agent。
- 最后是你已经看过的 agent。

录屏里：

- 远程机器（`vps`）上的 Gemini 和 Claude Code 先后完成，各自留着红点。
- Codex 请求确认，移到最上面。
- 打开 web-app 后，它的红点消失，它移到下面。
- web-app 和 docs-site（在 `vps` 上）各开着一个预览服务（地球图标），infra 收进了 Parked，列表下面是 [Usage](#用量-usagemacos) 块。

<img src="docs/list.gif" width="400" alt="agent 完成和请求确认时，Agents 列表重新排序；下面是 Parked 行和 Usage 块">

- **收件箱排序**：等你处理 > 未读完成 > 运行中 > 已读完成。同一状态里，最近变化的排在前面。置顶的 agent 始终在最上面。
- **未读红点**：agent 完成时如果你没在看它，它的对勾右上角会出现一个小红点。你切到这个 agent 后，红点就会消失。这直接用 Herdr 自己的 `done` → `idle` 状态变化，mod 不另外记录已读状态。
- **快捷键跟随列表顺序**：`agent.next`、`agent.prev` 和 `agent.select` 都按你看到的顺序移动。`agent.select {"index":1}` 总是跳到最上面一行。
- **当前选中的 agent** 左侧有一条主题色竖线，整行带同色浅底。鼠标移过列表时，这两个标记都会保留。
- **每一行都容易看懂**，从左到右依次是：
  - 状态标记：等你处理时是呼吸的圆环，运行中是转动的像素圈，完成时是对勾。
  - 品牌色底块上的 agent 图标。
  - 空间名。远程 agent 的空间名后面还有一个机器名徽标；agent 开了服务时，再跟一个青色的小地球。
  - 会话标题或状态信息。
  - 停留在当前状态的时长。
- **Herdr 认得的 agent 都支持**：图标直接取自 Herdr 自带的程序表。Herdr 以后新增 agent，图标会自动出现，不用更新这个 mod。有 16 种 agent 配了品牌色。标志只有黑白的品牌，以及 Herdr 新增的 agent，用中性底块。
- **Parked 文件夹**：暂时不跟进的 agent，可以收进文件夹。
  - 列表最底下始终有一行 `Parked`。没有收进去的 agent 时，它显示 `Parked 0`。
  - 把鼠标移到某一行上，点盒子图标，这个 agent 就离开列表，收进 `Parked`。
  - 点 `Parked` 行，展开或收起里面的 agent。
  - 收进去的 agent 不会自己出来。要移回列表，再点一次同一个按钮。
  - `Parked` 行显示里面最急的状态。里面有 agent 等你时，这一行变红。
- **保留 Herdr 自带列表的功能**：置顶、子终端树、「按空间分组」排序和窄栏图标模式都还在。

### 使用 hc 启动子终端

让 Herdr 列表中的主 agent 运行 `hc run --bg --name tree-demo --no-notify --rm sleep 60`。展开主行的小箭头，就能看到临时子行。这个例子不消耗模型额度。用 `hc --skill` 阅读本机完整手册。[中文操作指南](docs/hc-guide.zh-CN.md)还介绍了跨产品分工、结果汇报、人工接管和远程运行。

### 跟踪 subagent（可选，仅限本机）

<img src="docs/subagents.png" width="337" alt="Claude Code 下同时显示 test-runner 子终端和 Explore subagent" />

图中点击 `test-runner` 会打开独立子终端。点击 `Explore` 会回到 Claude Code。截图使用了模拟的 `Explore` 事件。

Claude Code、Codex 和 Antigravity CLI 在会话内启动的 subagent 会显示在所属终端下方。每行都有 **Subagent** 标记和角色名。缺少角色名时，显示客户端名称。琥珀色转圈表示已收到启动事件。淡绿色对勾表示已停止，不能据此判断任务成功。对勾保留 20 秒。漏掉停止事件时，转圈最多保留 2 小时。Herdr 确认终端已退出并提供起止时间后，列表会清理这段时间内的残留事件。点击 subagent 会回到所属终端。subagent 没有独立终端、未读红点或快捷键序号。主行的小箭头可同时折叠 subagent 和 `hc` 子终端。

**安装时自动配置**

运行 `node install.mjs` 后，安装程序复制 mod，补齐本机 Claude Code、Codex 和 Antigravity CLI 缺少的 subagent 钩子，并为 Agents Pro 的两条标准 Codex 命令写入信任记录。侧栏不显示安装提示，也没有确认按钮。新开的本机会话会使用这些配置。Claude Code 仍遵循工作区信任设置。

请使用 Node.js 22.12 或更高版本、Python 3.11 或更高版本和默认配置目录。安装程序在 `/opt/homebrew/bin`、`/usr/local/bin` 和 `/usr/bin` 下查找运行环境。只复制 mod 时，使用 `node install.mjs --without-subagents`。以后新装客户端时，可重新运行安装程序。自定义配置可按下面的步骤手动接入。

**手动安装**

1. 备份对应的 `~/.claude/settings.json` 或 `~/.codex/hooks.json`。
2. 运行 `command -v node`，把[对应示例](#native-subagents-optional-local)中的 Node 路径换成本机的绝对路径。
3. 在 `hooks.SubagentStart` 和 `hooks.SubagentStop` 数组末尾分别追加缺失的命令组。已有未命名的 Codex 钩子时，只给原命令补上示例中的 `statusMessage`。改名后需要重新审核。

**手动检查时，不要在 Event 列表按 t。这个键会信任全部待审核的钩子。**

1. 在本机 Codex 输入 `/hooks`，按 Enter。
2. 按 ↓ 找到 SubagentStart，按 Enter。
3. 选中 Agents Pro 的启动项。对照安装时的完整命令，核对无误后按 `t`。已信任但未启用时，按 Space。
4. 按 Esc 返回。对 SubagentStop 的停止项重复操作。

未启用跟踪时，Codex 仍可启动 subagent。

**Antigravity CLI（agy）** 的安装程序检查 `~/.gemini/antigravity-cli`，在 `~/.gemini/config/hooks.json` 中添加一组 `agents-pro`。原有分组和停用设置保持不变。按 [Antigravity 钩子文档](https://antigravity.google/docs/hooks/?tab=cli)，使用 `SessionStart` 和 `Stop`。只有当前会话与根会话的编号不同时才显示子行，名称显示为 Antigravity。Gemini CLI 需要另外接入。

**Codex 兼容处理**。钩子拿不到终端编号时，侧栏会从本机 Codex 的启动和结束标记识别 subagent 的任务名。收到本轮钩子事件后，优先采用钩子。上一轮的对勾可与新任务同时显示，满 20 秒后自动消失。此功能依赖英文终端布局。窗口隐藏、向上滚动、标记换行、输出太长或任务太短时，可能漏掉。无需修改 Codex 的环境隔离设置。

钩子需要读取 `HC_TERMINAL_ID` 并与 Herdr 共用数据目录。不导入历史记录。通过 `hc run --parent` 创建子终端不依赖这些钩子。

### Agent 消息和会话标题

只需在显示列表的 Herdr 桌面端安装 Agents Pro。会话标题功能对本机和远程 agent 都生效，无需修改 agent 配置，也无需在远程机器上安装任何组件。

侧栏灰字、悬停提示和通知卡片优先显示自定义窗格名称。标签页里只有一个 agent 时，第二选择是自定义标签页名称。接着依次尝试最新状态消息（`report.msg`）、上报标题（`report.title`）、等待原因和终端标题。等待原因包括「等待授权」「等待回答」「等待登录」。状态消息可能包含回复片段。列表会去掉常见格式标记和简单应答语，上报内容最多显示 120 个字符。agent 清除消息后，列表不再显示上一条。

当列表观察到 Codex 完成一轮回复时，灰字和悬停提示会尝试显示回复首句，最多 64 个字符。手动名称和原生报告仍然优先。摘录排在终端标题之前。下一轮开始时清除摘录。通知卡片沿用原有规则。即使问题已经滚出屏幕，列表也能根据工作耗时标记识别回复。对于长回复，列表会尝试在生成时捕获首句，等回合结束后核对正文。输出过快、查看历史、窗口被遮挡或自定义状态栏都可能导致提取失败。安装或重新加载前已完成的回合不会补读。

Codex 没有可用摘录或标题时，灰字会优先显示任务进度，例如 **Tasks 3/5 · 69% ctx**。没有进度时可以显示 **GPT-6.3-Astra · high · 69% ctx**。`ctx` 表示本次对话已经使用的上下文比例。套餐额度仍在 Usage 中显示。实际可显示的字段取决于 Codex 的终端标题和状态栏。隐藏或自定义状态栏后，可能无法识别这些字段。最后两项选择是能区分会话的 Git 分支名和 agent 名称。列表不再附加内部终端编号。

## 通知卡片和 ⌃⌥O（macOS）

这两项默认关闭。点排序按钮旁边的齿轮，在设置里打开。录屏里：

1. Herdr 开在桌面上，但当前在用的是别的 App。
2. Codex 请求确认，右上角滑出一张卡片。点一下卡片，就跳到 Codex。
3. 之后 Claude Code 也请求确认，又滑出一张卡片。这次按 ⌃⌥O，Herdr 切到前台，并选中排在列表最上面的 Claude Code。

![别的 App 上方的通知卡片，以及 ⌃⌥O 快捷键](docs/cards.gif)

- **通知**：agent 等你处理，或在你离开时完成，会在所有 App 上方弹出一张小卡片。点卡片就跳到那个 agent。鼠标停在卡片上，卡片就不会消失；点 × 关闭。完成安装第 4 步后，辅助进程正常响应时，Herdr 会隐藏原生通知。辅助进程卡住时，Herdr 会显示原生通知。恢复后仍可能收到迟到的卡片。
- **通知密集时**，辅助进程最多复用 3 个卡片窗口。新窗口分步加载，辅助进程可以在步骤之间处理快捷键。如果 agent 提供状态变更时间，辅助进程会在 30 秒内过滤多个窗口重复投递的同一事件，最多记住最近 256 条。同一终端的新通知会替换待显示的旧通知。队列只保留最近 3 张待显示的卡片。如果配置文件不完整或格式有误，辅助进程会沿用上一次有效设置并重试。
- **全局快捷键**（任何 App 里都能用）：⌃⌥O 把 Herdr 切到前台，并选中列表最上面的 agent。
- **Herdr 内快捷键**：⌃⌥↑ / ⌃⌥↓ 选中当前 agent 的上一个或下一个。在设置里改键，改的是 Herdr 自己的 `keys.json`。

两段录屏里的 agent 都是示例终端，它们像 agent 一样上报状态（OSC 7501）。列表录屏里的套餐额度是示例数字。

## 用量 Usage（macOS）

在 macOS 上默认开启，可以在设置里关闭总开关，也可以针对这台 Mac 上已安装的 agent（`Claude Code`、`Codex`、`Antigravity`、`Grok`、`Kimi`）单独开关；关闭的 agent 既不会显示在列表里，脚本也不会去读它的凭据或发请求。开启时，`Parked` 下面多出一块 `Usage`，显示各已启用且装在这台 Mac 上的 agent 的套餐额度。

- 辅助进程复用网络和命令输出的读取逻辑。HTTP 响应或 agy 命令输出超过 2 MiB 时，辅助进程停止读取，保留上次有效额度。
- 每项额度（例如 `5h`、`Week`）有一根进度条、已用比例和距离重置的时间。用到 70% 变黄，90% 变红。只显示你的套餐实际有的额度：有的套餐没有 5h 额度（例如 Codex Pro、Antigravity Free），Kimi 的新套餐没有周额度，改为月额度。正在 Herdr 里运行的 agent，名字后面有一个绿点。
- 大约每分钟查一次。Claude Code（原生登录）和 Antigravity 每 2 分钟查一次；如果装了本地中转旁路监听，每 15 秒读一次本地状态文件，**不向中转发额外请求**。点 `Usage` 行上的箭头，马上查一次。关掉 Usage 或退出 Herdr 时，最近一次的额度会保留。再打开时，它马上显示这些额度，变淡并标出是多久前查的；每个 agent 到了自己的间隔才重新查。
- Antigravity 的额度来自它自己的命令行：`agy usage --json`（agy 1.5.22 或更新），用 agy 自己的登录。这是 Google 支持脚本使用的方式。额度按模型分组显示：Gemini；Claude and GPT。
- 其他 agent，它用各自命令行在这台 Mac 上保存的登录信息。它不登录，不续期，也不改动这些登录信息。登录过期时，这一组会提示；运行一次那个 agent，它会自己续期。如果接口返回 `401`/`403` 认证拒绝，脚本会自动停止轮询，直到凭据变化或你手动点刷新。接口或账号报错时，即使保留缓存进度条也会用红字显示报错详情。
- Claude Code 走中转时（`~/.claude/settings.json` 里设了 `ANTHROPIC_BASE_URL`）：Agents Pro **不会**再向中转发任何假消息探针。它提供一个可选的本地透明旁路监听（`helper/relay-tap.mjs`，需 Node.js），仅监听 `127.0.0.1:47821`，支持环境变量和 macOS 系统代理（`scutil --proxy`）下的 HTTPS `CONNECT` 转发，原样转发你本机真实 Claude Code 的请求，并从真实响应头和真实报错体里被动抄录 `Week`、`Fable`、`5h` 以及账号受限/异常提示；不用 Claude Code 时发出 0 个请求，窗口过了重置时间后本地自动显示为已重置（`0%`）。开启命令：`node ~/.config/herdr-app/mods/agents-pro/helper/relay-tap.mjs install`，然后新开 Claude Code 会话即可生效（可用 `status` 查看状态，`uninstall` 可移除 LaunchAgent 并还原 `~/.claude/settings.json`）。未装本地监听时，`sub2api` 仍通过只读 `/v1/usage` 读额度，CRS 与通用中转则提示安装本地监听，不发探测请求。
- 用 API key 登录的 agent，以及走中转（设了 `model_provider`）的 Codex，不显示套餐额度，这一组会说明。
- 目前 Codex、Antigravity、走 CRS 中转的 Claude Code 用真实账号验证过；本地旁路监听已通过本地 mock 服务（含代理转发与错误识别）、CRS `/health` 与 macOS LaunchAgent 启停验证，会在真实 Claude Code 对话响应时自动更新额度。用订阅登录的 Claude Code、sub2api、Grok、Kimi 按各家服务现在的返回格式实现，还没有见过成功返回。

## 服务徽标

agent 经常会开一个服务，比如预览页面或开发服务器。agent 终端下面有程序在监听 TCP 端口时，这个 agent 的项目名后面会多一个青色的小地球图标。不管开了几个端口，都只显示这一个图标。鼠标悬停时，每个端口一行，列出地址和打开这个端口的命令。

- 它不检查端口上跑的是什么。agent 起的数据库、调试端口（`node --inspect`）、MCP 服务器或 `ssh -L` 转发，也会显示地球；看悬停提示里的命令就知道是哪一种。
- 所有平台都能用。这台电脑上的 agent 和你其他机器上的 agent 都会检测（远程机器通过 Herdr 自己的连接）。
- 窗口显示在屏幕上时，每 10 秒在每台有 agent 的机器上运行一次 `ps` 和 `lsof`，找出每个 agent 终端下面在监听 TCP 端口的程序。agent 程序自己的端口（Antigravity 有一个）和工具控制的浏览器不算。
- 脱离了终端的服务（例如在子 shell 里 `nohup … &`，或者守护进程）检测不到。
- 一直开启，没有开关。

## 从 1.6 升级

保留现有侧栏布局和设置即可。[下载 1.7.0](https://github.com/yitong-expj/herdr-agents-pro/archive/refs/tags/v1.7.0.zip)，解压后在包含 `install.mjs` 的目录中打开终端。请使用 Node.js 22.12 或更新版本。

**以下命令二选一。** 默认安装程序会为检测到的本机客户端添加钩子，并为核验通过的两条 Agents Pro Codex 钩子写入信任记录。请先查看[配置变更范围](#安装前须知)。

| 你的需求 | 运行命令 |
| --- | --- |
| 只升级 mod，保留客户端配置 | `node install.mjs --without-subagents` |
| 同时配置本机 subagent 跟踪，另需 Python 3.11 或更新版本 | `node install.mjs` |

添加钩子后，请新开本机 agent 会话。只升级 mod 会保留已有钩子。即使没有钩子，侧栏仍可能从可见的 Codex 窗格识别 subagent。

## 安装

在 Herdr 窗口里对 agent 说：

```text
Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/yitong-expj/herdr-agents-pro
Run node install.mjs from the repository to set up local Claude Code, Codex and Antigravity CLI subagent hooks, including trust for the two verified Agents Pro Codex commands.
Use the mod for the agents block of my sidebar layout and as that layout's toast mod.
```

也可以手动安装：

1. 在仓库根目录运行 `node install.mjs`，复制 mod 并配置本机 subagent 钩子，包括两条 Codex 信任记录。只复制 mod 时，加上 `--without-subagents`。
2. 如果你还在用 Herdr 自带的 `main` 布局，先复制一份：
   `herdr-app do layout.clone '{"name":"main","as":"my-main"}'`
3. 打开你的布局文件，例如 `~/.config/herdr-app/layouts/my-main.json`。找到 `"id": "agents"` 那个块，把它的 `content` 改成：
   ```json
   "content": { "mod": "agents-pro" }
   ```
4. 在同一个文件的最外层（和 `"name"` 同级）加上这一行：
   ```json
   "toast": "agents-pro",
   ```
   加上后，Herdr 的通知改由 Agents Pro 显示，样子和原来一样。只有一处不同：通知卡片打开时，Herdr 自己给 agent 发的通知（“Claude Code finished”“… needs you”）会在辅助进程响应后关闭。不加这一行，两种通知都会出现。没加时，设置里会提示。
5. 运行 `herdr-app check ~/.config/herdr-app/mods/agents-pro`，再运行 `herdr-app status`，确认结果里有 `"errors": []`。

卸载方法：
1. 如果之前开启了可选的本地旁路监听，先运行 `node ~/.config/herdr-app/mods/agents-pro/helper/relay-tap.mjs uninstall` 还原 `~/.claude/settings.json`。
2. 在仓库根目录运行 `node install.mjs --remove-subagents`，移除标准 subagent 配置。自定义配置需要手动核对相应命令和信任记录。请保留其他应用的钩子及其顺序。
3. 把这个块改回 `{ "mod": "sheet-side", "props": { "part": "agents" } }`。
4. 删掉 `"toast": "agents-pro"` 这一行。
5. 删除 `agents-pro` 文件夹。

## 安装前须知

Herdr 不会限制 mod 能做什么。下面是这个 mod 实际做的事：

- `node install.mjs --remove-subagents` 只移除三个客户端中匹配的钩子组及核对通过的 Codex 信任记录。它保留 MOD 文件和数据。若匹配的钩子被改过、信任记录异常，或删除后会改变后续 Codex 钩子的编号，程序会在写入前停止。请先运行清理命令。手动删除钩子后，程序无法确认残留信任记录的归属。
- **安装程序** `node install.mjs` 会读取已有客户端的 `~/.codex/hooks.json`、`~/.codex/config.toml`、`~/.claude/settings.json` 和 `~/.gemini/config/hooks.json`。这些文件可能包含其他设置。离线脚本 `helper/trust-codex.py` 核对完整命令、事件脚本指纹和文件快照。它会向 JSON 文件追加缺少的 Agents Pro 钩子组，JSON 排版可能变化。它只在 TOML 文件中写入对应的两条 `trusted_hash`。已信任的未命名命令补上名称后，只有旧指纹与去掉名称后的定义完全匹配，才会迁移信任。安装程序保留已停用的条目和其他应用的信任记录。每个文件均使用私有临时文件原子替换。安装过程不联网，也不执行钩子。使用 `--without-subagents` 可跳过这些操作。运行中的 mod 不管理钩子设置。

- 列表可见时，每秒检查一次本机运行中的 Codex 窗格底部 24 行。运行期间可复用最近一次回复采样解析出的任务标记，采样距今须小于 800 毫秒。列表不缓存原始屏幕行。离开运行状态时再单独检查一次。仅在内存中保留匹配到的 subagent 任务名和状态。共享屏幕时，其他人可能看到任务名。该功能不读取回滚历史，不写入磁盘，不依赖钩子安装。
- **subagent 跟踪**使用可选的 Claude Code、Codex 和 agy 钩子运行 Node.js 脚本。钩子输入可能包含最终回复。脚本最多读取 4 MiB，只向 `data/agents-pro/native/` 写入角色、终端地址、客户端名、subagent 标识的哈希值、事件类型和时间。列表可见时每秒检查一次，并清理已替代或过期的事件文件。列表关闭或隐藏期间，文件可能继续保留。脚本不保存消息或对话文件路径，也不联网。
- **Codex 回复摘录可能在侧栏显示私密内容。** 共享屏幕时请留意。Herdr 窗口可见时，列表每 800 毫秒最多读取一次各个工作中的 Codex 终端屏幕底部 24 行。找到候选首句后，为了跟上快速输出，读取上限提高到 64 行。回合结束后，即使窗口不可见，也可能再读取一次底部最多 64 行。其中可能包含用户输入和其他可见输出。生成过程中，列表在内存中暂存候选首句和用于核对正文行的数字指纹。核对结束后只保留本轮摘录。列表不把摘录写入文件或传给通知卡片，不请求屏幕以外的历史行，也不打开会话文件。
- Codex 缺少可用摘录或标题时，mod 会通过 Herdr 读取对应终端视图的倒数第二行，仅提取任务进度、模型、推理强度和上下文用量。窗口可见时列表每 3 秒刷新一次。生成通知卡片时也可能读取这一行。mod 不保留原始行，不扫描聊天历史，不读取 agent 数据库，也不为此执行额外命令。
- 状态消息可能包含回复内容。打开通知卡片后，这些内容可能出现在其他应用上方。卡片摘要会经由本地 `data/agents-pro/inbox/` 中的 JSON 文件传给 helper。helper 处理卡片时删除该文件。列表不保存消息历史。
- 列表本身不联网。只有 Usage 会让脚本联网，而 Usage 默认开启。不想联网的话，在第一次查询之前到设置里关掉它。联网时：它向 `api.anthropic.com`（仅原生登录）、`chatgpt.com`、`cli-chat-proxy.grok.com`、`api.kimi.com` 查询套餐额度，每家用该 agent 自己的登录信息；Antigravity 的额度通过运行 `agy usage --json` 获取。Claude Code 走中转时（`~/.claude/settings.json` 里设了 `ANTHROPIC_BASE_URL`），脚本**绝不**发 `/v1/messages` 请求：只会发只读的 `GET /health`（以及 `sub2api` 的 `/setup/status` 和 `/v1/usage`），或在安装可选的本地旁路监听（`helper/relay-tap.mjs`）后，直接被动读取你真实使用 Claude Code 时留下的本地状态文件。
- 置顶 agent 时，它调用 `hc label <terminal> herdr.pinned=1`。Herdr 自带的置顶功能用的也是这个标签。把 agent 收进 Parked 时，它调用 `hc label <terminal> agents-pro.parked=1`；移回列表时删掉这个标签。
- 为了服务徽标（一直开启，所有平台），mod 通过 `exec` 运行 `/bin/sh -c 'ps …; lsof …; ps …'`：窗口显示时每 10 秒一次，在每台有 agent 的机器上运行（远程机器通过 Herdr）。它还用 `hc get <terminal> --json` 取得每个 agent 的进程号。最后那次 `ps` 只读取在监听端口的程序的命令行，用于悬停提示，只显示在你的屏幕上。这些都只读。它没有开关。
- 除手动设置和本机 subagent 事件清理外，通知、全局快捷键和 Usage 都关掉时，列表只运行服务徽标的 `ps`、`lsof` 和 `hc get`，只写入自己的 `localStorage`，内容是各 agent 的状态变化时间、子行的折叠状态、还没生效的置顶，以及 Parked 文件夹和 Usage 块是否展开。
- 通知和全局快捷键默认关闭，Usage 默认开启。在 macOS 上，只要有一项开着，mod 就会用系统自带的 `osascript` 在后台运行本文件夹里的脚本 `helper/helper.js`。不用下载，也不用编译。
  - 对这个脚本，mod 只在启动和停止它时用 `exec`，用到 `/bin/sh`、`/bin/kill`、`/bin/sleep`。
  - 脚本负责画卡片、监听那一个快捷键、把 Herdr 切到前台，并运行 Herdr 自带的命令行。
  - 为了 Usage，脚本还会读取各 agent 的登录信息：`~/.codex/auth.json`、`~/.grok/auth.json`、`~/.kimi-code/` 或 `~/.kimi/` 下的 `credentials/kimi-code.json`，以及 Claude Code 存在钥匙串里的条目（通过 `/usr/bin/security` 读取）或 `~/.claude/.credentials.json`；为了识别中转，还读 `~/.claude/settings.json` 的 `env` 和 `~/.codex/config.toml` 开头的设置。它只读，不写。
  - 为了 Antigravity，脚本运行 `agy usage --json`，这一次运行关闭 agy 的自动更新。
  - 三项都关掉，或 Herdr 退出时，脚本会自己退出。
  - 不需要「辅助功能」权限。
- 作为布局的通知 mod 时，它按 Herdr 自带 `toast` mod 的样子显示 Herdr 的通知。它只在开启卡片且辅助进程有响应时隐藏 agent 自己的通知。收到通知时，mod 在 `data/agents-pro/inbox/` 放一个临时空文件。每隔 200 毫秒检查一次，最多检查 3 次。辅助进程移除文件即表示有响应。空闲时不做这项检查。
- 设置和脚本的文件放在 `~/.config/herdr-app/data/agents-pro/`，包括 Usage 最近一次查到的额度（`usage.json`）。只有当你显式运行 `node ~/.config/herdr-app/mods/agents-pro/helper/relay-tap.mjs install` 时，才会写入 `~/Library/LaunchAgents/dev.herdr.agents-pro.relay-tap.plist` 运行仅监听 `127.0.0.1` 的 Node.js 代理、把 `~/.claude/settings.json` 备份到 `data/agents-pro/claude-settings.json.bak`、把 `env.ANTHROPIC_BASE_URL` 改为 `http://127.0.0.1:47821`，并在已有 `NO_PROXY`/`no_proxy` 时补上 `127.0.0.1`/`localhost`（运行 `uninstall` 可移除 LaunchAgent 并还原 `env.ANTHROPIC_BASE_URL`）。
- 修改「Herdr 内快捷键」时，只改写 `~/.config/herdr-app/keys.json` 里对应的那一行。改写前，原文件先另存为 `data/agents-pro/keys.json.bak`。你已经在用的键，它不会占用。

## 说明

- Tests 徽章显示 `main` 分支最近一次测试的结果。推送分支或提交拉取请求时，GitHub Actions 会在 Ubuntu 上运行 `node --test tests/*.test.mjs experiments/*.test.mjs`。4 项 macOS 桌面测试需单独运行，步骤见 [RECIPE.md](RECIPE.md#done-when)。
- 在 macOS 上的 Herdr App 0.1.20 和 0.1.21 测试过。通知、快捷键和 Usage 在 Herdr App 0.1.21、macOS 26 上测试过。在其他系统上，列表照常可用，设置里会提示这几项只支持 macOS。
- 如果别的工具（Hammerspoon、Raycast 等）也绑了同一个快捷键，按一次可能两边都会执行。只有 macOS 拒绝注册这个键时，设置里才会提示。
- 刚装好时，所有 agent 的时长都从 `<1m` 开始。原因是 Herdr 按 mod 分开保存数据，这个 mod 读不到原来列表记录的时间。
- 品牌色写在 `mods/agents-pro/agents.js` 的 `BRANDS` 里，按 agent 的 app 或 program key 对应。
- `RECIPE.md` 完整描述了这个 mod。如果 Herdr 升级后这些文件不能用了，agent 可以照着它重新做一个。
- 发布前运行 `node --test tests/recipe-size.test.mjs`。为避免超出画廊体积限制，仓库在文件超过 55,000 字节时预警，达到 64,000 字节时测试失败。

## 许可证

本 mod 采用 Apache License 2.0。它改自 Herdr 自带的 `sheet-side` mod，原 mod 也是 Apache-2.0，许可证全文见 `LICENSE`。程序图标属于 Herdr，本仓库不包含这些图标。
