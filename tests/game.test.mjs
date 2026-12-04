import assert from "node:assert/strict";
import { test } from "node:test";
import { esters, packs, rarities } from "../site/data/atlas.mjs";
import { goldCardId, goldReactionId, labCards, reactions, reactionTypes } from "../site/data/lab.mjs";
import { byId, cards, categories, drawCard, esterGoals, makeEster, newCardChance, pools, rarityChance } from "../site/src/catalog.mjs";
import { expansionRows } from "../site/data/expansion.mjs";
import { diagramData, structureLabel } from "../site/src/diagrams.mjs";
import { createStore, freshSave, preparePack, revealPack, runExperiment, saveKey } from "../site/src/game.mjs";
import { availableReactions, equation, reactionsById, requiredCards } from "../site/src/lab.mjs";
import { creditExperience, drawRewardPack, levelOdds, rewardPackChance, rewardPacks } from "../site/src/progression.mjs";

function randomValues(...values) {
  return () => {
    assert.ok(values.length, "unexpected random draw");
    return values.shift();
  };
}

function memoryStorage() {
  let raw = null;
  return {
    writes: 0,
    getItem(key) { assert.equal(key, saveKey); return raw; },
    setItem(key, value) { assert.equal(key, saveKey); raw = value; this.writes++; },
  };
}

test("catalog IDs, ester template, structural identities and active weights are valid", () => {
  assert.equal(new Set(cards.map(({ id }) => id)).size, cards.length);
  assert.ok(cards.every(({ id, name, description, formula, rarity }) =>
    Number.isSafeInteger(id) && id > 0 && name && description && formula && rarities.includes(rarity)));
  const generated = esters.map(makeEster);
  assert.equal(new Set(generated.map(({ structure }) => structure)).size, generated.length);
  assert.ok(generated.every(({ acid, alcohol, description }) => description.includes(`酸侧有 ${acid} 个碳，醇侧有 ${alcohol} 个`)));
  const [butyrate, propionate] = [104, 105].map(id => generated.find(card => card.id === id));
  assert.equal(butyrate.formula, "C5H10O2");
  assert.equal(propionate.formula, butyrate.formula);
  assert.notEqual(butyrate.structure, propionate.structure);
  assert.notEqual(cards.find(card => card.id === 201).description, cards.find(card => card.id === 202).description);
  for (const pack of Object.values(packs)) {
    assert.equal(pack.weights.length, rarities.length);
    assert.ok(pack.weights.every(weight => Number.isFinite(weight) && weight >= 0));
  }
  assert.deepEqual(pools.basic.map(({ rarity }) => rarity), rarities);
  assert.deepEqual(pools.esters.map(({ cards }) => cards.length), [14, 11, 5, 1]);
  assert.deepEqual(pools.salts.map(({ cards }) => cards.length), [25, 23, 8, 3]);
  assert.ok(pools.esters.every(tier => tier.cards.every(card => card.tags.includes("ester"))));
  assert.deepEqual(rarities.map(rarity => rarityChance("basic", rarity)), [.56, .28, .1, .05, .01]);
  assert.deepEqual(rarities.map(rarity => rarityChance("esters", rarity)), [56 / 99, 28 / 99, 10 / 99, 5 / 99, 0]);
  assert.deepEqual(pools.radiant.map(({ rarity }) => rarity), ["SR", "SSR", "UR"]);
  assert.deepEqual(pools.stellar.map(({ rarity }) => rarity), ["SSR", "UR"]);
});

