# Architecture

StudyMate AI is a two-tier web application: a React single-page app talks to an Express REST API that owns all data, all scheduling logic and all AI calls.

```
Browser (React SPA)
  │  HTTPS, JSON, httpOnly JWT cookie
  ▼
Express API ── Zod validation ── controllers ── services ──► Prisma ──► MySQL (studymate_ai)
  │                                  │
  │                                  ├──► Groq chat completions (server-side only)
  │                                  ├──► Nodemailer (SMTP, optional)
  │                                  └──► uploads/<userId>/… (documents)
  └── node-cron job (reminders, every 5 min)
```

## Principles

1. **AI advises; code decides.** AI output is treated as untrusted input. It is parsed as JSON, validated with Zod, and used only where a wrong answer is recoverable: priority weights, notes, explanations, quiz questions and suggestions. Dates, times, scores and progress are always computed by code.
2. **Ownership on every query.** Each controller loads private records through `findOwned` or a `userId`-scoped `where`. Foreign keys in request bodies (`subjectId`, `topicId`, `studySessionId`…) pass through `assertOwnedRefs`. A record owned by someone else responds 404, so its existence isn't revealed.
3. **No silent changes.** Generated plans start as `DRAFT`. Approving a plan, rescheduling and dragging on the calendar all need an explicit confirmation. Toasts appear only after the server confirms.
4. **Honest numbers.** Analytics and readiness use recorded data only. When a component has no data (for example, no quiz attempts yet), it is marked unavailable and left out rather than guessed. Readiness is always labelled an *estimate*.

## Request pipeline

`helmet` → `cors` (credentials, `CLIENT_URL` allow-list) → JSON body (1 MB) → cookie parser → rate limits → `requireAuth` → `validate({ body, query, params })` → controller → `{ success, data, meta?, message? }`.

Errors are thrown as `ApiError`. The error middleware maps them, together with Zod, Prisma and Multer errors, to `{ success: false, error: { code, message, details? } }`. `details` lists field-level validation errors as `{ path, message }`, which the client shows inline on the right form field.

Rate limits are 1000 requests per 15 minutes for the API overall, 25 per 15 minutes for authentication and password endpoints, and 20 per minute for AI endpoints.

## Authentication

- bcrypt password hashes. JWT `{ sub, tv }` (user id, token version) in the httpOnly `sm_token` cookie (SameSite=Lax, Secure in production). The lifetime is 1 day, or 30 days with "remember me".
- `tokenVersion` on the user record: changing or resetting the password increments it, which invalidates every other session. The current device receives a new token.
- An expired token returns `401 TOKEN_EXPIRED`. The client's Axios interceptor signs the student out with a "session expired" message.
- Password reset: a 32-byte random token is emailed, only its SHA-256 hash is stored, and it expires and works once.

## Study planner

### Pipeline (`services/planner.service.js`)

1. **Gather**: subjects, chapters, unfinished topics, upcoming exams, preferences and busy time (approved or manual sessions) for the date range.
2. **AI analysis (optional)**: a compact summary goes to Groq, which returns per-subject and per-topic weights with reasons, clamped by the server to 0.5–1.5, plus strategy notes. The response is validated with Zod. If AI is off or fails, the planner falls back to rules based on difficulty, priority and exam proximity, and records the reason in `summary.aiError`.
3. **Schedule**: `services/scheduler/engine.js`, a pure, deterministic engine with no database or AI calls:
   - `buildBlocks`: candidate blocks inside the study window on study days, separated by the break length, capped by daily study hours, avoiding busy time.
   - `reserveExamBlocks`: final-revision and mock-test blocks in the days before each exam.
   - `assign`: a chronological pass that gives each free block the highest-scoring available work item (new learning, spaced revision or chapter practice), weighted by exam urgency and the AI/rule weights.
   - `addBreaks`: break sessions between back-to-back study sessions.
4. **Save as DRAFT** with a summary: minutes per subject and topic, warnings, unscheduled minutes and capacity notes.
5. **Approve**: the server rechecks for conflicts against the current calendar. If the calendar changed, it returns 409 and asks the student to regenerate. Otherwise sessions are activated in bulk, and with `replaceActivePlan` the previous active plan is archived.

