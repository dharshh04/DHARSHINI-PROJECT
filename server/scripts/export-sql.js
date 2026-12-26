/**
 * Writes database/studymate_ai.sql: the complete schema plus the seeded demo data as one
 * script that runs in MySQL Workbench, phpMyAdmin or `mysql -u root -p < database/studymate_ai.sql`.
 *
 *   npm run db:seed && npm run db:export-sql
 *
 * Safety: it refuses to export a database that holds any account other than the demo
 * account, so real student data can never end up in the file.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DateTime } from 'luxon';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';

const DEMO_EMAIL = 'demo@studymate.ai';
const DEMO_PASSWORD = 'Demo@12345';
const TARGET_DB = 'studymate_ai';
const OUT_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../database/studymate_ai.sql');
const ROWS_PER_INSERT = 100;

/** Tables in dependency order, each with the comment written above it. */
const TABLES = [
  ['users', 'Student accounts. Passwords are bcrypt hashes, never plain text.'],
  ['user_preferences', 'Study window, study days, session lengths, focus timer, theme and notification settings (one row per user).'],
  ['subjects', 'Subjects a student studies.'],
  ['chapters', 'Chapters within a subject.'],
  ['topics', 'Topics within a chapter, with progress status and a 0-100 mastery estimate.'],
  ['exams', 'Upcoming exams. The planner reserves revision time before each one.'],
  ['study_plans', 'Generated timetables. A plan stays DRAFT until the student approves it; approved plans are never changed silently.'],
  ['study_sessions', 'Scheduled and completed study blocks: learning, revision, practice and breaks.'],
  ['study_logs', 'Minutes actually studied, from study sessions, focus timers or manual entries.'],
  ['study_goals', 'Daily, weekly, monthly, semester, exam and learning goals.'],
  ['documents', 'Uploaded PDF, DOCX and TXT files: extracted text and generated notes. The files themselves live in server/uploads.'],
  ['document_chunks', 'Text chunks used for keyword (BM25) retrieval when chatting with a document.'],
  ['quiz_sets', 'Generated quizzes.'],
  ['quiz_questions', 'Quiz questions and correct answers. The API never sends answers to the browser before the attempt is submitted.'],
  ['quiz_attempts', 'Quiz attempts with score, percentage and per-topic breakdown.'],
  ['quiz_answers', "The student's answer to each question of an attempt."],
  ['revision_cards', 'Flashcards scheduled with the SM-2 spaced-repetition algorithm.'],
  ['revision_reviews', 'One row per flashcard review: rating, previous and new interval.'],
  ['notifications', 'In-app notifications, and whether an email copy was sent.'],
  ['ai_conversations', 'AI tutor chats and document chats.'],
  ['ai_messages', 'Messages in a conversation. Document answers keep the cited chunks in `sources`.'],
  ['ai_usage_logs', 'One row per AI request: feature, model, tokens and latency.'],
  ['focus_sessions', 'Pomodoro focus and break timers.'],
  ['_prisma_migrations', 'Prisma migration history, so `npm run db:deploy` sees this schema as up to date.'],
];
/** Tables whose dates are not moved by the "keep the sample data current" block. */
const NO_DATE_SHIFT = new Set(['_prisma_migrations']);
const NUMERIC_TYPES = new Set(['tinyint', 'smallint', 'mediumint', 'int', 'bigint', 'float', 'double', 'decimal']);
const DATE_TYPES = new Set(['datetime', 'timestamp', 'date']);

const ident = (name) => `\`${name.replace(/`/g, '``')}\``;
const SQL_ESCAPES = { '\0': '\\0', '\n': '\\n', '\r': '\\r', '\b': '\\b', '\t': '\\t', '\x1a': '\\Z', "'": "''", '\\': '\\\\' };
const quote = (s) => `'${s.replace(/[\0\n\r\b\t\x1a'\\]/g, (c) => SQL_ESCAPES[c])}'`;

function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exitCode = 1;
}

