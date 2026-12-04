// Shared helpers for end-to-end tests. Tests use the developer console hook
// (window.chemsweeperDev) only to read the layout so they can play deterministically.
import { expect } from '@playwright/test';

export async function fresh(page, query = '') {
  await page.goto(query ? `./${query}` : './');
  await page.evaluate(() => localStorage.clear());
  await page.goto(query ? `./${query}` : './');
  await expect(page.locator('.tile').first()).toBeVisible();
}

export const tile = (page, i) => page.locator(`.tile[data-i="${i}"]`);

/** Start the game by revealing the centre tile (always safe) and wait for the layout. */
export async function startGame(page) {
  const centre = await page.evaluate(() => {
    const g = window.chemsweeperDev.game;
    return Math.floor(g.height / 2) * g.width + Math.floor(g.width / 2);
  });
  await tile(page, centre).click();
  await expect.poll(() => page.evaluate(() => window.chemsweeperDev.game.status)).toBe('playing');
  return centre;
}

export async function hiddenSafe(page, n = 1) {
  return page.evaluate((n) => {
    const g = window.chemsweeperDev.game;
    const hz = new Set(g.hazards);
    const out = [];
    for (let i = 0; i < g.cells.length && out.length < n; i++) if (g.cells[i] === 'h' && !hz.has(i)) out.push(i);
    return out;
  }, n);
}

export async function aHazard(page) {
  return page.evaluate(() => window.chemsweeperDev.game.hazards.find(i => window.chemsweeperDev.game.cells[i] === 'h'));
}

/** Reveal every safe tile except `leave` of them, via the engine (fast). */
export async function revealAllSafe(page, leave = 0) {
  await page.evaluate((leave) => {
    const d = window.chemsweeperDev;
    const hz = new Set(d.game.hazards);
    const safe = [...d.game.cells].map((c, i) => i).filter(i => d.game.cells[i] === 'h' && !hz.has(i));
    for (const i of safe.slice(0, safe.length - leave)) if (d.game.cells[i] === 'h') d.dispatch({ type: 'reveal', index: i });
  }, leave);
}

/** Set frequency to classic so no question pops up unexpectedly during a test. */
export async function setClassic(page) {
  await page.evaluate(() => { window.chemsweeperDev.save.settings.frequency = 'classic'; });
}

/** Find a question in the bundle matching a predicate (runs in the page). */
export async function findQuestion(page, type) {
  return page.evaluate(async (type) => {
    const b = await (await fetch('content/bundle.json')).json();
    return b.questions.find(q => q.type === type);
  }, type);
}

/** Open a specific question through the developer preview hook. */
export async function openQuestion(page, id) {
  await page.evaluate((id) => { window.__q = window.chemsweeperDev.preview(id); }, id);
  await expect(page.locator('#question')).toBeVisible();
}

/** Give some answer to whatever question is open, check it, and continue. */
export async function answerAnything(page) {
  const d = page.locator('#question');
  const first = d.locator('input[type="radio"], input[type="checkbox"]').first();
  if (await first.count()) await first.check();
  const num = d.locator('input[inputmode="decimal"]');
  if (await num.count()) await num.fill('1');
  await d.getByRole('button', { name: 'Check answer' }).click();
  await d.getByRole('button', { name: 'Back to the sample' }).click();
}
