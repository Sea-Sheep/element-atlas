import { formatVersion, releases } from "../data/releases.mjs";

const settingsKey = "element-atlas.settings.v1";
const cachePrefix = "element-atlas.cache.";
const textSizes = ["standard", "large", "largest"];
const defaults = { textSize: "standard", volume: 50 };
let preferences = { ...defaults };
let audio;

function readPreferences(raw) {
  const saved = JSON.parse(raw);
  return {
    textSize: textSizes.includes(saved?.textSize) ? saved.textSize : defaults.textSize,
    volume: Number.isInteger(saved?.volume) && saved.volume >= 0 && saved.volume <= 100
      ? saved.volume : defaults.volume,
  };
}

export function prepareRevealSound() {
  if (!preferences.volume || !window.AudioContext) return;
  try {
    audio ??= new AudioContext();
    if (audio.state !== "running") return audio.resume().catch(() => {});
  } catch {
    // Audio must stay optional when the browser blocks playback.
  }
}

export function playRevealSound(cue) {
  if (!preferences.volume || audio?.state !== "running") return;
  try {
    const start = audio.currentTime;
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    const [from, to, duration, volume] = {
      flip: [440, 659.25, .16, .0013],
      impact: [523.25, 783.99, .26, .0018],
      pulse: [164.81, 130.81, .22, .002],
    }[cue] ?? [523.25, 783.99, .26, .0018];
    tone.type = "sine";
    tone.frequency.setValueAtTime(from, start);
    tone.frequency.setValueAtTime(to, start + .08);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(preferences.volume * volume, start + .02);
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration - .01);
    tone.connect(gain).connect(audio.destination);
    tone.start(start);
    tone.stop(start + duration);
  } catch {
    // Playback failure must leave the game usable.
  }
}

async function clearSiteCache() {
  if (window.caches) {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(cachePrefix)).map(name => caches.delete(name)));
  }

  // Reload this page and its loaded assets into the browser HTTP cache.
  const scope = new URL("../", import.meta.url);
  const resources = [location.href, ...performance.getEntriesByType("resource").map(entry => entry.name)];
  const urls = new Set();
  for (const resource of resources) {
    const url = new URL(resource);
    if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) continue;
    url.hash = "";
    urls.add(url.href);
  }
  await Promise.all([...urls].map(async url => {
    const response = await fetch(url, { cache: "reload", signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`Cache refresh failed: ${response.status}`);
    await response.arrayBuffer();
  }));
}

export function initSettings() {
  const textSize = document.getElementById("text-size");
  const volume = document.getElementById("sound-volume");
  const volumeValue = document.getElementById("volume-value");
  const preview = document.getElementById("preview-sound");
  const status = document.getElementById("preferences-status");

  function renderPreferences() {
    document.documentElement.dataset.textSize = preferences.textSize;
    textSize.value = preferences.textSize;
    volume.value = preferences.volume;
    volumeValue.value = `${preferences.volume}%`;
    preview.disabled = preferences.volume === 0;
  }

  function loadPreferences(raw) {
    try {
      preferences = readPreferences(raw());
      status.textContent = "";
    } catch {
      status.textContent = "无法读取已保存的偏好。";
    }
    renderPreferences();
  }

  function savePreferences() {
    try {
      localStorage.setItem(settingsKey, JSON.stringify(preferences));
      status.textContent = "";
    } catch {
      status.textContent = "偏好仅在当前页面生效，无法保存。";
    }
  }

  loadPreferences(() => localStorage.getItem(settingsKey));
  window.addEventListener("storage", event => {
    if (event.key === settingsKey || event.key === null) loadPreferences(() => event.newValue);
  });
  textSize.addEventListener("change", () => {
    preferences.textSize = textSize.value;
    renderPreferences();
    savePreferences();
  });
  volume.addEventListener("input", () => {
    preferences.volume = volume.valueAsNumber;
    renderPreferences();
  });
  volume.addEventListener("change", savePreferences);
  preview.addEventListener("click", async () => {
    await prepareRevealSound();
    if (audio?.state === "running") playRevealSound();
    else status.textContent = "当前浏览器无法播放音效。";
  });

  const clearCache = document.getElementById("clear-cache");
  const cacheStatus = document.getElementById("cache-status");
  clearCache.addEventListener("click", async () => {
    clearCache.disabled = true;
    cacheStatus.textContent = "正在刷新缓存…";
    try {
      await clearSiteCache();
      cacheStatus.textContent = "缓存已刷新。重新打开页面后将使用更新的资源。";
    } catch {
      cacheStatus.textContent = "缓存刷新未完成，请检查网络后重试。";
    } finally {
      clearCache.disabled = false;
    }
  });

  const build = document.querySelector('meta[name="atlas-build"]').content;
  document.getElementById("app-version").textContent = `v${formatVersion(build)}`;
  const changelog = document.getElementById("changelog");
  for (const release of releases) {
    const entry = document.createElement("article");
    const heading = document.createElement("h4");
    heading.textContent = `v${release.version}`;
    const list = document.createElement("ul");
    for (const change of release.changes) {
      const item = document.createElement("li");
      item.textContent = change;
      list.append(item);
    }
    entry.append(heading, list);
    changelog.append(entry);
  }
}
