// End-to-end student workflows (brief §26, workflows 1–15).
import { test, expect } from '@playwright/test';
import { fresh, tile, startGame, hiddenSafe, aHazard, revealAllSafe, setClassic, findQuestion, openQuestion, answerAnything } from './helpers.js';

const isMobile = (testInfo) => testInfo.project.name.startsWith('mobile');

test('1. a new student starts playing immediately, no account', async ({ page }) => {
  await fresh(page);
  await expect(page.getByRole('heading', { name: 'ChemSweeper' })).toBeVisible();
  await startGame(page);
  const revealed = await page.locator('.tile.open').count();
  expect(revealed).toBeGreaterThan(1); // first click opens an area
  await expect(page.locator('#status')).toContainText(/no-guess|sample/i);
});

test('2. keyboard-only play: move, reveal, mark', async ({ page }, testInfo) => {
  test.skip(isMobile(testInfo), 'keyboard test runs on desktop projects');
  await fresh(page);
  await setClassic(page);
  await page.locator('.tile[tabindex="0"]').focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.chemsweeperDev.game.status)).toBe('playing');
  const [safe] = await hiddenSafe(page, 1);
  await tile(page, safe).focus();
  await page.keyboard.press('f');
  await expect(tile(page, safe)).toHaveAttribute('aria-label', /marked as a hazard/);
  await page.keyboard.press('f');
  await expect(tile(page, safe)).toHaveAttribute('aria-label', /hidden/);
  await page.keyboard.press(' ');
  await expect(tile(page, safe)).toHaveAttribute('aria-label', /clear|adjacent hazard/);
});

test('3. touchscreen: tap reveals, long-press marks, mode toggle swaps them', async ({ page }, testInfo) => {
  test.skip(!isMobile(testInfo), 'touch test runs on mobile projects');
  await fresh(page);
  await setClassic(page);
  const centre = await page.evaluate(() => { const g = window.chemsweeperDev.game; return Math.floor(g.height / 2) * g.width + Math.floor(g.width / 2); });
  await tile(page, centre).tap();
  await expect.poll(() => page.evaluate(() => window.chemsweeperDev.game.status)).toBe('playing');
  const [a, b] = await hiddenSafe(page, 2);
  // long press
  const box = await tile(page, a).boundingBox();
  await tile(page, a).dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true, clientX: box.x + 5, clientY: box.y + 5, button: 0 });
  await page.waitForTimeout(600);
  await tile(page, a).dispatchEvent('pointerup', { pointerType: 'touch', isPrimary: true, clientX: box.x + 5, clientY: box.y + 5, button: 0 });
  await expect(tile(page, a)).toHaveAttribute('aria-label', /marked as a hazard/);
  // switch to mark mode: a tap now marks
  await page.locator('#mode-toggle').tap();
  await expect(page.locator('#mode-toggle')).toHaveAttribute('aria-pressed', 'true');
  await tile(page, b).tap();
  await expect(tile(page, b)).toHaveAttribute('aria-label', /marked as a hazard/);
});

test('4 + 6. answering earns energy; a wrong answer explains and costs nothing', async ({ page }) => {
  await fresh(page);
  const q = await findQuestion(page, 'tf');
  await openQuestion(page, q.id);
  await page.getByLabel(q.answer ? 'True' : 'False').check();
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.locator('#question-feedback')).toContainText('Correct.');
  await expect(page.locator('#question-feedback')).toContainText(/\+\d+ kJ/);
  await page.getByRole('button', { name: 'Back to the sample' }).click();
  const energy = Number(await page.locator('#energy-value').textContent());
  expect(energy).toBeGreaterThan(0);

  const q2 = await page.evaluate(async (first) => {
    const b = await (await fetch('content/bundle.json')).json();
    return b.questions.find(x => x.type === 'mc' && x.id !== first);
  }, q.id);
  await openQuestion(page, q2.id);
  const wrongText = q2.choices.find((c, i) => i !== q2.answer).text;
  const labels = page.locator('#question label.choice');
  const count = await labels.count();
  for (let i = 0; i < count; i++) {
    const txt = await labels.nth(i).locator('.choice-text').textContent();
    const plain = wrongText.replace(/\[\[|\]\]|[\^_]\{|\}/g, '');
    if (txt.replace(/\s/g, '') === plain.replace(/\s/g, '')) { await labels.nth(i).click(); break; }
  }
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.locator('#question-feedback')).toContainText('Not quite.');
  await expect(page.locator('#question-feedback')).toContainText('Why:');
  await expect(page.locator('#question-feedback')).not.toContainText('No energy lost');
  await expect(page.locator('#question-feedback')).not.toContainText('come back later');
  await page.getByRole('button', { name: 'Back to the sample' }).click();
  expect(Number(await page.locator('#energy-value').textContent())).toBe(energy);
});

