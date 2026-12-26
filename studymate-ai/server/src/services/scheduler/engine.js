/**
 * StudyMate AI scheduling engine (pure, deterministic — no DB or AI calls).
 *
 * The AI layer only contributes priority *weights*; every date/time decision is made
 * here so the timetable always respects availability, capacity and exam deadlines.
 *
 * Pipeline:
 *   1. buildBlocks       → candidate study blocks inside the student's window on study days,
 *                          spaced by the break duration, capped by daily capacity, avoiding busy time.
 *   2. reserveExamBlocks → final-revision + mock-test blocks in the days before each exam.
 *   3. assign            → chronological pass; each free block gets the best-scoring available
 *                          work piece (learning, spaced revision or chapter practice).
 *   4. addBreaks         → BREAK sessions between back-to-back study sessions.
 */
import { DateTime } from 'luxon';

const MIN_PIECE = 15; // minutes — never schedule shorter study sessions

// ───────────────────────────── helpers ─────────────────────────────

export function parseHHmm(value) {
  const [h, m] = String(value).split(':').map(Number);
  return { hour: h, minute: m };
}

export function overlaps(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

const dayKey = (dt) => dt.toISODate();

/** Round a DateTime up to the next quarter hour. */
function ceilQuarter(dt) {
  let t = dt.second || dt.millisecond ? dt.startOf('minute').plus({ minutes: 1 }) : dt.startOf('minute');
  const extra = (15 - (t.minute % 15)) % 15;
  if (extra) t = t.plus({ minutes: extra });
  return t;
}

// ───────────────────────────── 1. blocks ─────────────────────────────

/**
 * Generate candidate study blocks.
 * @returns {Array<{id, day, start: DateTime, end: DateTime, minutes, item?: object, reserved?: object}>}
 */
export function buildBlocks({ startDate, endDate, timeZone, preferences, busy = [], now = new Date() }) {
  const zone = timeZone || 'UTC';
  const { studyWindowStart, studyWindowEnd, dailyStudyHours, studyDays, sessionDuration, breakDuration } = preferences;
  const days = new Set((studyDays?.length ? studyDays : [1, 2, 3, 4, 5, 6, 7]).map(Number));
  const capacity = Math.round(dailyStudyHours * 60);
  const ws = parseHHmm(studyWindowStart);
  const we = parseHHmm(studyWindowEnd);
  const nowDt = DateTime.fromJSDate(now, { zone });

  const busyIntervals = busy
    .map((b) => ({ start: DateTime.fromJSDate(new Date(b.start), { zone }), end: DateTime.fromJSDate(new Date(b.end), { zone }) }))
    .sort((a, b) => a.start - b.start);

  const blocks = [];
  let day = DateTime.fromISO(startDate, { zone }).startOf('day');
  const last = DateTime.fromISO(endDate, { zone }).startOf('day');

  while (day <= last) {
    if (days.has(day.weekday)) {
      const windowStart = day.set({ hour: ws.hour, minute: ws.minute });
      const windowEnd = day.set({ hour: we.hour, minute: we.minute });
      let cursor = windowStart < nowDt ? ceilQuarter(nowDt) : windowStart;
      let used = 0;

      while (used + MIN_PIECE <= capacity) {
        const length = Math.min(sessionDuration, capacity - used);
        if (length < MIN_PIECE) break;
        let end = cursor.plus({ minutes: length });
        if (end > windowEnd) break;

        const clash = busyIntervals.find((b) => overlaps(cursor, end, b.start, b.end));
        if (clash) {
          cursor = ceilQuarter(clash.end.plus({ minutes: breakDuration }));
          continue;
        }

        blocks.push({ id: blocks.length, day: dayKey(day), start: cursor, end, minutes: length });
        used += length;
        cursor = end.plus({ minutes: breakDuration });
      }
    }
    day = day.plus({ days: 1 });
  }
  return blocks;
}

// ───────────────────────────── 2. exam reservations ─────────────────────────────

/**
 * Reserve blocks before each exam: final revision on the two study days before
 * the exam (2 blocks, then 1) and a mock test three study days before.
 */
export function reserveExamBlocks(blocks, exams, timeZone) {
  const zone = timeZone || 'UTC';
  const byDay = new Map();
  for (const b of blocks) {
    if (!byDay.has(b.day)) byDay.set(b.day, []);
    byDay.get(b.day).push(b);
  }
  const studyDaysSorted = [...byDay.keys()].sort();

  const reservations = [];
  for (const exam of exams) {
    if (!exam.subjectId) continue;
    const examStart = DateTime.fromJSDate(new Date(exam.examDate), { zone });
    const examDay = dayKey(examStart);
    const before = studyDaysSorted.filter((d) => d < examDay).slice(-3).reverse(); // nearest first

    const plan = [
      { offset: 0, count: 2, type: 'REVISION', title: `Final revision · ${exam.title}` },
      { offset: 1, count: 1, type: 'REVISION', title: `Revision · ${exam.title}` },
      { offset: 2, count: 1, type: 'PRACTICE', title: `Mock test · ${exam.title}` },
    ];
    for (const p of plan) {
      const d = before[p.offset];
      if (!d) continue;
      const free = byDay.get(d).filter((b) => !b.reserved && !b.item);
      // Use the latest free blocks of the day so earlier ones remain for learning.
      for (const b of free.slice(-p.count)) {
        b.reserved = { type: p.type, title: p.title, subjectId: exam.subjectId, examId: exam.id };
        reservations.push(b);
      }
    }
  }
  return reservations;
}

// ───────────────────────────── 3. assignment ─────────────────────────────

/** Split a work item into pieces no longer than one session. */
export function splitIntoPieces(item, sessionDuration) {
  const pieces = [];
  let remaining = Math.max(MIN_PIECE, Math.round(item.minutes));
  const total = Math.ceil(remaining / sessionDuration);
  let part = 1;
  while (remaining > 0) {
    let minutes = Math.min(sessionDuration, remaining);
    // Fold a tiny remainder into the previous piece's count rather than scheduling 5 minutes.
    if (remaining - minutes > 0 && remaining - minutes < MIN_PIECE) minutes = remaining - MIN_PIECE;
    pieces.push({ minutes, part, total });
    remaining -= minutes;
    part += 1;
  }
  pieces.forEach((p) => (p.total = pieces.length));
  return pieces;
}

function daysBetween(fromDay, toDt, zone) {
  return Math.max(0, toDt.startOf('day').diff(DateTime.fromISO(fromDay, { zone }), 'days').days);
}

/**
 * @param {object} input
 * @param {Array} input.items  learning work items:
 *   { key, subjectId, chapterId, topicId, title, subjectName, chapterTitle, minutes, priorityScore, deadline: Date|null, order }
 * @param {Array} input.exams  { id, subjectId, title, examDate }
 */
export function buildSchedule(input) {
  const {
    startDate,
    endDate,
    timeZone = 'UTC',
    preferences,
    items = [],
    exams = [],
    busy = [],
    now = new Date(),
    options = {},
  } = input;
  const zone = timeZone;
  const opts = {
    includeRevision: true,
    includePractice: true,
    includeBreaks: true,
    revisionIntervals: [1, 4],
    ...options,
  };

  const blocks = buildBlocks({ startDate, endDate, timeZone: zone, preferences, busy, now });
  const planEnd = DateTime.fromISO(endDate, { zone }).endOf('day');
  const examsInRange = exams.filter((e) => {
    const d = DateTime.fromJSDate(new Date(e.examDate), { zone });
    return d >= DateTime.fromISO(startDate, { zone }).startOf('day') && d <= planEnd.plus({ days: 1 });
  });
  if (opts.includeRevision) reserveExamBlocks(blocks, examsInRange, zone);

  // Per-subject queues of learning pieces in syllabus order.
  const queues = new Map();
  const piecesLeft = new Map(); // item key → pieces still queued
  const chapterItemsLeft = new Map(); // chapterId → items not yet fully scheduled (for practice tests)
  const sorted = [...items].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  for (const item of sorted) {
    const deadline = item.deadline ? DateTime.fromJSDate(new Date(item.deadline), { zone }) : null;
    const pieces = splitIntoPieces(item, preferences.sessionDuration).map((p) => ({ minutes: p.minutes, item, deadline }));
    if (!queues.has(item.subjectId)) queues.set(item.subjectId, []);
    queues.get(item.subjectId).push(...pieces);
    piecesLeft.set(item.key, pieces.length);
    if (item.chapterId) chapterItemsLeft.set(item.chapterId, (chapterItemsLeft.get(item.chapterId) ?? 0) + 1);
  }

  const followUps = []; // revision / practice work released during the pass
  const warnings = [];
  const unscheduled = [];
  const assigned = [];
  const lastSubjectByDay = new Map(); // day → [subjectIds in order]

  const takeFromQueue = (subjectId, piece) => {
    const q = queues.get(subjectId);
    const idx = q.indexOf(piece);
    if (idx >= 0) q.splice(idx, 1);
  };

  for (const block of blocks) {
    if (block.reserved) {
      assigned.push({ block, ...block.reserved, minutes: block.minutes, priorityScore: 2 });
      continue;
    }

    // Drop learning pieces whose deadline has passed — they cannot fit any more.
    for (const [subjectId, q] of queues) {
      for (const piece of [...q]) {
        if (piece.deadline && block.end > piece.deadline) {
          unscheduled.push(piece);
          takeFromQueue(subjectId, piece);
          piecesLeft.set(piece.item.key, -1); // incomplete item: no follow-ups
        }
      }
    }

    const todays = lastSubjectByDay.get(block.day) ?? [];
    const lastTwo = todays.slice(-2);
    const candidates = [];

    // Learning: the next piece of each of the first 3 items per subject queue. Pieces of one
    // item always stay in order; looking past the head lets hard/urgent topics move up.
    for (const [subjectId, q] of queues) {
      const seen = new Set();
      for (const piece of q) {
        if (seen.has(piece.item.key)) continue;
        seen.add(piece.item.key);
        if (seen.size > 3) break;
        const fits = piece.minutes <= block.minutes;
        // A long piece may be split to fill a shorter block if a useful remainder is left.
        const splittable = !fits && block.minutes >= 25 && piece.minutes - block.minutes >= MIN_PIECE;
        if (!fits && !splittable) continue;

        const daysLeft = piece.deadline ? daysBetween(block.day, piece.deadline, zone) : 60;
        const urgency = 1 / Math.max(1, daysLeft);
        let score = piece.item.priorityScore * (1 + 3 * urgency);
        if (seen.size > 1) score *= 0.9; // prefer syllabus order unless clearly more important
        if (!fits) score *= 0.95;
        // Interleave subjects: avoid three sessions of the same subject in a row.
        if (lastTwo.length === 2 && lastTwo.every((s) => s === subjectId)) score *= 0.5;
        candidates.push({ score, piece, subjectId, minutes: fits ? piece.minutes : block.minutes });
      }
    }

    // Revision / practice follow-ups that have been released.
    for (const f of followUps) {
      if (f.done || f.releaseDay > block.day) continue;
      const overdueDays = daysBetween(f.releaseDay, DateTime.fromISO(block.day, { zone }), zone);
      let score = f.priorityScore * (1.3 + 0.4 * overdueDays);
      if (lastTwo.length === 2 && lastTwo.every((s) => s === f.subjectId)) score *= 0.5;
      candidates.push({ score, followUp: f, subjectId: f.subjectId });
    }

    if (candidates.length === 0) continue;
    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];

    if (best.piece) {
      const { piece, minutes } = best;
      const { item } = piece;
      let finished = false;
      if (minutes < piece.minutes) {
        piece.minutes -= minutes; // remainder stays at the same queue position
      } else {
        takeFromQueue(best.subjectId, piece);
        const left = piecesLeft.get(item.key) - 1;
        piecesLeft.set(item.key, left);
        finished = left === 0;
      }
      assigned.push({
        block,
        type: 'LEARNING',
        itemKey: item.key,
        title: item.title,
        subjectId: item.subjectId,
        chapterId: item.chapterId ?? null,
        topicId: item.topicId ?? null,
        minutes,
        priorityScore: item.priorityScore,
      });

      // Release spaced revision once the whole item has been scheduled.
      if (finished && opts.includeRevision) {
        opts.revisionIntervals.forEach((gap, i) => {
          const releaseDay = DateTime.fromISO(block.day, { zone }).plus({ days: gap }).toISODate();
          if (DateTime.fromISO(releaseDay, { zone }) > planEnd) return;
          mergeRevision(followUps, {
            subjectId: item.subjectId,
            releaseDay,
            topicTitle: item.title,
            topicId: item.topicId ?? null,
            chapterId: item.chapterId ?? null,
            minutes: Math.max(MIN_PIECE, Math.round(item.minutes * (i === 0 ? 0.2 : 0.1))),
            priorityScore: item.priorityScore,
            maxMinutes: preferences.sessionDuration,
          });
        });
      }
      // Release a practice test once every item of a chapter has been scheduled.
      if (finished && item.chapterId && opts.includePractice) {
        const left = (chapterItemsLeft.get(item.chapterId) ?? 1) - 1;
        chapterItemsLeft.set(item.chapterId, left);
        if (left === 0 && item.chapterTitle) {
          followUps.push({
            kind: 'PRACTICE',
            subjectId: item.subjectId,
            chapterId: item.chapterId,
            topicId: null,
            title: `Practice test · ${item.chapterTitle}`,
            releaseDay: DateTime.fromISO(block.day, { zone }).plus({ days: 1 }).toISODate(),
            minutes: Math.min(30, preferences.sessionDuration),
            priorityScore: item.priorityScore,
          });
        }
      }
    } else {
      const f = best.followUp;
      f.done = true;
      assigned.push({
        block,
        type: f.kind,
        title: f.title,
        subjectId: f.subjectId,
        chapterId: f.chapterId ?? null,
        topicId: f.topicId ?? null,
        minutes: Math.min(f.minutes, block.minutes),
        priorityScore: f.priorityScore,
      });
    }
    lastSubjectByDay.set(block.day, [...todays, best.subjectId]);
  }

  // Anything still queued did not fit in the plan window.
  for (const q of queues.values()) unscheduled.push(...q);
  const pendingFollowUps = followUps.filter((f) => !f.done).length;

  // Number multi-session items in chronological order: "Limits (part 2/3)".
  const partsTotal = new Map();
  for (const a of assigned) if (a.itemKey) partsTotal.set(a.itemKey, (partsTotal.get(a.itemKey) ?? 0) + 1);
  const partsSeen = new Map();
  for (const a of assigned) {
    if (!a.itemKey || partsTotal.get(a.itemKey) < 2) continue;
    const n = (partsSeen.get(a.itemKey) ?? 0) + 1;
    partsSeen.set(a.itemKey, n);
    a.title = `${a.title} (part ${n}/${partsTotal.get(a.itemKey)})`;
  }

  // Build session objects (end = start + piece minutes).
  const sessions = assigned
    .map((a) => {
      const start = a.block.start;
      const end = start.plus({ minutes: a.minutes });
      return {
        type: a.type,
        title: a.title,
        subjectId: a.subjectId,
        chapterId: a.chapterId ?? null,
        topicId: a.topicId ?? null,
        startTime: start.toJSDate(),
        endTime: end.toJSDate(),
        durationMinutes: a.minutes,
        priorityScore: Math.round((a.priorityScore ?? 1) * 100) / 100,
      };
    })
    .sort((a, b) => a.startTime - b.startTime);

  if (opts.includeBreaks && preferences.breakDuration > 0) addBreaks(sessions, preferences.breakDuration);

  // Warnings
  const unscheduledBySubject = new Map();
  for (const p of unscheduled) {
    const s = p.item.subjectName ?? `Subject ${p.item.subjectId}`;
    unscheduledBySubject.set(s, (unscheduledBySubject.get(s) ?? 0) + p.minutes);
  }
  for (const [subject, minutes] of unscheduledBySubject) {
    warnings.push(
      `${formatMinutes(minutes)} of ${subject} could not be scheduled before its deadline or the end of the plan. ` +
        'Consider extending the plan, adding study days, or increasing daily hours.'
    );
  }
  if (pendingFollowUps > 0) warnings.push(`${pendingFollowUps} revision/practice session(s) fell outside the plan window.`);
  if (blocks.length === 0) warnings.push('No study time is available in this period. Check your study days and study window in Settings.');

  return {
    sessions,
    unscheduledMinutes: unscheduled.reduce((m, p) => m + p.minutes, 0),
    warnings,
    summary: summarize(sessions),
  };
}

