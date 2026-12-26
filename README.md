# StudyMate AI

An AI-assisted study planner for students. StudyMate AI turns a syllabus and exam dates into a realistic timetable, tutors the student on demand, generates notes and quizzes from their own documents, schedules spaced-repetition revision and shows honest progress analytics.

The scheduling is **deterministic**: AI only analyses subject priorities, and the server places every session itself, using the student's availability, daily capacity and exam deadlines. Approved timetables are never changed without the student's confirmation.

---

## Features

| Area | What it does |
| --- | --- |
| **Accounts** | Register, log in with optional "remember me", log out, forgot/reset password by email, session-expiry handling |
| **Onboarding** | 5-step wizard: profile, study habits, subjects and chapters, exams, goals |
| **Dashboard** | Today's schedule, study-hours chart, streak, upcoming exams with a readiness *estimate*, weak topics, recommendations |
| **Subjects & syllabus** | CRUD for subjects → chapters → topics and exams. **AI syllabus analyser**: upload a syllabus and review the proposed structure; import merges it into existing data and never overwrites |
| **AI Study Planner** | Generate a draft plan → review it → approve it → export to PDF. Rescheduling missed sessions proposes new slots and changes nothing until the student confirms |
| **Calendar** | FullCalendar month/week/day/list views. Dragging or resizing a session asks for confirmation first |
| **AI Study Assistant** | Tutor chat with 7 modes (beginner, intermediate, advanced, exam prep, practice, coding, revision), with subject and topic context |
| **Notes generator** | Upload PDF, DOCX or TXT and get 9 note types, including flashcards. "Ask the document" answers by retrieving relevant passages and cites them |
| **Quiz center** | AI-generated MCQ, true/false, fill-in-the-blank and short-answer quizzes, with a timer. Answers stay on the server until you submit. Scoring, review and AI analysis follow |
| **Revision center** | SM-2 spaced repetition for flashcards and topics; review sessions with keyboard shortcuts |
| **Analytics** | Study hours, consistency heatmap, subject progress, quiz trends, weak-topic detection and an exam-readiness score clearly labelled as an estimate |
| **Focus center** | Pomodoro timer, optionally linked to a planned session. Focused minutes go into the study log |
| **Goals** | Measured goals (hours, sessions, topics, quiz score, focus sessions) tracked automatically, plus custom goals. AI suggestions are based on the last 4 weeks of activity |
| **Notifications** | In-app reminders: sessions, exams, revision, goal deadlines, missed sessions. Optional email via SMTP |
| **Settings** | Profile, study preferences, timer durations, notification toggles, theme (light, dark or system, saved to the account), password change, account deletion |

## Tech stack

- **Client**: React 19 and Vite (JavaScript), Tailwind CSS 4 with shadcn-style components on Radix UI, Lucide icons, React Router 7, TanStack Query, Axios, Recharts, React Hook Form with Zod, FullCalendar 6, react-markdown with KaTeX, and Sonner.
- **Server**: Node.js 20+ and Express 5 (REST). JWT in an httpOnly cookie, bcrypt, Multer, Zod, helmet and express-rate-limit. Also Nodemailer, node-cron, PDFKit, unpdf (PDF text) and Mammoth (DOCX).
- **Database**: MySQL 8 through Prisma ORM. The database is `studymate_ai` with 23 tables.
- **AI**: Groq chat completions through its OpenAI-compatible API. The model is read from `GROQ_MODEL`, and every AI response is parsed and validated with Zod.

## Getting started

### Prerequisites

- Node.js **20 or newer** (developed on 22)
- MySQL **8.x**, with a user that can create databases (needed for Prisma migrations and the shadow database)
- A Groq API key from <https://console.groq.com/keys>. Optional: without one, AI features return a clear "AI not configured" error and everything else works.

### 1. Install

```bash
cd server && npm install
cd ../client && npm install
```

### 2. Configure the server

```bash
cd server
cp .env.example .env
```

Edit `server/.env`:

| Variable | Notes |
| --- | --- |
| `DATABASE_URL` | `mysql://USER:PASSWORD@localhost:3306/studymate_ai` |
| `JWT_SECRET` | A long random string, for example from `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `GROQ_API_KEY` | Your Groq key. It stays on the server and is never sent to the browser |
| `GROQ_MODEL` | Any chat model your key can use (default `openai/gpt-oss-120b`). List available models with `GET https://api.groq.com/openai/v1/models` |
| `GROQ_REASONING_EFFORT` | `low`, `medium` or `high`; only sent to reasoning models |
| `AI_MAX_INPUT_CHARS` | Size of the document text sent per request. Longer syllabi are analysed in parts of this size (up to 4). The default of 14000 suits Groq's free tier (≈8k tokens/min) |
| `SMTP_*`, `EMAIL_FROM` | Optional. Without `SMTP_HOST`, emails such as password-reset links are written to the server log |
| `CLIENT_URL` | Allowed browser origin(s), comma-separated |
| `ENABLE_JOBS` | Background reminder job, runs every 5 minutes |

### 3. Create the database and demo data

```bash
cd server
npm run db:deploy     # apply migrations (use `npm run db:migrate` while changing the schema)
npm run db:seed       # optional demo account with realistic history
```

