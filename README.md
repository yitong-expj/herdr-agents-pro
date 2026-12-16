# Agents Pro

**English** · [中文](#中文)

Never miss the agent that needs you. Agents Pro is a mod for the [Herdr](https://herdr.dev) desktop app. It turns the Agents list in the left sidebar into an inbox, and on macOS it can call you back from any app.

![Agents Pro](preview.png)

## The list

The agent that needs you is on top, then the ones that finished while you were away, then the ones still running, and last the ones you have already seen. In this recording, Gemini on a remote machine (`vps`) and Claude Code finish and keep a red dot; Codex asks for approval and moves to the top; opening web-app clears its dot and moves it down:

<img src="docs/list.gif" width="600" alt="The Agents list reordering as agents finish and ask for approval">

- **Inbox order**: waiting > unread done > running > read done. Inside one state, the most recent change comes first. Pinned agents stay on top.
- **Unread mark**: an agent that finished while you were looking elsewhere keeps a small red dot on its check mark. The dot goes away when you focus that agent. This is Herdr's own `done` → `idle` change; the mod keeps no read state of its own.
- **Your keys follow the list**: `agent.next`, `agent.prev` and `agent.select` use the order you see. `agent.select {"index":1}` always jumps to the top row.
- **Readable rows**: a status mark (breathing ring when waiting, turning pixel ring when running, check when done), the agent's icon on a brand-colored tile, the space name, a badge with the machine name for remote agents, the session title, and the time in the current state.
- **Every agent Herdr knows**: icons come from Herdr's own program table, so new agents get their icon without an update. 16 agents have a brand color; black-and-white brands and unknown agents use a neutral tile.
- **Parked folder**: hover a row and click the box icon to park an agent you aren't following for now. Parked agents leave the list for the `Parked` row at its bottom (always there, `Parked 0` when empty); click it to show or hide them. They stay there until you move them back (the same button). The `Parked` row shows the most urgent state inside, and turns red when a parked agent needs you.
- Keeps the shipped list's features: pins, sub-agent (helper) trees, "Grouped by space" sort, and the narrow icon rail.

## Cards and ⌃⌥O (macOS)

Both are off until you turn them on with the gear next to the sort button. In this recording Herdr is open on the desktop, but another app has the focus. Codex asks for approval: a card slides in at the top right, and one click takes you to it. Later Claude Code asks too: another card slides in, and this time ⌃⌥O brings Herdr forward on it, at the top of the list:

![A notification card over another app, and the ⌃⌥O shortcut](docs/cards.gif)

- **Notifications**: a small card over every app when an agent needs you, or finishes while you are away. Click it to jump to that agent. Point at it to keep it; × closes it. Herdr's own notice for that agent stays away, so you get one notice, not two (install step 4).
- **Global shortcut** (any app): ⌃⌥O brings Herdr forward on the agent at the top of the list.
- **Shortcuts in Herdr**: ⌃⌥↑ / ⌃⌥↓ select the agent above or below the current one. Changing them in Settings updates Herdr's own `keys.json`.

The agents in both recordings are sample terminals that report their status the way agents do (OSC 7501).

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

To undo, set the block back to `{ "mod": "sheet-side", "props": { "part": "agents" } }`, remove the `"toast": "agents-pro"` line, and delete the `agents-pro` folder.

## Before you install

Mods run as trusted code, so here is what this one does:

- It makes no network requests.
- To pin an agent it calls `hc label <terminal> herdr.pinned=1`, the same core label that Herdr's own pin uses. To park one it calls `hc label <terminal> agents-pro.parked=1`; moving it back removes that label.
- The list alone runs no programs and writes only its own `localStorage` (state-change times, folded helpers, pending pins, whether the Parked folder is open).
- Notifications and the global shortcut are off until you turn them on. On macOS, turning either on runs `helper/helper.js`, a script in this folder, in the background with macOS's own `osascript` (nothing to download or build). The mod uses `exec` only to start and stop it (`/bin/sh`, `/bin/kill`, `/bin/sleep`). The script draws the cards, listens for the one shortcut, brings Herdr forward, and runs Herdr's own CLI. It exits when both are off or Herdr quits. It needs no Accessibility permission.
- As your layout's toast mod, it draws Herdr's notices the way the shipped `toast` mod does. It hides only an agent's own notice, and only while notification cards are on and the script runs; to check that the script runs, it uses `/bin/kill -0`.
- It keeps its settings and the script's files in `~/.config/herdr-app/data/agents-pro/`.
- Changing a "Shortcuts in Herdr" key rewrites only that key's line in `~/.config/herdr-app/keys.json`; it saves the old file as `data/agents-pro/keys.json.bak` first, and refuses a key you already use.

## Notes

- Tested with Herdr app 0.1.20 and 0.1.21 on macOS. Notifications and shortcuts: Herdr app 0.1.21, macOS 26. On other systems the list works and Settings says those are macOS only.
- A shortcut another tool (Hammerspoon, Raycast…) also binds may run both; macOS only reports it when it refuses the key.
- Times start at `<1m` after you install it, because the last state-change times are stored per mod.
- Brand colors live in `BRANDS` in `mods/agents-pro/agents.js`, keyed by agent app or program key.
- `RECIPE.md` describes the mod in full, so an agent can rebuild it if a Herdr update breaks these files.

## License

Apache License 2.0. This mod is modified from the `sheet-side` mod shipped with Herdr, which is also Apache-2.0; see `LICENSE`. Program icons are Herdr's own and are not included here.

---

## 中文

不再错过等你处理的 agent。Agents Pro 是 [Herdr](https://herdr.dev) 桌面 App 的 mod。它把左侧栏的 Agents 列表改成收件箱。在 macOS 上，你在别的 App 里时，它也能叫你回来。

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

<img src="docs/list.gif" width="600" alt="agent 完成和请求确认时，Agents 列表重新排序">

- **收件箱排序**：等你处理 > 未读完成 > 运行中 > 已读完成。同一状态里，最近变化的排在前面。置顶的 agent 始终在最上面。
- **未读红点**：agent 完成时如果你没在看它，它的对勾右上角会出现一个小红点。你切到这个 agent 后，红点就会消失。这直接用 Herdr 自己的 `done` → `idle` 状态变化，mod 不另外记录已读状态。
- **快捷键跟随列表顺序**：`agent.next`、`agent.prev` 和 `agent.select` 都按你看到的顺序移动。`agent.select {"index":1}` 总是跳到最上面一行。
- **每一行都容易看懂**，从左到右依次是：
  - 状态标记：等你处理时是呼吸的圆环，运行中是转动的像素圈，完成时是对勾。
  - 品牌色底块上的 agent 图标。
  - 空间名。远程 agent 的空间名后面还有一个机器名徽标。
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

两段录屏里的 agent 都是示例终端，它们像 agent 一样上报状态（OSC 7501）。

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
1. 把这个块改回 `{ "mod": "sheet-side", "props": { "part": "agents" } }`。
2. 删掉 `"toast": "agents-pro"` 这一行。
3. 删除 `agents-pro` 文件夹。

## 安装前须知

Herdr 不会限制 mod 能做什么。下面是这个 mod 实际做的事：

- 不联网。
- 置顶 agent 时，它调用 `hc label <terminal> herdr.pinned=1`。Herdr 自带的置顶功能用的也是这个标签。把 agent 收进 Parked 时，它调用 `hc label <terminal> agents-pro.parked=1`；移回列表时删掉这个标签。
- 只用列表本身时，它不运行任何程序，只写入自己的 `localStorage`，内容是各 agent 的状态变化时间、子 agent 的折叠选择、还没生效的置顶，以及 Parked 文件夹是否展开。
- 通知和全局快捷键默认关闭。在 macOS 上打开任意一项后，它会用系统自带的 `osascript` 在后台运行本文件夹里的脚本 `helper/helper.js`。不用下载，也不用编译。
  - mod 只在启动和停止这个脚本时用 `exec`，用到 `/bin/sh`、`/bin/kill`、`/bin/sleep`。
  - 脚本负责画卡片、监听那一个快捷键、把 Herdr 切到前台，并运行 Herdr 自带的命令行。
  - 两项都关掉，或 Herdr 退出时，脚本会自己退出。
  - 不需要「辅助功能」权限。
- 作为布局的通知 mod 时，它按 Herdr 自带 `toast` mod 的样子显示 Herdr 的通知。它只隐藏 agent 自己的通知，而且只在通知卡片打开、脚本在运行时隐藏。检查脚本是否在运行时，它用 `/bin/kill -0`。
- 设置和脚本的文件放在 `~/.config/herdr-app/data/agents-pro/`。
- 修改「Herdr 内快捷键」时，只改写 `~/.config/herdr-app/keys.json` 里对应的那一行。改写前，原文件先另存为 `data/agents-pro/keys.json.bak`。你已经在用的键，它不会占用。

## 说明

- 在 macOS 上的 Herdr App 0.1.20 和 0.1.21 测试过。通知和快捷键在 Herdr App 0.1.21、macOS 26 上测试过。在其他系统上，列表照常可用，设置里会提示这两项只支持 macOS。
- 如果别的工具（Hammerspoon、Raycast 等）也绑了同一个快捷键，按一次可能两边都会执行。只有 macOS 拒绝注册这个键时，设置里才会提示。
- 刚装好时，所有 agent 的时长都从 `<1m` 开始。原因是 Herdr 按 mod 分开保存数据，这个 mod 读不到原来列表记录的时间。
- 品牌色写在 `mods/agents-pro/agents.js` 的 `BRANDS` 里，按 agent 的 app 或 program key 对应。
- `RECIPE.md` 完整描述了这个 mod。如果 Herdr 升级后这些文件不能用了，agent 可以照着它重新做一个。

## 许可证

本 mod 采用 Apache License 2.0。它改自 Herdr 自带的 `sheet-side` mod，原 mod 也是 Apache-2.0，许可证全文见 `LICENSE`。程序图标属于 Herdr，本仓库不包含这些图标。
