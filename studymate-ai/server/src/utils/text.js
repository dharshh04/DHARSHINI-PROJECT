/**
 * Text utilities for documents: normalisation, chunking, sampling for AI input
 * limits and BM25 keyword retrieval (initial "chat with document" implementation;
 * see documentation/ARCHITECTURE.md for the planned vector-database upgrade).
 */

const STOPWORDS = new Set(
  'a an and are as at be been but by can could did do does for from had has have how i if in into is it its may me might my no not of on or our shall should so than that the their them then there these they this those to was we were what when where which while who whom why will with would you your about above after again all also am any because before being below between both each few further here just more most much must nor only other out over own same some such too under until up very'.split(
    ' '
  )
);

export function normalizeText(raw) {
  return String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const wordCount = (s) => (String(s).match(/\S+/g) ?? []).length;

/** Very light stemmer so "derivatives" matches "derivative". */
function stem(word) {
  return word
    .replace(/(ational|tional)$/, 'tion')
    .replace(/(ies)$/, 'y')
    .replace(/(sses)$/, 'ss')
    .replace(/([^s])s$/, '$1')
    .replace(/(ing|edly|ed)$/, '')
    .replace(/(ly)$/, '');
}

export function tokenize(text) {
  return (String(text).toLowerCase().match(/[a-z0-9À-ɏ]+/g) ?? [])
    .filter((w) => w.length > 1 && !STOPWORDS.has(w))
    .map(stem)
    .filter((w) => w.length > 1);
}

/**
 * Split text into ~size-character chunks on paragraph/sentence boundaries with overlap.
 */
export function chunkText(text, { size = 1200, overlap = 200 } = {}) {
  const paragraphs = normalizeText(text).split(/\n{2,}|\n(?=[A-Z0-9•\-*])/);
  const chunks = [];
  let current = '';

  const pushCurrent = () => {
    const c = current.trim();
    if (c) chunks.push(c);
    current = overlap > 0 && c.length > overlap ? c.slice(-overlap) : '';
  };

  for (const para of paragraphs) {
    if (para.length > size) {
      // Long paragraph: split by sentences.
      for (const sentence of para.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [para]) {
        if ((current + sentence).length > size && current.length > overlap) pushCurrent();
        current += sentence;
        while (current.length > size * 1.5) {
          chunks.push(current.slice(0, size).trim());
          current = current.slice(size - overlap);
        }
      }
      continue;
    }
    if ((current + '\n\n' + para).length > size && current.length > overlap) pushCurrent();
    current += (current ? '\n\n' : '') + para;
  }
  if (current.trim() && (chunks.length === 0 || !chunks.at(-1).endsWith(current.trim()))) chunks.push(current.trim());
  return chunks.filter((c) => c.length > 20 || chunks.length === 1);
}

/** Okapi BM25 ranking of chunks for a query. Returns [{ index, score }] best first. */
export function bm25Rank(query, chunks, { k1 = 1.5, b = 0.75 } = {}) {
  const qTerms = [...new Set(tokenize(query))];
  if (qTerms.length === 0 || chunks.length === 0) return [];

  const docs = chunks.map((c) => tokenize(c));
  const avgLen = docs.reduce((s, d) => s + d.length, 0) / docs.length || 1;
  const df = new Map();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) ?? 0) + 1);

  const N = docs.length;
  return docs
    .map((terms, index) => {
      const tf = new Map();
      for (const t of terms) tf.set(t, (tf.get(t) ?? 0) + 1);
      let score = 0;
      for (const q of qTerms) {
        const f = tf.get(q);
        if (!f) continue;
        const idf = Math.log(1 + (N - (df.get(q) ?? 0) + 0.5) / ((df.get(q) ?? 0) + 0.5));
        score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * terms.length) / avgLen)));
      }
      return { index, score };
    })
    .sort((a, b2) => b2.score - a.score);
}

/**
 * Fit text into a character budget. When too long, keep evenly spaced chunks so
 * the whole document is represented. Returns { text, coverage (0–1), truncated }.
 */
export function fitToBudget(text, budget) {
  const clean = normalizeText(text);
  if (clean.length <= budget) return { text: clean, coverage: 1, truncated: false };

  const chunks = chunkText(clean, { size: 1500, overlap: 0 });
  const keep = Math.max(1, Math.floor(budget / 1550));
  const step = chunks.length / keep;
  const picked = [];
  for (let i = 0; i < keep; i += 1) picked.push(chunks[Math.floor(i * step)]);
  const out = picked.join('\n\n[…]\n\n').slice(0, budget);
  return { text: out, coverage: Math.min(1, out.length / clean.length), truncated: true };
}

/** Normalise a short answer for lenient comparison (fill-in-the-blank). */
export function normalizeAnswer(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\b(the|a|an)\b/g, ' ')
    .replace(/[^a-z0-9.\-+/^ ]/g, ' ')
    .replace(/(?<!\d)\.|\.(?!\d)/g, ' ') // keep decimal points only
    .replace(/\s+/g, ' ')
    .trim();
}
