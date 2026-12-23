import { expect, loadCatalog, playToEnd, skipIntro, test } from './helpers.ts';

test('appearance follows the device, then respects an explicit choice on reload', async ({ page }) => {
  const root = page.locator('html');
  const bar = page.locator('meta[name="theme-color"]');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/#/welcome');
  await expect(page.getByRole('button', { name: 'Hellmodus einschalten' })).toBeVisible();
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(bar).toHaveAttribute('content', '#06070d');

  await page.emulateMedia({ colorScheme: 'light' });
  await expect(root).toHaveAttribute('data-theme', 'light');
  await expect(bar).toHaveAttribute('content', '#fafafe');
  await page.getByRole('button', { name: 'Dunkelmodus einschalten' }).click();
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Hellmodus einschalten' })).toBeVisible();
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(bar).toHaveAttribute('content', '#06070d');
});

test('public samples load on demand and leave progress and AI consent untouched', async ({ page, request }) => {
  const cat = await loadCatalog(request);
  const math = cat.concepts[cat.groups['math.fractions.parts'][0]];
  const topicRequests: string[] = [];
  const privateRequests: string[] = [];
  page.on('request', (req) => {
    const path = new URL(req.url()).pathname;
    if (path.includes('/topics/')) topicRequests.push(path);
    if (/\/v1\/(tutor|guide|sync|voice|report)/.test(path)) privateRequests.push(path);
  });
  await page.goto('/#/welcome');
  const samples = page.getByRole('region', { name: 'Einfach ausprobieren' }).getByRole('link');
  await expect(samples).toHaveCount(10);
  expect(topicRequests).toEqual([]);
  const settings = () => page.evaluate(() => JSON.parse(localStorage.getItem('lumen.settings.v1')!));
  const before = await settings();
  await samples.filter({ hasText: math.title }).click();
  await expect(page).toHaveURL(/#\/welcome\/math$/);
  await skipIntro(page);
  await page.getByRole('button', { name: 'Frag Lux' }).first().click();
  await expect(page.getByRole('dialog')).toContainText('Hinweise aus der Lektion');
  await page.keyboard.press('Escape');
  expect(await playToEnd(page)).toBe(math.problems);
  await expect(page.getByRole('heading', { name: 'Probelektion geschafft!' })).toBeFocused();
  expect(topicRequests).toHaveLength(1);
  expect(privateRequests).toEqual([]);
  expect(await settings()).toEqual(before);
  const count = await page.evaluate(() => new Promise<number>((resolve, reject) => {
    const db = indexedDB.open('lumen');
    db.onerror = () => reject(db.error);
    db.onsuccess = () => {
      const events = db.result.transaction('events').objectStore('events').count();
      events.onsuccess = () => resolve(events.result);
      events.onerror = () => reject(events.error);
      db.result.close();
    };
  }));
  expect(count).toBe(0);
  await page.getByRole('button', { name: 'Lernpfad einrichten' }).click();
  await expect(page.getByRole('button', { name: /Mathematik/ })).toHaveAttribute('aria-pressed', 'true');
});

test('a malformed deep link falls back to the welcome screen', async ({ page }) => {
  await page.goto('/#/welcome/%E0%A4%A');
  await expect(page.getByRole('button', { name: 'Kostenlos starten' })).toBeVisible();
});

test.describe('installed app', () => {
  test.use({ serviceWorkers: 'allow' });

  test('a previously unopened sample and the chosen theme work offline', async ({ page, context }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/#/welcome');
    await page.getByRole('button', { name: 'Dunkelmodus einschalten' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.getByRole('link', { name: /Physik/ }).click();
    await expect(page.locator('.lesson-stage')).toBeVisible();
    await page.getByRole('button', { name: 'Lektion verlassen' }).click();
    await expect(page).toHaveURL(/#\/welcome$/);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Hellmodus einschalten' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('link', { name: /Mathematik/ }).click();
    await expect(page.locator('.lesson-stage')).toBeVisible();
    await expect(page.locator('.lesson-crumb')).toContainText('Probelektion');
  });
});