test("the release catalog contains at least 1,000 unique, illustrated and obtainable substances", t => {
  assert.ok(cards.length >= 1000);
  for (const field of ["id", "cas", "identity", "name"]) {
    assert.equal(new Set(cards.map(card => card[field])).size, cards.length, field);
  }
  assert.ok([...esters.map(([id]) => id), 201, 202, 203, ...labCards.map(card => card.id)].every(id => byId.has(id)));
  assert.ok(Object.values(rewardPacks).every(candidates => candidates.length > 0));
  for (const [kind, pack] of Object.entries(packs)) {
    assert.ok(pools[kind].length > 0, kind);
    assert.ok(Math.abs(rarities.reduce((sum, rarity) => sum + rarityChance(kind, rarity), 0) - 1) < 1e-12);
    if (pack.quality !== "common") assert.ok(rarityChance(kind, "SSR") > 0 && rarityChance(kind, "UR") > 0, kind);
  }
  const reachable = new Set(pools.basic.flatMap(tier => tier.cards.map(card => card.id)));
  const unavailable = cards.filter(card => !reachable.has(card.id)).map(card => card.id);
  const totals = Object.fromEntries(Object.keys(categories).map(key => [key, cards.filter(card => card.category === key).length]));
  const inventoryIds = new Set(expansionRows.map(([chebi]) => 100000 + chebi));
  assert.equal(Object.values(totals).reduce((sum, count) => sum + count, 0), cards.length);
  for (const card of cards) {
    const label = `${card.id} ${card.name}`;
    const [, cas, check] = /^(\d{2,7}-\d{2})-(\d)$/.exec(card.cas) ?? [];
    assert.ok(cas, label);
    assert.equal([...cas.replace("-", "")].reverse().reduce((sum, digit, index) =>
      sum + Number(digit) * (index + 1), 0) % 10, Number(check), label);
    assert.match(card.source.url, /^https:\/\//);
    if (inventoryIds.has(card.id)) assert.match(card.nameSource.name, /第 \d+ 页 · 序号 \d+/);
    const { atoms, bonds } = diagramData(card);
    assert.ok(atoms?.length && (atoms.some(([symbol]) => symbol) || bonds?.length), label);
    assert.ok(atoms.every(([symbol, x, y]) => typeof symbol === "string" && Number.isFinite(x) && Number.isFinite(y)), label);
    assert.ok(bonds?.every(([a, b, order]) => atoms[a] && atoms[b] &&
      (atoms[a][1] !== atoms[b][1] || atoms[a][2] !== atoms[b][2]) &&
      [1, 1.5, 2, 3, "wedge", "dash", "cell"].includes(order)), label);
    assert.doesNotMatch(structureLabel(card), /undefined/);
  }
  t.diagnostic(JSON.stringify({ unique: cards.length, categories: totals, illustrated: cards.length, unavailable }));
  assert.deepEqual(unavailable, []);
});

test("each weight boundary and each index within a tier are deterministic", () => {
  for (const [kind, pool] of Object.entries(pools)) {
    let lower = 0;
    const total = pool.reduce((sum, tier) => sum + tier.weight, 0);
    for (const tier of pool) {
      const upper = lower + tier.weight;
      assert.equal(drawCard(kind, randomValues(lower / total, 0)), tier.cards[0]);
      assert.equal(drawCard(kind, randomValues((upper - 0.000001) / total, 0.99999)), tier.cards.at(-1));
      tier.cards.forEach((card, index) => {
        assert.equal(drawCard(kind, randomValues((lower + tier.weight / 2) / total, (index + 0.5) / tier.cards.length)), card);
      });
      lower = upper;
    }
  }
});

test("ownership weights split an ester tier 4:2:1 without changing rarity odds", () => {
  const extra = pools.esters[0].cards.slice(3);
  const collection = Object.fromEntries(extra.map(card => [card.id, 3]));
  Object.assign(collection, { 102: 1, 103: 3 });
  const total = 7 + extra.length;
  for (const [roll, id] of [[0, 101], [4 / total - .000001, 101], [4 / total + .000001, 102],
    [6 / total - .000001, 102], [6 / total + .000001, 103]]) {
    assert.equal(drawCard("esters", randomValues(0, roll), collection).id, id);
  }
  assert.ok(Math.abs(newCardChance("esters", collection) - (56 / 99 * 4 / total + 43 / 99)) < 1e-12);
  const complete = Object.fromEntries(pools.esters.flatMap(tier => tier.cards.map(card => [card.id, 1])));
  assert.equal(newCardChance("esters", complete), 0);
});

test("level rewards roll per reached level, excluding the free pack", () => {
  assert.deepEqual(levelOdds(1), { common: 69.25, fine: 24, rare: 5, deluxe: 1, radiant: .6, stellar: .15 });
  assert.deepEqual(levelOdds(2), levelOdds(1));
  for (const level of [1, 2, 22, 62, 10000]) {
    const chances = Object.keys(packs).map(id => rewardPackChance(level, id));
    assert.ok(Math.abs(chances.reduce((sum, chance) => sum + chance, 0) - 1) < 1e-12);
    assert.equal(rewardPackChance(level, "basic"), 0);
    assert.ok(rewardPackChance(level, "stellar") < rewardPackChance(level, "radiant"));
    for (const id of ["salts", "gold", "atlas", "elements"]) {
      assert.ok(rewardPackChance(level, "radiant") < rewardPackChance(level, id));
    }
  }
  assert.equal(drawRewardPack(1, {}, randomValues(.995, 0)), "radiant");
  assert.equal(drawRewardPack(1, {}, randomValues(.999, 0)), "stellar");
  assert.deepEqual(creditExperience(95, 105, { esters: 1 }, randomValues(.69, 0, .69, .99)), {
    experience: 200, gained: 105, stock: { esters: 2, gold: 1 }, rewards: { esters: 1, gold: 1 },
  });
  const prepared = { ...freshSave(), experience: 95, pending: { kind: "basic", id: 105 } };
  const result = revealPack(prepared, randomValues(0, .99));
  assert.equal(result.experience, 103);
  assert.deepEqual(result.last.rewards, { salts: 1 });
});

test("v1 stock, history and pending reward migrate once and a failed write preserves the original save", () => {
  const storage = memoryStorage();
  const old = JSON.stringify({
    version: 1, collection: { 101: 20 }, pending: { kind: "family", id: 105 },
    basicOpened: 23, familyStock: 2, awards: { first: 101 }, last: { kind: "family", id: 101 },
    firstSources: { 101: "family" }, completedReactions: { 1: true },
  });
  storage.setItem(saveKey, old);
  const write = storage.setItem;
  const store = createStore(storage, randomValues(0, 0, 0, 0));
  storage.setItem = () => { throw new Error("quota exceeded"); };
  assert.throws(() => store.load(), /quota exceeded/);
  assert.equal(storage.getItem(saveKey), old);
  storage.setItem = write;
  const migrated = store.load();
  assert.equal(storage.writes, 2);
  assert.deepEqual(migrated, {
    ...freshSave(), collection: { 101: 20 }, pending: { kind: "esters", id: 105 },
    basicOpened: 23, stock: { esters: 3 }, experience: 100, awards: { first: 101 },
    last: { kind: "esters", id: 101 }, firstSources: { 101: "esters" }, completedReactions: { 1: true },
  });
  assert.deepEqual(store.load(), migrated);
  assert.equal(storage.writes, 2);
  const revealed = store.reveal(migrated).state;
  assert.equal(revealed.experience, 108);
  assert.deepEqual(revealed.stock, { esters: 2 });
  assert.equal(revealed.firstSources[105], "esters");
});

test("pending and revealed saves each write once and stale actions cannot duplicate a draw", () => {
  const storage = memoryStorage();
  let store = createStore(storage, randomValues(0, 0));
  const empty = store.load();
  const pending = store.prepare(empty, "basic").state;
  assert.deepEqual(pending.pending, { kind: "basic", id: 101 });
  assert.equal(storage.writes, 1);
  assert.deepEqual(pending.collection, {});
  assert.equal(pending.basicOpened, 0);

  store = createStore(storage, randomValues());
  assert.deepEqual(store.load(), pending);
  assert.equal(store.prepare(empty, "basic").applied, false);
  const revealed = store.reveal(pending).state;
  assert.equal(revealed.pending, null);
  assert.deepEqual(revealed.collection, { 101: 1 });
  assert.equal(revealed.basicOpened, 1);
  assert.deepEqual(store.reveal(pending), { state: revealed, applied: false });
  assert.deepEqual(store.reveal(revealed), { state: revealed, applied: false });
  assert.deepEqual(createStore(storage).load(), revealed);
  assert.equal(storage.writes, 2);
});

test("100 duplicate basic packs earn 10 progress packs and reward depletion returns to basic", () => {
  let state = freshSave();
  const saltsReward = () => rewardDraw++ % 2 ? .75 : 0;
  let rewardDraw = 0;
  for (let i = 1; i <= 100; i++) {
    const reward = i % 20 === 0 ? randomValues(.8, 0, 0, .75) : saltsReward;
    state = revealPack(preparePack(state, "basic", randomValues(0, 0)), reward);
    assert.equal(state.basicOpened, i);
    assert.equal(state.stock.salts ?? 0, Math.floor(i / 10));
  }
  assert.deepEqual(state.collection, { 101: 100 });
  for (let i = 10; i > 0; i--) {
    state = revealPack(preparePack(state, "salts", randomValues(0, 0)), randomValues(.8, 0));
    assert.equal(state.stock.salts ?? 0, i - 1);
  }
  assert.deepEqual(state.collection, { 101: 100, 302: 10 });
  assert.equal(state.basicOpened, 100);
  assert.equal(preparePack(state, "salts", randomValues()), state);
  state = revealPack(preparePack(state, "basic", randomValues(0, 0)));
  assert.equal(state.basicOpened, 101);
});

test("a single reveal can award isomers, ester milestone and basic progress independently", () => {
  const storage = memoryStorage();
  const pending = { ...freshSave(), collection: { 101: 8, 104: 1 }, basicOpened: 9, experience: 195,
    awards: { first: 101 }, pending: { kind: "basic", id: 105 } };
  storage.setItem(saveKey, JSON.stringify(pending));
  const store = createStore(storage, randomValues(0, 0, .68, .99));
  const writes = storage.writes;
  const result = store.reveal(store.load()).state;
  assert.equal(storage.writes, writes + 1);
  assert.deepEqual(result.collection, { 101: 8, 104: 1, 105: 1 });
  assert.deepEqual(result.awards, { first: 101, isomer: [104, 105], "ester-3": true });
  assert.deepEqual(result.last.earned, ["isomer", "ester-3"]);
  assert.equal(result.last.progressReward, "gold");
  assert.deepEqual(result.last.rewards, { esters: 1 });
  assert.equal(result.stock.gold, 1);
  assert.equal(result.last.achievementRewards, 1);
  assert.equal(result.stock.esters, 2);
  assert.deepEqual(store.load(), result);
  assert.equal(store.reveal(pending).applied, false);
});

test("new esters count towards the ten-card achievement and old alchemy inventory still opens", () => {
  assert.deepEqual(esterGoals, [3, 6, 10]);
  const ids = [101, 102, 103, 104, 105, 106, 103245, 104893, 117915];
  const state = { ...freshSave(), stock: { gold: 1 }, awards: { "ester-3": true, "ester-6": true },
    collection: Object.fromEntries(ids.map(id => [id, 1])), pending: { kind: "basic", id: 131832 } };
  const discovered = revealPack(state, randomValues());
  assert.equal(discovered.awards["ester-10"], true);
  assert.equal(discovered.stock.esters, 1);
  const last = revealPack(preparePack(discovered, "gold", randomValues(0, 0)), randomValues());
  assert.equal(last.stock.gold, undefined);
  assert.equal(last.last.kind, "gold");
  assert.equal(packs.gold.name, "炼金包");
});

test("failed settlement leaves the original pending save available to retry", () => {
  const storage = memoryStorage();
  const store = createStore(storage, randomValues(0, 0));
  const pending = store.prepare(store.load(), "basic").state;
  const write = storage.setItem;
  storage.setItem = () => { throw new Error("quota exceeded"); };
  assert.throws(() => store.reveal(pending), /quota exceeded/);
  assert.deepEqual(store.load(), pending);
  storage.setItem = write;
  assert.deepEqual(store.reveal(pending).state.collection, { 101: 1 });
});

function atomCounts(formula) {
  const tokens = formula.match(/[A-Z][a-z]?|\d+|[()[\]]/g);
  const stack = [[]];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (token === "(" || token === "[") {
      stack.push([]);
      continue;
    }
    const atoms = token === ")" || token === "]" ? stack.pop() : [[token, 1]];
    const multiplier = Number(tokens[index + 1]) || 1;
    if (/^\d+$/.test(tokens[index + 1])) index++;
    for (const [atom, count] of atoms) stack.at(-1).push([atom, count * multiplier]);
  }
  return stack[0];
}

