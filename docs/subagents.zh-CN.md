# subagent 与 hc 子终端

[Agents Pro](../README.zh-CN.md) · [全部指南](README.md#中文) · [English](subagents.md)

## 主会话上的数量和状态

Claude Code、Codex 和 Antigravity CLI 的原生子代理只在所属会话上显示数量。例如 `● 2　✓ 1` 表示有 2 个正在运行，过去 20 秒内有 1 个停止。圆点和对勾分别对应两种状态。停止不代表成功。悬停可查看文字说明。侧栏收起时，悬停查看会话提示。

数量来自已收到的钩子事件。缺少停止事件时，运行标识最长保留 2 小时。没有标识时无法判断数量。列表不会显示子代理任务名，也不会为其分配未读标记或快捷键。

`hc` 子终端保留独立子行。点击可打开终端。主行箭头只折叠和统计这些子终端。子终端自己启动的原生子代理只计入该子终端。

## 使用 hc 启动子终端

让 Herdr 列表中的主 agent 运行 `hc run --bg --name tree-demo --no-notify --rm sleep 60`。展开主行的小箭头，就能看到临时子行。这个例子不消耗模型额度。用 `hc --skill` 阅读本机完整手册。[中文操作指南](hc-guide.zh-CN.md)还介绍了跨产品分工、结果汇报、人工接管和远程运行。

## 本机自动配置

运行 `node install.mjs` 后，安装程序复制 mod，补齐本机 Claude Code、Codex 和 Antigravity CLI 缺少的 subagent 钩子，并为 Agents Pro 的两条标准 Codex 命令写入信任记录。侧栏不显示安装提示，也没有确认按钮。新开的本机会话会使用这些配置。Claude Code 仍遵循工作区信任设置。

请使用 Node.js 22.12 或更高版本、Python 3.11 或更高版本和默认配置目录。安装程序在 `/opt/homebrew/bin`、`/usr/local/bin` 和 `/usr/bin` 下查找运行环境。配置和移除钩子时，它会检查 Python 版本和 `tomllib` 模块。如果没有合适的版本，它会检查 `~/.local/bin/python3`，再从高到低检查该目录下带版本号的 Python，例如 `python3.12`。安装程序只配置运行它的那台机器。只复制 mod 时，使用 `node install.mjs --without-subagents`。

在 macOS 上，默认安装会为还没有配置目录的客户端各保留一次补装机会。检测到本机程序和配置目录后，列表会调用同一套离线安装逻辑。即使关闭 Usage、通知和全局快捷键也能补装。已打开的会话可能需要重开。补装过一次后，手动删除的钩子不会被自动恢复。补装失败时，请检查 Node 和 Python，再重新运行默认安装程序。自定义配置可按下面的步骤手动接入。

[安装程序的权限](privacy.zh-CN.md) · [移除钩子](install.zh-CN.md#卸载)

## 手动安装

1. 备份对应的 `~/.claude/settings.json` 或 `~/.codex/hooks.json`。
2. 运行 `command -v node`，把[对应示例](subagents.md#manual-setup)中的 Node 路径换成本机的绝对路径。
3. 在 `hooks.SubagentStart` 和 `hooks.SubagentStop` 数组末尾分别追加缺失的命令组。已有未命名的 Codex 钩子时，只给原命令补上示例中的 `statusMessage`。改名后需要重新审核。

## 在 Codex 中手动检查

**手动检查时，不要在 Event 列表按 t。这个键会信任全部待审核的钩子。**

1. 在本机 Codex 输入 `/hooks`，按 Enter。
2. 按 ↓ 找到 SubagentStart，按 Enter。
3. 选中 Agents Pro 的启动项。对照安装时的完整命令，核对无误后按 `t`。已信任但未启用时，按 Space。
4. 按 Esc 返回。对 SubagentStop 的停止项重复操作。

未启用跟踪时，Codex 仍可启动 subagent。

## Antigravity CLI

**Antigravity CLI（agy）** 的安装程序检查 `~/.gemini/antigravity-cli`，在 `~/.gemini/config/hooks.json` 中添加一组 `agents-pro`。原有分组和停用设置保持不变。按 [Antigravity 钩子文档](https://antigravity.google/docs/hooks/?tab=cli)，使用 `SessionStart` 和 `Stop`。仅当当前会话编号与根会话编号不同时才计入数量。Gemini CLI 需要另外接入。

## Codex 和远程跟踪

从 Herdr 默认新建菜单启动 Codex。Herdr 0.1.21 会使用 `codex --no-daemon`。Agents Pro 同时检查启动命令和当前前台进程。共享服务可能沿用其他终端的编号，因此不计入共享模式的事件。屏幕文字不参与统计。

1. 在 Herdr 中连接目标机器。Agents Pro 会自动检查。没有远程机器时，设置页隐藏远程入口。
2. 点击 Agents 下方的叹号提醒，或打开 **设置 → Remote machines**。查看机器名和钩子状态。点 **Dismiss** 或提醒中的 × 关闭该机器的提醒。点 **Restore** 恢复提醒。
3. 点 **Install hooks**，为这台机器上已有和以后安装的 Claude Code、Codex、Antigravity CLI 授权。配置包括两条 Codex 信任记录。目标机需要 Unix shell、Python 3.11+、Node.js 22.12+、hc 和上述默认目录。配置完成后新开会话。
4. 连接时及连接期间约每分钟自动检查一次。发起授权的桌面端会为新检测到的客户端补装钩子。**Hooks installed** 表示上次检查时登记的钩子和 Codex 信任记录匹配。现有会话可能尚未加载钩子。跳过、修改或删除的钩子需在目标机核对。独立安装的版本继续由目标机管理。
5. **Auto-install hooks** 默认开启，已保存的关闭设置会保留。开启时，桌面端会在当前和以后连接的机器上自动安装钩子及对应的 Codex 信任记录。检测到支持的客户端目录后才会安装。已忽略的机器在恢复提醒前会跳过。已移除的机器或同名但 Core 编号已变的机器需单独安装。关闭开关会停止首次自动安装。已授权机器保留钩子，后装客户端仍会自动接入。
6. 卸载本机 mod 前，关闭自动安装，连接每台已启用的机器，点 **Remove hooks → Confirm removal**。若有冲突，请先在目标机核对。移除后自动关闭该机器的提醒。

离线期间隐藏远程计数，重连后根据最新标签恢复。Usage 仍只查询本机。远程跟踪需要目标机提供 `HC_TERMINAL_ID`、`HC_TERMINAL_SOCKET`，并在 `~/.local/bin`、`/opt/homebrew/bin`、`/usr/local/bin` 或 `/usr/bin` 中有可执行的 `hc`。Herdr 通过已有连接传递标签。写入失败时，备用文件留在原机器。命令行安装程序只配置运行它的机器。通过 `hc run --parent` 创建子终端不依赖钩子。
