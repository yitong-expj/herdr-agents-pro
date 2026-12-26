# Subagents and hc terminals

[Agents Pro](../README.md) · [All guides](README.md) · [中文](subagents.zh-CN.md)

## Native subagent counts

Claude Code, Codex and Antigravity CLI show counts on the owning session. For example, `● 2　✓ 1` means two native subagents are running and one stopped in the last 20 seconds. The dot marks running work. The check marks a stop without implying success. Hover for the text summary, including in the collapsed sidebar.

The counts reflect received hook events. A missed stop can leave a running count for up to two hours. An absent badge does not imply zero. Native subagents have no task names in the list, unread marks or keyboard slots.

An `hc` child terminal keeps its own clickable row. Only these terminals contribute to the parent’s fold count. A child terminal’s native subagents count only on that terminal.

## Run a child terminal with hc

From an agent inside Herdr, run `hc run --bg --name tree-demo --no-notify --rm sleep 60` to see a temporary child without starting a model. The parent must be in the Agents list. Expand its chevron to see the child. Use `hc --skill` for the installed manual, or see the [official guide](https://github.com/herdrdev/herdr-core/blob/master/crates/herdr-core/src/SKILL.md) and the [Chinese walkthrough](hc-guide.zh-CN.md).

## Set up local tracking

**Setup during installation.** `node install.mjs` copies the mod and sets up local Codex, Claude Code and Antigravity CLI subagent tracking for existing client folders. It adds the two missing Agents Pro hooks as needed and records trust only for its own verified Codex commands. There is no setup panel, prompt or repeated trust check in Herdr. Open new local sessions after installation. Claude Code still uses workspace trust.

Use Node.js 22.12+ and Python 3.11+ with default homes. The installer looks for Node and Python in `/opt/homebrew/bin`, `/usr/local/bin` and `/usr/bin`. For hook setup and removal it checks that Python can load `tomllib`. If none qualifies, it checks `~/.local/bin/python3` and then versioned executables such as `python3.12`, newest first. The installer only configures the machine where it runs. Use `node install.mjs --without-subagents` for a copy without client configuration changes. On macOS, the default installer queues one attempt for each missing client folder. After Herdr detects the new local program and folder, the list runs the same offline setup even if Usage, cards and shortcuts are off. A session already open may need to be reopened. Manually removed hooks stay removed after the attempt. If setup fails, check Node and Python, then rerun the installer to retry. For custom configurations, follow the manual steps below.

[Installer permissions](privacy.md) · [Remove hooks](install.md#uninstall)

## Manual setup

On macOS or Linux, back up your settings first. For Codex and Claude Code, append one group to each of `hooks.SubagentStart` and `hooks.SubagentStop`. Keep existing groups. Use an absolute Node.js path if needed. The examples assume the default Herdr home.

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

Open new Herdr sessions after setup. Claude Code uses its own workspace trust and hook settings. See [Codex hooks](https://developers.openai.com/codex/hooks/) and [Claude Code hooks](https://code.claude.com/docs/en/hooks). Remove just those groups to disable reporting. No remote installation or history import is included. Events require the terminal ID in the hook environment.

**Manual review for custom setups.** In a local Codex session, enter `/hooks`. **The t key on the Event list trusts all pending hooks.** Select SubagentStart and press Enter. Select the Agents Pro entry and check the entire command against your installed template. Press `t` to trust the selected entry. Press Esc and repeat for SubagentStop. You can disable individual entries here.

## Antigravity CLI

**Antigravity CLI (agy).** The installer detects `~/.gemini/antigravity-cli` and adds one `agents-pro` group to `~/.gemini/config/hooks.json`. It leaves other groups and existing disabled groups alone. [Antigravity hooks](https://antigravity.google/docs/hooks/?tab=cli) use `SessionStart` and `Stop`. Only conversations with distinct child and root IDs appear. Use the [removal command](install.md#uninstall) for standard installations. This integration is separate from Gemini CLI. Child terminals created with `hc run --parent` work independently of all three integrations.

## Codex and remote tracking

Start Codex from the standard Herdr menu. With Herdr 0.1.21 this selects `codex --no-daemon`. Agents Pro checks both the initial command and the current foreground process. A shared Codex server can reuse a different terminal’s identity, so its events are excluded. Screen text never contributes to the counts.

1. Connect a machine in Herdr. Agents Pro checks it automatically. With no remote machines, the settings link stays hidden.
2. Follow the warning under Agents or open **Settings → Remote machines**. Check the machine name and hook status. **Dismiss** or the × silences the named machine. **Restore** permits reminders again.
3. Choose **Install hooks** for one Core. This allows hooks for current and future Claude Code, Codex and Antigravity CLI clients and two Codex trust entries. Start new sessions. The target needs a Unix shell, Python 3.11+, Node.js 22.12+, hc and the default homes above.
4. The list checks on connection and about once a minute. The authorizing desktop adds hooks for newly detected clients. **Hooks installed** means the recorded commands and Codex trust matched at the last check. It cannot confirm a running client loaded them. Review skipped, changed or deleted hooks on the target. Existing standalone installations remain independent.
5. **Auto-install hooks** is on by default. The desktop installs hooks and matching Codex trust entries on current and future connected machines with a supported client folder. A saved off setting takes priority. Dismissed machines stay excluded until restored. Removed machines and known names with a changed Core ID need individual installation. Turning it off stops new enrollments. Already enrolled machines keep their hooks and later client setup.
6. Before uninstalling the desktop mod, turn off automatic installation, connect each enrolled machine and select **Remove hooks → Confirm removal**. Resolve conflicts on the target first. Removing a setup also silences its reminder.

Offline counts disappear until a fresh snapshot arrives. Usage stays local. On the target, the hook needs `HC_TERMINAL_ID`, `HC_TERMINAL_SOCKET` and an executable `hc` in `~/.local/bin`, `/opt/homebrew/bin`, `/usr/local/bin` or `/usr/bin`. Herdr carries the labels over the existing machine connection. Local fallback files stay on their original machine. The command-line installer applies only to its own machine.
