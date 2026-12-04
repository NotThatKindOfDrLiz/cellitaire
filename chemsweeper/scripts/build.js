// Build: validate content (fails on any error), then copy the static app into ../extracredit/public/chemsweeper/.
import { cpSync, rmSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, '..', 'extracredit', 'public', 'chemsweeper');

execFileSync(process.execPath, [join(ROOT, 'scripts/validate-content.js'), '--quiet'], { stdio: 'inherit' });

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'content'), { recursive: true });
for (const p of ['index.html', 'manifest.webmanifest', 'styles', 'src', 'assets']) {
  if (existsSync(join(ROOT, p))) cpSync(join(ROOT, p), join(OUT, p), { recursive: true });
}
cpSync(join(ROOT, 'content/bundle.json'), join(OUT, 'content/bundle.json'));
console.log(`built ${OUT}`);