Demo login: **`demo@studymate.ai`** / **`Demo@12345`**

Re-running the seed rebuilds the demo account only. Other accounts are not touched.

**Or import the SQL script.** [database/studymate_ai.sql](database/studymate_ai.sql) is one file containing the complete schema and the same demo data, for MySQL Workbench, phpMyAdmin or the `mysql` client:

```bash
mysql -u root -p < database/studymate_ai.sql
```

- It creates `studymate_ai` if needed and **drops and recreates every StudyMate AI table**, so don't run it against a database with data you want to keep.
- It also fills Prisma's migration history, so `npm run db:deploy` afterwards reports nothing to apply.
- Its last section moves the sample dates forward to today, so the demo always has a current plan and upcoming exams. Delete that section to keep the original dates.
- The sample document's original file is not in the script. Its text, notes and chat work; downloading the file shows a "no longer on the server" message.

After changing the schema or the seed, regenerate it from a database that holds only the demo data: `npm run db:seed && npm run db:export-sql`. The export refuses to run if any other account exists, so real student data can't end up in the file.

### 4. Run

```bash
# terminal 1
cd server && npm run dev      # http://localhost:5000

# terminal 2
cd client && npm run dev      # http://localhost:5173
```

The Vite dev server proxies `/api` to the API, so the auth cookie stays same-origin. `client/.env.example` documents `VITE_API_URL` and `VITE_API_PROXY_TARGET` if you need different hosts.

### Production build

```bash
cd client && npm run build    # static files in client/dist
cd server && NODE_ENV=production npm start
```

Serve `client/dist` from any static host or reverse proxy, and route `/api` to the Node server. Set `CLIENT_URL` to the public origin. In production, cookies are `Secure`, so serve over HTTPS.

## Scripts

| Where | Command | Purpose |
| --- | --- | --- |
| server | `npm run dev` / `npm start` | API with file watching / without |
| server | `npm test` | Vitest and Supertest suite (needs `.env.test`, see below) |
| server | `npm run db:migrate` / `db:deploy` / `db:seed` / `db:studio` | Prisma workflows |
| server | `npm run db:export-sql` | Regenerate `database/studymate_ai.sql` from the seeded demo database |
| client | `npm run dev` / `build` / `preview` | Vite |
| client | `npm run lint` | ESLint (core, react-hooks, react-refresh) |

## Tests

```bash
cd server
cp .env.test.example .env.test   # point DATABASE_URL at a separate, disposable database
npm test                         # applies migrations to the test database first
```

The suite **deletes all data in the test database**, so never point it at real data. As a safeguard, it refuses to run unless the database name contains "test". AI calls are mocked. See [documentation/TESTING.md](documentation/TESTING.md).

## Project structure

```
studymate-ai/
├── client/                 React + Vite app
│   └── src/
│       ├── components/     ui/ (design-system primitives), common/, layout/, sessions/, syllabus/
│       ├── context/        AuthContext, ThemeContext
│       ├── hooks/          shared hooks (useApiMutation, useThemePreference, …)
│       ├── layouts/        AppLayout (sidebar + top bar), AuthLayout
│       ├── pages/          one folder per module
│       ├── services/       Axios instance + typed API modules
│       └── utils/          formatting, constants, palette, SM-2 preview
├── database/
│   └── studymate_ai.sql    complete schema + demo data in one script (generated)
├── server/
│   ├── prisma/             schema.prisma, migrations, seed.js
│   ├── scripts/            export-sql.js (writes database/studymate_ai.sql)
│   ├── src/
│   │   ├── config/         env validation, Prisma client
│   │   ├── controllers/    request handlers (ownership-checked)
│   │   ├── services/       planner, scheduler engine, Groq, documents, quizzes, analytics, SM-2, email…
│   │   ├── validators/     Zod schemas for every request
│   │   ├── middleware/     auth, validation, uploads, rate limits, errors
│   │   ├── routes/         REST routes under /api
│   │   └── jobs/           node-cron reminder job
│   └── tests/              Vitest + Supertest
└── documentation/          architecture, API, design, testing, checklist
```

## Security notes

- Passwords are hashed with bcrypt. Reset tokens are random, stored only as hashes, single-use and expire.
- JWTs live in an httpOnly, SameSite cookie. Changing or resetting a password revokes all other sessions via `tokenVersion`.
- Every query on student data is scoped to the signed-in user. A record that belongs to someone else returns **404**, so its existence isn't revealed. Foreign keys in request bodies are checked for ownership too.
- Groq keys, database passwords, JWT secrets and SMTP credentials exist only in `server/.env`, which is git-ignored. `.env.example` contains placeholders only.
- Uploads are limited by size and extension, and their file signatures are checked. Files are stored per user outside the web root.
- Rate limits apply to the whole API, with stricter limits on authentication and AI endpoints.

## Documentation

- [Architecture](documentation/ARCHITECTURE.md): how planning, AI, retrieval, revision and analytics work
- [API reference](documentation/API.md)
- [Design system](documentation/DESIGN.md): tokens, components, chart rules
- [Testing](documentation/TESTING.md)
- [Development checklist](documentation/CHECKLIST.md)
