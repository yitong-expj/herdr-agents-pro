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
<strong>Follow a task back to its session</strong><br>
<img src="docs/subagents.png" width="337" alt="Claude Code with a test-runner terminal and an Explore subagent"><br>
Click <code>test-runner</code> to open its own terminal. Click the <strong>Subagent</strong> row to return to Claude Code.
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

<sub>Demo sessions and quota values are examples. The Explore event was simulated.</sub>

## Install

Paste this into an agent chat in Herdr. The installer uses Node.js 22.12+ and Python 3.11+.

**[Before you install](docs/privacy.md)**

- Setup enables local subagent tracking for Claude Code, Codex and Antigravity CLI. It records trust for two verified Codex commands. [Keep client settings unchanged](docs/install.md).
- On macOS, Usage checks limits online by default using existing sign-ins. Screen sharing may expose Codex reply previews.

```text
Read ~/.config/herdr-app/AGENTS.md and install Agents Pro from
https://github.com/yitong-expj/herdr-agents-pro
Run node install.mjs to configure local subagent hooks, including Codex trust.
Set the Agents block content and the layout’s toast to use agents-pro.
Preserve my other layout settings and verify the installation.
```

Look for the gear next to **Agents**. On macOS, use it to turn on notifications and the global shortcut. Start new local sessions to [track subagents](docs/subagents.md).

[Manual install](docs/install.md) · [Upgrade](docs/install.md#upgrade) · [Uninstall](docs/install.md#uninstall) · [All guides](docs/README.md)

[Apache 2.0](LICENSE) · Adapted from Herdr’s `sheet-side` mod. Program icons belong to Herdr and are not bundled.
