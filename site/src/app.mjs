import { esterPackId, freePackId, packs, packQualities, rarities, rewardEvery } from "../data/atlas.mjs";
import { byId, cards, categories, esterGoals, newCardChance, pools, prettyFormula, rarityChance } from "./catalog.mjs";
import { canOpen, createStore, freshSave, ownedCards, saveKey } from "./game.mjs";
import { drawStructure, structureLabel } from "./diagrams.mjs";
import { initSettings, playRevealSound, prepareRevealSound } from "./settings.mjs";
import { reactionsById, requiredCards } from "./lab.mjs";
import { initLab } from "./lab-view.mjs";
import { levelFor, levelSize, rewardPackChance } from "./progression.mjs";
import { initCeremony, initTear } from "./opening.mjs";

const get = id => document.getElementById(id);
const put = (id, value) => { get(id).textContent = value; };
const stage = get("stage");
const result = get("result");
const primary = get("primary");
const nextPack = get("next-pack");
const packIllustrations = {
  basic: 201, esters: 131832, salts: 302, oxygen: 101, nitrogen: 311, gold: 329,
  elements: 305, inorganic: 134683, atlas: 202, radiant: 203, stellar: 327,
};
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const views = { opening: "open-view", atlas: "atlas-view", lab: "lab-view", settings: "settings-view" };
const achievementNames = {
  first: "首次发现", isomer: "同式异构",
  ...Object.fromEntries(esterGoals.map(goal => [`ester-${goal}`, `酯类收藏家 · ${goal} 种`])),
  ...Object.fromEntries(rarities.slice(2).map(rarity => [`rare-${rarity}`, `稀有发现 · ${rarity}`])),
};

let store;
let state = freshSave();
let selected = freePackId;
let showResult = false;
let busy = false;
let tearing = false;
let renderedResult;
let atlasPage = 0;
const atlasPageSize = 24;
const labMaterials = new Set([...reactionsById.values()].flatMap(requiredCards));
const diagrams = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    drawStructure(entry.target, byId.get(Number(entry.target.dataset.diagram)));
    diagrams.unobserve(entry.target);
  }
}, { rootMargin: "120px" });

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function makeDiagram(card, lazy = false) {
  const canvas = element("canvas", "diagram");
  canvas.width = 400;
  canvas.height = 142;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", structureLabel(card));
  if (lazy) {
    canvas.dataset.diagram = card.id;
    diagrams.observe(canvas);
  } else drawStructure(canvas, card);
  return canvas;
}

function fillCard(node, card, badge, count, thumbnail = false) {
  node.dataset.rarity = card.rarity;
  const tags = element("div", "card-tags");
  tags.append(element("span", "rarity", card.rarity), element("span", "card-state", badge));
  const heading = element("div", "specimen-heading");
  heading.append(element("h4", "", card.name), element("p", "formula", prettyFormula(card.formula)));
  node.replaceChildren(tags, heading, makeDiagram(card, thumbnail));
  if (!thumbnail) node.append(element("p", "description", card.description));
  if (count !== undefined) node.append(element("span", "card-count", `持有 ${count} 张`));
}

function experimentLink(card) {
  const button = element("button", "text-button card-experiments", "查看可做实验 ↗");
  button.type = "button";
  button.setAttribute("aria-label", `查看${card.name}可做的实验`);
  button.addEventListener("click", () => {
    lab.filter(card.id);
    showView("lab");
    get("lab-view").focus();
  });
  return button;
}

function updateStats() {
  const unique = ownedCards(state.collection).length;
  const total = Object.values(state.collection).reduce((sum, count) => sum + count, 0);
  const progress = state.basicOpened % rewardEvery;
  put("nav-count", `${unique}/${cards.length}`);
  put("heading-count", `基础包累计 ${state.basicOpened} 包`);
  put("atlas-count", `已发现 ${unique} / ${cards.length} 种`);
  put("reward-count", `${progress} / ${rewardEvery}`);
  get("reward-progress").max = rewardEvery;
  get("reward-progress").value = progress;
  put("reward-note", `再开 ${rewardEvery - progress} 个基础包，获得随机补给`);
  put("collection-level", levelFor(state.experience));
  get("level-progress").value = state.experience % levelSize;
  put("level-experience", `${state.experience % levelSize} / ${levelSize} 经验`);
  put("unique-count", unique);
  put("total-count", total);
}

