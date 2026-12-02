import assert from "node:assert/strict";
import { test } from "node:test";
import { esters, packs, rarities } from "../site/data/atlas.mjs";
import { goldCardId, goldReactionId, labCards, reactions, reactionTypes } from "../site/data/lab.mjs";
import { byId, cards, drawCard, makeEster, pools, rarityChance } from "../site/src/catalog.mjs";
import { createStore, freshSave, preparePack, revealPack, runExperiment, saveKey } from "../site/src/game.mjs";
import { availableReactions, equation, reactionsById, requiredCards } from "../site/src/lab.mjs";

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
  assert.deepEqual(pools.family.map(({ rarity }) => rarity), ["N", "R"]);
  assert.ok(pools.family.every(tier => tier.cards.every(card => card.family === "ester")));
  assert.deepEqual(rarities.map(rarity => rarityChance("basic", rarity)), [.56, .28, .1, .05, .01]);
  assert.deepEqual(rarities.map(rarity => rarityChance("family", rarity)), [2 / 3, 1 / 3, 0, 0, 0]);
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
  for (let i = 1; i <= 100; i++) {
    state = revealPack(preparePack(state, "basic", randomValues(0, 0)));
    assert.equal(state.basicOpened, i);
    assert.equal(state.familyStock, Math.floor(i / 10));
  }
  assert.deepEqual(state.collection, { 101: 100 });
  for (let i = 10; i > 0; i--) {
    state = revealPack(preparePack(state, "family", randomValues(0, 0)));
    assert.equal(state.familyStock, i - 1);
  }
  assert.deepEqual(state.collection, { 101: 110 });
  assert.equal(state.basicOpened, 100);
  assert.equal(preparePack(state, "family", randomValues()), state);
  state = revealPack(preparePack(state, "basic", randomValues(0, 0)));
  assert.equal(state.basicOpened, 101);
});

test("a single reveal can award isomers, ester milestone and basic progress independently", () => {
  const storage = memoryStorage();
  let store = createStore(storage, randomValues(0, 0, 0, 0, 0.56, 0, ...Array(12).fill(0)));
  let state = store.load();
  state = store.reveal(store.prepare(state, "basic").state).state;
  state = store.reveal(store.prepare(state, "basic").state).state;
  assert.equal(state.collection[101], 2);
  assert.equal(Object.keys(state.collection).length, 1);
  for (let i = 2; i < 9; i++) state = store.reveal(store.prepare(state, "basic").state).state;
  const rCards = pools.basic.find(tier => tier.rarity === "R").cards;
  const targetIndex = rCards.findIndex(card => card.id === 105);
  store = createStore(storage, randomValues(0.56, (targetIndex + 0.5) / rCards.length));
  const pending = store.prepare(state, "basic").state;
  assert.deepEqual(pending.pending, { kind: "basic", id: 105 });
  assert.equal(pending.familyStock, 0);
  store = createStore(storage, randomValues());
  const writes = storage.writes;
  const result = store.reveal(store.load()).state;
  assert.equal(storage.writes, writes + 1);
  assert.deepEqual(result.collection, { 101: 8, 104: 1, 105: 1 });
  assert.deepEqual(result.awards, { first: 101, isomer: [104, 105], "ester-3": true });
  assert.deepEqual(result.last.earned, ["isomer", "ester-3"]);
  assert.equal(result.last.progressReward, 1);
  assert.equal(result.last.achievementRewards, 1);
  assert.equal(result.familyStock, 2);
  assert.deepEqual(store.load(), result);
  assert.equal(store.reveal(pending).applied, false);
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
  assert.ok(labCards.every(card => pools.basic.some(tier => tier.cards.includes(card))));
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
  assert.equal(state.familyStock, 0);
});

test("legacy collections unlock reactions and experiment writes are atomic alongside pending packs", () => {
  const storage = memoryStorage();
  const { firstSources, completedReactions, ...legacy } = freshSave();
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
