#!/usr/bin/env python3
"""Build Cellitaire: merge questions/*.json into template.html -> ../cellitaire.html.

Usage:  python3 dev/build.py
"""
import json, random, sys
from collections import Counter
from pathlib import Path

DEV = Path(__file__).resolve().parent
OUT = DEV.parent / 'cellitaire.html'
SITE = DEV.parent / 'site' / 'index.html'   # what gets deployed to cellitaire.com
TYPES = {'mc', 'riddle', 'tf', 'order', 'spot'}
TARGETS = {
    'animal': {'nucleus', 'nucleolus', 'rough-er', 'smooth-er', 'golgi', 'mitochondrion', 'membrane', 'lysosome', 'vesicle', 'ribosome'},
    'plant': {'nucleus', 'nucleolus', 'rough-er', 'smooth-er', 'golgi', 'mitochondrion', 'membrane', 'wall', 'chloroplast', 'vacuole', 'vesicle', 'ribosome'},
}

def check(q):
    t = q.get('type')
    assert t in TYPES, 'unknown type'
    for f in ('id', 'topic', 'prompt', 'explanation'):
        assert isinstance(q.get(f), str) and q[f].strip(), f'missing {f}'
    assert q.get('level') in (1, 2, 3), 'level must be 1-3'
    if t in ('mc', 'riddle'):
        c = q.get('choices')
        assert isinstance(c, list) and len(c) == 4, 'needs 4 choices'
        assert len({x.strip().lower() for x in c}) == 4, 'duplicate choices'
        assert q.get('key') in (0, 1, 2, 3), 'key must be 0-3'
    elif t == 'tf':
        assert isinstance(q.get('answer'), bool), 'answer must be true/false'
    elif t == 'order':
        st = q.get('steps')
        assert isinstance(st, list) and 3 <= len(st) <= 6, 'needs 3-6 steps'
        assert len({x.strip().lower() for x in st}) == len(st), 'duplicate steps'
    elif t == 'spot':
        assert q.get('cell') in TARGETS, 'cell must be animal or plant'
        assert q.get('target') in TARGETS[q['cell']], 'target not in that diagram'

questions, errors = [], []
for f in sorted((DEV / 'questions').glob('*.json')):
    for i, q in enumerate(json.loads(f.read_text())):
        try:
            check(q)
            questions.append(q)
        except AssertionError as e:
            errors.append(f'{f.name} #{i+1} ({q.get("id")}): {e}')
dupes = [k for k, n in Counter(q['id'] for q in questions).items() if n > 1]
errors += [f'duplicate id: {d}' for d in dupes]
if errors:
    sys.exit('Build failed:\n  ' + '\n  '.join(errors))

# Spread correct answers across A-D in the stored data (the game also shuffles at display time).
rng = random.Random(42)
for q in questions:
    q.setdefault('enabled', True)
    if q['type'] in ('mc', 'riddle'):
        right = q['choices'][q['key']]
        rng.shuffle(q['choices'])
        q['key'] = q['choices'].index(right)

data = json.dumps(questions, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
template = (DEV / 'template.html').read_text()
assert '/*__QUESTIONS__*/[]' in template, 'placeholder missing from template'
html = template.replace('/*__QUESTIONS__*/[]', data)
# Content Security Policy: allow only this page's own inline script (by its SHA-256), so no
# injected or third-party script (e.g. a host's analytics beacon) can ever run.
import base64, hashlib, re
scripts = re.findall(r'<script>(.*?)</script>', html, re.S)
assert len(scripts) == 1, 'expected exactly one inline <script>'
digest = base64.b64encode(hashlib.sha256(scripts[0].encode('utf-8')).digest()).decode()
assert '__SCRIPT_HASH__' in html, 'CSP placeholder missing from template'
html = html.replace('__SCRIPT_HASH__', 'sha256-' + digest)
OUT.write_text(html)
SITE.parent.mkdir(exist_ok=True)
SITE.write_text(html)
print(f'Built {OUT} and {SITE} with {len(questions)} questions')
for topic, n in Counter(q['topic'] for q in questions).items():
    print(f'  {n:3}  {topic}')
