import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseShareConfig, buildShareQuery } from '../../src/meta/share-config.js';
import { evaluateAchievements, ACHIEVEMENTS } from '../../src/meta/achievements.js';

const MODS = ['matter', 'bonding', 'moles'];

test('share config: accepts whitelisted values', () => {
  const { config, ignored } = parseShareConfig('?topics=bonding,moles&level=2,3&freq=study&board=introductory&noguess=1&mode=study', MODS);
  assert.deepEqual(config, { modules: ['bonding', 'moles'], chemLevels: [2, 3], frequency: 'study', board: 'introductory', noGuess: true, mode: 'study' });
  assert.deepEqual(ignored, []);
});

test('share config: ignores unknown and hostile values', () => {
  const { config, ignored } = parseShareConfig('?topics=bonding,<script>,__proto__&level=9&freq=fast&name=Alex&board=huge', MODS);
  assert.deepEqual(config, { modules: ['bonding'] });
  assert.ok(ignored.includes('name'));
  assert.ok(ignored.some(s => s.includes('script')));
  assert.equal(Object.getPrototypeOf(config), Object.prototype);
});

test('share config: empty, junk and oversized input', () => {
  assert.equal(parseShareConfig('', MODS).config, null);
  assert.equal(parseShareConfig('?', MODS).config, null);
  assert.equal(parseShareConfig('?' + 'a'.repeat(5000), MODS).config, null);
});

test('share config: round trip', () => {
  const q = buildShareQuery({ modules: ['matter'], chemLevels: [1, 2], frequency: 'casual', board: 'advanced', noGuess: false, mode: 'play' });
  const { config } = parseShareConfig('?' + q, MODS);
  assert.deepEqual(config, { modules: ['matter'], chemLevels: [1, 2], frequency: 'casual', board: 'advanced', noGuess: false, mode: 'play' });
});

test('achievements: earned once, no streak/speed requirements', () => {
  const questionsByKey = {};
  const records = {};
  for (let i = 0; i < 10; i++) {
    questionsByKey[`atom-${i}`] = { module: 'atomic-structure', topic: 't', objective: 'o', type: 'mc' };
    records[`atom-${i}`] = { right: 1, wrong: 0, lastResult: 'right' };
  }
  const earned = evaluateAchievements({ records, questionsByKey, earned: {} });
  assert.ok(earned.includes('elemental'));
  assert.ok(!earned.includes('no-guesswork'));
  assert.deepEqual(evaluateAchievements({ records, questionsByKey, earned: { elemental: 1 } }).includes('elemental'), false);
});

test('achievements: no-guesswork requires verified, unassisted win', () => {
  const base = { records: {}, questionsByKey: {}, earned: {} };
  assert.ok(evaluateAchievements({ ...base, lastGame: { won: true, verified: true, assisted: false, difficulty: 'introductory' } }).includes('no-guesswork'));
  assert.ok(!evaluateAchievements({ ...base, lastGame: { won: true, verified: true, assisted: true } }).includes('no-guesswork'));
  assert.ok(!evaluateAchievements({ ...base, lastGame: { won: true, verified: false, assisted: false } }).includes('no-guesswork'));
});

test('achievements: learning from mistakes counts recovered items', () => {
  const records = {};
  for (let i = 0; i < 5; i++) records[`q${i}`] = { right: 1, wrong: 2, lastResult: 'right' };
  assert.ok(evaluateAchievements({ records, questionsByKey: {}, earned: {} }).includes('mistakes'));
  assert.equal(new Set(ACHIEVEMENTS.map(a => a.id)).size, ACHIEVEMENTS.length);
});
