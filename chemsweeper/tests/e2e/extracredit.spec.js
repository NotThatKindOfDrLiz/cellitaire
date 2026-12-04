// extracredit.games umbrella site (served from ../extracredit/public by the Playwright web server).
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const axe = async (page) => (await new AxeBuilder({ page })
  .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze())
  .violations.map(v => `${v.id}: ${v.help} e.g. ${v.nodes[0]?.target}`);

test('home: tagline, tiles and links', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toContainText('Extra Credit');
  await expect(page.getByText('Classic games with quick study questions between moves.', { exact: true })).toBeVisible();
  expect(await page.locator('body').innerText()).not.toContain('Free, forever');
  await expect(page.getByRole('link', { name: /ChemSweeper/ })).toHaveAttribute('href', '/chemsweeper/');
  await expect(page.getByRole('link', { name: /Cellitaire/ }).first()).toHaveAttribute('href', 'https://cellitaire.com/');
  for (const href of ['/about/#how', '/about/#teachers', '/about/#story']) {
    await expect(page.locator(`a[href="${href}"]`)).toHaveCount(1);
  }
  for (const badge of ['No ads', 'No paywall', 'No accounts', 'No data collected']) {
    await expect(page.getByText(badge, { exact: true })).toBeVisible();
  }
});

test('home: adult links line up', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.startsWith('mobile'), 'columns stack on phones');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const ys = await page.locator('.adults a').evaluateAll(as => as.map(a => a.getBoundingClientRect().y));
  expect(ys).toHaveLength(3);
  expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(2);
});

test('home: phone layout', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto('/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  const xs = await page.locator('.games a').evaluateAll(as => as.map(a => Math.round(a.getBoundingClientRect().x)));
  expect(xs[0]).toBe(xs[1]);
});

test('home: axe light and dark', async ({ page }) => {
  await page.goto('/');
  expect(await axe(page)).toEqual([]);
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await axe(page)).toEqual([]);
});

test('about: sections and anchors', async ({ page }) => {
  await page.goto('/about/');
  for (const id of ['how', 'teachers', 'story', 'privacy', 'questions', 'open-source']) {
    await expect(page.locator(`#${id}`)).toHaveCount(1);
  }
  await expect(page.getByText(/I made Cellitaire for my daughter/)).toBeVisible();
  await expect(page.getByText(/https:\/\/extracredit\.games\/chemsweeper\/\?topics=/)).toBeVisible();
  await expect(page.locator('a[href="https://github.com/NotThatKindOfDrLiz/cellitaire/blob/main/chemsweeper/docs/educator-guide.md"]')).toHaveCount(1);
  await expect(page.locator('a[href="/"]').first()).toBeVisible();
});

test('about: axe light and dark', async ({ page }) => {
  await page.goto('/about/');
  expect(await axe(page)).toEqual([]);
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await axe(page)).toEqual([]);
});
