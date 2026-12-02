import { reactions } from "../data/lab.mjs";
import { byId, prettyFormula } from "./catalog.mjs";

export const reactionsById = new Map(reactions.map(reaction => [reaction.id, reaction]));

export function requiredCards(reaction) {
  const ids = reaction.reactants.map(([id]) => id);
  if (reaction.catalyst) ids.push(reaction.catalyst);
  return ids;
}

export function availableReactions(collection, cardId) {
  return reactions.filter(reaction => {
    const ids = requiredCards(reaction);
    return ids.every(id => collection[id]) && (cardId === undefined || ids.includes(cardId));
  });
}

function formulaTerm([id, coefficient, precipitate]) {
  return `${coefficient > 1 ? coefficient : ""}${prettyFormula(byId.get(id).formula)}${precipitate ? "↓" : ""}`;
}

export function equation(reaction, collection) {
  const left = reaction.reactants.map(formulaTerm).join(" + ");
  const right = reaction.products.map(term => collection[term[0]] ? formulaTerm(term) : "?").join(" + ");
  return `${left} ${reaction.reversible ? "⇌" : "→"} ${right}`;
}
