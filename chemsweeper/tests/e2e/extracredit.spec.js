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
  await expect(page.getByRole('link', { name: /Expédition SVT/ })).toHaveAttribute('href', '/expedition/');
  await expect(page.locator('.game')).toHaveCount(3);
  for (const href of ['/about/#how', '/about/#teachers', '/about/#story']) {
    await expect(page.locator(`a[href="${href}"]`)).toHaveCount(1);
  }
  for (const badge of ['No ads', 'No paywall', 'No accounts', 'No personal data']) {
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

test('about: claims are attributed to the right game', async ({ page }) => {
  await page.goto('/about/');
  const items = await page.locator('#how li, #how p').allInnerTexts();
  const free = items.find(t => /always free to read/i.test(t));
  expect(free).toBeTruthy();
  expect(free).not.toMatch(/Cell Atlas[^.]*always free|always free[^.]*Cell Atlas/); // Cellitaire's Atlas unlocks as you play
  const off = items.find(t => /turn questions/i.test(t));
  expect(off).toMatch(/ChemSweeper/);                  // only ChemSweeper can turn questions off / ask any time
  const why = items.find(t => /wrong options/i.test(t));
  expect(why).toMatch(/ChemSweeper/);                  // per-option feedback is ChemSweeper's
});

// Text drawn straight on the graph paper: axe can't judge contrast over a background image,
// so compute it against both the paper and the grid-line colour, in both colour schemes.
for (const scheme of ['light', 'dark']) {
  for (const path of ['/', '/about/']) {
    test(`contrast on graph paper: ${path} ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width: 375, height: 800 });
      await page.goto(path);
      const failures = await page.evaluate(() => {
        const rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
        const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
        const probe = (v) => { const d = document.createElement('div'); d.style.color = `var(${v})`; document.body.append(d); const c = rgb(getComputedStyle(d).color); d.remove(); return c; };
        const backs = [probe('--paper'), probe('--grid')];
        const sel = 'h1, h1 sup, .lede, main > h2, .more, .adults h3, .adults p, .adults a, footer, footer a, article h2, article p, article li, article a';
        const out = [];
        for (const el of document.querySelectorAll(sel)) {
          if (el.closest('.game, table, .example, .promises')) continue;
          const cs = getComputedStyle(el);
          const size = parseFloat(cs.fontSize), bold = Number(cs.fontWeight) >= 700;
          const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
          const worst = Math.min(...backs.map(b => ratio(rgb(cs.color), b)));
          if (worst < need) out.push(`${el.tagName.toLowerCase()}.${el.className} "${el.textContent.trim().slice(0, 20)}" ${worst.toFixed(2)} < ${need}`);
        }
        return out;
      });
      expect(failures).toEqual([]);
    });
  }
}

test('about: precise wording', async ({ page }) => {
  await page.goto('/about/');
  const text = await page.locator('main').innerText();
  expect(text).not.toMatch(/daily streaks/);                  // Cellitaire has a 3-in-a-row bonus
  expect(text).not.toMatch(/"Report a problem" link/);        // it's a fold-out option, not a link
  expect(text).toMatch(/In ChemSweeper[^.]*balanced equations/); // the detailed checks are ChemSweeper's
});

test('about: its own share preview and dark toolbar colour', async ({ page }) => {
  for (const path of ['/', '/about/']) {
    await page.goto(path);
    await expect(page.locator('meta[name="theme-color"][media="(prefers-color-scheme: dark)"]')).toHaveAttribute('content', '#15181b');
  }
  await page.goto('/about/');
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'About Extra Credit');
  await expect(page.locator('meta[property="og:description"]')).not.toHaveAttribute('content', 'Classic games with quick study questions between moves.');
});

test('about: phone layout', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto('/about/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('privacy wording: no personal data, no cookies, and visit counts are disclosed', async ({ page }) => {
  for (const path of ['/', '/about/']) {
    await page.goto(path);
    const text = await page.locator('body').innerText();
    expect(text).not.toMatch(/No data collected|no analytics/i);   // we do count visits
  }
  await page.goto('/about/');
  const privacy = await page.locator('#privacy').innerText();
  expect(privacy).toMatch(/never collect personal information/);
  expect(privacy).toMatch(/no cookies/i);
  expect(privacy).toMatch(/how many times pages are visited/);
});

test('home: three tiles sit in one row on a laptop', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.startsWith('mobile'), 'tiles stack on phones');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const ys = await page.locator('.game').evaluateAll(as => as.map(a => Math.round(a.getBoundingClientRect().y)));
  expect(new Set(ys).size).toBe(1);
});

test('about: covers Expédition SVT accurately', async ({ page }) => {
  await page.goto('/about/');
  const how = await page.locator('#how').innerText();
  expect(how).toMatch(/Expédition SVT/);
  expect(how).not.toMatch(/^Students choose how often questions appear/m);
  await expect(page.locator('#teachers')).toContainText('Expédition SVT');
  await expect(page.locator('#teachers')).toContainText('cinquième');
  await expect(page.locator('#story')).toContainText('Expédition SVT');
  await expect(page.locator('meta[name="description"]')).not.toHaveAttribute('content', /\(none\)/);
});
