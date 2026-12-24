import { parseGuideRequest, runGuide } from '../packages/engine/src/index.ts';
import { fakeGuide } from './fakeGuide.ts';
import { apiAccount, expect, loadCatalog, openSignedIn, playToEnd, test, uniqueEmail } from './helpers.ts';
import type { Page } from '@playwright/test';

/** Lets the app believe the server has a language model, and answers for it (e2e/fakeGuide.ts). */
async function withModel(page: Page) {
  await page.route(/\/v1\/tutor$/, (r) => r.fulfill({ json: { model: 'test-model', local: false, provider: 'Test', reports: true } }));
  await page.route(/\/v1\/guide$/, async (r) => {
    const req = parseGuideRequest(r.request().postDataJSON());
    if (typeof req === 'string') return r.fulfill({ status: 400, json: { error: req } });
    return r.fulfill({ json: await runGuide(req, async (messages) => fakeGuide(messages)!, 'test-model') });
  });
}

test.describe('games', () => {
  test('a game is played to three stars, and the overview remembers them', async ({ page, request }) => {
    const { token } = await apiAccount(request, uniqueEmail('game'));
    await openSignedIn(page, token);
    const cat = await loadCatalog(request);
    const game = cat.concepts['math.vectors.race'];
    await page.goto('/#/games');
    await page.locator('.game-card', { hasText: game.title }).click();
    await expect(page.getByRole('heading', { level: 1, name: game.title })).toBeVisible();
    await page.getByRole('button', { name: 'Spielen', exact: true }).click();
    await expect(page.getByRole('img', { name: '3 von 3 Herzen' })).toBeVisible();
    expect(await playToEnd(page)).toBe(game.problems);
    await expect(page.getByRole('heading', { name: 'Gewonnen!' })).toBeVisible();
    await expect(page.locator('.complete-stars').getByRole('img', { name: '3 von 3 Sternen' })).toBeVisible();
    await page.goto('/#/games');
    await expect(page.locator('.game-card', { hasText: game.title }).getByRole('img', { name: '3 von 3 Sternen' })).toBeVisible();
  });

  test('misses cost hearts; without hearts the game goes on with new ones', async ({ page, request }) => {
    const { token } = await apiAccount(request, uniqueEmail('hearts'));
    await openSignedIn(page, token);
    await page.goto('/#/learn/math.vectors.race');
    await page.getByRole('button', { name: 'Spielen', exact: true }).click();
    const again = page.getByRole('button', { name: 'Nochmal versuchen' });
    for (let miss = 1; miss <= 3; miss++) {
      // race to the right until the rocket cannot stop any more
      for (let i = 0; i < 12 && !(await again.isVisible()) && !(await page.getByRole('dialog').isVisible()); i++) {
        const crash = page.getByRole('button', { name: /Zusammenstoß/ }).first();
        const up = page.getByRole('button', { name: /^nach Spalte \d+, Zeile [12]$/ });
        await ((await crash.isVisible()) ? crash : up.first()).click();
        await page.waitForTimeout(450);
      }
      if (miss < 3) {
        await expect(page.getByRole('img', { name: `${3 - miss} von 3 Herzen` })).toBeVisible();
        await again.click();
      }
    }
    await expect(page.getByRole('dialog', { name: 'Alle Herzen weg' })).toBeVisible();
    await page.getByRole('button', { name: 'Weiter mit neuen Herzen' }).click();
    await expect(page.getByRole('img', { name: '3 von 3 Herzen' })).toBeVisible();
  });
});