### Rescheduling

`POST /planner/reschedule` finds missed or incomplete sessions and proposes slots using the same block builder, with existing sessions as busy time. Nothing is written. `POST /planner/reschedule/confirm` applies only the proposals the student ticked, rechecks each for overlap, and links each new session to its original (`rescheduledFromId`).

## AI integration (`services/groq.service.js`)

- An OpenAI-compatible REST client. The key stays on the server. The model comes from `GROQ_MODEL` and is never hard-coded elsewhere.
- `generateJson({ schema })` uses `response_format: json_object`, parses and validates with Zod, and retries once with the validation error included if the output is malformed. Output that JSON mode itself rejects (`json_validate_failed`) is retried the same way. A schema is required. Every call is recorded in `ai_usage_logs` (feature, tokens, latency, success).
- A 429 from Groq carries `retryAfterMs`, read from the `Retry-After` header or from "try again in …" in the message.
- Prompts live in `services/ai/prompts.js`, with one system prompt per tutor mode and feature.
- Document text is cut to `AI_MAX_INPUT_CHARS` so a single request fits Groq's free-tier limit of about 8k tokens per minute. When notes cover only part of a document, the response says so (`coverage`, `truncated`).

### Syllabus analyzer (`controllers/syllabusAnalyzer.controller.js`, `services/syllabus.service.js`)

1. **Clean-up.** The text is extracted page by page. Lines at the top or bottom of at least half the pages that differ only in numbers (page headers and footers) are removed. Unit headings and single words are never removed.
2. **Splitting.** Text longer than `AI_MAX_INPUT_CHARS` is split into as few parts as possible, up to 4. Parts start at a unit heading where possible, and each part is one request. Later parts are told which subjects and units were found so far, so they reuse the same names.
3. **Reply format.** The model returns flat rows (`subjects`, `units: [{ subject, chapter, hours, topics }]`, `suggestions`) instead of a deep tree, which it keeps valid far more reliably.
4. **Rate limits.** On the per-minute limit, the analyzer waits as long as Groq asks, up to 3 times, within a 2-minute budget. If the first part fails, the error is returned. If a later part fails, the parts read so far are returned with `truncated`, `coverage` and a `coverageNote`.
5. **Grounding.** Each topic and subtopic must come from the syllabus text, or it is removed and counted in `removedItems`:
   - one word: it must appear in the text;
   - longer phrases: about 70% of their words must appear close together, and two neighbouring words must stand together in the text.

   This removes topics the model fills in for units the syllabus only names, while keeping reworded ones ("Session: Jupyter Notebook" becomes "Jupyter Notebook session").
6. **Merging.** Rows are merged into subjects → chapters → topics. "UNIT 6: NLP (Theory)" and "Unit 6 - NLP" become one chapter, and titles in capitals are tidied with acronyms kept. Nothing is saved until the student imports.

## Documents, notes and "Ask the document"

1. Upload (Multer memory storage, 10 MB): the extension and MIME type must match, and file signatures are checked (`%PDF-`, the ZIP header for DOCX).
2. Text extraction: **unpdf** for PDF, **Mammoth** for DOCX, UTF-8 for TXT. Text is normalised and stored on the document. Scanned PDFs with no text layer are marked `FAILED` with an explanation. Groq never receives the PDF itself.
3. Chunking: about 1200-character chunks with a 200-character overlap, stored in `document_chunks`.
4. Notes: the text (or a budgeted excerpt) goes to Groq with a note-type prompt. Results are cached per document and type until the student regenerates them. Flashcard output is validated, then can be saved to the revision deck.
5. Q&A: **BM25** (`utils/text.js`, k1 = 1.5, b = 0.75) ranks chunks against the question. The top chunks go to the model, which is told to answer only from them and cite `[n]`. The response returns the sources with previews.

**Upgrade path.** BM25 needs no extra infrastructure and works well for single documents. For cross-document semantic search, add an embedding model and a vector store such as Qdrant or pgvector. Embed chunks at upload time, keep `document_chunks` as the source of truth, and replace `bm25Rank` with a hybrid of vector similarity and BM25. The controller contract (`sources[]`) stays the same.

