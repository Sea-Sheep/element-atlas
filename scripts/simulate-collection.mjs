import { drawCard } from "../site/src/catalog.mjs";

const starters = [201, 301, 302, 303, 304, 305, 306, 307, 308];
const checkpoints = [100, 500, 1000];
const trials = 64;
const themes = process.argv.includes("--themes");
const kinds = themes ? ["esters", "salts"] : ["basic"];

for (const [kind, weighted] of kinds.flatMap(kind => (themes ? [true] : [false, true]).map(weighted => [kind, weighted]))) {
  const totals = checkpoints.map(() => ({ unique: 0, starters: 0, complete: 0 }));
  for (let seed = 1; seed <= trials; seed++) {
    let state = seed;
    const random = () => {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return state / 2 ** 32;
    };
    const collection = {};
    for (let opened = 1; opened <= checkpoints.at(-1); opened++) {
      const { id } = drawCard(kind, random, weighted ? collection : undefined);
      collection[id] = (collection[id] ?? 0) + 1;
      const checkpoint = checkpoints.indexOf(opened);
      if (checkpoint < 0) continue;
      const found = starters.filter(id => collection[id]).length;
      totals[checkpoint].unique += Object.keys(collection).length;
      totals[checkpoint].starters += found;
      totals[checkpoint].complete += Number(found === starters.length);
    }
  }
  console.table(totals.map(({ unique, starters, complete }, index) => ({
    kind, weighted, opened: checkpoints[index], unique: (unique / trials).toFixed(2),
    duplicates: (100 * (1 - unique / trials / checkpoints[index])).toFixed(2) + "%",
    starters: (starters / trials).toFixed(2), complete,
  })));
}
