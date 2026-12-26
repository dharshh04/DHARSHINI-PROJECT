# Development checklist

The status reflects what has been built **and verified**. "Verified" means it is covered by automated tests, exercised in the browser against the API, or both. See [TESTING.md](TESTING.md).

## Phases

| # | Phase | Status | Verification |
| --- | --- | --- | --- |
| 1 | Architecture: monorepo layout, env validation, Prisma schema (23 tables), migrations, response and error conventions, security middleware | Done | Server tests, health check |
| 2 | Authentication: register, login with remember-me, logout, forgot/reset password, session expiry, token revocation | Done | `auth.test.js`, browser login |
| 3 | Onboarding wizard (5 steps) | Done | `auth.test.js` (API), browser interaction test (register → 5 steps → planner) |
| 4 | Subjects, chapters, topics, exams, and the AI syllabus analyser (merge-only import) | Done | `syllabus.test.js`, `syllabusAnalyzer.test.js`, `syllabus.service.test.js`, live run on a 13-page PDF |
| 5 | AI study planner: AI analysis, deterministic engine, draft → approve, PDF, confirmed rescheduling | Done | `planner.test.js`, `scheduler.engine.test.js`, browser interaction test (generate with live AI → review → approve → PDF → calendar) |
| 6 | Calendar: views, drag and resize with confirmation, manual sessions, conflict errors | Done | `planner.test.js` (conflicts), browser render. Drag and resize are not automated; check them manually |
| 7 | AI study assistant: 7 modes, conversations, retry and regenerate | Done | `features.test.js` (mocked), live Groq smoke test |
| 8 | Notes generator: PDF/DOCX/TXT extraction, 9 note types, BM25 document Q&A with sources | Done | `documents.test.js`, live Groq smoke test |
| 9 | Quiz center: generation and validation, timer, hidden answers, scoring, review, AI analysis | Done | `quiz.test.js`, live Groq smoke test, browser render |
| 10 | Revision center: SM-2 cards and topic revision, review sessions, deck, stats | Done | `features.test.js`, browser render |
| 11 | Analytics: hours, consistency, subjects, performance, weak topics, readiness estimate, recommendations | Done | `features.test.js`, browser render (light and dark) |
| 12 | Focus center: Pomodoro, link to a session, stats, history | Done | `features.test.js`, browser interaction test |
| 13 | Goals: measured and custom goals, AI suggestions | Done | `features.test.js`, browser interaction test, live Groq |
| 14 | Notifications: reminder job, in-app list, email via SMTP | Done (email delivery depends on SMTP) | `features.test.js`, browser |
| 15 | Settings: profile, study preferences, timers, notification toggles, theme saved to the account, password, account deletion | Done | `auth.test.js`, browser interaction test |
| 16 | Layout: collapsible sidebar, top bar, global search, mobile navigation, empty/loading/error states | Done | Browser render at 1440 px and 390 px |
| 17 | Seed data and demo account, with sample rows in every table | Done | `npm run db:seed`; `database/studymate_ai.sql` import verified by table checksums |
| 18 | Documentation | Done | This folder |

## Non-negotiable rules

- [x] No plaintext passwords (bcrypt); reset tokens stored as hashes
- [x] Groq key, database password, JWT secret and SMTP credentials only in `server/.env`, which is git-ignored; `.env.example` holds placeholders
- [x] The model name comes only from `GROQ_MODEL`
- [x] Every AI response is parsed as JSON where structured and validated with Zod; invalid output is retried once, then reported
- [x] Every private query is scoped to the owner; other students' records return 404; foreign keys are ownership-checked
- [x] Approved schedules change only after explicit confirmation (approve, reschedule confirm, calendar move dialog)
- [x] No success toast before the server confirms
- [x] Quiz answers are not sent before submission
- [x] Recommendations, goal suggestions and readiness come only from recorded data; readiness is labelled an estimate
- [x] Groq is never sent a PDF; extracted text, budgeted to `AI_MAX_INPUT_CHARS`, is sent instead, with coverage reported

## Known limitations and next steps

| Item | Notes / suggested approach |
| --- | --- |
| Scanned PDFs | No OCR. They are marked "No readable text was found". Option: Tesseract.js, or a cloud OCR step before chunking |
| Semantic search | Document Q&A uses BM25 within one document. For cross-document or semantic retrieval, add embeddings with Qdrant or pgvector (see ARCHITECTURE.md) |
| Background jobs | node-cron runs inside the API process. With more than one instance, move it to BullMQ on Redis (the jobs are already idempotent through dedupe keys) |
| Email | Delivery has been exercised only through mocks in tests. Configure SMTP and send a password reset to confirm delivery in your environment |
| Groq free tier | About 8k tokens per minute. Long documents are summarised from a budgeted excerpt and the UI shows the coverage. Long syllabi are analysed in up to 4 parts, waiting out the per-minute limit, which can take up to two minutes. Raise `AI_MAX_INPUT_CHARS` on paid tiers |
| Client tests | The client has lint and a production build plus scripted browser checks, but no committed unit or e2e suite. Next step: Vitest with React Testing Library for hooks and forms, and Playwright for the main journeys |
| Interface language | English only. The `language` preference is stored for future localisation |
| Lint warnings | 8 `react-refresh/only-export-components` warnings, which affect development hot-reload only. Fix by moving shared hooks and constants out of component files |
