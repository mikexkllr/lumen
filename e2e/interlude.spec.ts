import type { Page } from '@playwright/test';
import { apiAccount, expect, firstLesson, loadCatalog, openSignedIn, playToEnd, pushCompletedLesson, test, uniqueEmail } from './helpers.ts';

/** Plays a mini-game to its end by trying things out, like someone who guesses. */
async function guessThrough(page: Page) {
  const end = page.locator('.il-total');
  for (let i = 0; i < 120 && !(await end.isVisible()); i++) {
    const option = page.locator('.il-option:not([aria-disabled])').first();
    if (await option.isVisible()) {
      await option.click();
      continue;
    }
    const on = page.getByRole('button', { name: 'Weiter', exact: true });
    if (await on.isVisible()) {
      await on.click();
      continue;
    }
    const left = page.locator('.il-column').first().locator('.il-tile:not([aria-disabled])').first();
    if (await left.isVisible()) {
      const open = await page.locator('.il-column').nth(1).locator('.il-tile:not([aria-disabled])').count();
      if ((await left.getAttribute('aria-pressed')) !== 'true') await left.click();
      await page.locator('.il-column').nth(1).locator('.il-tile:not([aria-disabled])').nth(i % open).click();
      continue;
    }
    await page.waitForTimeout(150);
  }
  await expect(end).toBeVisible();
}

test.describe('the mini-game between two lessons', () => {
  test('is offered after a lesson, can be played, pays XP and leads on to the next lesson', async ({ page, request }) => {
    const cat = await loadCatalog(request);
    const { token } = await apiAccount(request, uniqueEmail('interlude'));
    // some lessons of the course are done already, so there is enough to ask
    const course = cat.topics.find((t) => t.id === 'math.placevalue')!.units.flatMap((u) => u.concepts);
    for (const id of course.slice(0, 5)) await pushCompletedLesson(request, token, id, 'math.placevalue');
    await openSignedIn(page, token);
    await page.goto(`/#/learn/${course[5]}`);
    await playToEnd(page);
    const teaser = page.locator('.il-teaser');
    await expect(teaser).toBeVisible();
    // the way on without playing is always there
    await expect(page.getByRole('button', { name: 'Nächste Lektion' })).toBeVisible();
    await teaser.getByRole('button', { name: 'Spielen' }).click();
    await expect(page.locator('.il-chip')).toBeVisible();
    await guessThrough(page);
    await expect(page.locator('.complete')).toContainText('+3 XP');
    await expect(page.locator('.complete')).toContainText('Dein Rekord');

    await page.getByRole('button', { name: 'Noch eine Runde' }).click();
    await expect(page.locator('.il-chip')).toBeVisible();
    await page.getByRole('button', { name: 'Zwischenspiel beenden' }).click();
    await expect(page.locator('.il-chip')).toHaveCount(0);
  });

  test('can be switched off', async ({ page, request }) => {
    const cat = await loadCatalog(request);
    const { token } = await apiAccount(request, uniqueEmail('no-interlude'));
    await openSignedIn(page, token);
    await page.goto('/#/settings/learning');
    const toggle = page.getByRole('switch', { name: 'Zwischenspiele' });
    await expect(toggle).toBeChecked();
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    await page.goto(`/#/learn/${firstLesson(cat).id}`);
    await playToEnd(page);
    await expect(page.getByRole('button', { name: 'Nächste Lektion' })).toBeVisible();
    await expect(page.locator('.il-teaser')).toHaveCount(0);
  });
});
