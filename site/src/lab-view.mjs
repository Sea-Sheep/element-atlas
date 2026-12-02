import { goldCardId, goldReactionId, reactionTypes } from "../data/lab.mjs";
import { byId, prettyFormula } from "./catalog.mjs";
import { availableReactions, equation, reactionsById, requiredCards } from "./lab.mjs";

const cardDragType = "application/x-element-atlas-card";

export function initLab({ element, makeDiagram, getState, openPacks, settle }) {
  const quest = document.getElementById("lab-quest");
  const heading = document.getElementById("lab-list-title");
  const types = document.getElementById("lab-types");
  const back = document.getElementById("lab-back");
  const list = document.getElementById("lab-reactions");
  const filterBar = document.getElementById("lab-filter");
  const bench = document.getElementById("lab-bench");
  const section = document.getElementById("lab");
  const placed = new Set();
  let cardFilter;
  let type;
  let reactionId;
  let picked;
  let dragging;
  let running = false;
  let result;

  function button(label, className, action) {
    const node = element("button", className, label);
    node.type = "button";
    node.disabled = running;
    node.addEventListener("click", action);
    return node;
  }

  function select(id, nextType) {
    type = nextType;
    reactionId = id;
    picked = dragging = undefined;
    result = undefined;
    placed.clear();
  }

  function choose(id, nextType = reactionsById.get(id)?.type) {
    if (running) return;
    select(id, nextType);
    render();
    (bench.querySelector("h3") ?? heading).focus();
  }

  back.addEventListener("click", () => choose(undefined));

  function place(id, cardId) {
    if (running || result || cardId !== id || placed.has(id)) return;
    placed.add(id);
    picked = dragging = undefined;
    render();
    const next = bench.querySelector(".lab-material:enabled") ?? bench.querySelector("#run-experiment");
    next.focus({ preventScroll: true });
  }

  function slot(id, catalyst = false) {
    const card = byId.get(id);
    const filled = placed.has(id);
    const label = catalyst ? "催化剂槽" : "原料槽";
    const node = button("", "lab-slot", () => {
      if (filled) {
        placed.delete(id);
        render();
        bench.querySelector(`.lab-material[data-card="${id}"]`).focus();
      } else {
        place(id, picked);
      }
    });
    node.dataset.slot = id;
    node.classList.toggle("is-filled", filled);
    node.setAttribute("aria-label", `${label} ${card.name}${filled ? "，已就位，点击取下" : ""}`);
    node.append(element("span", "", card.name), element("small", "", filled ? prettyFormula(card.formula) : "待放入"));
    node.disabled ||= Boolean(result);
    node.addEventListener("dragover", event => {
      if (!node.disabled && !filled && dragging === id && event.dataTransfer.types.includes(cardDragType)) {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        node.classList.add("is-target");
      }
    });
    node.addEventListener("dragleave", () => node.classList.remove("is-target"));
    node.addEventListener("drop", event => {
      event.preventDefault();
      node.classList.remove("is-target");
      place(id, Number(event.dataTransfer.getData(cardDragType)));
    });
    return node;
  }

  function material(id) {
    const card = byId.get(id);
    const node = button("", "lab-material", () => {
      picked = picked === id ? undefined : id;
      for (const material of bench.querySelectorAll(".lab-material")) {
        material.setAttribute("aria-pressed", String(Number(material.dataset.card) === picked));
      }
      for (const target of bench.querySelectorAll(".lab-slot")) {
        target.classList.toggle("is-target", Number(target.dataset.slot) === picked);
      }
    });
    node.dataset.card = id;
    node.disabled ||= placed.has(id) || Boolean(result);
    node.draggable = !node.disabled;
    node.setAttribute("aria-pressed", String(picked === id));
    node.append(element("span", "", card.name), element("small", "", prettyFormula(card.formula)));
    node.addEventListener("dragstart", event => {
      if (node.disabled) return event.preventDefault();
      dragging = id;
      event.dataTransfer.setData(cardDragType, String(id));
      event.dataTransfer.effectAllowed = "move";
    });
    node.addEventListener("dragend", () => { dragging = undefined; });
    return node;
  }

  async function perform(reaction) {
    if (running) return;
    const before = getState();
    const previous = new Set(availableReactions(before.collection).map(item => item.id));
    running = true;
    const reward = await settle(reaction.id, [...placed]);
    const applied = Boolean(reward);
    running = false;
    if (applied) {
      const collection = getState().collection;
      result = {
        reward,
        newCards: new Set(reaction.products.map(([id]) => id).filter(id => !before.collection[id] && collection[id])),
        next: availableReactions(collection).filter(item => !previous.has(item.id)),
        firstGold: reaction.id === goldReactionId && !before.completedReactions[goldReactionId],
      };
    }
    render(applied);
    if (section.hidden) return;
    bench.querySelector(applied ? ".lab-result" : "#run-experiment")?.focus({ preventScroll: true });
    if (applied && reaction.id === goldReactionId) {
      bench.querySelector(`[data-product="${goldCardId}"]`).scrollIntoView({ block: "nearest" });
    }
  }

  function product(id, collection, animate) {
    const card = byId.get(id);
    const node = element("div", "lab-product");
    node.dataset.product = id;
    if (!collection[id]) {
      node.classList.add("is-unknown");
      node.append(element("span", "product-unknown", "?"));
      return node;
    }
    if (animate) node.classList.add("is-revealing");
    if (id === goldCardId || card.highlightedAtoms) node.append(makeDiagram(card));
    node.append(element("strong", "", card.name), element("small", "", prettyFormula(card.formula)));
    if (result?.newCards.has(id)) node.append(element("small", "product-discovery", "新发现"));
    return node;
  }

  function renderBench(reaction, collection, animate) {
    bench.hidden = !reaction;
    if (!reaction) {
      bench.replaceChildren();
      return;
    }
    const heading = element("h3", "", reaction.name);
    heading.tabIndex = -1;
    const header = element("div", "lab-bench-heading");
    header.append(heading);
    if (getState().completedReactions[reaction.id]) header.append(element("span", "lab-done", "已完成"));
    const diagram = element("p", "lab-equation", equation(reaction, collection));
    const board = element("div", "lab-board");
    const inputs = element("div", "lab-inputs");
    inputs.append(element("h4", "", "原料"), ...reaction.reactants.map(([id]) => slot(id)));
    const device = element("div", "lab-device");
    if (reaction.catalyst) {
      const catalyst = element("div", "lab-catalyst");
      catalyst.append(element("h4", "", "催化剂"), slot(reaction.catalyst, true));
      device.append(catalyst);
    }
    const machine = element("div", "lab-machine");
    const symbol = element("span", "lab-machine-icon", reaction.operation === "电解" ? "ϟ" : "⌬");
    symbol.setAttribute("aria-hidden", "true");
    machine.append(symbol, element("span", "", reaction.operation));
    const run = button(reaction.action, "primary", () => {
      run.disabled = true;
      perform(reaction);
    });
    run.id = "run-experiment";
    run.disabled ||= Boolean(result) || placed.size !== requiredCards(reaction).length;
    device.append(machine, run);
    const outputs = element("div", "lab-outputs");
    outputs.append(element("h4", "", "产物"), ...reaction.products.map(([id]) => product(id, collection, animate)));
    board.append(inputs, device, outputs);
    const tray = element("div", "lab-tray");
    const materials = element("div", "lab-materials");
    materials.append(...requiredCards(reaction).map(material));
    tray.append(element("h4", "", "物质卡"), materials);
    bench.replaceChildren(header, diagram, board, tray);

    if (result) {
      const summary = element("div", "lab-result");
      summary.tabIndex = -1;
      summary.append(element("h4", "", result.firstGold ? "第一锭金 · 主线完成" : "实验完成"));
      const products = element("p", "sr-only", reaction.products.map(([id]) => byId.get(id).name).join("、"));
      summary.append(products, element("p", "card-state", result.reward));
      if (reaction.id === 11) {
        const pair = element("div", "isomer-pair lab-carbon-pair");
        for (const id of [reaction.reactants[0][0], reaction.products[0][0]]) {
          const card = byId.get(id);
          const figure = element("figure");
          figure.append(makeDiagram(card), element("figcaption", "", card.name));
          pair.append(figure);
        }
        summary.append(pair);
      }
      const actions = element("div", "lab-result-actions");
      actions.append(...result.next.map(next => button(`继续 · ${next.name}`, "settings-button", () => {
        cardFilter = undefined;
        choose(next.id);
      })));
      actions.append(button("再做一次", "settings-button", () => choose(reaction.id)));
      summary.append(actions);
      bench.append(summary);
    }
  }

  function render(animate = false) {
    const { collection, completedReactions } = getState();
    quest.textContent = completedReactions[goldReactionId] ? "第一锭金 · 已完成" : "第一锭金 · 制取 Au";
    filterBar.hidden = cardFilter === undefined;
    if (cardFilter !== undefined) {
      filterBar.replaceChildren(element("span", "", `使用 ${byId.get(cardFilter).name}`),
        button("显示全部", "text-button", () => {
          cardFilter = undefined;
          choose(undefined);
        }));
    }
    const available = availableReactions(collection, cardFilter);
    heading.textContent = reactionTypes[type] ?? "实验类型";
    types.hidden = Boolean(type);
    back.hidden = list.hidden = !type;
    back.disabled = running;
    if (!type) {
      const tiles = Object.entries(reactionTypes).map(([key, label]) => {
        const recipes = available.filter(reaction => reaction.type === key);
        const completed = recipes.filter(reaction => completedReactions[reaction.id]).length;
        const tile = button("", "lab-type", () => choose(undefined, key));
        tile.dataset.type = key;
        tile.append(element("strong", "", label), element("span", "", `${recipes.length} 项可做`));
        if (completed) tile.append(element("span", "lab-done", `${completed} 项已完成`));
        return tile;
      });
      types.replaceChildren(...tiles);
      list.replaceChildren();
      renderBench(undefined, collection, false);
      return;
    }

    const recipes = available.filter(reaction => reaction.type === type);
    list.replaceChildren(...recipes.map(reaction => {
      const node = button("", "lab-reaction", () => choose(reaction.id));
      node.dataset.reaction = reaction.id;
      node.setAttribute("aria-pressed", String(reactionId === reaction.id));
      node.append(element("strong", "", reaction.name), element("span", "lab-list-equation", equation(reaction, collection)));
      if (completedReactions[reaction.id]) node.append(element("span", "lab-done", "已完成"));
      return node;
    }));
    if (!recipes.length) {
      list.append(element("p", "lab-empty", "此类型暂无可用配方。"), button("去开包", "settings-button", openPacks));
    }
    renderBench(recipes.find(reaction => reaction.id === reactionId), collection, animate);
  }

  return {
    render,
    filter(id) {
      if (running) return;
      cardFilter = id;
      select(undefined, undefined);
    },
  };
}
