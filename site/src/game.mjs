import { esterPackId, freePackId, packs, rarities, rewardEvery } from "../data/atlas.mjs";
import { byId, drawCard, esterGoals } from "./catalog.mjs";
import { reactionsById, requiredCards } from "./lab.mjs";
import { cardExperience, creditExperience, drawRewardPack, levelFor } from "./progression.mjs";

export const saveKey = "element-atlas.packs.v1";
const highRarities = rarities.slice(2);
// Freeze the original card values independently of future rarity changes.
const legacyExperience = Object.fromEntries([
  [5, [101, 102, 103, 302, 303, 304, 305, 306, 307, 309, 310, 312, 313, 315, 316, 317, 327]],
  [8, [104, 105, 106, 301, 308, 311, 314, 318, 319, 320, 323, 330]],
  [15, [201, 321, 322, 324, 325]],
  [30, [202, 326, 328]],
  [60, [203, 329]],
].flatMap(([experience, ids]) => ids.map(id => [id, experience])));

export function freshSave() {
  return {
    version: 2, collection: {}, pending: null, basicOpened: 0, stock: {}, experience: 0, awards: {}, last: null,
    firstSources: {}, completedReactions: {},
  };
}

function migrateLegacy(state, random) {
  const { familyStock, ...legacy } = state;
  if (!validCount(familyStock)) throw new Error("Invalid legacy pack count");
  const packId = kind => kind === "family" ? esterPackId : kind;
  const rename = event => event === null ? null : { ...event, kind: packId(event.kind) };
  const experience = Object.entries(state.collection).reduce((sum, [id, count]) =>
    sum + (legacyExperience[id] ?? 0) * count, 0);
  if (!validCount(experience)) throw new Error("Invalid legacy experience");
  const stock = familyStock ? { [esterPackId]: familyStock } : {};
  const progress = creditExperience(0, experience, stock, random);
  return {
    ...legacy, version: 2, stock: progress.stock, experience,
    pending: rename(state.pending), last: rename(state.last),
    firstSources: Object.fromEntries(Object.entries(state.firstSources).map(([id, source]) => [id, packId(source)])),
  };
}

const validCount = count => Number.isSafeInteger(count) && count >= 0;

export function readSave(raw, random = Math.random) {
  if (raw === null) return freshSave();
  let state = JSON.parse(raw);
  if (![1, 2].includes(state?.version)) throw new Error("Unsupported save version");
  // v1 saves created before the lab have no recorded discovery sources.
  if (!Object.hasOwn(state, "firstSources")) state.firstSources = {};
  if (!Object.hasOwn(state, "completedReactions")) state.completedReactions = {};
  if (!validCount(state.basicOpened)) throw new Error("Invalid pack count");
  for (const field of ["collection", "awards", "firstSources", "completedReactions"]) {
    if (!state[field] || typeof state[field] !== "object" || Array.isArray(state[field])) {
      throw new Error("Invalid save records");
    }
  }
  if (Object.values(state.collection).some(count => !Number.isSafeInteger(count) || count < 1)) {
    throw new Error("Invalid collection count");
  }
  if (state.version === 1) {
    if (state.pending !== null && (!state.pending || !["basic", "family"].includes(state.pending.kind) ||
        (state.pending.kind === "family" && !state.familyStock))) throw new Error("Invalid legacy pending card");
    state = migrateLegacy(state, random);
  }
  if (!validCount(state.experience) || !state.stock || typeof state.stock !== "object" || Array.isArray(state.stock) ||
      Object.entries(state.stock).some(([id, count]) => id === freePackId || !Object.hasOwn(packs, id) || !validCount(count))) {
    throw new Error("Invalid collection progress");
  }
  if (state.pending !== null && (!canOpen(state, state.pending?.kind) || !byId.has(state.pending?.id))) {
    throw new Error("Invalid pending card");
  }
  return state;
}

export function canOpen(state, kind) {
  return kind === freePackId || (Object.hasOwn(packs, kind) && state.stock[kind] > 0);
}

export function preparePack(state, kind, random = Math.random) {
  if (state.pending || !canOpen(state, kind)) return state;
  return { ...state, pending: { kind, id: drawCard(kind, random, state.collection).id } };
}