async function main() {
  if (env.isProd) return fail('Refusing to export in production.');

  const others = await prisma.user.count({ where: { email: { not: DEMO_EMAIL } } });
  if (others > 0) {
    return fail(`This database has ${others} account(s) besides ${DEMO_EMAIL}. Export only from a database that holds the seeded demo data alone (npm run db:seed on an empty database).`);
  }
  const demo = await prisma.user.findUnique({ where: { email: DEMO_EMAIL }, include: { preferences: true } });
  if (!demo) return fail('The demo account does not exist yet. Run npm run db:seed first.');

  const columns = await prisma.$queryRawUnsafe(
    'SELECT TABLE_NAME AS t, COLUMN_NAME AS c, DATA_TYPE AS type FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME, ORDINAL_POSITION'
  );
  const byTable = new Map();
  for (const { t, c, type } of columns) {
    if (!byTable.has(t)) byTable.set(t, []);
    byTable.get(t).push({ name: c, type: String(type).toLowerCase() });
  }
  const listed = new Set(TABLES.map(([t]) => t));
  const unlisted = [...byTable.keys()].filter((t) => !listed.has(t));
  const missing = [...listed].filter((t) => !byTable.has(t));
  if (unlisted.length || missing.length) {
    return fail(`The table list in scripts/export-sql.js is out of date. Not listed: ${unlisted.join(', ') || 'none'}. Not in the database: ${missing.join(', ') || 'none'}.`);
  }

  // The seed builds its dates around "today" in the demo student's time zone.
  const zone = demo.preferences?.timeZone || 'UTC';
  const seedDate = DateTime.fromJSDate(demo.createdAt).setZone(zone).toISODate();
  const offsetMinutes = DateTime.now().setZone(zone).offset;

  const out = [];
  const counts = [];
  out.push(
    '-- =============================================================================',
    '-- StudyMate AI: complete MySQL database script (schema + sample data)',
    '-- =============================================================================',
    `-- Database   : ${TARGET_DB} (MySQL 8.0 or later, utf8mb4)`,
    `-- Tables     : ${TABLES.length - 1} application tables + Prisma's _prisma_migrations`,
    `-- Generated  : ${DateTime.now().setZone(zone).toISODate()} from server/prisma/schema.prisma and server/prisma/seed.js`,
    '--              by `npm run db:export-sql` (server/scripts/export-sql.js). Do not edit by hand:',
    '--              change the schema or the seed, then regenerate.',
    '--',
    `-- WARNING    : running this script DROPS and recreates every StudyMate AI table in the`,
    `--              ${TARGET_DB} database. Any data already in those tables is lost.`,
    '--',
    '-- How to run : mysql -u root -p < database/studymate_ai.sql',
    '--              or open the file in MySQL Workbench and run it all (Ctrl+Shift+Enter).',
    `--              Then set DATABASE_URL in server/.env to mysql://USER:PASSWORD@localhost:3306/${TARGET_DB}`,
    '--              and start the API. `npm run db:deploy` will report no pending migrations.',
    '--',
    `-- Demo login : ${DEMO_EMAIL} / ${DEMO_PASSWORD}  (sample data for development only)`,
    '--',
    `-- Dates      : the sample data was generated on ${seedDate} (${zone}). The last section of this`,
    '--              script moves every date forward by the days since then, so the demo account',
    '--              always has a fresh two-week plan, recent history and upcoming exams.',
    '--              Delete that section to keep the original dates.',
    '-- =============================================================================',
    '',
    'SET NAMES utf8mb4;',
    "SET @OLD_SQL_MODE = @@SESSION.sql_mode;",
    "SET SESSION sql_mode = REPLACE(@@SESSION.sql_mode, 'NO_BACKSLASH_ESCAPES', '');",
    'SET @OLD_FOREIGN_KEY_CHECKS = @@FOREIGN_KEY_CHECKS;',
    'SET FOREIGN_KEY_CHECKS = 0;',
    '-- MySQL Workbench enables safe-update mode by default, which would reject the date updates in section 3.',
    'SET @OLD_SQL_SAFE_UPDATES = @@SESSION.sql_safe_updates;',
    'SET SESSION sql_safe_updates = 0;',
    '',
    `CREATE DATABASE IF NOT EXISTS ${ident(TARGET_DB)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`,
    `USE ${ident(TARGET_DB)};`,
    '',
    '-- -----------------------------------------------------------------------------',
    '-- 1. Schema',
    '-- -----------------------------------------------------------------------------',
    ''
  );

  for (const [table, comment] of TABLES) {
    const [row] = await prisma.$queryRawUnsafe(`SHOW CREATE TABLE ${ident(table)}`);
    // Columns are "Table" and "Create Table" (Prisma may return them as f0 and f1).
    const ddl = String(row['Create Table'] ?? Object.values(row)[1]).replace(/ AUTO_INCREMENT=\d+/, '');
    out.push(`-- ${table}: ${comment}`, `DROP TABLE IF EXISTS ${ident(table)};`, `${ddl};`, '');
  }

  out.push(
    '-- -----------------------------------------------------------------------------',
    '-- 2. Sample data',
    '-- -----------------------------------------------------------------------------',
    '',
    'START TRANSACTION;',
    ''
  );

  for (const [table] of TABLES) {
    const cols = byTable.get(table);
    const select = cols.map((c, i) => `CAST(t.${ident(c.name)} AS CHAR) AS c${i}`).join(', ');
    const order = table === '_prisma_migrations' ? 't.`started_at`' : 't.`id`';
    const rows = await prisma.$queryRawUnsafe(`SELECT ${select} FROM ${ident(table)} AS t ORDER BY ${order}`);
    counts.push([table, rows.length]);
    if (!rows.length) {
      out.push(`-- ${table}: no rows`, '');
      continue;
    }
    const header = `INSERT INTO ${ident(table)} (${cols.map((c) => ident(c.name)).join(', ')}) VALUES`;
    const values = rows.map((r) => `  (${cols.map((c, i) => (r[`c${i}`] === null ? 'NULL' : NUMERIC_TYPES.has(c.type) ? r[`c${i}`] : quote(r[`c${i}`]))).join(', ')})`);
    out.push(`-- ${table}: ${rows.length} row${rows.length === 1 ? '' : 's'}`);
    for (let i = 0; i < values.length; i += ROWS_PER_INSERT) {
      out.push(header, `${values.slice(i, i + ROWS_PER_INSERT).join(',\n')};`);
    }
    out.push('');
  }

  out.push(
    'COMMIT;',
    '',
    '-- -----------------------------------------------------------------------------',
    '-- 3. Keep the sample data current (optional: delete this section to keep the original dates)',
    `--    Moves every date forward by the whole days between ${seedDate} and today in ${zone}.`,
    '--    Times of day are kept, so sessions stay inside the study window.',
    '-- -----------------------------------------------------------------------------',
    '',
    `SET @sample_date = '${seedDate}';`,
    `SET @today = DATE(UTC_TIMESTAMP() + INTERVAL ${offsetMinutes} MINUTE);`,
    'SET @shift_days = GREATEST(DATEDIFF(@today, @sample_date), 0);',
    ''
  );
  for (const [table] of TABLES) {
    if (NO_DATE_SHIFT.has(table)) continue;
    const dateCols = byTable.get(table).filter((c) => DATE_TYPES.has(c.type));
    if (!dateCols.length) continue;
    out.push(`UPDATE ${ident(table)} SET ${dateCols.map((c) => `${ident(c.name)} = ${ident(c.name)} + INTERVAL @shift_days DAY`).join(', ')};`);
  }
  // Dates stored inside JSON: the plan's input range and the "generated at" time of saved notes.
  const jsonDates = [];
  const planKeys = await prisma.$queryRawUnsafe("SELECT DISTINCT k FROM study_plans, JSON_TABLE(JSON_KEYS(settings), '$[*]' COLUMNS (k VARCHAR(64) PATH '$')) AS j WHERE k IN ('startDate', 'endDate')");
  for (const { k } of planKeys) jsonDates.push(['study_plans', 'settings', `$."${k}"`, 'date']);
  const noteKeys = await prisma.$queryRawUnsafe(
    "SELECT DISTINCT k FROM documents, JSON_TABLE(JSON_KEYS(generated_notes), '$[*]' COLUMNS (k VARCHAR(64) PATH '$')) AS j WHERE JSON_CONTAINS_PATH(generated_notes, 'one', CONCAT('$.\"', k, '\".createdAt'))"
  );
  for (const { k } of noteKeys) jsonDates.push(['documents', 'generated_notes', `$."${k}".createdAt`, 'iso']);
  for (const [table, col, jsonPath, kind] of jsonDates) {
    const value = `JSON_UNQUOTE(JSON_EXTRACT(${ident(col)}, '${jsonPath}'))`;
    const shifted =
      kind === 'date'
        ? `DATE_FORMAT(CAST(${value} AS DATE) + INTERVAL @shift_days DAY, '%Y-%m-%d')`
        : `CONCAT(LEFT(DATE_FORMAT(CAST(REPLACE(REPLACE(${value}, 'T', ' '), 'Z', '') AS DATETIME(3)) + INTERVAL @shift_days DAY, '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')`;
    out.push(`UPDATE ${ident(table)} SET ${ident(col)} = JSON_SET(${ident(col)}, '${jsonPath}', ${shifted}) WHERE JSON_CONTAINS_PATH(${ident(col)}, 'one', '${jsonPath}');`);
  }
  out.push(
    '',
    'SET FOREIGN_KEY_CHECKS = @OLD_FOREIGN_KEY_CHECKS;',
    'SET SESSION sql_safe_updates = @OLD_SQL_SAFE_UPDATES;',
    'SET SESSION sql_mode = @OLD_SQL_MODE;',
    '',
    `SELECT 'StudyMate AI database is ready' AS result, '${DEMO_EMAIL} / ${DEMO_PASSWORD}' AS demo_login, @shift_days AS dates_moved_forward_by_days;`,
    ''
  );

  await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
  await fs.writeFile(OUT_FILE, out.join('\n'), 'utf8');
  console.log(`\n✔ Wrote ${path.relative(process.cwd(), OUT_FILE)}`);
  for (const [table, n] of counts) console.log(`  ${table.padEnd(20)} ${n}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
