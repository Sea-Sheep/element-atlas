# 卡片来源

## v0.5.0 扩展目录

新增的 961 张数据库卡以 CAS 号连接名录与 ChEBI 三星记录，同时校验名录分子式、RDKit 计算分子式及记录中的 InChIKey。中文主名和中文别名沿用名录，英文名来自 ChEBI。图鉴详情提供名录页码和序号，以及 ChEBI 记录链接。[生态环境部《中国现有化学物质名录（2013 年版）》](https://www.mee.gov.cn/gkml/hbb/bgg/201301/t20130131_245810.htm) · [ChEBI 数据下载](https://www.ebi.ac.uk/chebi/downloads) · [ChEBI CC BY 4.0 许可](https://www.ebi.ac.uk/chebi/about)

离线整理脚本过滤同名、同 CAS、同 InChIKey 连接层、混合物、聚合物、同位素标记、节选结构难以辨认等候选，再用 RDKit 生成键线结构。离子化合物的图例可显示局部离子组成。生成后的坐标和键保存在 `site/data/expansion.mjs`，浏览器在本地绘图。数据经规则批量筛查，代表性图例另用 Chromium 检查。

新增 14 种金属晶体，原有金、铁、氯化钠和石墨的图例也采用晶胞或局部晶格。氯化金显示二聚单元，四氯合金(III)酸钠显示配离子和钠离子。[AFLOW 单质晶型](https://aflowlib.org/p/struk_A.html) · [AFLOW 岩盐晶型](https://aflowlib.org/p/AB_cF8_225_a_b-001/) · [AFLOW 六方石墨](https://aflowlib.org/p/A_hP4_194_bc-001/) · [金氯化物结构研究](https://pubs.acs.org/doi/10.1021/ja003038k)

生成目录使用 PyMuPDF 2.2 与 RDKit 2026.09.3。将名录 PDF 与下载的 `chebi_3_stars.sdf.gz` 传给脚本。

```powershell
python scripts/build-expansion.py '名录2013年版.pdf' 'chebi_3_stars.sdf.gz' site/data/expansion.mjs
```

| 来源快照 | SHA-256 |
| --- | --- |
| 名录 PDF | `d2eae2d263906f1442d9ebf7762da478a3f71609a5dd462466af08e568abba20` |
| ChEBI 三星 SDF 压缩包 | `6ac8bd35291f01588b89846ff94d02b88e73ed864c83f1e33bdeada6948c2dce` |

## 首版卡片

酯类编辑范围为酸侧 1–4 个碳、醇侧 1–3 个碳，共 12 种饱和直链组合。以两侧碳数和固定的酯基连接方式确定结构，下面 6 个组合通过名称、分子式和结构核对并进入试玩卡池。其余组合留作候选。ID 随物质保留，调整档位和顺序时继续沿用。

| ID | 物质 | 酸侧 / 醇侧 | 缩合结构式 | 数据库记录 |
| --- | --- | --- | --- | --- |
| 101 | 乙酸甲酯 | 2 / 1 | `CH3C(=O)OCH3` | [NIST](https://webbook.nist.gov/cgi/cbook.cgi?ID=C79209) |
| 102 | 乙酸乙酯 | 2 / 2 | `CH3C(=O)OCH2CH3` | [NIST](https://webbook.nist.gov/cgi/cbook.cgi?ID=C141786) |
| 103 | 丙酸甲酯 | 3 / 1 | `CH3CH2C(=O)OCH3` | [NIST](https://webbook.nist.gov/cgi/cbook.cgi?ID=C554121) |
| 104 | 丁酸甲酯 | 4 / 1 | `CH3CH2CH2C(=O)OCH3` | [NIST](https://webbook.nist.gov/cgi/cbook.cgi?ID=623-42-7) |
| 105 | 丙酸乙酯 | 3 / 2 | `CH3CH2C(=O)OCH2CH3` | [NIST](https://webbook.nist.gov/cgi/cbook.cgi?ID=C105373) |
| 106 | 乙酸正丙酯 | 2 / 3 | `CH3C(=O)OCH2CH2CH3` | [NIST](https://webbook.nist.gov/cgi/cbook.cgi?ID=C109604&Mask=4) |

| ID | 精选物质 | 分子式与结构 | 专属介绍 |
| --- | --- | --- | --- |
| 201 | 水 | [NIST](https://webbook.nist.gov/cgi/cbook.cgi?ID=C7732185) | [USGS 水循环](https://www.usgs.gov/special-topics/water-science-school/water-cycle) |
| 202 | 二氧化碳 | [NIST](https://webbook.nist.gov/cgi/cbook.cgi?ID=C124389) | [NASA 地球能量收支](https://science.nasa.gov/earth/earth-observatory/climate-and-earths-energy-budget/) |
| 203 | 臭氧 | [NIST](https://webbook.nist.gov/cgi/cbook.cgi?ID=C10028156) | [NASA Aura 臭氧专题](https://science.nasa.gov/mission/aura/ozone/) |
