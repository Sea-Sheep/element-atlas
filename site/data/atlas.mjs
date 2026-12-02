export const rarities = ["N", "R", "SR", "SSR", "UR"];

export const packs = {
  basic: { name: "基础包", weights: [56, 28, 10, 5, 1] },
  family: { name: "家族包", family: "ester", weights: [56, 28, 10, 5, 1] },
};

export const rewardEvery = 10;
export const esterMilestones = [3, 6, 10];
export const esterTemplate = "沿着酯基看，酸侧有 {acid} 个碳，醇侧有 {alcohol} 个。";
export const elementNames = { C: "碳", H: "氢", O: "氧" };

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
