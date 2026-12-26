/** One small module per API area — every call returns unwrapped data. */
import { api, unwrap, unwrapWithMeta } from './api.js';

export const authApi = {
  me: () => api.get('/auth/me').then(unwrap),
  login: (body) => api.post('/auth/login', body).then(unwrap),
  register: (body) => api.post('/auth/register', body).then(unwrap),
  logout: () => api.post('/auth/logout'),
  forgotPassword: (body) => api.post('/auth/forgot-password', body).then((r) => r.data),
  resetPassword: (body) => api.post('/auth/reset-password', body).then((r) => r.data),
};

export const userApi = {
  updateProfile: (body) => api.put('/users/profile', body).then(unwrap),
  updatePreferences: (body) => api.put('/users/preferences', body).then(unwrap),
  changePassword: (body) => api.put('/users/password', body).then((r) => r.data),
  deleteAccount: (body) => api.delete('/users/account', { data: body }).then((r) => r.data),
  completeOnboarding: (body) => api.post('/users/onboarding', body).then(unwrap),
};

const crud = (base) => ({
  list: (params) => api.get(base, { params }).then(unwrap),
  get: (id) => api.get(`${base}/${id}`).then(unwrap),
  create: (body) => api.post(base, body).then(unwrap),
  update: (id, body) => api.put(`${base}/${id}`, body).then(unwrap),
  remove: (id) => api.delete(`${base}/${id}`),
});

export const subjectsApi = crud('/subjects');
export const chaptersApi = crud('/chapters');
export const topicsApi = crud('/topics');
export const examsApi = crud('/exams');
export const goalsApi = { ...crud('/goals'), suggest: () => api.post('/goals/suggest').then(unwrap) };

export const syllabusApi = {
  analyze: (file) => {
    const form = new FormData();
    form.append('file', file);
    return api.post('/syllabus/analyze', form, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 180_000 }).then(unwrap);
  },
  import: (body) => api.post('/syllabus/import', body).then((r) => r.data),
};

