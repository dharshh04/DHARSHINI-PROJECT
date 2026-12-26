import { prisma } from '../config/prisma.js';
import { ok, created, noContent } from '../utils/response.js';
import { ApiError } from '../utils/ApiError.js';
import * as planner from '../services/planner.service.js';
import { streamTimetablePdf } from '../services/pdf.service.js';
import { getPreferences } from '../services/user.service.js';

export async function generate(req, res) {
  const plan = await planner.generatePlan(req.user.id, req.valid.body);
  return created(res, plan, 'Draft study plan generated. Review it and approve to activate.');
}

export async function list(req, res) {
  const plans = await prisma.studyPlan.findMany({
    where: { userId: req.user.id },
    orderBy: { createdAt: 'desc' },
    include: { _count: { select: { sessions: true } } },
  });
  return ok(res, plans);
}

export async function getOne(req, res) {
  return ok(res, await planner.getPlan(req.user.id, req.valid.params.id));
}

export async function active(req, res) {
  const plan = await prisma.studyPlan.findFirst({
    where: { userId: req.user.id, status: 'APPROVED' },
    orderBy: { approvedAt: 'desc' },
  });
  const draft = await prisma.studyPlan.findFirst({ where: { userId: req.user.id, status: 'DRAFT' }, orderBy: { createdAt: 'desc' } });
  return ok(res, {
    active: plan ? await planner.getPlan(req.user.id, plan.id) : null,
    draft: draft ? await planner.getPlan(req.user.id, draft.id) : null,
  });
}

export async function approve(req, res) {
  const plan = await planner.approvePlan(req.user.id, req.valid.body.planId);
  return ok(res, plan, { message: 'Study plan approved and added to your calendar' });
}

export async function remove(req, res) {
  const plan = await prisma.studyPlan.findFirst({ where: { id: req.valid.params.id, userId: req.user.id } });
  if (!plan) throw ApiError.notFound('Study plan');
  if (plan.status === 'APPROVED') {
    // Keep completed history: archive the plan and remove only its future, unstarted sessions.
    await prisma.$transaction([
      prisma.studySession.deleteMany({ where: { planId: plan.id, status: 'SCHEDULED', startTime: { gte: new Date() } } }),
      prisma.studyPlan.update({ where: { id: plan.id }, data: { status: 'ARCHIVED' } }),
    ]);
  } else {
    await prisma.studyPlan.delete({ where: { id: plan.id } });
  }
  return noContent(res);
}

export async function pdf(req, res) {
  const plan = await planner.getPlan(req.user.id, req.valid.params.id);
  const prefs = await getPreferences(req.user.id);
  const filename = `studymate-timetable-${plan.id}.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  streamTimetablePdf(res, { plan, studentName: req.user.fullName, timeZone: prefs.timeZone });
}

export async function reschedule(req, res) {
  return ok(res, await planner.proposeReschedule(req.user.id, req.valid.body));
}

export async function confirmReschedule(req, res) {
  const sessions = await planner.confirmReschedule(req.user.id, req.valid.body.proposals);
  return ok(res, sessions, { message: `${sessions.length} session(s) rescheduled` });
}