## Quizzes

- Generation: Groq returns questions as JSON. Each one is validated (type-specific shape, an MCQ answer must be among the options, no duplicates) and invalid questions are dropped.
- **Answers never reach the client before submission.** `GET /quizzes/:id` strips `correctAnswer` and `explanation`. Results include them only after `submit`.
- Scoring: exact or normalised matching for MCQ, true/false and fill-in-the-blank. Short answers are graded by AI against the reference answer, falling back to keyword overlap. Wrong answers flag their topic `NEEDS_REVISION` and feed the weakness model.

## Revision (SM-2)

`services/sm2.js` implements SM-2 with four ratings (Again / Hard / Good / Easy). Ease never drops below 1.3, AGAIN resets repetitions and counts a lapse, and EASY adds an interval bonus. The client's `utils/sm2.js` mirrors it to preview the next interval on each rating button. Topic reviews update mastery and topic status.

## Analytics (`services/analytics.service.js`)

All values are computed from study logs, sessions, quiz attempts, revision reviews and topics. AI estimates nothing here.

- **Weak topics**: a weighted score from quiz inaccuracy (40), low mastery (25), needs-revision status (15), flashcard lapses (10) and time since last study (10), plus human-readable reasons. Topics never studied are excluded.
- **Exam readiness (estimate)**: syllabus completion 35%, topic mastery 25%, quiz and mock performance 25%, revision coverage 15%. Components without data are dropped and the remaining weights are re-normalised. The response includes `basedOn` counts and a disclaimer.
- **Recommendations**: the server compiles a fact summary from the same data, and the model writes prioritised recommendations from those facts only. Rule-based recommendations from the same facts are used when AI is unavailable or fails (`source: 'ai' | 'rules'`).

## Notifications

`jobs/notifications.job.js` (node-cron, every 5 minutes) creates reminders for upcoming sessions, exams (7, 3 and 1 days before), the evening pending-task summary, due flashcards, goal deadlines (48 hours) and missed sessions. Each reminder has a `dedupeKey`, so it is created at most once, and respects the student's per-type toggles. When email is enabled and SMTP is configured, selected types are emailed too.

**Scaling note.** The cron job runs inside the API process. With more than one API instance, move it to a queue such as **BullMQ on Redis**, using repeatable jobs and one worker. The dedupe keys already make the job idempotent.

## Client architecture

- **Data**: TanStack Query with keys grouped by module (`['sessions', …]`, `['analytics', …]`). `useApiMutation` shows a success toast only after the server confirms, shows the server's error message otherwise, and invalidates the listed keys.
- **Routing**: lazy-loaded pages. `RequireAuth` sends signed-out users to `/login` and new users to `/onboarding`. An error boundary per top-level section detects stale chunks after a deploy.
- **State on the device**: theme (also saved to the account), sidebar state, quiz answers in progress (restored after a reload) and Pomodoro pause state.
- **Bundles**: separate chunks for React, the Radix UI layer, forms, dates, icons, charts, calendar and markdown. Each is under 500 kB minified.

## Data model (23 tables)

`users`, `user_preferences`, `subjects`, `chapters`, `topics`, `exams`, `study_plans`, `study_sessions`, `study_logs`, `study_goals`, `quiz_sets`, `quiz_questions`, `quiz_attempts`, `quiz_answers`, `revision_cards`, `revision_reviews`, `documents`, `document_chunks`, `notifications`, `ai_conversations`, `ai_messages`, `ai_usage_logs`, `focus_sessions`.

`database/studymate_ai.sql` is the same schema plus the demo data as a single MySQL script. `server/scripts/export-sql.js` generates it from the live database with `SHOW CREATE TABLE`, so it always matches the migrations.

Deleting a user cascades to everything they own. Deleting a subject cascades to its chapters, topics and sessions, while exams, quizzes, flashcards and documents keep existing and are unlinked (`SET NULL`). Deleting a document removes its chunks and its Q&A conversation; quizzes and flashcards made from it remain.