function renderOpening() {
  if (!state.pending && !canOpen(state, selected)) selected = freePackId;
  const kind = state.pending?.kind ?? selected;
  const lastCard = showResult && !state.pending && byId.get(state.last?.id);
  if (stage.dataset.pack !== kind) {
    stage.dataset.pack = kind;
    stage.dataset.quality = packs[kind].quality;
    const illustration = byId.get(packIllustrations[kind]) ?? byId.get(201);
    drawStructure(get("pack-pattern"), illustration);
    put("pack-formula", prettyFormula(illustration.formula));
  }
  get("pack-screen").hidden = Boolean(lastCard);
  get("result-screen").hidden = !lastCard;
  put("pack-name", packs[kind].name);
  put("action-label", state.pending ? (tearing ? "跳过撕封动效" : "继续揭晓") :
    kind === freePackId ? "免费开基础包，或向右拖动封口" : `开启${packs[kind].name}，或向右拖动封口`);
  primary.disabled = !store;
  get("free-pack").disabled = !store || Boolean(state.pending);
  get("free-pack").setAttribute("aria-pressed", String(kind === freePackId));
  renderInventory(kind);
  if (lastCard && renderedResult !== state.last) {
    renderedResult = state.last;
    ceremony.reset();
    get("card-stage").dataset.rarity = lastCard.rarity;
    fillCard(result, lastCard, state.last.first ? "新发现" : "重复获得", state.collection[lastCard.id]);
    result.prepend(result.querySelector(".diagram"));
    const { earned = [], gained, rewards = {}, progressReward, achievementRewards } = state.last;
    if (gained) result.append(element("p", "card-state", rewardText(gained, rewards)));
    if (progressReward) {
      const supplyName = typeof progressReward === "number" ? packs[esterPackId].name : packs[progressReward]?.name;
      if (supplyName) result.append(element("p", "card-state", `随机补给 · ${supplyName} ×${typeof progressReward === "number" ? progressReward : 1}`));
    }
    if (achievementRewards) result.append(element("p", "card-state", `成就奖励 · 酯类包 ×${achievementRewards}`));
    if (earned.length) result.append(element("p", "card-state", earned.map(key => achievementNames[key]).filter(Boolean).join(" · ")));
    if (labMaterials.has(lastCard.id)) result.append(experimentLink(lastCard));
  }
  if (get("pack-odds").open) renderPackOdds();
  if (get("level-odds").open) renderLevelOdds();
}

function renderInventory(kind) {
  const options = get("pack-options");
  const focused = options.contains(document.activeElement) ? document.activeElement.id : null;
  const owned = Object.values(packs).filter(pack => state.stock[pack.packId] > 0);
  get("inventory").hidden = !owned.length;
  options.replaceChildren(...owned.map(item => {
    const id = item.packId;
    const row = element("div", "inventory-row");
    const button = element("button", "pack-option");
    button.id = `pack-select-${id}`;
    button.type = "button";
    row.dataset.quality = item.quality;
    button.disabled = !store || Boolean(state.pending);
    button.setAttribute("aria-pressed", String(id === kind));
    button.append(element("span", "option-name", item.name),
      element("span", "stock", `${packQualities[item.quality].name} · ${state.stock[id]} 包`));
    button.addEventListener("click", () => {
      if (busy || state.pending || !canOpen(state, id)) return;
      selected = id;
      showResult = false;
      renderOpening();
    });
    const detail = element("button", "odds-help", "?");
    detail.id = `pack-detail-${id}`;
    detail.type = "button";
    detail.setAttribute("aria-label", `查看${item.name}详情`);
    detail.addEventListener("click", () => openPackOdds(id));
    row.append(button, detail);
    return row;
  }));
  if (focused) {
    const target = get(focused);
    (target && !target.disabled ? target : primary).focus({ preventScroll: true });
  }
}

