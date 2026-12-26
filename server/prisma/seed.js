/**
 * Development seed — creates a demo student with realistic sample data.
 *   npm run db:seed
 * Demo login: demo@studymate.ai / Demo@12345  (development only)
 * Safe to re-run: the demo account is deleted and recreated.
 */
import fs from 'node:fs/promises';
import { DateTime } from 'luxon';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';
import { hashPassword } from '../src/services/auth.service.js';
import { defaultPreferences } from '../src/services/user.service.js';
import { sm2 } from '../src/services/sm2.js';
import { approvePlan, generatePlan } from '../src/services/planner.service.js';
import { ingestDocument, userUploadDir } from '../src/services/document.service.js';

if (env.isProd) {
  console.error('Refusing to seed demo data in production.');
  process.exit(1);
}

const DEMO_EMAIL = 'demo@studymate.ai';
const DEMO_PASSWORD = 'Demo@12345';
const ZONE = process.env.SEED_TIMEZONE || 'Asia/Kolkata';
const now = DateTime.now().setZone(ZONE);
const day = (offset, hour = 18, minute = 0) => now.startOf('day').plus({ days: offset }).set({ hour, minute }).toJSDate();

const SYLLABUS = [
  {
    name: 'Mathematics',
    color: '#257DE0',
    difficulty: 'HARD',
    priority: 'HIGH',
    chapters: [
      ['Limits & Continuity', 4, [['Limits', 'COMPLETED', 85], ['Continuity', 'COMPLETED', 70], ['L\'Hôpital\'s rule', 'IN_PROGRESS', 45]]],
      ['Differentiation', 6, [['Derivative rules', 'COMPLETED', 75], ['Chain rule', 'NEEDS_REVISION', 35], ['Implicit differentiation', 'NOT_STARTED', 0]]],
      ['Integration', 8, [['Indefinite integrals', 'NOT_STARTED', 0], ['Definite integrals', 'NOT_STARTED', 0], ['Integration by parts', 'NOT_STARTED', 0]]],
    ],
  },
  {
    name: 'Physics',
    color: '#F47230',
    difficulty: 'MEDIUM',
    priority: 'MEDIUM',
    chapters: [
      ['Kinematics', 4, [['Motion in a straight line', 'COMPLETED', 90], ['Projectile motion', 'COMPLETED', 80]]],
      ['Laws of Motion', 5, [['Newton\'s laws', 'COMPLETED', 72], ['Friction', 'IN_PROGRESS', 50], ['Circular motion', 'NOT_STARTED', 0]]],
      ['Work, Energy & Power', 5, [['Work-energy theorem', 'NOT_STARTED', 0], ['Conservation of energy', 'NOT_STARTED', 0]]],
    ],
  },
  {
    name: 'Computer Science',
    color: '#00B894',
    difficulty: 'MEDIUM',
    priority: 'HIGH',
    chapters: [
      ['Data Structures', 6, [['Arrays & strings', 'COMPLETED', 88], ['Linked lists', 'COMPLETED', 76], ['Stacks & queues', 'IN_PROGRESS', 55], ['Trees', 'NOT_STARTED', 0]]],
      ['Algorithms', 6, [['Sorting', 'COMPLETED', 82], ['Binary search', 'NEEDS_REVISION', 40], ['Recursion', 'NOT_STARTED', 0]]],
    ],
  },
];

