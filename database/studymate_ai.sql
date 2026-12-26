-- =============================================================================
-- StudyMate AI: complete MySQL database script (schema + sample data)
-- =============================================================================
-- Database   : studymate_ai (MySQL 8.0 or later, utf8mb4)
-- Tables     : 23 application tables + Prisma's _prisma_migrations
-- Generated  : 2026-12-26 from server/prisma/schema.prisma and server/prisma/seed.js
--              by `npm run db:export-sql` (server/scripts/export-sql.js). Do not edit by hand:
--              change the schema or the seed, then regenerate.
--
-- WARNING    : running this script DROPS and recreates every StudyMate AI table in the
--              studymate_ai database. Any data already in those tables is lost.
--
-- How to run : mysql -u root -p < database/studymate_ai.sql
--              or open the file in MySQL Workbench and run it all (Ctrl+Shift+Enter).
--              Then set DATABASE_URL in server/.env to mysql://USER:PASSWORD@localhost:3306/studymate_ai
--              and start the API. `npm run db:deploy` will report no pending migrations.
--
-- Demo login : demo@studymate.ai / Demo@12345  (sample data for development only)
--
-- Dates      : the sample data was generated on 2026-12-26 (Asia/Kolkata). The last section of this
--              script moves every date forward by the days since then, so the demo account
--              always has a fresh two-week plan, recent history and upcoming exams.
--              Delete that section to keep the original dates.
-- =============================================================================

SET NAMES utf8mb4;
SET @OLD_SQL_MODE = @@SESSION.sql_mode;
SET SESSION sql_mode = REPLACE(@@SESSION.sql_mode, 'NO_BACKSLASH_ESCAPES', '');
SET @OLD_FOREIGN_KEY_CHECKS = @@FOREIGN_KEY_CHECKS;
SET FOREIGN_KEY_CHECKS = 0;
-- MySQL Workbench enables safe-update mode by default, which would reject the date updates in section 3.
SET @OLD_SQL_SAFE_UPDATES = @@SESSION.sql_safe_updates;
SET SESSION sql_safe_updates = 0;

CREATE DATABASE IF NOT EXISTS `studymate_ai` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `studymate_ai`;

-- -----------------------------------------------------------------------------
-- 1. Schema
-- -----------------------------------------------------------------------------

