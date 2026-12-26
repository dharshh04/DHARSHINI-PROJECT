import { notificationsJob } from './notifications.job.js';

const tasks = [notificationsJob];

export function startJobs() {
  for (const task of tasks) task.start();
  console.log('  Background jobs: notification reminders every 5 minutes');
}

export function stopJobs() {
  for (const task of tasks) task.stop();
}