function reactionAtoms(terms) {
  const totals = {};
  for (const [id, coefficient] of terms) {
    for (const [atom, count] of atomCounts(byId.get(id).formula)) {
      totals[atom] = (totals[atom] ?? 0) + coefficient * count;
    }
  }
  return totals;
}

test("all 18 equations conserve atoms and every new discovery is in the basic pool", () => {
  assert.equal(reactionsById.size, 18);
  assert.deepEqual(new Set(reactions.map(({ type }) => type)), new Set(Object.keys(reactionTypes)));
  assert.ok(labCards.every(card => pools.basic.some(tier => tier.cards.some(item => item.id === card.id))));
  for (const reaction of reactions) {
    const required = requiredCards(reaction);
    assert.equal(new Set(required).size, required.length);
    assert.ok(required.every(id => byId.has(id)));
    assert.deepEqual(reactionAtoms(reaction.reactants), reactionAtoms(reaction.products), reaction.name);
  }
});

test("equations reveal individual product terms without disclosing coefficients or precipitates early", () => {
  const water = reactionsById.get(1);
  assert.equal(equation(water, { 201: 1 }), "2H₂O → ? + ?");
  assert.equal(equation(water, { 201: 1, 310: 1 }), "2H₂O → ? + O₂");
  assert.equal(equation(water, { 201: 1, 309: 1, 310: 1 }), "2H₂O → 2H₂ + O₂");
  const gold = reactionsById.get(goldReactionId);
  assert.equal(equation(gold, {}), "2Na[AuCl₄] + 3H₂C₂O₄ → ? + ? + ? + ?");
  assert.ok(equation(gold, { [goldCardId]: 1 }).endsWith("2Au↓ + ? + ? + ?"));
});