function mergeRevision(followUps, r) {
  const existing = followUps.find(
    (f) => f.kind === 'REVISION' && !f.done && f.subjectId === r.subjectId && f.releaseDay === r.releaseDay && f.minutes + r.minutes <= r.maxMinutes
  );
  if (existing) {
    existing.minutes += r.minutes;
    existing.topics.push(r.topicTitle);
    existing.title = `Revise: ${existing.topics.join(', ')}`.slice(0, 180);
    if (existing.topicId !== r.topicId) existing.topicId = null;
    return;
  }
  followUps.push({
    kind: 'REVISION',
    subjectId: r.subjectId,
    chapterId: r.chapterId,
    topicId: r.topicId,
    topics: [r.topicTitle],
    title: `Revise: ${r.topicTitle}`.slice(0, 180),
    releaseDay: r.releaseDay,
    minutes: r.minutes,
    priorityScore: r.priorityScore,
  });
}

// ───────────────────────────── 4. breaks ─────────────────────────────

/** Insert BREAK sessions between consecutive study sessions on the same day (mutates). */
export function addBreaks(sessions, breakMinutes) {
  const breaks = [];
  for (let i = 0; i < sessions.length - 1; i += 1) {
    const a = sessions[i];
    const b = sessions[i + 1];
    const gap = (b.startTime - a.endTime) / 60000;
    if (gap >= breakMinutes && gap <= breakMinutes + 15 && a.startTime.toDateString() === b.startTime.toDateString()) {
      const start = a.endTime;
      breaks.push({
        type: 'BREAK',
        title: 'Break',
        subjectId: null,
        chapterId: null,
        topicId: null,
        startTime: start,
        endTime: new Date(start.getTime() + breakMinutes * 60000),
        durationMinutes: breakMinutes,
        priorityScore: null,
      });
    }
  }
  sessions.push(...breaks);
  sessions.sort((x, y) => x.startTime - y.startTime);
  return sessions;
}

