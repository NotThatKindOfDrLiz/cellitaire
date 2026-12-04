// Achievements: celebrate meaningful progress. No streaks, speed, time-played or perfection requirements.
// Pure: evaluate() reads plain data and returns newly earned ids.

const correctIn = (ctx, pred) => {
  let n = 0;
  for (const [key, rec] of Object.entries(ctx.records)) {
    const q = ctx.questionsByKey[key];
    if (q && rec.right > 0 && pred(q)) n++;
  }
  return n;
};
const topicsCorrect = (ctx, moduleId) => {
  const topics = new Set();
  for (const [key, rec] of Object.entries(ctx.records)) {
    const q = ctx.questionsByKey[key];
    if (q && q.module === moduleId && rec.right > 0) topics.add(q.topic);
  }
  return topics.size;
};

export const ACHIEVEMENTS = [
  { id: 'elemental', title: 'Elemental, My Dear', description: 'Answer 10 different atomic-structure questions correctly.',
    test: (c) => correctIn(c, q => q.module === 'atomic-structure') >= 10 },
  { id: 'bond', title: 'Bond. Chemical Bond.', description: 'Answer bonding questions correctly across at least 4 bonding topics.',
    test: (c) => topicsCorrect(c, 'bonding') >= 4 },
  { id: 'mole-lot', title: 'A Mole Lot of Chemistry', description: 'Solve 10 different mole calculations.',
    test: (c) => correctIn(c, q => q.module === 'moles' && q.type === 'numeric') >= 10 },
  { id: 'balanced', title: 'Perfectly Balanced', description: 'Balance 5 different chemical equations.',
    test: (c) => correctIn(c, q => q.type === 'balance') >= 5 },
  { id: 'noble', title: 'The Noble Approach', description: 'Answer 3 different noble-gas questions correctly.',
    test: (c) => correctIn(c, q => /noble/.test(`${q.topic} ${q.objective}`)) >= 3 },
  { id: 'periodic', title: 'Periodically Brilliant', description: 'Answer periodic-table questions correctly across at least 5 of its topics.',
    test: (c) => topicsCorrect(c, 'periodic-table') >= 5 },
  { id: 'no-guesswork', title: 'No Guesswork', description: 'Complete a verified no-guess sample without using any instruments.',
    test: (c) => Boolean(c.lastGame && c.lastGame.won && c.lastGame.verified && !c.lastGame.assisted) },
  { id: 'analytical', title: 'Analytical Mind', description: 'Complete an Advanced sample.',
    test: (c) => Boolean(c.lastGame && c.lastGame.won && c.lastGame.difficulty === 'advanced') },
  { id: 'mistakes', title: 'Learning from Mistakes', description: 'Get 5 questions right that you had missed before.',
    test: (c) => Object.values(c.records).filter(r => r.wrong > 0 && r.lastResult === 'right').length >= 5 },
  { id: 'complete-reaction', title: 'A Complete Reaction', description: 'Finish a study session of 10 or more questions mixing at least 3 chapters.',
    test: (c) => Boolean(c.lastSession && c.lastSession.answered >= 10 && c.lastSession.modules >= 3) },
  { id: 'first-sample', title: 'Analysis Complete', description: 'Complete your first sample.',
    test: (c) => Boolean(c.lastGame && c.lastGame.won) },
];

/**
 * @param ctx { records, questionsByKey, earned: { [id]: day }, lastGame?, lastSession? }
 * @returns string[] newly earned achievement ids
 */
export function evaluateAchievements(ctx) {
  return ACHIEVEMENTS.filter(a => !ctx.earned[a.id] && safeTest(a, ctx)).map(a => a.id);
}
function safeTest(a, ctx) { try { return a.test(ctx); } catch { return false; } }
