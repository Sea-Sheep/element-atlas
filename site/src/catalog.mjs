import { esters, esterTemplate, esterMilestones, featured, packs, rarities } from "../data/atlas.mjs";
import { labCards } from "../data/lab.mjs";
import { expansionRows } from "../data/expansion.mjs";
import { legacyStructures, solidElements } from "../data/structures.mjs";

const acidNames = ["甲", "乙", "丙", "丁"];
const alcoholNames = ["甲", "乙", "正丙"];
const legacyCas = Object.fromEntries([
  [101, "79-20-9 141-78-6 554-12-1 623-42-7 105-37-3 109-60-4"],
  [201, "7732-18-5 124-38-9 10028-15-6"],
  [301, `13453-07-1 7647-14-5 7727-37-9 471-34-1 7782-42-5 10544-50-0 7439-89-6 1314-62-1 1333-74-0 7782-44-7
    7664-41-7 1305-78-8 1305-62-0 1066-33-7 144-55-8 12125-02-9 497-19-8 1310-73-2 630-08-0 141-53-7
    62-76-0 563-72-4 7446-09-5 7446-11-9 7664-93-9 144-62-7 7778-18-9 15189-51-2 7440-57-5 7647-01-0`],
].flatMap(([first, numbers]) => numbers.split(/\s+/).map((cas, index) => [first + index, cas])));

export const categories = {
  element: "单质", inorganic: "无机化合物", hydrocarbon: "烃及其卤代物",
  oxygen: "含氧有机物", nitrogen: "含氮有机物", other: "其他有机物",
};

const elementIds = new Set([203, 303, 305, 306, 307, 309, 310, 329]);
const saltIds = new Set([302, 304, 314, 315, 316, 317, 327, 328]);
const oxygenIds = new Set([320, 321, 322, 326]);
const goldIds = new Set([201, 202, 301, 302, 303, 304, 305, 306, 307, 308, 318, 326, 328, 329]);
const legacyAliases = { 301: ["三氯化金"], 302: ["岩盐"], 306: ["八硫"], 312: ["生石灰"],
  313: ["熟石灰"], 315: ["小苏打"], 317: ["纯碱"], 318: ["烧碱"], 326: ["乙二酸"] };
const inventoryUrl = "https://www.mee.gov.cn/gkml/hbb/bgg/201301/t20130131_245810.htm";

// Verified carboxylic esters, including lactones, and salts from the existing catalog.
const esterChebi = new Set([3245, 4893, 17915, 31328, 31571, 31725, 31726, 34288, 34840, 42639,
  46916, 48569, 50569, 51928, 52342, 73689, 77699, 83221, 87303, 88514, 88764, 89828, 131412]);
const saltChebi = new Set([30808, 30812, 34887, 49464, 49553, 53472, 63041, 231515]);
const nonSaltChebi = new Set([38902, 81908, 88321]); // Fluoroboric acid and two oxides.

const newThemeRows = [
  [86903, "121-98-2", "DDIZAANNODHTRB-UHFFFAOYSA-N", "对甲氧基苯甲酸甲酯", ["methyl p-anisate"],
    "C9H10O3", "oxygen", ["ester"], "SR", null, null, false,
    [["C",-25,14],["C",0,0],["C",25,14],["C",25,43],["C",0,57],["C",-25,43],
      ["O",0,80],["CH₃",22,93],["C",0,-26],["O",-22,-39],["O",22,-39],["CH₃",44,-26]],
    [[0,1,1.5],[1,2,1.5],[2,3,1.5],[3,4,1.5],[4,5,1.5],[5,0,1.5],
      [4,6,1],[6,7,1],[1,8,1],[8,9,2],[8,10,1],[10,11,1]]],
  [31832, "119-36-8", "OSWPMRLSEDHDFF-UHFFFAOYSA-N", "水杨酸甲酯", ["邻羟基苯甲酸甲酯", "methyl salicylate"],
    "C8H8O3", "oxygen", ["ester"], "R", null, null, false,
    [["C",-25,14],["C",0,0],["C",25,14],["C",25,43],["C",0,57],["C",-25,43],
      ["OH",48,1],["C",0,-26],["O",-22,-39],["O",22,-39],["CH₃",44,-52]],
    [[0,1,1.5],[1,2,1.5],[2,3,1.5],[3,4,1.5],[4,5,1.5],[5,0,1.5],
      [2,6,1],[1,7,1],[7,8,2],[7,9,1],[9,10,1]]],
  [32599, "7487-88-9", "CSNNHWWHGAXBCP-UHFFFAOYSA-L", "硫酸镁", ["无水硫酸镁", "magnesium sulfate"],
    "MgSO4", "inorganic", ["salt"], "R", null, null, true,
    [["S",0,0],["O",-25,-14],["O",25,14],["O⁻",-25,14],["O⁻",25,-14],["Mg²⁺",65,0]],
    [[0,1,2],[0,2,2],[0,3,1],[0,4,1]]],
  [34683, "7558-79-4", "BNIILDVGGAEEIG-UHFFFAOYSA-L", "磷酸氢二钠", ["disodium hydrogenphosphate"],
    "Na2HPO4", "inorganic", ["salt"], "R", null, null, true,
    [["P",0,0],["O",-25,-14],["OH",25,14],["O⁻",-25,14],["O⁻",25,-14],["Na⁺",-61,0],["Na⁺",61,0]],
    [[0,1,2],[0,2,1],[0,3,1],[0,4,1]]],
];

