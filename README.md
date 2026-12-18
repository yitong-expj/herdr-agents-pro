# Agents Pro

**English** · [中文](#中文)

Never miss the agent that needs you. Agents Pro is a mod for the [Herdr](https://herdr.dev) desktop app. It turns the Agents list in the left sidebar into an inbox, shows your plan limits under it, and marks agents that started a server. On macOS it can also call you back from any app.

![Agents Pro](preview.png)

## The list

The agent that needs you is on top, then the ones that finished while you were away, then the ones still running, and last the ones you have already seen. In this recording, Gemini on a remote machine (`vps`) and Claude Code finish and keep a red dot; Codex asks for approval and moves to the top; opening web-app clears its dot and moves it down. web-app and docs-site (on `vps`) each run a preview server (the globe), infra is parked, and the [Usage](#usage-macos) block sits under the list:

<img src="docs/list.gif" width="400" alt="The Agents list reordering as agents finish and ask for approval, with the Parked row and the Usage block under it">

- **Inbox order**: waiting > unread done > running > read done. Inside one state, the most recent change comes first. Pinned agents stay on top.
- **Unread mark**: an agent that finished while you were looking elsewhere keeps a small red dot on its check mark. The dot goes away when you focus that agent. This is Herdr's own `done` → `idle` change; the mod keeps no read state of its own.
- **Your keys follow the list**: `agent.next`, `agent.prev` and `agent.select` use the order you see. `agent.select {"index":1}` always jumps to the top row.
- **Readable rows**: a status mark (breathing ring when waiting, turning pixel ring when running, check when done), the agent's icon on a brand-colored tile, the space name, a badge with the machine name for remote agents, a teal globe when the agent has started a server, the session title, and the time in the current state.
- **Every agent Herdr knows**: icons come from Herdr's own program table, so new agents get their icon without an update. 16 agents have a brand color; black-and-white brands and unknown agents use a neutral tile.
- **Parked folder**: hover a row and click the box icon to park an agent you aren't following for now. Parked agents leave the list for the `Parked` row at its bottom (always there, `Parked 0` when empty); click it to show or hide them. They stay there until you move them back (the same button). The `Parked` row shows the most urgent state inside, and turns red when a parked agent needs you.
- Keeps the shipped list's features: pins, sub-agent (helper) trees, "Grouped by space" sort, and the narrow icon rail.

## Cards and ⌃⌥O (macOS)

Both are off until you turn them on with the gear next to the sort button. In this recording Herdr is open on the desktop, but another app has the focus. Codex asks for approval: a card slides in at the top right, and one click takes you to it. Later Claude Code asks too: another card slides in, and this time ⌃⌥O brings Herdr forward on it, at the top of the list:

![A notification card over another app, and the ⌃⌥O shortcut](docs/cards.gif)

- **Notifications**: a small card over every app when an agent needs you, or finishes while you are away. Click it to jump to that agent. Point at it to keep it; × closes it. Herdr's own notice for that agent stays away, so you get one notice, not two (install step 4).
- **Global shortcut** (any app): ⌃⌥O brings Herdr forward on the agent at the top of the list.
- **Shortcuts in Herdr**: ⌃⌥↑ / ⌃⌥↓ select the agent above or below the current one. Changing them in Settings updates Herdr's own `keys.json`.

The agents in both recordings are sample terminals that report their status the way agents do (OSC 7501); the plan limits in the list recording are sample numbers.

## Usage (macOS)

On by default on macOS; turn it off in Settings, where you can also toggle each agent installed on this Mac (`Claude Code`, `Codex`, `Antigravity`, `Grok`, `Kimi`) individually. Disabled agents are neither shown in the Usage block nor read or queried by the helper. A `Usage` block under `Parked` shows your plan limits, one group per enabled agent on this Mac.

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

## Install

Ask the agent in your Herdr window:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/yitong-expj/herdr-agents-pro
and use it for the agents block of my sidebar layout and as that layout's toast mod
```

Or by hand:

1. Copy `mods/agents-pro/` into `~/.config/herdr-app/mods/`. Copy the folder, do not symlink it.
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
   Agents Pro then draws Herdr's notices. They look the same as before, except one: while notification cards are on, Herdr's own notice for an agent ("Claude Code finished", "… needs you") closes at once, because the card already shows it. Without this line you get both. Settings says so while the line is missing.
5. Run `herdr-app check ~/.config/herdr-app/mods/agents-pro`, then `herdr-app status` and look for `"errors": []`.

To undo, first run `node ~/.config/herdr-app/mods/agents-pro/helper/relay-tap.mjs uninstall` if you installed the optional local relay tap (so `~/.claude/settings.json` is restored), then set the block back to `{ "mod": "sheet-side", "props": { "part": "agents" } }`, remove the `"toast": "agents-pro"` line, and delete the `agents-pro` folder.

## Before you install

Mods run as trusted code, so here is what this one does:

- The list makes no network requests. Only Usage goes online, and it is on by default (turn it off in Settings before the first check if you don't want this): the script asks `api.anthropic.com` (native OAuth only), `chatgpt.com`, `cli-chat-proxy.grok.com` and `api.kimi.com` for your plan limits, each with that agent's own login, and runs `agy usage --json` for Antigravity's. If Claude Code is set to a relay (`ANTHROPIC_BASE_URL` in `~/.claude/settings.json`), it **never** sends `/v1/messages` requests: it only sends read-only `GET /health` (and for `sub2api`, `/setup/status` and `/v1/usage`), or reads passive state recorded by the opt-in local tap (`helper/relay-tap.mjs`) from your own real Claude Code traffic.
- To pin an agent it calls `hc label <terminal> herdr.pinned=1`, the same core label that Herdr's own pin uses. To park one it calls `hc label <terminal> agents-pro.parked=1`; moving it back removes that label.
- For the server badge (always on, any platform), the mod runs `/bin/sh -c 'ps …; lsof …; ps …'` through `exec`, every 10 seconds while the window shows, on each machine that has agents (remote ones through Herdr), and `hc get <terminal> --json` for each agent's process id. The last `ps` reads the command lines of the listening programs only, for the tooltip; they stay on your screen. Both only read. There is no switch for it.
- With notifications, the global shortcut and Usage off, the list runs only the server badge's `ps` and `lsof` and `hc get`, and writes only its own `localStorage` (state-change times, folded helpers, pending pins, whether the Parked folder and the Usage block are open).
- Notifications and the global shortcut are off until you turn them on; Usage is on until you turn it off. On macOS, while any of them is on, the mod runs `helper/helper.js` (so, by default, as soon as the list first shows), a script in this folder, in the background with macOS's own `osascript` (nothing to download or build). For the script, the mod uses `exec` only to start and stop it (`/bin/sh`, `/bin/kill`, `/bin/sleep`). The script draws the cards, listens for the one shortcut, brings Herdr forward, and runs Herdr's own CLI. For Usage it also reads the agents' logins: `~/.codex/auth.json`, `~/.grok/auth.json`, `~/.kimi-code/` or `~/.kimi/credentials/kimi-code.json`, and Claude Code's Keychain item (through `/usr/bin/security`) or `~/.claude/.credentials.json`; and, for relays, the `env` of `~/.claude/settings.json` and the top of `~/.codex/config.toml`. It never writes them. For Antigravity it runs `agy usage --json` (with auto-update off for that run). It exits when all three are off or Herdr quits. It needs no Accessibility permission.
- As your layout's toast mod, it draws Herdr's notices the way the shipped `toast` mod does. It hides only an agent's own notice, and only while notification cards are on and the script runs; to check that the script runs, it uses `/bin/kill -0`.
- It keeps its settings and the script's files in `~/.config/herdr-app/data/agents-pro/`, Usage's last limits (`usage.json`) included. Only if you explicitly run `node ~/.config/herdr-app/mods/agents-pro/helper/relay-tap.mjs install`, it installs a `127.0.0.1` Node.js LaunchAgent (`~/Library/LaunchAgents/dev.herdr.agents-pro.relay-tap.plist`), backs up `~/.claude/settings.json` to `data/agents-pro/claude-settings.json.bak`, sets `env.ANTHROPIC_BASE_URL` to `http://127.0.0.1:47821`, and ensures `127.0.0.1`/`localhost` are included in any existing `NO_PROXY`/`no_proxy` env entry (`uninstall` removes the LaunchAgent and restores `env.ANTHROPIC_BASE_URL`).
- Changing a "Shortcuts in Herdr" key rewrites only that key's line in `~/.config/herdr-app/keys.json`; it saves the old file as `data/agents-pro/keys.json.bak` first, and refuses a key you already use.

## Notes

- Tested with Herdr app 0.1.20 and 0.1.21 on macOS. Notifications, shortcuts and Usage: Herdr app 0.1.21, macOS 26. On other systems the list works and Settings says those are macOS only.
- A shortcut another tool (Hammerspoon, Raycast…) also binds may run both; macOS only reports it when it refuses the key.
- Times start at `<1m` after you install it, because the last state-change times are stored per mod.
- Brand colors live in `BRANDS` in `mods/agents-pro/agents.js`, keyed by agent app or program key.
- `RECIPE.md` describes the mod in full, so an agent can rebuild it if a Herdr update breaks these files.

## License

Apache License 2.0. This mod is modified from the `sheet-side` mod shipped with Herdr, which is also Apache-2.0; see `LICENSE`. Program icons are Herdr's own and are not included here.

---

## 中文

不再错过等你处理的 agent。Agents Pro 是 [Herdr](https://herdr.dev) 桌面 App 的 mod。它把左侧栏的 Agents 列表改成收件箱，在列表下面显示套餐额度，并标出开了服务的 agent。在 macOS 上，你在别的 App 里时，它也能叫你回来。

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
- **每一行都容易看懂**，从左到右依次是：
  - 状态标记：等你处理时是呼吸的圆环，运行中是转动的像素圈，完成时是对勾。
  - 品牌色底块上的 agent 图标。
  - 空间名。远程 agent 的空间名后面还有一个机器名徽标；agent 开了服务时，再跟一个青色的小地球。
  - 会话标题。
  - 停留在当前状态的时长。
- **Herdr 认得的 agent 都支持**：图标直接取自 Herdr 自带的程序表。Herdr 以后新增 agent，图标会自动出现，不用更新这个 mod。有 16 种 agent 配了品牌色。标志只有黑白的品牌，以及 Herdr 新增的 agent，用中性底块。
- **Parked 文件夹**：暂时不跟进的 agent，可以收进文件夹。
  - 列表最底下始终有一行 `Parked`。没有收进去的 agent 时，它显示 `Parked 0`。
  - 把鼠标移到某一行上，点盒子图标，这个 agent 就离开列表，收进 `Parked`。
  - 点 `Parked` 行，展开或收起里面的 agent。
  - 收进去的 agent 不会自己出来。要移回列表，再点一次同一个按钮。
  - `Parked` 行显示里面最急的状态。里面有 agent 等你时，这一行变红。
- **保留 Herdr 自带列表的功能**：置顶、子 agent 树、「按空间分组」排序和窄栏图标模式都还在。

## 通知卡片和 ⌃⌥O（macOS）

这两项默认关闭。点排序按钮旁边的齿轮，在设置里打开。录屏里：

1. Herdr 开在桌面上，但当前在用的是别的 App。
2. Codex 请求确认，右上角滑出一张卡片。点一下卡片，就跳到 Codex。
3. 之后 Claude Code 也请求确认，又滑出一张卡片。这次按 ⌃⌥O，Herdr 切到前台，并选中排在列表最上面的 Claude Code。

![别的 App 上方的通知卡片，以及 ⌃⌥O 快捷键](docs/cards.gif)

- **通知**：agent 等你处理，或在你离开时完成，会在所有 App 上方弹出一张小卡片。点卡片就跳到那个 agent。鼠标停在卡片上，卡片就不会消失；点 × 关闭。Herdr 自己给这个 agent 的通知不再显示，同一件事只提醒一次（见安装第 4 步）。
- **全局快捷键**（任何 App 里都能用）：⌃⌥O 把 Herdr 切到前台，并选中列表最上面的 agent。
- **Herdr 内快捷键**：⌃⌥↑ / ⌃⌥↓ 选中当前 agent 的上一个或下一个。在设置里改键，改的是 Herdr 自己的 `keys.json`。

两段录屏里的 agent 都是示例终端，它们像 agent 一样上报状态（OSC 7501）。列表录屏里的套餐额度是示例数字。

## 用量 Usage（macOS）

在 macOS 上默认开启，可以在设置里关闭总开关，也可以针对这台 Mac 上已安装的 agent（`Claude Code`、`Codex`、`Antigravity`、`Grok`、`Kimi`）单独开关；关闭的 agent 既不会显示在列表里，脚本也不会去读它的凭据或发请求。开启时，`Parked` 下面多出一块 `Usage`，显示各已启用且装在这台 Mac 上的 agent 的套餐额度。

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

## 安装

在 Herdr 窗口里对 agent 说：

```text
Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/yitong-expj/herdr-agents-pro
and use it for the agents block of my sidebar layout and as that layout's toast mod
```

也可以手动安装：

1. 把 `mods/agents-pro/` 复制到 `~/.config/herdr-app/mods/`。要复制文件夹，不要用软链接。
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
   加上后，Herdr 的通知改由 Agents Pro 显示，样子和原来一样。只有一处不同：通知卡片打开时，Herdr 自己给 agent 发的通知（“Claude Code finished”“… needs you”）会立即关掉，因为卡片已经提醒过了。不加这一行，两种通知都会出现。没加时，设置里会提示。
5. 运行 `herdr-app check ~/.config/herdr-app/mods/agents-pro`，再运行 `herdr-app status`，确认结果里有 `"errors": []`。

卸载方法：
1. 如果之前开启了可选的本地旁路监听，先运行 `node ~/.config/herdr-app/mods/agents-pro/helper/relay-tap.mjs uninstall` 还原 `~/.claude/settings.json`。
2. 把这个块改回 `{ "mod": "sheet-side", "props": { "part": "agents" } }`。
3. 删掉 `"toast": "agents-pro"` 这一行。
4. 删除 `agents-pro` 文件夹。

## 安装前须知

Herdr 不会限制 mod 能做什么。下面是这个 mod 实际做的事：

- 列表本身不联网。只有 Usage 会让脚本联网，而 Usage 默认开启。不想联网的话，在第一次查询之前到设置里关掉它。联网时：它向 `api.anthropic.com`（仅原生登录）、`chatgpt.com`、`cli-chat-proxy.grok.com`、`api.kimi.com` 查询套餐额度，每家用该 agent 自己的登录信息；Antigravity 的额度通过运行 `agy usage --json` 获取。Claude Code 走中转时（`~/.claude/settings.json` 里设了 `ANTHROPIC_BASE_URL`），脚本**绝不**发 `/v1/messages` 请求：只会发只读的 `GET /health`（以及 `sub2api` 的 `/setup/status` 和 `/v1/usage`），或在安装可选的本地旁路监听（`helper/relay-tap.mjs`）后，直接被动读取你真实使用 Claude Code 时留下的本地状态文件。
- 置顶 agent 时，它调用 `hc label <terminal> herdr.pinned=1`。Herdr 自带的置顶功能用的也是这个标签。把 agent 收进 Parked 时，它调用 `hc label <terminal> agents-pro.parked=1`；移回列表时删掉这个标签。
- 为了服务徽标（一直开启，所有平台），mod 通过 `exec` 运行 `/bin/sh -c 'ps …; lsof …; ps …'`：窗口显示时每 10 秒一次，在每台有 agent 的机器上运行（远程机器通过 Herdr）。它还用 `hc get <terminal> --json` 取得每个 agent 的进程号。最后那次 `ps` 只读取在监听端口的程序的命令行，用于悬停提示，只显示在你的屏幕上。这些都只读。它没有开关。
- 通知、全局快捷键和 Usage 都关掉时，列表只运行服务徽标的 `ps`、`lsof` 和 `hc get`，只写入自己的 `localStorage`，内容是各 agent 的状态变化时间、子 agent 的折叠选择、还没生效的置顶，以及 Parked 文件夹和 Usage 块是否展开。
- 通知和全局快捷键默认关闭，Usage 默认开启。在 macOS 上，只要有一项开着，mod 就会用系统自带的 `osascript` 在后台运行本文件夹里的脚本 `helper/helper.js`。不用下载，也不用编译。
  - 对这个脚本，mod 只在启动和停止它时用 `exec`，用到 `/bin/sh`、`/bin/kill`、`/bin/sleep`。
  - 脚本负责画卡片、监听那一个快捷键、把 Herdr 切到前台，并运行 Herdr 自带的命令行。
  - 为了 Usage，脚本还会读取各 agent 的登录信息：`~/.codex/auth.json`、`~/.grok/auth.json`、`~/.kimi-code/` 或 `~/.kimi/` 下的 `credentials/kimi-code.json`，以及 Claude Code 存在钥匙串里的条目（通过 `/usr/bin/security` 读取）或 `~/.claude/.credentials.json`；为了识别中转，还读 `~/.claude/settings.json` 的 `env` 和 `~/.codex/config.toml` 开头的设置。它只读，不写。
  - 为了 Antigravity，脚本运行 `agy usage --json`，这一次运行关闭 agy 的自动更新。
  - 三项都关掉，或 Herdr 退出时，脚本会自己退出。
  - 不需要「辅助功能」权限。
- 作为布局的通知 mod 时，它按 Herdr 自带 `toast` mod 的样子显示 Herdr 的通知。它只隐藏 agent 自己的通知，而且只在通知卡片打开、脚本在运行时隐藏。检查脚本是否在运行时，它用 `/bin/kill -0`。
- 设置和脚本的文件放在 `~/.config/herdr-app/data/agents-pro/`，包括 Usage 最近一次查到的额度（`usage.json`）。只有当你显式运行 `node ~/.config/herdr-app/mods/agents-pro/helper/relay-tap.mjs install` 时，才会写入 `~/Library/LaunchAgents/dev.herdr.agents-pro.relay-tap.plist` 运行仅监听 `127.0.0.1` 的 Node.js 代理、把 `~/.claude/settings.json` 备份到 `data/agents-pro/claude-settings.json.bak`、把 `env.ANTHROPIC_BASE_URL` 改为 `http://127.0.0.1:47821`，并在已有 `NO_PROXY`/`no_proxy` 时补上 `127.0.0.1`/`localhost`（运行 `uninstall` 可移除 LaunchAgent 并还原 `env.ANTHROPIC_BASE_URL`）。
- 修改「Herdr 内快捷键」时，只改写 `~/.config/herdr-app/keys.json` 里对应的那一行。改写前，原文件先另存为 `data/agents-pro/keys.json.bak`。你已经在用的键，它不会占用。

## 说明

- 在 macOS 上的 Herdr App 0.1.20 和 0.1.21 测试过。通知、快捷键和 Usage 在 Herdr App 0.1.21、macOS 26 上测试过。在其他系统上，列表照常可用，设置里会提示这几项只支持 macOS。
- 如果别的工具（Hammerspoon、Raycast 等）也绑了同一个快捷键，按一次可能两边都会执行。只有 macOS 拒绝注册这个键时，设置里才会提示。
- 刚装好时，所有 agent 的时长都从 `<1m` 开始。原因是 Herdr 按 mod 分开保存数据，这个 mod 读不到原来列表记录的时间。
- 品牌色写在 `mods/agents-pro/agents.js` 的 `BRANDS` 里，按 agent 的 app 或 program key 对应。
- `RECIPE.md` 完整描述了这个 mod。如果 Herdr 升级后这些文件不能用了，agent 可以照着它重新做一个。

## 许可证

本 mod 采用 Apache License 2.0。它改自 Herdr 自带的 `sheet-side` mod，原 mod 也是 Apache-2.0，许可证全文见 `LICENSE`。程序图标属于 Herdr，本仓库不包含这些图标。
