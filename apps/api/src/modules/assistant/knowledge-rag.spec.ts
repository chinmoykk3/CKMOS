import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  chunkDocumentText,
  cosineSimilarity,
  EMBEDDING_DIM,
  embedText64,
  isSourceAllowedForRoles,
  toPgVectorLiteral,
} from './knowledge-rag.util';

test('chunkDocumentText splits long text with overlap and preserves words', () => {
  const short = chunkDocumentText('Minimum attendance is 75 percent.');
  assert.deepEqual(short, ['Minimum attendance is 75 percent.']);

  const long = Array.from({ length: 120 }, (_, i) => `policyword${i}`).join(' ');
  const chunks = chunkDocumentText(long, 200, 40);
  assert.ok(chunks.length >= 4);
  for (const c of chunks) {
    assert.ok(c.length <= 210);
  }
});

test('embedText64 ranks semantically matching text above unrelated text', () => {
  const q = embedText64('minimum attendance requirement for exams');
  const relevant = embedText64('Students must maintain 75% minimum attendance to sit for semester exams.');
  const unrelated = embedText64('Hostel mess breakfast timings are 7:30 AM to 9:00 AM daily.');

  assert.equal(q.length, EMBEDDING_DIM);
  assert.ok(cosineSimilarity(q, relevant) > cosineSimilarity(q, unrelated));

  const literal = toPgVectorLiteral(q);
  assert.ok(literal.startsWith('[') && literal.endsWith(']'));
  assert.equal(literal.split(',').length, EMBEDDING_DIM);
});

test('isSourceAllowedForRoles restricts confidential sources before LLM retrieval', () => {
  assert.equal(isSourceAllowedForRoles([], ['STUDENT']), true);
  assert.equal(isSourceAllowedForRoles(['FACULTY', 'HOD'], ['STUDENT']), false);
  assert.equal(isSourceAllowedForRoles(['FACULTY', 'HOD'], ['FACULTY']), true);
  assert.equal(isSourceAllowedForRoles(['FINANCE_OFFICER'], ['SUPER_ADMIN']), true);
});
