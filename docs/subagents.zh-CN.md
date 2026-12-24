# subagent 与 hc 子终端

[Agents Pro](../README.zh-CN.md) · [全部指南](README.md#中文) · [English](subagents.md)

## 两种子行

<img src="subagents.png" width="337" alt="Claude Code 下同时显示 test-runner 子终端和 Explore subagent" />

图中点击 `test-runner` 会打开独立子终端。点击 `Explore` 会回到 Claude Code。截图使用了模拟的 `Explore` 事件。

Claude Code、Codex 和 Antigravity CLI 在会话内启动的 subagent 会显示在所属终端下方。每行都有 **Subagent** 标记和角色名。缺少角色名时，显示客户端名称。琥珀色转圈表示已收到启动事件。淡绿色对勾表示已停止，不能据此判断任务成功。对勾保留 20 秒。漏掉停止事件时，转圈最多保留 2 小时。Herdr 确认终端已退出并提供起止时间后，列表会清理这段时间内的残留事件。点击 subagent 会回到所属终端。subagent 没有独立终端、未读红点或快捷键序号。主行的小箭头可同时折叠 subagent 和 `hc` 子终端。

## 使用 hc 启动子终端

让 Herdr 列表中的主 agent 运行 `hc run --bg --name tree-demo --no-notify --rm sleep 60`。展开主行的小箭头，就能看到临时子行。这个例子不消耗模型额度。用 `hc --skill` 阅读本机完整手册。[中文操作指南](hc-guide.zh-CN.md)还介绍了跨产品分工、结果汇报、人工接管和远程运行。

## 安装时自动配置

运行 `node install.mjs` 后，安装程序复制 mod，补齐本机 Claude Code、Codex 和 Antigravity CLI 缺少的 subagent 钩子，并为 Agents Pro 的两条标准 Codex 命令写入信任记录。侧栏不显示安装提示，也没有确认按钮。新开的本机会话会使用这些配置。Claude Code 仍遵循工作区信任设置。

请使用 Node.js 22.12 或更高版本、Python 3.11 或更高版本和默认配置目录。安装程序在 `/opt/homebrew/bin`、`/usr/local/bin` 和 `/usr/bin` 下查找运行环境。只复制 mod 时，使用 `node install.mjs --without-subagents`。以后新装客户端时，可重新运行安装程序。自定义配置可按下面的步骤手动接入。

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

**Antigravity CLI（agy）** 的安装程序检查 `~/.gemini/antigravity-cli`，在 `~/.gemini/config/hooks.json` 中添加一组 `agents-pro`。原有分组和停用设置保持不变。按 [Antigravity 钩子文档](https://antigravity.google/docs/hooks/?tab=cli)，使用 `SessionStart` 和 `Stop`。只有当前会话与根会话的编号不同时才显示子行，名称显示为 Antigravity。Gemini CLI 需要另外接入。

## Codex 兼容处理

钩子拿不到终端编号时，侧栏会从本机 Codex 的启动和结束标记识别 subagent 的任务名。收到本轮钩子事件后，优先采用钩子。上一轮的对勾可与新任务同时显示，满 20 秒后自动消失。此功能依赖英文终端布局。窗口隐藏、向上滚动、标记换行、输出太长或任务太短时，可能漏掉。无需修改 Codex 的环境隔离设置。

钩子需要读取 `HC_TERMINAL_ID` 并与 Herdr 共用数据目录。不导入历史记录。通过 `hc run --parent` 创建子终端不依赖这些钩子。
