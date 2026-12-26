/**
 * SM-2 spaced repetition (SuperMemo 2) with the four-button Anki-style rating scale.
 *   AGAIN → quality 1 (lapse: card restarts and is shown again in 10 minutes)
 *   HARD  → quality 3 (passes, interval grows slowly)
 *   GOOD  → quality 4
 *   EASY  → quality 5 (interval gets an extra 30% bonus)
 */
export const QUALITY = { AGAIN: 1, HARD: 3, GOOD: 4, EASY: 5 };
const MIN_EASE = 1.3;
const DAY = 86_400_000;

/**
 * @param {{ easeFactor: number, intervalDays: number, repetitions: number, lapses: number }} card
 * @param {'AGAIN'|'HARD'|'GOOD'|'EASY'} rating
 * @param {Date} [now]
 */
export function sm2(card, rating, now = new Date()) {
  const q = QUALITY[rating];
  if (q === undefined) throw new Error(`Unknown rating ${rating}`);

  let { easeFactor = 2.5, intervalDays = 0, repetitions = 0, lapses = 0 } = card;
  easeFactor = Math.max(MIN_EASE, easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));

  if (q < 3) {
    return {
      easeFactor: round2(easeFactor),
      intervalDays: 0,
      repetitions: 0,
      lapses: lapses + 1,
      dueDate: new Date(now.getTime() + 10 * 60 * 1000),
    };
  }

  let next;
  if (repetitions === 0) next = rating === 'EASY' ? 3 : 1;
  else if (repetitions === 1) next = rating === 'HARD' ? 3 : 6;
  else next = Math.round(intervalDays * (rating === 'HARD' ? 1.2 : easeFactor));
  if (rating === 'EASY' && repetitions > 0) next = Math.round(next * 1.3);
  next = Math.max(1, Math.min(next, 365));

  return {
    easeFactor: round2(easeFactor),
    intervalDays: next,
    repetitions: repetitions + 1,
    lapses,
    dueDate: new Date(now.getTime() + next * DAY),
  };
}

const round2 = (n) => Math.round(n * 100) / 100;
