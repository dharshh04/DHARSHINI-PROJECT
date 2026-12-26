import { prisma } from '../config/prisma.js';
import { ok, noContent, getPagination, paginationMeta } from '../utils/response.js';
import { findOwned } from '../utils/ownership.js';

export async function list(req, res) {
  const { unread, type } = req.valid.query;
  const pg = getPagination(req.valid.query, { defaultSize: 20 });
  const where = { userId: req.user.id, ...(unread === 'true' ? { isRead: false } : {}), ...(type ? { type } : {}) };
  const [items, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, skip: pg.skip, take: pg.take }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId: req.user.id, isRead: false } }),
  ]);
  return ok(res, items, { meta: { ...paginationMeta(pg, total), unreadCount } });
}

export async function unreadCount(req, res) {
  const count = await prisma.notification.count({ where: { userId: req.user.id, isRead: false } });
  return ok(res, { count });
}

export async function markRead(req, res) {
  await findOwned('notification', req.valid.params.id, req.user.id, { label: 'Notification' });
  const n = await prisma.notification.update({ where: { id: req.valid.params.id }, data: { isRead: true, readAt: new Date() } });
  return ok(res, n);
}

export async function markUnread(req, res) {
  await findOwned('notification', req.valid.params.id, req.user.id, { label: 'Notification' });
  const n = await prisma.notification.update({ where: { id: req.valid.params.id }, data: { isRead: false, readAt: null } });
  return ok(res, n);
}

export async function markAllRead(req, res) {
  const { count } = await prisma.notification.updateMany({ where: { userId: req.user.id, isRead: false }, data: { isRead: true, readAt: new Date() } });
  return ok(res, { updated: count }, { message: 'All notifications marked as read' });
}

export async function remove(req, res) {
  await findOwned('notification', req.valid.params.id, req.user.id, { label: 'Notification' });
  await prisma.notification.delete({ where: { id: req.valid.params.id } });
  return noContent(res);
}

export async function clearRead(req, res) {
  const { count } = await prisma.notification.deleteMany({ where: { userId: req.user.id, isRead: true } });
  return ok(res, { deleted: count }, { message: `${count} read notification(s) deleted` });
}
