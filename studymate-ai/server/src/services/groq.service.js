/**
 * Groq chat-completions client (OpenAI-compatible REST API).
 * The API key never leaves the server. The model comes from GROQ_MODEL.
 */
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';

async function logUsage(entry) {
  try {
    await prisma.aiUsageLog.create({ data: { ...entry, model: env.GROQ_MODEL, errorMessage: entry.errorMessage?.slice(0, 500) } });
  } catch {
    /* usage logging must never break a request */
  }
}

/**
 * @param {object} p
 * @param {Array<{role: 'system'|'user'|'assistant', content: string}>} p.messages
 * @param {number} [p.userId]
 * @param {string} p.feature      label for ai_usage_logs (e.g. "chat", "quiz.generate")
 * @param {boolean} [p.json]      request a JSON object response
 * @returns {Promise<{ content: string, usage: object }>}
 */
export async function chatCompletion({ messages, userId, feature, json = false, temperature = 0.4, maxTokens = 2048 }) {
  if (!env.groqConfigured) throw ApiError.aiUnavailable();

  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), env.GROQ_TIMEOUT_MS);

  let response;
  try {
    response = await fetch(`${env.GROQ_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: env.GROQ_MODEL,
        messages,
        temperature,
        max_tokens: maxTokens,
        ...(json ? { response_format: { type: 'json_object' } } : {}),
        ...(env.GROQ_REASONING_EFFORT ? { reasoning_effort: env.GROQ_REASONING_EFFORT } : {}),
      }),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    const timedOut = err.name === 'AbortError';
    await logUsage({ userId, feature, success: false, latencyMs: Date.now() - started, errorMessage: timedOut ? 'timeout' : err.message });
    throw ApiError.aiFailed(timedOut ? 'The AI service took too long to respond. Please try again.' : 'Could not reach the AI service. Check your connection and try again.');
  }
  clearTimeout(timer);

  const latencyMs = Date.now() - started;
  const body = await response.json().catch(() => null);

  if (!response.ok) {
    const upstream = body?.error?.message ?? `HTTP ${response.status}`;
    await logUsage({ userId, feature, success: false, latencyMs, errorMessage: upstream });
    if (response.status === 429) {
      const err = new ApiError(429, 'The AI service rate limit was reached. Please wait a moment and try again.', { code: 'AI_RATE_LIMITED' });
      err.retryAfterMs = retryAfterMs(response.headers.get('retry-after'), upstream);
      throw err;
    }
    if (body?.error?.code === 'json_validate_failed') {
      // JSON mode rejected the model's output (usually unbalanced brackets). generateJson retries with it.
      const err = ApiError.aiFailed('The AI returned a response in an unexpected format. Please try again.');
      err.failedGeneration = String(body.error.failed_generation ?? '');
      throw err;
    }
    if (response.status === 401 || response.status === 403) {
      throw ApiError.aiFailed('The AI service rejected the configured API key. Check GROQ_API_KEY in server/.env.');
    }
    if (response.status === 404 || /model/i.test(upstream)) {
      throw ApiError.aiFailed(`The configured AI model "${env.GROQ_MODEL}" is unavailable. Update GROQ_MODEL in server/.env.`);
    }
    if (response.status === 413 || /context|too large|tokens/i.test(upstream)) {
      throw new ApiError(422, 'This request is too large for the AI model. Try a shorter document or question.', { code: 'AI_INPUT_TOO_LARGE' });
    }
    throw ApiError.aiFailed();
  }

  const content = body?.choices?.[0]?.message?.content ?? '';
  const usage = body?.usage ?? {};
  await logUsage({
    userId,
    feature,
    success: true,
    latencyMs,
    promptTokens: usage.prompt_tokens ?? 0,
    completionTokens: usage.completion_tokens ?? 0,
    totalTokens: usage.total_tokens ?? 0,
  });

  if (!content.trim()) throw ApiError.aiFailed('The AI service returned an empty response. Please try again.');
  return { content, usage };
}

/** Milliseconds to wait before retrying, from the Retry-After header or "try again in 1m2.5s" in the message. */
export function retryAfterMs(header, message = '') {
  const seconds = Number(header);
  if (header && Number.isFinite(seconds)) return Math.ceil(seconds * 1000);
  const m = /try again in (?:(\d+)m)?([\d.]+)s/i.exec(message);
  return m ? Math.ceil((Number(m[1] ?? 0) * 60 + Number(m[2])) * 1000) : null;
}

/** Extract the first JSON object from a model reply (tolerates code fences / prose). */
export function parseJsonContent(content) {
  const cleaned = String(content).replace(/```(?:json)?/gi, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        /* fall through */
      }
    }
    return null;
  }
}

/**
 * Ask for a JSON object and validate it against a zod schema. Retries once with the
 * validation error fed back to the model before giving up.
 */
export async function generateJson({ system, prompt, schema, userId, feature, temperature = 0.3, maxTokens = 3072, retries = 1 }) {
  // Programming error, not a user error: fail before spending tokens on a reply that cannot be validated.
  if (typeof schema?.safeParse !== 'function') throw new TypeError(`generateJson(${feature}): a zod schema is required`);
  const messages = [
    { role: 'system', content: `${system}\n\nRespond with a single valid JSON object only. Do not include markdown or commentary.` },
    { role: 'user', content: prompt },
  ];

  let lastError = 'unknown';
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    let content;
    try {
      ({ content } = await chatCompletion({ messages, userId, feature, json: true, temperature, maxTokens }));
    } catch (err) {
      // Treat output rejected by JSON mode like any other invalid reply: feed it back and retry.
      if (err.failedGeneration === undefined || attempt === retries) throw err;
      content = err.failedGeneration;
    }
    const parsed = parseJsonContent(content);
    if (parsed) {
      const result = schema.safeParse(parsed);
      if (result.success) return result.data;
      lastError = result.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    } else {
      lastError = 'response was not valid JSON: check that every { and [ is closed';
    }
    // Only the start of the bad reply goes back: enough to show the mistake while keeping the retry small.
    messages.push({ role: 'assistant', content: content.slice(0, 1500) });
    messages.push({ role: 'user', content: `Your previous reply was invalid (${lastError}). Reply again with corrected JSON that matches the required structure exactly.` });
  }
  throw ApiError.aiFailed('The AI returned a response in an unexpected format. Please try again.');
}

export function isAiConfigured() {
  return env.groqConfigured;
}
