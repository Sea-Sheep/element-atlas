const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright');

const url = process.env.PAGES_URL;
const version = process.env.PAGES_VERSION;
const saveKey = 'element-atlas.packs.v1';
const settingsKey = 'element-atlas.settings.v1';

function trackErrors(page) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });
  page.on('requestfailed', request => errors.push(`${request.failure().errorText} ${request.url()}`));
  return errors;
}

async function deploymentUrl(page) {
  const target = new URL(url);
  if (!version || target.hostname === '127.0.0.1' || target.hostname === 'localhost') return url;
  const build = version.split('+build.')[1];
  for (let attempt = 0; attempt < 12; attempt += 1) {
    target.searchParams.set('pages-check', `${build}-${Date.now()}`);
    const response = await page.request.get(target.href, { timeout: 15000 });
    const ready = response.ok() && (await response.text()).includes(`name="atlas-build" content="${build}"`);
    await response.dispose();
    if (ready) return target.href;
    if (attempt < 11) await new Promise(resolve => setTimeout(resolve, 5000));
  }
  throw new Error(`Pages did not serve build ${build} at ${url}`);
}

async function openSite(page, siteUrl) {
  const response = await page.goto(siteUrl, { waitUntil: 'load' });
  assert.equal(response.status(), 200);
  await page.locator('#primary:enabled').waitFor();
}

async function revealedCard(page) {
  await page.locator('#result').waitFor();
  const name = await page.locator('#result h4').textContent();
  assert.ok(name?.trim());
  assert.equal(await page.locator('#total-count').textContent(), '1');
  return name;
}

async function checkSettings(page, name, siteUrl) {
  const settingsButton = page.locator('#settings-view');
  const textSize = page.locator('#text-size');
  const volume = page.locator('#sound-volume');
  const preview = page.locator('#preview-sound');
  const soundCount = () => page.evaluate(() => window.playedTones);
  await settingsButton.click();
  assert.equal(await settingsButton.getAttribute('aria-current'), 'page');
  assert.equal(await page.locator('#atlas').isVisible(), false);
  const latest = await page.locator('#changelog h4').first().textContent();
  assert.equal(await page.locator('#app-version').textContent(), version ? `v${version}` : latest);
  assert.ok(await page.locator('#changelog li').count() > 0);

  const originalSize = await page.locator('#settings-title').evaluate(node => parseFloat(getComputedStyle(node).fontSize));
  await textSize.selectOption('largest');
  assert.equal(await page.locator('#settings-title').evaluate(node => parseFloat(getComputedStyle(node).fontSize)), originalSize * 1.25);
  const originalTones = await soundCount();
  await preview.click();
  await page.waitForFunction(before => window.playedTones === before + 1, originalTones);
  await volume.press('Home');
  assert.equal(await volume.inputValue(), '0');
  assert.equal(await page.locator('#volume-value').textContent(), '0%');
  assert.equal(await preview.isDisabled(), true);

  await page.reload();
  await settingsButton.click();
  assert.equal(await textSize.inputValue(), 'largest');
  assert.equal(await volume.inputValue(), '0');
  const snapshot = await page.evaluate(keys => keys.map(key => localStorage.getItem(key)), [saveKey, settingsKey]);
  await page.evaluate(async () => {
    await caches.open('element-atlas.cache.smoke');
    await caches.open('another-app.cache.smoke');
  });
  const refresh = page.waitForRequest(request => request.url() === siteUrl && request.resourceType() === 'fetch');
  await page.locator('#clear-cache').click();
  await refresh;
  await page.getByText('缓存已刷新。', { exact: false }).waitFor();
  assert.deepEqual(await page.evaluate(() => caches.keys()), ['another-app.cache.smoke']);
  assert.deepEqual(await page.evaluate(keys => keys.map(key => localStorage.getItem(key)), [saveKey, settingsKey]), snapshot);

  await page.locator('#open-view').click();
  assert.equal(await revealedCard(page), name);
  const mutedTones = await soundCount();
  await page.locator('#primary').click();
  await page.waitForFunction(() => document.getElementById('total-count').textContent === '2');
  assert.equal(await soundCount(), mutedTones);
}

async function loadCollection(page, collection) {
  await page.evaluate(({ key, collection }) => {
    localStorage.setItem(key, JSON.stringify({
      version: 1, collection, pending: null, basicOpened: 0, familyStock: 0, awards: {}, last: null,
    }));
  }, { key: saveKey, collection });
  await page.reload();
}

async function readGameSave(page) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key)), saveKey);
}

