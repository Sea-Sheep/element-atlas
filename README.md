# 元素图鉴

一款面向浏览器的化学物质抽卡游戏。打开卡包发现物质，把物质收入图鉴，再带进实验室亲手制出金锭。

[在线试玩](https://sea-sheep.github.io/element-atlas/)

| 位置 | 用途 |
| --- | --- |
| [游戏入口](site/index.html) | 开包、揭晓物质、收藏、实验室、成就和设置 |
| [开包与实验室改版](docs/pack-redesign.md) | 开包界面与五档动效、随机补给、保底包和首批扩池 |
| [千种物质图鉴](docs/collection-expansion.md) | 分类卡包、收藏等级、重复卡权重与存档迁移 |
| [第一锭金](docs/gold-main-quest.md) | 实验室规则、制金主线及完整反应表 |
| [设置与发布](docs/settings-release.md) | 文字、音效、清缓存、更新日志及 Pages 发布流程 |
| [游戏设计](docs/game-design.md) | 玩家体验、稀有度、卡片文案及参考游戏分析 |
| [首版实施交接](docs/implementation.md) | 卡池与存档格式、验收记录及部署步骤 |
| [卡片来源](docs/card-sources.md) | 中文名录、结构数据和首版卡片出处 |
| [组合实验台原型](prototypes/element-builder/index.html) | 早期选元素原型，可在浏览器单独打开 |

在项目根目录运行以下命令，然后打开 [本地开包台](http://127.0.0.1:8000/) 。

```powershell
python -c 'import functools, http.server; http.server.SimpleHTTPRequestHandler.extensions_map.update({".mjs": "text/javascript"}); http.server.test(functools.partial(http.server.SimpleHTTPRequestHandler, directory="site"), bind="127.0.0.1", port=8000)'
```

运行逻辑测试。

```powershell
node --test tests/game.test.mjs
```

浏览器验收和自动构建号的说明见[设置与发布](docs/settings-release.md)。
