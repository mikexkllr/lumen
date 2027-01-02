import { apiAccount, expect, loadCatalog, openSignedIn, playToEnd, signInWithEmail, test, uniqueEmail } from './helpers.ts';

test('world path, sources and progress survive a change of language', async ({ page, request }) => {
  const { token } = await apiAccount(request, uniqueEmail('world'));
  await openSignedIn(page, token);
  await page.goto('/#/discover/world');
  await expect(page.getByRole('heading', { name: 'Wie die Welt funktioniert' })).toBeVisible();
  await expect(page.locator('.road-course')).toHaveCount(6);
  await page.locator('a[href="#/topic/world.systems"]').click();
  const sources = page.locator('.lesson-sources');
  await sources.locator('summary').click();
  await expect(sources).toContainText('China und das Vorbild Singapur');
  await expect(sources.locator('a[href*="pmo.gov.sg"]')).toBeVisible();
  await expect(sources.locator('a[href*="mergers/overview"]')).toBeVisible();

  const cat = await loadCatalog(request);
  const id = cat.groups['world.banks.credit'][0];
  await page.goto('/#/learn/' + id);
  await expect(page.locator('.lesson-stage')).toBeVisible();
  expect(await playToEnd(page)).toBe(cat.concepts[id].problems);
  await page.goto('/#/settings/look');
  await page.getByRole('combobox', { name: 'Sprache' }).selectOption('it');
  await expect(page.locator('html')).toHaveAttribute('lang', 'it');
  await page.goto('/#/topic/world.banks');
  await expect(page.locator('.topic-head .progress-bar')).toHaveAttribute('aria-valuenow', '1');
  await expect(page.locator('main')).toContainText('Come si crea la moneta?');
});

test.describe('language packs offline', () => {
  test.use({ serviceWorkers: 'allow' });
  test('a previously unopened pack includes both native content and English fallback', async ({ page, context }) => {
    await page.goto('/#/welcome');
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    const select = page.getByRole('combobox');
    await select.selectOption('es');
    const world = page.locator('a[href="#/welcome/world"]');
    await expect(world).toContainText('¿Cómo se crea el dinero?');
    await world.click();
    await expect(page.locator('.lesson')).toHaveAttribute('lang', 'es');
    await page.getByRole('button', { name: 'Descubrir Sol' }).click();
    await page.getByRole('button', { name: 'Descubrir Banco' }).click();
    await expect(page.locator('.lesson-stage')).toContainText('Adquiere el derecho');
    await page.getByRole('button', { name: 'Salir de la lección' }).click();
    await select.selectOption('ja');
    await expect(world).toContainText('お金はどう生まれる？');
    await page.reload();
    await expect(select).toHaveValue('ja');
    await world.click();
    await expect(page.locator('.lesson')).toHaveAttribute('lang', 'ja');
    await page.goto('/#/welcome/math');
    await expect(page.locator('.lesson')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  });
});

test('the dollar lab responds to the hedge slider and grades the actual invoice', async ({ request, page }) => {
  const { token } = await apiAccount(request, uniqueEmail('lab'));
  const cat = await loadCatalog(request);
  await openSignedIn(page, token);
  await page.goto('/#/learn/' + cat.groups['world.global.lab'][0]);
  const hedge = page.getByRole('slider', { name: 'Abgesichert' });
  await expect(page.getByRole('slider', { name: 'Dollarpreis' })).toBeVisible();
  await hedge.press('End');
  await expect(page.locator('.sim-read .v').last()).toContainText('850');
  await page.getByRole('button', { name: /^Los geht/ }).click();
  await expect(page.getByRole('slider', { name: 'Dollarpreis' })).toHaveCount(0);
  await expect(hedge).toHaveValue('0');
  for (let i = 0; i < 7; i++) await hedge.press('ArrowRight');
  await expect(page.locator('.sim-read .v').last()).toContainText('940');
  await page.getByRole('button', { name: 'Prüfen' }).click();
  await expect(page.locator('.lesson')).toContainText('595 €');
  await expect(page.getByRole('button', { name: 'Weiter', exact: true })).toBeVisible();
});

test('choosing the world path in onboarding starts with banks', async ({ request, page }) => {
  await page.goto('/#/onboarding');
  await page.locator('button[data-area="world"]').click();
  const next = page.getByRole('button', { name: 'Weiter', exact: true });
  await next.click();
  await page.getByRole('radio', { name: /Aus Neugier/ }).click();
  await next.click();
  await next.click();
  await page.getByRole('radio', { name: '16 oder älter' }).click();
  await next.click();
  await signInWithEmail(page, request, uniqueEmail('world-onboarding'));
  await page.getByLabel('Anzeigename').fill('Sol');
  await next.click();
  await page.getByRole('button', { name: 'Mit der ersten Lektion beginnen' }).click();
  await page.getByRole('button', { name: 'Starten' }).click();
  await expect(page.locator('.intro-title')).toHaveText('Wie entsteht Geld?');
});

test('all offered languages fit the compact welcome page and lead with a local sample', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto('/#/welcome');
  const menu = page.getByRole('combobox');
  await expect(menu).toBeAttached();
  const locales = await menu.locator('option').evaluateAll((options) => options.map((o) => (o as HTMLOptionElement).value));
  expect(locales).toContain('ga');
  await page.evaluate(() => document.fonts.ready);
  for (const locale of locales) {
    await menu.selectOption(locale);
    await expect(page.locator('.sample-name').first()).toHaveAttribute('lang', locale);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, locale).toBeLessThanOrEqual(1);
  }
});

test('experiment and worked examples leave the graded task untouched', async ({ request, page }) => {
  const { token } = await apiAccount(request, uniqueEmail('worked'));
  await openSignedIn(page, token);
  const cat = await loadCatalog(request);
  await page.goto('/#/learn/' + cat.groups['world.banks.credit'][0]);
  await page.getByRole('button', { name: /^Los geht/ }).click();
  await page.getByRole('button', { name: /Guthaben und Schulden/ }).click();
  await page.getByRole('button', { name: 'Prüfen' }).click();
  const next = page.getByRole('button', { name: 'Weiter', exact: true });
  await next.click();
  await page.getByRole('slider', { name: 'Getilgt' }).press('End');
  await expect(page.locator('.sim-read .v').last()).toContainText('0 €');
  await next.click();
  const aid = page.locator('.learning-aid');
  await expect(aid).toContainText('Sol tilgt');
  const prompt = page.locator('.prompt');
  const before = await prompt.innerText();
  await aid.getByRole('button', { name: /So geht/ }).click();
  await expect(aid.locator('.aid-method')).toContainText('Buchgeld');
  const sample = await aid.innerText();
  await aid.getByRole('button', { name: 'Noch ein Beispiel' }).click();
  await expect(aid).not.toHaveText(sample);
  await expect(prompt).toHaveText(before);
  await expect(page.getByRole('button', { name: 'Prüfen' })).toBeDisabled();
});
