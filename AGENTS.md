# 元素图鉴协作要求

- 禁止在本项目使用 `vcs-commit` 或 `vcs-commit-message` 技能。
- 正式游戏和 GitHub Pages 的发布目录为 `site/`。页面资源使用相对路径，确保站点可以运行在 `/element-atlas/` 子路径下。
- 可见的功能变更应同步更新对应文档和 `site/data/releases.mjs`。发布新功能版本时，在日志顶部添加版本条目。流水线根据 GitHub Actions 的运行序号写入构建号。提交时保留 `atlas-build` 元标签的空值，构建号与玩家存档格式版本分别维护。
- 修改开包、收藏、设置或发布流程时，运行 `node --test tests/game.test.mjs`，并按[本地浏览器验收](docs/settings-release.md#本地浏览器验收)运行桌面和移动端测试。清理缓存的范围限于本项目资源，需保留收藏、开包进度和游戏偏好。
- [Pages 流水线](.github/workflows/pages.yml)先运行逻辑测试、写入构建号，再通过项目子路径运行浏览器验收。PR 运行构建验证。只有 `main` 的推送和在 `main` 手动触发的工作流可以部署，通过部署前验收的 `site/` 产物才能上传。
- 本机直连 GitHub Pages 会被拒绝。本地浏览器测试使用本地站点的 `/element-atlas/` 路径，无需直连线上 Pages。
- 核对线上发布结果时，在 GitHub Actions 中确认 `publish` 和 `verify` 均成功，并通过 `verify` 的验收结果核对线上设置页版本与 Actions 的构建版本一致。部署或线上验收失败时，按[流水线说明](docs/settings-release.md#github-pages-流水线)排查并重新验证。

## 最新计划

当前计划：[docs/pack-redesign.md](docs/pack-redesign.md)（开包与实验室改版计划）

- 每次将新计划写入仓库时，同步替换上方“当前计划”的标题和链接。链接文字和目标均使用从仓库根目录起算的相对路径，包含文件名。当前计划文件移动或改名时，同步更新链接。
- 用户说“执行最新计划”时，直接打开上方链接，核对已有进度，按计划完成剩余事项和对应验收。
