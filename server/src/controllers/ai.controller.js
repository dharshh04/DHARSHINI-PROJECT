import { prisma } from '../config/prisma.js';
import { ok, created, noContent, getPagination, paginationMeta } from '../utils/response.js';
import { ApiError } from '../utils/ApiError.js';
import { assertOwnedRefs } from '../utils/ownership.js';
import { chatCompletion } from '../services/groq.service.js';
import { tutorSystemPrompt } from '../services/ai/prompts.js';

const HISTORY_MESSAGES = 16;
const HISTORY_CHARS = 12_000;

async function loadConversation(userId, id) {
  const conversation = await prisma.aiConversation.findFirst({
    where: { id, userId, kind: 'TUTOR' },
    include: { subject: { select: { id: true, name: true } }, topic: { select: { id: true, title: true } } },
  });
  if (!conversation) throw ApiError.notFound('Conversation');
  return conversation;
}

/** Recent history that fits the context budget, oldest first. */
function trimHistory(messages) {
  const out = [];
  let chars = 0;
  for (const m of [...messages].reverse()) {
    chars += m.content.length;
    if (out.length >= HISTORY_MESSAGES || (chars > HISTORY_CHARS && out.length > 0)) break;
    out.unshift({ role: m.role === 'USER' ? 'user' : 'assistant', content: m.content.slice(0, 6000) });
  }
  return out;
}

async function generateReply(userId, conversation) {
  const [user, messages] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { educationLevel: true, course: true } }),
    prisma.aiMessage.findMany({ where: { conversationId: conversation.id }, orderBy: { createdAt: 'asc' } }),
  ]);
  const { content } = await chatCompletion({
    userId,
    feature: `chat.${conversation.mode.toLowerCase()}`,
    temperature: conversation.mode === 'PRACTICE' ? 0.6 : 0.4,
    messages: [
      { role: 'system', content: tutorSystemPrompt({ user, mode: conversation.mode, subject: conversation.subject, topic: conversation.topic, difficulty: conversation.difficulty }) },
      ...trimHistory(messages),
    ],
  });
  const reply = await prisma.aiMessage.create({ data: { conversationId: conversation.id, role: 'ASSISTANT', content } });
  await prisma.aiConversation.update({ where: { id: conversation.id }, data: { updatedAt: new Date() } });
  return reply;
}

export async function chat(req, res) {
  const userId = req.user.id;
  const { conversationId, message, ...settings } = req.valid.body;
  await assertOwnedRefs(userId, settings);

  let conversation;
  if (conversationId) {
    conversation = await loadConversation(userId, conversationId);
    const changes = Object.fromEntries(Object.entries(settings).filter(([, v]) => v !== undefined));
    if (Object.keys(changes).length) {
      await prisma.aiConversation.update({ where: { id: conversation.id }, data: changes });
      conversation = await loadConversation(userId, conversation.id);
    }
  } else {
    const c = await prisma.aiConversation.create({
      data: {
        userId,
        kind: 'TUTOR',
        title: message.replace(/\s+/g, ' ').slice(0, 60) + (message.length > 60 ? '…' : ''),
        mode: settings.mode ?? 'INTERMEDIATE',
        subjectId: settings.subjectId ?? null,
        topicId: settings.topicId ?? null,
        difficulty: settings.difficulty ?? null,
      },
    });
    conversation = await loadConversation(userId, c.id);
  }

  const userMessage = await prisma.aiMessage.create({ data: { conversationId: conversation.id, role: 'USER', content: message } });
  try {
    const reply = await generateReply(userId, conversation);
    return created(res, { conversation, userMessage, reply });
  } catch (err) {
    // The student's message is kept so they can retry with "regenerate".
    err.details = { ...(err.details ?? {}), conversationId: conversation.id, userMessageId: userMessage.id };
    throw err;
  }
}

export async function regenerate(req, res) {
  const conversation = await loadConversation(req.user.id, req.valid.params.id);
  const last = await prisma.aiMessage.findFirst({ where: { conversationId: conversation.id }, orderBy: { createdAt: 'desc' } });
  if (!last) throw ApiError.unprocessable('There is nothing to regenerate yet');
  if (last.role === 'ASSISTANT') await prisma.aiMessage.delete({ where: { id: last.id } });
  const reply = await generateReply(req.user.id, conversation);
  return ok(res, { reply, replacedMessageId: last.role === 'ASSISTANT' ? last.id : null });
}

export async function listConversations(req, res) {
  const { search } = req.valid.query;
  const pg = getPagination(req.valid.query, { defaultSize: 30 });
  const where = { userId: req.user.id, kind: 'TUTOR', ...(search ? { title: { contains: search } } : {}) };
  const [items, total] = await Promise.all([
    prisma.aiConversation.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      skip: pg.skip,
      take: pg.take,
      include: {
        subject: { select: { id: true, name: true, color: true } },
        _count: { select: { messages: true } },
        messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { content: true, role: true, createdAt: true } },
      },
    }),
    prisma.aiConversation.count({ where }),
  ]);
  const data = items.map(({ messages, ...c }) => ({ ...c, lastMessage: messages[0] ? { ...messages[0], content: messages[0].content.slice(0, 140) } : null }));
  return ok(res, data, { meta: paginationMeta(pg, total) });
}

export async function getConversation(req, res) {
  const conversation = await loadConversation(req.user.id, req.valid.params.id);
  const messages = await prisma.aiMessage.findMany({ where: { conversationId: conversation.id }, orderBy: { createdAt: 'asc' } });
  return ok(res, { ...conversation, messages });
}

export async function updateConversation(req, res) {
  await loadConversation(req.user.id, req.valid.params.id);
  await assertOwnedRefs(req.user.id, req.valid.body);
  await prisma.aiConversation.update({ where: { id: req.valid.params.id }, data: req.valid.body });
  return ok(res, await loadConversation(req.user.id, req.valid.params.id), { message: 'Conversation updated' });
}

export async function clearConversation(req, res) {
  await loadConversation(req.user.id, req.valid.params.id);
  await prisma.aiMessage.deleteMany({ where: { conversationId: req.valid.params.id } });
  return noContent(res);
}

export async function deleteConversation(req, res) {
  await loadConversation(req.user.id, req.valid.params.id);
  await prisma.aiConversation.delete({ where: { id: req.valid.params.id } });
  return noContent(res);
}

/** One-shot explanation of a topic or concept (not stored as a conversation). */
export async function explain(req, res) {
  const { topicId, concept, mode } = req.valid.body;
  let topic = null;
  if (topicId) {
    topic = await prisma.topic.findFirst({
      where: { id: topicId, userId: req.user.id },
      include: { subject: { select: { name: true } }, chapter: { select: { title: true } } },
    });
    if (!topic) throw ApiError.notFound('Topic');
  }
  const user = await prisma.user.findUnique({ where: { id: req.user.id }, select: { educationLevel: true, course: true } });
  const what = topic ? `"${topic.title}" (chapter "${topic.chapter.title}", subject ${topic.subject.name})` : `"${concept}"`;
  const { content } = await chatCompletion({
    userId: req.user.id,
    feature: 'ai.explain',
    messages: [
      { role: 'system', content: tutorSystemPrompt({ user, mode, subject: topic?.subject, topic }) },
      {
        role: 'user',
        content: `Explain ${what}. Structure: 1) one-paragraph overview, 2) key ideas step by step, 3) a worked example, 4) common misconceptions, 5) three quick self-check questions.`,
      },
    ],
  });
  return ok(res, { explanation: content, topic: topic ? { id: topic.id, title: topic.title } : null });
}