function renderAtlas() {
  const grid = get("atlas-cards");
  for (const canvas of grid.querySelectorAll("canvas")) diagrams.unobserve(canvas);
  const category = get("atlas-category").value;
  const ownership = get("atlas-ownership").value;
  const filtered = cards.filter(card => (!category || card.category === category) &&
    (!ownership || Boolean(state.collection[card.id]) === (ownership === "owned")));
  const pages = Math.max(1, Math.ceil(filtered.length / atlasPageSize));
  atlasPage = Math.min(atlasPage, pages - 1);
  const offset = atlasPage * atlasPageSize;
  put("atlas-page", `${atlasPage + 1} / ${pages} 页 · ${filtered.length} 种`);
  get("atlas-prev").disabled = atlasPage === 0;
  get("atlas-next").disabled = atlasPage + 1 === pages;
  grid.replaceChildren(...filtered.slice(offset, offset + atlasPageSize).map(card => {
    const count = state.collection[card.id];
    const node = element("article", count ? "specimen" : "specimen locked");
    if (count) {
      fillCard(node, card, "已收藏", count, true);
      const source = state.firstSources[card.id];
      const sourceName = packs[source]?.name ?? reactionsById.get(source)?.name;
      if (sourceName) node.append(element("span", "card-state", `首次发现 · ${sourceName}`));
      const detail = element("button", "text-button card-experiments", "物质详情");
      detail.type = "button";
      detail.addEventListener("click", () => {
        fillCard(get("detail-card"), card, categories[card.category], state.collection[card.id]);
        if (card.aliases.length) get("detail-card").append(element("p", "card-state", `别名 · ${card.aliases.join("、")}`));
        get("detail-card").append(element("p", "card-state", `CAS ${card.cas}`));
        for (const source of [card.source, card.nameSource].filter(Boolean)) {
          const link = element("a", "card-state", source.name);
          link.href = source.url;
          link.target = "_blank";
          link.rel = "noopener";
          get("detail-card").append(link);
        }
        get("card-detail").showModal();
      });
      node.append(detail);
      if (labMaterials.has(card.id)) node.append(experimentLink(card));
    } else {
      node.dataset.rarity = card.rarity;
      node.append(element("span", "rarity", card.rarity), element("span", "locked-symbol", "?"), element("h4", "", "未发现"));
    }
    return node;
  }));

  const claims = get("awards");
  const esterCount = ownedCards(state.collection).filter(card => card.tags.includes("ester")).length;
  claims.replaceChildren(...Object.entries(achievementNames).map(([key, name]) => {
    const value = state.awards[key];
    const item = element("article", "award");
    const summary = element("div", "row");
    summary.append(element("h4", "", name), element("span", value ? "earned" : "", value ? "已达成" : "未达成"));
    item.append(summary);
    if (key === "isomer") {
      const pair = Array.isArray(value) ? value.map(id => byId.get(id)).filter(Boolean) : [];
      if (pair.length === 2) {
        const compare = element("div", "isomer-pair");
        for (const card of pair) {
          const figure = element("figure", "");
          figure.append(makeDiagram(card), element("figcaption", "", card.name));
          compare.append(figure);
        }
        item.append(element("p", "", prettyFormula(pair[0].formula)), compare);
      } else {
        item.append(element("p", "", "收藏两种分子式相同、结构不同的物质"));
      }
    } else if (key.startsWith("ester-")) {
      const goal = Number(key.split("-")[1]);
      item.append(element("p", "", `${Math.min(esterCount, goal)} / ${goal} 种 · 酯类包 ×1`));
    } else {
      const card = byId.get(value);
      item.append(element("p", "", card ? `1 / 1 · ${card.name}` : "0 / 1 种"));
    }
    return item;
  }));
}