// ───────────────────────────── summary ─────────────────────────────

export function summarize(sessions) {
  const bySubject = {};
  const byType = { LEARNING: 0, REVISION: 0, PRACTICE: 0, BREAK: 0 };
  const byTopic = {};
  let studyMinutes = 0;
  for (const s of sessions) {
    byType[s.type] = (byType[s.type] ?? 0) + 1;
    if (s.type === 'BREAK') continue;
    studyMinutes += s.durationMinutes;
    if (s.subjectId) bySubject[s.subjectId] = (bySubject[s.subjectId] ?? 0) + s.durationMinutes;
    if (s.topicId) byTopic[s.topicId] = (byTopic[s.topicId] ?? 0) + s.durationMinutes;
  }
  return { studyMinutes, sessionCounts: byType, minutesBySubject: bySubject, minutesByTopic: byTopic };
}

export function formatMinutes(min) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

// ───────────────────────────── rescheduling ─────────────────────────────

/**
 * Find new slots for missed/incomplete sessions without moving anything else.
 * @param {object} input
 * @param {Array} input.sessions  sessions to reschedule: { id, durationMinutes, subjectId, deadline: Date|null, priorityScore }
 * @param {Array} input.busy      existing future sessions: { start, end, type }
 * @returns {Array<{ sessionId, startTime, endTime, reason } | { sessionId, error }>}
 */
