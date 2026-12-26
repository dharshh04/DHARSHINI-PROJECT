export const EDUCATION_LEVELS = [
  { value: 'SCHOOL', label: 'School student' },
  { value: 'HIGHER_SECONDARY', label: 'Higher secondary (11–12)' },
  { value: 'UNDERGRADUATE', label: 'Undergraduate' },
  { value: 'POSTGRADUATE', label: 'Postgraduate' },
  { value: 'DOCTORATE', label: 'Doctorate / PhD' },
  { value: 'COMPETITIVE_EXAM', label: 'Competitive exam aspirant' },
  { value: 'SELF_LEARNER', label: 'Independent learner' },
  { value: 'OTHER', label: 'Other' },
];

export const STUDY_TIMES = [
  { value: 'EARLY_MORNING', label: 'Early morning', hint: '05:00 – 08:00' },
  { value: 'MORNING', label: 'Morning', hint: '08:00 – 12:00' },
  { value: 'AFTERNOON', label: 'Afternoon', hint: '13:00 – 17:00' },
  { value: 'EVENING', label: 'Evening', hint: '17:00 – 21:00' },
  { value: 'NIGHT', label: 'Night', hint: '20:00 – 23:30' },
  { value: 'FLEXIBLE', label: 'Flexible', hint: '09:00 – 21:00' },
];

/** Default study window for each preferred time (mirrors the server's STUDY_WINDOWS). */
export const STUDY_WINDOWS = { EARLY_MORNING: ['05:00', '08:00'], MORNING: ['08:00', '12:00'], AFTERNOON: ['13:00', '17:00'], EVENING: ['17:00', '21:00'], NIGHT: ['20:00', '23:30'], FLEXIBLE: ['09:00', '21:00'] };

export const WEEKDAYS = [
  { value: 1, short: 'Mon', label: 'Monday' },
  { value: 2, short: 'Tue', label: 'Tuesday' },
  { value: 3, short: 'Wed', label: 'Wednesday' },
  { value: 4, short: 'Thu', label: 'Thursday' },
  { value: 5, short: 'Fri', label: 'Friday' },
  { value: 6, short: 'Sat', label: 'Saturday' },
  { value: 7, short: 'Sun', label: 'Sunday' },
];

export const DIFFICULTIES = [
  { value: 'EASY', label: 'Easy' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HARD', label: 'Hard' },
];

export const PRIORITIES = [
  { value: 'LOW', label: 'Low' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HIGH', label: 'High' },
];

export const PROGRESS_STATUSES = [
  { value: 'NOT_STARTED', label: 'Not started' },
  { value: 'IN_PROGRESS', label: 'In progress' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'NEEDS_REVISION', label: 'Needs revision' },
];

export const SESSION_TYPES = {
  LEARNING: { label: 'Learning', className: 'bg-primary/10 text-primary' },
  REVISION: { label: 'Revision', className: 'bg-violet/10 text-violet' },
  PRACTICE: { label: 'Practice', className: 'bg-info/10 text-info-foreground' },
  BREAK: { label: 'Break', className: 'bg-muted text-muted-foreground' },
};

export const SESSION_STATUSES = {
  SCHEDULED: { label: 'Scheduled', tone: 'neutral' },
  IN_PROGRESS: { label: 'In progress', tone: 'info' },
  COMPLETED: { label: 'Completed', tone: 'success' },
  INCOMPLETE: { label: 'Incomplete', tone: 'warning' },
  MISSED: { label: 'Missed', tone: 'danger' },
};

export const CHAT_MODES = [
  { value: 'BEGINNER', label: 'Beginner', description: 'Simple language, analogies, no jargon' },
  { value: 'INTERMEDIATE', label: 'Intermediate', description: 'Balanced depth with examples' },
  { value: 'ADVANCED', label: 'Advanced', description: 'Rigorous, formal and detailed' },
  { value: 'EXAM_PREP', label: 'Exam preparation', description: 'Key points, patterns and likely questions' },
  { value: 'PRACTICE', label: 'Practice', description: 'Problems with hints, checks your answers' },
  { value: 'CODING', label: 'Coding assistant', description: 'Code examples, step-by-step logic' },
  { value: 'REVISION', label: 'Revision', description: 'Quick recaps and recall questions' },
];

export const NOTE_TYPES = [
  { value: 'SHORT_SUMMARY', label: 'Short summary' },
  { value: 'DETAILED_SUMMARY', label: 'Detailed summary' },
  { value: 'CHAPTER_SUMMARY', label: 'Chapter summary' },
  { value: 'EXAM_NOTES', label: 'Exam preparation notes' },
  { value: 'BEGINNER_EXPLANATION', label: 'Beginner-friendly explanation' },
  { value: 'KEY_POINTS', label: 'Important points' },
  { value: 'KEY_DEFINITIONS', label: 'Key definitions' },
  { value: 'IMPORTANT_QUESTIONS', label: 'Important questions' },
  { value: 'FLASHCARDS', label: 'Flashcards' },
];

export const QUESTION_TYPES = [
  { value: 'MCQ', label: 'Multiple choice' },
  { value: 'TRUE_FALSE', label: 'True / False' },
  { value: 'FILL_BLANK', label: 'Fill in the blanks' },
  { value: 'SHORT_ANSWER', label: 'Short answer' },
];

export const GOAL_TYPES = [
  { value: 'DAILY', label: 'Daily' },
  { value: 'WEEKLY', label: 'Weekly' },
  { value: 'MONTHLY', label: 'Monthly' },
  { value: 'SEMESTER', label: 'Semester' },
  { value: 'EXAM', label: 'Exam' },
  { value: 'LEARNING', label: 'Learning' },
];

export const GOAL_METRICS = [
  { value: 'STUDY_HOURS', label: 'Study hours', unit: 'hours', auto: true },
  { value: 'SESSIONS_COMPLETED', label: 'Sessions completed', unit: 'sessions', auto: true },
  { value: 'TOPICS_COMPLETED', label: 'Topics completed', unit: 'topics', auto: true },
  { value: 'QUIZ_SCORE', label: 'Average quiz score', unit: '%', auto: true },
  { value: 'FOCUS_SESSIONS', label: 'Focus sessions', unit: 'sessions', auto: true },
  { value: 'CUSTOM', label: 'Custom (track manually)', unit: '', auto: false },
];

export const NOTIFICATION_TYPES = [
  { value: 'STUDY_REMINDER', label: 'Study reminders', description: '30 minutes before a scheduled session' },
  { value: 'UPCOMING_EXAM', label: 'Upcoming exams', description: '7, 3 and 1 day before an exam' },
  { value: 'PENDING_TASK', label: 'Pending study tasks', description: 'Evening summary of unfinished sessions' },
  { value: 'REVISION_REMINDER', label: 'Revision reminders', description: 'When flashcards are due' },
  { value: 'GOAL_DEADLINE', label: 'Goal deadlines', description: '48 hours before a goal is due' },
  { value: 'MISSED_SESSION', label: 'Missed sessions', description: 'When a session was not started' },
  { value: 'TIMETABLE_UPDATE', label: 'Timetable updates', description: 'When plans are approved or rescheduled' },
];

export const labelOf = (list, value) => list.find((x) => x.value === value)?.label ?? value;
