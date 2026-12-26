import { DateTime } from 'luxon';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { ok, created, noContent, getPagination, paginationMeta } from '../utils/response.js';
import { ApiError } from '../utils/ApiError.js';
import { assertOwnedRefs, findOwned } from '../utils/ownership.js';
import { sm2 } from '../services/sm2.js';
import { generateJson } from '../services/groq.service.js';
import { getPreferences } from '../services/user.service.js';
import { syncChapterStatus } from '../services/progress.service.js';

const cardInclude = { subject: { select: { id: true, name: true, color: true } }, topic: { select: { id: true, title: true } } };

async function endOfToday(userId) {
  const prefs = await getPreferences(userId);
  return DateTime.now().setZone(prefs.timeZone || 'UTC').endOf('day').toJSDate();
}

export async function due(req, res) {
  const { limit = 50, subjectId } = req.valid.query;
  const where = { userId: req.user.id, dueDate: { lte: await endOfToday(req.user.id) }, ...(subjectId ? { subjectId } : {}) };
  const [cards, total] = await Promise.all([
    prisma.revisionCard.findMany({ where, orderBy: { dueDate: 'asc' }, take: limit, include: cardInclude }),
    prisma.revisionCard.count({ where }),
  ]);
  return ok(res, cards, { meta: { total } });
}

export async function list(req, res) {
  const { subjectId, topicId, search } = req.valid.query;
  const pg = getPagination(req.valid.query, { defaultSize: 50 });
  const where = {
    userId: req.user.id,
    ...(subjectId ? { subjectId } : {}),
    ...(topicId ? { topicId } : {}),
    ...(search ? { OR: [{ front: { contains: search } }, { back: { contains: search } }] } : {}),
  };
  const [cards, total] = await Promise.all([
    prisma.revisionCard.findMany({ where, orderBy: { createdAt: 'desc' }, skip: pg.skip, take: pg.take, include: cardInclude }),
    prisma.revisionCard.count({ where }),
  ]);
  return ok(res, cards, { meta: paginationMeta(pg, total) });
}

export async function create(req, res) {
  const body = req.valid.body;
  const cards = 'cards' in body ? body.cards : [body];
  for (const c of cards) await assertOwnedRefs(req.user.id, c);
  const now = new Date();
  await prisma.revisionCard.createMany({
    data: cards.map((c) => ({ ...c, source: c.source ?? 'MANUAL', userId: req.user.id, dueDate: now })),
  });
  return created(res, { created: cards.length }, `${cards.length} flashcard${cards.length > 1 ? 's' : ''} added to your deck`);
}

export async function update(req, res) {
  await findOwned('revisionCard', req.valid.params.id, req.user.id, { label: 'Flashcard' });
  await assertOwnedRefs(req.user.id, req.valid.body);
  const card = await prisma.revisionCard.update({ where: { id: req.valid.params.id }, data: req.valid.body, include: cardInclude });
  return ok(res, card, { message: 'Flashcard updated' });
}

export async function remove(req, res) {
  await findOwned('revisionCard', req.valid.params.id, req.user.id, { label: 'Flashcard' });
  await prisma.revisionCard.delete({ where: { id: req.valid.params.id } });
  return noContent(res);
}

export async function review(req, res) {
  const { cardId, rating } = req.valid.body;
  const card = await findOwned('revisionCard', cardId, req.user.id, { label: 'Flashcard' });
  const next = sm2(card, rating);
  const [updated] = await prisma.$transaction([
    prisma.revisionCard.update({ where: { id: card.id }, data: { ...next, lastReviewedAt: new Date() }, include: cardInclude }),
    prisma.revisionReview.create({
      data: { userId: req.user.id, cardId: card.id, rating, previousInterval: card.intervalDays, newInterval: next.intervalDays, easeFactor: next.easeFactor },
    }),
  ]);
  return ok(res, updated);
}

/** Topics that need revision: flagged NEEDS_REVISION, or completed but not studied for 7+ days. */
export async function topics(req, res) {
  const stale = new Date(Date.now() - 7 * 86_400_000);
  const items = await prisma.topic.findMany({
    where: {
      userId: req.user.id,
      OR: [{ status: 'NEEDS_REVISION' }, { status: 'COMPLETED', OR: [{ lastStudiedAt: { lt: stale } }, { lastStudiedAt: null }] }],
    },
    orderBy: [{ status: 'desc' }, { mastery: 'asc' }, { lastStudiedAt: 'asc' }],
    take: 50,
    include: { subject: { select: { id: true, name: true, color: true } }, chapter: { select: { id: true, title: true } } },
  });
  return ok(res, items);
}

const MASTERY_DELTA = { AGAIN: -10, HARD: 0, GOOD: 5, EASY: 10 };

export async function reviewTopic(req, res) {
  const topic = await findOwned('topic', req.valid.params.id, req.user.id, { label: 'Topic' });
  const { rating } = req.valid.body;
  const mastery = Math.max(0, Math.min(100, topic.mastery + MASTERY_DELTA[rating]));
  let status = topic.status;
  if (rating === 'AGAIN') status = 'NEEDS_REVISION';
  else if ((rating === 'GOOD' || rating === 'EASY') && topic.status === 'NEEDS_REVISION') status = 'COMPLETED';
  const updated = await prisma.topic.update({
    where: { id: topic.id },
    data: { mastery, status, lastStudiedAt: new Date(), ...(status === 'COMPLETED' && topic.status !== 'COMPLETED' ? { completedAt: new Date() } : {}) },
  });
  if (status !== topic.status) await syncChapterStatus(topic.chapterId);
  return ok(res, updated, { message: 'Topic revision recorded' });
}

