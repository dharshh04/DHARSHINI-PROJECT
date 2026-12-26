# API reference

Base URL: `/api`. All bodies are JSON unless noted. Every route except `/auth/*` and `/health` requires a signed-in student; the `sm_token` cookie is set by login and register, and `Authorization: Bearer <jwt>` also works.

## Conventions

**Success**

```json
{ "success": true, "data": { }, "meta": { "page": 1, "pageSize": 20, "total": 42, "totalPages": 3 }, "message": "Goal created" }
```

`meta` appears on paginated lists and `message` on mutations. `DELETE` routes return `204 No Content`, except where noted.

**Error**

```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Some fields are invalid", "details": [{ "path": "deadline", "message": "Deadline must be after the start date" }] } }
```

| Status | Codes | When |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR`, `BAD_REQUEST`, `INVALID_JSON`, `INVALID_REFERENCE`, `UPLOAD_ERROR`, `AI_INPUT_TOO_LARGE` | Invalid input or upload |
| 401 | `UNAUTHORIZED`, `TOKEN_EXPIRED`, `INVALID_CREDENTIALS` | Missing or expired session, wrong login |
| 404 | `NOT_FOUND` | Missing record, **or a record owned by another student** |
| 409 | `CONFLICT` | Overlapping sessions, calendar changed since a plan was generated, finished timers |
| 413 | `PAYLOAD_TOO_LARGE` | File or body over the limit |
| 429 | `RATE_LIMITED`, `AI_RATE_LIMITED` | Too many requests to the API or to Groq |
| 502 | `AI_REQUEST_FAILED` | Groq failed, or its output still failed validation after a retry |
| 503 | `AI_NOT_CONFIGURED` | No Groq key or model configured |

**Pagination**: `?page=1&pageSize=20` (maximum 100), where supported.

**Dates**: ISO 8601. Times of day use `HH:mm` (24-hour). Weekdays are ISO: 1 = Monday … 7 = Sunday.

**Rate limits**: the whole API 1000 requests / 15 min; auth and password routes 25 / 15 min; AI routes 20 / min.

---

## Health

| Method | Path | Description |
| --- | --- | --- |
| GET | `/health` | `{ status, database: up\|down, ai: configured\|not-configured, email: configured\|not-configured }`. No configuration values are exposed |

## Auth

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| POST | `/auth/register` | `fullName, email, password, confirmPassword, educationLevel` | Sets the cookie and returns `{ user }` |
| POST | `/auth/login` | `email, password, remember?` | `remember` extends the session from 1 to 30 days |
| POST | `/auth/logout` | | Clears the cookie |
| GET | `/auth/me` | | `{ user }` including `preferences` |
| POST | `/auth/forgot-password` | `email` | Always responds 200, so it doesn't reveal which emails are registered |
| POST | `/auth/reset-password` | `token, password, confirmPassword` | Single-use and time-limited; revokes other sessions |

## Users and settings

| Method | Path | Body |
| --- | --- | --- |
| GET | `/users/profile` | |
| PUT | `/users/profile` | `fullName?, educationLevel?, institution?, academicYear?, course?` |
| PUT | `/users/preferences` | Any of: `preferredStudyTime, studyWindowStart, studyWindowEnd, dailyStudyHours, studyDays[], sessionDuration, breakDuration, dailyGoalMinutes, weeklyGoalHours, examGoals, focusDuration, shortBreakDuration, longBreakDuration, dailyFocusGoal, timeZone, theme (LIGHT\|DARK\|SYSTEM), emailNotifications, notificationPrefs{TYPE: bool}` |
| PUT | `/users/password` | `currentPassword, newPassword, confirmPassword`. Other devices are signed out; this one gets a fresh token |
| DELETE | `/users/account` | `password, confirmation: "DELETE"`. Deletes all data and uploaded files; responds 200 with a message |
| POST | `/users/onboarding` | `{ profile, preferences, subjects[{name, difficulty, priority, color, chapters[]}], exams[{title, subjectName, examDate}] }` |

`notificationPrefs` is merged: sending one toggle keeps the others. The study window must be at least 30 minutes long.

## Syllabus

`/subjects`, `/chapters`, `/topics` and `/exams` all support `GET /` (list), `POST /`, `GET /:id`, `PUT /:id` and `DELETE /:id`.

| Resource | Notable fields | List filters |
| --- | --- | --- |
| Subject | `name, description, color, difficulty, priority, targetDate` | — (includes progress counts) |
| Chapter | `subjectId, title, estimatedHours, orderIndex` | `subjectId` |
| Topic | `chapterId, title, notes, difficulty, status, mastery (0–100), estimatedMinutes, resources[{title, url}], orderIndex` | `chapterId`, `subjectId` |
| Exam | `title, subjectId?, examDate, location, notes, targetScore` | `subjectId`, `upcoming=true` |

| Method | Path | Description |
| --- | --- | --- |
| POST | `/syllabus/analyze` | multipart `file` (PDF/DOCX/TXT). Returns a proposed structure; nothing is saved |
| POST | `/syllabus/import` | The reviewed structure. Merges into existing subjects and chapters by name and skips topics that already exist |

## Planner and sessions

| Method | Path | Description |
| --- | --- | --- |
| POST | `/planner/generate` | `startDate, endDate, subjectIds?, useAI, includeRevision, includePractice, includeBreaks, replaceActivePlan`. Creates a **DRAFT** plan with `summary` and `aiInsights` |
| GET | `/planner` | Plan history |
| GET | `/planner/active` | The approved plan, or `null` |
| GET | `/planner/:id` | Plan with its sessions |
| POST | `/planner/approve` | `{ planId }`. Rechecks conflicts (409 if the calendar changed) |
| POST | `/planner/reschedule` | `{ sessionIds? }`. **Proposals only**, nothing is written |
| POST | `/planner/reschedule/confirm` | `{ proposals: [{ sessionId, startTime, endTime }] }`. Applies only these |
| GET | `/planner/:id/pdf` | PDF timetable (`application/pdf`) |
| DELETE | `/planner/:id` | Drafts and archived plans are deleted. An approved plan is archived and only its future, unstarted sessions are removed, so completed history is kept |
| GET | `/sessions` | `from, to, planId, status, type, limit`. Approved and manual sessions |
| GET | `/sessions/today` | Today in the student's time zone; marks past unstarted sessions `MISSED` first |
| POST | `/sessions` | Manual session: `title, startTime, endTime, type, subjectId?, chapterId?, topicId?, notes?`. Maximum 8 hours; 409 on overlap |
| GET / PUT / DELETE | `/sessions/:id` | Read, edit (409 on overlap), delete |
| POST | `/sessions/:id/start` | Status → `IN_PROGRESS` |
| POST | `/sessions/:id/complete` | `actualMinutes?, markTopicCompleted?, notes?`. Logs study time |
| POST | `/sessions/:id/incomplete` | `actualMinutes?, notes?` |

Session statuses are `SCHEDULED`, `IN_PROGRESS`, `COMPLETED`, `INCOMPLETE` and `MISSED`. Types are `LEARNING`, `REVISION`, `PRACTICE` and `BREAK`.

## AI assistant

| Method | Path | Description |
| --- | --- | --- |
| POST | `/ai/chat` | `message, conversationId?, mode, subjectId?, topicId?, difficulty?`. Returns `{ conversation, userMessage, reply }`. On AI failure the user message is kept and `details.userMessageId` allows a retry |
| POST | `/ai/explain` | `topicId?` or `concept?`, plus `mode` |
| POST | `/ai/summarize` | `documentId, type, regenerate?`. The same note types as `/documents/:id/notes` |
| POST | `/ai/recommend` | `?refresh=true` to bypass the cache. Returns `{ source: ai\|rules, recommendations[] }` |
| GET | `/ai/conversations` | Tutor conversations (`search`, paginated) |
| GET / PUT / DELETE | `/ai/conversations/:id` | Read with messages, rename or change settings, delete |
| DELETE | `/ai/conversations/:id/messages` | Clear the history |
| POST | `/ai/conversations/:id/regenerate` | Re-answer the last user message |

Modes: `BEGINNER`, `INTERMEDIATE`, `ADVANCED`, `EXAM_PREP`, `PRACTICE`, `CODING`, `REVISION`.

## Documents and notes

| Method | Path | Description |
| --- | --- | --- |
| POST | `/documents/upload` | multipart `file` (PDF/DOCX/TXT, maximum `MAX_UPLOAD_MB`), plus `subjectId?` |
| GET | `/documents` | List, with `notesGenerated[]` |
| GET | `/documents/:id` | Details with an extracted-text preview, generated notes and chunk count |
| GET | `/documents/:id/file` | Download the original |
| DELETE | `/documents/:id` | Removes the file, its chunks and its Q&A conversation |
| POST | `/documents/:id/notes` | `{ type, regenerate? }`. Type is one of `SHORT_SUMMARY`, `DETAILED_SUMMARY`, `CHAPTER_SUMMARY`, `EXAM_NOTES`, `BEGINNER_EXPLANATION`, `KEY_POINTS`, `KEY_DEFINITIONS`, `IMPORTANT_QUESTIONS`, `FLASHCARDS`. Returns `{ content \| cards, coverage, truncated, cached }` |
| POST | `/documents/:id/ask` | `{ question }`. BM25 retrieval, then an answer with `sources[{ ref, chunkIndex, preview }]` |
| GET / DELETE | `/documents/:id/conversation` | Q&A history |

## Quizzes

| Method | Path | Description |
| --- | --- | --- |
| POST | `/quizzes/generate` | `subjectId` or `documentId`, plus `chapterId?, topicId?, difficulty (EASY\|MEDIUM\|HARD\|MIXED), count (3–30), durationMinutes, types[]` |
| GET | `/quizzes` | `subjectId?, page, pageSize`; includes best and last scores |
| GET | `/quizzes/:id` | Questions **without** `correctAnswer` or `explanation`, plus `inProgressAttempt` |
| POST | `/quizzes/:id/start` | Starts or resumes an attempt: `{ attemptId, startedAt, durationMinutes, resumed }` |
| POST | `/quizzes/:id/submit` | `{ attemptId, answers: [{ questionId, answer }] }`. Scores it and returns the full review |
| GET | `/quizzes/:id/results` | `?attemptId=`, latest by default |
| GET | `/quizzes/:id/attempts` | Attempt history |
| POST | `/quizzes/attempts/:attemptId/analyze` | AI analysis: `{ summary, weakTopics[], recommendations[] }` |
| DELETE | `/quizzes/:id` | |

## Revision

| Method | Path | Description |
| --- | --- | --- |
| GET | `/revision/due` | `limit, subjectId?`. Cards due now |
| GET / POST | `/revision/cards` | List (`search, subjectId, topicId, page`) or create `{ front, back, subjectId?, topicId?, documentId?, source? }`. For bulk saves, send `{ cards: [...] }` |
| PUT / DELETE | `/revision/cards/:id` | |
| POST | `/revision/review` | `{ cardId, rating: AGAIN\|HARD\|GOOD\|EASY }`. SM-2 update |
| POST | `/revision/generate` | `{ subjectId? or topicId?, count (3–30) }`. A preview of AI flashcards; save them with `POST /revision/cards` |
| GET | `/revision/topics` | Topics due for revision |
| POST | `/revision/topics/:id/review` | `{ rating }`. Updates mastery and status |
| GET | `/revision/stats` | Totals, retention, ratings, daily reviews, upcoming due counts |
| GET | `/revision/history` | Recent reviews |

## Analytics

| Method | Path | Description |
| --- | --- | --- |
| GET | `/analytics/overview` | KPIs: study minutes (total, week, today), goals, sessions, streak, completion, quiz average, due cards |
| GET | `/analytics/study-hours` | `range=7d\|30d\|12w\|12m`. Actual versus planned minutes per bucket |
| GET | `/analytics/consistency` | `weeks=1..52`. Daily minutes plus goal-met flags (heatmap) |
| GET | `/analytics/subjects` | Per-subject progress, mastery, time share, quiz average, next exam |
| GET | `/analytics/performance` | Quiz history, topic accuracy, revision and goal stats |
| GET | `/analytics/weak-topics` | `limit`. Weakness score with reasons |
| GET | `/analytics/readiness` | Exam-readiness **estimate** per exam and subject, with components, `basedOn` and a disclaimer |

## Focus, goals, notifications, search

| Method | Path | Description |
| --- | --- | --- |
| POST | `/focus/start` | `type: FOCUS\|SHORT_BREAK\|LONG_BREAK, plannedMinutes (1–180), studySessionId?, subjectId?, label?`. Ends any running timer first |
| POST | `/focus/complete` | `focusSessionId, completed, actualMinutes?, completeStudySession?`. Minutes are capped at the time actually elapsed; focus minutes are logged as study time |
| GET | `/focus/current` | Running timer or `null` |
| GET | `/focus/history` | Paginated |
| GET | `/focus/stats` | Today, last 7 days, completion rate, best hour, daily series, timer settings |
| GET | `/goals` | `status?, type?`. Each goal has a measured `value`, `progress`, `daysLeft` and `autoTracked`; status changes to `COMPLETED` or `EXPIRED` automatically |
| POST | `/goals` | `title, type, metric, targetValue, startDate, deadline, currentValue?, unit?, subjectId?, examId?, description?` |
| PUT / DELETE | `/goals/:id` | Includes `status: ACTIVE\|COMPLETED\|ARCHIVED` |
| POST | `/goals/suggest` | `{ source: ai\|rules, basedOn, suggestions[] }`, based on the last 4 weeks of real activity. Nothing is saved |
| GET | `/notifications` | `unread=true, type, page, pageSize`. `meta.unreadCount` is included |
| GET | `/notifications/unread-count` | `{ count }` |
| PUT | `/notifications/:id/read` · `/notifications/:id/unread` · `/notifications/read-all` | |
| DELETE | `/notifications/:id` · `/notifications/read` | Delete one, or all read (responds 200 with `{ deleted }`) |
| GET | `/search` | `q` (at least 2 characters). Searches the student's own subjects, chapters, topics, exams, documents, quizzes and goals |
