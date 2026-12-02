# 元素图鉴

一款面向浏览器的化学物质抽卡游戏。打开卡包，揭晓一种物质，读一段介绍，把它收入图鉴。

[在线试玩](https://sea-sheep.github.io/element-atlas/)

| 位置 | 用途 |
| --- | --- |
| [首版游戏](site/index.html) | 开包、揭晓物质、收藏和查看成就 |
| [游戏设计](docs/game-design.md) | 玩家体验、稀有度、卡片文案及参考游戏分析 |
| [首版实施交接](docs/implementation.md) | 卡池与存档格式、验收记录及部署步骤 |
| [首版卡片来源](docs/card-sources.md) | 酯类结构和精选卡介绍的资料出处 |
| [组合实验台原型](prototypes/element-builder/index.html) | 早期选元素原型，可在浏览器单独打开 |

在项目根目录运行以下命令，然后打开 [本地开包台](http://127.0.0.1:8000/) 。

```powershell
python -m http.server 8000 --bind 127.0.0.1 --directory site
```

运行逻辑测试。

```powershell
node --test tests/game.test.mjs
```