function render() {
  updateStats();
  renderOpening();
  if (!get("atlas").hidden) renderAtlas();
  if (!get("lab").hidden) lab.render();
}

function showView(view) {
  if (view !== "opening") ceremony.reset();
  for (const [section, button] of Object.entries(views)) {
    get(section).hidden = section !== view;
    get(button).removeAttribute("aria-current");
  }
  get(views[view]).setAttribute("aria-current", "page");
  if (view === "atlas") renderAtlas();
  if (view === "lab") lab.render();
  window.scrollTo(0, 0);
}

function storageError(message) {
  put("storage-error", message);
  get("storage-error").hidden = false;
}

function withSaveLock(change) {
  return navigator.locks.request(saveKey, change);
}

function syncState(next) {
  state = next;
  showResult = Boolean(state.last);
  if (state.pending) selected = state.pending.kind;
}

function rewardText(gained, rewards) {
  return [`经验 +${gained}`, ...Object.entries(rewards).map(([id, count]) =>
    `${packQualities[packs[id].quality].name} · ${packs[id].name} ×${count}`)].join("　");
}

const lab = initLab({
  element,
  makeDiagram,
  getState: () => state,
  openPacks: () => {
    showView("opening");
    get("open-view").focus();
  },
  async settle(reactionId, placedCards) {
    if (busy || !store) return false;
    busy = true;
    prepareRevealSound();
    try {
      const expected = state;
      const { state: next, applied } = await withSaveLock(() => store.experiment(expected, reactionId, placedCards));
      if (!applied) syncState(next);
      else state = next;
      if (applied) playRevealSound();
      get("storage-error").hidden = true;
      if (!applied) return false;
      const gained = next.experience - expected.experience;
      const rewards = Object.fromEntries(Object.entries(next.stock)
        .map(([id, count]) => [id, count - (expected.stock[id] ?? 0)]).filter(([, count]) => count > 0));
      return rewardText(gained, rewards);
    } catch {
      storageError("暂时无法保存实验结果。请检查浏览器存储后重试。");
      return false;
    } finally {
      busy = false;
      updateStats();
      renderOpening();
      if (!get("atlas").hidden) renderAtlas();
    }
  },
});

const tear = initTear(stage, primary, get("tear-particles"), reducedMotion, () => !busy && !state.pending, activatePack);
const ceremony = initCeremony(get("card-stage"), result, get("reveal-effects"), nextPack, reducedMotion, playRevealSound);

async function finishOpening(animate = false) {
  if (busy || !state.pending) return;
  busy = true;
  tearing = false;
  tear.reset();
  let card;
  try {
    const expected = state;
    const { state: next, applied } = await withSaveLock(() => store.reveal(expected));
    syncState(next);
    if (applied) card = byId.get(state.last.id);
    get("storage-error").hidden = true;
  } catch {
    storageError("暂时无法保存收藏。请检查浏览器存储后继续揭晓。");
  } finally {
    const openingFocused = document.activeElement === primary;
    busy = false;
    render();
    if (card && !get("opening").hidden) {
      if (animate) ceremony.play(card.rarity);
      else playRevealSound();
      put("announcement", `${card.rarity} ${card.name} ${prettyFormula(card.formula)}。${card.description}`);
    }
    if (openingFocused && showResult) get("result-back").focus({ preventScroll: true });
  }
}

async function activatePack(from = 0) {
  if (busy || !store) return;
  prepareRevealSound();
  if (state.pending) return finishOpening(tearing);
  busy = true;
  try {
    const expected = state;
    const kind = selected;
    const { state: next, applied } = await withSaveLock(() => store.prepare(expected, kind));
    syncState(next);
    if (applied) {
      tearing = true;
      tear.play(from, () => finishOpening(true));
    } else {
      tear.reset();
    }
    get("storage-error").hidden = true;
  } catch {
    tear.reset();
    storageError("暂时无法保存开包结果。请检查浏览器存储后重试。");
  } finally {
    busy = false;
    render();
  }
}

