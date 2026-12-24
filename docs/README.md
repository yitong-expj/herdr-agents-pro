# Agents Pro guides

[Back to Agents Pro](../README.md) · [中文](#中文)

| I want to… | Guide |
| --- | --- |
| Set up the sidebar or restore the original | [Install](install.md) · [Upgrade](install.md#upgrade) · [Uninstall](install.md#uninstall) |
| Find an agent or open a notification | [Inbox, session titles, server badges and shortcuts](sidebar.md) |
| Follow work under a parent session | [Subagents and hc terminals](subagents.md) · [Hook examples](subagents.md#manual-setup) |
| Check plan limits and reset times | [Usage on macOS](usage.md) · [Claude Code relays](usage.md#claude-code-relays) |
| Check what the mod can access | [Client settings, screen sharing, files and network requests](privacy.md) |
| Understand the implementation | [Rebuild guide](../RECIPE.md) · [Tests](../RECIPE.md#done-when) · [Releases](https://github.com/yitong-expj/herdr-agents-pro/releases) |

## 中文

[返回 Agents Pro](../README.zh-CN.md)

| 我想做什么 | 查看指南 |
| --- | --- |
| 配置侧栏或恢复原来的布局 | [安装](install.zh-CN.md) · [升级](install.zh-CN.md#升级) · [卸载](install.zh-CN.md#卸载) |
| 找到会话，收到通知后快速返回 | [收件箱、会话标题、服务徽标和快捷键](sidebar.zh-CN.md) |
| 跟踪主会话分派的工作 | [subagent 和钩子](subagents.zh-CN.md) · [用 hc 启动子终端](hc-guide.zh-CN.md) |
| 查看额度和重置时间 | [macOS 用量面板](usage.zh-CN.md) · [Claude Code 中转](usage.zh-CN.md#claude-code-中转) |
| 了解 mod 会访问什么 | [客户端配置、屏幕共享、文件和网络请求](privacy.zh-CN.md) |
| 了解实现原理 | [重建指南（英文）](../RECIPE.md) · [测试方法（英文）](../RECIPE.md#done-when) · [更新记录](https://github.com/yitong-expj/herdr-agents-pro/releases) |

## Development

- The Tests badge tracks the latest run on `main`. GitHub Actions runs `node --test tests/*.test.mjs experiments/*.test.mjs` on Ubuntu for branch pushes and pull requests. The four macOS desktop tests run separately. See [RECIPE.md](../RECIPE.md#done-when) for instructions.
- Brand colors live in `BRANDS` in `mods/agents-pro/agents.js`, keyed by agent app or program key.
- `RECIPE.md` describes the mod in full, so an agent can rebuild it if a Herdr update breaks these files.
- Run `node --test tests/recipe-size.test.mjs` before publishing. The repository warns above 55,000 bytes and fails at 64,000 bytes to leave room for the gallery's size limit.

- Tests 徽章显示 `main` 分支最近一次测试的结果。推送分支或提交拉取请求时，GitHub Actions 会在 Ubuntu 上运行 `node --test tests/*.test.mjs experiments/*.test.mjs`。4 项 macOS 桌面测试需单独运行，步骤见 [RECIPE.md](../RECIPE.md#done-when)。
- 品牌色写在 `mods/agents-pro/agents.js` 的 `BRANDS` 里，按 agent 的 app 或 program key 对应。
- `RECIPE.md` 完整描述了这个 mod。如果 Herdr 升级后这些文件不能用了，agent 可以照着它重新做一个。
- 发布前运行 `node --test tests/recipe-size.test.mjs`。为避免超出画廊体积限制，仓库在文件超过 55,000 字节时预警，达到 64,000 字节时测试失败。
