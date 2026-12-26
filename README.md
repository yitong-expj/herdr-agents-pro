# Agents Pro

[![Release](https://img.shields.io/github/v/release/yitong-expj/herdr-agents-pro?style=flat-square&label=Release&color=2563eb)](https://github.com/yitong-expj/herdr-agents-pro/releases/latest)
[![Tests](https://img.shields.io/github/actions/workflow/status/yitong-expj/herdr-agents-pro/tests.yml?branch=main&style=flat-square&label=Tests)](https://github.com/yitong-expj/herdr-agents-pro/actions/workflows/tests.yml)
[![License](https://img.shields.io/github/license/yitong-expj/herdr-agents-pro?style=flat-square&label=License&color=147d73)](LICENSE)
[![Herdr Mod](https://img.shields.io/badge/Herdr-Mod-7c3aed?style=flat-square)](https://herdr.dev)

<a name="中文"></a>[简体中文](README.zh-CN.md) · [Install](#install) · [Guides](docs/README.md) · [Releases](https://github.com/yitong-expj/herdr-agents-pro/releases)

**See which agent needs you next.** Agents Pro turns the [Herdr](https://herdr.dev) sidebar into an inbox. Requests for approval rise to the top. A red dot marks work that finished while you were away and clears when you open the session.

<table>
<tr>
<td width="36%" valign="top">
<strong>One inbox for your sessions</strong><br>
<img src="docs/list.gif" width="255" alt="Codex moves up for approval. Opening a finished session clears the red dot.">
</td>
<td valign="top">
<strong>Check subagent activity</strong><br>
<code>● 2　✓ 1</code> on a session means two native subagents are running and one stopped in the last 20 seconds.<br>
Click an <code>hc</code> child row to open its own terminal.
<br><br>
<strong>Jump back from any app on macOS</strong><br>
<img src="docs/cards.gif" width="440" alt="A notification opens the matching session. Control Option O selects the top agent."><br>
Click a card to open that session. Press <kbd>⌃</kbd> <kbd>⌥</kbd> <kbd>O</kbd> to open the first agent in the list.
</td>
</tr>
</table>

- **[Organize your work](docs/sidebar.md).** Pin a session, move it to **Parked**, or scan Codex reply previews.
- **Find a server.** Hover over the globe to see the address and command, including on remote machines.
- **[Check plan limits on macOS](docs/usage.md).** See how much you’ve used and when each limit resets.

<sub>Demo sessions and quota values are examples.</sub>

## Install

Paste this into an agent chat in Herdr. The installer uses Node.js 22.12+ and Python 3.11+. If the system Python cannot load `tomllib` or is too old, the installer also checks `~/.local/bin` for Python.

**[Before you install](docs/privacy.md)**

- Setup enables local subagent hooks for Claude Code, Codex and Antigravity CLI and records trust for two verified Codex commands. On macOS, default setup also schedules one local setup attempt per missing client once its program and configuration folder appear, even with Usage off. Hooks publish status and a hashed child ID in Herdr terminal labels visible to connected clients. [Keep client settings unchanged](docs/install.md).
- Agents Pro checks connected machines over Herdr. Follow the warning under Agents or open **Settings → Remote machines**. **Install hooks** authorizes one machine. **Auto-install hooks** is on by default for current and future connected machines. A saved off setting takes priority. Both include later clients and two Codex trust entries. [Remote setup and exclusions](docs/subagents.md#codex-and-remote-tracking).
- On macOS, Usage checks limits online by default using existing sign-ins. The list and Settings follow local installs and removals. Removing a client stops its checks and keeps your switch preference. Screen sharing may expose Codex reply previews.

```text
Read ~/.config/herdr-app/AGENTS.md and install Agents Pro from
https://github.com/yitong-expj/herdr-agents-pro
Run node install.mjs to configure local subagent hooks, including Codex trust.
Set the Agents block content and the layout’s toast to use agents-pro.
Preserve my other layout settings and verify the installation.
```

Look for the gear next to **Agents**. On macOS, use it to turn on notifications and the global shortcut. Start new local sessions to [track subagents](docs/subagents.md). For Codex, use Herdr’s standard new tab menu.

[Manual install](docs/install.md) · [Upgrade](docs/install.md#upgrade) · [Uninstall](docs/install.md#uninstall) · [All guides](docs/README.md)

[Apache 2.0](LICENSE) · Adapted from Herdr’s `sheet-side` mod. Program icons belong to Herdr and are not bundled.
