import { freePackId, packs, packQualities, rarities, rewardEvery } from "../data/atlas.mjs";
import { byId, cards, categories, esterGoals, newCardChance, pools, prettyFormula, rarityChance } from "./catalog.mjs";
import { canOpen, createStore, freshSave, ownedCards, saveKey } from "./game.mjs";
import { drawPackPattern, drawStructure, structureLabel } from "./diagrams.mjs";
import { initSettings, playRevealSound, prepareRevealSound } from "./settings.mjs";
import { reactionsById, requiredCards } from "./lab.mjs";
import { initLab } from "./lab-view.mjs";
import { levelFor, levelOdds, levelSize, rewardPacks } from "./progression.mjs";

const get = id => document.getElementById(id);
const put = (id, value) => { get(id).textContent = value; };
const stage = get("stage");
const pack = get("pack");
const seal = get("seal");
const result = get("result");
const primary = get("primary");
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
let revealTimer;
let noticeTimer;
let revealAnimation = false;
let drag;
let blockSealClick = false;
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
  put("reward-note", `再开 ${rewardEvery - progress} 个基础包，获得 1 个酯类包`);
  put("collection-level", `${levelFor(state.experience)} 级`);
  get("level-progress").value = state.experience % levelSize;
  put("level-experience", `${state.experience % levelSize} / ${levelSize} 经验`);
  put("unique-count", unique);
  put("total-count", total);
}

function renderOpening() {
  if (!state.pending && !canOpen(state, selected)) selected = freePackId;
  const kind = state.pending?.kind ?? selected;
  const lastCard = showResult && !state.pending && byId.get(state.last?.id);
  stage.classList.toggle("is-opening", revealAnimation);
  stage.dataset.quality = packs[kind].quality;
  pack.hidden = Boolean(lastCard);
  result.hidden = !lastCard;
  get("pack-hint").hidden = Boolean(lastCard);
  put("stage-status", lastCard ? "已揭晓" : state.pending ? "待揭晓" : "待开启");
  put("pack-name", packs[kind].name);
  put("pack-hint", state.pending ? "揭晓已抽中的卡片" : "向右拖动封口");
  put("action-label", state.pending ? (revealAnimation ? "跳过动效" : "继续揭晓") :
    kind === freePackId ? "免费开基础包" : `开启${packs[kind].name}`);
  primary.disabled = !store;
  seal.disabled = !store;
  get("free-pack").hidden = Boolean(state.pending) || kind === freePackId;
  renderInventory(kind);
  if (lastCard) {
    fillCard(result, lastCard, state.last.first ? "新发现" : "重复获得", state.collection[lastCard.id]);
    if (state.last.gained) result.append(element("p", "card-state", rewardText(state.last.gained, state.last.rewards)));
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
  const esterCount = ownedCards(state.collection).filter(card => card.family === "ester").length;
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

function showNotice(last) {
  clearTimeout(noticeTimer);
  const messages = last.earned.map(key => achievementNames[key]);
  if (last.progressReward) messages.push(`进度补给 · 酯类包 ×${last.progressReward}`);
  if (last.achievementRewards) messages.push(`成就奖励 · 酯类包 ×${last.achievementRewards}`);
  put("notice-text", messages.join(" · "));
  get("notice").hidden = !messages.length;
  if (messages.length) noticeTimer = setTimeout(() => { get("notice").hidden = true; }, 4500);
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

async function finishOpening() {
  if (busy || !state.pending) return;
  busy = true;
  clearTimeout(revealTimer);
  revealAnimation = false;
  try {
    const expected = state;
    const { state: next, applied } = await withSaveLock(() => store.reveal(expected));
    syncState(next);
    if (applied) {
      const card = byId.get(state.last.id);
      playRevealSound();
      put("announcement", `${card.rarity} ${card.name} ${prettyFormula(card.formula)}。${card.description}`);
      showNotice(state.last);
    }
    get("storage-error").hidden = true;
  } catch {
    storageError("暂时无法保存收藏。请检查浏览器存储后继续揭晓。");
  } finally {
    const sealFocused = document.activeElement === seal;
    busy = false;
    render();
    if (sealFocused && pack.hidden) primary.focus({ preventScroll: true });
  }
}

async function activatePack() {
  if (busy || !store) return;
  prepareRevealSound();
  if (state.pending) return finishOpening();
  busy = true;
  try {
    const expected = state;
    const kind = selected;
    const { state: next, applied } = await withSaveLock(() => store.prepare(expected, kind));
    syncState(next);
    if (applied) {
      revealAnimation = !reducedMotion.matches;
      revealTimer = setTimeout(finishOpening, revealAnimation ? 480 : 0);
    }
    get("storage-error").hidden = true;
  } catch {
    storageError("暂时无法保存开包结果。请检查浏览器存储后重试。");
  } finally {
    busy = false;
    render();
  }
}

function handleClick(event) {
  if (event.detail < 2) activatePack();
}

primary.addEventListener("click", handleClick);
for (const button of [primary, seal]) {
  button.addEventListener("keydown", event => {
    if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
  });
}
seal.addEventListener("click", event => {
  if (!blockSealClick) handleClick(event);
});

seal.addEventListener("pointerdown", event => {
  if (!event.isPrimary || event.button !== 0 || busy || state.pending) return;
  blockSealClick = false;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  seal.setPointerCapture(event.pointerId);
  stage.classList.add("is-dragging");
});

seal.addEventListener("pointermove", event => {
  if (drag?.id !== event.pointerId) return;
  const offset = Math.max(-26, Math.min(120, event.clientX - drag.x));
  seal.style.setProperty("--drag", `${offset}px`);
});

function endDrag(event) {
  if (drag?.id !== event.pointerId) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  drag = undefined;
  stage.classList.remove("is-dragging");
  seal.style.removeProperty("--drag");
  blockSealClick = event.type !== "pointerup" || Math.hypot(dx, dy) > 8;
  if (event.type === "pointerup" && dx >= 74 && dx > Math.abs(dy)) activatePack();
  setTimeout(() => { blockSealClick = false; }, 0);
}

for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) seal.addEventListener(type, endDrag);
get("free-pack").addEventListener("click", () => {
  if (busy || state.pending) return;
  selected = freePackId;
  primary.focus({ preventScroll: true });
  activatePack();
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
get("dismiss").addEventListener("click", () => { get("notice").hidden = true; });

window.addEventListener("storage", async event => {
  if (!store || (event.key !== saveKey && event.key !== null)) return;
  try {
    clearTimeout(revealTimer);
    revealAnimation = false;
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
  const level = levelFor(state.experience) + 1;
  put("next-level", `达到 ${level} 级时获得 1 个卡包`);
  get("level-odds-list").replaceChildren(...Object.entries(levelOdds(level)).map(([quality, chance]) => {
    const entry = element("li");
    entry.append(element("strong", "", `${packQualities[quality].name} ${formatChance.format(chance / 100)}`),
      element("span", "", rewardPacks[quality].map(item => item.name).join("、")));
    return entry;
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
drawPackPattern(get("pack-pattern"));
try {
  const localStore = createStore(localStorage);
  syncState(await withSaveLock(() => localStore.load()));
  store = localStore;
} catch {
  storageError("无法读取存档。请检查浏览器是否允许此网站使用本地存储，再刷新页面。");
}
render();