export function findRescheduleSlots({ sessions, busy, preferences, timeZone = 'UTC', now = new Date(), horizonDays = 14 }) {
  const zone = timeZone;
  const { studyWindowStart, studyWindowEnd, dailyStudyHours, studyDays, breakDuration } = preferences;
  const days = new Set((studyDays?.length ? studyDays : [1, 2, 3, 4, 5, 6, 7]).map(Number));
  const capacity = Math.round(dailyStudyHours * 60);
  const ws = parseHHmm(studyWindowStart);
  const we = parseHHmm(studyWindowEnd);
  const nowDt = DateTime.fromJSDate(now, { zone });

  const occupied = busy.map((b) => ({
    start: DateTime.fromJSDate(new Date(b.start), { zone }),
    end: DateTime.fromJSDate(new Date(b.end), { zone }),
    study: b.type !== 'BREAK',
  }));

  // Most urgent (earliest deadline, then highest priority) first.
  const ordered = [...sessions].sort((a, b) => {
    const da = a.deadline ? new Date(a.deadline).getTime() : Infinity;
    const db = b.deadline ? new Date(b.deadline).getTime() : Infinity;
    return da - db || (b.priorityScore ?? 1) - (a.priorityScore ?? 1);
  });

  const proposals = [];
  for (const s of ordered) {
    const deadline = s.deadline ? DateTime.fromJSDate(new Date(s.deadline), { zone }) : null;
    let found = null;

    for (let d = 0; d <= horizonDays && !found; d += 1) {
      const day = nowDt.startOf('day').plus({ days: d });
      if (!days.has(day.weekday)) continue;
      const windowStart = day.set({ hour: ws.hour, minute: ws.minute });
      const windowEnd = day.set({ hour: we.hour, minute: we.minute });
      const dayLoad = occupied
        .filter((o) => o.study && dayKey(o.start) === dayKey(day))
        .reduce((m, o) => m + o.end.diff(o.start, 'minutes').minutes, 0);
      if (dayLoad + s.durationMinutes > capacity) continue;

      let cursor = windowStart < nowDt ? ceilQuarter(nowDt) : windowStart;
      while (cursor.plus({ minutes: s.durationMinutes }) <= windowEnd) {
        const end = cursor.plus({ minutes: s.durationMinutes });
        if (deadline && end > deadline) break;
        // Keep a break-sized gap around existing sessions.
        const clash = occupied.find((o) =>
          overlaps(cursor, end, o.start.minus({ minutes: breakDuration }), o.end.plus({ minutes: breakDuration }))
        );
        if (!clash) {
          found = { start: cursor, end };
          break;
        }
        cursor = ceilQuarter(clash.end.plus({ minutes: breakDuration }));
      }
      if (deadline && day > deadline) break;
    }

    if (found) {
      occupied.push({ start: found.start, end: found.end, study: true });
      proposals.push({
        sessionId: s.id,
        startTime: found.start.toJSDate(),
        endTime: found.end.toJSDate(),
        reason: deadline
          ? `Earliest free slot within your study window before ${deadline.toFormat('d LLL')}`
          : 'Earliest free slot within your study window and daily capacity',
      });
    } else {
      proposals.push({
        sessionId: s.id,
        error: deadline
          ? 'No free slot fits before the exam deadline. Try freeing time or increasing daily study hours.'
          : `No free slot in the next ${horizonDays} days. Try increasing daily study hours.`,
      });
    }
  }
  return proposals;
}
