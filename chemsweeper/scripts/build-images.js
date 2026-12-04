// Renders PNG icons and the social preview image from the original SVG art using Playwright.
// Run: node scripts/build-images.js   (requires the dev dependency @playwright/test)
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const icon = readFileSync(join(ROOT, 'assets/icon.svg'), 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage();
for (const size of [180, 192, 512]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0}</style>${icon.replace('<svg ', `<svg width="${size}" height="${size}" `)}`);
  await page.screenshot({ path: join(ROOT, `assets/icon-${size}.png`), omitBackground: true });
}
await page.setViewportSize({ width: 1200, height: 630 });
await page.setContent(`<!doctype html><style>
  body{margin:0;width:1200px;height:630px;display:flex;align-items:center;gap:56px;padding:0 80px;box-sizing:border-box;
  background:linear-gradient(#2f5d62,#24494d);font-family:Arial,Helvetica,sans-serif;color:#fff}
  h1{font-size:92px;margin:0}p{font-size:40px;margin:12px 0 0;opacity:.95}small{display:block;font-size:26px;margin-top:28px;opacity:.85}
</style>${icon.replace('<svg ', '<svg width="330" height="330" ')}<div><h1>ChemSweeper</h1><p>Think before you react.</p>
<small>Classic Minesweeper with a little chemistry. Free · open source · ad-free.</small></div>`);
await page.screenshot({ path: join(ROOT, 'assets/og-image.png') });
await browser.close();
console.log('wrote assets/icon-{180,192,512}.png and assets/og-image.png');
