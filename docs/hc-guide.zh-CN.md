# 在 Herdr 里用 hc 分配任务

[Agents Pro](../README.zh-CN.md) · [全部指南](README.md#中文) · [subagent 与 hc 子终端](subagents.zh-CN.md)

`hc` 是 Herdr Core 的命令行工具。它能启动独立终端，让主 agent 继续工作，也能让人随时接管。下面的例子按本机 `hc 0.1.23` 编写。

## 直接交给主 agent

在 Herdr 里的 Claude Code 会话中粘贴这段话。请先确认这台机器的 Codex 已登录。启动 Codex 会使用它的额度。

> 先读 `hc --skill`。用 `hc run --bg` 在当前项目启动一个名为 review 的交互式 Codex 子终端。请把任务放在启动命令里，并把你自己的 `$HC_TERMINAL_ID` 展开成实际地址。让它只读审查 mods/agents-pro/agents.js 的子行折叠逻辑，列出最多三个问题和对应行号。不要修改文件，不要再分派任务。让它完成或遇阻时用 hc send 向你的地址汇报。你检查结果后给我总结，保留 review 供我追问。

从 Codex 分派给 Claude Code 时，把上面的“交互式 Codex”换成“交互式 Claude Code”。这段提示词不依赖自定义模板。只读是给 agent 的任务要求，权限仍由对应工具控制。

## 自己操作

1. 在 Herdr 中让主 agent 用命令工具运行 `echo "$HC_TERMINAL_ID"`。如果在外部终端操作，先运行 `hc ls --table`，找到目标主 agent 的地址。
2. 先试一个不消耗模型额度的子终端。下面的 `t7` 是示例，换成实际主 agent 地址。不要直接把命令当聊天消息发送给子终端。

   ```sh
   hc run --bg --parent t7 --name tree-demo --no-notify --rm sleep 60
   ```

   展开主行右侧的小箭头。子行约一分钟后消失。这里没有运行 AI。普通 shell 作父终端时，它自己可能不在 Agents 列表里。

3. 在项目目录启动真正的审查任务。**这一步会使用 Codex 额度。** 主 agent 的命令工具可以直接执行下面的命令。如果在外部 shell 运行，先把第一行换为实际地址，例如 `parent=t7`。

   ```sh
   parent="${HC_TERMINAL_ID:?请在主 agent 的终端运行，或手动指定 parent}"
   hc run --bg --parent "$parent" --name review --cwd "$PWD" codex \
     "只读审查 mods/agents-pro/agents.js 的折叠逻辑。不要改文件或再分派。完成或遇阻时运行 hc send $parent '简短结论和行号'，替换其中的结论。"
   ```

   `--bg` 让主会话立即返回。以主终端的地址为准，子终端自己的 `$HC_TERMINAL_ID` 指向它自己。不要把登录凭据放进命令行。名字在运行中的终端里必须唯一。

4. 查看状态。界面可点击子行。命令行可用 `hc get review` 查看父地址和状态，用 `hc read review --lines 0` 查看当前屏幕。遇到信任或授权弹窗时先人工核实。若启动结果有 `first_message.sent: false`，先确认任务确实没有送达，再补发。
5. 等待结果。主 agent 可以调用 `hc wait review` 或 `hc wait --children all`。收到消息或超时也会结束等待。检查实际汇报，不要把等待返回当作审查通过。要补充任务，可运行 `hc send review "再检查窄栏行为，不改文件"`。
6. 需要接管时，运行 `hc attach review`。按 `Ctrl+\` 脱离并保留进程。只想旁观时用 `hc attach --observe review`。
7. 收到结果后，交互式 agent 仍可能处于空闲状态。先确认没有未保存的工作。用 `hc interrupt review` 中断当前回合，或用 `hc kill review` 结束整个进程。用 `hc ls --all --table` 找到已结束的地址，再用 `hc rm <地址>` 清理记录。默认情况下，父终端进程退出也会结束子终端。

## 远程机器与模板

- 先运行 `hc machine ls`。用 `hc run --on mini --bg --name review-mini --cwd /远端项目绝对路径 codex "只读审查当前项目"` 在已连接的 mini 上启动任务。后续使用返回的完整地址，例如 `mini/t7`。远端需要自己的代码、CLI 和登录。hc 不会同步项目，也不会自动隔离多个 agent 的代码修改。
- 用 `hc templates` 查看本机模板。列表为空时直接使用 `codex` 或 `claude`。需要固定角色时，参考[官方模板文档](https://github.com/herdrdev/herdr-core/blob/master/docs/templates.md)。

## 完整资料

- 与安装版本匹配的手册用 `hc --skill` 查看，命令索引用 `hc --help`，具体参数用 `hc run --help` 等逐项查看。
- 桌面窗口、空间和布局操作见 `herdr-app --skill`。终端 API 见 `hc schema`。
- 在线阅读 [Herdr Core 项目](https://github.com/herdrdev/herdr-core)、[hc 完整手册](https://github.com/herdrdev/herdr-core/blob/master/crates/herdr-core/src/SKILL.md)和 [API 文档](https://github.com/herdrdev/herdr-core/blob/master/schema/README.md)。上游版本可能与本机不同。
