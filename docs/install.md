# Install, upgrade and uninstall

[Agents Pro](../README.md) · [All guides](README.md) · [中文](install.zh-CN.md)

[Manual installation](#manual-installation) · [Upgrade](#upgrade) · [Uninstall](#uninstall)

## Manual installation

Install [Herdr desktop](https://herdr.dev) on this computer first. To have an agent do the setup, copy the [install prompt](../README.md#install).

[Download 1.8.0](https://github.com/yitong-expj/herdr-agents-pro/archive/refs/tags/v1.8.0.zip), extract it and open a terminal in the folder containing `install.mjs`. Use Node.js 22.12 or later.

**Choose one command.** The default installer adds local hooks for detected clients and records trust for the two verified Agents Pro Codex hooks. [Review the files it changes](privacy.md).

| What you want | Run |
| --- | --- |
| Copy the mod and leave client settings untouched | `node install.mjs --without-subagents` |
| Copy the mod and set up local subagent tracking (also requires Python 3.11+) | `node install.mjs` |

On macOS, default setup also schedules one attempt for each client without a configuration folder. Agents Pro finishes setup when it sees both the local client and its folder. Either optional flag cancels pending setup. A manual file copy cannot schedule it.

Start a new session from the Herdr menu after adding hooks. Copy-only installs leave existing hooks in place. Remote auto-installation defaults to on. If no preference exists, `--without-subagents` and `--remove-subagents` set it to off. To change it, open [Remote machines](subagents.md#codex-and-remote-tracking) in Settings. Remove those hooks there before uninstalling the local mod. The list does not infer subagent state from screen text.

## Layout

On first install, connect the mod to your active layout. Back up any custom layout before editing it.

1. If you use the built-in `main` layout, run this command to work on a copy.
   `herdr-app do layout.clone '{"name":"main","as":"my-main"}'`
2. Open your layout file, such as `~/.config/herdr-app/layouts/my-main.json`. In the block with `"id": "agents"`, replace the `content` field with the following line. Keep a trailing comma if another field follows.
   ```json
   "content": { "mod": "agents-pro" }
   ```
3. Set `toast` at the top level next to `name`. Replace an existing value or insert this line before `name`.
   ```json
   "toast": "agents-pro",
   ```
   Agents Pro then draws Herdr's notices. They look the same as before, except one: while notification cards are on, Herdr's own notice for an agent ("Claude Code finished", "… needs you") closes when the card helper responds. Without this line you get both. Settings says so while the line is missing.
4. Run `herdr-app check ~/.config/herdr-app/mods/agents-pro`, then `herdr-app status` and look for `"errors": []`.
5. Look for the gear next to Agents and the Parked row below the list. Start an agent if the list is empty.
6. Open new local sessions if you added hooks. On macOS, use the gear to enable notifications and try **Send a test card**.

### Troubleshooting

- **The check passes but the sidebar looks the same.** Confirm Herdr is using the layout you edited. The check only renders the default layout.
- **Two notifications appear.** Check the top-level `toast` field. Herdr also keeps its notice if the helper times out.
- **A subagent is missing.** Look for counts on the owning row and [check hooks on the machine running the client](subagents.md). An `hc` child terminal works independently of these hooks.

## Upgrade

When upgrading from 1.6 or 1.7, keep your existing layout and settings. Choose one command under [Manual installation](#manual-installation). The copy-only option preserves existing hooks. Skip the layout steps if the mod is already in use.

**New in 1.8.** Remote hook installation is on by default. To leave client configurations alone when upgrading from 1.7, use `node install.mjs --without-subagents`. If you previously saved a remote preference, it still applies.

## Uninstall

For custom layouts, restore the Agents and toast settings from your backup. Steps 3 and 4 below apply to a copy of the default Herdr layout.

1. If you enabled the optional relay tap, run `node ~/.config/herdr-app/mods/agents-pro/helper/relay-tap.mjs uninstall` to restore `~/.claude/settings.json`.
2. Run `node install.mjs --remove-subagents` from the repository to remove standard hooks and matching trust records. Review custom entries manually. Keep other clients' hooks in their original order.
3. Restore the Agents block content to `{ "mod": "sheet-side", "props": { "part": "agents" } }`.
4. Remove the top-level `"toast": "agents-pro"` entry.
5. Delete the `~/.config/herdr-app/mods/agents-pro` folder.