function legacyCard(card) {
  const { id } = card;
  const cas = legacyCas[id];
  const info = legacyStructures[id] ?? {};
  const category = card.category ?? (elementIds.has(id) ? "element" : oxygenIds.has(id) ? "oxygen" : "inorganic");
  const tags = new Set([category, ...card.tags ?? []]);
  if (saltIds.has(id)) tags.add("salt");
  if (goldIds.has(id)) tags.add("gold");
  const source = info.source ?? (id < 301 ? {
    name: "NIST Chemistry WebBook", url: `https://webbook.nist.gov/cgi/cbook.cgi?ID=${cas}`,
  } : { name: "PubChem 物质记录", url: `https://pubchem.ncbi.nlm.nih.gov/#query=${cas}` });
  return {
    ...card, ...info, source, cas, category, tags: [...tags], identity: `CAS:${cas}`,
    aliases: legacyAliases[id] ?? [],
    atoms: info.ions ? [...card.atoms, ...info.ions] : info.atoms ?? card.atoms,
    bonds: info.bonds ?? card.bonds,
  };
}

function expansionCard([chebi, cas, identity, name, aliases, formula, category, tags, rarity, page, serial, ions, atoms, bonds]) {
  const themes = new Set([category, ...tags]);
  if (esterChebi.has(chebi)) themes.add("ester");
  if (saltChebi.has(chebi)) themes.add("salt");
  if (nonSaltChebi.has(chebi)) themes.delete("salt");
  const symbols = [...new Set(formula.match(/[A-Z][a-z]?/g))].join("、");
  const type = ions ? "局部离子组成" : category === "inorganic" ? "原子与化学键" : "原子与键线骨架";
  const features = new Set(bonds.map(([, , order]) => ({ 1.5: "芳香键或离域键", 2: "双键", 3: "三键",
    wedge: "立体楔键", dash: "立体楔键" })[order]).filter(Boolean));
  return {
    id: 100000 + chebi, cas, identity: identity.split("-")[0], structure: identity, name, aliases, formula, category,
    tags: [...themes], rarity, atoms, bonds, label: `${type}，含 ${symbols}${features.size ? `，含${[...features].join("、")}` : ""}`,
    description: `${categories[category]}。图示为${type}。`,
    source: { name: `ChEBI:${chebi}`, url: `https://www.ebi.ac.uk/chebi/searchId.do?chebiId=CHEBI:${chebi}` },
    nameSource: page ? { name: `中国现有化学物质名录 · 第 ${page} 页 · 序号 ${serial}`, url: inventoryUrl } : undefined,
  };
}

export function makeEster([id, rarity, acid, alcohol]) {
  if (!acidNames[acid - 1] || !alcoholNames[alcohol - 1]) {
    throw new RangeError(`Invalid ester parameters for ${id}`);
  }
  const carbons = acid + alcohol;
  return {
    id, rarity, acid, alcohol, family: "ester", tags: ["ester", "oxygen"], category: "oxygen",
    name: `${acidNames[acid - 1]}酸${alcoholNames[alcohol - 1]}酯`,
    formula: `C${carbons}H${2 * carbons}O2`,
    structure: `ester:${acid}:${alcohol}`,
    description: esterTemplate.replace("{acid}", acid).replace("{alcohol}", alcohol),
  };
}

export const cards = [...esters.map(makeEster), ...featured, ...labCards].map(legacyCard)
  .concat(solidElements, expansionRows.map(expansionCard), newThemeRows.map(expansionCard));
export const byId = new Map(cards.map(card => [card.id, card]));
export const esterGoals = esterMilestones.filter(goal => goal <= cards.filter(card => card.tags.includes("ester")).length);

export const pools = Object.fromEntries(Object.entries(packs).map(([kind, pack]) => [kind,
  rarities.map((rarity, index) => ({
    rarity, weight: pack.weights[index],
    cards: cards.filter(card => card.rarity === rarity && (!pack.tag || card.tags?.includes(pack.tag))),
  })).filter(tier => tier.weight > 0 && tier.cards.length),
]));

const poolTotals = Object.fromEntries(Object.entries(pools).map(([kind, pool]) =>
  [kind, pool.reduce((sum, tier) => sum + tier.weight, 0)]));

export function rarityChance(kind, rarity) {
  const tier = pools[kind].find(tier => tier.rarity === rarity);
  return tier ? tier.weight / poolTotals[kind] : 0;
}

function ownershipWeight(card, collection) {
  return 1 / (1 + (collection[card.id] ?? 0));
}

export function weightedChoice(items, weight, random) {
  let roll = random() * items.reduce((total, item) => total + weight(item), 0);
  for (const item of items) {
    roll -= weight(item);
    if (roll < 0) return item;
  }
  return items.at(-1);
}

export function newCardChance(kind, collection) {
  return pools[kind].reduce((sum, tier) => {
    const unowned = tier.cards.filter(card => !collection[card.id]).length;
    const total = tier.cards.reduce((weight, card) => weight + ownershipWeight(card, collection), 0);
    return sum + rarityChance(kind, tier.rarity) * unowned / total;
  }, 0);
}

export function drawCard(kind, random = Math.random, collection = {}) {
  const pool = pools[kind];
  const roll = random() * poolTotals[kind];
  let upper = 0;
  const tier = pool.find(tier => {
    upper += tier.weight;
    return roll < upper;
  });
  return weightedChoice(tier.cards, card => ownershipWeight(card, collection), random);
}

export function prettyFormula(formula) {
  return formula.replace(/\d/g, digit => "₀₁₂₃₄₅₆₇₈₉"[digit]);
}
