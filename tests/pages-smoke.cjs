const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright');

const url = process.env.PAGES_URL;
const saveKey = 'element-atlas.packs.v1';

function trackErrors(page) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });
  page.on('requestfailed', request => errors.push(`${request.failure().errorText} ${request.url()}`));
  return errors;
}

async function openSite(page) {
  const response = await page.goto(url, { waitUntil: 'load' });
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

async function main() {
  assert.ok(url, 'Set PAGES_URL to the site to verify.');
  const browser = await chromium.launch({ executablePath: process.env.PAGES_CHROMIUM });
  try {
    const desktop = await browser.newPage({ viewport: { width: 1366, height: 850 } });
    const desktopErrors = trackErrors(desktop);
    await openSite(desktop);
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
    await desktop.reload();
    assert.equal(await revealedCard(desktop), name);
    await desktop.locator('#atlas-view').click();
    await desktop.locator('#atlas-cards').getByText(name, { exact: true }).waitFor();
    assert.deepEqual(desktopErrors, []);

    const mobile = await browser.newPage({ ...devices['iPhone 13'], reducedMotion: 'reduce' });
    const mobileErrors = trackErrors(mobile);
    await openSite(mobile);
    await mobile.locator('#primary').tap();
    await revealedCard(mobile);
    assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.deepEqual(mobileErrors, []);

    console.log(JSON.stringify({ url, desktop: 'passed', mobileTouch: 'passed', resources }, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
