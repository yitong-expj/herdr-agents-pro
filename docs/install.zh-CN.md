# 安装、升级和卸载

[Agents Pro](../README.zh-CN.md) · [全部指南](README.md#中文) · [English](install.md)

[手动安装](#手动安装) · [升级](#升级) · [卸载](#卸载)

## 手动安装

先在本机安装 [Herdr 桌面端](https://herdr.dev)。如果希望让 agent 完成安装，可直接复制[首页的安装指令](../README.zh-CN.md#安装)。

[下载 1.8.0](https://github.com/yitong-expj/herdr-agents-pro/archive/refs/tags/v1.8.0.zip)，解压后在包含 `install.mjs` 的目录中打开终端。请使用 Node.js 22.12 或更新版本。

**以下命令二选一。** 默认安装程序会为检测到的本机客户端添加钩子，并为核验通过的两条 Agents Pro Codex 钩子写入信任记录。请先查看[配置变更范围](privacy.zh-CN.md)。

| 你的需求 | 运行命令 |
| --- | --- |
| 只复制 mod，保留客户端配置 | `node install.mjs --without-subagents` |
| 复制 mod 并配置本机 subagent 跟踪，另需 Python 3.11 或更新版本 | `node install.mjs` |

在 macOS 上，默认安装会为还没有配置目录的客户端各保留一次补装机会。Agents Pro 检测到本机程序和配置目录后自动尝试补装。使用 `--without-subagents` 或 `--remove-subagents` 会取消待补装项。手动复制文件不会新增补装项。

添加钩子后，请从 Herdr 新建菜单启动新会话。只复制 mod 会保留已有钩子。远程自动安装默认开启。若未保存过偏好，使用 `--without-subagents` 或 `--remove-subagents` 会将它设为关闭。在设置的 [Remote machines](subagents.zh-CN.md#codex-和远程跟踪) 中可修改开关或逐台配置远程钩子。卸载本机 mod 前，请先在那里移除远程钩子。列表不会根据屏幕文字推断子代理状态。

## 布局设置

首次安装还需要让当前布局使用 Agents Pro。修改自定义布局前，请备份布局文件。

1. 如果你使用 Herdr 自带的 `main` 布局，请运行下面的命令复制一份。
   `herdr-app do layout.clone '{"name":"main","as":"my-main"}'`
2. 打开你的布局文件，例如 `~/.config/herdr-app/layouts/my-main.json`。找到 `"id": "agents"` 对应的区块，用下面这行替换 `content` 字段。若后面还有字段，请保留行末逗号。
   ```json
   "content": { "mod": "agents-pro" }
   ```
3. 在文件最外层找到 `toast` 字段，把值改为 `"agents-pro"`。如果没有这个字段，在 `"name"` 前面插入下面这行。
   ```json
   "toast": "agents-pro",
   ```
   加上后，Herdr 的通知改由 Agents Pro 显示，样子和原来一样。只有一处不同：通知卡片打开时，Herdr 自己给 agent 发的通知（“Claude Code finished”“… needs you”）会在辅助进程响应后关闭。不加这一行，两种通知都会出现。没加时，设置里会提示。
4. 运行 `herdr-app check ~/.config/herdr-app/mods/agents-pro`，再运行 `herdr-app status`，确认结果里有 `"errors": []`。
5. 查看侧栏。确认 Agents 标题旁有齿轮，列表下方有 Parked。没有会话时，先启动一个 agent。
6. 如果启用了 subagent 跟踪，请新开本机会话。macOS 用户可点齿轮开启通知，再点 **Send a test card** 验证卡片。

### 看不到效果时

- **检查通过，侧栏仍是原样。** 确认 Herdr 正在使用刚编辑的布局。检查命令只渲染默认布局。
- **收到两条通知。** 核对布局最外层的 `toast`。辅助进程超时时，Herdr 也会保留原生通知。
- **看不到 subagent。** 查看所属会话的数字标识。[检查运行客户端的机器上的钩子](subagents.zh-CN.md)。`hc` 子终端不依赖这些钩子。

## 升级

从 1.6 或 1.7 升级时，保留现有布局和设置。按[手动安装](#手动安装)里的说明选择一条命令。只升级 mod 会保留已有钩子，无需重复修改布局。

**1.8 默认开启远程钩子自动安装。** 从 1.7 升级时，如需保留客户端配置，请运行 `node install.mjs --without-subagents`。如果之前已保存远程自动安装偏好，原设置仍然生效。

## 卸载

如果原来用的是自定义布局，请从备份恢复对应的 Agents 和 toast 设置。以下第 3、4 步适用于 Herdr 默认布局的副本。

1. 如果之前开启了可选的本地旁路监听，先运行 `node ~/.config/herdr-app/mods/agents-pro/helper/relay-tap.mjs uninstall` 还原 `~/.claude/settings.json`。
2. 在仓库根目录运行 `node install.mjs --remove-subagents`，移除标准 subagent 配置。自定义配置需要手动核对相应命令和信任记录。请保留其他应用的钩子及其顺序。
3. 把这个块改回 `{ "mod": "sheet-side", "props": { "part": "agents" } }`。
4. 删掉 `"toast": "agents-pro"` 这一行。
5. 删除 `agents-pro` 文件夹。