export async function history(req, res) {
  const pg = getPagination(req.query, { defaultSize: 30 });
  const where = { userId: req.user.id };
  const [items, total] = await Promise.all([
    prisma.revisionReview.findMany({
      where,
      orderBy: { reviewedAt: 'desc' },
      skip: pg.skip,
      take: pg.take,
      include: { card: { select: { id: true, front: true, subject: { select: { name: true, color: true } } } } },
    }),
    prisma.revisionReview.count({ where }),
  ]);
  return ok(res, items, { meta: paginationMeta(pg, total) });
}

export async function stats(req, res) {
  const userId = req.user.id;
  const prefs = await getPreferences(userId);
  const zone = prefs.timeZone || 'UTC';
  const today = DateTime.now().setZone(zone);
  const since = today.minus({ days: 29 }).startOf('day');

  const [total, dueToday, mastered, reviews, upcoming] = await Promise.all([
    prisma.revisionCard.count({ where: { userId } }),
    prisma.revisionCard.count({ where: { userId, dueDate: { lte: today.endOf('day').toJSDate() } } }),
    prisma.revisionCard.count({ where: { userId, intervalDays: { gte: 21 } } }),
    prisma.revisionReview.findMany({ where: { userId, reviewedAt: { gte: since.toJSDate() } }, select: { rating: true, reviewedAt: true } }),
    prisma.revisionCard.findMany({
      where: { userId, dueDate: { gt: today.endOf('day').toJSDate(), lte: today.plus({ days: 30 }).endOf('day').toJSDate() } },
      select: { dueDate: true },
    }),
  ]);

  const ratings = { AGAIN: 0, HARD: 0, GOOD: 0, EASY: 0 };
  const perDay = new Map();
  for (const r of reviews) {
    ratings[r.rating] += 1;
    const d = DateTime.fromJSDate(r.reviewedAt, { zone }).toISODate();
    perDay.set(d, (perDay.get(d) ?? 0) + 1);
  }
  const daily = [];
  for (let i = 13; i >= 0; i -= 1) {
    const d = today.minus({ days: i }).toISODate();
    daily.push({ date: d, reviews: perDay.get(d) ?? 0 });
  }
  const calendar = new Map();
  for (const c of upcoming) {
    const d = DateTime.fromJSDate(c.dueDate, { zone }).toISODate();
    calendar.set(d, (calendar.get(d) ?? 0) + 1);
  }

  return ok(res, {
    total,
    dueToday,
    mastered,
    reviewsLast30Days: reviews.length,
    // Share of reviews answered without lapsing (Hard/Good/Easy).
    retentionRate: reviews.length ? Math.round(((reviews.length - ratings.AGAIN) / reviews.length) * 100) : null,
    ratings,
    daily,
    upcoming: [...calendar].map(([date, count]) => ({ date, count })).sort((a, b) => a.date.localeCompare(b.date)),
  });
}

const aiCardsSchema = z.object({
  cards: z.array(z.object({ front: z.string().trim().min(2).max(500), back: z.string().trim().min(1).max(1500) })).min(1).max(40),
});

/** AI flashcards for a topic or subject. Returned for review — saved only via POST /cards. */
export async function generate(req, res) {
  const { topicId, subjectId, count } = req.valid.body;
  let label;
  let context;
  let ids = {};
  if (topicId) {
    const topic = await prisma.topic.findFirst({
      where: { id: topicId, userId: req.user.id },
      include: { subject: { select: { id: true, name: true } }, chapter: { select: { title: true } } },
    });
    if (!topic) throw ApiError.notFound('Topic');
    label = topic.title;
    context = `Subject: ${topic.subject.name}\nChapter: ${topic.chapter.title}\nTopic: ${topic.title}${topic.notes ? `\nStudent notes: ${topic.notes.slice(0, 1500)}` : ''}`;
    ids = { topicId: topic.id, subjectId: topic.subject.id };
  } else {
    const subject = await prisma.subject.findFirst({
      where: { id: subjectId, userId: req.user.id },
      include: { chapters: { include: { topics: { select: { title: true } } } } },
    });
    if (!subject) throw ApiError.notFound('Subject');
    label = subject.name;
    context = `Subject: ${subject.name}\n${subject.chapters.map((c) => `Chapter ${c.title}: ${c.topics.map((t) => t.title).join(', ')}`).join('\n')}`;
    ids = { subjectId: subject.id };
  }
  const user = await prisma.user.findUnique({ where: { id: req.user.id }, select: { educationLevel: true } });
  const { cards } = await generateJson({
    userId: req.user.id,
    feature: 'revision.generate',
    schema: aiCardsSchema,
    system: `You create accurate active-recall flashcards for a ${user.educationLevel.toLowerCase().replace('_', ' ')} student. One concept per card; concise answers; no trick questions. Use LaTeX ($...$) for maths.`,
    prompt: `${context}\n\nCreate ${count} flashcards. Return JSON: { "cards": [{ "front": "question", "back": "answer" }] }`,
  });
  return ok(res, { label, cards: cards.slice(0, count).map((c) => ({ ...c, ...ids, source: 'AI_TOPIC' })) });
}
