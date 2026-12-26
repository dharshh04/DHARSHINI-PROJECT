# Testing

## Automated tests (server)

**Stack**: Vitest, plus Supertest against the real Express app and a real MySQL test database. Groq is mocked, so tests are deterministic, cost nothing and need no API key. Most files use `vi.mock`; the syllabus analyzer tests fake only `fetch`, so the real Groq client code (JSON parsing, schema validation, retries, rate-limit handling) runs.

### Setup

```bash
cd server
cp .env.test.example .env.test
# Set DATABASE_URL to a disposable database whose name contains "test", e.g.
# mysql://user:password@localhost:3306/studymate_ai_test
npm test
```

`tests/globalSetup.js` refuses to run unless the database name contains "test", applies the migrations, and removes the test upload folder when the run finishes. `resetDatabase()` deletes all users, which cascades to every user-owned table.

### Coverage (76 tests, 9 files)

| Area | File | What is verified |
| --- | --- | --- |
| Authentication | `auth.test.js` | Registration hashes the password and creates default preferences. Duplicate, weak and mismatched passwords are rejected. Login returns a generic error on failure. Protected routes and logout work. Expired tokens report `TOKEN_EXPIRED`. Password reset is single-use and revokes old sessions. Onboarding works end to end. Password change keeps this device signed in. Account deletion works. Preference toggles merge, the study window is validated and the theme is stored. The health check exposes no configuration values |
| CRUD | `syllabus.test.js` | Full subject → chapter → topic → exam hierarchy, input validation, exam countdown and progress |
| Syllabus analyzer | `syllabusAnalyzer.test.js`, `syllabus.service.test.js` | A PDF syllabus becomes a reviewable structure with "exists" flags and nothing is saved. Topics that are not in the syllabus text are removed and counted. A unit listed twice is merged. Invalid replies and JSON-mode rejections are retried with feedback. Long syllabi are read in parts, later parts reuse earlier names, rate limits are waited out, and a part that still fails gives a partial result with a note. A file with no units gets a clear 422. Import adds only new items. Helpers: page header/footer removal, splitting into parts, the grounding check, merging and title clean-up |
| Data isolation | `syllabus.test.js`, `planner.test.js`, `quiz.test.js`, `documents.test.js`, `features.test.js` | Student B gets 404 on student A's subjects, topics, plans, quizzes, documents, notifications, conversations and search results, and cannot link to A's records |
| Planner | `planner.test.js` | The draft uses validated AI weights; approve; PDF export; falls back to rules when AI fails and reports why; regenerating replaces the draft; session start and complete log time and update the topic; reschedule applies only confirmed proposals |
| Conflicts | `planner.test.js`, `scheduler.engine.test.js` | Overlapping manual sessions and edits are rejected (409). The engine never schedules over busy time and its plans are conflict-free |
| Scheduling engine | `scheduler.engine.test.js` | Study window, daily capacity and study days; exam deadlines and final revision; ordered topic parts; priority ordering; splitting long work; work that doesn't fit is reported, not dropped; reschedule slots |
| AI validation | `quiz.test.js`, `planner.test.js`, `features.test.js` | Malformed or invalid AI questions are dropped. A quiz fails clearly when too few questions are valid. Out-of-range planner weights are clamped. AI being unavailable produces clear errors and keeps the chat message so it can be retried |
| Uploads | `documents.test.js` | PDF, DOCX and TXT extraction. Unsupported, disguised (wrong signature) and oversized files are rejected. Scanned PDFs are marked failed. Notes are cached. Q&A is grounded in retrieved chunks. A download whose file is missing returns a clear 404 while the text stays usable |
| Quiz scoring | `quiz.test.js` | Lenient but correct objective scoring, keyword fallback for short answers, **answers hidden until submission**, mastery updates |
| Analytics | `features.test.js` | Overview, streak, study hours and weak topics computed from stored data; rule-based recommendations from real data |
| Revision, focus, goals, notifications | `features.test.js` | SM-2 maths; card review and stats; focus time is logged and capped at real elapsed time; goals are auto-tracked; deduplicated reminders; read, unread and delete |

## Manual and browser verification

These checks were run against a seeded database with the demo account, using the Vite dev server and the API.

1. **Build and lint**: `npm run build` (no errors; every chunk is under 500 kB) and `npm run lint` (0 errors).
2. **Render pass in headless Chrome**: every route, including each tab of Planner, Revision, Analytics and Settings, in light and dark mode. Checked for page errors, error-boundary fallbacks, failed API calls (status ≥ 500) and horizontal overflow at 1440 px and 390 px.
3. **Interaction pass**:
   - Focus: start, live countdown, pause, the timer surviving a reload, the stop dialog, the server-confirmed toast, return to idle.
   - Goals: form validation, create, delete with confirmation, AI suggestions dialog.
   - Settings: theme applied and saved to the account; Save enabled only after a change; profile saved; study-window validation; notification toggle saved; the "email not configured" notice.
   - Notifications: mark all as read.
4. **Journeys**:
   - Register → onboarding (all 5 steps) → planner, then check through the API that the profile, preferences, subjects, chapters and exam (09:00 local) were saved.
   - Generate a plan with live AI → review the draft (no sessions on the calendar yet) → approve → every session is inside the study window, none overlap, and exam-subject sessions end before the exam → PDF → calendar.
5. **Live AI smoke tests** with a real Groq key: chat, quiz generation, document Q&A, goal suggestions, recommendations.
6. **SQL script** (`database/studymate_ai.sql`):
   - Imported into an empty database with `mysql --safe-updates`, which matches MySQL Workbench's default. `CHECKSUM TABLE` matched the seeded source database for all 24 tables.
   - `prisma migrate status` reported the schema up to date, and `prisma migrate diff` found no difference from `schema.prisma`.
   - The API ran on the imported database: demo login, every module's endpoints, the document chat with citations, and new rows continuing after the imported ids.
   - The date-shift section was tested by importing a copy dated 10 days earlier. Every date, including those inside JSON, moved exactly 10 days, and the migration history did not change.
7. **Sample content in the browser**: saved notes (including a Markdown table), the document chat and its sources popover, a live follow-up question, the tutor chat's LaTeX (KaTeX, no parse errors) and the missing-file download message.
8. **Syllabus analyzer with live AI** on a real 13-page syllabus PDF (about 26,000 characters), through the API and in the browser:
   - The page footer was removed and the text read in 2 parts. Both parts were analysed and the units merged.
   - Units the syllabus only names in its hours table appeared without topics. In an earlier run, 19 topics the model had made up for them were all removed by the grounding check, and every real topic was kept.
   - Run straight after another analysis, Groq's per-minute limit was hit three times. The analyzer waited as asked each time and still read the whole syllabus (about 43 seconds).

### Before a release

- [ ] `cd server && npm test`
- [ ] `cd client && npm run lint && npm run build`
- [ ] Log in as the demo account. Generate a plan, approve it and download the PDF.
- [ ] Miss a session (or use one from the seed), reschedule it and confirm only one proposal.
- [ ] Upload a PDF, generate exam notes and ask a question. Check that the answer cites sources.
- [ ] Generate a quiz and check the browser's network tab: `GET /quizzes/:id` must not contain `correctAnswer`. Submit and review.
- [ ] Toggle dark mode and check the dashboard, calendar and analytics.
- [ ] Sign in as a second student and confirm none of the first student's data is visible.
