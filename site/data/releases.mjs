export const releases = [
  {
    version: "0.4.0",
    changes: [
      "卡包区的问号可查看基础包和家族包的稀有度出率。",
      "实验室按类型显示已解锁配方。完成过的实验在配方列表和实验台中都有标记。",
    ],
  },
  {
    version: "0.3.0",
    changes: [
      "开放实验室和「第一锭金」主线。用已发现的物质完成 18 项实验，亲手制得金锭。",
      "基础包新增 30 种物质。图鉴显示首次发现的来源，也可以从物质卡查看可做的实验。",
    ],
  },
  {
    version: "0.2.0",
    changes: [
      "新增设置，可调节文字大小和开包音效。",
      "新增站点缓存清理和更新日志，设置中可查看当前构建版本。",
    ],
  },
  {
    version: "0.1.0",
    changes: [
      "开放基础包、家族包、物质收藏和成就。",
      "支持拖动封口、跳过揭晓动效以及刷新后继续揭晓。",
    ],
  },
];

export function formatVersion(buildNumber) {
  return releases[0].version + (buildNumber ? `+build.${buildNumber}` : "");
}
