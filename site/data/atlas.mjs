export const rarities = ["N", "R", "SR", "SSR", "UR"];

export const packQualities = {
  common: { name: "普通", weights: [56, 28, 10, 5, 1] },
  fine: { name: "精良", weights: [25, 40, 25, 8, 2] },
  rare: { name: "珍稀", weights: [10, 25, 42, 18, 5] },
  deluxe: { name: "典藏", weights: [5, 15, 35, 33, 12] },
  radiant: { name: "SR 保底", weights: [0, 0, 80, 17, 3] },
  stellar: { name: "SSR 保底", weights: [0, 0, 0, 88, 12] },
};

export const freePackId = "basic";
export const esterPackId = "esters";
export const packs = Object.fromEntries([
  [freePackId, "基础包", "common", null, "免费常驻"],
  [esterPackId, "酯类包", "common", "ester", "升级、十包补给、酯类成就"],
  ["salts", "无机盐包", "common", "salt"],
  ["oxygen", "含氧有机物精选包", "fine", "oxygen"],
  ["nitrogen", "含氮有机物精选包", "fine", "nitrogen"],
  ["gold", "炼金包", "fine", "gold"],
  ["elements", "单质珍藏包", "rare", "element"],
  ["inorganic", "无机物珍藏包", "rare", "inorganic"],
  ["atlas", "全图鉴典藏包", "deluxe", null],
  ["radiant", "辉光包", "radiant", null],
  ["stellar", "星辉包", "stellar", null],
].map(([packId, name, quality, tag, supply]) => [
  packId, {
    packId, name, quality, tag, supply: supply ?? "升级、十包补给", weights: packQualities[quality].weights,
    theme: ({ ester: "酯类", salt: "无机盐", oxygen: "含氧有机物", nitrogen: "含氮有机物",
      gold: "金主线", element: "单质", inorganic: "无机化合物" })[tag] ?? "全部物质",
  },
]));

export const rewardEvery = 10;
export const esterMilestones = [3, 6, 10];
export const esterTemplate = "沿着酯基看，酸侧有 {acid} 个碳，醇侧有 {alcohol} 个。";

// ID, rarity, carbon atoms on the acid and alcohol sides.
export const esters = [
  [101, "N", 2, 1],
  [102, "N", 2, 2],
  [103, "N", 3, 1],
  [104, "R", 4, 1],
  [105, "R", 3, 2],
  [106, "R", 2, 3],
];

export const featured = [
  {
    id: 201, rarity: "SR", name: "水", formula: "H2O",
    description: "冰、露珠和水蒸气，分别是水的固态、液态和气态。",
    atoms: [["H", -41, 21], ["O", 0, -11], ["H", 41, 21]],
    bonds: [[0, 1, 1], [1, 2, 1]],
  },
  {
    id: 202, rarity: "SSR", name: "二氧化碳", formula: "CO2",
    description: "它会吸收地表放出的部分红外辐射，是一种温室气体。",
    atoms: [["O", -55, 0], ["C", 0, 0], ["O", 55, 0]],
    bonds: [[0, 1, 2], [1, 2, 2]],
  },
  {
    id: 203, rarity: "UR", name: "臭氧", formula: "O3",
    description: "平流层里的臭氧吸收太阳紫外线，保护地表的生物。",
    atoms: [["O", -49, 20], ["O", 0, -10], ["O", 49, 20]],
    bonds: [[0, 1, 1.5], [1, 2, 1.5]],
  },
];
