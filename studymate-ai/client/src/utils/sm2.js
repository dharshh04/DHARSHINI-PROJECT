/**
 * Preview of the server's SM-2 scheduling (server/src/services/sm2.js) so rating
 * buttons can show "next review in …". The server remains the source of truth.
 */
const QUALITY = { AGAIN: 1, HARD: 3, GOOD: 4, EASY: 5 };

export function previewInterval(card, rating) {
  const q = QUALITY[rating];
  const ef = Math.max(1.3, (card.easeFactor ?? 2.5) + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
  if (q < 3) return { minutes: 10 };
  const reps = card.repetitions ?? 0;
  let next;
  if (reps === 0) next = rating === 'EASY' ? 3 : 1;
  else if (reps === 1) next = rating === 'HARD' ? 3 : 6;
  else next = Math.round((card.intervalDays ?? 0) * (rating === 'HARD' ? 1.2 : ef));
  if (rating === 'EASY' && reps > 0) next = Math.round(next * 1.3);
  return { days: Math.max(1, Math.min(next, 365)) };
}

export function describeInterval({ minutes, days }) {
  if (minutes) return `${minutes} min`;
  if (days < 30) return `${days} d`;
  if (days < 365) return `${Math.round(days / 30)} mo`;
  return '1 yr';
}

export const RATINGS = [
  { value: 'AGAIN', label: 'Again', key: '1', className: 'border-destructive/40 hover:bg-destructive/10 text-destructive-foreground' },
  { value: 'HARD', label: 'Hard', key: '2', className: 'border-warning/50 hover:bg-warning/10 text-warning-foreground' },
  { value: 'GOOD', label: 'Good', key: '3', className: 'border-primary/40 hover:bg-primary/10 text-primary' },
  { value: 'EASY', label: 'Easy', key: '4', className: 'border-success/40 hover:bg-success/10 text-success-foreground' },
];