// Plain-text study notes uploaded as a sample document (extracted and chunked by the real pipeline).
const STUDY_NOTES = `Searching and Sorting: Revision Notes
Unit 2, Algorithms. B.Sc. Computer Science

1. Linear search
Linear search checks each element in turn until it finds the target or reaches the end of the list. It works on unsorted data and needs no extra memory. Its worst-case time complexity is O(n), because the target may be the last element or missing entirely. Linear search is the sensible choice for small lists, or for data that changes too often to keep sorted.

2. Binary search
Binary search finds a target in a sorted array by repeatedly halving the search interval. Compare the target with the middle element: if they are equal the search ends; if the target is smaller, continue in the left half; otherwise continue in the right half. Because every comparison discards half of the remaining elements, the worst-case time complexity is O(log n). Searching one million sorted items takes at most about 20 comparisons.

The precondition matters: binary search only works when the array is sorted. On unsorted data the discarded half might contain the target, so the algorithm can report "not found" for an element that is present.

Common mistakes: computing the middle index as (low + high) / 2 can overflow in languages with fixed-size integers, so prefer low + (high - low) / 2. Off-by-one errors in the loop condition (low <= high versus low < high) are the most frequent bug in exam answers.

3. Sorting algorithms
Bubble sort repeatedly swaps adjacent elements that are out of order. It is simple, but it runs in O(n^2) time in the average and worst case.

Insertion sort builds a sorted prefix one element at a time. It is O(n^2) in the worst case but close to O(n) on nearly sorted input, which makes it useful for small or almost-ordered arrays.

Merge sort divides the array into halves, sorts each half recursively and merges the two sorted halves. It always runs in O(n log n) time and is stable, meaning equal elements keep their original relative order. Its drawback is the O(n) extra memory needed for merging.

Quick sort picks a pivot, partitions the array into elements smaller and larger than the pivot, and sorts the partitions recursively. Its average time is O(n log n), but a consistently bad pivot (for example, always choosing the first element of an already sorted array) degrades it to O(n^2). Quick sort is not stable in its usual in-place form.

4. Choosing an algorithm
Stability matters when sorting records by one key after another, such as sorting students by marks and then by name. Memory matters on large data sets: in-place algorithms such as quick sort and heap sort avoid the extra array that merge sort needs. For searching, sort once and use binary search when the same data will be searched many times; for a one-off lookup, a single linear search is cheaper than sorting first.

Key terms
Time complexity: how the running time grows with the input size n.
Stable sort: a sort that preserves the relative order of equal elements.
In-place algorithm: an algorithm that needs only a small, constant amount of extra memory.
Pivot: the element quick sort uses to partition the array.
`;

const SAMPLE_NOTES = {
  SHORT_SUMMARY: [
    'These notes compare searching and sorting algorithms by speed, memory and stability. **Linear search** checks every element (O(n)) and works on unsorted data. **Binary search** halves a *sorted* array at each step (O(log n)); on unsorted data it can miss elements that are present.',
    '',
    '**Bubble sort** and **insertion sort** are O(n²), although insertion sort is fast on nearly sorted input. **Merge sort** is always O(n log n) and stable but needs O(n) extra memory, while **quick sort** averages O(n log n) in place yet degrades to O(n²) with poor pivots.',
    '',
    '**Key takeaways**',
    '- Binary search requires sorted data.',
    '- Use `low + (high - low) / 2` to avoid overflow when finding the middle index.',
    '- Merge sort is stable; the usual in-place quick sort is not.',
    '- Insertion sort suits small or nearly sorted arrays.',
    '- Sort once and binary-search when the same data is searched many times.',
  ].join('\n'),
  KEY_DEFINITIONS: [
    '| Term | Definition |',
    '| --- | --- |',
    '| Time complexity | How the running time grows with the input size *n*. |',
    '| Stable sort | A sort that preserves the relative order of equal elements. |',
    '| In-place algorithm | An algorithm that needs only a small, constant amount of extra memory. |',
    '| Pivot | The element quick sort uses to partition the array. |',
    '| Binary search | A search that halves the interval of a sorted array at each comparison, in O(log n) time. |',
  ].join('\n'),
};

const SAMPLE_CHAT = [
  String.raw`**The chain rule** differentiates a function inside another function:

$$\frac{d}{dx}\,f(g(x)) = f'(g(x))\cdot g'(x)$$

Differentiate the outer function while keeping the inside unchanged, then multiply by the derivative of the inside.

**Exam-style example:** find $\frac{dy}{dx}$ for $y = (3x^2 + 1)^5$.

1. Outer function: $u^5$ with $u = 3x^2 + 1$, so $\frac{dy}{du} = 5u^4$.
2. Inner function: $\frac{du}{dx} = 6x$.
3. Multiply: $\frac{dy}{dx} = 5(3x^2 + 1)^4 \cdot 6x = 30x(3x^2 + 1)^4$.

**Marks tip:** show all three steps. Examiners usually give separate marks for the outer derivative, the inner derivative and the simplified answer.`,
  String.raw`The most common mistake is **forgetting to multiply by the inner derivative**, for example writing $\frac{d}{dx}\sin(2x) = \cos(2x)$ instead of $2\cos(2x)$.

Two other frequent slips:

- **Changing the inside while differentiating the outside:** the derivative of $(3x^2+1)^5$ keeps the bracket as $(3x^2+1)^4$; it is not $5(6x)^4$.
- **Stopping one layer early** on nested functions such as $\sin^2(3x)$, which needs the rule twice: $2\sin(3x)\cdot\cos(3x)\cdot 3 = 6\sin(3x)\cos(3x)$.

**Quick check:** before moving on, ask yourself whether you multiplied by the derivative of every inner layer.`,
];

