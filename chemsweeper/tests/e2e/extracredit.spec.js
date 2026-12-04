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
  for (const path of ['/', '/about/', '/fr/', '/fr/a-propos/']) {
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
        const sel = '.lang a, .lang span, h1, h1 sup, .lede, main > h2, .more, .adults h3, .adults p, .adults a, footer, footer a, article h2, article p, article li, article a';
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

// ---------- French pages ----------
const PAIRS = [['/', '/fr/'], ['/about/', '/fr/a-propos/']];

test('language switch links each page to its counterpart, both ways', async ({ page }) => {
  for (const [en, fr] of PAIRS) {
    await page.goto(en);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('.lang a[hreflang="fr"]')).toHaveAttribute('href', fr);
    await expect(page.locator('.lang [aria-current="page"]')).toHaveText('English');
    await page.goto(fr);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(page.locator('.lang a[hreflang="en"]')).toHaveAttribute('href', en);
    await expect(page.locator('.lang [aria-current="page"]')).toHaveText('Français');
    for (const path of [en, fr]) {
      await page.goto(path);
      await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveAttribute('href', `https://extracredit.games${en}`);
      await expect(page.locator('link[rel="alternate"][hreflang="fr"]')).toHaveAttribute('href', `https://extracredit.games${fr}`);
      await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveAttribute('href', `https://extracredit.games${en}`);
    }
  }
});

test('fr home: French, three tiles, the English games are marked en anglais', async ({ page }) => {
  await page.goto('/fr/');
  await expect(page.getByText('Des jeux classiques avec de petites questions de révision entre deux coups.', { exact: true })).toBeVisible();
  await expect(page.locator('.game')).toHaveCount(3);
  await expect(page.locator('a.game[href="/chemsweeper/"]')).toContainText('en anglais');
  await expect(page.locator('a.game[href="https://cellitaire.com/"]')).toContainText('en anglais');
  await expect(page.locator('a.game[href="/expedition/"]')).not.toContainText('en anglais');
  for (const id of ['how', 'teachers', 'story']) await expect(page.locator(`a[href="/fr/a-propos/#${id}"]`)).toHaveCount(1);
  for (const badge of ['Sans pub', 'Sans abonnement', 'Sans compte', 'Aucune donnée personnelle']) await expect(page.getByText(badge, { exact: true })).toBeVisible();
});

test('fr about: the same sections, in the same order, as the English page', async ({ page }) => {
  const ids = async (path) => { await page.goto(path); return page.locator('article section').evaluateAll(ss => ss.map(s => s.id)); };
  const en = await ids('/about/');
  expect(en.length).toBeGreaterThanOrEqual(6);
  expect(await ids('/fr/a-propos/')).toEqual(en);
  const count = async (path, sel) => { await page.goto(path); return page.locator(sel).count(); };
  for (const sel of ['article li', 'article table tr', 'article a']) expect(await count('/fr/a-propos/', sel), sel).toBe(await count('/about/', sel));
});

test('fr about: privacy, AI note and back link in French', async ({ page }) => {
  await page.goto('/fr/a-propos/');
  const privacy = await page.locator('#privacy').innerText();
  expect(privacy).toMatch(/jamais d.informations personnelles/);
  expect(privacy).toMatch(/cookies/);
  expect(privacy).toMatch(/combien de fois les pages sont visitées/);
  await expect(page.locator('#questions')).toContainText('pas encore été relues par un enseignant');
  await expect(page.locator('a[href="/fr/"]').first()).toBeVisible();
  expect(await page.locator('main').innerText()).not.toMatch(/ [:;!?»]/); // French spacing uses narrow no-break spaces
});

test('fr pages: axe light and dark, and phone layout', async ({ page }) => {
  for (const path of ['/fr/', '/fr/a-propos/']) {
    await page.goto(path);
    expect(await axe(page), path).toEqual([]);
    await page.emulateMedia({ colorScheme: 'dark' });
    expect(await axe(page), `${path} dark`).toEqual([]);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.setViewportSize({ width: 375, height: 740 });
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(375);
    await page.setViewportSize({ width: 1280, height: 800 });
  }
});

test('fr home: adult links line up', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.startsWith('mobile'), 'columns stack on phones');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/fr/');
  const ys = await page.locator('.adults a').evaluateAll(as => as.map(a => a.getBoundingClientRect().y));
  expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(2);
});

test('about: wording fixes (one "and", three games checked)', async ({ page }) => {
  await page.goto('/about/');
  await expect(page.locator('meta[name="description"]')).not.toHaveAttribute('content', /and and/);
  await expect(page.locator('#questions')).not.toContainText('Both games');
});

test('language switch: the language being shown is underlined, the other is not', async ({ page }) => {
  for (const path of ['/', '/about/', '/fr/', '/fr/a-propos/']) {
    await page.goto(path);
    const border = (sel) => page.locator(sel).evaluate(el => parseFloat(getComputedStyle(el).borderBottomWidth) + (getComputedStyle(el).textDecorationLine.includes('underline') ? 1 : 0));
    expect(await border('.lang [aria-current="page"]'), path).toBeGreaterThan(0);
    expect(await border('.lang a'), path).toBe(0);
  }
});

test('no "wrong answers never cost anything" phrasing on any page', async ({ page }) => {
  for (const path of ['/', '/about/', '/fr/', '/fr/a-propos/']) {
    await page.goto(path);
    expect(await page.locator('body').innerText(), path).not.toMatch(/never cost|ne coûte jamais|ne te coûte/i);
  }
});

test('no "rewards" wording; wrong answers are described as not counting against the score', async ({ page }) => {
  for (const path of ['/', '/about/', '/fr/', '/fr/a-propos/']) {
    await page.goto(path);
    expect(await page.locator('body').innerText(), path).not.toMatch(/reward|récompense/i);
  }
  await page.goto('/about/');
  await expect(page.locator('#how')).toContainText("Wrong answers don't count against a player's score.");
  await page.goto('/fr/a-propos/');
  await expect(page.locator('#how')).toContainText('Les mauvaises réponses ne font pas baisser le score.');
});