test('5. spending energy on the Spectrometer marks the sample as assisted', async ({ page }) => {
  await fresh(page);
  await setClassic(page);
  await startGame(page);
  await page.evaluate(() => { window.chemsweeperDev.save.learning.energy = 50; window.chemsweeperDev.save.discoveries['instrument:spectrometer'] = true; });
  await page.locator('#tool-spectrometer').click();
  await expect(page.locator('#status')).toContainText('Spectrometer analysis');
  const { energy, assisted, status } = await page.evaluate(() => ({ energy: window.chemsweeperDev.save.learning.energy, assisted: window.chemsweeperDev.game.assisted, status: window.chemsweeperDev.game.status }));
  if ((await page.locator('#status').textContent()).includes('nothing can be proven')) {
    expect(energy).toBe(50);
  } else {
    expect(energy).toBe(40);
    expect(assisted).toBe(true);
    expect(status).not.toBe('lost'); // the spectrometer never reveals a hazard
  }
});

test('7. questions have no skip: they must be answered, and answering returns to the game', async ({ page }) => {
  await fresh(page);
  const q = await findQuestion(page, 'mc');
  await openQuestion(page, q.id);
  await expect(page.getByRole('button', { name: /skip/i })).toHaveCount(0);
  await expect(page.locator('#question .close')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#question')).toBeVisible();
  await answerAnything(page);
  await expect(page.locator('#question')).toBeHidden();
});

test('8. completing a sample keeps progress and shows Analysis complete', async ({ page }) => {
  await fresh(page);
  await setClassic(page);
  await page.evaluate(() => { window.chemsweeperDev.save.learning.energy = 33; });
  await startGame(page);
  await revealAllSafe(page);
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('#result-title')).toHaveText('Analysis complete');
  await expect(page.locator('#result')).toContainText('Unassisted completion');
  await page.locator('#result').getByRole('button', { name: 'New sample' }).click();
  expect(Number(await page.locator('#energy-value').textContent())).toBe(33);
});

test('9. losing keeps progress and uses neutral language', async ({ page }) => {
  await fresh(page);
  await setClassic(page);
  await page.evaluate(() => { window.chemsweeperDev.save.learning.energy = 21; });
  await startGame(page);
  const h = await aHazard(page);
  await tile(page, h).click();
  await expect(page.locator('#result-title')).toHaveText('Experiment terminated');
  await expect(page.locator('#result')).toContainText('progress and energy are all kept');
  await page.locator('#result').getByRole('button', { name: 'New sample' }).click();
  expect(Number(await page.locator('#energy-value').textContent())).toBe(21);
});

test('10. closing and reopening resumes the same sample', async ({ page }) => {
  await fresh(page);
  await setClassic(page);
  await startGame(page);
  const before = await page.evaluate(() => window.chemsweeperDev.game.cells);
  await page.reload();
  await expect(page.locator('#status')).toContainText('Welcome back');
  const after = await page.evaluate(() => window.chemsweeperDev.game.cells);
  expect(after).toBe(before);
});