function returnToPack() {
  showResult = false;
  ceremony.reset();
  renderOpening();
  window.scrollTo(0, 0);
  primary.focus({ preventScroll: true });
}

get("result-back").addEventListener("click", returnToPack);
nextPack.addEventListener("click", returnToPack);
get("free-pack").addEventListener("click", () => {
  if (busy || state.pending) return;
  selected = freePackId;
  renderOpening();
});
for (const [view, button] of Object.entries(views)) {
  get(button).addEventListener("click", () => {
    if (view === "lab") lab.filter(undefined);
    showView(view);
  });
}
get("view-collection").addEventListener("click", () => {
  showView("atlas");
  get("atlas-view").focus();
});

window.addEventListener("storage", async event => {
  if (!store || (event.key !== saveKey && event.key !== null)) return;
  try {
    tear.reset();
    tearing = false;
    syncState(await withSaveLock(() => store.load()));
    render();
  } catch {
    storageError("无法读取当前存档。请检查浏览器存储后刷新页面。");
  }
});

initSettings();
const formatChance = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 2 });
const lookup = get("pack-lookup");
for (const item of Object.values(packs)) lookup.add(new Option(item.name, item.packId));

function renderPackOdds() {
  const item = packs[lookup.value];
  const total = pools[item.packId].reduce((sum, tier) => sum + tier.cards.length, 0);
  put("pack-meta", `${packQualities[item.quality].name} · ${item.theme} · ${total} 种 · ${item.supply}`);
  const level = levelFor(state.experience);
  put("pack-acquisition", item.packId === freePackId ? "" :
    `获包概率 · 十包补给 ${formatChance.format(rewardPackChance(level, item.packId))} · 下一级奖励 ${formatChance.format(rewardPackChance(level + 1, item.packId))}`);
  put("pack-discovery", `抽到新物质的概率 ${formatChance.format(newCardChance(item.packId, state.collection))}`);
  get("odds-rows").replaceChildren(...rarities.map(rarity => {
    const row = element("tr");
    const heading = element("th", "", rarity);
    heading.scope = "row";
    row.append(heading, element("td", "", formatChance.format(rarityChance(item.packId, rarity))));
    return row;
  }));
}

function openPackOdds(id) {
  lookup.value = id;
  renderPackOdds();
  get("pack-odds").showModal();
}

function renderLevelOdds() {
  const level = levelFor(state.experience);
  put("next-level", `十包补给按结算后的等级抽取。下一次升级奖励按 Lv. ${level + 1} 抽取。`);
  get("level-odds-list").replaceChildren(...Object.keys(packs).filter(id => id !== freePackId).map(id => {
    const row = element("tr");
    const heading = element("th", "", packs[id].name);
    heading.scope = "row";
    row.append(heading, ...[level, level + 1].map(at => element("td", "", formatChance.format(rewardPackChance(at, id)))));
    return row;
  }));
}

lookup.addEventListener("change", renderPackOdds);
get("open-odds").addEventListener("click", () => openPackOdds(state.pending?.kind ?? selected));
get("open-level-odds").addEventListener("click", () => {
  renderLevelOdds();
  get("level-odds").showModal();
});
for (const [key, label] of Object.entries(categories)) get("atlas-category").add(new Option(label, key));
for (const id of ["atlas-category", "atlas-ownership"]) {
  get(id).addEventListener("change", () => {
    atlasPage = 0;
    renderAtlas();
  });
}
for (const [id, step] of [["atlas-prev", -1], ["atlas-next", 1]]) {
  get(id).addEventListener("click", () => {
    atlasPage += step;
    renderAtlas();
    get("specimens-title").scrollIntoView({ block: "start" });
  });
}
try {
  const localStore = createStore(localStorage);
  syncState(await withSaveLock(() => localStore.load()));
  store = localStore;
} catch {
  storageError("无法读取存档。请检查浏览器是否允许此网站使用本地存储，再刷新页面。");
}
render();