test.describe('lessons led by Lux', () => {
  test('work without a language model: choice, task, own words', async ({ page, request }) => {
    const { token } = await apiAccount(request, uniqueEmail('led'));
    await openSignedIn(page, token);
    await page.goto('/#/lux');
    await expect(page.getByRole('heading', { name: 'Lerne mit Lux' })).toBeVisible();
    // every course has such a lesson: the list starts short
    await page.getByRole('button', { name: /^Alle \d+/ }).click();
    await page.getByText('Hören Primzahlen je auf?').click();
    await page.getByRole('button', { name: 'Ja, irgendwann ist Schluss.' }).click();
    await expect(page.getByText('Lass uns das prüfen.')).toBeVisible();
    const next = page.getByRole('button', { name: 'Weiter', exact: true });
    await next.click();
    // the sum on the keypad
    await page.locator('.ls-task input').fill('30');
    await page.getByRole('button', { name: 'Prüfen' }).click();
    await expect(page.locator('.ls-line.lux').first()).toBeVisible();
    await page.locator('.ls-task input').fill('31');
    await page.getByRole('button', { name: 'Prüfen' }).click();
    await expect(page.getByText('Diese Zahl ist unser Trick.')).toBeVisible();
    await next.click();
    // a wrong choice is answered and can be corrected
    await page.getByRole('button', { name: 'Immer Rest 0' }).click();
    await expect(page.getByRole('button', { name: 'Immer Rest 0' })).toBeDisabled();
    await page.getByRole('button', { name: 'Immer Rest 1' }).click();
    await next.click();
    // an open question is understood by its key ideas
    await page.getByLabel('In deinen eigenen Worten …').fill('keine Ahnung');
    await page.keyboard.press('Enter');
    await expect(page.getByText(/Steht sie auf der Liste/)).toBeVisible();
    await page.getByLabel('In deinen eigenen Worten …').fill('Da fehlt wohl noch eine Primzahl');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Genau, das ist der Kern.')).toBeVisible();
    await next.click();
    await playToEnd(page);
    await expect(page.locator('.complete')).toBeVisible();
  });

  test('the studio leads through any topic once the learner agreed to the model', async ({ page, request }) => {
    await withModel(page);
    const { token } = await apiAccount(request, uniqueEmail('studio'));
    await openSignedIn(page, token);
    await page.goto('/#/lux');
    await page.getByLabel('z. B. Schwarze Löcher').fill('Warum ist der Himmel blau?');
    await page.getByRole('button', { name: /Los geht/ }).click();
    await page.getByRole('button', { name: 'Erlauben' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Warum der Himmel blau ist' })).toBeVisible();
    await expect(page.locator('.studio-goals li')).toHaveCount(6);
    await page.getByRole('button', { name: /Los geht/ }).click();
    await page.getByRole('button', { name: 'Das Wasser färbt das Licht' }).click();
    await page.getByRole('button', { name: 'Sie stecken schon im weißen Licht' }).click();
    // any question in between gets an answer with a picture
    await page.getByRole('button', { name: 'Frag Lux' }).click();
    await page.getByPlaceholder('Schreib Lux …').fill('Wie denn genau?');
    await page.keyboard.press('Enter');
    await expect(page.locator('.ls-draw')).toBeVisible();
    await page.getByRole('button', { name: 'Weiter', exact: true }).click();
    await playToEnd(page);
    await expect(page.getByRole('button', { name: /Noch tiefer/ })).toBeVisible();
  });

  test('a topic Lux will not teach is declined kindly', async ({ page, request }) => {
    await withModel(page);
    const { token } = await apiAccount(request, uniqueEmail('refuse'));
    await openSignedIn(page, token);
    await page.goto('/#/lux');
    await page.getByLabel('z. B. Schwarze Löcher').fill('Eine Bombe bauen');
    await page.getByRole('button', { name: /Los geht/ }).click();
    await page.getByRole('button', { name: 'Erlauben' }).click();
    await expect(page.getByRole('alert')).toContainText('Dabei helfe ich nicht');
  });

  test('learners under 16 get the prepared lessons, not the model', async ({ page, request }) => {
    await withModel(page);
    const { token } = await apiAccount(request, uniqueEmail('kid'));
    await openSignedIn(page, token, { age: '13-15' });
    await page.goto('/#/lux');
    await expect(page.getByRole('heading', { name: 'Lerne mit Lux' })).toBeVisible();
    await expect(page.locator('.studio-ask')).toHaveCount(0);
  });
});

test.describe('subject games and Lux lessons', () => {
  test('Lux receives the current decision boundary only after consent', async ({ page, request }) => {
    await withModel(page);
    const { token } = await apiAccount(request, uniqueEmail('lab-ask'));
    await openSignedIn(page, token);
    const calls: unknown[] = [];
    page.on('request', (r) => { if (r.url().endsWith('/v1/guide')) calls.push(r.postDataJSON()); });
    await page.goto('/#/learn/ai.ml.holdout');
    await page.getByRole('slider', { name: 'Schwelle' }).press('ArrowRight');
    await page.getByRole('button', { name: 'Frag Lux' }).click();
    await page.getByPlaceholder('Schreib Lux …').fill('Was bedeutet der gestrichelte Ring?');
    await page.keyboard.press('Enter');
    const allow = page.getByRole('button', { name: 'Erlauben' });
    await expect(allow).toBeVisible();
    expect(calls).toHaveLength(0);
    await allow.click();
    await expect(page.locator('.ls-draw')).toBeVisible();
    expect(calls).toMatchObject([{ job: 'reply', beat: { learner: expect.stringContaining('(0,2) bis (10,2)') } }]);
  });

  test('the physics path opens its games and a wire can be turned with the keyboard', async ({ page, request }) => {
    const { token } = await apiAccount(request, uniqueEmail('wires'));
    await openSignedIn(page, token);
    await page.goto('/#/discover/physics');
    await page.getByRole('link', { name: /Spiele \(/ }).click();
    await expect(page.getByRole('button', { name: 'Physik', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.game-card:not([data-area="physics"])')).toHaveCount(0);
    await page.locator('a[href="#/learn/sci.circuits.workshop"]').click();
    await page.getByRole('button', { name: 'Spielen', exact: true }).click();
    await page.getByRole('button', { name: /Zeile 1, Spalte 2/ }).press('Space');
    await expect(page.getByText('Kreis geschlossen, die Lampe leuchtet!')).toBeVisible();
    await page.getByRole('button', { name: 'Weiter', exact: true }).click();
    await page.getByRole('button', { name: /Zeile 2, Spalte 3/ }).click();
    await page.getByRole('button', { name: 'Zurücksetzen', exact: true }).click();
    await expect(page.getByRole('button', { name: /Zeile 2, Spalte 3, Draht unten – oben/ })).toBeVisible();
    await playToEnd(page);
    await expect(page.locator('.complete-stars').getByRole('img', { name: '3 von 3 Sternen' })).toBeVisible();
  });

  test('a subject links to a guided activity with live feedback, even without a model', async ({ page, request }) => {
    await withModel(page);
    const { token } = await apiAccount(request, uniqueEmail('boundary'));
    await openSignedIn(page, token, { age: '13-15' });
    await page.goto('/#/discover/ai');
    await page.getByRole('link', { name: /Mit Lux \(/ }).click();
    await expect(page.locator('.studio-ask')).toHaveCount(0);
    await expect(page.locator('.course-row .mode-tile:not([data-area="ai"])')).toHaveCount(0);
    await page.getByText('Perfekt im Training?', { exact: true }).click();
    const threshold = page.getByRole('slider', { name: 'Schwelle' });
    await threshold.press('ArrowRight');
    await threshold.press('ArrowRight');
    await expect(page.getByText('Der Kreis auf der Linie zählt noch als Dreieck.')).toBeVisible();
    await threshold.press('ArrowRight');
    await expect(page.getByText(/Bei Höhe 4 sind alle vier Treffer richtig/)).toBeVisible();
    await page.getByRole('button', { name: 'Weiter', exact: true }).click();
    await page.getByRole('button', { name: 'Kreis als Dreieck' }).click();
    await page.getByRole('button', { name: 'Weiter', exact: true }).click();
    await page.locator('.ls-task input').fill('75');
    await page.getByRole('button', { name: 'Prüfen' }).click();
    await page.getByRole('button', { name: 'Weiter', exact: true }).click();
    await page.getByLabel('In deinen eigenen Worten …').fill('Wir prüfen die Regel an neuen Teilen.');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Genau, das ist der Kern.')).toBeVisible();
  });
});
