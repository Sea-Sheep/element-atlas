# 设置与发布

## 游戏设置

通过顶栏「设置」进入。

| 设置项 | 行为 |
| --- | --- |
| 文字大小 | 标准、大、特大分别对应浏览器默认文字基准的 100%、112.5%、125%，立即应用到开包台、图鉴、实验室和设置页。 |
| 音效大小 | 默认 50%，可在 0%–100% 间调整。成功揭晓卡片或完成实验时播放音效。使用「试听」预览，0% 为静音。 |
| 清空缓存 | 清理以 `element-atlas.cache.` 开头的 Cache Storage 缓存，并向网络重新请求当前页面及已加载的本项目资源，更新浏览器 HTTP 缓存。完成后重新打开页面即可使用刷新的资源。收藏、待揭晓卡、奖励、实验进度、偏好和其他站点数据均保留。 |
| 更新日志 | 按新版本在前的顺序显示功能变更，标题旁显示当前运行版本。 |

偏好保存在当前浏览器的 `element-atlas.settings.v1` 中，收藏继续使用 `element-atlas.packs.v1` 键，内部数据格式升级为 v2。游戏在 HTTPS 或本机预览下使用 Web Locks 串行处理同站点标签页的存档读写。如果浏览器拒绝写入存储，偏好会在当前页面生效。刷新缓存需要能够访问站点，失败后可重试。

## 功能版本与构建号

[`site/data/releases.mjs`](../site/data/releases.mjs) 的首条记录同时提供当前功能版本和最新更新日志。新增功能版本时，在顶部写入版本号及面向玩家的变更说明。

使用本地静态服务器直接预览时，设置页显示功能版本，例如 `v0.5.0`。流水线自动把 `GITHUB_RUN_NUMBER` 写入发布产物的 `atlas-build` 元标签，显示为 `v0.5.0+build.42`。同一次 Actions 运行重跑时沿用原构建号。构建号写入仅发生在流水线工作目录，不产生版本回写提交。[GitHub Actions 变量说明](https://docs.github.com/en/actions/reference/workflows-and-actions/variables)

## 本地浏览器验收

使用 Node.js 24 和 Python 3。在项目根目录启动预览。

```powershell
$preview = Join-Path $env:TEMP ('element-atlas-preview-' + [guid]::NewGuid().ToString('n'))
New-Item -ItemType Directory -Path $preview | Out-Null
New-Item -ItemType Junction -Path (Join-Path $preview 'element-atlas') -Target (Resolve-Path site).Path | Out-Null
python -c 'import functools, http.server, sys; http.server.SimpleHTTPRequestHandler.extensions_map.update({".mjs": "text/javascript"}); http.server.test(functools.partial(http.server.SimpleHTTPRequestHandler, directory=sys.argv[1]), bind="127.0.0.1", port=8000)' $preview
```

另开一个 PowerShell 窗口运行测试。Playwright 依赖安装到临时目录。

```powershell
$testTools = Join-Path $env:TEMP 'element-atlas-test-tools'
npm install --prefix $testTools --no-save --no-package-lock playwright@1.65.2
npm exec --prefix $testTools -- playwright install chromium
$env:NODE_PATH = Join-Path $testTools 'node_modules'
$env:PAGES_URL = 'http://127.0.0.1:8000/element-atlas/'
node --test tests/game.test.mjs
node tests/pages-smoke.cjs
```

测试覆盖实际出率、等级补给和升级同时到账、卡包库存耗尽、揭晓前后刷新、旧档迁移与跨标签页同时揭晓。开包验收覆盖桌面与触屏拖撕、中途回弹、五档揭晓时序、减少动态效果和连续开包。图鉴验收覆盖筛选、分页、来源和结构图加载。设置验收覆盖窄屏特大文字、音效、偏好持久化和限定范围的缓存刷新。实验室验收覆盖按类型筛选配方、桌面拖放、催化剂要求、产物揭晓、触控制金和完成标记。

## GitHub Pages 流水线

在仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。发布入口为 [Publish Element Atlas](../.github/workflows/pages.yml)。[GitHub Pages 工作流说明](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

1. 针对 `main` 的 PR、推送到 `main` 和手动触发都会运行 `build`。该作业运行 Node.js 逻辑测试，写入构建号，通过 `/element-atlas/` 子路径运行 Chromium 验收。
2. 当事件为 `main` 的推送或从 `main` 手动触发时，`build` 上传已验收的 `site/` 目录，`publish` 将它部署到 `github-pages` 环境。
3. `verify` 等待 Pages 返回本次构建，再用线上地址复跑浏览器验收，并核对设置页显示的完整版本。传输字节数及验收结果可在作业日志中查看。

`build` 失败时，从逻辑测试、版本写入和浏览器验收的日志定位问题。`publish` 失败时，检查 Pages 发布来源、部署环境和本次上传的产物。`verify` 失败时，对照构建号检查 Pages 是否已更新，再查看浏览器失败记录。产物过期后可重新运行整条工作流。
