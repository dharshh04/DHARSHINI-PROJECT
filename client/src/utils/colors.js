/**
 * Subject colours come from a validated categorical palette (8 hues, fixed order).
 * Each light step has a selected dark step — not an automatic flip.
 */
export const SUBJECT_PALETTE = [
  { name: 'Blue', light: '#257DE0', dark: '#338CED' },
  { name: 'Orange', light: '#F47230', dark: '#E76624' },
  { name: 'Aqua', light: '#00B894', dark: '#00A888' },
  { name: 'Yellow', light: '#F2A600', dark: '#D28E05' },
  { name: 'Magenta', light: '#EE7FAC', dark: '#E24D8B' },
  { name: 'Green', light: '#008A17', dark: '#0AAC23' },
  { name: 'Violet', light: '#6A4CE2', dark: '#9887EF' },
  { name: 'Red', light: '#EC4647', dark: '#EB6263' },
];

const byLight = new Map(SUBJECT_PALETTE.map((p) => [p.light.toLowerCase(), p.dark]));

/** Display colour for a stored subject colour in the current theme. */
export function subjectColor(hex, isDark) {
  if (!hex) return isDark ? '#94A3B8' : '#64748B';
  return isDark ? byLight.get(hex.toLowerCase()) ?? hex : hex;
}

/** Text colour to put on top of a subject fill. */
export function onColor(hex) {
  return ['#f2a600', '#d28e05'].includes(String(hex).toLowerCase()) ? '#0b0b0b' : '#ffffff';
}

export const SERIES = Array.from({ length: 8 }, (_, i) => `var(--series-${i + 1})`);