export const plannerApi = {
  generate: (body) => api.post('/planner/generate', body, { timeout: 180_000 }).then(unwrapWithMeta),
  list: () => api.get('/planner').then(unwrap),
  active: () => api.get('/planner/active').then(unwrap),
  get: (id) => api.get(`/planner/${id}`).then(unwrap),
  approve: (planId) => api.post('/planner/approve', { planId }).then(unwrap),
  remove: (id) => api.delete(`/planner/${id}`),
  reschedule: (sessionIds) => api.post('/planner/reschedule', { sessionIds }).then(unwrap),
  confirmReschedule: (proposals) => api.post('/planner/reschedule/confirm', { proposals }).then(unwrapWithMeta),
  downloadPdf: async (id) => {
    const res = await api.get(`/planner/${id}/pdf`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `studymate-timetable-${id}.pdf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};

export const sessionsApi = {
  list: (params) => api.get('/sessions', { params }).then(unwrap),
  today: () => api.get('/sessions/today').then(unwrap),
  get: (id) => api.get(`/sessions/${id}`).then(unwrap),
  create: (body) => api.post('/sessions', body).then(unwrap),
  update: (id, body) => api.put(`/sessions/${id}`, body).then(unwrap),
  remove: (id) => api.delete(`/sessions/${id}`),
  start: (id) => api.post(`/sessions/${id}/start`).then(unwrap),
  complete: (id, body = {}) => api.post(`/sessions/${id}/complete`, body).then(unwrap),
  incomplete: (id, body = {}) => api.post(`/sessions/${id}/incomplete`, body).then(unwrap),
};

export const aiApi = {
  chat: (body) => api.post('/ai/chat', body).then(unwrap),
  explain: (body) => api.post('/ai/explain', body).then(unwrap),
  recommend: (refresh = false) => api.post('/ai/recommend', {}, { params: refresh ? { refresh: 'true' } : {} }).then(unwrap),
  conversations: (params) => api.get('/ai/conversations', { params }).then(unwrapWithMeta),
  conversation: (id) => api.get(`/ai/conversations/${id}`).then(unwrap),
  updateConversation: (id, body) => api.put(`/ai/conversations/${id}`, body).then(unwrap),
  deleteConversation: (id) => api.delete(`/ai/conversations/${id}`),
  clearConversation: (id) => api.delete(`/ai/conversations/${id}/messages`),
  regenerate: (id) => api.post(`/ai/conversations/${id}/regenerate`).then(unwrap),
};

export const documentsApi = {
  list: (params) => api.get('/documents', { params }).then(unwrap),
  get: (id) => api.get(`/documents/${id}`).then(unwrap),
  upload: (file, subjectId, onUploadProgress) => {
    const form = new FormData();
    form.append('file', file);
    if (subjectId) form.append('subjectId', subjectId);
    return api.post('/documents/upload', form, { headers: { 'Content-Type': 'multipart/form-data' }, onUploadProgress, timeout: 180_000 }).then(unwrapWithMeta);
  },
  remove: (id) => api.delete(`/documents/${id}`),
  notes: (id, type, regenerate = false) => api.post(`/documents/${id}/notes`, { type, regenerate }, { timeout: 180_000 }).then(unwrap),
  ask: (id, question) => api.post(`/documents/${id}/ask`, { question }).then(unwrap),
  conversation: (id) => api.get(`/documents/${id}/conversation`).then(unwrap),
  clearConversation: (id) => api.delete(`/documents/${id}/conversation`),
  download: async (id, name) => {
    const res = await api.get(`/documents/${id}/file`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};

export const quizzesApi = {
  generate: (body) => api.post('/quizzes/generate', body, { timeout: 180_000 }).then(unwrap),
  list: (params) => api.get('/quizzes', { params }).then(unwrap),
  get: (id) => api.get(`/quizzes/${id}`).then(unwrap),
  remove: (id) => api.delete(`/quizzes/${id}`),
  start: (id) => api.post(`/quizzes/${id}/start`).then(unwrap),
  submit: (id, body) => api.post(`/quizzes/${id}/submit`, body, { timeout: 120_000 }).then(unwrap),
  results: (id, attemptId) => api.get(`/quizzes/${id}/results`, { params: attemptId ? { attemptId } : {} }).then(unwrap),
  attempts: (id) => api.get(`/quizzes/${id}/attempts`).then(unwrap),
  analyze: (attemptId) => api.post(`/quizzes/attempts/${attemptId}/analyze`).then(unwrap),
};

export const revisionApi = {
  due: (params) => api.get('/revision/due', { params }).then(unwrapWithMeta),
  cards: (params) => api.get('/revision/cards', { params }).then(unwrapWithMeta),
  createCards: (body) => api.post('/revision/cards', body).then(unwrapWithMeta),
  updateCard: (id, body) => api.put(`/revision/cards/${id}`, body).then(unwrap),
  removeCard: (id) => api.delete(`/revision/cards/${id}`),
  review: (body) => api.post('/revision/review', body).then(unwrap),
  stats: () => api.get('/revision/stats').then(unwrap),
  history: (params) => api.get('/revision/history', { params }).then(unwrapWithMeta),
  generate: (body) => api.post('/revision/generate', body, { timeout: 120_000 }).then(unwrap),
  topics: () => api.get('/revision/topics').then(unwrap),
  reviewTopic: (id, rating) => api.post(`/revision/topics/${id}/review`, { rating }).then(unwrap),
};

export const analyticsApi = {
  overview: () => api.get('/analytics/overview').then(unwrap),
  subjects: () => api.get('/analytics/subjects').then(unwrap),
  studyHours: (range) => api.get('/analytics/study-hours', { params: { range } }).then(unwrap),
  performance: () => api.get('/analytics/performance').then(unwrap),
  weakTopics: (limit) => api.get('/analytics/weak-topics', { params: { limit } }).then(unwrap),
  readiness: () => api.get('/analytics/readiness').then(unwrap),
  consistency: (weeks) => api.get('/analytics/consistency', { params: { weeks } }).then(unwrap),
};

export const focusApi = {
  start: (body) => api.post('/focus/start', body).then(unwrap),
  complete: (body) => api.post('/focus/complete', body).then(unwrap),
  current: () => api.get('/focus/current').then(unwrap),
  history: (params) => api.get('/focus/history', { params }).then(unwrapWithMeta),
  stats: () => api.get('/focus/stats').then(unwrap),
};

export const notificationsApi = {
  list: (params) => api.get('/notifications', { params }).then(unwrapWithMeta),
  unreadCount: () => api.get('/notifications/unread-count').then(unwrap),
  markRead: (id) => api.put(`/notifications/${id}/read`).then(unwrap),
  markUnread: (id) => api.put(`/notifications/${id}/unread`).then(unwrap),
  markAllRead: () => api.put('/notifications/read-all').then(unwrap),
  remove: (id) => api.delete(`/notifications/${id}`),
  clearRead: () => api.delete('/notifications/read').then(unwrap),
};

export const searchApi = { search: (q) => api.get('/search', { params: { q } }).then(unwrap) };

export const systemApi = { health: () => api.get('/health').then(unwrap) };