-- users: Student accounts. Passwords are bcrypt hashes, never plain text.
DROP TABLE IF EXISTS `users`;
CREATE TABLE `users` (
  `id` int NOT NULL AUTO_INCREMENT,
  `full_name` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `email` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `password_hash` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `education_level` enum('SCHOOL','HIGHER_SECONDARY','UNDERGRADUATE','POSTGRADUATE','DOCTORATE','COMPETITIVE_EXAM','SELF_LEARNER','OTHER') COLLATE utf8mb4_unicode_ci NOT NULL,
  `institution` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `academic_year` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `course` varchar(120) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `onboarding_completed` tinyint(1) NOT NULL DEFAULT '0',
  `token_version` int NOT NULL DEFAULT '0',
  `reset_token_hash` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `reset_token_expires_at` datetime(3) DEFAULT NULL,
  `last_login_at` datetime(3) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `users_email_key` (`email`),
  KEY `users_reset_token_hash_idx` (`reset_token_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- user_preferences: Study window, study days, session lengths, focus timer, theme and notification settings (one row per user).
DROP TABLE IF EXISTS `user_preferences`;
CREATE TABLE `user_preferences` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `preferred_study_time` enum('EARLY_MORNING','MORNING','AFTERNOON','EVENING','NIGHT','FLEXIBLE') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'EVENING',
  `study_window_start` varchar(5) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '17:00',
  `study_window_end` varchar(5) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '21:00',
  `daily_study_hours` double NOT NULL DEFAULT '3',
  `study_days` json NOT NULL,
  `session_duration` int NOT NULL DEFAULT '50',
  `break_duration` int NOT NULL DEFAULT '10',
  `daily_goal_minutes` int NOT NULL DEFAULT '120',
  `weekly_goal_hours` double NOT NULL DEFAULT '15',
  `exam_goals` text COLLATE utf8mb4_unicode_ci,
  `focus_duration` int NOT NULL DEFAULT '25',
  `short_break_duration` int NOT NULL DEFAULT '5',
  `long_break_duration` int NOT NULL DEFAULT '15',
  `daily_focus_goal` int NOT NULL DEFAULT '4',
  `language` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'en',
  `time_zone` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'UTC',
  `theme` enum('LIGHT','DARK','SYSTEM') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'SYSTEM',
  `email_notifications` tinyint(1) NOT NULL DEFAULT '0',
  `notification_prefs` json NOT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `user_preferences_user_id_key` (`user_id`),
  CONSTRAINT `user_preferences_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- subjects: Subjects a student studies.
DROP TABLE IF EXISTS `subjects`;
CREATE TABLE `subjects` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `name` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci,
  `color` varchar(9) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '#6366F1',
  `difficulty` enum('EASY','MEDIUM','HARD') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'MEDIUM',
  `priority` enum('LOW','MEDIUM','HIGH') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'MEDIUM',
  `target_date` datetime(3) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `subjects_user_id_name_key` (`user_id`,`name`),
  KEY `subjects_user_id_idx` (`user_id`),
  CONSTRAINT `subjects_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- chapters: Chapters within a subject.
DROP TABLE IF EXISTS `chapters`;
CREATE TABLE `chapters` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `subject_id` int NOT NULL,
  `title` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci,
  `order_index` int NOT NULL DEFAULT '0',
  `estimated_hours` double NOT NULL DEFAULT '2',
  `difficulty` enum('EASY','MEDIUM','HARD') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'MEDIUM',
  `status` enum('NOT_STARTED','IN_PROGRESS','COMPLETED','NEEDS_REVISION') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'NOT_STARTED',
  `completed_at` datetime(3) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `chapters_user_id_idx` (`user_id`),
  KEY `chapters_subject_id_order_index_idx` (`subject_id`,`order_index`),
  CONSTRAINT `chapters_subject_id_fkey` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `chapters_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- topics: Topics within a chapter, with progress status and a 0-100 mastery estimate.
DROP TABLE IF EXISTS `topics`;
CREATE TABLE `topics` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `subject_id` int NOT NULL,
  `chapter_id` int NOT NULL,
  `title` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `notes` text COLLATE utf8mb4_unicode_ci,
  `order_index` int NOT NULL DEFAULT '0',
  `difficulty` enum('EASY','MEDIUM','HARD') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'MEDIUM',
  `status` enum('NOT_STARTED','IN_PROGRESS','COMPLETED','NEEDS_REVISION') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'NOT_STARTED',
  `mastery` int NOT NULL DEFAULT '0',
  `estimated_minutes` int DEFAULT NULL,
  `resources` json DEFAULT NULL,
  `last_studied_at` datetime(3) DEFAULT NULL,
  `completed_at` datetime(3) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `topics_user_id_idx` (`user_id`),
  KEY `topics_chapter_id_order_index_idx` (`chapter_id`,`order_index`),
  KEY `topics_subject_id_idx` (`subject_id`),
  CONSTRAINT `topics_chapter_id_fkey` FOREIGN KEY (`chapter_id`) REFERENCES `chapters` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `topics_subject_id_fkey` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `topics_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- exams: Upcoming exams. The planner reserves revision time before each one.
DROP TABLE IF EXISTS `exams`;
CREATE TABLE `exams` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `subject_id` int DEFAULT NULL,
  `title` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `exam_date` datetime(3) NOT NULL,
  `location` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `notes` text COLLATE utf8mb4_unicode_ci,
  `target_score` double DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `exams_user_id_exam_date_idx` (`user_id`,`exam_date`),
  KEY `exams_subject_id_fkey` (`subject_id`),
  CONSTRAINT `exams_subject_id_fkey` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `exams_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- study_plans: Generated timetables. A plan stays DRAFT until the student approves it; approved plans are never changed silently.
DROP TABLE IF EXISTS `study_plans`;
CREATE TABLE `study_plans` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `title` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `start_date` datetime(3) NOT NULL,
  `end_date` datetime(3) NOT NULL,
  `status` enum('DRAFT','APPROVED','ARCHIVED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'DRAFT',
  `settings` json NOT NULL,
  `ai_insights` json DEFAULT NULL,
  `ai_used` tinyint(1) NOT NULL DEFAULT '0',
  `summary` json DEFAULT NULL,
  `approved_at` datetime(3) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `study_plans_user_id_status_idx` (`user_id`,`status`),
  CONSTRAINT `study_plans_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- study_sessions: Scheduled and completed study blocks: learning, revision, practice and breaks.
DROP TABLE IF EXISTS `study_sessions`;
CREATE TABLE `study_sessions` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `plan_id` int DEFAULT NULL,
  `subject_id` int DEFAULT NULL,
  `chapter_id` int DEFAULT NULL,
  `topic_id` int DEFAULT NULL,
  `type` enum('LEARNING','REVISION','PRACTICE','BREAK') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'LEARNING',
  `title` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `start_time` datetime(3) NOT NULL,
  `end_time` datetime(3) NOT NULL,
  `duration_minutes` int NOT NULL,
  `status` enum('SCHEDULED','IN_PROGRESS','COMPLETED','INCOMPLETE','MISSED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'SCHEDULED',
  `notes` text COLLATE utf8mb4_unicode_ci,
  `priority_score` double DEFAULT NULL,
  `started_at` datetime(3) DEFAULT NULL,
  `completed_at` datetime(3) DEFAULT NULL,
  `actual_minutes` int DEFAULT NULL,
  `rescheduled_from_id` int DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `study_sessions_user_id_start_time_idx` (`user_id`,`start_time`),
  KEY `study_sessions_user_id_status_idx` (`user_id`,`status`),
  KEY `study_sessions_plan_id_idx` (`plan_id`),
  KEY `study_sessions_subject_id_fkey` (`subject_id`),
  KEY `study_sessions_chapter_id_fkey` (`chapter_id`),
  KEY `study_sessions_topic_id_fkey` (`topic_id`),
  KEY `study_sessions_rescheduled_from_id_fkey` (`rescheduled_from_id`),
  CONSTRAINT `study_sessions_chapter_id_fkey` FOREIGN KEY (`chapter_id`) REFERENCES `chapters` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `study_sessions_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `study_plans` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `study_sessions_rescheduled_from_id_fkey` FOREIGN KEY (`rescheduled_from_id`) REFERENCES `study_sessions` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `study_sessions_subject_id_fkey` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `study_sessions_topic_id_fkey` FOREIGN KEY (`topic_id`) REFERENCES `topics` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `study_sessions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- study_logs: Minutes actually studied, from study sessions, focus timers or manual entries.
DROP TABLE IF EXISTS `study_logs`;
CREATE TABLE `study_logs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `session_id` int DEFAULT NULL,
  `subject_id` int DEFAULT NULL,
  `topic_id` int DEFAULT NULL,
  `source` enum('SESSION','FOCUS','MANUAL') COLLATE utf8mb4_unicode_ci NOT NULL,
  `minutes` int NOT NULL,
  `logged_at` datetime(3) NOT NULL,
  `notes` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `study_logs_user_id_logged_at_idx` (`user_id`,`logged_at`),
  KEY `study_logs_session_id_idx` (`session_id`),
  KEY `study_logs_subject_id_fkey` (`subject_id`),
  KEY `study_logs_topic_id_fkey` (`topic_id`),
  CONSTRAINT `study_logs_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `study_sessions` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `study_logs_subject_id_fkey` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `study_logs_topic_id_fkey` FOREIGN KEY (`topic_id`) REFERENCES `topics` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `study_logs_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- study_goals: Daily, weekly, monthly, semester, exam and learning goals.
DROP TABLE IF EXISTS `study_goals`;
CREATE TABLE `study_goals` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `subject_id` int DEFAULT NULL,
  `exam_id` int DEFAULT NULL,
  `title` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci,
  `type` enum('DAILY','WEEKLY','MONTHLY','SEMESTER','EXAM','LEARNING') COLLATE utf8mb4_unicode_ci NOT NULL,
  `metric` enum('STUDY_HOURS','SESSIONS_COMPLETED','TOPICS_COMPLETED','QUIZ_SCORE','FOCUS_SESSIONS','CUSTOM') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'CUSTOM',
  `target_value` double NOT NULL,
  `current_value` double NOT NULL DEFAULT '0',
  `unit` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `start_date` datetime(3) NOT NULL,
  `deadline` datetime(3) NOT NULL,
  `status` enum('ACTIVE','COMPLETED','EXPIRED','ARCHIVED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'ACTIVE',
  `completed_at` datetime(3) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `study_goals_user_id_status_idx` (`user_id`,`status`),
  KEY `study_goals_user_id_deadline_idx` (`user_id`,`deadline`),
  KEY `study_goals_subject_id_fkey` (`subject_id`),
  KEY `study_goals_exam_id_fkey` (`exam_id`),
  CONSTRAINT `study_goals_exam_id_fkey` FOREIGN KEY (`exam_id`) REFERENCES `exams` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `study_goals_subject_id_fkey` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `study_goals_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- documents: Uploaded PDF, DOCX and TXT files: extracted text and generated notes. The files themselves live in server/uploads.
DROP TABLE IF EXISTS `documents`;
CREATE TABLE `documents` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `subject_id` int DEFAULT NULL,
  `original_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `stored_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `mime_type` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `size_bytes` int NOT NULL,
  `status` enum('PROCESSING','READY','FAILED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'PROCESSING',
  `extracted_text` longtext COLLATE utf8mb4_unicode_ci,
  `char_count` int NOT NULL DEFAULT '0',
  `page_count` int DEFAULT NULL,
  `error_message` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `generated_notes` json DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `documents_user_id_created_at_idx` (`user_id`,`created_at`),
  KEY `documents_subject_id_fkey` (`subject_id`),
  CONSTRAINT `documents_subject_id_fkey` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `documents_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- document_chunks: Text chunks used for keyword (BM25) retrieval when chatting with a document.
DROP TABLE IF EXISTS `document_chunks`;
CREATE TABLE `document_chunks` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `document_id` int NOT NULL,
  `chunk_index` int NOT NULL,
  `content` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `token_count` int NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `document_chunks_document_id_chunk_index_key` (`document_id`,`chunk_index`),
  KEY `document_chunks_user_id_idx` (`user_id`),
  CONSTRAINT `document_chunks_document_id_fkey` FOREIGN KEY (`document_id`) REFERENCES `documents` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `document_chunks_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- quiz_sets: Generated quizzes.
DROP TABLE IF EXISTS `quiz_sets`;
CREATE TABLE `quiz_sets` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `subject_id` int DEFAULT NULL,
  `chapter_id` int DEFAULT NULL,
  `topic_id` int DEFAULT NULL,
  `document_id` int DEFAULT NULL,
  `title` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `difficulty` enum('EASY','MEDIUM','HARD','MIXED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'MEDIUM',
  `question_count` int NOT NULL,
  `duration_minutes` int NOT NULL,
  `question_types` json NOT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `quiz_sets_user_id_created_at_idx` (`user_id`,`created_at`),
  KEY `quiz_sets_subject_id_fkey` (`subject_id`),
  KEY `quiz_sets_chapter_id_fkey` (`chapter_id`),
  KEY `quiz_sets_topic_id_fkey` (`topic_id`),
  KEY `quiz_sets_document_id_fkey` (`document_id`),
  CONSTRAINT `quiz_sets_chapter_id_fkey` FOREIGN KEY (`chapter_id`) REFERENCES `chapters` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `quiz_sets_document_id_fkey` FOREIGN KEY (`document_id`) REFERENCES `documents` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `quiz_sets_subject_id_fkey` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `quiz_sets_topic_id_fkey` FOREIGN KEY (`topic_id`) REFERENCES `topics` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `quiz_sets_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- quiz_questions: Quiz questions and correct answers. The API never sends answers to the browser before the attempt is submitted.
DROP TABLE IF EXISTS `quiz_questions`;
CREATE TABLE `quiz_questions` (
  `id` int NOT NULL AUTO_INCREMENT,
  `quiz_set_id` int NOT NULL,
  `topic_id` int DEFAULT NULL,
  `type` enum('MCQ','TRUE_FALSE','FILL_BLANK','SHORT_ANSWER') COLLATE utf8mb4_unicode_ci NOT NULL,
  `question` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `options` json DEFAULT NULL,
  `correct_answer` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `acceptable_answers` json DEFAULT NULL,
  `explanation` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `difficulty` enum('EASY','MEDIUM','HARD') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'MEDIUM',
  `topic_label` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `order_index` int NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `quiz_questions_quiz_set_id_order_index_idx` (`quiz_set_id`,`order_index`),
  KEY `quiz_questions_topic_id_fkey` (`topic_id`),
  CONSTRAINT `quiz_questions_quiz_set_id_fkey` FOREIGN KEY (`quiz_set_id`) REFERENCES `quiz_sets` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `quiz_questions_topic_id_fkey` FOREIGN KEY (`topic_id`) REFERENCES `topics` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- quiz_attempts: Quiz attempts with score, percentage and per-topic breakdown.
DROP TABLE IF EXISTS `quiz_attempts`;
CREATE TABLE `quiz_attempts` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `quiz_set_id` int NOT NULL,
  `status` enum('IN_PROGRESS','SUBMITTED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'IN_PROGRESS',
  `started_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `submitted_at` datetime(3) DEFAULT NULL,
  `time_taken_seconds` int DEFAULT NULL,
  `total_questions` int NOT NULL,
  `correct_count` int NOT NULL DEFAULT '0',
  `score` double NOT NULL DEFAULT '0',
  `percentage` double NOT NULL DEFAULT '0',
  `topic_breakdown` json DEFAULT NULL,
  `ai_analysis` json DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `quiz_attempts_user_id_submitted_at_idx` (`user_id`,`submitted_at`),
  KEY `quiz_attempts_quiz_set_id_idx` (`quiz_set_id`),
  CONSTRAINT `quiz_attempts_quiz_set_id_fkey` FOREIGN KEY (`quiz_set_id`) REFERENCES `quiz_sets` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `quiz_attempts_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- quiz_answers: The student's answer to each question of an attempt.
DROP TABLE IF EXISTS `quiz_answers`;
CREATE TABLE `quiz_answers` (
  `id` int NOT NULL AUTO_INCREMENT,
  `attempt_id` int NOT NULL,
  `question_id` int NOT NULL,
  `answer` text COLLATE utf8mb4_unicode_ci,
  `is_correct` tinyint(1) NOT NULL DEFAULT '0',
  `score` double NOT NULL DEFAULT '0',
  `feedback` text COLLATE utf8mb4_unicode_ci,
  PRIMARY KEY (`id`),
  UNIQUE KEY `quiz_answers_attempt_id_question_id_key` (`attempt_id`,`question_id`),
  KEY `quiz_answers_question_id_fkey` (`question_id`),
  CONSTRAINT `quiz_answers_attempt_id_fkey` FOREIGN KEY (`attempt_id`) REFERENCES `quiz_attempts` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `quiz_answers_question_id_fkey` FOREIGN KEY (`question_id`) REFERENCES `quiz_questions` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- revision_cards: Flashcards scheduled with the SM-2 spaced-repetition algorithm.
DROP TABLE IF EXISTS `revision_cards`;
CREATE TABLE `revision_cards` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `subject_id` int DEFAULT NULL,
  `topic_id` int DEFAULT NULL,
  `document_id` int DEFAULT NULL,
  `front` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `back` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `source` enum('MANUAL','AI_TOPIC','AI_DOCUMENT','QUIZ') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'MANUAL',
  `ease_factor` double NOT NULL DEFAULT '2.5',
  `interval_days` int NOT NULL DEFAULT '0',
  `repetitions` int NOT NULL DEFAULT '0',
  `lapses` int NOT NULL DEFAULT '0',
  `due_date` datetime(3) NOT NULL,
  `last_reviewed_at` datetime(3) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `revision_cards_user_id_due_date_idx` (`user_id`,`due_date`),
  KEY `revision_cards_subject_id_fkey` (`subject_id`),
  KEY `revision_cards_topic_id_fkey` (`topic_id`),
  KEY `revision_cards_document_id_fkey` (`document_id`),
  CONSTRAINT `revision_cards_document_id_fkey` FOREIGN KEY (`document_id`) REFERENCES `documents` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `revision_cards_subject_id_fkey` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `revision_cards_topic_id_fkey` FOREIGN KEY (`topic_id`) REFERENCES `topics` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `revision_cards_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- revision_reviews: One row per flashcard review: rating, previous and new interval.
DROP TABLE IF EXISTS `revision_reviews`;
CREATE TABLE `revision_reviews` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `card_id` int NOT NULL,
  `rating` enum('AGAIN','HARD','GOOD','EASY') COLLATE utf8mb4_unicode_ci NOT NULL,
  `previous_interval` int NOT NULL,
  `new_interval` int NOT NULL,
  `ease_factor` double NOT NULL,
  `reviewed_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `revision_reviews_user_id_reviewed_at_idx` (`user_id`,`reviewed_at`),
  KEY `revision_reviews_card_id_idx` (`card_id`),
  CONSTRAINT `revision_reviews_card_id_fkey` FOREIGN KEY (`card_id`) REFERENCES `revision_cards` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `revision_reviews_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- notifications: In-app notifications, and whether an email copy was sent.
DROP TABLE IF EXISTS `notifications`;
CREATE TABLE `notifications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `type` enum('STUDY_REMINDER','UPCOMING_EXAM','PENDING_TASK','REVISION_REMINDER','GOAL_DEADLINE','MISSED_SESSION','TIMETABLE_UPDATE','SYSTEM') COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `message` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `link` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `is_read` tinyint(1) NOT NULL DEFAULT '0',
  `read_at` datetime(3) DEFAULT NULL,
  `dedupe_key` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `email_sent` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `notifications_user_id_dedupe_key_key` (`user_id`,`dedupe_key`),
  KEY `notifications_user_id_is_read_created_at_idx` (`user_id`,`is_read`,`created_at`),
  CONSTRAINT `notifications_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ai_conversations: AI tutor chats and document chats.
DROP TABLE IF EXISTS `ai_conversations`;
CREATE TABLE `ai_conversations` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `kind` enum('TUTOR','DOCUMENT') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'TUTOR',
  `title` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `mode` enum('BEGINNER','INTERMEDIATE','ADVANCED','EXAM_PREP','PRACTICE','CODING','REVISION') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'INTERMEDIATE',
  `difficulty` enum('EASY','MEDIUM','HARD') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `subject_id` int DEFAULT NULL,
  `topic_id` int DEFAULT NULL,
  `document_id` int DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ai_conversations_user_id_updated_at_idx` (`user_id`,`updated_at`),
  KEY `ai_conversations_subject_id_fkey` (`subject_id`),
  KEY `ai_conversations_topic_id_fkey` (`topic_id`),
  KEY `ai_conversations_document_id_fkey` (`document_id`),
  CONSTRAINT `ai_conversations_document_id_fkey` FOREIGN KEY (`document_id`) REFERENCES `documents` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `ai_conversations_subject_id_fkey` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `ai_conversations_topic_id_fkey` FOREIGN KEY (`topic_id`) REFERENCES `topics` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `ai_conversations_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ai_messages: Messages in a conversation. Document answers keep the cited chunks in `sources`.
DROP TABLE IF EXISTS `ai_messages`;
CREATE TABLE `ai_messages` (
  `id` int NOT NULL AUTO_INCREMENT,
  `conversation_id` int NOT NULL,
  `role` enum('USER','ASSISTANT') COLLATE utf8mb4_unicode_ci NOT NULL,
  `content` mediumtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `sources` json DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ai_messages_conversation_id_created_at_idx` (`conversation_id`,`created_at`),
  CONSTRAINT `ai_messages_conversation_id_fkey` FOREIGN KEY (`conversation_id`) REFERENCES `ai_conversations` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ai_usage_logs: One row per AI request: feature, model, tokens and latency.
DROP TABLE IF EXISTS `ai_usage_logs`;
CREATE TABLE `ai_usage_logs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int DEFAULT NULL,
  `feature` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `model` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `prompt_tokens` int NOT NULL DEFAULT '0',
  `completion_tokens` int NOT NULL DEFAULT '0',
  `total_tokens` int NOT NULL DEFAULT '0',
  `latency_ms` int NOT NULL DEFAULT '0',
  `success` tinyint(1) NOT NULL,
  `error_message` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ai_usage_logs_user_id_created_at_idx` (`user_id`,`created_at`),
  CONSTRAINT `ai_usage_logs_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- focus_sessions: Pomodoro focus and break timers.
DROP TABLE IF EXISTS `focus_sessions`;
CREATE TABLE `focus_sessions` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `study_session_id` int DEFAULT NULL,
  `subject_id` int DEFAULT NULL,
  `type` enum('FOCUS','SHORT_BREAK','LONG_BREAK') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'FOCUS',
  `label` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `planned_minutes` int NOT NULL,
  `actual_minutes` int DEFAULT NULL,
  `status` enum('RUNNING','COMPLETED','CANCELLED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'RUNNING',
  `started_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `ended_at` datetime(3) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `focus_sessions_user_id_started_at_idx` (`user_id`,`started_at`),
  KEY `focus_sessions_study_session_id_fkey` (`study_session_id`),
  KEY `focus_sessions_subject_id_fkey` (`subject_id`),
  CONSTRAINT `focus_sessions_study_session_id_fkey` FOREIGN KEY (`study_session_id`) REFERENCES `study_sessions` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `focus_sessions_subject_id_fkey` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `focus_sessions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- _prisma_migrations: Prisma migration history, so `npm run db:deploy` sees this schema as up to date.
DROP TABLE IF EXISTS `_prisma_migrations`;
CREATE TABLE `_prisma_migrations` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `checksum` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `finished_at` datetime(3) DEFAULT NULL,
  `migration_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `logs` text COLLATE utf8mb4_unicode_ci,
  `rolled_back_at` datetime(3) DEFAULT NULL,
  `started_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `applied_steps_count` int unsigned NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 2. Sample data
-- -----------------------------------------------------------------------------

START TRANSACTION;

-- users: 1 row
INSERT INTO `users` (`id`, `full_name`, `email`, `password_hash`, `education_level`, `institution`, `academic_year`, `course`, `onboarding_completed`, `token_version`, `reset_token_hash`, `reset_token_expires_at`, `last_login_at`, `created_at`, `updated_at`) VALUES
  (1, 'Aarav Sharma', 'demo@studymate.ai', '$2b$12$XqUqCpnGg9OX1eXxVbVOV.QyIT48E0AEeQZi5Zz86HsmOyUJoNF9q', 'UNDERGRADUATE', 'StudyMate Demo University', '2nd year', 'B.Sc. Computer Science', 1, 0, NULL, NULL, NULL, '2026-12-26 02:53:50.275', '2026-12-26 02:53:50.275');

-- user_preferences: 1 row
INSERT INTO `user_preferences` (`id`, `user_id`, `preferred_study_time`, `study_window_start`, `study_window_end`, `daily_study_hours`, `study_days`, `session_duration`, `break_duration`, `daily_goal_minutes`, `weekly_goal_hours`, `exam_goals`, `focus_duration`, `short_break_duration`, `long_break_duration`, `daily_focus_goal`, `language`, `time_zone`, `theme`, `email_notifications`, `notification_prefs`, `created_at`, `updated_at`) VALUES
  (1, 1, 'EVENING', '17:00', '21:30', 3, '[1, 2, 3, 4, 5, 6]', 50, 10, 150, 15, 'Score 85%+ in the Mathematics midterm and finish the Physics syllabus two weeks early.', 25, 5, 15, 4, 'en', 'Asia/Kolkata', 'SYSTEM', 0, '{"PENDING_TASK": true, "GOAL_DEADLINE": true, "UPCOMING_EXAM": true, "MISSED_SESSION": true, "STUDY_REMINDER": true, "TIMETABLE_UPDATE": true, "REVISION_REMINDER": true}', '2026-12-26 02:53:50.275', '2026-12-26 02:53:50.275');

-- subjects: 3 rows
INSERT INTO `subjects` (`id`, `user_id`, `name`, `description`, `color`, `difficulty`, `priority`, `target_date`, `created_at`, `updated_at`) VALUES
  (1, 1, 'Mathematics', NULL, '#257DE0', 'HARD', 'HIGH', NULL, '2026-12-26 02:53:50.291', '2026-12-26 02:53:50.291'),
  (2, 1, 'Physics', NULL, '#F47230', 'MEDIUM', 'MEDIUM', NULL, '2026-12-26 02:53:50.358', '2026-12-26 02:53:50.358'),
  (3, 1, 'Computer Science', NULL, '#00B894', 'MEDIUM', 'HIGH', NULL, '2026-12-26 02:53:50.403', '2026-12-26 02:53:50.403');

-- chapters: 8 rows
INSERT INTO `chapters` (`id`, `user_id`, `subject_id`, `title`, `description`, `order_index`, `estimated_hours`, `difficulty`, `status`, `completed_at`, `created_at`, `updated_at`) VALUES
  (1, 1, 1, 'Limits & Continuity', NULL, 0, 4, 'HARD', 'IN_PROGRESS', NULL, '2026-12-26 02:53:50.297', '2026-12-26 02:53:50.297'),
  (2, 1, 1, 'Differentiation', NULL, 1, 6, 'HARD', 'NEEDS_REVISION', NULL, '2026-12-26 02:53:50.325', '2026-12-26 02:53:50.325'),
  (3, 1, 1, 'Integration', NULL, 2, 8, 'HARD', 'NOT_STARTED', NULL, '2026-12-26 02:53:50.343', '2026-12-26 02:53:50.343'),
  (4, 1, 2, 'Kinematics', NULL, 0, 4, 'MEDIUM', 'COMPLETED', '2026-12-21 12:30:00.000', '2026-12-26 02:53:50.362', '2026-12-26 02:53:50.362'),
  (5, 1, 2, 'Laws of Motion', NULL, 1, 5, 'MEDIUM', 'IN_PROGRESS', NULL, '2026-12-26 02:53:50.376', '2026-12-26 02:53:50.376'),
  (6, 1, 2, 'Work, Energy & Power', NULL, 2, 5, 'MEDIUM', 'NOT_STARTED', NULL, '2026-12-26 02:53:50.392', '2026-12-26 02:53:50.392'),
  (7, 1, 3, 'Data Structures', NULL, 0, 6, 'MEDIUM', 'IN_PROGRESS', NULL, '2026-12-26 02:53:50.407', '2026-12-26 02:53:50.407'),
  (8, 1, 3, 'Algorithms', NULL, 1, 6, 'MEDIUM', 'NEEDS_REVISION', NULL, '2026-12-26 02:53:50.429', '2026-12-26 02:53:50.429');

-- topics: 23 rows
INSERT INTO `topics` (`id`, `user_id`, `subject_id`, `chapter_id`, `title`, `notes`, `order_index`, `difficulty`, `status`, `mastery`, `estimated_minutes`, `resources`, `last_studied_at`, `completed_at`, `created_at`, `updated_at`) VALUES
  (1, 1, 1, 1, 'Limits', NULL, 0, 'MEDIUM', 'COMPLETED', 85, NULL, '[{"url": "https://www.khanacademy.org/math/calculus-1", "title": "Khan Academy — Limits"}]', '2026-12-19 12:30:00.000', '2026-12-17 12:30:00.000', '2026-12-26 02:53:50.307', '2026-12-26 02:53:50.307'),
  (2, 1, 1, 1, 'Continuity', NULL, 1, 'MEDIUM', 'COMPLETED', 70, NULL, NULL, '2026-12-24 12:30:00.000', '2026-12-13 12:30:00.000', '2026-12-26 02:53:50.315', '2026-12-26 02:53:50.315'),
  (3, 1, 1, 1, 'L''Hôpital''s rule', NULL, 2, 'HARD', 'IN_PROGRESS', 45, NULL, NULL, '2026-12-25 12:30:00.000', NULL, '2026-12-26 02:53:50.320', '2026-12-26 02:53:50.320'),
  (4, 1, 1, 2, 'Derivative rules', NULL, 0, 'MEDIUM', 'COMPLETED', 75, NULL, NULL, '2026-12-20 12:30:00.000', '2026-12-14 12:30:00.000', '2026-12-26 02:53:50.330', '2026-12-26 02:53:50.330'),
  (5, 1, 1, 2, 'Chain rule', NULL, 1, 'MEDIUM', 'NEEDS_REVISION', 35, NULL, NULL, '2026-12-18 12:30:00.000', NULL, '2026-12-26 02:53:50.335', '2026-12-26 02:53:50.335'),
  (6, 1, 1, 2, 'Implicit differentiation', NULL, 2, 'HARD', 'NOT_STARTED', 0, NULL, NULL, NULL, NULL, '2026-12-26 02:53:50.338', '2026-12-26 02:53:50.338'),
  (7, 1, 1, 3, 'Indefinite integrals', NULL, 0, 'MEDIUM', 'NOT_STARTED', 0, NULL, NULL, NULL, NULL, '2026-12-26 02:53:50.347', '2026-12-26 02:53:50.347'),
  (8, 1, 1, 3, 'Definite integrals', NULL, 1, 'MEDIUM', 'NOT_STARTED', 0, NULL, NULL, NULL, NULL, '2026-12-26 02:53:50.350', '2026-12-26 02:53:50.350'),
  (9, 1, 1, 3, 'Integration by parts', NULL, 2, 'HARD', 'NOT_STARTED', 0, NULL, NULL, NULL, NULL, '2026-12-26 02:53:50.353', '2026-12-26 02:53:50.353'),
  (10, 1, 2, 4, 'Motion in a straight line', NULL, 0, 'MEDIUM', 'COMPLETED', 90, NULL, NULL, '2026-12-16 12:30:00.000', '2026-12-23 12:30:00.000', '2026-12-26 02:53:50.366', '2026-12-26 02:53:50.366'),
  (11, 1, 2, 4, 'Projectile motion', NULL, 1, 'HARD', 'COMPLETED', 80, NULL, NULL, '2026-12-14 12:30:00.000', '2026-12-17 12:30:00.000', '2026-12-26 02:53:50.371', '2026-12-26 02:53:50.371'),
  (12, 1, 2, 5, 'Newton''s laws', NULL, 0, 'MEDIUM', 'COMPLETED', 72, NULL, NULL, '2026-12-25 12:30:00.000', '2026-12-21 12:30:00.000', '2026-12-26 02:53:50.380', '2026-12-26 02:53:50.380'),
  (13, 1, 2, 5, 'Friction', NULL, 1, 'MEDIUM', 'IN_PROGRESS', 50, NULL, NULL, '2026-12-19 12:30:00.000', NULL, '2026-12-26 02:53:50.384', '2026-12-26 02:53:50.384'),
  (14, 1, 2, 5, 'Circular motion', NULL, 2, 'HARD', 'NOT_STARTED', 0, NULL, NULL, NULL, NULL, '2026-12-26 02:53:50.388', '2026-12-26 02:53:50.388'),
  (15, 1, 2, 6, 'Work-energy theorem', NULL, 0, 'MEDIUM', 'NOT_STARTED', 0, NULL, NULL, NULL, NULL, '2026-12-26 02:53:50.396', '2026-12-26 02:53:50.396'),
  (16, 1, 2, 6, 'Conservation of energy', NULL, 1, 'HARD', 'NOT_STARTED', 0, NULL, NULL, NULL, NULL, '2026-12-26 02:53:50.399', '2026-12-26 02:53:50.399'),
  (17, 1, 3, 7, 'Arrays & strings', NULL, 0, 'MEDIUM', 'COMPLETED', 88, NULL, NULL, '2026-12-18 12:30:00.000', '2026-12-15 12:30:00.000', '2026-12-26 02:53:50.412', '2026-12-26 02:53:50.412'),
  (18, 1, 3, 7, 'Linked lists', NULL, 1, 'MEDIUM', 'COMPLETED', 76, NULL, NULL, '2026-12-15 12:30:00.000', '2026-12-16 12:30:00.000', '2026-12-26 02:53:50.416', '2026-12-26 02:53:50.416'),
  (19, 1, 3, 7, 'Stacks & queues', NULL, 2, 'MEDIUM', 'IN_PROGRESS', 55, NULL, NULL, '2026-12-14 12:30:00.000', NULL, '2026-12-26 02:53:50.420', '2026-12-26 02:53:50.420'),
  (20, 1, 3, 7, 'Trees', NULL, 3, 'HARD', 'NOT_STARTED', 0, NULL, NULL, NULL, NULL, '2026-12-26 02:53:50.425', '2026-12-26 02:53:50.425'),
  (21, 1, 3, 8, 'Sorting', NULL, 0, 'MEDIUM', 'COMPLETED', 82, NULL, NULL, '2026-12-24 12:30:00.000', '2026-12-14 12:30:00.000', '2026-12-26 02:53:50.433', '2026-12-26 02:53:50.433'),
  (22, 1, 3, 8, 'Binary search', NULL, 1, 'MEDIUM', 'NEEDS_REVISION', 40, NULL, NULL, '2026-12-14 12:30:00.000', NULL, '2026-12-26 02:53:50.438', '2026-12-26 02:53:50.438'),
  (23, 1, 3, 8, 'Recursion', NULL, 2, 'HARD', 'NOT_STARTED', 0, NULL, NULL, NULL, NULL, '2026-12-26 02:53:50.443', '2026-12-26 02:53:50.443');

-- exams: 3 rows
INSERT INTO `exams` (`id`, `user_id`, `subject_id`, `title`, `exam_date`, `location`, `notes`, `target_score`, `created_at`, `updated_at`) VALUES
  (1, 1, 1, 'Mathematics Midterm', '2027-01-07 04:30:00.000', 'Hall A', NULL, 85, '2026-12-26 02:53:50.448', '2026-12-26 02:53:50.448'),
  (2, 1, 2, 'Physics Unit Test', '2027-01-14 04:30:00.000', 'Room 204', NULL, NULL, '2026-12-26 02:53:50.448', '2026-12-26 02:53:50.448'),
  (3, 1, 3, 'DSA Practical', '2027-01-21 08:30:00.000', 'Lab 3', NULL, NULL, '2026-12-26 02:53:50.448', '2026-12-26 02:53:50.448');

-- study_plans: 1 row
INSERT INTO `study_plans` (`id`, `user_id`, `title`, `start_date`, `end_date`, `status`, `settings`, `ai_insights`, `ai_used`, `summary`, `approved_at`, `created_at`, `updated_at`) VALUES
  (1, 1, 'Two-week exam preparation plan', '2026-12-25 18:30:00.000', '2027-01-08 18:29:59.999', 'APPROVED', '{"title": "Two-week exam preparation plan", "useAI": false, "endDate": "2027-01-08", "timeZone": "Asia/Kolkata", "startDate": "2026-12-26", "preferences": {"studyDays": [1, 2, 3, 4, 5, 6], "breakDuration": 10, "studyWindowEnd": "21:30", "dailyStudyHours": 3, "sessionDuration": 50, "studyWindowStart": "17:00", "preferredStudyTime": "EVENING"}, "includeBreaks": true, "includePractice": true, "includeRevision": true, "replaceActivePlan": true}', 'null', 0, '{"aiError": null, "subjects": {"1": {"name": "Mathematics", "color": "#257DE0"}, "2": {"name": "Physics", "color": "#F47230"}, "3": {"name": "Computer Science", "color": "#00B894"}}, "warnings": ["2 h 55 min of Mathematics could not be scheduled before its deadline or the end of the plan. Consider extending the plan, adding study days, or increasing daily hours.", "30 min of Computer Science could not be scheduled before its deadline or the end of the plan. Consider extending the plan, adding study days, or increasing daily hours.", "6 h 38 min of Physics could not be scheduled before its deadline or the end of the plan. Consider extending the plan, adding study days, or increasing daily hours."], "itemsPlanned": 14, "studyMinutes": 1565, "sessionCounts": {"BREAK": 18, "LEARNING": 30, "PRACTICE": 4, "REVISION": 14}, "minutesByTopic": {"3": 90, "5": 75, "6": 180, "7": 145, "9": 230, "14": 125, "19": 69, "20": 128, "22": 30, "23": 195}, "minutesBySubject": {"1": 950, "2": 125, "3": 490}, "unscheduledMinutes": 603}', '2026-12-26 02:53:51.395', '2026-12-26 02:53:51.363', '2026-12-26 02:53:51.409');

-- study_sessions: 107 rows
INSERT INTO `study_sessions` (`id`, `user_id`, `plan_id`, `subject_id`, `chapter_id`, `topic_id`, `type`, `title`, `start_time`, `end_time`, `duration_minutes`, `status`, `notes`, `priority_score`, `started_at`, `completed_at`, `actual_minutes`, `rescheduled_from_id`, `created_at`, `updated_at`) VALUES
  (1, 1, NULL, 1, 1, 2, 'LEARNING', 'Continuity', '2026-12-05 11:30:00.000', '2026-12-05 12:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-05 12:20:00.000', 50, NULL, '2026-12-26 02:53:50.464', '2026-12-26 02:53:50.464'),
  (2, 1, NULL, 2, 5, 12, 'LEARNING', 'Newton''s laws', '2026-12-05 12:30:00.000', '2026-12-05 13:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-05 13:20:00.000', 45, NULL, '2026-12-26 02:53:50.477', '2026-12-26 02:53:50.477'),
  (3, 1, NULL, 3, 8, 21, 'REVISION', 'Revise: Sorting', '2026-12-05 13:30:00.000', '2026-12-05 14:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-05 14:20:00.000', 40, NULL, '2026-12-26 02:53:50.484', '2026-12-26 02:53:50.484'),
  (4, 1, NULL, 2, 5, 13, 'LEARNING', 'Friction', '2026-12-07 11:30:00.000', '2026-12-07 12:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-07 12:20:00.000', 50, NULL, '2026-12-26 02:53:50.492', '2026-12-26 02:53:50.492'),
  (5, 1, NULL, 3, 7, 17, 'LEARNING', 'Arrays & strings', '2026-12-07 12:30:00.000', '2026-12-07 13:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-07 13:20:00.000', 45, NULL, '2026-12-26 02:53:50.499', '2026-12-26 02:53:50.499'),
  (6, 1, NULL, 1, 1, 2, 'REVISION', 'Revise: Continuity', '2026-12-07 13:30:00.000', '2026-12-07 14:20:00.000', 50, 'MISSED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:50.507', '2026-12-26 02:53:50.507'),
  (7, 1, NULL, 1, 2, 4, 'LEARNING', 'Derivative rules', '2026-12-08 11:30:00.000', '2026-12-08 12:20:00.000', 50, 'MISSED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:50.511', '2026-12-26 02:53:50.511'),
  (8, 1, NULL, 2, 5, 13, 'LEARNING', 'Friction', '2026-12-08 12:30:00.000', '2026-12-08 13:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-08 13:20:00.000', 45, NULL, '2026-12-26 02:53:50.515', '2026-12-26 02:53:50.515'),
  (9, 1, NULL, 3, 7, 19, 'LEARNING', 'Stacks & queues', '2026-12-09 11:30:00.000', '2026-12-09 12:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-09 12:20:00.000', 50, NULL, '2026-12-26 02:53:50.522', '2026-12-26 02:53:50.522'),
  (10, 1, NULL, 1, 2, 4, 'LEARNING', 'Derivative rules', '2026-12-09 12:30:00.000', '2026-12-09 13:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-09 13:20:00.000', 45, NULL, '2026-12-26 02:53:50.530', '2026-12-26 02:53:50.530'),
  (11, 1, NULL, 2, 5, 13, 'REVISION', 'Revise: Friction', '2026-12-09 13:30:00.000', '2026-12-09 14:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-09 14:20:00.000', 40, NULL, '2026-12-26 02:53:50.538', '2026-12-26 02:53:50.538'),
  (12, 1, NULL, 2, 4, 10, 'LEARNING', 'Motion in a straight line', '2026-12-10 11:30:00.000', '2026-12-10 12:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-10 12:20:00.000', 50, NULL, '2026-12-26 02:53:50.546', '2026-12-26 02:53:50.546'),
  (13, 1, NULL, 3, 7, 19, 'LEARNING', 'Stacks & queues', '2026-12-10 12:30:00.000', '2026-12-10 13:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-10 13:20:00.000', 45, NULL, '2026-12-26 02:53:50.553', '2026-12-26 02:53:50.553'),
  (14, 1, NULL, 1, 1, 1, 'LEARNING', 'Limits', '2026-12-11 11:30:00.000', '2026-12-11 12:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-11 12:20:00.000', 50, NULL, '2026-12-26 02:53:50.562', '2026-12-26 02:53:50.562'),
  (15, 1, NULL, 3, 8, 22, 'LEARNING', 'Binary search', '2026-12-12 11:30:00.000', '2026-12-12 12:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-12 12:20:00.000', 50, NULL, '2026-12-26 02:53:50.569', '2026-12-26 02:53:50.569'),
  (16, 1, NULL, 1, 1, 1, 'LEARNING', 'Limits', '2026-12-12 12:30:00.000', '2026-12-12 13:20:00.000', 50, 'MISSED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:50.577', '2026-12-26 02:53:50.577'),
  (17, 1, NULL, 1, 1, 3, 'LEARNING', 'L''Hôpital''s rule', '2026-12-14 11:30:00.000', '2026-12-14 12:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-14 12:20:00.000', 50, NULL, '2026-12-26 02:53:50.581', '2026-12-26 02:53:50.581'),
  (18, 1, NULL, 2, 4, 11, 'LEARNING', 'Projectile motion', '2026-12-14 12:30:00.000', '2026-12-14 13:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-14 13:20:00.000', 45, NULL, '2026-12-26 02:53:50.589', '2026-12-26 02:53:50.589'),
  (19, 1, NULL, 3, 7, 18, 'LEARNING', 'Linked lists', '2026-12-15 11:30:00.000', '2026-12-15 12:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-15 12:20:00.000', 50, NULL, '2026-12-26 02:53:50.597', '2026-12-26 02:53:50.597'),
  (20, 1, NULL, 1, 1, 3, 'LEARNING', 'L''Hôpital''s rule', '2026-12-15 12:30:00.000', '2026-12-15 13:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-15 13:20:00.000', 45, NULL, '2026-12-26 02:53:50.605', '2026-12-26 02:53:50.605'),
  (21, 1, NULL, 2, 4, 11, 'REVISION', 'Revise: Projectile motion', '2026-12-15 13:30:00.000', '2026-12-15 14:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-15 14:20:00.000', 40, NULL, '2026-12-26 02:53:50.613', '2026-12-26 02:53:50.613'),
  (22, 1, NULL, 2, 5, 12, 'LEARNING', 'Newton''s laws', '2026-12-16 11:30:00.000', '2026-12-16 12:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-16 12:20:00.000', 50, NULL, '2026-12-26 02:53:50.620', '2026-12-26 02:53:50.620'),
  (23, 1, NULL, 1, 2, 5, 'LEARNING', 'Chain rule', '2026-12-17 11:30:00.000', '2026-12-17 12:20:00.000', 50, 'MISSED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:50.629', '2026-12-26 02:53:50.629'),
  (24, 1, NULL, 2, 5, 12, 'LEARNING', 'Newton''s laws', '2026-12-17 12:30:00.000', '2026-12-17 13:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-17 13:20:00.000', 45, NULL, '2026-12-26 02:53:50.633', '2026-12-26 02:53:50.633'),
  (25, 1, NULL, 3, 7, 18, 'REVISION', 'Revise: Linked lists', '2026-12-17 13:30:00.000', '2026-12-17 14:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-17 14:20:00.000', 40, NULL, '2026-12-26 02:53:50.641', '2026-12-26 02:53:50.641'),
  (26, 1, NULL, 3, 8, 21, 'LEARNING', 'Sorting', '2026-12-18 11:30:00.000', '2026-12-18 12:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-18 12:20:00.000', 50, NULL, '2026-12-26 02:53:50.649', '2026-12-26 02:53:50.649'),
  (27, 1, NULL, 1, 2, 5, 'LEARNING', 'Chain rule', '2026-12-18 12:30:00.000', '2026-12-18 13:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-18 13:20:00.000', 45, NULL, '2026-12-26 02:53:50.656', '2026-12-26 02:53:50.656'),
  (28, 1, NULL, 2, 5, 13, 'LEARNING', 'Friction', '2026-12-19 11:30:00.000', '2026-12-19 12:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-19 12:20:00.000', 50, NULL, '2026-12-26 02:53:50.665', '2026-12-26 02:53:50.665'),
  (29, 1, NULL, 3, 8, 21, 'LEARNING', 'Sorting', '2026-12-19 12:30:00.000', '2026-12-19 13:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-19 13:20:00.000', 45, NULL, '2026-12-26 02:53:50.672', '2026-12-26 02:53:50.672'),
  (30, 1, NULL, 1, 2, 5, 'REVISION', 'Revise: Chain rule', '2026-12-19 13:30:00.000', '2026-12-19 14:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-19 14:20:00.000', 40, NULL, '2026-12-26 02:53:50.680', '2026-12-26 02:53:50.680'),
  (31, 1, NULL, 3, 7, 17, 'LEARNING', 'Arrays & strings', '2026-12-21 11:30:00.000', '2026-12-21 12:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-21 12:20:00.000', 50, NULL, '2026-12-26 02:53:50.687', '2026-12-26 02:53:50.687'),
  (32, 1, NULL, 2, 4, 10, 'LEARNING', 'Motion in a straight line', '2026-12-22 11:30:00.000', '2026-12-22 12:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-22 12:20:00.000', 50, NULL, '2026-12-26 02:53:50.696', '2026-12-26 02:53:50.696'),
  (33, 1, NULL, 3, 7, 17, 'LEARNING', 'Arrays & strings', '2026-12-22 12:30:00.000', '2026-12-22 13:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-22 13:20:00.000', 45, NULL, '2026-12-26 02:53:50.703', '2026-12-26 02:53:50.703'),
  (34, 1, NULL, 1, 2, 4, 'LEARNING', 'Derivative rules', '2026-12-23 11:30:00.000', '2026-12-23 12:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-23 12:20:00.000', 50, NULL, '2026-12-26 02:53:50.712', '2026-12-26 02:53:50.712'),
  (35, 1, NULL, 2, 4, 10, 'LEARNING', 'Motion in a straight line', '2026-12-23 12:30:00.000', '2026-12-23 13:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-23 13:20:00.000', 45, NULL, '2026-12-26 02:53:50.719', '2026-12-26 02:53:50.719'),
  (36, 1, NULL, 3, 7, 17, 'REVISION', 'Revise: Arrays & strings', '2026-12-23 13:30:00.000', '2026-12-23 14:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-23 14:20:00.000', 40, NULL, '2026-12-26 02:53:50.727', '2026-12-26 02:53:50.727'),
  (37, 1, NULL, 3, 7, 19, 'LEARNING', 'Stacks & queues', '2026-12-24 11:30:00.000', '2026-12-24 12:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-24 12:20:00.000', 50, NULL, '2026-12-26 02:53:50.735', '2026-12-26 02:53:50.735'),
  (38, 1, NULL, 1, 2, 4, 'LEARNING', 'Derivative rules', '2026-12-24 12:30:00.000', '2026-12-24 13:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-24 13:20:00.000', 45, NULL, '2026-12-26 02:53:50.742', '2026-12-26 02:53:50.742'),
  (39, 1, NULL, 2, 4, 11, 'LEARNING', 'Projectile motion', '2026-12-25 11:30:00.000', '2026-12-25 12:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-25 12:20:00.000', 50, NULL, '2026-12-26 02:53:50.750', '2026-12-26 02:53:50.750'),
  (40, 1, NULL, 3, 7, 19, 'LEARNING', 'Stacks & queues', '2026-12-25 12:30:00.000', '2026-12-25 13:20:00.000', 50, 'COMPLETED', NULL, NULL, NULL, '2026-12-25 13:20:00.000', 45, NULL, '2026-12-26 02:53:50.758', '2026-12-26 02:53:50.758'),
  (41, 1, NULL, 1, 2, 4, 'REVISION', 'Revise: Derivative rules', '2026-12-25 13:30:00.000', '2026-12-25 14:20:00.000', 50, 'MISSED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:50.766', '2026-12-26 02:53:50.766'),
  (42, 1, 1, 1, 2, 6, 'LEARNING', 'Implicit differentiation (part 1/3)', '2026-12-26 11:30:00.000', '2026-12-26 12:20:00.000', 50, 'SCHEDULED', NULL, 2.06, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (43, 1, 1, NULL, NULL, NULL, 'BREAK', 'Break', '2026-12-26 12:20:00.000', '2026-12-26 12:30:00.000', 10, 'SCHEDULED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (44, 1, 1, 1, 2, 6, 'LEARNING', 'Implicit differentiation (part 2/3)', '2026-12-26 12:30:00.000', '2026-12-26 13:20:00.000', 50, 'SCHEDULED', NULL, 2.06, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (45, 1, 1, NULL, NULL, NULL, 'BREAK', 'Break', '2026-12-26 13:20:00.000', '2026-12-26 13:30:00.000', 10, 'SCHEDULED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (46, 1, 1, 3, 7, 19, 'LEARNING', 'Stacks & queues (part 1/2)', '2026-12-26 13:30:00.000', '2026-12-26 14:09:00.000', 39, 'SCHEDULED', NULL, 2, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (47, 1, 1, NULL, NULL, NULL, 'BREAK', 'Break', '2026-12-26 14:09:00.000', '2026-12-26 14:19:00.000', 10, 'SCHEDULED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (48, 1, 1, 3, 7, 19, 'LEARNING', 'Stacks & queues (part 2/2)', '2026-12-26 14:30:00.000', '2026-12-26 14:45:00.000', 15, 'SCHEDULED', NULL, 2, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (49, 1, 1, 3, 7, 19, 'REVISION', 'Revise: Stacks & queues', '2026-12-28 11:30:00.000', '2026-12-28 11:45:00.000', 15, 'SCHEDULED', NULL, 2, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (50, 1, 1, 3, 7, 20, 'LEARNING', 'Trees (part 1/4)', '2026-12-28 12:30:00.000', '2026-12-28 13:20:00.000', 50, 'SCHEDULED', NULL, 2.17, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (51, 1, 1, NULL, NULL, NULL, 'BREAK', 'Break', '2026-12-28 13:20:00.000', '2026-12-28 13:30:00.000', 10, 'SCHEDULED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (52, 1, 1, 1, 2, 6, 'LEARNING', 'Implicit differentiation (part 3/3)', '2026-12-28 13:30:00.000', '2026-12-28 14:20:00.000', 50, 'SCHEDULED', NULL, 2.06, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (53, 1, 1, NULL, NULL, NULL, 'BREAK', 'Break', '2026-12-28 14:20:00.000', '2026-12-28 14:30:00.000', 10, 'SCHEDULED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (54, 1, 1, 3, 7, 20, 'LEARNING', 'Trees (part 2/4)', '2026-12-28 14:30:00.000', '2026-12-28 15:00:00.000', 30, 'SCHEDULED', NULL, 2.17, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (55, 1, 1, 1, 2, 6, 'REVISION', 'Revise: Implicit differentiation', '2026-12-29 11:30:00.000', '2026-12-29 12:00:00.000', 30, 'SCHEDULED', NULL, 2.06, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (56, 1, 1, 3, 7, 20, 'LEARNING', 'Trees (part 3/4)', '2026-12-29 12:30:00.000', '2026-12-29 12:48:00.000', 18, 'SCHEDULED', NULL, 2.17, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (57, 1, 1, 3, 7, 20, 'LEARNING', 'Trees (part 4/4)', '2026-12-29 13:30:00.000', '2026-12-29 13:45:00.000', 15, 'SCHEDULED', NULL, 2.17, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (58, 1, 1, 1, 1, 3, 'LEARNING', 'L''Hôpital''s rule (part 1/3)', '2026-12-29 14:30:00.000', '2026-12-29 15:00:00.000', 30, 'SCHEDULED', NULL, 1.78, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (59, 1, 1, 3, 7, NULL, 'PRACTICE', 'Practice test · Data Structures', '2026-12-30 11:30:00.000', '2026-12-30 12:00:00.000', 30, 'SCHEDULED', NULL, 2.17, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (60, 1, 1, 3, 7, NULL, 'REVISION', 'Revise: Stacks & queues, Trees', '2026-12-30 12:30:00.000', '2026-12-30 13:08:00.000', 38, 'SCHEDULED', NULL, 2, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (61, 1, 1, NULL, NULL, NULL, 'BREAK', 'Break', '2026-12-30 13:08:00.000', '2026-12-30 13:18:00.000', 10, 'SCHEDULED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (62, 1, 1, 1, 1, 3, 'LEARNING', 'L''Hôpital''s rule (part 2/3)', '2026-12-30 13:30:00.000', '2026-12-30 13:45:00.000', 15, 'SCHEDULED', NULL, 1.78, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (63, 1, 1, 1, 1, 3, 'LEARNING', 'L''Hôpital''s rule (part 3/3)', '2026-12-30 14:30:00.000', '2026-12-30 14:45:00.000', 15, 'SCHEDULED', NULL, 1.78, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (64, 1, 1, 1, 2, 5, 'LEARNING', 'Chain rule (part 1/2)', '2026-12-31 11:30:00.000', '2026-12-31 12:15:00.000', 45, 'SCHEDULED', NULL, 1.87, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (65, 1, 1, NULL, NULL, NULL, 'BREAK', 'Break', '2026-12-31 12:15:00.000', '2026-12-31 12:25:00.000', 10, 'SCHEDULED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (66, 1, 1, 1, 2, 5, 'LEARNING', 'Chain rule (part 2/2)', '2026-12-31 12:30:00.000', '2026-12-31 12:45:00.000', 15, 'SCHEDULED', NULL, 1.87, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (67, 1, 1, 3, 8, 23, 'LEARNING', 'Recursion (part 1/3)', '2026-12-31 13:30:00.000', '2026-12-31 14:20:00.000', 50, 'SCHEDULED', NULL, 2.17, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (68, 1, 1, NULL, NULL, NULL, 'BREAK', 'Break', '2026-12-31 14:20:00.000', '2026-12-31 14:30:00.000', 10, 'SCHEDULED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (69, 1, 1, 1, 3, 9, 'LEARNING', 'Integration by parts (part 1/6)', '2026-12-31 14:30:00.000', '2026-12-31 15:00:00.000', 30, 'SCHEDULED', NULL, 2.06, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (70, 1, 1, 1, 1, 3, 'REVISION', 'Revise: L''Hôpital''s rule', '2027-01-01 11:30:00.000', '2027-01-01 11:45:00.000', 15, 'SCHEDULED', NULL, 1.78, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (71, 1, 1, 1, 1, NULL, 'PRACTICE', 'Practice test · Limits & Continuity', '2027-01-01 12:30:00.000', '2027-01-01 13:00:00.000', 30, 'SCHEDULED', NULL, 1.78, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (72, 1, 1, 3, 8, 23, 'LEARNING', 'Recursion (part 2/3)', '2027-01-01 13:30:00.000', '2027-01-01 14:20:00.000', 50, 'SCHEDULED', NULL, 2.17, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (73, 1, 1, NULL, NULL, NULL, 'BREAK', 'Break', '2027-01-01 14:20:00.000', '2027-01-01 14:30:00.000', 10, 'SCHEDULED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (74, 1, 1, 1, 3, 9, 'LEARNING', 'Integration by parts (part 2/6)', '2027-01-01 14:30:00.000', '2027-01-01 14:50:00.000', 20, 'SCHEDULED', NULL, 2.06, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (75, 1, 1, 1, 2, NULL, 'REVISION', 'Revise: Implicit differentiation, Chain rule', '2027-01-02 11:30:00.000', '2027-01-02 12:00:00.000', 30, 'SCHEDULED', NULL, 2.06, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (76, 1, 1, 1, 2, NULL, 'PRACTICE', 'Practice test · Differentiation', '2027-01-02 12:30:00.000', '2027-01-02 13:00:00.000', 30, 'SCHEDULED', NULL, 1.87, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (77, 1, 1, 3, 7, 20, 'REVISION', 'Revise: Trees', '2027-01-02 13:30:00.000', '2027-01-02 13:45:00.000', 15, 'SCHEDULED', NULL, 2.17, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (78, 1, 1, 1, 3, 9, 'LEARNING', 'Integration by parts (part 3/6)', '2027-01-02 14:30:00.000', '2027-01-02 15:00:00.000', 30, 'SCHEDULED', NULL, 2.06, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (79, 1, 1, 1, 3, 9, 'LEARNING', 'Integration by parts (part 4/6)', '2027-01-04 11:30:00.000', '2027-01-04 11:50:00.000', 20, 'SCHEDULED', NULL, 2.06, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (80, 1, 1, 1, 3, 9, 'LEARNING', 'Integration by parts (part 5/6)', '2027-01-04 12:30:00.000', '2027-01-04 13:20:00.000', 50, 'SCHEDULED', NULL, 2.06, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (81, 1, 1, NULL, NULL, NULL, 'BREAK', 'Break', '2027-01-04 13:20:00.000', '2027-01-04 13:30:00.000', 10, 'SCHEDULED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (82, 1, 1, 3, 8, 23, 'LEARNING', 'Recursion (part 3/3)', '2027-01-04 13:30:00.000', '2027-01-04 14:20:00.000', 50, 'SCHEDULED', NULL, 2.17, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (83, 1, 1, NULL, NULL, NULL, 'BREAK', 'Break', '2027-01-04 14:20:00.000', '2027-01-04 14:30:00.000', 10, 'SCHEDULED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (84, 1, 1, 1, NULL, NULL, 'PRACTICE', 'Mock test · Mathematics Midterm', '2027-01-04 14:30:00.000', '2027-01-04 15:00:00.000', 30, 'SCHEDULED', NULL, 2, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (85, 1, 1, 1, 3, 9, 'LEARNING', 'Integration by parts (part 6/6)', '2027-01-05 11:30:00.000', '2027-01-05 12:20:00.000', 50, 'SCHEDULED', NULL, 2.06, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (86, 1, 1, NULL, NULL, NULL, 'BREAK', 'Break', '2027-01-05 12:20:00.000', '2027-01-05 12:30:00.000', 10, 'SCHEDULED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (87, 1, 1, 1, 3, 7, 'LEARNING', 'Indefinite integrals (part 1/3)', '2027-01-05 12:30:00.000', '2027-01-05 13:20:00.000', 50, 'SCHEDULED', NULL, 1.72, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (88, 1, 1, NULL, NULL, NULL, 'BREAK', 'Break', '2027-01-05 13:20:00.000', '2027-01-05 13:30:00.000', 10, 'SCHEDULED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (89, 1, 1, 3, 8, 23, 'REVISION', 'Revise: Recursion', '2027-01-05 13:30:00.000', '2027-01-05 14:00:00.000', 30, 'SCHEDULED', NULL, 2.17, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (90, 1, 1, 1, NULL, NULL, 'REVISION', 'Revision · Mathematics Midterm', '2027-01-05 14:30:00.000', '2027-01-05 15:00:00.000', 30, 'SCHEDULED', NULL, 2, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (91, 1, 1, 1, 3, 7, 'LEARNING', 'Indefinite integrals (part 2/3)', '2027-01-06 11:30:00.000', '2027-01-06 12:20:00.000', 50, 'SCHEDULED', NULL, 1.72, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (92, 1, 1, NULL, NULL, NULL, 'BREAK', 'Break', '2027-01-06 12:20:00.000', '2027-01-06 12:30:00.000', 10, 'SCHEDULED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (93, 1, 1, 1, 3, 7, 'LEARNING', 'Indefinite integrals (part 3/3)', '2027-01-06 12:30:00.000', '2027-01-06 13:15:00.000', 45, 'SCHEDULED', NULL, 1.72, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (94, 1, 1, NULL, NULL, NULL, 'BREAK', 'Break', '2027-01-06 13:15:00.000', '2027-01-06 13:25:00.000', 10, 'SCHEDULED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (95, 1, 1, 1, NULL, NULL, 'REVISION', 'Final revision · Mathematics Midterm', '2027-01-06 13:30:00.000', '2027-01-06 14:20:00.000', 50, 'SCHEDULED', NULL, 2, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (96, 1, 1, NULL, NULL, NULL, 'BREAK', 'Break', '2027-01-06 14:20:00.000', '2027-01-06 14:30:00.000', 10, 'SCHEDULED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (97, 1, 1, 1, NULL, NULL, 'REVISION', 'Final revision · Mathematics Midterm', '2027-01-06 14:30:00.000', '2027-01-06 15:00:00.000', 30, 'SCHEDULED', NULL, 2, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (98, 1, 1, 1, 1, 3, 'REVISION', 'Revise: L''Hôpital''s rule', '2027-01-07 11:30:00.000', '2027-01-07 11:45:00.000', 15, 'SCHEDULED', NULL, 1.78, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (99, 1, 1, 1, 2, 5, 'REVISION', 'Revise: Chain rule', '2027-01-07 12:30:00.000', '2027-01-07 12:45:00.000', 15, 'SCHEDULED', NULL, 1.87, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (100, 1, 1, 2, 5, 14, 'LEARNING', 'Circular motion (part 1/3)', '2027-01-07 13:30:00.000', '2027-01-07 14:20:00.000', 50, 'SCHEDULED', NULL, 1.65, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371');
INSERT INTO `study_sessions` (`id`, `user_id`, `plan_id`, `subject_id`, `chapter_id`, `topic_id`, `type`, `title`, `start_time`, `end_time`, `duration_minutes`, `status`, `notes`, `priority_score`, `started_at`, `completed_at`, `actual_minutes`, `rescheduled_from_id`, `created_at`, `updated_at`) VALUES
  (101, 1, 1, NULL, NULL, NULL, 'BREAK', 'Break', '2027-01-07 14:20:00.000', '2027-01-07 14:30:00.000', 10, 'SCHEDULED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (102, 1, 1, 1, 3, 9, 'REVISION', 'Revise: Integration by parts', '2027-01-07 14:30:00.000', '2027-01-07 15:00:00.000', 30, 'SCHEDULED', NULL, 2.06, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (103, 1, 1, 3, 8, 23, 'REVISION', 'Revise: Recursion', '2027-01-08 11:30:00.000', '2027-01-08 11:45:00.000', 15, 'SCHEDULED', NULL, 2.17, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (104, 1, 1, 2, 5, 14, 'LEARNING', 'Circular motion (part 2/3)', '2027-01-08 12:30:00.000', '2027-01-08 13:20:00.000', 50, 'SCHEDULED', NULL, 1.65, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (105, 1, 1, NULL, NULL, NULL, 'BREAK', 'Break', '2027-01-08 13:20:00.000', '2027-01-08 13:30:00.000', 10, 'SCHEDULED', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (106, 1, 1, 2, 5, 14, 'LEARNING', 'Circular motion (part 3/3)', '2027-01-08 13:30:00.000', '2027-01-08 13:55:00.000', 25, 'SCHEDULED', NULL, 1.65, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371'),
  (107, 1, 1, 3, 8, 22, 'LEARNING', 'Binary search', '2027-01-08 14:30:00.000', '2027-01-08 15:00:00.000', 30, 'SCHEDULED', NULL, 1.48, NULL, NULL, NULL, NULL, '2026-12-26 02:53:51.371', '2026-12-26 02:53:51.371');

-- study_logs: 50 rows
INSERT INTO `study_logs` (`id`, `user_id`, `session_id`, `subject_id`, `topic_id`, `source`, `minutes`, `logged_at`, `notes`, `created_at`) VALUES
  (1, 1, 1, 1, 2, 'SESSION', 50, '2026-12-05 12:20:00.000', NULL, '2026-12-26 02:53:50.471'),
  (2, 1, 2, 2, 12, 'SESSION', 45, '2026-12-05 13:20:00.000', NULL, '2026-12-26 02:53:50.480'),
  (3, 1, 3, 3, 21, 'SESSION', 40, '2026-12-05 14:20:00.000', NULL, '2026-12-26 02:53:50.487'),
  (4, 1, 4, 2, 13, 'SESSION', 50, '2026-12-07 12:20:00.000', NULL, '2026-12-26 02:53:50.496'),
  (5, 1, 5, 3, 17, 'SESSION', 45, '2026-12-07 13:20:00.000', NULL, '2026-12-26 02:53:50.503'),
  (6, 1, 8, 2, 13, 'SESSION', 45, '2026-12-08 13:20:00.000', NULL, '2026-12-26 02:53:50.519'),
  (7, 1, 9, 3, 19, 'SESSION', 50, '2026-12-09 12:20:00.000', NULL, '2026-12-26 02:53:50.526'),
  (8, 1, 10, 1, 4, 'SESSION', 45, '2026-12-09 13:20:00.000', NULL, '2026-12-26 02:53:50.534'),
  (9, 1, 11, 2, 13, 'SESSION', 40, '2026-12-09 14:20:00.000', NULL, '2026-12-26 02:53:50.542'),
  (10, 1, 12, 2, 10, 'SESSION', 50, '2026-12-10 12:20:00.000', NULL, '2026-12-26 02:53:50.550'),
  (11, 1, 13, 3, 19, 'SESSION', 45, '2026-12-10 13:20:00.000', NULL, '2026-12-26 02:53:50.558'),
  (12, 1, 14, 1, 1, 'SESSION', 50, '2026-12-11 12:20:00.000', NULL, '2026-12-26 02:53:50.566'),
  (13, 1, 15, 3, 22, 'SESSION', 50, '2026-12-12 12:20:00.000', NULL, '2026-12-26 02:53:50.573'),
  (14, 1, 17, 1, 3, 'SESSION', 50, '2026-12-14 12:20:00.000', NULL, '2026-12-26 02:53:50.585'),
  (15, 1, 18, 2, 11, 'SESSION', 45, '2026-12-14 13:20:00.000', NULL, '2026-12-26 02:53:50.593'),
  (16, 1, 19, 3, 18, 'SESSION', 50, '2026-12-15 12:20:00.000', NULL, '2026-12-26 02:53:50.601'),
  (17, 1, 20, 1, 3, 'SESSION', 45, '2026-12-15 13:20:00.000', NULL, '2026-12-26 02:53:50.609'),
  (18, 1, 21, 2, 11, 'SESSION', 40, '2026-12-15 14:20:00.000', NULL, '2026-12-26 02:53:50.616'),
  (19, 1, 22, 2, 12, 'SESSION', 50, '2026-12-16 12:20:00.000', NULL, '2026-12-26 02:53:50.625'),
  (20, 1, 24, 2, 12, 'SESSION', 45, '2026-12-17 13:20:00.000', NULL, '2026-12-26 02:53:50.637'),
  (21, 1, 25, 3, 18, 'SESSION', 40, '2026-12-17 14:20:00.000', NULL, '2026-12-26 02:53:50.645'),
  (22, 1, 26, 3, 21, 'SESSION', 50, '2026-12-18 12:20:00.000', NULL, '2026-12-26 02:53:50.652'),
  (23, 1, 27, 1, 5, 'SESSION', 45, '2026-12-18 13:20:00.000', NULL, '2026-12-26 02:53:50.661'),
  (24, 1, 28, 2, 13, 'SESSION', 50, '2026-12-19 12:20:00.000', NULL, '2026-12-26 02:53:50.668'),
  (25, 1, 29, 3, 21, 'SESSION', 45, '2026-12-19 13:20:00.000', NULL, '2026-12-26 02:53:50.676'),
  (26, 1, 30, 1, 5, 'SESSION', 40, '2026-12-19 14:20:00.000', NULL, '2026-12-26 02:53:50.684'),
  (27, 1, 31, 3, 17, 'SESSION', 50, '2026-12-21 12:20:00.000', NULL, '2026-12-26 02:53:50.692'),
  (28, 1, 32, 2, 10, 'SESSION', 50, '2026-12-22 12:20:00.000', NULL, '2026-12-26 02:53:50.700'),
  (29, 1, 33, 3, 17, 'SESSION', 45, '2026-12-22 13:20:00.000', NULL, '2026-12-26 02:53:50.708'),
  (30, 1, 34, 1, 4, 'SESSION', 50, '2026-12-23 12:20:00.000', NULL, '2026-12-26 02:53:50.716'),
  (31, 1, 35, 2, 10, 'SESSION', 45, '2026-12-23 13:20:00.000', NULL, '2026-12-26 02:53:50.724'),
  (32, 1, 36, 3, 17, 'SESSION', 40, '2026-12-23 14:20:00.000', NULL, '2026-12-26 02:53:50.731'),
  (33, 1, 37, 3, 19, 'SESSION', 50, '2026-12-24 12:20:00.000', NULL, '2026-12-26 02:53:50.738'),
  (34, 1, 38, 1, 4, 'SESSION', 45, '2026-12-24 13:20:00.000', NULL, '2026-12-26 02:53:50.746'),
  (35, 1, 39, 2, 11, 'SESSION', 50, '2026-12-25 12:20:00.000', NULL, '2026-12-26 02:53:50.754'),
  (36, 1, 40, 3, 19, 'SESSION', 45, '2026-12-25 13:20:00.000', NULL, '2026-12-26 02:53:50.762'),
  (37, 1, NULL, 1, NULL, 'FOCUS', 25, '2026-12-19 14:30:00.000', NULL, '2026-12-26 02:53:50.776'),
  (38, 1, NULL, 1, NULL, 'FOCUS', 25, '2026-12-19 15:00:00.000', NULL, '2026-12-26 02:53:50.784'),
  (39, 1, NULL, 1, NULL, 'FOCUS', 25, '2026-12-20 14:30:00.000', NULL, '2026-12-26 02:53:50.792'),
  (40, 1, NULL, 1, NULL, 'FOCUS', 25, '2026-12-20 15:00:00.000', NULL, '2026-12-26 02:53:50.799'),
  (41, 1, NULL, 1, NULL, 'FOCUS', 25, '2026-12-21 14:30:00.000', NULL, '2026-12-26 02:53:50.807'),
  (42, 1, NULL, 1, NULL, 'FOCUS', 25, '2026-12-21 15:00:00.000', NULL, '2026-12-26 02:53:50.815'),
  (43, 1, NULL, 1, NULL, 'FOCUS', 25, '2026-12-22 14:30:00.000', NULL, '2026-12-26 02:53:50.823'),
  (44, 1, NULL, 1, NULL, 'FOCUS', 25, '2026-12-22 15:00:00.000', NULL, '2026-12-26 02:53:50.830'),
  (45, 1, NULL, 1, NULL, 'FOCUS', 25, '2026-12-23 14:30:00.000', NULL, '2026-12-26 02:53:50.838'),
  (46, 1, NULL, 1, NULL, 'FOCUS', 12, '2026-12-23 15:00:00.000', NULL, '2026-12-26 02:53:50.846'),
  (47, 1, NULL, 1, NULL, 'FOCUS', 25, '2026-12-24 14:30:00.000', NULL, '2026-12-26 02:53:50.854'),
  (48, 1, NULL, 1, NULL, 'FOCUS', 25, '2026-12-24 15:00:00.000', NULL, '2026-12-26 02:53:50.862'),
  (49, 1, NULL, 1, NULL, 'FOCUS', 25, '2026-12-25 14:30:00.000', NULL, '2026-12-26 02:53:50.870'),
  (50, 1, NULL, 1, NULL, 'FOCUS', 25, '2026-12-25 15:00:00.000', NULL, '2026-12-26 02:53:50.878');

-- study_goals: 4 rows
INSERT INTO `study_goals` (`id`, `user_id`, `subject_id`, `exam_id`, `title`, `description`, `type`, `metric`, `target_value`, `current_value`, `unit`, `start_date`, `deadline`, `status`, `completed_at`, `created_at`, `updated_at`) VALUES
  (1, 1, NULL, NULL, 'Study 15 hours this week', NULL, 'WEEKLY', 'STUDY_HOURS', 15, 0, 'hours', '2026-12-20 18:30:00.000', '2026-12-27 18:29:59.999', 'ACTIVE', NULL, '2026-12-26 02:53:51.150', '2026-12-26 02:53:51.150'),
  (2, 1, NULL, NULL, 'Complete 6 topics this month', NULL, 'MONTHLY', 'TOPICS_COMPLETED', 6, 0, 'topics', '2026-11-30 18:30:00.000', '2026-12-31 18:29:59.999', 'ACTIVE', NULL, '2026-12-26 02:53:51.150', '2026-12-26 02:53:51.150'),
  (3, 1, 1, NULL, 'Average 80% on Maths quizzes', NULL, 'EXAM', 'QUIZ_SCORE', 80, 0, '%', '2026-12-12 12:30:00.000', '2027-01-07 12:30:00.000', 'ACTIVE', NULL, '2026-12-26 02:53:51.150', '2026-12-26 02:53:51.150'),
  (4, 1, NULL, NULL, 'Solve 50 practice problems', NULL, 'LEARNING', 'CUSTOM', 50, 18, 'problems', '2026-12-16 12:30:00.000', '2027-01-15 12:30:00.000', 'ACTIVE', NULL, '2026-12-26 02:53:51.150', '2026-12-26 02:53:51.150');

-- documents: 1 row
INSERT INTO `documents` (`id`, `user_id`, `subject_id`, `original_name`, `stored_name`, `mime_type`, `size_bytes`, `status`, `extracted_text`, `char_count`, `page_count`, `error_message`, `generated_notes`, `created_at`, `updated_at`) VALUES
  (1, 1, 3, 'Searching-and-sorting-notes.txt', 'e0db13c3-d639-4c1e-8191-09fdce5b0a69.txt', 'text/plain', 3123, 'READY', 'Searching and Sorting: Revision Notes\nUnit 2, Algorithms. B.Sc. Computer Science\n\n1. Linear search\nLinear search checks each element in turn until it finds the target or reaches the end of the list. It works on unsorted data and needs no extra memory. Its worst-case time complexity is O(n), because the target may be the last element or missing entirely. Linear search is the sensible choice for small lists, or for data that changes too often to keep sorted.\n\n2. Binary search\nBinary search finds a target in a sorted array by repeatedly halving the search interval. Compare the target with the middle element: if they are equal the search ends; if the target is smaller, continue in the left half; otherwise continue in the right half. Because every comparison discards half of the remaining elements, the worst-case time complexity is O(log n). Searching one million sorted items takes at most about 20 comparisons.\n\nThe precondition matters: binary search only works when the array is sorted. On unsorted data the discarded half might contain the target, so the algorithm can report "not found" for an element that is present.\n\nCommon mistakes: computing the middle index as (low + high) / 2 can overflow in languages with fixed-size integers, so prefer low + (high - low) / 2. Off-by-one errors in the loop condition (low <= high versus low < high) are the most frequent bug in exam answers.\n\n3. Sorting algorithms\nBubble sort repeatedly swaps adjacent elements that are out of order. It is simple, but it runs in O(n^2) time in the average and worst case.\n\nInsertion sort builds a sorted prefix one element at a time. It is O(n^2) in the worst case but close to O(n) on nearly sorted input, which makes it useful for small or almost-ordered arrays.\n\nMerge sort divides the array into halves, sorts each half recursively and merges the two sorted halves. It always runs in O(n log n) time and is stable, meaning equal elements keep their original relative order. Its drawback is the O(n) extra memory needed for merging.\n\nQuick sort picks a pivot, partitions the array into elements smaller and larger than the pivot, and sorts the partitions recursively. Its average time is O(n log n), but a consistently bad pivot (for example, always choosing the first element of an already sorted array) degrades it to O(n^2). Quick sort is not stable in its usual in-place form.\n\n4. Choosing an algorithm\nStability matters when sorting records by one key after another, such as sorting students by marks and then by name. Memory matters on large data sets: in-place algorithms such as quick sort and heap sort avoid the extra array that merge sort needs. For searching, sort once and use binary search when the same data will be searched many times; for a one-off lookup, a single linear search is cheaper than sorting first.\n\nKey terms\nTime complexity: how the running time grows with the input size n.\nStable sort: a sort that preserves the relative order of equal elements.\nIn-place algorithm: an algorithm that needs only a small, constant amount of extra memory.\nPivot: the element quick sort uses to partition the array.', 3122, NULL, NULL, '{"SHORT_SUMMARY": {"content": "These notes compare searching and sorting algorithms by speed, memory and stability. **Linear search** checks every element (O(n)) and works on unsorted data. **Binary search** halves a *sorted* array at each step (O(log n)); on unsorted data it can miss elements that are present.\\n\\n**Bubble sort** and **insertion sort** are O(n²), although insertion sort is fast on nearly sorted input. **Merge sort** is always O(n log n) and stable but needs O(n) extra memory, while **quick sort** averages O(n log n) in place yet degrades to O(n²) with poor pivots.\\n\\n**Key takeaways**\\n- Binary search requires sorted data.\\n- Use `low + (high - low) / 2` to avoid overflow when finding the middle index.\\n- Merge sort is stable; the usual in-place quick sort is not.\\n- Insertion sort suits small or nearly sorted arrays.\\n- Sort once and binary-search when the same data is searched many times.", "coverage": 100, "createdAt": "2026-12-20T12:35:00.000Z", "truncated": false}, "KEY_DEFINITIONS": {"content": "| Term | Definition |\\n| --- | --- |\\n| Time complexity | How the running time grows with the input size *n*. |\\n| Stable sort | A sort that preserves the relative order of equal elements. |\\n| In-place algorithm | An algorithm that needs only a small, constant amount of extra memory. |\\n| Pivot | The element quick sort uses to partition the array. |\\n| Binary search | A search that halves the interval of a sorted array at each comparison, in O(log n) time. |", "coverage": 100, "createdAt": "2026-12-20T12:36:00.000Z", "truncated": false}}', '2026-12-20 12:30:00.000', '2026-12-20 12:35:00.000');

-- document_chunks: 4 rows
INSERT INTO `document_chunks` (`id`, `user_id`, `document_id`, `chunk_index`, `content`, `token_count`) VALUES
  (1, 1, 1, 0, 'Searching and Sorting: Revision Notes\n\nUnit 2, Algorithms. B.Sc. Computer Science\n\n1. Linear search\n\nLinear search checks each element in turn until it finds the target or reaches the end of the list. It works on unsorted data and needs no extra memory. Its worst-case time complexity is O(n), because the target may be the last element or missing entirely. Linear search is the sensible choice for small lists, or for data that changes too often to keep sorted.\n\n2. Binary search\n\nBinary search finds a target in a sorted array by repeatedly halving the search interval. Compare the target with the middle element: if they are equal the search ends; if the target is smaller, continue in the left half; otherwise continue in the right half. Because every comparison discards half of the remaining elements, the worst-case time complexity is O(log n). Searching one million sorted items takes at most about 20 comparisons.\n\nThe precondition matters: binary search only works when the array is sorted. On unsorted data the discarded half might contain the target, so the algorithm can report "not found" for an element that is present.', 189),
  (2, 1, 1, 1, 'dition matters: binary search only works when the array is sorted. On unsorted data the discarded half might contain the target, so the algorithm can report "not found" for an element that is present.\n\nCommon mistakes: computing the middle index as (low + high) / 2 can overflow in languages with fixed-size integers, so prefer low + (high - low) / 2. Off-by-one errors in the loop condition (low <= high versus low < high) are the most frequent bug in exam answers.\n\n3. Sorting algorithms\n\nBubble sort repeatedly swaps adjacent elements that are out of order. It is simple, but it runs in O(n^2) time in the average and worst case.\n\nInsertion sort builds a sorted prefix one element at a time. It is O(n^2) in the worst case but close to O(n) on nearly sorted input, which makes it useful for small or almost-ordered arrays.\n\nMerge sort divides the array into halves, sorts each half recursively and merges the two sorted halves. It always runs in O(n log n) time and is stable, meaning equal elements keep their original relative order. Its drawback is the O(n) extra memory needed for merging.', 193),
  (3, 1, 1, 2, 'and merges the two sorted halves. It always runs in O(n log n) time and is stable, meaning equal elements keep their original relative order. Its drawback is the O(n) extra memory needed for merging.\n\nQuick sort picks a pivot, partitions the array into elements smaller and larger than the pivot, and sorts the partitions recursively. Its average time is O(n log n), but a consistently bad pivot (for example, always choosing the first element of an already sorted array) degrades it to O(n^2). Quick sort is not stable in its usual in-place form.\n\n4. Choosing an algorithm\n\nStability matters when sorting records by one key after another, such as sorting students by marks and then by name. Memory matters on large data sets: in-place algorithms such as quick sort and heap sort avoid the extra array that merge sort needs. For searching, sort once and use binary search when the same data will be searched many times; for a one-off lookup, a single linear search is cheaper than sorting first.\n\nKey terms\n\nTime complexity: how the running time grows with the input size n.\n\nStable sort: a sort that preserves the relative order of equal elements.', 197),
  (4, 1, 1, 3, 'le linear search is cheaper than sorting first.\n\nKey terms\n\nTime complexity: how the running time grows with the input size n.\n\nStable sort: a sort that preserves the relative order of equal elements.\n\nIn-place algorithm: an algorithm that needs only a small, constant amount of extra memory.\n\nPivot: the element quick sort uses to partition the array.', 58);

-- quiz_sets: 2 rows
INSERT INTO `quiz_sets` (`id`, `user_id`, `subject_id`, `chapter_id`, `topic_id`, `document_id`, `title`, `difficulty`, `question_count`, `duration_minutes`, `question_types`, `created_at`, `updated_at`) VALUES
  (1, 1, 1, NULL, NULL, NULL, 'Limits & Derivatives Check', 'MEDIUM', 5, 10, '["MCQ", "TRUE_FALSE", "FILL_BLANK"]', '2026-12-16 12:30:00.000', '2026-12-26 02:53:50.883'),
  (2, 1, 3, NULL, NULL, NULL, 'Searching & Sorting', 'MEDIUM', 5, 10, '["MCQ", "TRUE_FALSE", "FILL_BLANK"]', '2026-12-16 12:30:00.000', '2026-12-26 02:53:50.950');

-- quiz_questions: 10 rows
INSERT INTO `quiz_questions` (`id`, `quiz_set_id`, `topic_id`, `type`, `question`, `options`, `correct_answer`, `acceptable_answers`, `explanation`, `difficulty`, `topic_label`, `order_index`) VALUES
  (1, 1, 1, 'MCQ', 'What is the limit of (sin x)/x as x → 0?', '["0", "1", "∞", "Does not exist"]', '1', NULL, 'A standard limit: sin x ≈ x for small x.', 'MEDIUM', 'Limits', 0),
  (2, 1, 4, 'MCQ', 'What is d/dx of x³?', '["3x²", "x²", "3x", "x³/3"]', '3x²', NULL, 'Power rule: d/dx xⁿ = n·xⁿ⁻¹.', 'MEDIUM', 'Derivative rules', 1),
  (3, 1, 5, 'TRUE_FALSE', 'The chain rule is used to differentiate composite functions.', '["True", "False"]', 'True', NULL, 'd/dx f(g(x)) = f′(g(x))·g′(x).', 'MEDIUM', 'Chain rule', 2),
  (4, 1, 4, 'FILL_BLANK', 'The derivative of eˣ is _____.', NULL, 'eˣ', NULL, 'eˣ is its own derivative.', 'MEDIUM', 'Derivative rules', 3),
  (5, 1, 5, 'MCQ', 'd/dx sin(2x) equals:', '["cos(2x)", "2cos(2x)", "−2cos(2x)", "2sin(x)"]', '2cos(2x)', NULL, 'Chain rule with inner function 2x.', 'MEDIUM', 'Chain rule', 4),
  (6, 2, 22, 'MCQ', 'What is the time complexity of binary search?', '["O(n)", "O(log n)", "O(n log n)", "O(1)"]', 'O(log n)', NULL, 'The search space halves each step.', 'MEDIUM', 'Binary search', 0),
  (7, 2, 22, 'TRUE_FALSE', 'Binary search works on unsorted arrays.', '["True", "False"]', 'False', NULL, 'The array must be sorted.', 'MEDIUM', 'Binary search', 1),
  (8, 2, 21, 'MCQ', 'Which sort has O(n log n) worst-case time?', '["Quick sort", "Merge sort", "Bubble sort", "Insertion sort"]', 'Merge sort', NULL, 'Merge sort always splits evenly.', 'MEDIUM', 'Sorting', 2),
  (9, 2, 19, 'FILL_BLANK', 'A stack follows the _____ principle.', NULL, 'LIFO', NULL, 'Last in, first out.', 'MEDIUM', 'Stacks & queues', 3),
  (10, 2, 19, 'MCQ', 'Which structure is used for BFS?', '["Stack", "Queue", "Heap", "Tree"]', 'Queue', NULL, 'BFS explores level by level using a FIFO queue.', 'MEDIUM', 'Stacks & queues', 4);

-- quiz_attempts: 3 rows
INSERT INTO `quiz_attempts` (`id`, `user_id`, `quiz_set_id`, `status`, `started_at`, `submitted_at`, `time_taken_seconds`, `total_questions`, `correct_count`, `score`, `percentage`, `topic_breakdown`, `ai_analysis`, `created_at`, `updated_at`) VALUES
  (1, 1, 1, 'SUBMITTED', '2026-12-17 13:30:00.000', '2026-12-17 13:37:00.000', 420, 5, 3, 3, 60, '[{"score": 1, "topic": "Limits", "total": 1, "correct": 1, "topicId": 1, "percentage": 100}, {"score": 1, "topic": "Derivative rules", "total": 2, "correct": 1, "topicId": 4, "percentage": 50}, {"score": 1, "topic": "Chain rule", "total": 2, "correct": 1, "topicId": 5, "percentage": 50}]', NULL, '2026-12-26 02:53:50.893', '2026-12-26 02:53:50.915'),
  (2, 1, 1, 'SUBMITTED', '2026-12-21 13:30:00.000', '2026-12-21 13:37:00.000', 420, 5, 4, 4, 80, '[{"score": 1, "topic": "Limits", "total": 1, "correct": 1, "topicId": 1, "percentage": 100}, {"score": 2, "topic": "Derivative rules", "total": 2, "correct": 2, "topicId": 4, "percentage": 100}, {"score": 1, "topic": "Chain rule", "total": 2, "correct": 1, "topicId": 5, "percentage": 50}]', NULL, '2026-12-26 02:53:50.921', '2026-12-26 02:53:50.944'),
  (3, 1, 2, 'SUBMITTED', '2026-12-17 13:30:00.000', '2026-12-17 13:37:00.000', 420, 5, 3, 3, 60, '[{"score": 2, "topic": "Binary search", "total": 2, "correct": 2, "topicId": 22, "percentage": 100}, {"score": 1, "topic": "Sorting", "total": 1, "correct": 1, "topicId": 21, "percentage": 100}, {"score": 0, "topic": "Stacks & queues", "total": 2, "correct": 0, "topicId": 19, "percentage": 0}]', NULL, '2026-12-26 02:53:50.958', '2026-12-26 02:53:50.983');

-- quiz_answers: 15 rows
INSERT INTO `quiz_answers` (`id`, `attempt_id`, `question_id`, `answer`, `is_correct`, `score`, `feedback`) VALUES
  (1, 1, 1, '1', 1, 1, NULL),
  (2, 1, 2, '3x²', 1, 1, NULL),
  (3, 1, 3, 'True', 1, 1, NULL),
  (4, 1, 4, 'not sure', 0, 0, NULL),
  (5, 1, 5, 'cos(2x)', 0, 0, NULL),
  (6, 2, 1, '1', 1, 1, NULL),
  (7, 2, 2, '3x²', 1, 1, NULL),
  (8, 2, 3, 'True', 1, 1, NULL),
  (9, 2, 4, 'eˣ', 1, 1, NULL),
  (10, 2, 5, 'cos(2x)', 0, 0, NULL),
  (11, 3, 6, 'O(log n)', 1, 1, NULL),
  (12, 3, 7, 'False', 1, 1, NULL),
  (13, 3, 8, 'Merge sort', 1, 1, NULL),
  (14, 3, 9, 'not sure', 0, 0, NULL),
  (15, 3, 10, 'Stack', 0, 0, NULL);

-- revision_cards: 8 rows
INSERT INTO `revision_cards` (`id`, `user_id`, `subject_id`, `topic_id`, `document_id`, `front`, `back`, `source`, `ease_factor`, `interval_days`, `repetitions`, `lapses`, `due_date`, `last_reviewed_at`, `created_at`, `updated_at`) VALUES
  (1, 1, 1, 1, NULL, 'lim (sin x)/x as x→0', '1', 'MANUAL', 1.96, 1, 1, 1, '2026-12-21 14:30:00.000', '2026-12-21 14:30:00.000', '2026-12-16 12:30:00.000', '2026-12-26 02:53:51.011'),
  (2, 1, 1, 5, NULL, 'State the chain rule', 'd/dx f(g(x)) = f′(g(x)) · g′(x)', 'MANUAL', 2.5, 6, 2, 0, '2026-12-25 14:30:00.000', '2026-12-25 14:30:00.000', '2026-12-16 12:30:00.000', '2026-12-26 02:53:51.032'),
  (3, 1, 1, 4, NULL, 'd/dx ln x', '1/x', 'MANUAL', 2.6, 3, 1, 0, '2026-12-21 14:30:00.000', '2026-12-21 14:30:00.000', '2026-12-16 12:30:00.000', '2026-12-26 02:53:51.047'),
  (4, 1, 2, 12, NULL, 'Newton''s second law', 'F = m·a (net force equals mass times acceleration)', 'MANUAL', 1.96, 1, 1, 1, '2026-12-21 14:30:00.000', '2026-12-21 14:30:00.000', '2026-12-16 12:30:00.000', '2026-12-26 02:53:51.069'),
  (5, 1, 2, 11, NULL, 'Range of a projectile on level ground', 'R = u² sin(2θ) / g', 'MANUAL', 2.5, 6, 2, 0, '2026-12-25 14:30:00.000', '2026-12-25 14:30:00.000', '2026-12-16 12:30:00.000', '2026-12-26 02:53:51.088'),
  (6, 1, 3, 22, NULL, 'Precondition for binary search', 'The array must be sorted', 'MANUAL', 2.6, 3, 1, 0, '2026-12-21 14:30:00.000', '2026-12-21 14:30:00.000', '2026-12-16 12:30:00.000', '2026-12-26 02:53:51.103'),
  (7, 1, 3, 18, NULL, 'Time to insert at the head of a singly linked list', 'O(1)', 'MANUAL', 1.96, 1, 1, 1, '2026-12-21 14:30:00.000', '2026-12-21 14:30:00.000', '2026-12-16 12:30:00.000', '2026-12-26 02:53:51.126'),
  (8, 1, 3, 21, NULL, 'Is merge sort stable?', 'Yes — equal elements keep their relative order', 'MANUAL', 2.5, 6, 2, 0, '2026-12-25 14:30:00.000', '2026-12-25 14:30:00.000', '2026-12-16 12:30:00.000', '2026-12-26 02:53:51.143');

-- revision_reviews: 17 rows
INSERT INTO `revision_reviews` (`id`, `user_id`, `card_id`, `rating`, `previous_interval`, `new_interval`, `ease_factor`, `reviewed_at`) VALUES
  (1, 1, 1, 'GOOD', 0, 1, 2.5, '2026-12-18 14:30:00.000'),
  (2, 1, 1, 'AGAIN', 1, 0, 1.96, '2026-12-19 14:30:00.000'),
  (3, 1, 1, 'GOOD', 0, 1, 1.96, '2026-12-20 14:30:00.000'),
  (4, 1, 2, 'GOOD', 0, 1, 2.5, '2026-12-18 14:30:00.000'),
  (5, 1, 2, 'GOOD', 1, 6, 2.5, '2026-12-19 14:30:00.000'),
  (6, 1, 3, 'EASY', 0, 3, 2.6, '2026-12-18 14:30:00.000'),
  (7, 1, 4, 'GOOD', 0, 1, 2.5, '2026-12-18 14:30:00.000'),
  (8, 1, 4, 'AGAIN', 1, 0, 1.96, '2026-12-19 14:30:00.000'),
  (9, 1, 4, 'GOOD', 0, 1, 1.96, '2026-12-20 14:30:00.000'),
  (10, 1, 5, 'GOOD', 0, 1, 2.5, '2026-12-18 14:30:00.000'),
  (11, 1, 5, 'GOOD', 1, 6, 2.5, '2026-12-19 14:30:00.000'),
  (12, 1, 6, 'EASY', 0, 3, 2.6, '2026-12-18 14:30:00.000'),
  (13, 1, 7, 'GOOD', 0, 1, 2.5, '2026-12-18 14:30:00.000'),
  (14, 1, 7, 'AGAIN', 1, 0, 1.96, '2026-12-19 14:30:00.000'),
  (15, 1, 7, 'GOOD', 0, 1, 1.96, '2026-12-20 14:30:00.000'),
  (16, 1, 8, 'GOOD', 0, 1, 2.5, '2026-12-18 14:30:00.000'),
  (17, 1, 8, 'GOOD', 1, 6, 2.5, '2026-12-19 14:30:00.000');

-- notifications: 4 rows
INSERT INTO `notifications` (`id`, `user_id`, `type`, `title`, `message`, `link`, `is_read`, `read_at`, `dedupe_key`, `email_sent`, `created_at`) VALUES
  (1, 1, 'UPCOMING_EXAM', 'Mathematics Midterm in 12 days', 'Check your revision sessions and exam readiness estimate.', '/analytics?tab=readiness', 0, NULL, 'seed:exam', 0, '2026-12-26 02:53:51.154'),
  (2, 1, 'MISSED_SESSION', 'You missed a study session', 'Open the planner to reschedule it into a free slot.', '/planner?tab=reschedule', 0, NULL, 'seed:missed', 0, '2026-12-26 02:53:51.154'),
  (3, 1, 'SYSTEM', 'Welcome to StudyMate AI', 'This is a demo account with sample data. Explore the planner, AI tutor and analytics.', NULL, 1, '2026-12-26 02:53:51.149', 'seed:welcome', 0, '2026-12-26 02:53:51.154'),
  (4, 1, 'TIMETABLE_UPDATE', 'New study plan activated', '"Two-week exam preparation plan" is now your active timetable.', '/planner', 0, NULL, NULL, 0, '2026-12-26 02:53:51.417');

-- ai_conversations: 2 rows
INSERT INTO `ai_conversations` (`id`, `user_id`, `kind`, `title`, `mode`, `difficulty`, `subject_id`, `topic_id`, `document_id`, `created_at`, `updated_at`) VALUES
  (1, 1, 'DOCUMENT', 'Chat · Searching-and-sorting-notes.txt', 'INTERMEDIATE', NULL, NULL, NULL, 1, '2026-12-25 13:10:00.000', '2026-12-25 13:10:20.000'),
  (2, 1, 'TUTOR', 'Explain the chain rule with an exam-style example', 'EXAM_PREP', 'MEDIUM', 1, 5, NULL, '2026-12-24 13:40:00.000', '2026-12-24 13:44:00.000');

-- ai_messages: 6 rows
INSERT INTO `ai_messages` (`id`, `conversation_id`, `role`, `content`, `sources`, `created_at`) VALUES
  (1, 1, 'USER', 'Why does binary search need a sorted array?', NULL, '2026-12-25 13:10:00.000'),
  (2, 1, 'ASSISTANT', 'Binary search decides which half to discard by comparing the target with the middle element: a smaller target must be in the left half. That reasoning only holds when the array is sorted [1]. On unsorted data the discarded half might still contain the target, so the search can report "not found" for an element that is actually there [1].\n\nIf your data is unsorted, sort it once when you will search it many times; for a single lookup, a linear search is cheaper than sorting first [2].', '[{"ref": 1, "preview": "dition matters: binary search only works when the array is sorted. On unsorted data the discarded half might contain the target, so the algorithm can report \\"not found\\" for an element that is present.\\n\\nCommon mistakes: computing the middle index as (low + high) / 2 can overflow in languages with fixed-size integers, so prefer low + (high - low) / 2. Off-by-one errors in the loop condition (low <= ", "chunkIndex": 1}, {"ref": 2, "preview": "and merges the two sorted halves. It always runs in O(n log n) time and is stable, meaning equal elements keep their original relative order. Its drawback is the O(n) extra memory needed for merging.\\n\\nQuick sort picks a pivot, partitions the array into elements smaller and larger than the pivot, and sorts the partitions recursively. Its average time is O(n log n), but a consistently bad pivot (for", "chunkIndex": 2}]', '2026-12-25 13:10:20.000'),
  (3, 2, 'USER', 'Explain the chain rule with an exam-style example', NULL, '2026-12-24 13:40:00.000'),
  (4, 2, 'ASSISTANT', '**The chain rule** differentiates a function inside another function:\n\n$$\\frac{d}{dx}\\,f(g(x)) = f''(g(x))\\cdot g''(x)$$\n\nDifferentiate the outer function while keeping the inside unchanged, then multiply by the derivative of the inside.\n\n**Exam-style example:** find $\\frac{dy}{dx}$ for $y = (3x^2 + 1)^5$.\n\n1. Outer function: $u^5$ with $u = 3x^2 + 1$, so $\\frac{dy}{du} = 5u^4$.\n2. Inner function: $\\frac{du}{dx} = 6x$.\n3. Multiply: $\\frac{dy}{dx} = 5(3x^2 + 1)^4 \\cdot 6x = 30x(3x^2 + 1)^4$.\n\n**Marks tip:** show all three steps. Examiners usually give separate marks for the outer derivative, the inner derivative and the simplified answer.', NULL, '2026-12-24 13:41:00.000'),
  (5, 2, 'USER', 'What mistake do students make most often with it?', NULL, '2026-12-24 13:43:00.000'),
  (6, 2, 'ASSISTANT', 'The most common mistake is **forgetting to multiply by the inner derivative**, for example writing $\\frac{d}{dx}\\sin(2x) = \\cos(2x)$ instead of $2\\cos(2x)$.\n\nTwo other frequent slips:\n\n- **Changing the inside while differentiating the outside:** the derivative of $(3x^2+1)^5$ keeps the bracket as $(3x^2+1)^4$; it is not $5(6x)^4$.\n- **Stopping one layer early** on nested functions such as $\\sin^2(3x)$, which needs the rule twice: $2\\sin(3x)\\cdot\\cos(3x)\\cdot 3 = 6\\sin(3x)\\cos(3x)$.\n\n**Quick check:** before moving on, ask yourself whether you multiplied by the derivative of every inner layer.', NULL, '2026-12-24 13:44:00.000');

-- ai_usage_logs: 5 rows
INSERT INTO `ai_usage_logs` (`id`, `user_id`, `feature`, `model`, `prompt_tokens`, `completion_tokens`, `total_tokens`, `latency_ms`, `success`, `error_message`, `created_at`) VALUES
  (1, 1, 'notes.short_summary', 'openai/gpt-oss-120b', 1210, 420, 1630, 1840, 1, NULL, '2026-12-20 12:35:00.000'),
  (2, 1, 'notes.key_definitions', 'openai/gpt-oss-120b', 1225, 260, 1485, 1320, 1, NULL, '2026-12-20 12:36:00.000'),
  (3, 1, 'chat.exam_prep', 'openai/gpt-oss-120b', 410, 520, 930, 2100, 1, NULL, '2026-12-24 13:41:00.000'),
  (4, 1, 'chat.exam_prep', 'openai/gpt-oss-120b', 980, 450, 1430, 1900, 1, NULL, '2026-12-24 13:44:00.000'),
  (5, 1, 'documents.ask', 'openai/gpt-oss-120b', 760, 190, 950, 1100, 1, NULL, '2026-12-25 13:10:20.000');

-- focus_sessions: 14 rows
INSERT INTO `focus_sessions` (`id`, `user_id`, `study_session_id`, `subject_id`, `type`, `label`, `planned_minutes`, `actual_minutes`, `status`, `started_at`, `ended_at`, `created_at`) VALUES
  (1, 1, NULL, 1, 'FOCUS', 'Problem practice', 25, 25, 'COMPLETED', '2026-12-19 14:30:00.000', '2026-12-19 14:55:00.000', '2026-12-26 02:53:50.771'),
  (2, 1, NULL, 1, 'FOCUS', 'Problem practice', 25, 25, 'COMPLETED', '2026-12-19 15:00:00.000', '2026-12-19 15:25:00.000', '2026-12-26 02:53:50.781'),
  (3, 1, NULL, 1, 'FOCUS', 'Problem practice', 25, 25, 'COMPLETED', '2026-12-20 14:30:00.000', '2026-12-20 14:55:00.000', '2026-12-26 02:53:50.788'),
  (4, 1, NULL, 1, 'FOCUS', 'Problem practice', 25, 25, 'COMPLETED', '2026-12-20 15:00:00.000', '2026-12-20 15:25:00.000', '2026-12-26 02:53:50.796'),
  (5, 1, NULL, 1, 'FOCUS', 'Problem practice', 25, 25, 'COMPLETED', '2026-12-21 14:30:00.000', '2026-12-21 14:55:00.000', '2026-12-26 02:53:50.803'),
  (6, 1, NULL, 1, 'FOCUS', 'Problem practice', 25, 25, 'COMPLETED', '2026-12-21 15:00:00.000', '2026-12-21 15:25:00.000', '2026-12-26 02:53:50.811'),
  (7, 1, NULL, 1, 'FOCUS', 'Problem practice', 25, 25, 'COMPLETED', '2026-12-22 14:30:00.000', '2026-12-22 14:55:00.000', '2026-12-26 02:53:50.819'),
  (8, 1, NULL, 1, 'FOCUS', 'Problem practice', 25, 25, 'COMPLETED', '2026-12-22 15:00:00.000', '2026-12-22 15:25:00.000', '2026-12-26 02:53:50.827'),
  (9, 1, NULL, 1, 'FOCUS', 'Problem practice', 25, 25, 'COMPLETED', '2026-12-23 14:30:00.000', '2026-12-23 14:55:00.000', '2026-12-26 02:53:50.834'),
  (10, 1, NULL, 1, 'FOCUS', 'Problem practice', 25, 12, 'CANCELLED', '2026-12-23 15:00:00.000', '2026-12-23 15:12:00.000', '2026-12-26 02:53:50.843'),
  (11, 1, NULL, 1, 'FOCUS', 'Problem practice', 25, 25, 'COMPLETED', '2026-12-24 14:30:00.000', '2026-12-24 14:55:00.000', '2026-12-26 02:53:50.850'),
  (12, 1, NULL, 1, 'FOCUS', 'Problem practice', 25, 25, 'COMPLETED', '2026-12-24 15:00:00.000', '2026-12-24 15:25:00.000', '2026-12-26 02:53:50.859'),
  (13, 1, NULL, 1, 'FOCUS', 'Problem practice', 25, 25, 'COMPLETED', '2026-12-25 14:30:00.000', '2026-12-25 14:55:00.000', '2026-12-26 02:53:50.866'),
  (14, 1, NULL, 1, 'FOCUS', 'Problem practice', 25, 25, 'COMPLETED', '2026-12-25 15:00:00.000', '2026-12-25 15:25:00.000', '2026-12-26 02:53:50.874');

-- _prisma_migrations: 1 row
INSERT INTO `_prisma_migrations` (`id`, `checksum`, `finished_at`, `migration_name`, `logs`, `rolled_back_at`, `started_at`, `applied_steps_count`) VALUES
  ('ed9fa262-1cee-4fe5-85e8-d908352a2f29', '70739edcbd18c3187ff0043f234a6e5ad4c220cca694db4e12bf53c1a8a40d45', '2026-12-26 02:53:48.786', '20261225160817_init', NULL, NULL, '2026-12-26 02:53:44.447', 1);

COMMIT;

-- -----------------------------------------------------------------------------
-- 3. Keep the sample data current (optional: delete this section to keep the original dates)
--    Moves every date forward by the whole days between 2026-12-26 and today in Asia/Kolkata.
--    Times of day are kept, so sessions stay inside the study window.
-- -----------------------------------------------------------------------------

SET @sample_date = '2026-12-26';
SET @today = DATE(UTC_TIMESTAMP() + INTERVAL 330 MINUTE);
SET @shift_days = GREATEST(DATEDIFF(@today, @sample_date), 0);

UPDATE `users` SET `reset_token_expires_at` = `reset_token_expires_at` + INTERVAL @shift_days DAY, `last_login_at` = `last_login_at` + INTERVAL @shift_days DAY, `created_at` = `created_at` + INTERVAL @shift_days DAY, `updated_at` = `updated_at` + INTERVAL @shift_days DAY;
UPDATE `user_preferences` SET `created_at` = `created_at` + INTERVAL @shift_days DAY, `updated_at` = `updated_at` + INTERVAL @shift_days DAY;
UPDATE `subjects` SET `target_date` = `target_date` + INTERVAL @shift_days DAY, `created_at` = `created_at` + INTERVAL @shift_days DAY, `updated_at` = `updated_at` + INTERVAL @shift_days DAY;
UPDATE `chapters` SET `completed_at` = `completed_at` + INTERVAL @shift_days DAY, `created_at` = `created_at` + INTERVAL @shift_days DAY, `updated_at` = `updated_at` + INTERVAL @shift_days DAY;
UPDATE `topics` SET `last_studied_at` = `last_studied_at` + INTERVAL @shift_days DAY, `completed_at` = `completed_at` + INTERVAL @shift_days DAY, `created_at` = `created_at` + INTERVAL @shift_days DAY, `updated_at` = `updated_at` + INTERVAL @shift_days DAY;
UPDATE `exams` SET `exam_date` = `exam_date` + INTERVAL @shift_days DAY, `created_at` = `created_at` + INTERVAL @shift_days DAY, `updated_at` = `updated_at` + INTERVAL @shift_days DAY;
UPDATE `study_plans` SET `start_date` = `start_date` + INTERVAL @shift_days DAY, `end_date` = `end_date` + INTERVAL @shift_days DAY, `approved_at` = `approved_at` + INTERVAL @shift_days DAY, `created_at` = `created_at` + INTERVAL @shift_days DAY, `updated_at` = `updated_at` + INTERVAL @shift_days DAY;
UPDATE `study_sessions` SET `start_time` = `start_time` + INTERVAL @shift_days DAY, `end_time` = `end_time` + INTERVAL @shift_days DAY, `started_at` = `started_at` + INTERVAL @shift_days DAY, `completed_at` = `completed_at` + INTERVAL @shift_days DAY, `created_at` = `created_at` + INTERVAL @shift_days DAY, `updated_at` = `updated_at` + INTERVAL @shift_days DAY;
UPDATE `study_logs` SET `logged_at` = `logged_at` + INTERVAL @shift_days DAY, `created_at` = `created_at` + INTERVAL @shift_days DAY;
UPDATE `study_goals` SET `start_date` = `start_date` + INTERVAL @shift_days DAY, `deadline` = `deadline` + INTERVAL @shift_days DAY, `completed_at` = `completed_at` + INTERVAL @shift_days DAY, `created_at` = `created_at` + INTERVAL @shift_days DAY, `updated_at` = `updated_at` + INTERVAL @shift_days DAY;
UPDATE `documents` SET `created_at` = `created_at` + INTERVAL @shift_days DAY, `updated_at` = `updated_at` + INTERVAL @shift_days DAY;
UPDATE `quiz_sets` SET `created_at` = `created_at` + INTERVAL @shift_days DAY, `updated_at` = `updated_at` + INTERVAL @shift_days DAY;
UPDATE `quiz_attempts` SET `started_at` = `started_at` + INTERVAL @shift_days DAY, `submitted_at` = `submitted_at` + INTERVAL @shift_days DAY, `created_at` = `created_at` + INTERVAL @shift_days DAY, `updated_at` = `updated_at` + INTERVAL @shift_days DAY;
UPDATE `revision_cards` SET `due_date` = `due_date` + INTERVAL @shift_days DAY, `last_reviewed_at` = `last_reviewed_at` + INTERVAL @shift_days DAY, `created_at` = `created_at` + INTERVAL @shift_days DAY, `updated_at` = `updated_at` + INTERVAL @shift_days DAY;
UPDATE `revision_reviews` SET `reviewed_at` = `reviewed_at` + INTERVAL @shift_days DAY;
UPDATE `notifications` SET `read_at` = `read_at` + INTERVAL @shift_days DAY, `created_at` = `created_at` + INTERVAL @shift_days DAY;
UPDATE `ai_conversations` SET `created_at` = `created_at` + INTERVAL @shift_days DAY, `updated_at` = `updated_at` + INTERVAL @shift_days DAY;
UPDATE `ai_messages` SET `created_at` = `created_at` + INTERVAL @shift_days DAY;
UPDATE `ai_usage_logs` SET `created_at` = `created_at` + INTERVAL @shift_days DAY;
UPDATE `focus_sessions` SET `started_at` = `started_at` + INTERVAL @shift_days DAY, `ended_at` = `ended_at` + INTERVAL @shift_days DAY, `created_at` = `created_at` + INTERVAL @shift_days DAY;
UPDATE `study_plans` SET `settings` = JSON_SET(`settings`, '$."endDate"', DATE_FORMAT(CAST(JSON_UNQUOTE(JSON_EXTRACT(`settings`, '$."endDate"')) AS DATE) + INTERVAL @shift_days DAY, '%Y-%m-%d')) WHERE JSON_CONTAINS_PATH(`settings`, 'one', '$."endDate"');
UPDATE `study_plans` SET `settings` = JSON_SET(`settings`, '$."startDate"', DATE_FORMAT(CAST(JSON_UNQUOTE(JSON_EXTRACT(`settings`, '$."startDate"')) AS DATE) + INTERVAL @shift_days DAY, '%Y-%m-%d')) WHERE JSON_CONTAINS_PATH(`settings`, 'one', '$."startDate"');
UPDATE `documents` SET `generated_notes` = JSON_SET(`generated_notes`, '$."SHORT_SUMMARY".createdAt', CONCAT(LEFT(DATE_FORMAT(CAST(REPLACE(REPLACE(JSON_UNQUOTE(JSON_EXTRACT(`generated_notes`, '$."SHORT_SUMMARY".createdAt')), 'T', ' '), 'Z', '') AS DATETIME(3)) + INTERVAL @shift_days DAY, '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')) WHERE JSON_CONTAINS_PATH(`generated_notes`, 'one', '$."SHORT_SUMMARY".createdAt');
UPDATE `documents` SET `generated_notes` = JSON_SET(`generated_notes`, '$."KEY_DEFINITIONS".createdAt', CONCAT(LEFT(DATE_FORMAT(CAST(REPLACE(REPLACE(JSON_UNQUOTE(JSON_EXTRACT(`generated_notes`, '$."KEY_DEFINITIONS".createdAt')), 'T', ' '), 'Z', '') AS DATETIME(3)) + INTERVAL @shift_days DAY, '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')) WHERE JSON_CONTAINS_PATH(`generated_notes`, 'one', '$."KEY_DEFINITIONS".createdAt');

SET FOREIGN_KEY_CHECKS = @OLD_FOREIGN_KEY_CHECKS;
SET SESSION sql_safe_updates = @OLD_SQL_SAFE_UPDATES;
SET SESSION sql_mode = @OLD_SQL_MODE;

SELECT 'StudyMate AI database is ready' AS result, 'demo@studymate.ai / Demo@12345' AS demo_login, @shift_days AS dates_moved_forward_by_days;
