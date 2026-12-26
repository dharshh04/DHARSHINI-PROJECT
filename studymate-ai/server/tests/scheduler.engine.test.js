import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { buildBlocks, buildSchedule, findRescheduleSlots, splitIntoPieces } from '../src/services/scheduler/engine.js';

const prefs = {
  studyWindowStart: '17:00',
  studyWindowEnd: '21:00',
  dailyStudyHours: 3,
  studyDays: [1, 2, 3, 4, 5, 6, 7],
  sessionDuration: 50,
  breakDuration: 10,
};
const zone = 'Asia/Kolkata';
// A fixed "now" well before the plan window so every block is in the future.
const now = DateTime.fromISO('2030-01-06T08:00', { zone }).toJSDate(); // Sunday morning
const startDate = '2030-01-07'; // Monday
const endDate = '2030-01-20';

const item = (key, subjectId, minutes, extra = {}) => ({
  key,
  subjectId,
  subjectName: `S${subjectId}`,
  chapterId: extra.chapterId ?? subjectId * 10,
  chapterTitle: `Chapter ${subjectId}`,
  topicId: extra.topicId ?? null,
  title: `Topic ${key}`,
  minutes,
  priorityScore: extra.priorityScore ?? 1,
  deadline: extra.deadline ?? null,
  order: extra.order ?? 0,
});

const noOverlaps = (sessions) => {
  const sorted = [...sessions].sort((a, b) => a.startTime - b.startTime);
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i].startTime < sorted[i - 1].endTime) return false;
  }
  return true;
};

const local = (d) => DateTime.fromJSDate(d, { zone });

