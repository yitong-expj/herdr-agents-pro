# herdr-agents-pro

Herdr 桌面 App 的 mod，把左侧栏的 Agents 列表改成收件箱排序。源码在 `mods/agents-pro/`。

## 构建与验证

- 改完源码后，把 `mods/agents-pro/` 复制到 `~/.config/herdr-app/mods/agents-pro/`。要复制，不要软链接。然后运行：
  - `herdr-app check ~/.config/herdr-app/mods/agents-pro`：输出里要有 `Check passed`。
  - `herdr-app status`：`errors` 要是 `[]`。
- `herdr-app check` 只渲染默认布局，看不到这个块。界面上的改动要在真实窗口里看。验收项见 `RECIPE.md` 的 “Done when”。

## 约束

- 不加 `exec`，不发网络请求，只写本 mod 自己的 `localStorage`。README 的 “Before you install” 向用户承诺了这几点。
- `gpui-kit.d.ts` 和 `jsconfig.json` 由 Herdr 生成，不要改。
- 代码注释用英文。JS 文件头写 `// Updated: YYYY-MM-DD HH:MM` 和 `// Version: x.y`，下面加一行这次改了什么。
- 行为或外观改了，要同步更新 `RECIPE.md`，以及 `README.md` 的英文段和中文段。改完后，agent 要能照着 `RECIPE.md` 把这个 mod 重新做出来。

## 文档

| 什么时候读 | 文件 |
|---|---|
| 改动画、未读逻辑、品牌色或 `localStorage` 键之前 | `RECIPE.md` 的 “Watch out” |
