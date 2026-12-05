import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const axe = async (page) => (await new AxeBuilder({ page })
  .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze())
  .violations.map(v => `${v.id}: ${v.help} e.g. ${v.nodes[0]?.target}`);

async function fresh(page) {
  await page.goto('./');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator('.region').first()).toBeVisible();
}

/** Start (or continue) and dismiss the region intro if shown. */
async function enterRoom(page) {
  await page.locator('.continue').click();
  const intro = page.getByRole('button', { name: 'C’est parti' });
  if (await intro.isVisible().catch(() => false)) await intro.click();
  await expect(page.locator('#board')).toBeVisible();
}

async function solveRoom(page) {
  await page.evaluate(() => window.expeditionDev.play(window.expeditionDev.solveCurrent().moves));
}

/** Answer whatever question is open (correctly if `right`), then continue. */
async function answer(page, right = true) {
  const dlg = page.locator('#question');
  await expect(dlg).toBeVisible();
  const ok = await page.evaluate(async (right) => {
    // Read the question from the bundle by its prompt text to find the right answer.
    const prompt = document.querySelector('#question .prompt').textContent;
    const bundle = await fetch('content/bundle.json').then(r => r.json());
    const norm = (t) => t.replace(/['’]/g, "'").replace(/[\s  ]+/g, ' ').trim();
    const q = bundle.questions.find(x => norm(x.prompt) === norm(prompt));
    return { type: q.type, answer: q.answer, vrai: q.vrai, steps: q.steps, right };
  }, right);
  if (ok.type === 'ordre') {
    if (right) {
      // bubble the steps into the right order with the ↑ buttons
      for (let target = 0; target < ok.steps.length; target++) {
        const texts = await dlg.locator('.order .t').allTextContents();
        const norm = (t) => t.replace(/['’]/g, "'").replace(/[\s  ]+/g, ' ').trim();
        let at = texts.findIndex(t => norm(t) === norm(ok.steps[target]));
        while (at > target) { await dlg.locator('.order li').nth(at).getByRole('button', { name: /^Monter/ }).click(); at--; }
      }
    }
  } else {
    const inputs = dlg.locator('input[type=radio]');
    const idx = ok.type === 'vf' ? (ok.vrai ? 0 : 1) : ok.answer;
    const pick = right ? idx : (idx + 1) % (ok.type === 'vf' ? 2 : 4);
    await inputs.nth(pick).check();
  }
  await dlg.getByRole('button', { name: 'Valider' }).click();
  await expect(dlg.locator('.feedback')).toContainText(right || ok.type === 'ordre' && false ? 'Exact' : /Exact|Pas tout à fait/);
  const text = await dlg.locator('.feedback').innerText();
  await dlg.getByRole('button', { name: 'Continuer' }).click();
  return text;
}

test('start: intro, then the first room with keyboard movement and counters', async ({ page }) => {
  await fresh(page);
  await page.locator('.continue').click();
  await expect(page.locator('#info')).toContainText('Le tube digestif');
  await page.getByRole('button', { name: 'C’est parti' }).click();
  await expect(page.locator('h1')).toHaveText('Salle 1 sur 7');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#moves')).toHaveText(/Pas\s*:\s*1/);
  await page.keyboard.press('d'); // AZERTY right
  await expect(page.locator('#pushes')).toHaveText(/Poussées\s*:\s*1/);
  await page.keyboard.press('u');
  await expect(page.locator('#moves')).toHaveText(/Pas\s*:\s*1/);
  await page.keyboard.press('r');
  await expect(page.locator('#moves')).toHaveText(/Pas\s*:\s*0/);
});

test('solving a room: stars, a checkpoint question that cannot be escaped, then the next room', async ({ page }) => {
  await fresh(page);
  await enterRoom(page);
  await solveRoom(page);
  await expect(page.locator('#info')).toContainText('Salle réussie');
  await expect(page.locator('#info .end-stars')).toHaveText('★★★');
  await page.getByRole('button', { name: 'Au point de contrôle' }).click();
  await expect(page.locator('#question')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#question')).toBeVisible();
  await expect(page.locator('#question button[aria-label="Fermer"]')).toHaveCount(0);
  const fb = await answer(page, true);
  expect(fb).toContain('+1 indice');
  await expect(page.locator('h1')).toHaveText('Salle 2 sur 7');
  expect(await page.evaluate(() => window.expeditionDev.save.hints)).toBe(4);
});

test('a wrong answer costs nothing and shows only the verdict and explanation', async ({ page }) => {
  await fresh(page);
  await page.evaluate(() => window.expeditionDev.setSave({ unlocked: 0, introsSeen: [1] }));
  await enterRoom(page);
  await solveRoom(page);
  await page.getByRole('button', { name: 'Au point de contrôle' }).click();
  // force a non-ordre question to answer wrongly: answer whatever comes; ordre left shuffled is wrong
  const fb = await answer(page, false);
  expect(fb).toContain('Pas tout à fait.');
  expect(fb).not.toMatch(/indice|come back|reviendra|pas grave/i);
  expect(await page.evaluate(() => window.expeditionDev.save.hints)).toBe(3);
});

test('hint plays up to the next push and costs one; none left disables it', async ({ page }) => {
  await fresh(page);
  await page.evaluate(() => window.expeditionDev.setSave({ unlocked: 1, introsSeen: [1], hints: 1 }));
  await enterRoom(page);
  await page.getByRole('button', { name: 'Indice (1)' }).click();
  await expect(page.locator('#pushes')).toHaveText(/Poussées\s*:\s*1/);
  await expect(page.locator('#hint')).toBeDisabled();
  await expect(page.locator('#hint')).toHaveText('Indice (0)');
});

test('a stuck position gets an explanation, not a charge', async ({ page }) => {
  await fresh(page);
  await page.evaluate(() => window.expeditionDev.setSave({ unlocked: 0, introsSeen: [1] }));
  await enterRoom(page);
  // room 1: explorer, block, pad, exit in a row. Push the block past... it can't pass the pad; instead push it up into the top wall row
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowUp'); // pushes the block up into the top-row corner area
  expect(await page.evaluate(() => window.expeditionDev.solveCurrent())).toBeNull();
  await page.locator('#hint').click();
  await expect(page.locator('#status')).toContainText('Plus de solution');
  expect(await page.evaluate(() => window.expeditionDev.save.hints)).toBe(3);
});

test('earning a hint asks a question from the current chapter', async ({ page }) => {
  await fresh(page);
  await page.evaluate(() => window.expeditionDev.setSave({ unlocked: 14, introsSeen: [1, 2, 3] }));
  await enterRoom(page);
  await expect(page.locator('.region-tag')).toContainText('Le marché');
  await page.getByRole('button', { name: 'Gagner un indice' }).click();
  await expect(page.locator('#question .tag')).toHaveText(/Gagner un indice/i);
  await answer(page, true);
  expect(await page.evaluate(() => window.expeditionDev.save.hints)).toBe(4);
  const rec = await page.evaluate(() => Object.keys(window.expeditionDev.save.learning.records));
  expect(rec[0]).toMatch(/^c3-/);
});

test('end of a region: three questions, the story, then the next region', async ({ page }) => {
  await fresh(page);
  await page.evaluate(() => window.expeditionDev.setSave({ unlocked: 6, introsSeen: [1] }));
  await enterRoom(page);
  await expect(page.locator('h1')).toHaveText('Salle 7 sur 7');
  await solveRoom(page);
  await page.getByRole('button', { name: 'Au point de contrôle' }).click();
  for (let k = 1; k <= 3; k++) {
    await expect(page.locator('#question .tag')).toContainText(`${k} sur 3`);
    await answer(page, true);
  }
  await expect(page.locator('#info')).toContainText('Le tube digestif : terminé');
  await page.locator('#info button.primary').click();
  await expect(page.locator('#info')).toContainText('La forêt');
  await page.getByRole('button', { name: 'C’est parti' }).click();
  await expect(page.locator('.region-tag')).toContainText('La forêt');
});

test('the last room finishes the journey', async ({ page }) => {
  await fresh(page);
  await page.evaluate(() => window.expeditionDev.setSave({ unlocked: 41, introsSeen: [1, 2, 3, 4, 5, 6] }));
  await enterRoom(page);
  await solveRoom(page);
  await page.getByRole('button', { name: 'Au point de contrôle' }).click();
  for (let k = 0; k < 3; k++) await answer(page, true);
  await page.locator('#info button.primary').click();
  await expect(page.locator('h1')).toHaveText('Expédition terminée !');
  expect(await page.evaluate(() => window.expeditionDev.save.finished)).toBe(true);
});

test('map: locked rooms cannot be opened; replaying a solved room has no checkpoint', async ({ page }) => {
  await fresh(page);
  await page.evaluate(() => window.expeditionDev.setSave({ unlocked: 2, introsSeen: [1], stars: { 0: 3, 1: 2 } }));
  await expect(page.getByRole('button', { name: 'Salle 4, verrouillée' }).first()).toBeDisabled();
  await page.getByRole('button', { name: 'Salle 1, 3 étoiles' }).click();
  await solveRoom(page);
  await expect(page.getByRole('button', { name: 'Au point de contrôle' })).toHaveCount(0);
  await page.locator('#info button.primary').click();
  await expect(page.locator('h1')).toHaveText('Ta carte d’expédition');
});

test('progress survives a reload', async ({ page }) => {
  await fresh(page);
  await enterRoom(page);
  await solveRoom(page);
  await page.getByRole('button', { name: 'Au point de contrôle' }).click();
  await answer(page, true);
  await page.reload();
  await expect(page.locator('.continue')).toContainText('salle 2');
});

test('notebook: per-chapter progress, review only for chapters reached, reset asks first', async ({ page }) => {
  await fresh(page);
  await page.evaluate(() => window.expeditionDev.setSave({ unlocked: 8, introsSeen: [1, 2] }));
  await page.getByRole('button', { name: 'Carnet' }).click();
  await expect(page.locator('.chapter')).toHaveCount(7);
  await expect(page.locator('.chapter').nth(6).getByRole('button', { name: 'Réviser' })).toBeVisible();
  await expect(page.locator('.chapter').nth(1).getByRole('button', { name: 'Réviser' })).toBeVisible();
  await expect(page.locator('.chapter').nth(2)).toContainText('Pas encore atteint');
  await page.locator('.chapter').nth(1).getByRole('button', { name: 'Réviser' }).click();
  await expect(page.locator('#question .tag')).toContainText('1 sur 5');
  for (let k = 0; k < 5; k++) await answer(page, true);
  await expect(page.locator('.chapter').nth(1)).toContainText('5 vues');
  await page.getByRole('button', { name: 'Effacer ma progression' }).click();
  await page.getByRole('button', { name: 'Annuler' }).click();
  expect(await page.evaluate(() => window.expeditionDev.save.unlocked)).toBe(8);
  await page.getByRole('button', { name: 'Effacer ma progression' }).click();
  await page.getByRole('button', { name: 'Tout effacer' }).click();
  expect(await page.evaluate(() => window.expeditionDev.save.unlocked)).toBe(0);
});

const ocean = (page) => page.locator('.region', { hasText: 'L’océan et le ciel' });

test('map lists the chapters in order, 1 to 7', async ({ page }) => {
  await fresh(page);
  const chaps = await page.locator('.region .chap').allTextContents();
  expect(chaps.map(t => Number(t.match(/Ch\. (\d)/)[1]))).toEqual([1, 2, 3, 4, 5, 6, 7]);
});

test('open region: playable from the start, keeps its own progress', async ({ page }) => {
  await fresh(page);
  await expect(ocean(page).getByRole('button', { name: /^Salle 1/ })).toBeEnabled();
  await expect(ocean(page).getByRole('button', { name: 'Salle 2, verrouillée' })).toBeDisabled();
  await ocean(page).getByRole('button', { name: /^Salle 1/ }).click();
  await expect(page.locator('#info')).toContainText('bouées météo');
  await page.getByRole('button', { name: 'C’est parti' }).click();
  await expect(page.locator('.region-tag')).toContainText('L’océan et le ciel · Ch. 7');
  await solveRoom(page);
  await page.getByRole('button', { name: 'Au point de contrôle' }).click();
  await answer(page, true);
  await expect(page.locator('h1')).toHaveText('Salle 2 sur 7');
  await expect(page.locator('.region-tag')).toContainText('L’océan et le ciel');
  const s = await page.evaluate(() => window.expeditionDev.save);
  expect(s.open).toEqual({ 7: 1 });
  expect(s.unlocked).toBe(0);
  expect(Object.keys(s.learning.records)[0]).toMatch(/^c7-/);
  await page.getByRole('button', { name: 'Carte' }).last().click();
  await expect(page.locator('.continue')).toHaveText('Commencer l’expédition');
});

test('open region: the last room ends with three questions and the story, then the map', async ({ page }) => {
  await fresh(page);
  await page.evaluate(() => window.expeditionDev.setSave({ open: { 7: 6 }, introsSeen: [7] }));
  await ocean(page).getByRole('button', { name: /^Salle 7/ }).click();
  await solveRoom(page);
  await page.getByRole('button', { name: 'Au point de contrôle' }).click();
  for (let k = 1; k <= 3; k++) { await expect(page.locator('#question .tag')).toContainText(`${k} sur 3`); await answer(page, true); }
  await expect(page.locator('#info')).toContainText('L’océan et le ciel : terminé');
  await page.locator('#info button.primary').click();
  await expect(page.locator('h1')).toHaveText('Ta carte d’expédition');
  const s = await page.evaluate(() => window.expeditionDev.save);
  expect(s.open[7]).toBe(7);
  expect(s.finished).toBe(false);
  await expect(ocean(page).getByRole('button', { name: /^Salle 7, \d étoile/ })).toBeEnabled();
});

test('figures render: a graph, a table and a document', async ({ page }) => {
  await fresh(page);
  const ids = await page.evaluate(async () => {
    const b = await fetch('content/bundle.json').then(r => r.json());
    const one = (k) => b.questions.find(q => q.figure?.kind === k)?.id;
    return { line: one('line'), bar: one('bar'), table: one('table'), doc: one('doc') };
  });
  for (const [kind, id] of Object.entries(ids)) {
    if (!id) continue;
    await page.evaluate((id) => { window.expeditionDev.ask(id); }, id);
    const fig = page.locator('#question figure.fig');
    await expect(fig).toBeVisible();
    if (kind === 'line' || kind === 'bar') await expect(fig.locator('svg[role=img]')).toHaveAttribute('aria-label', /Valeurs/);
    if (kind === 'table') await expect(fig.locator('table th').first()).toBeVisible();
    await answer(page, true);
  }
});

test('ordering questions can be solved with the keyboard buttons', async ({ page }) => {
  await fresh(page);
  const id = await page.evaluate(async () => (await fetch('content/bundle.json').then(r => r.json())).questions.find(q => q.type === 'ordre').id);
  await page.evaluate((id) => { window.expeditionDev.ask(id); }, id);
  const text = await answer(page, true);
  expect(text).toContain('Exact');
});

test('no stray "null" or "undefined" anywhere on the main screens', async ({ page }) => {
  await fresh(page);
  const check = async () => expect(await page.locator('body').innerText()).not.toMatch(/\bnull\b|\bundefined\b|NaN/);
  await check();
  await enterRoom(page); await check();
  await solveRoom(page); await check();
  await page.getByRole('button', { name: 'Au point de contrôle' }).click(); await check();
  await answer(page, true); await check();
  await page.getByRole('button', { name: 'Carnet' }).click(); await check();
});

test('phone: the largest room fits without sideways scrolling, on-screen arrows move', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 760 });
  await fresh(page);
  await page.evaluate(() => window.expeditionDev.setSave({ unlocked: 41, introsSeen: [1, 2, 3, 4, 5, 6] }));
  await enterRoom(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  const dpad = page.locator('.dpad');
  if (await dpad.isVisible()) {
    const before = await page.evaluate(() => window.expeditionDev.game.state.player);
    for (const name of ['Haut', 'Bas', 'Gauche', 'Droite']) await dpad.getByRole('button', { name }).click();
    const moves = await page.evaluate(() => window.expeditionDev.game.state.moves);
    expect(moves).toBeGreaterThan(0);
    expect(before).toBeGreaterThanOrEqual(0);
  }
});

test('accessibility: map, room and question in light and dark', async ({ page }) => {
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    await fresh(page);
    expect(await axe(page), `map ${scheme}`).toEqual([]);
    await page.evaluate(() => window.expeditionDev.setSave({ unlocked: 20, introsSeen: [1, 2, 3] }));
    await enterRoom(page);
    expect(await axe(page), `room ${scheme}`).toEqual([]);
    const id = await page.evaluate(async () => (await fetch('content/bundle.json').then(r => r.json())).questions.find(q => q.figure?.kind === 'line').id);
    await page.evaluate((id) => { window.expeditionDev.ask(id); }, id);
    await expect(page.locator('#question')).toBeVisible();
    expect(await axe(page), `question ${scheme}`).toEqual([]);
  }
});

test('every wall cell is drawn as wall (no flat, unpatterned patches in corners)', async ({ page }) => {
  await fresh(page);
  for (const unlocked of [2, 28, 41]) {
    await page.evaluate((u) => window.expeditionDev.setSave({ unlocked: u, introsSeen: [1, 2, 3, 4, 5, 6] }), unlocked);
    await enterRoom(page);
    const walls = await page.evaluate(() => { const g = window.expeditionDev.game; return [...g.board.walls].filter(Boolean).length; });
    await expect(page.locator('#board .cell.wall')).toHaveCount(walls);
    await page.getByRole('button', { name: 'Carte' }).last().click();
  }
});

test('privacy wording: aucune donnée personnelle, and visit counts are disclosed in À propos', async ({ page }) => {
  await fresh(page);
  await expect(page.locator('.foot')).toContainText('Aucune donnée personnelle');
  await page.getByRole('button', { name: 'À propos' }).click();
  const about = await page.locator('#info').innerText();
  expect(about).toMatch(/aucune donnée personnelle/i);
  expect(about).toMatch(/cookie/i);
  expect(about).toMatch(/combien de fois les pages sont visitées/);
});

test('links back to Extra Credit go to the French home page', async ({ page }) => {
  await fresh(page);
  await expect(page.locator('.foot a')).toHaveAttribute('href', 'https://extracredit.games/fr/');
  await page.getByRole('button', { name: 'À propos' }).click();
  await expect(page.locator('#info a', { hasText: 'Extra Credit' })).toHaveAttribute('href', 'https://extracredit.games/fr/');
});

test('help explains wrong answers plainly (no "ne te coûte rien")', async ({ page }) => {
  await fresh(page);
  await page.getByRole('button', { name: 'Aide' }).click();
  const help = await page.locator('#info').innerText();
  expect(help).not.toMatch(/coûte/);
  expect(help).toMatch(/explication/);
});