describe('scheduler engine', () => {
  it('builds blocks inside the study window, within daily capacity and on study days only', () => {
    const blocks = buildBlocks({ startDate, endDate: '2030-01-13', timeZone: zone, preferences: { ...prefs, studyDays: [1, 3, 5] }, now });
    const days = new Set(blocks.map((b) => b.day));
    expect([...days]).toEqual(['2030-01-07', '2030-01-09', '2030-01-11']);
    for (const day of days) {
      const dayBlocks = blocks.filter((b) => b.day === day);
      expect(dayBlocks.reduce((m, b) => m + b.minutes, 0)).toBeLessThanOrEqual(180);
      for (const b of dayBlocks) {
        expect(b.start.hour).toBeGreaterThanOrEqual(17);
        expect(b.end <= b.start.set({ hour: 21, minute: 0 })).toBe(true);
      }
    }
  });

  it('never schedules over busy time', () => {
    const busyStart = DateTime.fromISO('2030-01-07T17:30', { zone });
    const busy = [{ start: busyStart.toJSDate(), end: busyStart.plus({ minutes: 90 }).toJSDate() }];
    const blocks = buildBlocks({ startDate, endDate: startDate, timeZone: zone, preferences: prefs, busy, now });
    for (const b of blocks) {
      expect(b.end <= busyStart || b.start >= busyStart.plus({ minutes: 90 })).toBe(true);
    }
  });

  it('produces a conflict-free plan with breaks, revision and practice sessions', () => {
    const items = [item('a', 1, 120, { order: 1 }), item('b', 1, 60, { order: 2 }), item('c', 2, 90, { order: 3, chapterId: 20 })];
    const result = buildSchedule({ startDate, endDate, timeZone: zone, preferences: prefs, items, now });
    expect(noOverlaps(result.sessions)).toBe(true);
    const types = new Set(result.sessions.map((s) => s.type));
    expect(types).toEqual(new Set(['LEARNING', 'BREAK', 'REVISION', 'PRACTICE']));
    const learning = result.sessions.filter((s) => s.type === 'LEARNING');
    expect(learning.reduce((m, s) => m + s.durationMinutes, 0)).toBe(270);
    expect(result.unscheduledMinutes).toBe(0);
  });

  it('keeps the parts of one topic in order', () => {
    const items = [item('long', 1, 200, { order: 1 }), item('short', 1, 30, { order: 2 })];
    const { sessions } = buildSchedule({ startDate, endDate, timeZone: zone, preferences: prefs, items, now });
    const parts = sessions.filter((s) => s.title.startsWith('Topic long'));
    parts.forEach((s, i) => expect(s.title).toContain(`part ${i + 1}/${parts.length}`));
  });

  it('respects exam deadlines and reserves final revision before the exam', () => {
    const exam = { id: 1, subjectId: 1, title: 'Maths Final', examDate: DateTime.fromISO('2030-01-12T09:00', { zone }).toJSDate() };
    const deadline = DateTime.fromISO('2030-01-12', { zone }).startOf('day').toJSDate();
    const items = [item('m1', 1, 240, { deadline, priorityScore: 1.2 }), item('p1', 2, 240, { order: 5 })];
    const { sessions } = buildSchedule({ startDate, endDate, timeZone: zone, preferences: prefs, items, exams: [exam], now });
    const maths = sessions.filter((s) => s.subjectId === 1 && s.type === 'LEARNING');
    for (const s of maths) expect(s.endTime <= deadline).toBe(true);
    const finals = sessions.filter((s) => s.title.includes('Maths Final'));
    expect(finals.length).toBeGreaterThanOrEqual(3);
    for (const s of finals) expect(s.startTime < exam.examDate).toBe(true);
  });

  it('reports work that cannot fit before a deadline instead of silently dropping it', () => {
    const deadline = DateTime.fromISO('2030-01-08', { zone }).startOf('day').toJSDate();
    const { warnings, unscheduledMinutes } = buildSchedule({
      startDate,
      endDate,
      timeZone: zone,
      preferences: prefs,
      items: [item('huge', 1, 600, { deadline })],
      now,
      options: { includeRevision: false },
    });
    expect(unscheduledMinutes).toBeGreaterThan(0);
    expect(warnings.join(' ')).toMatch(/could not be scheduled/);
  });

  it('prioritises the higher-priority subject first', () => {
    const items = [item('low', 1, 50, { priorityScore: 0.8, order: 1 }), item('high', 2, 50, { priorityScore: 1.4, order: 2 })];
    const { sessions } = buildSchedule({ startDate, endDate, timeZone: zone, preferences: prefs, items, now });
    const firstLearning = sessions.find((s) => s.type === 'LEARNING');
    expect(firstLearning.subjectId).toBe(2);
  });

  it('splits long work into session-sized pieces with no tiny remainder', () => {
    const pieces = splitIntoPieces({ minutes: 105 }, 50);
    expect(pieces.reduce((m, p) => m + p.minutes, 0)).toBe(105);
    expect(Math.min(...pieces.map((p) => p.minutes))).toBeGreaterThanOrEqual(15);
  });

  it('finds reschedule slots that avoid existing sessions and respect deadlines', () => {
    const busyStart = DateTime.fromISO('2030-01-06T17:00', { zone });
    const busy = [{ start: busyStart.toJSDate(), end: busyStart.plus({ minutes: 50 }).toJSDate(), type: 'LEARNING' }];
    const proposals = findRescheduleSlots({
      sessions: [{ id: 1, durationMinutes: 50, subjectId: 1, deadline: null }],
      busy,
      preferences: prefs,
      timeZone: zone,
      now,
    });
    expect(proposals[0].error).toBeUndefined();
    const start = local(proposals[0].startTime);
    expect(start >= busyStart.plus({ minutes: 60 })).toBe(true);
    expect(start.hour).toBeGreaterThanOrEqual(17);
  });

  it('returns an error proposal when no slot fits before the deadline', () => {
    const proposals = findRescheduleSlots({
      sessions: [{ id: 1, durationMinutes: 50, subjectId: 1, deadline: DateTime.fromISO('2030-01-06T12:00', { zone }).toJSDate() }],
      busy: [],
      preferences: prefs,
      timeZone: zone,
      now,
    });
    expect(proposals[0].error).toMatch(/No free slot/);
  });
});
