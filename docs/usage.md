# Usage on macOS

[Agents Pro](../README.md) · [All guides](README.md) · [中文](usage.zh-CN.md)

## Plan limits

On by default on macOS; turn it off in Settings, where you can also toggle each agent installed on this Mac (`Claude Code`, `Codex`, `Antigravity`, `Grok`, `Kimi`) individually. Disabled agents are neither shown in the Usage block nor read or queried by the helper. A `Usage` block under `Parked` shows your plan limits, one group per enabled agent on this Mac.

The sidebar and open Settings follow local program changes, even when Usage is off. Agents Pro checks on startup, when the set of running local clients or connected machines changes, and about every five seconds. Readable standard launch paths and absolute menu commands usually update within one check. Other installations can take about a minute to reach Herdr’s menu. A running local session keeps its client visible until it closes. Remote sessions, old configuration folders and cached limits alone do not count. After removal the helper stops checking that client and keeps your switch choice for reinstall.

- Each limit (for example `5h` and `Week`) has a bar, the share used, and the time until it resets. Bars turn amber at 70% and red at 90%. Only the limits your plan has are shown: some plans have no 5h limit (for example Codex Pro or Antigravity Free) and Kimi's newer plans have a month instead of a week. A green dot marks an agent that runs in Herdr now.
- It checks about once a minute (Claude Code native OAuth and Antigravity every 2 minutes; local passive tap status every 15 seconds with zero upstream requests). The arrow on the `Usage` row checks now. The last limits are kept when you turn Usage off or quit Herdr: turning it on again shows them at once, faded with their age, and each agent is checked again only when its turn comes.
- Antigravity's limits come from its own CLI, `agy usage --json` (agy 1.5.22 or later), with agy's own sign-in: the way Google supports for scripts. It shows them per model group (Gemini; Claude and GPT).
- For the others it uses the login that each agent's own CLI keeps on this Mac. It never signs in, renews or changes that login. When a login has expired, the row says so; run that agent and it renews it. If an endpoint rejects the token (`401`/`403`), polling stops automatically until the token changes or you click **Check now**. Errors show in red even while cached limits remain visible.

## Claude Code relays

Claude Code set to a relay (`ANTHROPIC_BASE_URL` in `~/.claude/settings.json`): Agents Pro **never** sends synthetic messages to your relay. Instead, it includes an opt-in local passive tap (`helper/relay-tap.mjs`, requires Node.js) that listens only on `127.0.0.1` (port `47821`), respects `HTTPS_PROXY`/`HTTP_PROXY`/`NO_PROXY` and macOS system proxy (`scutil --proxy`), and transparently forwards your real Claude Code traffic to the relay, reading `anthropic-ratelimit-unified-*` headers (`5h`, `Week`, `Fable`) and any real error messages directly from your real responses. When you aren't running Claude Code, zero requests are sent; once a cached window's reset time passes, it displays as locally reset (`0%`) until your next turn. To enable it, run `node ~/.config/herdr-app/mods/agents-pro/helper/relay-tap.mjs install` and open a new Claude Code session (check with `status`; run `uninstall` to remove the LaunchAgent and restore `~/.claude/settings.json` from backup). Without the tap, `sub2api` relays still read `/v1/usage` (read-only), while CRS and generic relays show a setup hint without probing.

## Limits and compatibility

- Signed in with an API key, or Codex set to a relay (`model_provider`), an agent shows no plan limits; its row says so.
- So far Codex, Antigravity and Claude Code through a CRS relay have been checked against real accounts; the passive local tap has also been verified against local mock relays (including proxy tunneling and error capture), live CRS `/health`, and macOS LaunchAgent lifecycle, and updates limits on live turns as Claude Code runs. Claude Code with a plan login, sub2api, Grok and Kimi follow what their services answer today, but haven't been seen working yet.

- The helper reuses its network and command readers. If an HTTP response or agy output exceeds 2 MiB, the helper stops reading it and keeps the previous limits.

[Network requests and local files](privacy.md#network-access)
