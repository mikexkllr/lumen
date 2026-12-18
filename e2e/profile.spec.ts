import { readFileSync } from 'node:fs';
import { apiAccount, openSignedIn, pushCompletedLesson, uniqueEmail, expect, test } from './helpers.ts';

test.describe('profile and settings', () => {
  test.beforeEach(async ({ page, request }) => {
    const { token } = await apiAccount(request, uniqueEmail('settings'));
    await pushCompletedLesson(request, token);
    await openSignedIn(page, token);
    await page.goto('/#/profile');
  });

  test('appearance, language, daily goal and font size apply right away and stay', async ({ page }) => {
    const html = page.locator('html');
    // the gear on the profile leads to the settings; each kind of setting has a page of its own
    await page.getByRole('link', { name: 'Einstellungen' }).click();
    await expect(page.getByRole('heading', { name: 'Einstellungen', level: 1 })).toBeVisible();
    const menu = page.locator('.settings-menu');
    await menu.getByRole('link', { name: /^Lernen/ }).click();
    await page.getByRole('group', { name: 'Tagesziel' }).getByRole('button', { name: '20′' }).click();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('lumen.settings.v1')!).dailyGoal)).toBe(20);
    await page.getByRole('button', { name: 'Zurück' }).click();
    await menu.getByRole('link', { name: /^Darstellung/ }).click();
    const appearance = page.getByRole('group', { name: 'Darstellung' });
    await appearance.getByText('Dunkel', { exact: true }).click();
    await expect(appearance.getByRole('radio', { name: 'Dunkel' })).toBeChecked();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('group', { name: 'Schriftgröße' }).getByRole('button', { name: 'XL' }).click();
    await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--scale'))).toBe('1.3');
    await page.getByRole('switch', { name: /Hoher Kontrast/ }).or(page.getByLabel(/Hoher Kontrast/)).first().click();
    await expect(html).toHaveAttribute('data-contrast', 'high');

    await page.getByRole('group', { name: 'Sprache' }).getByRole('button', { name: 'English' }).click();
    await expect(html).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();
    await expect(page.locator('.tabbar')).toContainText('Learn');

    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();
  });

  test('sounds and Lux’s voice can be switched off', async ({ page }) => {
    await page.goto('/#/settings/sound');
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('lumen.settings.v1')!) as { sound: boolean; voice: boolean });
    await page.getByRole('switch', { name: /Lux spricht/ }).click();
    await expect.poll(async () => (await stored()).voice).toBe(true);
    await expect(page.getByText('Lux spricht mit der Stimme deines Geräts.')).toBeVisible();
    await page.getByRole('switch', { name: /Lux spricht/ }).click();
    await expect.poll(async () => (await stored()).voice).toBe(false);
    await page.getByRole('switch', { name: /Töne/ }).click();
    await expect.poll(async () => (await stored()).sound).toBe(true);
  });

  test('the learning data can be exported and imported', async ({ page }) => {
    await page.goto('/#/settings/account');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: /Daten exportieren/ }).click();
    const file = await download;
    const data = JSON.parse(readFileSync((await file.path())!, 'utf8')) as { format: string; events: { type: string }[] };
    expect(data.format).toBe('lumen-events');
    expect(data.events.some((e) => e.type === 'concept_completed')).toBe(true);

    await page.locator('input[type="file"]').setInputFiles({ name: 'lumen.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
    await expect(page.getByText(`${data.events.length} Ereignisse importiert.`)).toBeVisible();
    await page.goto('/#/profile');
    await expect(page.locator('.stat-tile').filter({ hasText: 'Lektionen' }).locator('strong')).toHaveText('1');
  });

  test('Lux can use an own API key, and a broken one is rejected', async ({ page }) => {
    await page.goto('/#/settings/lux');
    await page.getByRole('group', { name: 'KI-Modell für Lux' }).getByRole('button', { name: 'Eigener Schlüssel' }).click();
    await page.getByRole('button', { name: 'Testen und speichern' }).click();
    await expect(page.getByRole('status').filter({ hasText: /Schlüssel|Modell|Adresse/ }).first()).toBeVisible();
  });

  test('reminders explain that they need the app on the web', async ({ page }) => {
    await page.goto('/#/settings/learning');
    await expect(page.getByText('Erinnerungen per Benachrichtigung gibt es in der App für iOS und Android.')).toBeVisible();
  });

  test('the legal pages are complete and name no AI provider in the app', async ({ page }) => {
    for (const [link, heading] of [['Datenschutz', 'Datenschutz'], ['Nutzungsbedingungen & Community-Regeln', 'Nutzungsbedingungen & Community-Regeln'], ['Impressum', 'Impressum']]) {
      await page.goto('/#/settings/about');
      await page.getByRole('link', { name: link, exact: true }).click();
      await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
      await expect(page.getByText(/Vorlage|Sync-Code|ohne Konto/)).toHaveCount(0);
    }
    await expect(page.getByText(/DeepSeek|OpenRouter/)).toHaveCount(0);
  });

  test('the badges show the finished lesson', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Abzeichen · [1-9]\d*\/\d+/ })).toBeVisible();
  });
});
