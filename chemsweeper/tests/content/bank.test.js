import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateAll } from '../../scripts/validate-content.js';

test('the whole content bank passes validation', () => {
  const r = validateAll();
  assert.deepEqual(r.errors, []);
  assert.ok(r.questions.length >= 300, `expected ≥ 300 questions, got ${r.questions.length}`);
});

test('no machine-written question claims human review', () => {
  const r = validateAll();
  const claimed = r.questions.filter(({ q }) => ['scientifically-reviewed', 'educator-reviewed', 'published'].includes(q.review));
  assert.deepEqual(claimed.map(({ q }) => q.id), []);
});

test('every MVP module has questions and a notebook chapter', () => {
  const r = validateAll();
  for (const m of r.modules.filter(m => m.mvp)) {
    assert.ok(r.questions.some(({ q }) => q.module === m.id), `${m.id} has no questions`);
    assert.ok(r.notebook[m.id], `${m.id} has no notebook chapter`);
  }
});