test('11. choosing topics in Settings limits questions to those topics', async ({ page }) => {
  await fresh(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'None' }).click();
  await page.getByLabel('Chemical bonding').check();
  await page.getByRole('button', { name: 'Save' }).click();
  for (let i = 0; i < 3; i++) {
    await page.locator('#ask-question').click();
    await expect(page.locator('#question .chip').first()).toHaveText('Chemical bonding');
    await answerAnything(page);
  }
});

test('12. a dedicated study session ends with a useful summary', async ({ page }) => {
  await fresh(page);
  await page.locator('#study-open').click();
  await page.getByLabel('Questions').selectOption('5');
  await page.getByRole('button', { name: 'Start session' }).click();
  for (let i = 0; i < 5; i++) {
    await expect(page.locator('#question')).toBeVisible();
    await answerAnything(page);
  }
  await expect(page.locator('#study-title')).toHaveText('Session summary');
  await page.getByRole('button', { name: 'Back to the game' }).click();
  await expect(page.locator('#board')).toBeVisible();
});

test('13. a teacher link configures topics and frequency, without personal data', async ({ page }) => {
  await page.goto('./?topics=bonding,moles&level=2,3&freq=study&name=Alex');
  await expect(page.locator('#status')).toContainText('Settings from a shared link were applied');
  const s = await page.evaluate(() => window.chemsweeperDev.save.settings);
  expect(s.modules).toEqual(['bonding', 'moles']);
  expect(s.chemLevels).toEqual([2, 3]);
  expect(s.frequency).toBe('study');
  expect(page.url()).not.toContain('topics='); // link parameters are cleared from the address bar
  expect(JSON.stringify(s)).not.toContain('Alex');
});

test('14. export and re-import progress', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-safari', 'file download flow covered on other projects');
  await fresh(page);
  await page.evaluate(() => { window.chemsweeperDev.save.learning.energy = 77; });
  await page.getByRole('button', { name: 'Settings' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export progress' }).click()]);
  const file = await download.path();
  await page.evaluate(() => { window.chemsweeperDev.save.learning.energy = 0; });
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import progress' }).click();
  await (await chooser).setFiles(file);
  await expect(page.locator('#status')).toContainText('Progress imported');
  expect(Number(await page.locator('#energy-value').textContent())).toBe(77);
});

test('15. deleting all progress clears everything', async ({ page }) => {
  await fresh(page);
  await page.evaluate(() => { window.chemsweeperDev.save.learning.energy = 12; });
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Delete all progress…' }).click();
  await page.getByRole('button', { name: 'Delete everything' }).click();
  await expect(page.locator('#status')).toContainText('All progress deleted');
  expect(Number(await page.locator('#energy-value').textContent())).toBe(0);
});

test('balance question: atom table and lowest-terms feedback', async ({ page }) => {
  await fresh(page);
  const q = await findQuestion(page, 'balance');
  await openQuestion(page, q.id);
  const boxes = page.locator('#question .coef');
  const n = await boxes.count();
  for (let i = 0; i < n; i++) await boxes.nth(i).fill(String(q.answer[i] * 2));
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.locator('#question-feedback')).toContainText(/smallest whole numbers|divided by 2/);
  await expect(page.locator('#question .atom-table')).toBeVisible();
});

test('numeric question accepts scientific notation and checks it', async ({ page }) => {
  await fresh(page);
  const q = await findQuestion(page, 'numeric');
  await openQuestion(page, q.id);
  await page.locator('#question input[inputmode="decimal"]').fill(q.answer.toExponential(4));
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.locator('#question-feedback')).toContainText('Correct.');
});

test('result and summary screens never show the word "null"', async ({ page }) => {
  await fresh(page);
  await setClassic(page);
  await startGame(page);
  await revealAllSafe(page);
  await expect(page.locator('#result')).toBeVisible();
  expect(await page.locator('#result').innerText()).not.toMatch(/\bnull\b|\bundefined\b/);
});
