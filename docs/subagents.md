# Subagents and hc terminals

[Agents Pro](../README.md) · [All guides](README.md) · [中文](subagents.zh-CN.md)

## Two ways to follow work

<img src="subagents.png" width="337" alt="Claude Code showing an hc terminal named test-runner and an Explore subagent" />

In this test, `test-runner` opens its own terminal. The simulated `Explore` event shows how a subagent links back to Claude Code.

Claude Code, Codex and Antigravity CLI subagents have a **Subagent** badge and a role under the terminal running them. If the role is missing, the client name appears instead. The amber spinner indicates a start event. A faded check means the subagent stopped, without implying success. The check clears after 20 seconds. A missing stop can leave the spinner for up to two hours. The list removes leftover events when Herdr reports the owning terminal has exited and confirms its lifetime. Click a subagent row to open the owning terminal. The parent's chevron folds both kinds of children. A subagent row has no separate terminal, unread mark or keyboard slot.

## Run a child terminal with hc

From an agent inside Herdr, run `hc run --bg --name tree-demo --no-notify --rm sleep 60` to see a temporary child without starting a model. The parent must be in the Agents list. Expand its chevron to see the child. Use `hc --skill` for the installed manual, or see the [official guide](https://github.com/herdrdev/herdr-core/blob/master/crates/herdr-core/src/SKILL.md) and the [Chinese walkthrough](hc-guide.zh-CN.md).

## Set up local tracking

**Setup during installation.** `node install.mjs` copies the mod and sets up local Codex, Claude Code and Antigravity CLI subagent tracking for existing client folders. It adds the two missing Agents Pro hooks as needed and records trust only for its own verified Codex commands. There is no setup panel, prompt or repeated trust check in Herdr. Open new local sessions after installation. Claude Code still uses workspace trust.

Use Node.js 22.12+ and Python 3.11+ with default homes. The installer looks for Node and Python in `/opt/homebrew/bin`, `/usr/local/bin` and `/usr/bin`. Use `node install.mjs --without-subagents` for a copy without client configuration changes. Running the installer again picks up newly installed clients. For custom configurations, follow the manual steps below.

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

Open new Herdr sessions after setup. Claude Code uses its own workspace trust and hook settings. See [Codex hooks](https://developers.openai.com/codex/hooks/) and [Claude Code hooks](https://code.claude.com/docs/en/hooks). Remove just those groups to disable reporting. No remote installation or history import is included. Events require the terminal ID in the hook environment and a shared local Herdr data folder.

**Manual review for custom setups.** In a local Codex session, enter `/hooks`. **The t key on the Event list trusts all pending hooks.** Select SubagentStart and press Enter. Select the Agents Pro entry and check the entire command against your installed template. Press `t` to trust the selected entry. Press Esc and repeat for SubagentStop. You can disable individual entries here.

## Antigravity CLI

**Antigravity CLI (agy).** The installer detects `~/.gemini/antigravity-cli` and adds one `agents-pro` group to `~/.gemini/config/hooks.json`. It leaves other groups and existing disabled groups alone. [Antigravity hooks](https://antigravity.google/docs/hooks/?tab=cli) use `SessionStart` and `Stop`. Only conversations with distinct child and root IDs appear. These rows use the client name. Use the [removal command](install.md#uninstall) for standard installations. This integration is separate from Gemini CLI. Child terminals created with `hc run --parent` work independently of all three integrations.

## Codex fallback

If a local Codex hook lacks the terminal ID, the visible list can still show the task name from a matching pair of CLI start and finish markers. Hooks take precedence for the current turn. A check from the previous turn can remain next to a new task until its 20 seconds are up. This best-effort fallback needs the English CLI layout and an attached pane at the bottom. Hidden or wrapped markers, long output or a very short task can be missed. It does not change the shell environment policy.
