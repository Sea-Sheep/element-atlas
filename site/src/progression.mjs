import { freePackId, packs, packQualities } from "../data/atlas.mjs";
import { weightedChoice } from "./catalog.mjs";

export const cardExperience = Object.freeze({ N: 5, R: 8, SR: 15, SSR: 30, UR: 60 });
export const levelSize = 100;
export const levelFor = experience => 1 + Math.floor(experience / levelSize);

export const rewardPacks = Object.fromEntries(Object.keys(packQualities).map(quality => [
  quality, Object.values(packs).filter(pack => pack.quality === quality && pack.packId !== freePackId),
]));

export function levelOdds(level) {
  const t = (level - 2) / (level + 18);
  return { common: 70 - 55 * t, fine: 24 + 6 * t, rare: 5 + 30 * t, deluxe: 1 + 19 * t };
}

export function creditExperience(experience, gained, stock, random) {
  const rewards = {};
  for (let level = levelFor(experience) + 1; level <= levelFor(experience + gained); level++) {
    const odds = levelOdds(level);
    const quality = weightedChoice(Object.keys(odds), key => odds[key], random);
    const candidates = rewardPacks[quality];
    const { packId } = candidates[Math.floor(random() * candidates.length)];
    rewards[packId] = (rewards[packId] ?? 0) + 1;
    stock[packId] = (stock[packId] ?? 0) + 1;
  }
  return { experience: experience + gained, stock, gained, rewards };
}
