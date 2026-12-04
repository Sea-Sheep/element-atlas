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
  await page.locator('#primary:enabled, #result-screen:not([hidden])').first().waitFor();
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
  await page.locator('#next-pack').click();
  await page.locator('#primary').press('Enter');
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
  const action = touch ? 'tap' : 'click';
  if (await page.locator('#result-screen').isVisible()) await page.locator('#result-back')[action]();
  await page.locator('#open-odds')[action]();
  const dialog = page.getByRole('dialog', { name: '卡包说明' });
  await dialog.waitFor();
  const odds = () => dialog.locator('tbody td').allTextContents();
  assert.deepEqual(await odds(), ['56%', '28%', '10%', '5%', '1%']);
  assert.match(await dialog.locator('#pack-meta').textContent(), /免费常驻/);
  await dialog.locator('#pack-lookup').selectOption('esters');
  assert.deepEqual(await odds(), ['56.57%', '28.28%', '10.1%', '5.05%', '0%']);
  assert.match(await dialog.locator('#pack-meta').textContent(), /31 种/);
  await dialog.locator('#pack-lookup').selectOption('stellar');
  assert.deepEqual(await odds(), ['0%', '0%', '0%', '88%', '12%']);
  assert.match(await dialog.locator('#pack-acquisition').textContent(), /十包补给 0\.15%.*下一级奖励 0\.15%/);
  assert.ok(await dialog.evaluate(element => {
    const { left, right } = element.getBoundingClientRect();
    return left >= 0 && right <= innerWidth && element.scrollWidth === element.clientWidth;
  }));
  if (touch) await dialog.getByRole('button', { name: '关闭卡包说明' }).tap();
  else await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
}