async function checkOdds(page, touch) {
  const trigger = page.getByRole('button', { name: '查看卡包稀有度出率' });
  if (touch) await trigger.tap();
  else await trigger.click();
  const dialog = page.getByRole('dialog', { name: '稀有度出率' });
  await dialog.waitFor();
  assert.deepEqual(await dialog.locator('tbody tr').evaluateAll(rows =>
    rows.map(row => Array.from(row.cells, cell => cell.textContent))), [
    ['N', '56%', '66.67%'],
    ['R', '28%', '33.33%'],
    ['SR', '10%', '0%'],
    ['SSR', '5%', '0%'],
    ['UR', '1%', '0%'],
  ]);
  assert.ok(await dialog.evaluate(element => {
    const { left, right } = element.getBoundingClientRect();
    return left >= 0 && right <= innerWidth && element.scrollWidth === element.clientWidth;
  }));
  if (touch) await dialog.getByRole('button', { name: '关闭出率表' }).tap();
  else await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
}

async function checkDesktopLab(page) {
  await loadCollection(page, { 201: 1, 303: 1, 304: 1, 307: 1, 310: 2 });
  await page.locator('#atlas-view').click();
  await page.getByRole('button', { name: '查看水可做的实验', exact: true }).click();
  assert.equal(await page.locator('#lab-filter').isVisible(), true);
  assert.equal(await page.locator('.lab-type').count(), 6);
  assert.equal(await page.locator('#lab-reactions').isVisible(), false);
  await page.locator('[data-type="heating"]').click();
  await page.getByText('此类型暂无可用配方。').waitFor();
  await page.getByRole('button', { name: '显示全部' }).click();
  await page.locator('[data-type="heating"]').click();
  assert.deepEqual(await page.locator('.lab-reaction strong').allTextContents(), ['煅烧碳酸钙']);
  await page.locator('#lab-back').click();
  await page.locator('[data-type="electrolysis"]').click();
  assert.equal(await page.locator('.lab-reaction').count(), 1);
  assert.equal(await page.locator('[data-reaction="1"] .lab-done').count(), 0);
  await page.locator('[data-reaction="1"]').click();
  assert.equal(await page.locator('.lab-equation').textContent(), '2H₂O → ? + O₂');
  assert.equal(await page.locator('[data-product="309"]').textContent(), '?');
  assert.equal(await page.locator('#run-experiment').isDisabled(), true);
  await page.locator('[data-card="201"]').dragTo(page.locator('[data-slot="201"]'));
  await page.locator('#run-experiment:enabled').click();
  await page.locator('.lab-result').waitFor();
  assert.equal(await page.locator('[data-reaction="1"] .lab-done').textContent(), '已完成');
  assert.equal(await page.locator('.lab-equation').textContent(), '2H₂O → 2H₂ + O₂');
  await page.getByRole('button', { name: '继续 · 催化合成' }).click();
  assert.equal(await page.locator('.lab-equation').textContent(), 'N₂ + 3H₂ ⇌ ?');
  await page.locator('[data-card="303"]').click();
  await page.locator('[data-slot="307"]').click();
  assert.equal(await page.locator('[data-slot="307"].is-filled').count(), 0);
  await page.locator('[data-slot="303"]').click();
  await page.locator('[data-card="309"]').dragTo(page.locator('[data-slot="309"]'));
  assert.equal(await page.locator('#run-experiment').isDisabled(), true);
  await page.locator('[data-card="307"]').dragTo(page.locator('.lab-catalyst [data-slot="307"]'));
  await page.locator('#run-experiment:enabled').click();
  await page.locator('.lab-result').waitFor();
  assert.equal(await page.locator('.lab-equation').textContent(), 'N₂ + 3H₂ ⇌ 2NH₃');
  await page.locator('#atlas-view').click();
  await page.locator('#atlas-cards').getByText('首次发现 · 电解水', { exact: true }).waitFor();
  await page.reload();
  await page.locator('#lab-view').click();
  assert.equal(await page.locator('[data-type="electrolysis"] .lab-done').textContent(), '1 项已完成');
  await page.locator('[data-type="electrolysis"]').click();
  assert.equal(await page.locator('[data-reaction="1"] .lab-done').textContent(), '已完成');
  await page.locator('[data-reaction="1"]').click();
  assert.equal(await page.locator('.lab-equation').textContent(), '2H₂O → 2H₂ + O₂');
  assert.equal(await page.locator('.lab-bench-heading .lab-done').textContent(), '已完成');
  const saved = await readGameSave(page);
  assert.deepEqual(saved.collection, { 201: 1, 303: 1, 304: 1, 307: 1, 309: 1, 310: 2, 311: 1 });
  assert.deepEqual(saved.completedReactions, { 1: true, 2: true });
  await page.locator('#settings-view').click();
  await page.locator('#clear-cache').click();
  await page.getByText('缓存已刷新。', { exact: false }).waitFor();
  assert.deepEqual(await readGameSave(page), saved);
}

