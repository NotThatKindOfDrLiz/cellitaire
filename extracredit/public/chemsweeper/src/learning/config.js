// ALL tunable numbers for the learning engine live here. Other modules import
// them; nothing else in src/learning or src/persistence hard-codes a learning number.
// A "tick" is one question offered/answered (the caller increments it), like Cellitaire.

export const LEARNING = {
  // Ticks until an item is due again, indexed by Leitner box (box 0 = just missed).
  intervals: [2, 5, 12, 30, 70, 150],
  // Reaching box n also needs this many whole days since the last correct answer.
  // If not enough days have passed the box stays put and `due` is pushed out.
  minDaysForBox: { 3: 1, 4: 3, 5: 7 },
  masteredBox: 4,
  recentWindow: 8,            // selection avoids the last N items shown
  skipDelay: 5,               // a skipped item comes back after this many ticks, no penalty
  needsReviewFromBox: 2,      // a miss after reaching this box counts as a lapse
  unseenShare: 0.7,           // chance of preferring an unseen item over a due one
  preferTypeShare: 0.6,       // chance of honouring preferTypes when the bucket has a match
};

export const FREQUENCY = {  // when to offer a question during play
  classic:  null,
  casual:   { everyRevealBatches: 6 },
  balanced: { everyRevealBatches: 3 },
  study:    { everyRevealBatches: 1 },
};

export const REWARDS = {
  correct: { 1: 5, 2: 5, 3: 8, 4: 8 },   // kJ by level
  retrievedAfterMiss: 10,                // correct on an item previously missed, after its interval
  incorrect: 0, skip: 0,
  maxBalance: 999,
  farmCooldown: 20,                      // the same item earns nothing if rewarded within this many questions
  masteredLevel1Reward: 1,               // mastered level-1 items still give a token amount
};

export const COSTS = { spectrometer: 10, probe: 15, shield: 25, catalyst: 0 };