export function ownedCards(collection) {
  return Object.keys(collection).map(id => byId.get(Number(id))).filter(Boolean);
}

export function findIsomer(owned, card) {
  return card.structure && owned.find(other => other.id !== card.id && other.structure &&
    other.formula === card.formula && other.structure !== card.structure);
}

export function revealPack(state, random = Math.random) {
  if (!state.pending) return state;
  const { id, kind } = state.pending;
  const card = byId.get(id);
  const first = !state.collection[id];
  const collection = { ...state.collection, [id]: (state.collection[id] ?? 0) + 1 };
  const firstSources = first ? { ...state.firstSources, [id]: kind } : state.firstSources;
  const basicOpened = state.basicOpened + Number(kind === freePackId);
  const { awards, earned, achievementRewards } = awardDiscoveries(state, collection, first ? [card] : []);
  const stock = { ...state.stock };
  if (kind !== freePackId && --stock[kind] === 0) delete stock[kind];
  addEsterPacks(stock, achievementRewards);
  const progress = creditExperience(state.experience, cardExperience[card.rarity], stock, random);
  const progressReward = kind === freePackId && basicOpened % rewardEvery === 0
    ? drawRewardPack(levelFor(progress.experience), stock, random) : null;
  return {
    ...state, collection, firstSources, awards, basicOpened, pending: null,
    stock, experience: progress.experience,
    last: { id, kind, first, earned, progressReward, achievementRewards, gained: progress.gained, rewards: progress.rewards },
  };
}

function addEsterPacks(stock, count) {
  if (count) stock[esterPackId] = (stock[esterPackId] ?? 0) + count;
}

function awardDiscoveries(state, collection, discovered) {
  const awards = { ...state.awards };
  const earned = [];
  let achievementRewards = 0;

  function award(key, value, reward = 0) {
    if (Object.hasOwn(awards, key)) return;
    awards[key] = value;
    earned.push(key);
    achievementRewards += reward;
  }

  if (discovered.length) {
    const owned = ownedCards(collection);
    const esterCount = owned.filter(card => card.tags.includes("ester")).length;
    for (const card of discovered) {
      award("first", card.id);
      const isomer = findIsomer(owned, card);
      if (isomer) award("isomer", [isomer.id, card.id]);
      for (const goal of esterGoals) {
        if (esterCount >= goal) award(`ester-${goal}`, true, 1);
      }
      if (highRarities.includes(card.rarity)) award(`rare-${card.rarity}`, card.id);
    }
  }
  return { awards, earned, achievementRewards };
}

export function runExperiment(state, reactionId, placedCards, random = Math.random) {
  const reaction = reactionsById.get(reactionId);
  if (!reaction) return state;
  const required = requiredCards(reaction);
  if (placedCards.length !== required.length ||
      !required.every(id => state.collection[id] && placedCards.includes(id))) return state;

  const collection = { ...state.collection };
  const firstSources = { ...state.firstSources };
  const discovered = [];
  for (const [id] of reaction.products) {
    if (collection[id]) continue;
    collection[id] = 1;
    firstSources[id] = reactionId;
    discovered.push(byId.get(id));
  }
  const { awards, achievementRewards } = awardDiscoveries(state, collection, discovered);
  const stock = { ...state.stock };
  addEsterPacks(stock, achievementRewards);
  const gained = discovered.reduce((sum, card) => sum + cardExperience[card.rarity], 0);
  const progress = creditExperience(state.experience, gained, stock, random);
  return {
    ...state, collection, firstSources, awards,
    stock, experience: progress.experience,
    completedReactions: { ...state.completedReactions, [reactionId]: true },
  };
}

export function createStore(storage, random = Math.random) {
  // Call load and all mutations under the shared save lock in the browser.
  function load() {
    const raw = storage.getItem(saveKey);
    const state = readSave(raw, random);
    if (raw !== null && JSON.parse(raw).version === 1) storage.setItem(saveKey, JSON.stringify(state));
    return state;
  }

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
    reveal: expected => update(expected, state => revealPack(state, random)),
    experiment: (expected, id, placedCards) => update(expected, state => runExperiment(state, id, placedCards, random)),
  };
}
