# Agents Pro

**English** · [中文](#中文)

Never miss the agent that needs you. Agents Pro is a mod for the [Herdr](https://herdr.dev) desktop app. It turns the Agents list in the left sidebar into an inbox: the agent that needs you is on top, then the ones that finished while you were away, then the ones still running, and last the ones you have already seen.

![Agents Pro](preview.png)

In the window, it takes the place of the shipped Agents list, under the spaces list in the left sidebar. In this recording, Claude Code works on a task and finishes; Gemini on a remote machine (`vps`) finishes and keeps its red dot; Codex asks for approval and moves to the top:

![Agents Pro in the Herdr window](docs/demo.gif)

Claude Code in the recording is real. The other agents are sample terminals that report their status the way agents do (OSC 7501).

## What it does

- **Inbox order**: waiting > unread done > running > read done. Inside one state, the most recent change comes first. Pinned agents stay on top.
- **Unread mark**: an agent that finished while you were looking elsewhere keeps a small red dot on its check mark. The dot goes away when you focus that agent. This is Herdr's own `done` → `idle` change; the mod keeps no read state of its own.
- **Your keys follow the list**: `agent.next`, `agent.prev` and `agent.select` use the order you see. `agent.select {"index":1}` always jumps to the top row.
- **Readable rows**: a status mark (breathing ring when waiting, turning pixel ring when running, check when done), the agent's icon on a brand-colored tile, the space name, a badge with the machine name for remote agents, the session title, and the time in the current state.
- **Every agent Herdr knows**: icons come from Herdr's own program table, so new agents get their icon without an update. 16 agents have a brand color; black-and-white brands and unknown agents use a neutral tile.
- Keeps the shipped list's features: pins, sub-agent (helper) trees, "Grouped by space" sort, and the narrow icon rail.

## Install

Ask the agent in your Herdr window:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/yitong-expj/herdr-agents-pro
and use it for the agents block of my sidebar layout
```

Or by hand:

1. Copy `mods/agents-pro/` into `~/.config/herdr-app/mods/`. Copy the folder, do not symlink it.
2. If you still use the shipped `main` layout, duplicate it first:
   `herdr-app do layout.clone '{"name":"main","as":"my-main"}'`
3. In your layout file (for example `~/.config/herdr-app/layouts/my-main.json`), find the block with `"id": "agents"` and change its `content` to:
   ```json
   "content": { "mod": "agents-pro" }
   ```
4. Run `herdr-app check ~/.config/herdr-app/mods/agents-pro`, then `herdr-app status` and look for `"errors": []`.

To undo, set the block back to `{ "mod": "sheet-side", "props": { "part": "agents" } }` and delete the `agents-pro` folder.

## Before you install

Mods run as trusted code, so here is what this one does:

- It runs no programs with `exec` and makes no network requests.
- To pin an agent it calls `hc label <terminal> herdr.pinned=1`, the same core label that Herdr's own pin uses.
- It reads only Herdr's state and Herdr's own icon files. It writes only its own `localStorage` (state-change times, folded helpers, pending pins).

## Notes

- Tested with Herdr app 0.1.20 and 0.1.21 on macOS.
- Times start at `<1m` after you install it, because the last state-change times are stored per mod.
- Brand colors live in `BRANDS` in `mods/agents-pro/agents.js`, keyed by agent app or program key.
- `RECIPE.md` describes the mod in full, so an agent can rebuild it if a Herdr update breaks these files.

## License

Apache License 2.0. This mod is modified from the `sheet-side` mod shipped with Herdr, which is also Apache-2.0; see `LICENSE`. Program icons are Herdr's own and are not included here.

---

## 中文

不再错过等你处理的 agent。Agents Pro 是 [Herdr](https://herdr.dev) 桌面 App 的 mod。它把左侧栏的 Agents 列表改成收件箱：

- 等你处理的 agent 排在最上面。
- 接着是你离开时已经完成的 agent。
- 然后是还在运行的 agent。
- 最后是你已经看过的 agent。

它放在左侧栏空间列表的下面，替换 Herdr 自带的 Agents 列表。录屏里：

- Claude Code 接到任务，运行，然后完成。
- 远程机器（`vps`）上的 Gemini 完成，留着红点。
- Codex 请求确认，移到最上面。

![Agents Pro 在 Herdr 窗口中的位置](docs/demo.gif)

录屏里的 Claude Code 是真的。其他 agent 是示例终端，它们像 agent 一样上报状态（OSC 7501）。

## 功能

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
- **保留 Herdr 自带列表的功能**：置顶、子 agent 树、「按空间分组」排序和窄栏图标模式都还在。

## 安装

在 Herdr 窗口里对 agent 说：

```text
Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/yitong-expj/herdr-agents-pro
and use it for the agents block of my sidebar layout
```

也可以手动安装：

1. 把 `mods/agents-pro/` 复制到 `~/.config/herdr-app/mods/`。要复制文件夹，不要用软链接。
2. 如果你还在用 Herdr 自带的 `main` 布局，先复制一份：
   `herdr-app do layout.clone '{"name":"main","as":"my-main"}'`
3. 打开你的布局文件，例如 `~/.config/herdr-app/layouts/my-main.json`。找到 `"id": "agents"` 那个块，把它的 `content` 改成：
   ```json
   "content": { "mod": "agents-pro" }
   ```
4. 运行 `herdr-app check ~/.config/herdr-app/mods/agents-pro`，再运行 `herdr-app status`，确认结果里有 `"errors": []`。

卸载方法：
1. 把这个块改回 `{ "mod": "sheet-side", "props": { "part": "agents" } }`。
2. 删除 `agents-pro` 文件夹。

## 安装前须知

Herdr 不会限制 mod 能做什么。下面是这个 mod 实际做的事：

- 不用 `exec` 运行任何程序，也不联网。
- 置顶 agent 时，它调用 `hc label <terminal> herdr.pinned=1`。Herdr 自带的置顶功能用的也是这个标签。
- 它只读取 Herdr 的状态和 Herdr 自带的图标文件。它只写入自己的 `localStorage`，内容是各 agent 的状态变化时间、子 agent 的折叠选择，以及还没生效的置顶。

## 说明

- 在 macOS 上的 Herdr App 0.1.20 和 0.1.21 测试过。
- 刚装好时，所有 agent 的时长都从 `<1m` 开始。原因是 Herdr 按 mod 分开保存数据，这个 mod 读不到原来列表记录的时间。
- 品牌色写在 `mods/agents-pro/agents.js` 的 `BRANDS` 里，按 agent 的 app 或 program key 对应。
- `RECIPE.md` 完整描述了这个 mod。如果 Herdr 升级后这些文件不能用了，agent 可以照着它重新做一个。

## 许可证

本 mod 采用 Apache License 2.0。它改自 Herdr 自带的 `sheet-side` mod，原 mod 也是 Apache-2.0，许可证全文见 `LICENSE`。程序图标属于 Herdr，本仓库不包含这些图标。