async function checkStructure(canvas) {
  await canvas.scrollIntoViewIfNeeded();
  await canvas.evaluate(async node => {
    const { width, height } = node;
    const context = node.getContext('2d');
    for (let attempt = 0; attempt < 120; attempt++) {
      const pixels = context.getImageData(0, 0, width, height).data;
      const painted = [];
      for (let index = 3; index < pixels.length; index += 4) if (pixels[index]) painted.push((index - 3) / 4);
      if (painted.length > 100) {
        if (painted.some(index => index % width < 2 || index % width >= width - 2 ||
            Math.floor(index / width) < 2 || Math.floor(index / width) >= height - 2)) {
          throw new Error(`Structure extends to the canvas edge: ${node.getAttribute('aria-label')}`);
        }
        return;
      }
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    throw new Error('Structure canvas remained blank');
  });
}

async function checkCollectionExpansion(page, touch) {
  const action = touch ? 'tap' : 'click';
  // Pause between clicks only through app state conditions, so reduced-motion and animated paths both run.
  await page.evaluate(key => localStorage.setItem(key, JSON.stringify({
    version: 2, collection: { 201: 1, 302: 1, 305: 1, 329: 1, 100422: 1 },
    experience: 95, stock: {}, pending: null, basicOpened: 9, awards: {}, last: null,
    firstSources: {}, completedReactions: {},
  })), saveKey);
  await page.addInitScript(() => { Math.random = () => 0; });
  await page.reload();
  await page.locator('#primary:enabled').waitFor();
  assert.equal(await page.locator('#inventory').isVisible(), false);
  await page.locator('#open-level-odds')[action]();
  const reward = page.getByRole('dialog', { name: '等级奖励' });
  assert.match(await reward.locator('#next-level').textContent(), /Lv\. 2/);
  assert.deepEqual(await reward.getByRole('row', { name: '炼金包 8% 8%' }).locator('td').allTextContents(), ['8%', '8%']);
  await reward.getByRole('button', { name: '关闭等级奖励' })[action]();
  if (touch) await page.locator('#primary').tap();
  else await page.locator('#primary').press('Enter');
  await page.locator('#result').waitFor();
  assert.match(await page.locator('#result').textContent(), /经验 \+5.*酯类包 ×1/);
  assert.match(await page.locator('#result').textContent(), /随机补给 · 酯类包 ×1/);
  await page.reload();
  assert.match(await page.locator('#result').textContent(), /随机补给 · 酯类包 ×1/);
  await page.locator('#result-back')[action]();
  assert.equal(await page.locator('#collection-level').textContent(), '2');
  assert.equal(await page.locator('#level-experience').textContent(), '0 / 100 经验');
  await page.locator('#pack-detail-esters')[action]();
  assert.equal(await page.locator('#pack-lookup').inputValue(), 'esters');
  assert.match(await page.locator('#pack-discovery').textContent(), /97\.9%/);
  await page.getByRole('button', { name: '关闭卡包说明' })[action]();
  await page.locator('#pack-select-esters')[action]();
  assert.equal(await page.locator('#free-pack').isVisible(), true);
  for (let opened = 0; opened < 2; opened++) {
    if (touch) await page.locator('#primary').tap();
    else await page.locator('#primary').press('Enter');
    await page.locator('#next-pack').click();
  }
  await page.locator('#inventory').waitFor({ state: 'hidden' });
  assert.match(await page.locator('#action-label').textContent(), /^免费开基础包/);
  const save = await readGameSave(page);
  assert.deepEqual(save.stock, {});
  assert.equal(save.basicOpened, 10);
  assert.equal(save.experience, 110);

  await page.locator('#atlas-view')[action]();
  assert.match(await page.locator('#atlas-page').textContent(), /^1 \/ \d+ 页 · 1\d{3} 种$/);
  assert.equal(await page.locator('#atlas-cards article').count(), 24);
  await page.locator('#atlas-next')[action]();
  assert.match(await page.locator('#atlas-page').textContent(), /^2 \//);
  await page.locator('#atlas-category').selectOption('element');
  assert.match(await page.locator('#atlas-page').textContent(), /^1 \//);
  await page.locator('#atlas-ownership').selectOption('owned');
  assert.equal(await page.locator('#atlas-cards article').count(), 2);
  await page.locator('#atlas-category').selectOption('');
  for (const id of [201, 302, 305, 329, 100422]) {
    await checkStructure(page.locator(`canvas[data-diagram="${id}"]`));
  }
  await page.locator('article').filter({ has: page.locator('canvas[data-diagram="100422"]') })
    .getByRole('button', { name: '物质详情' })[action]();
  await checkStructure(page.locator('#detail-card canvas'));
  assert.match(await page.locator('#detail-card').textContent(), /CAS.*ChEBI:422.*中国现有化学物质名录/s);
  await page.locator('#card-detail form button')[action]();
  if (touch) assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
}

async function checkConcurrentReveal(browser, siteUrl) {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  try {
    const first = await context.newPage();
    const second = await context.newPage();
    await openSite(first, siteUrl);
    await first.evaluate(key => localStorage.setItem(key, JSON.stringify({
      version: 1, collection: {}, pending: { kind: 'family', id: 101 },
      basicOpened: 10, familyStock: 1, awards: {}, last: null,
    })), saveKey);
    await first.reload();
    await openSite(second, siteUrl);
    await first.locator('#primary:enabled').waitFor();
    assert.equal(await first.locator('#action-label').textContent(), '继续揭晓');
    assert.deepEqual((await readGameSave(second)).pending, { kind: 'esters', id: 101 });
    await first.evaluate(key => new Promise(entered => {
      navigator.locks.request(key, () => new Promise(release => {
        window.releaseSaveLock = release;
        entered();
      }));
    }), saveKey);
    await Promise.all([first.locator('#primary').click(), second.locator('#primary').click()]);
    await first.waitForFunction(async key => (await navigator.locks.query()).pending.filter(lock => lock.name === key).length >= 2, saveKey);
    await first.evaluate(() => window.releaseSaveLock());
    await Promise.all([revealedCard(first), revealedCard(second)]);
    const saved = await readGameSave(first);
    assert.equal(saved.version, 2);
    assert.equal(saved.experience, 5);
    assert.equal(saved.basicOpened, 10);
    assert.deepEqual(saved.stock, {});
    assert.deepEqual(saved.collection, { 101: 1 });
  } finally {
    await context.close();
  }
}

async function checkTearGesture(browser, siteUrl, touch) {
  const page = await browser.newPage(touch
    ? { ...devices['iPhone 13'], reducedMotion: 'no-preference' }
    : { viewport: { width: 1366, height: 900 }, reducedMotion: 'no-preference' });
  try {
    await page.addInitScript(() => { Math.random = () => 0; });
    await openSite(page, siteUrl);
    const box = await page.locator('#primary').boundingBox();
    const x = Math.round(box.x + box.width * .28);
    const y = Math.round(box.y + box.height * .2);
    const cdp = touch ? await page.context().newCDPSession(page) : null;
    const finger = (type, offset = 0) => cdp.send('Input.dispatchTouchEvent', {
      type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + offset, y }],
    });
    const down = touch ? () => finger('touchStart') : () => page.mouse.move(x, y).then(() => page.mouse.down());
    const move = touch ? offset => finger('touchMove', offset) : offset => page.mouse.move(x + offset, y);
    const up = touch ? () => finger('touchEnd') : () => page.mouse.up();
    const tear = () => page.locator('#stage').evaluate(stage => Number(stage.style.getPropertyValue('--tear')));
    await down();
    await move(65);
    assert.ok(await tear() > .2 && await tear() < .8);
    await up();
    await page.waitForFunction(() => Number(document.querySelector('#stage').style.getPropertyValue('--tear')) === 0);
    assert.equal(await readGameSave(page), null);
    await down();
    await move(170);
    await page.locator('#stage.is-torn').waitFor();
    await up();
    await revealedCard(page);
    await page.locator('#next-pack').waitFor();
    assert.equal((await readGameSave(page)).basicOpened, 1);
  } finally {
    await page.close();
  }
}

async function checkCeremony(browser, siteUrl, rarity, roll, arrival, ready) {
  const page = await browser.newPage({ reducedMotion: 'no-preference' });
  try {
    await page.addInitScript(value => { Math.random = () => value; }, roll);
    await openSite(page, siteUrl);
    await page.clock.install();
    await page.clock.pauseAt(new Date(Date.now() + 100));
    await page.locator('#primary').press('Enter');
    await page.locator('#stage.is-tearing').waitFor();
    await page.clock.runFor(1290);
    await page.locator('#result-screen').waitFor();
    const card = page.locator('#result');
    const next = page.locator('#next-pack');
    assert.equal(await card.getAttribute('data-rarity'), rarity);
    assert.equal(await card.isVisible(), arrival === 0);
    assert.equal(await next.isVisible(), false);
    let elapsed = 0;
    if (arrival) {
      await page.clock.runFor(arrival - 140);
      assert.equal(await card.isVisible(), false);
      await page.clock.runFor(180);
      elapsed = arrival + 40;
      assert.equal(await card.isVisible(), true);
    }
    if (rarity === 'UR') {
      assert.equal(await card.evaluate(node => node.classList.contains('is-foiled')), true);
      await page.clock.runFor(5200 - elapsed);
      elapsed = 5200;
      assert.equal(await card.evaluate(node => node.classList.contains('is-unfoiling')), true);
    }
    await page.clock.runFor(ready - 140 - elapsed);
    assert.equal(await next.isVisible(), false);
    await page.clock.runFor(180);
    assert.equal(await next.isVisible(), true);
  } finally {
    await page.close();
  }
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
  assert.equal(await page.locator('#lab-quest').count(), 0);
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
  await checkStructure(page.getByRole('img', { name: /金的结构图，面心立方晶胞/ }));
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
  assert.equal(await page.locator('#lab-quest').count(), 0);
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
    await desktop.locator('#primary').press('Enter');
    await desktop.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.pending, saveKey);
    await desktop.reload();
    await desktop.locator('#primary:enabled').waitFor();
    assert.equal(await desktop.locator('#action-label').textContent(), '继续揭晓');
    await desktop.locator('#primary').press('Enter');
    const name = await revealedCard(desktop);
    await desktop.waitForFunction(() => window.playedTones === 1);
    await desktop.clock.resume();
    await desktop.reload();
    assert.equal(await revealedCard(desktop), name);
    await desktop.locator('#atlas-view').click();
    await desktop.locator('#atlas-ownership').selectOption('owned');
    await desktop.locator('#atlas-cards').getByText(name, { exact: true }).waitFor();
    await checkSettings(desktop, name, siteUrl);
    await checkDesktopLab(desktop);
    await checkCollectionExpansion(desktop, false);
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
    await checkCollectionExpansion(mobile, true);
    assert.deepEqual(mobileErrors, []);
    await checkConcurrentReveal(browser, siteUrl);
    await checkTearGesture(browser, siteUrl, false);
    await checkTearGesture(browser, siteUrl, true);
    for (const [rarity, roll, arrival, ready] of [
      ['N', 0, 0, 650], ['R', .6, 0, 1250], ['SR', .9, 700, 2600],
      ['SSR', .96, 2600, 4700], ['UR', .995, 4000, 7000],
    ]) {
      await checkCeremony(browser, siteUrl, rarity, roll, arrival, ready);
    }

    console.log(JSON.stringify({ url, version, desktop: 'passed', mobileTouch: 'passed', odds: 'passed', settings: 'passed',
      lab: 'passed', collection: 'passed', concurrentReveal: 'passed', tearGesture: 'passed', ceremonies: 'passed', resources }, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
