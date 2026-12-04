// Build: validate questions (fails on any error), then copy the static game into ../extracredit/public/expedition/.
import { cpSync, rmSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, '..', 'extracredit', 'public', 'expedition');
execFileSync(process.execPath, [join(ROOT, 'scripts/validate-questions.js'), '--quiet'], { stdio: 'inherit' });
rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'content'), { recursive: true });
for (const p of ['index.html', 'styles', 'src']) cpSync(join(ROOT, p), join(OUT, p), { recursive: true });
for (const f of ['bundle.json', 'levels.json']) cpSync(join(ROOT, 'content', f), join(OUT, 'content', f));
console.log(`built ${OUT}`);