test("the original starting materials suffice to complete all 18 experiments without consumption", () => {
  const starters = [201, 301, 302, 303, 304, 305, 306, 307, 308];
  let state = { ...freshSave(), collection: Object.fromEntries(starters.map(id => [id, 1])) };
  for (const reaction of reactions) {
    assert.ok(availableReactions(state.collection).includes(reaction), reaction.name);
    assert.equal(runExperiment(state, reaction.id, []), state);
    state = runExperiment(state, reaction.id, requiredCards(reaction));
    assert.equal(state.completedReactions[reaction.id], true);
    assert.ok(reaction.products.every(([id]) => state.collection[id]));
  }
  assert.equal(state.firstSources[goldCardId], goldReactionId);
  assert.equal(state.collection[goldCardId], 1);
  assert.equal(state.awards["rare-UR"], goldCardId);
  assert.ok(starters.every(id => state.collection[id] === 1));
  assert.equal(state.basicOpened, 0);
  assert.ok(state.experience > 0);
});

test("legacy collections unlock reactions and experiment writes are atomic alongside pending packs", () => {
  const storage = memoryStorage();
  const { firstSources, completedReactions, experience, stock, ...legacy } = freshSave();
  legacy.version = 1;
  legacy.familyStock = 0;
  legacy.collection = { 201: 1, 303: 2, 309: 1, 310: 4 };
  legacy.pending = { id: 307, kind: "basic" };
  storage.setItem(saveKey, JSON.stringify(legacy));
  const store = createStore(storage);
  const oldSave = store.load();
  assert.deepEqual(availableReactions(oldSave.collection).map(item => item.id), [1]);
  assert.equal(store.experiment(oldSave, 2, [303, 309, 307]).applied, false);

  const withIron = store.reveal(oldSave).state;
  assert.deepEqual(availableReactions(withIron.collection, 307).map(item => item.id), [2]);
  assert.equal(withIron.firstSources[307], "basic");
  assert.equal(store.experiment(withIron, 2, [303, 309]).applied, false);
  assert.equal(store.experiment(withIron, 2, [303, 309, 309]).applied, false);
  const pending = store.prepare(withIron, "basic").state;
  const write = storage.setItem;
  storage.setItem = () => { throw new Error("quota exceeded"); };
  assert.throws(() => store.experiment(pending, 2, [303, 309, 307]), /quota exceeded/);
  assert.deepEqual(store.load(), pending);
  storage.setItem = write;
  const firstRun = store.experiment(pending, 2, [303, 309, 307]).state;
  assert.equal(firstRun.firstSources[311], 2);
  assert.deepEqual(firstRun.pending, pending.pending);
  assert.equal(store.experiment(pending, 2, [303, 309, 307]).applied, false);
  assert.deepEqual(store.experiment(firstRun, 2, [303, 309, 307]).state, firstRun);
});

test("drawing gold does not finish the main quest and its first source stays the pack", () => {
  const state = { ...freshSave(), collection: { 326: 1, 328: 1 } };
  const packed = revealPack({ ...state, pending: { id: goldCardId, kind: "basic" } });
  assert.equal(packed.completedReactions[goldReactionId], undefined);
  const made = runExperiment(packed, goldReactionId, [326, 328]);
  assert.equal(made.completedReactions[goldReactionId], true);
  assert.equal(made.firstSources[goldCardId], "basic");
  assert.equal(made.collection[goldCardId], 1);
  assert.equal(made.collection[330], 1);
});

test("the gold experiment grants experience once for each newly obtained product and can gain multiple levels", () => {
  const start = { ...freshSave(), experience: 98, collection: { 326: 1, 328: 1 } };
  const result = runExperiment(start, goldReactionId, [326, 328], randomValues(0, 0, .99, 0));
  assert.equal(result.experience, 201);
  assert.deepEqual(result.stock, { esters: 1, atlas: 1 });
  assert.deepEqual(runExperiment(result, goldReactionId, [326, 328], randomValues()), result);
});
