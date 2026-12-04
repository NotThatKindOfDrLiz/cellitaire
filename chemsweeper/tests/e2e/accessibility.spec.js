// Automated accessibility checks (axe) plus focus-management checks.
// Passing these does not establish WCAG conformance; manual testing is still required.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { fresh, startGame, setClassic, findQuestion, openQuestion, answerAnything } from './helpers.js';

const scan = async (page, include) => {
  let b = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']);
  if (include) b = b.include(include);
  const r = await b.analyze();
  return r.violations.map(v => `${v.id}: ${v.help} (${v.nodes.length}) e.g. ${v.nodes[0]?.target}`);
};

test('main screen has no automated a11y violations (light and dark)', async ({ page }) => {
  await fresh(page);
  await setClassic(page);
  await startGame(page);
  expect(await scan(page)).toEqual([]);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  expect(await scan(page)).toEqual([]);
});

test('question dialog has no automated a11y violations and restores focus', async ({ page }) => {
  await fresh(page);
  await setClassic(page);
  await startGame(page);
  const q = await findQuestion(page, 'mc');
  await page.locator('#ask-question').focus();
  await openQuestion(page, q.id);
  expect(await scan(page, '#question')).toEqual([]);
  await answerAnything(page);
  await expect(page.locator('#question')).toBeHidden();
  await expect(page.locator('#ask-question')).toBeFocused();
});

test('notebook, settings and periodic table pass automated checks', async ({ page }) => {
  await fresh(page);
  await page.getByRole('button', { name: 'Lab Notebook' }).click();
  expect(await scan(page, '#notebook')).toEqual([]);
  await page.getByRole('tab', { name: 'Periodic table' }).click();
  await page.getByRole('button', { name: /^11 Na, Sodium/ }).click();
  await expect(page.locator('.el-detail')).toContainText('Sodium (Na)');
  expect(await scan(page, '#notebook')).toEqual([]);
  await page.getByRole('button', { name: 'Close notebook' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  expect(await scan(page, '#settings')).toEqual([]);
});

test('hidden hazards are not exposed in the accessibility tree', async ({ page }) => {
  await fresh(page);
  await setClassic(page);
  await startGame(page);
  const labels = await page.locator('.tile').evaluateAll(ts => ts.map(t => t.getAttribute('aria-label')));
  expect(labels.some(l => /: hazard/.test(l))).toBe(false);
  const html = await page.locator('#board').innerHTML();
  expect(html).not.toMatch(/hazard"/);
});
