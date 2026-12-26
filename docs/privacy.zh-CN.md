# 安装前须知

[Agents Pro](../README.zh-CN.md) · [全部指南](README.md#中文) · [English](privacy.md)

Herdr 不限制 mod 能做什么。安装前请了解 Agents Pro 会读取、修改和显示哪些内容。

## 安装程序和钩子

- **安装程序** `node install.mjs` 会读取已有客户端的 `~/.codex/hooks.json`、`~/.codex/config.toml`、`~/.claude/settings.json` 和 `~/.gemini/config/hooks.json`。这些文件可能包含其他设置。离线脚本 `helper/trust-codex.py` 核对完整命令、事件脚本指纹和文件快照。它会向 JSON 文件追加缺少的 Agents Pro 钩子组，JSON 排版可能变化。它只在 TOML 文件中写入对应的两条 `trusted_hash`。已信任的未命名命令补上名称后，只有旧指纹与去掉名称后的定义完全匹配，才会迁移信任。安装程序保留已停用的条目和其他应用的信任记录。每个文件均使用私有临时文件原子替换。安装过程不联网，也不执行钩子。使用 `--without-subagents` 可跳过这些操作。在 macOS 上，默认安装会为还没有配置目录的客户端各写入一个私有空文件 `data/agents-pro/pending-<id>`。检测到本机程序和配置目录后，列表通过 `exec` 和 `/bin/sh` 启动离线 Node 脚本 `helper/first-run.mjs`。即使其他功能全部关闭也会触发。脚本先删除对应的空文件，再按相同的配置和信任校验规则尝试一次。已停用的钩子保持停用。安装命令的两个可选参数都会取消待补装项。不会改动远程配置。

- `node install.mjs --remove-subagents` 只移除三个客户端中匹配的钩子组及核对通过的 Codex 信任记录。它保留 MOD 文件和数据。若匹配的钩子被改过、信任记录异常，或删除后会改变后续 Codex 钩子的编号，程序会在写入前停止。请先运行清理命令。手动删除钩子后，程序无法确认残留信任记录的归属。

- **子代理跟踪**使用客户端钩子运行 Node.js 脚本。输入可能包含最终回复，脚本最多读取 4 MiB。存在 Herdr 终端套接字时，脚本调用本机 `hc label` 写入 `agents-pro.n.` 前缀的标签。标签只含客户端代号、子代理编号的哈希摘要、时间和起止状态。连接到这台机器的 Herdr 客户端能读取标签。若无法写入，脚本会把事件和角色写到本机 `data/agents-pro/native/`。不保存消息、原始编号或会话文件路径。脚本不直接联网。列表可见时每秒检查一次标签和本机事件文件，隐藏时约每 5 秒检查一次。列表用 `hc label` 清理被替代或过期的专用标签，并移除对应旧文件。列表关闭或机器离线时数据可能保留。

## 共享屏幕和终端内容

- **Codex 回复摘录可能在侧栏显示私密内容。** 共享屏幕时请留意。Herdr 窗口可见时，列表每 800 毫秒最多读取一次各个工作中的 Codex 终端屏幕底部 24 行。找到候选首句后，为了跟上快速输出，读取上限提高到 64 行。回合结束后，即使窗口不可见，也可能再读取一次底部最多 64 行。其中可能包含用户输入和其他可见输出。生成过程中，列表在内存中暂存候选首句和用于核对正文行的数字指纹。核对结束后只保留本轮摘录。列表不把摘录写入文件或传给通知卡片，不请求屏幕以外的历史行，也不打开会话文件。
- Codex 缺少可用摘录或标题时，mod 会通过 Herdr 读取对应终端视图的倒数第二行，仅提取任务进度、模型、推理强度和上下文用量。窗口可见时列表每 3 秒刷新一次。生成通知卡片时也可能读取这一行。mod 不保留原始行，不扫描聊天历史，不读取 agent 数据库，也不为此执行额外命令。
- 状态消息可能包含回复内容。打开通知卡片后，这些内容可能出现在其他应用上方。卡片摘要会经由本地 `data/agents-pro/inbox/` 中的 JSON 文件传给 helper。helper 处理卡片时删除该文件。列表不保存消息历史。


## 联网范围

- 列表本身不联网。只有 Usage 会让脚本联网，而 Usage 默认开启。不想联网的话，在第一次查询之前到设置里关掉它。联网时：它向 `api.anthropic.com`（仅原生登录）、`chatgpt.com`、`cli-chat-proxy.grok.com`、`api.kimi.com` 查询套餐额度，每家用该 agent 自己的登录信息；Antigravity 的额度通过运行 `agy usage --json` 获取。Claude Code 走中转时（`~/.claude/settings.json` 里设了 `ANTHROPIC_BASE_URL`），脚本**绝不**发 `/v1/messages` 请求：只会发只读的 `GET /health`（以及 `sub2api` 的 `/setup/status` 和 `/v1/usage`），或在安装可选的本地旁路监听（`helper/relay-tap.mjs`）后，直接被动读取你真实使用 Claude Code 时留下的本地状态文件。

[额度设置和可选的中转配置](usage.zh-CN.md)

## 本机和远程命令

- **Remote machines** 通过已有的 Herdr 连接自动核对运行环境、客户端目录、已登记的钩子和 Codex 信任记录。连接时、打开设置时、操作后和连接期间约每分钟检查一次。检查会对比 `hc machine ls` 和远程 `hc server status` 给出的 Core 编号。列表通过指定机器上的 `exec` 和 `/bin/sh` 运行本机提供的离线 Python 安装逻辑。Install hooks 授权单台机器。Auto-install hooks 默认开启，适用于当前和以后连接的机器。保留用户已保存的关闭设置。检测到支持的客户端后才会安装。本机的 `data/agents-pro/` 下保存授权选项 `remote-auto`、静音和移除标记 `remote-muted-<id>` 与 `remote-removed-<id>`、刷新时间戳 `remote-change`。开启自动安装后，`remote-cores.json` 记录机器名和 Core 编号。同名机器更换编号后需单独授权。安装会在远程 Herdr 目录写入已核验的 `mods/agents-pro/helper/native-event.mjs` 和安装记录 `data/agents-pro/remote-hooks.json`，并按上文规则配置客户端钩子和信任记录。本地的 `data/agents-pro/remote-pending-<Core 编号>` 文件用于跟踪后装客户端。移除时校验归属，清理已登记的钩子、对应信任项、安装记录及脚本。独立安装不受影响。不复制远程登录信息或会话内容。

- 置顶 agent 时，它调用 `hc label <terminal> herdr.pinned=1`。Herdr 自带的置顶功能用的也是这个标签。把 agent 收进 Parked 时，它调用 `hc label <terminal> agents-pro.parked=1`；移回列表时删掉这个标签。
- 为了服务徽标（一直开启，所有平台），mod 通过 `exec` 运行 `/bin/sh -c 'ps …; lsof …; ps …'`：窗口显示时每 10 秒一次，在每台有 agent 的机器上运行（远程机器通过 Herdr）。它还用 `hc get <terminal> --json` 取得每个 agent 的进程号。最后那次 `ps` 只读取在监听端口的程序的命令行，用于悬停提示，只显示在你的屏幕上。这些都只读。它没有开关。
- 除手动设置、子代理标签和本机事件清理外，通知、全局快捷键和 Usage 都关掉时，列表只运行服务徽标的 `ps`、`lsof` 和 `hc get`，只写入自己的 `localStorage`，内容是各 agent 的状态变化时间、子行的折叠状态、还没生效的置顶，以及 Parked 文件夹和 Usage 块是否展开。
- 通知和全局快捷键默认关闭，Usage 默认开启。在 macOS 上，只要有一项开着，mod 就会用系统自带的 `osascript` 在后台运行本文件夹里的脚本 `helper/helper.js`。不用下载，也不用编译。
  - 对这个脚本，mod 只在启动和停止它时用 `exec`，用到 `/bin/sh`、`/bin/kill`、`/bin/sleep`。
  - 脚本负责画卡片、监听那一个快捷键、把 Herdr 切到前台，并运行 Herdr 自带的命令行。
  - 为了 Usage，脚本还会读取各 agent 的登录信息：`~/.codex/auth.json`、`~/.grok/auth.json`、`~/.kimi-code/` 或 `~/.kimi/` 下的 `credentials/kimi-code.json`，以及 Claude Code 存在钥匙串里的条目（通过 `/usr/bin/security` 读取）或 `~/.claude/.credentials.json`；为了识别中转，还读 `~/.claude/settings.json` 的 `env` 和 `~/.codex/config.toml` 开头的设置。它只读，不写。
  - 为了 Antigravity，脚本运行 `agy usage --json`，这一次运行关闭 agy 的自动更新。
  - 三项都关掉，或 Herdr 退出时，脚本会自己退出。
  - 不需要「辅助功能」权限。
- 作为布局的通知 mod 时，它按 Herdr 自带 `toast` mod 的样子显示 Herdr 的通知。它只在开启卡片且辅助进程有响应时隐藏 agent 自己的通知。收到通知时，mod 在 `data/agents-pro/inbox/` 放一个临时空文件。每隔 200 毫秒检查一次，最多检查 3 次。辅助进程移除文件即表示有响应。空闲时不做这项检查。

## 设置和文件

- 设置和脚本的文件放在 `~/.config/herdr-app/data/agents-pro/`，包括 Usage 最近一次查到的额度（`usage.json`）。只有当你显式运行 `node ~/.config/herdr-app/mods/agents-pro/helper/relay-tap.mjs install` 时，才会写入 `~/Library/LaunchAgents/dev.herdr.agents-pro.relay-tap.plist` 运行仅监听 `127.0.0.1` 的 Node.js 代理、把 `~/.claude/settings.json` 备份到 `data/agents-pro/claude-settings.json.bak`、把 `env.ANTHROPIC_BASE_URL` 改为 `http://127.0.0.1:47821`，并在已有 `NO_PROXY`/`no_proxy` 时补上 `127.0.0.1`/`localhost`（运行 `uninstall` 可移除 LaunchAgent 并还原 `env.ANTHROPIC_BASE_URL`）。
- 修改「Herdr 内快捷键」时，只改写 `~/.config/herdr-app/keys.json` 里对应的那一行。改写前，原文件先另存为 `data/agents-pro/keys.json.bak`。你已经在用的键，它不会占用。
