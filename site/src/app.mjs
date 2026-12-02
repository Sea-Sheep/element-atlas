import { packs, rarities, rewardEvery } from "../data/atlas.mjs";
import { goldCardId } from "../data/lab.mjs";
import { byId, cards, esterGoals, prettyFormula, rarityChance } from "./catalog.mjs";
import { canOpen, createStore, freshSave, ownedCards, saveKey } from "./game.mjs";
import { drawPackPattern, drawStructure, structureLabel } from "./diagrams.mjs";
import { initSettings, playRevealSound, prepareRevealSound } from "./settings.mjs";
import { reactionsById } from "./lab.mjs";
import { initLab } from "./lab-view.mjs";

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
let selected = "basic";
let showResult = false;
let busy = false;
let revealTimer;
let noticeTimer;
let revealAnimation = false;
let drag;
let blockSealClick = false;

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function makeDiagram(card) {
  if (card.id === goldCardId) {
    const art = element("div", "diagram gold-art");
    art.setAttribute("role", "img");
    art.setAttribute("aria-label", "金锭");
    art.append(element("span", "gold-ingot"), element("span", "gold-powder"));
    return art;
  }
  if (!card.atoms && card.family !== "ester") {
    return element("div", "diagram formula-art", prettyFormula(card.formula));
  }
  const canvas = element("canvas", "diagram");
  canvas.width = 400;
  canvas.height = 142;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", structureLabel(card));
  drawStructure(canvas, card);
  return canvas;
}

function fillCard(node, card, badge, count) {
  node.dataset.rarity = card.rarity;
  const tags = element("div", "card-tags");
  tags.append(element("span", "rarity", card.rarity), element("span", "card-state", badge));
  const heading = element("div", "specimen-heading");
  heading.append(element("h4", "", card.name), element("p", "formula", prettyFormula(card.formula)));
  node.replaceChildren(tags, heading, makeDiagram(card), element("p", "description", card.description));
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
  put("family-stock", `${state.familyStock} 包`);
  put("reward-count", `${progress} / ${rewardEvery}`);
  get("reward-progress").max = rewardEvery;
  get("reward-progress").value = progress;
  put("reward-note", `再开 ${rewardEvery - progress} 个基础包，获得 1 个家族包`);
  put("unique-count", unique);
  put("total-count", total);
}

function renderOpening() {
  if (!state.pending && !canOpen(state, selected)) selected = "basic";
  const kind = state.pending?.kind ?? selected;
  const lastCard = showResult && !state.pending && byId.get(state.last?.id);
  stage.classList.toggle("is-opening", revealAnimation);
  stage.dataset.pack = kind;
  pack.hidden = Boolean(lastCard);
  result.hidden = !lastCard;
  get("pack-hint").hidden = Boolean(lastCard);
  put("stage-status", lastCard ? "已揭晓" : state.pending ? "待揭晓" : "待开启");
  put("pack-name", packs[kind].name);
  put("pack-hint", state.pending ? "揭晓已抽中的卡片" : "向右拖动封口");
  put("action-label", state.pending ? (revealAnimation ? "跳过动效" : "继续揭晓") : lastCard ? "下一包" : `开启${packs[kind].name}`);
  primary.disabled = !store;
  seal.disabled = !store;
  for (const name of Object.keys(packs)) {
    const button = get(`${name}-pack`);
    button.disabled = !store || Boolean(state.pending) || !canOpen(state, name);
    button.setAttribute("aria-pressed", String(name === kind));
  }
  if (lastCard) {
    fillCard(result, lastCard, state.last.first ? "新发现" : "重复获得", state.collection[lastCard.id]);
    result.append(experimentLink(lastCard));
  }
}

function renderAtlas() {
  const grid = get("atlas-cards");
  grid.replaceChildren(...cards.map(card => {
    const count = state.collection[card.id];
    const node = element("article", count ? "specimen" : "specimen locked");
    if (count) {
      fillCard(node, card, "已收藏", count);
      const source = state.firstSources[card.id];
      const sourceName = packs[source]?.name ?? reactionsById.get(source)?.name;
      if (sourceName) node.append(element("span", "card-state", `首次发现 · ${sourceName}`));
      node.append(experimentLink(card));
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
      item.append(element("p", "", `${Math.min(esterCount, goal)} / ${goal} 种 · 家族包 ×1`));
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
  return navigator.locks ? navigator.locks.request(saveKey, change) : change();
}

function syncState(next) {
  state = next;
  showResult = Boolean(state.last);
  if (state.pending) selected = state.pending.kind;
}

function showNotice(last) {
  clearTimeout(noticeTimer);
  const messages = last.earned.map(key => achievementNames[key]);
  if (last.progressReward) messages.push(`进度补给 +${last.progressReward} 包`);
  if (last.achievementRewards) messages.push(`成就奖励 +${last.achievementRewards} 包`);
  put("notice-text", messages.join(" · "));
  get("notice").hidden = !messages.length;
  if (messages.length) noticeTimer = setTimeout(() => { get("notice").hidden = true; }, 4500);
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
      return applied;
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
for (const kind of Object.keys(packs)) {
  get(`${kind}-pack`).addEventListener("click", () => {
    if (busy || state.pending || !canOpen(state, kind)) return;
    selected = kind;
    showResult = false;
    renderOpening();
  });
}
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

window.addEventListener("storage", event => {
  if (!store || (event.key !== saveKey && event.key !== null)) return;
  try {
    clearTimeout(revealTimer);
    revealAnimation = false;
    syncState(store.load());
    render();
  } catch {
    storageError("无法读取当前存档。请检查浏览器存储后刷新页面。");
  }
});

initSettings();
const formatChance = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 2 });
for (const rarity of rarities) {
  const row = element("tr");
  const heading = element("th", "", rarity);
  heading.scope = "row";
  row.append(heading, ...Object.keys(packs).map(kind => element("td", "", formatChance.format(rarityChance(kind, rarity)))));
  get("odds-rows").append(row);
}
get("open-odds").addEventListener("click", () => get("pack-odds").showModal());
drawPackPattern(get("pack-pattern"));
try {
  const localStore = createStore(localStorage);
  syncState(localStore.load());
  store = localStore;
} catch {
  storageError("无法读取存档。请检查浏览器是否允许此网站使用本地存储，再刷新页面。");
}
render();
