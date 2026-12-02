import { packs, rarities, rewardEvery } from "../data/atlas.mjs";
import { byId, drawCard, esterGoals } from "./catalog.mjs";

export const saveKey = "element-atlas.packs.v1";
const highRarities = rarities.slice(2);

export function freshSave() {
  return { version: 1, collection: {}, pending: null, basicOpened: 0, familyStock: 0, awards: {}, last: null };
}

export function readSave(raw) {
  if (raw === null) return freshSave();
  const state = JSON.parse(raw);
  if (state?.version !== 1) throw new Error("Unsupported save version");
  for (const field of ["basicOpened", "familyStock"]) {
    if (!Number.isSafeInteger(state[field]) || state[field] < 0) throw new Error("Invalid pack count");
  }
  for (const field of ["collection", "awards"]) {
    if (!state[field] || typeof state[field] !== "object" || Array.isArray(state[field])) {
      throw new Error("Invalid save records");
    }
  }
  if (Object.values(state.collection).some(count => !Number.isSafeInteger(count) || count < 1)) {
    throw new Error("Invalid collection count");
  }
  if (state.pending !== null && (!Object.hasOwn(packs, state.pending?.kind) ||
      !byId.has(state.pending?.id) || (state.pending.kind === "family" && !state.familyStock))) {
    throw new Error("Invalid pending card");
  }
  return state;
}

export function canOpen(state, kind) {
  return kind === "basic" || (kind === "family" && state.familyStock > 0);
}

export function preparePack(state, kind, random) {
  if (state.pending || !canOpen(state, kind)) return state;
  return { ...state, pending: { kind, id: drawCard(kind, random).id } };
}

export function ownedCards(collection) {
  return Object.keys(collection).map(id => byId.get(Number(id))).filter(Boolean);
}

export function findIsomer(owned, card) {
  return card.structure && owned.find(other => other.id !== card.id && other.structure &&
    other.formula === card.formula && other.structure !== card.structure);
}

export function revealPack(state) {
  if (!state.pending) return state;
  const { id, kind } = state.pending;
  const card = byId.get(id);
  const first = !state.collection[id];
  const collection = { ...state.collection, [id]: (state.collection[id] ?? 0) + 1 };
  const awards = { ...state.awards };
  const earned = [];
  const basicOpened = state.basicOpened + Number(kind === "basic");
  const progressReward = kind === "basic" && basicOpened % rewardEvery === 0 ? 1 : 0;
  let achievementRewards = 0;

  function award(key, value, reward = 0) {
    if (Object.hasOwn(awards, key)) return;
    awards[key] = value;
    earned.push(key);
    achievementRewards += reward;
  }

  if (first) {
    const owned = ownedCards(collection);
    award("first", id);
    const isomer = findIsomer(owned, card);
    if (isomer) award("isomer", [isomer.id, id]);
    const esterCount = owned.filter(card => card.family === "ester").length;
    for (const goal of esterGoals) {
      if (esterCount >= goal) award(`ester-${goal}`, true, 1);
    }
    if (highRarities.includes(card.rarity)) award(`rare-${card.rarity}`, id);
  }

  return {
    ...state, collection, awards, basicOpened, pending: null,
    familyStock: state.familyStock - Number(kind === "family") + progressReward + achievementRewards,
    last: { id, kind, first, earned, progressReward, achievementRewards },
  };
}

export function createStore(storage, random = Math.random) {
  const load = () => readSave(storage.getItem(saveKey));

  function update(expected, change) {
    const current = load();
    if (JSON.stringify(current) !== JSON.stringify(expected)) return { state: current, applied: false };
    const state = change(current);
    if (state === current) return { state, applied: false };
    storage.setItem(saveKey, JSON.stringify(state));
    return { state, applied: true };
  }

  return {
    load,
    prepare: (expected, kind) => update(expected, state => preparePack(state, kind, random)),
    reveal: expected => update(expected, revealPack),
  };
}
