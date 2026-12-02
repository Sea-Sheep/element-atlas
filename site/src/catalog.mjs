import { esters, esterTemplate, esterMilestones, featured, packs, rarities } from "../data/atlas.mjs";
import { labCards } from "../data/lab.mjs";

const acidNames = ["甲", "乙", "丙", "丁"];
const alcoholNames = ["甲", "乙", "正丙"];

export function makeEster([id, rarity, acid, alcohol]) {
  if (!acidNames[acid - 1] || !alcoholNames[alcohol - 1]) {
    throw new RangeError(`Invalid ester parameters for ${id}`);
  }
  const carbons = acid + alcohol;
  return {
    id, rarity, acid, alcohol, family: "ester",
    name: `${acidNames[acid - 1]}酸${alcoholNames[alcohol - 1]}酯`,
    formula: `C${carbons}H${2 * carbons}O2`,
    structure: `ester:${acid}:${alcohol}`,
    description: esterTemplate.replace("{acid}", acid).replace("{alcohol}", alcohol),
  };
}

export const cards = [...esters.map(makeEster), ...featured, ...labCards];
export const byId = new Map(cards.map(card => [card.id, card]));
export const esterGoals = esterMilestones.filter(goal => goal <= esters.length);

export const pools = Object.fromEntries(Object.entries(packs).map(([kind, pack]) => [kind,
  rarities.map((rarity, index) => ({
    rarity, weight: pack.weights[index],
    cards: cards.filter(card => card.rarity === rarity && (!pack.family || card.family === pack.family)),
  })).filter(tier => tier.weight > 0 && tier.cards.length),
]));

const poolTotals = Object.fromEntries(Object.entries(pools).map(([kind, pool]) =>
  [kind, pool.reduce((sum, tier) => sum + tier.weight, 0)]));

export function rarityChance(kind, rarity) {
  const tier = pools[kind].find(tier => tier.rarity === rarity);
  return tier ? tier.weight / poolTotals[kind] : 0;
}

export function drawCard(kind, random = Math.random) {
  const pool = pools[kind];
  const roll = random() * poolTotals[kind];
  let upper = 0;
  const tier = pool.find(tier => {
    upper += tier.weight;
    return roll < upper;
  });
  return tier.cards[Math.floor(random() * tier.cards.length)];
}

export function prettyFormula(formula) {
  return formula.replace(/\d/g, digit => "₀₁₂₃₄₅₆₇₈₉"[digit]);
}
