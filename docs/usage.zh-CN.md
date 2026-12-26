# 在 macOS 上查看额度

[Agents Pro](../README.zh-CN.md) · [全部指南](README.md#中文) · [English](usage.md)

## 套餐额度

在 macOS 上默认开启，可以在设置里关闭总开关，也可以针对这台 Mac 上已安装的 agent（`Claude Code`、`Codex`、`Antigravity`、`Grok`、`Kimi`）单独开关；关闭的 agent 既不会显示在列表里，脚本也不会去读它的凭据或发请求。开启时，`Parked` 下面多出一块 `Usage`，显示各已启用且装在这台 Mac 上的 agent 的套餐额度。

侧栏和打开的设置页会跟随本机程序变化。即使关闭 Usage，设置页也会更新。Agents Pro 在启动、本机运行的客户端种类变化、机器连接状态变化时检查，平时约每 5 秒检查一次。对于 Herdr 允许读取的常见安装路径和菜单中的绝对路径，通常一次检查就能发现变化。其他路径可能要等 Herdr 刷新菜单，约 1 分钟。本机仍有会话在运行时，该客户端会保留到会话退出。远程会话、残留配置目录或额度缓存不会单独使客户端出现在列表中。移除后停止查询，重装后沿用原有开关。

- 每项额度（例如 `5h`、`Week`）有一根进度条、已用比例和距离重置的时间。用到 70% 变黄，90% 变红。只显示你的套餐实际有的额度：有的套餐没有 5h 额度（例如 Codex Pro、Antigravity Free），Kimi 的新套餐没有周额度，改为月额度。正在 Herdr 里运行的 agent，名字后面有一个绿点。
- 大约每分钟查一次。Claude Code（原生登录）和 Antigravity 每 2 分钟查一次；如果装了本地中转旁路监听，每 15 秒读一次本地状态文件，**不向中转发额外请求**。点 `Usage` 行上的箭头，马上查一次。关掉 Usage 或退出 Herdr 时，最近一次的额度会保留。再打开时，它马上显示这些额度，变淡并标出是多久前查的；每个 agent 到了自己的间隔才重新查。
- Antigravity 的额度来自它自己的命令行：`agy usage --json`（agy 1.5.22 或更新），用 agy 自己的登录。这是 Google 支持脚本使用的方式。额度按模型分组显示：Gemini；Claude and GPT。
- 其他 agent，它用各自命令行在这台 Mac 上保存的登录信息。它不登录，不续期，也不改动这些登录信息。登录过期时，这一组会提示；运行一次那个 agent，它会自己续期。如果接口返回 `401`/`403` 认证拒绝，脚本会自动停止轮询，直到凭据变化或你手动点刷新。接口或账号报错时，即使保留缓存进度条也会用红字显示报错详情。

## Claude Code 中转

Claude Code 走中转时（`~/.claude/settings.json` 里设了 `ANTHROPIC_BASE_URL`）：Agents Pro **不会**再向中转发任何假消息探针。它提供一个可选的本地透明旁路监听（`helper/relay-tap.mjs`，需 Node.js），仅监听 `127.0.0.1:47821`，支持环境变量和 macOS 系统代理（`scutil --proxy`）下的 HTTPS `CONNECT` 转发，原样转发你本机真实 Claude Code 的请求，并从真实响应头和真实报错体里被动抄录 `Week`、`Fable`、`5h` 以及账号受限/异常提示；不用 Claude Code 时发出 0 个请求，窗口过了重置时间后本地自动显示为已重置（`0%`）。开启命令：`node ~/.config/herdr-app/mods/agents-pro/helper/relay-tap.mjs install`，然后新开 Claude Code 会话即可生效（可用 `status` 查看状态，`uninstall` 可移除 LaunchAgent 并还原 `~/.claude/settings.json`）。未装本地监听时，`sub2api` 仍通过只读 `/v1/usage` 读额度，CRS 与通用中转则提示安装本地监听，不发探测请求。

## 限制和兼容性

- 用 API key 登录的 agent，以及走中转（设了 `model_provider`）的 Codex，不显示套餐额度，这一组会说明。
- 目前 Codex、Antigravity、走 CRS 中转的 Claude Code 用真实账号验证过；本地旁路监听已通过本地 mock 服务（含代理转发与错误识别）、CRS `/health` 与 macOS LaunchAgent 启停验证，会在真实 Claude Code 对话响应时自动更新额度。用订阅登录的 Claude Code、sub2api、Grok、Kimi 按各家服务现在的返回格式实现，还没有见过成功返回。

- 辅助进程复用网络和命令输出的读取逻辑。HTTP 响应或 agy 命令输出超过 2 MiB 时，辅助进程停止读取，保留上次有效额度。

[联网和本地文件说明](privacy.zh-CN.md#联网范围)
