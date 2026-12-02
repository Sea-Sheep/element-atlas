import assert from "node:assert/strict";
import { test } from "node:test";
import { esters, packs, rarities } from "../site/data/atlas.mjs";
import { cards, drawCard, makeEster, pools } from "../site/src/catalog.mjs";
import { createStore, freshSave, preparePack, revealPack, saveKey } from "../site/src/game.mjs";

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
  store = createStore(storage, randomValues(0.56, 0.34));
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