async function main() {
  console.log('Seeding demo data…');
  const previous = await prisma.user.findUnique({ where: { email: DEMO_EMAIL }, select: { id: true } });
  if (previous) await fs.rm(userUploadDir(previous.id), { recursive: true, force: true });
  await prisma.user.deleteMany({ where: { email: DEMO_EMAIL } });

  const user = await prisma.user.create({
    data: {
      fullName: 'Aarav Sharma',
      email: DEMO_EMAIL,
      passwordHash: await hashPassword(DEMO_PASSWORD),
      educationLevel: 'UNDERGRADUATE',
      institution: 'StudyMate Demo University',
      academicYear: '2nd year',
      course: 'B.Sc. Computer Science',
      onboardingCompleted: true,
      preferences: {
        create: defaultPreferences({
          preferredStudyTime: 'EVENING',
          studyWindowStart: '17:00',
          studyWindowEnd: '21:30',
          dailyStudyHours: 3,
          studyDays: [1, 2, 3, 4, 5, 6],
          sessionDuration: 50,
          breakDuration: 10,
          dailyGoalMinutes: 150,
          weeklyGoalHours: 15,
          examGoals: 'Score 85%+ in the Mathematics midterm and finish the Physics syllabus two weeks early.',
          timeZone: ZONE,
        }),
      },
    },
  });
  const userId = user.id;

  // ── Syllabus ──
  const subjects = {};
  const topics = [];
  for (const s of SYLLABUS) {
    const subject = await prisma.subject.create({ data: { userId, name: s.name, color: s.color, difficulty: s.difficulty, priority: s.priority } });
    subjects[s.name] = subject;
    for (const [ci, [title, hours, ts]] of s.chapters.entries()) {
      const statuses = ts.map((t) => t[1]);
      const chapterStatus = statuses.every((x) => x === 'COMPLETED') ? 'COMPLETED' : statuses.includes('NEEDS_REVISION') ? 'NEEDS_REVISION' : statuses.some((x) => x !== 'NOT_STARTED') ? 'IN_PROGRESS' : 'NOT_STARTED';
      const chapter = await prisma.chapter.create({
        data: { userId, subjectId: subject.id, title, estimatedHours: hours, orderIndex: ci, difficulty: s.difficulty, status: chapterStatus, completedAt: chapterStatus === 'COMPLETED' ? day(-5) : null },
      });
      for (const [ti, [tTitle, status, mastery]] of ts.entries()) {
        topics.push(
          await prisma.topic.create({
            data: {
              userId,
              subjectId: subject.id,
              chapterId: chapter.id,
              title: tTitle,
              orderIndex: ti,
              status,
              mastery,
              difficulty: ti === ts.length - 1 ? 'HARD' : 'MEDIUM',
              lastStudiedAt: status === 'NOT_STARTED' ? null : day(-Math.ceil(Math.random() * 12)),
              completedAt: status === 'COMPLETED' ? day(-Math.ceil(Math.random() * 14)) : null,
              resources: tTitle === 'Limits' ? [{ title: 'Khan Academy — Limits', url: 'https://www.khanacademy.org/math/calculus-1' }] : undefined,
            },
          })
        );
      }
    }
  }
  const topic = (title) => topics.find((t) => t.title === title);

  // ── Exams ──
  await prisma.exam.createMany({
    data: [
      { userId, subjectId: subjects.Mathematics.id, title: 'Mathematics Midterm', examDate: day(12, 10), location: 'Hall A', targetScore: 85 },
      { userId, subjectId: subjects.Physics.id, title: 'Physics Unit Test', examDate: day(19, 10), location: 'Room 204' },
      { userId, subjectId: subjects['Computer Science'].id, title: 'DSA Practical', examDate: day(26, 14), location: 'Lab 3' },
    ],
  });

  // ── Past study history (last 21 days) ──
  const pastSessions = [];
  const subjectList = Object.values(subjects);
  for (let d = -21; d <= -1; d += 1) {
    const date = now.plus({ days: d });
    if (date.weekday === 7) continue; // Sundays off
    const count = d % 5 === 0 ? 1 : 2 + (Math.abs(d) % 2);
    for (let i = 0; i < count; i += 1) {
      const subject = subjectList[(Math.abs(d) + i) % subjectList.length];
      const subjectTopics = topics.filter((t) => t.subjectId === subject.id && t.status !== 'NOT_STARTED');
      const t = subjectTopics[(Math.abs(d) + i) % subjectTopics.length];
      const start = day(d, 17 + i, 0);
      const missed = (Math.abs(d) * 7 + i) % 9 === 0;
      const minutes = 50;
      pastSessions.push({
        userId,
        subjectId: subject.id,
        chapterId: t.chapterId,
        topicId: t.id,
        type: i === 2 ? 'REVISION' : 'LEARNING',
        title: i === 2 ? `Revise: ${t.title}` : t.title,
        startTime: start,
        endTime: new Date(start.getTime() + minutes * 60000),
        durationMinutes: minutes,
        status: missed ? 'MISSED' : 'COMPLETED',
        completedAt: missed ? null : new Date(start.getTime() + minutes * 60000),
        actualMinutes: missed ? null : minutes - (i * 5),
      });
    }
  }
  for (const s of pastSessions) {
    const created = await prisma.studySession.create({ data: s });
    if (created.status === 'COMPLETED') {
      await prisma.studyLog.create({
        data: { userId, sessionId: created.id, subjectId: s.subjectId, topicId: s.topicId, source: 'SESSION', minutes: s.actualMinutes, loggedAt: s.completedAt },
      });
    }
  }

  // ── Focus sessions (last 7 days) ──
  for (let d = -7; d <= -1; d += 1) {
    for (let i = 0; i < 2; i += 1) {
      const start = day(d, 20, i * 30);
      const completed = !(d === -3 && i === 1);
      const minutes = completed ? 25 : 12;
      await prisma.focusSession.create({
        data: { userId, type: 'FOCUS', plannedMinutes: 25, actualMinutes: minutes, status: completed ? 'COMPLETED' : 'CANCELLED', startedAt: start, endedAt: new Date(start.getTime() + minutes * 60000), subjectId: subjects.Mathematics.id, label: 'Problem practice' },
      });
      await prisma.studyLog.create({ data: { userId, source: 'FOCUS', minutes, loggedAt: start, subjectId: subjects.Mathematics.id } });
    }
  }

  // ── Quizzes with attempts ──
  const quizDefs = [
    {
      subject: 'Mathematics',
      title: 'Limits & Derivatives Check',
      percentages: [55, 70],
      questions: [
        ['MCQ', 'What is the limit of (sin x)/x as x → 0?', ['0', '1', '∞', 'Does not exist'], '1', 'A standard limit: sin x ≈ x for small x.', 'Limits'],
        ['MCQ', 'What is d/dx of x³?', ['3x²', 'x²', '3x', 'x³/3'], '3x²', 'Power rule: d/dx xⁿ = n·xⁿ⁻¹.', 'Derivative rules'],
        ['TRUE_FALSE', 'The chain rule is used to differentiate composite functions.', ['True', 'False'], 'True', 'd/dx f(g(x)) = f′(g(x))·g′(x).', 'Chain rule'],
        ['FILL_BLANK', 'The derivative of eˣ is _____.', null, 'eˣ', 'eˣ is its own derivative.', 'Derivative rules'],
        ['MCQ', 'd/dx sin(2x) equals:', ['cos(2x)', '2cos(2x)', '−2cos(2x)', '2sin(x)'], '2cos(2x)', 'Chain rule with inner function 2x.', 'Chain rule'],
      ],
    },
    {
      subject: 'Computer Science',
      title: 'Searching & Sorting',
      percentages: [60],
      questions: [
        ['MCQ', 'What is the time complexity of binary search?', ['O(n)', 'O(log n)', 'O(n log n)', 'O(1)'], 'O(log n)', 'The search space halves each step.', 'Binary search'],
        ['TRUE_FALSE', 'Binary search works on unsorted arrays.', ['True', 'False'], 'False', 'The array must be sorted.', 'Binary search'],
        ['MCQ', 'Which sort has O(n log n) worst-case time?', ['Quick sort', 'Merge sort', 'Bubble sort', 'Insertion sort'], 'Merge sort', 'Merge sort always splits evenly.', 'Sorting'],
        ['FILL_BLANK', 'A stack follows the _____ principle.', null, 'LIFO', 'Last in, first out.', 'Stacks & queues'],
        ['MCQ', 'Which structure is used for BFS?', ['Stack', 'Queue', 'Heap', 'Tree'], 'Queue', 'BFS explores level by level using a FIFO queue.', 'Stacks & queues'],
      ],
    },
  ];
  for (const q of quizDefs) {
    const subject = subjects[q.subject];
    const quiz = await prisma.quizSet.create({
      data: {
        userId,
        subjectId: subject.id,
        title: q.title,
        difficulty: 'MEDIUM',
        questionCount: q.questions.length,
        durationMinutes: 10,
        questionTypes: [...new Set(q.questions.map((x) => x[0]))],
        createdAt: day(-10),
        questions: {
          create: q.questions.map(([type, question, options, correctAnswer, explanation, label], i) => ({
            type,
            question,
            options: options ?? undefined,
            correctAnswer,
            explanation,
            topicLabel: label,
            topicId: topic(label)?.id ?? null,
            orderIndex: i,
          })),
        },
      },
      include: { questions: { orderBy: { orderIndex: 'asc' } } },
    });
    for (const [ai, percentage] of q.percentages.entries()) {
      const correctN = Math.round((percentage / 100) * quiz.questions.length);
      const started = day(-9 + ai * 4, 19);
      const attempt = await prisma.quizAttempt.create({
        data: {
          userId,
          quizSetId: quiz.id,
          status: 'SUBMITTED',
          startedAt: started,
          submittedAt: new Date(started.getTime() + 7 * 60000),
          timeTakenSeconds: 420,
          totalQuestions: quiz.questions.length,
          correctCount: correctN,
          score: correctN,
          percentage: Math.round((correctN / quiz.questions.length) * 100),
        },
      });
      const breakdown = new Map();
      for (const [qi, question] of quiz.questions.entries()) {
        const isCorrect = qi < correctN;
        await prisma.quizAnswer.create({
          data: { attemptId: attempt.id, questionId: question.id, answer: isCorrect ? question.correctAnswer : question.options?.[0] === question.correctAnswer ? question.options?.[1] : question.options?.[0] ?? 'not sure', isCorrect, score: isCorrect ? 1 : 0 },
        });
        const b = breakdown.get(question.topicLabel) ?? { topic: question.topicLabel, topicId: question.topicId, total: 0, correct: 0, score: 0 };
        b.total += 1;
        b.correct += isCorrect ? 1 : 0;
        b.score += isCorrect ? 1 : 0;
        breakdown.set(question.topicLabel, b);
      }
      await prisma.quizAttempt.update({
        where: { id: attempt.id },
        data: { topicBreakdown: [...breakdown.values()].map((b) => ({ ...b, percentage: Math.round((b.score / b.total) * 100) })) },
      });
    }
  }

  // ── Revision cards with history ──
  const cards = [
    ['Mathematics', 'Limits', 'lim (sin x)/x as x→0', '1'],
    ['Mathematics', 'Chain rule', 'State the chain rule', 'd/dx f(g(x)) = f′(g(x)) · g′(x)'],
    ['Mathematics', 'Derivative rules', 'd/dx ln x', '1/x'],
    ['Physics', "Newton's laws", "Newton's second law", 'F = m·a (net force equals mass times acceleration)'],
    ['Physics', 'Projectile motion', 'Range of a projectile on level ground', 'R = u² sin(2θ) / g'],
    ['Computer Science', 'Binary search', 'Precondition for binary search', 'The array must be sorted'],
    ['Computer Science', 'Linked lists', 'Time to insert at the head of a singly linked list', 'O(1)'],
    ['Computer Science', 'Sorting', 'Is merge sort stable?', 'Yes — equal elements keep their relative order'],
  ];
  for (const [i, [subjectName, topicTitle, front, back]] of cards.entries()) {
    let state = { easeFactor: 2.5, intervalDays: 0, repetitions: 0, lapses: 0 };
    const card = await prisma.revisionCard.create({
      data: { userId, subjectId: subjects[subjectName].id, topicId: topic(topicTitle)?.id, front, back, source: 'MANUAL', dueDate: day(-8), createdAt: day(-10) },
    });
    const ratings = i % 3 === 0 ? ['GOOD', 'AGAIN', 'GOOD'] : i % 3 === 1 ? ['GOOD', 'GOOD'] : ['EASY'];
    let reviewDay = -8;
    for (const rating of ratings) {
      const when = day(reviewDay, 20);
      const next = sm2(state, rating, when);
      await prisma.revisionReview.create({ data: { userId, cardId: card.id, rating, previousInterval: state.intervalDays, newInterval: next.intervalDays, easeFactor: next.easeFactor, reviewedAt: when } });
      state = next;
      reviewDay += Math.max(1, next.intervalDays);
      if (reviewDay > -1) break;
    }
    await prisma.revisionCard.update({ where: { id: card.id }, data: { ...state, lastReviewedAt: day(Math.min(reviewDay, -1), 20) } });
  }

  // ── Goals ──
  const weekStart = now.startOf('week').toJSDate();
  await prisma.studyGoal.createMany({
    data: [
      { userId, title: 'Study 15 hours this week', type: 'WEEKLY', metric: 'STUDY_HOURS', targetValue: 15, unit: 'hours', startDate: weekStart, deadline: now.endOf('week').toJSDate() },
      { userId, title: 'Complete 6 topics this month', type: 'MONTHLY', metric: 'TOPICS_COMPLETED', targetValue: 6, unit: 'topics', startDate: now.startOf('month').toJSDate(), deadline: now.endOf('month').toJSDate() },
      { userId, subjectId: subjects.Mathematics.id, title: 'Average 80% on Maths quizzes', type: 'EXAM', metric: 'QUIZ_SCORE', targetValue: 80, unit: '%', startDate: day(-14), deadline: day(12) },
      { userId, title: 'Solve 50 practice problems', type: 'LEARNING', metric: 'CUSTOM', targetValue: 50, currentValue: 18, unit: 'problems', startDate: day(-10), deadline: day(20) },
    ],
  });

  // ── Notifications ──
  await prisma.notification.createMany({
    data: [
      { userId, type: 'UPCOMING_EXAM', title: 'Mathematics Midterm in 12 days', message: 'Check your revision sessions and exam readiness estimate.', link: '/analytics?tab=readiness', dedupeKey: 'seed:exam' },
      { userId, type: 'MISSED_SESSION', title: 'You missed a study session', message: 'Open the planner to reschedule it into a free slot.', link: '/planner?tab=reschedule', dedupeKey: 'seed:missed' },
      { userId, type: 'SYSTEM', title: 'Welcome to StudyMate AI', message: 'This is a demo account with sample data. Explore the planner, AI tutor and analytics.', isRead: true, readAt: new Date(), dedupeKey: 'seed:welcome' },
    ],
  });

  // ── Study document: goes through the real upload pipeline (file on disk, text extraction, BM25 chunks) ──
  const cs = subjects['Computer Science'];
  const buffer = Buffer.from(STUDY_NOTES, 'utf8');
  const uploaded = await ingestDocument(userId, { originalname: 'Searching-and-sorting-notes.txt', mimetype: 'text/plain', size: buffer.length, buffer }, { subjectId: cs.id });
  const notesAt = day(-6, 18, 5);
  const noteMeta = { coverage: 100, truncated: false };
  await prisma.document.update({
    where: { id: uploaded.id },
    data: {
      createdAt: day(-6, 18, 0),
      updatedAt: notesAt,
      generatedNotes: {
        SHORT_SUMMARY: { content: SAMPLE_NOTES.SHORT_SUMMARY, createdAt: notesAt.toISOString(), ...noteMeta },
        KEY_DEFINITIONS: { content: SAMPLE_NOTES.KEY_DEFINITIONS, createdAt: new Date(notesAt.getTime() + 60000).toISOString(), ...noteMeta },
      },
    },
  });

  // Document Q&A: the answer cites the chunks that actually contain the facts it uses.
  const chunks = await prisma.documentChunk.findMany({ where: { documentId: uploaded.id }, orderBy: { chunkIndex: 'asc' } });
  // Chunks overlap, so a phrase can appear in two of them: cite the one where it appears earliest.
  const factChunk = (phrase) => {
    const hits = chunks.map((c, i) => [i, c.content.indexOf(phrase)]).filter(([, at]) => at >= 0);
    return hits.length ? hits.reduce((a, b) => (b[1] < a[1] ? b : a))[0] : -1;
  };
  const picked = [...new Set([factChunk('only works when the array is sorted'), factChunk('a single linear search is cheaper')])].filter((i) => i >= 0).sort((a, b) => a - b);
  const sources = picked.map((idx, i) => ({ ref: i + 1, chunkIndex: chunks[idx].chunkIndex, preview: chunks[idx].content.slice(0, 400) }));
  const cite = (phrase) => `[${picked.indexOf(factChunk(phrase)) + 1}]`;
  const askedAt = day(-1, 18, 40);
  await prisma.aiConversation.create({
    data: {
      userId,
      kind: 'DOCUMENT',
      documentId: uploaded.id,
      title: 'Chat · Searching-and-sorting-notes.txt',
      createdAt: askedAt,
      updatedAt: new Date(askedAt.getTime() + 20000),
      messages: {
        create: [
          { role: 'USER', content: 'Why does binary search need a sorted array?', createdAt: askedAt },
          {
            role: 'ASSISTANT',
            createdAt: new Date(askedAt.getTime() + 20000),
            sources,
            content:
              'Binary search decides which half to discard by comparing the target with the middle element: a smaller target must be in the left half. ' +
              `That reasoning only holds when the array is sorted ${cite('only works when the array is sorted')}. On unsorted data the discarded half might still contain the target, ` +
              `so the search can report "not found" for an element that is actually there ${cite('only works when the array is sorted')}.\n\n` +
              `If your data is unsorted, sort it once when you will search it many times; for a single lookup, a linear search is cheaper than sorting first ${cite('a single linear search is cheaper')}.`,
          },
        ],
      },
    },
  });

  // AI tutor conversation (exam-prep mode, linked to a weak topic)
  const chatAt = day(-2, 19, 10);
  const at = (minutes) => new Date(chatAt.getTime() + minutes * 60000);
  await prisma.aiConversation.create({
    data: {
      userId,
      kind: 'TUTOR',
      title: 'Explain the chain rule with an exam-style example',
      mode: 'EXAM_PREP',
      difficulty: 'MEDIUM',
      subjectId: subjects.Mathematics.id,
      topicId: topic('Chain rule').id,
      createdAt: chatAt,
      updatedAt: at(4),
      messages: {
        create: [
          { role: 'USER', content: 'Explain the chain rule with an exam-style example', createdAt: at(0) },
          { role: 'ASSISTANT', content: SAMPLE_CHAT[0], createdAt: at(1) },
          { role: 'USER', content: 'What mistake do students make most often with it?', createdAt: at(3) },
          { role: 'ASSISTANT', content: SAMPLE_CHAT[1], createdAt: at(4) },
        ],
      },
    },
  });

  // AI usage log entries for the sample AI activity above
  await prisma.aiUsageLog.createMany({
    data: [
      { feature: 'notes.short_summary', promptTokens: 1210, completionTokens: 420, latencyMs: 1840, createdAt: notesAt },
      { feature: 'notes.key_definitions', promptTokens: 1225, completionTokens: 260, latencyMs: 1320, createdAt: new Date(notesAt.getTime() + 60000) },
      { feature: 'chat.exam_prep', promptTokens: 410, completionTokens: 520, latencyMs: 2100, createdAt: at(1) },
      { feature: 'chat.exam_prep', promptTokens: 980, completionTokens: 450, latencyMs: 1900, createdAt: at(4) },
      { feature: 'documents.ask', promptTokens: 760, completionTokens: 190, latencyMs: 1100, createdAt: new Date(askedAt.getTime() + 20000) },
    ].map((e) => ({ ...e, userId, model: env.GROQ_MODEL || 'not-configured', totalTokens: e.promptTokens + e.completionTokens, success: true })),
  });

  // ── Active study plan for the next two weeks (scheduling engine, no AI call) ──
  const plan = await generatePlan(userId, {
    startDate: now.toISODate(),
    endDate: now.plus({ days: 13 }).toISODate(),
    useAI: false,
    replaceActivePlan: true,
    includeRevision: true,
    includePractice: true,
    includeBreaks: true,
    title: 'Two-week exam preparation plan',
  });
  await approvePlan(userId, plan.id);

  console.log(`\n✔ Demo data ready.\n  Login: ${DEMO_EMAIL}\n  Password: ${DEMO_PASSWORD}\n  (${plan.sessions.length} planned sessions, ${pastSessions.length} past sessions)\n`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