async function checkMobileLab(page) {
  await loadCollection(page, { 326: 1, 328: 1, 329: 1 });
  await page.locator('#lab-view').tap();
  assert.equal(await page.locator('#lab-quest').textContent(), '第一锭金 · 制取 Au');
  await page.locator('[data-type="solution"]').tap();
  await page.locator('[data-reaction="18"]').tap();
  assert.equal(await page.locator('.lab-equation').textContent(), '2Na[AuCl₄] + 3H₂C₂O₄ → 2Au↓ + ? + ? + ?');
  for (const id of [328, 326]) {
    await page.locator(`[data-card="${id}"]`).tap();
    await page.locator(`[data-slot="${id}"]`).tap();
  }
  await page.locator('#run-experiment:enabled').tap();
  await page.getByRole('heading', { name: '第一锭金 · 主线完成' }).waitFor();
  assert.equal(await page.locator('.lab-equation').textContent(), '2Na[AuCl₄] + 3H₂C₂O₄ → 2Au↓ + 6CO₂ + 2NaCl + 6HCl');
  assert.equal(await page.locator('[data-product="329"] small').textContent(), 'Au');
  assert.equal(await page.locator('[data-product="329"] .gold-ingot').isVisible(), true);
  assert.equal(await page.locator('[data-product="329"] .gold-powder').isVisible(), false);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  const saved = await readGameSave(page);
  assert.equal(saved.collection[329], 1);
  assert.equal(saved.firstSources[330], 18);
  await page.getByRole('button', { name: '再做一次' }).tap();
  for (const id of [328, 326]) {
    await page.locator(`[data-card="${id}"]`).tap();
    await page.locator(`[data-slot="${id}"]`).tap();
  }
  await page.locator('#run-experiment:enabled').tap();
  await page.getByRole('heading', { name: '实验完成', exact: true }).waitFor();
  assert.deepEqual(await readGameSave(page), saved);
  await page.reload();
  await page.locator('#lab-view').tap();
  assert.equal(await page.locator('#lab-quest').textContent(), '第一锭金 · 已完成');
  await page.locator('[data-type="solution"]').tap();
  assert.equal(await page.locator('[data-reaction="18"] .lab-done').textContent(), '已完成');
}

async function main() {
  assert.ok(url, 'Set PAGES_URL to the site to verify.');
  const browser = await chromium.launch({ executablePath: process.env.PAGES_CHROMIUM });
  try {
    const desktop = await browser.newPage({ viewport: { width: 1366, height: 850 } });
    await desktop.addInitScript(() => {
      window.playedTones = 0;
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...args) {
        start.apply(this, args);
        window.playedTones += 1;
      };
    });
    const siteUrl = await deploymentUrl(desktop);
    const desktopErrors = trackErrors(desktop);
    await openSite(desktop, siteUrl);
    await checkOdds(desktop, false);
    const resources = await desktop.evaluate(() => [
      ...performance.getEntriesByType('navigation'),
      ...performance.getEntriesByType('resource'),
    ].map(entry => ({
      path: new URL(entry.name).pathname,
      transferBytes: entry.transferSize,
      encodedBodyBytes: entry.encodedBodySize,
    })));
    assert.ok(resources.some(resource => resource.path.endsWith('/src/style.css') && resource.encodedBodyBytes > 0));
    assert.ok(resources.some(resource => resource.path.endsWith('/data/atlas.mjs') && resource.encodedBodyBytes > 0));

    await desktop.clock.install();
    await desktop.clock.pauseAt(new Date(Date.now() + 1000));
    await desktop.locator('#primary').click();
    await desktop.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.pending, saveKey);
    await desktop.reload();
    await desktop.locator('#primary:enabled').waitFor();
    assert.equal(await desktop.locator('#action-label').textContent(), '继续揭晓');
    await desktop.locator('#primary').click();
    const name = await revealedCard(desktop);
    await desktop.waitForFunction(() => window.playedTones === 1);
    await desktop.clock.resume();
    await desktop.reload();
    assert.equal(await revealedCard(desktop), name);
    await desktop.locator('#atlas-view').click();
    await desktop.locator('#atlas-cards').getByText(name, { exact: true }).waitFor();
    await checkSettings(desktop, name, siteUrl);
    await checkDesktopLab(desktop);
    assert.deepEqual(desktopErrors, []);

    const mobile = await browser.newPage({ ...devices['iPhone 13'], reducedMotion: 'reduce' });
    const mobileErrors = trackErrors(mobile);
    await openSite(mobile, siteUrl);
    await mobile.locator('#primary').tap();
    await revealedCard(mobile);
    assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 390);
    await mobile.locator('#settings-view').tap();
    await mobile.locator('#text-size').selectOption('largest');
    await mobile.setViewportSize({ width: 320, height: 700 });
    assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 320);
    await mobile.locator('#open-view').tap();
    const resultFits = await mobile.locator('#result').evaluate(card => {
      const stage = card.parentElement.getBoundingClientRect();
      const { top, bottom } = card.getBoundingClientRect();
      return top >= stage.top && bottom <= stage.bottom;
    });
    assert.equal(resultFits, true);
    await checkOdds(mobile, true);
    await checkMobileLab(mobile);
    assert.deepEqual(mobileErrors, []);

    console.log(JSON.stringify({ url, version, desktop: 'passed', mobileTouch: 'passed', odds: 'passed', settings: 'passed', lab: 'passed', resources }, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
