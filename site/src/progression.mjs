import { freePackId, packs, packQualities } from "../data/atlas.mjs";
import { weightedChoice } from "./catalog.mjs";

export const cardExperience = Object.freeze({ N: 5, R: 8, SR: 15, SSR: 30, UR: 60 });
export const levelSize = 100;
export const levelFor = experience => 1 + Math.floor(experience / levelSize);

export const rewardPacks = Object.fromEntries(Object.keys(packQualities).map(quality => [
  quality, Object.values(packs).filter(pack => pack.quality === quality && pack.packId !== freePackId),
]));

export function levelOdds(level) {
  const t = Math.max(0, (level - 2) / (level + 18));
  const radiant = 0.6 + 0.6 * t;
  const stellar = 0.15 + 0.25 * t;
  return { common: 70 - 55 * t - radiant - stellar, fine: 24 + 6 * t, rare: 5 + 30 * t,
    deluxe: 1 + 19 * t, radiant, stellar };
}

export function drawRewardPack(level, stock, random) {
  const odds = levelOdds(level);
  const quality = weightedChoice(Object.keys(odds), key => odds[key], random);
  const candidates = rewardPacks[quality];
  const { packId } = candidates[Math.floor(random() * candidates.length)];
  stock[packId] = (stock[packId] ?? 0) + 1;
  return packId;
}

export function rewardPackChance(level, packId) {
  const quality = packs[packId].quality;
  return packId === freePackId ? 0 : levelOdds(level)[quality] / (100 * rewardPacks[quality].length);
}

export function creditExperience(experience, gained, stock, random) {
  const rewards = {};
  for (let level = levelFor(experience) + 1; level <= levelFor(experience + gained); level++) {
    const packId = drawRewardPack(level, stock, random);
    rewards[packId] = (rewards[packId] ?? 0) + 1;
  }
  return { experience: experience + gained, stock, gained, rewards };
}
