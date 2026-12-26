import { format, formatDistanceToNowStrict, isToday, isTomorrow, isYesterday, differenceInCalendarDays } from 'date-fns';

export function formatMinutes(min, { short = false } = {}) {
  const m = Math.round(Number(min) || 0);
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (short) return h ? `${h}h${r ? ` ${r}m` : ''}` : `${r}m`;
  if (!h) return `${r} min`;
  return r ? `${h} h ${r} min` : `${h} h`;
}

export const toHours = (min, digits = 1) => Math.round(((Number(min) || 0) / 60) * 10 ** digits) / 10 ** digits;

export function formatDate(d, pattern = 'd MMM yyyy') {
  if (!d) return '—';
  return format(new Date(d), pattern);
}

export const formatTime = (d) => (d ? format(new Date(d), 'HH:mm') : '');
export const formatTimeRange = (a, b) => `${formatTime(a)} – ${formatTime(b)}`;

export function formatRelativeDay(d) {
  const date = new Date(d);
  if (isToday(date)) return 'Today';
  if (isTomorrow(date)) return 'Tomorrow';
  if (isYesterday(date)) return 'Yesterday';
  return format(date, 'EEE, d MMM');
}

export const timeAgo = (d) => (d ? `${formatDistanceToNowStrict(new Date(d))} ago` : '');

export function countdown(d) {
  const days = differenceInCalendarDays(new Date(d), new Date());
  if (days < 0) return 'Past';
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return `${days} days`;
}

export function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i ? 1 : 0)} ${units[i]}`;
}

export function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 5) return 'Burning the midnight oil';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('') || 'S';

/** yyyy-MM-dd in local time */
export const isoDay = (d = new Date()) => format(new Date(d), 'yyyy-MM-dd');

/** Value for <input type="datetime-local"> */
export const toLocalInput = (d) => (d ? format(new Date(d), "yyyy-MM-dd'T'HH:mm") : '');
