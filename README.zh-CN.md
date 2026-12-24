# Agents Pro

[![Release](https://img.shields.io/github/v/release/yitong-expj/herdr-agents-pro?style=flat-square&label=Release&color=2563eb)](https://github.com/yitong-expj/herdr-agents-pro/releases/latest)
[![Tests](https://img.shields.io/github/actions/workflow/status/yitong-expj/herdr-agents-pro/tests.yml?branch=main&style=flat-square&label=Tests)](https://github.com/yitong-expj/herdr-agents-pro/actions/workflows/tests.yml)
[![License](https://img.shields.io/github/license/yitong-expj/herdr-agents-pro?style=flat-square&label=License&color=147d73)](LICENSE)
[![Herdr Mod](https://img.shields.io/badge/Herdr-Mod-7c3aed?style=flat-square)](https://herdr.dev)

[English](README.md) · [安装](#安装) · [使用指南](docs/README.md#中文) · [更新记录](https://github.com/yitong-expj/herdr-agents-pro/releases)

**多个 agent 同时工作，先看哪个？** Agents Pro 把 [Herdr](https://herdr.dev) 的侧栏变成收件箱。等你确认的会话排在前面。你离开时完成的会话会带上红点，点开后红点消失。

<table>
<tr>
<td width="36%" valign="top">
<strong>会话按处理优先级排序</strong><br>
<img src="docs/list.gif" width="255" alt="Codex 请求确认时移到前面。打开已完成的会话后，红点消失。">
</td>
<td valign="top">
<strong>展开主会话，查看分派的工作</strong><br>
<img src="docs/subagents.png" width="337" alt="Claude Code 下的 test-runner 子终端和 Explore subagent"><br>
点 <code>test-runner</code> 打开独立的 <code>hc</code> 子终端。点带 <strong>Subagent</strong> 标记的 <code>Explore</code> 回到 Claude Code。
<br><br>
<strong>在 macOS 的其他应用里也能快速返回</strong><br>
<img src="docs/cards.gif" width="440" alt="点击通知卡片打开对应会话。按 Control Option O 跳到列表首位。"><br>
点通知卡片，打开对应会话。按 <kbd>⌃</kbd> <kbd>⌥</kbd> <kbd>O</kbd>，跳到列表第一位。
</td>
</tr>
</table>

- [**整理会话**](docs/sidebar.zh-CN.md)　置顶常用会话，把暂时不关注的会话收进 **Parked**。侧栏还可以预览 Codex 的回复首句。
- **找到服务地址**　把鼠标移到地球图标上，查看服务地址和启动命令。远程机器也支持。
- [**查看套餐额度（macOS）**](docs/usage.zh-CN.md)　在 **Usage** 里查看已用比例和下次重置时间。

<sub>录屏使用示例会话和额度数据。截图中的 Explore 事件为模拟事件。</sub>

## 安装

在 Herdr 里打开一个 agent 会话，粘贴下面整段话。安装程序需要 Node.js 22.12+ 和 Python 3.11+。

**[安装前须知](docs/privacy.zh-CN.md)**

- 默认安装会为本机 Claude Code、Codex 和 Antigravity CLI 配置 subagent 跟踪，并让 Codex 信任两条已核验的命令。[也可只安装 mod，保留客户端配置](docs/install.zh-CN.md)。
- 在 macOS 上，Usage 默认使用现有登录信息联网查询额度。共享屏幕时，他人可能看到 Codex 回复预览。

```text
请先阅读 ~/.config/herdr-app/AGENTS.md，然后从以下仓库安装 Agents Pro。
https://github.com/yitong-expj/herdr-agents-pro
运行 node install.mjs，配置本机 subagent 钩子和对应的 Codex 信任记录。
让当前 Herdr 布局的 Agents 区块和 toast 使用 agents-pro。
保留其他布局设置，并验证安装结果。
```

安装后，确认 **Agents** 旁出现齿轮。在 macOS 上，点齿轮可开启通知卡片和全局快捷键。新开本机 agent 会话后，即可[跟踪 subagent](docs/subagents.zh-CN.md)。

[手动安装](docs/install.zh-CN.md) · [升级](docs/install.zh-CN.md#升级) · [卸载](docs/install.zh-CN.md#卸载) · [全部指南](docs/README.md#中文)

[Apache 2.0](LICENSE) · 基于 Herdr 自带的 `sheet-side` mod 修改。程序图标归 Herdr 所有，未随仓库分发。
