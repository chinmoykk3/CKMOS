export const EMBEDDING_DIM = 64;

/**
 * Splits a policy/handbook document into overlapping chunks preserving word boundaries.
 */
export function chunkDocumentText(
  rawText: string,
  chunkSize = 420,
  overlap = 60,
): string[] {
  const cleaned = rawText.replace(/\r\n/g, '\n').replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  if (cleaned.length <= chunkSize) return [cleaned];

  const safeOverlap = Math.min(Math.max(0, overlap), Math.floor(chunkSize / 2));
  const chunks: string[] = [];
  let start = 0;

  while (start < cleaned.length) {
    let end = Math.min(cleaned.length, start + chunkSize);
    if (end < cleaned.length) {
      const lastSpace = cleaned.lastIndexOf(' ', end);
      if (lastSpace > start + Math.floor(chunkSize * 0.5)) {
        end = lastSpace;
      }
    }
    const piece = cleaned.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= cleaned.length) break;
    start = Math.max(start + 1, end - safeOverlap);
  }

  return chunks;
}

function fnv1aHash(token: string, seed = 2166136261): number {
  let h = seed >>> 0;
  for (let i = 0; i < token.length; i += 1) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Deterministic L2-normalized 64-dim local embedding using hashed unigrams + bigrams.
 * Zero external network calls (safe for isolated offline university deployments).
 * Can be swapped for an external embedding provider (e.g. gemini-embedding-001) behind this interface.
 */
export function embedText64(text: string): number[] {
  const vec = new Array<number>(EMBEDDING_DIM).fill(0);
  const tokens = text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);

  if (tokens.length === 0) return vec;

  const features: Array<{ term: string; weight: number }> = [];
  for (let i = 0; i < tokens.length; i += 1) {
    features.push({ term: tokens[i], weight: 1.0 });
    if (i + 1 < tokens.length) {
      features.push({ term: `${tokens[i]}_${tokens[i + 1]}`, weight: 0.7 });
    }
    // Simple prefix stem boost for inflected queries (e.g. "attendance" / "attending")
    if (tokens[i].length >= 5) {
      features.push({ term: `stem:${tokens[i].slice(0, 5)}`, weight: 0.5 });
    }
  }

  for (const { term, weight } of features) {
    const idx = fnv1aHash(term) % EMBEDDING_DIM;
    const sign = (fnv1aHash(term, 1469598103) & 1) === 0 ? 1 : -1;
    vec[idx] += sign * weight;
  }

  let normSq = 0;
  for (let i = 0; i < EMBEDDING_DIM; i += 1) normSq += vec[i] * vec[i];
  const norm = Math.sqrt(normSq);
  if (norm > 0) {
    for (let i = 0; i < EMBEDDING_DIM; i += 1) {
      vec[i] = Number((vec[i] / norm).toFixed(6));
    }
  }

  return vec;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let magA = 0;
  let magB = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}

export function toPgVectorLiteral(vec: number[]): string {
  if (vec.length !== EMBEDDING_DIM) {
    throw new Error(`Expected ${EMBEDDING_DIM}-dim embedding, got ${vec.length}`);
  }
  return `[${vec.map((n) => (Number.isFinite(n) ? n.toFixed(6) : '0.000000')).join(',')}]`;
}

export function isSourceAllowedForRoles(
  allowedRoles: string[],
  actorRoles: string[],
): boolean {
  if (allowedRoles.length === 0) return true;
  if (actorRoles.includes('SUPER_ADMIN')) return true;
  return allowedRoles.some((r) => actorRoles.includes(r));
}
