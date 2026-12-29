import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCursorPage,
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
  parseCursorPagination,
} from './pagination';

describe('cursor pagination guard', () => {
  it('uses default limit when omitted', () => {
    const res = parseCursorPagination();
    assert.equal(res.limit, DEFAULT_PAGE_LIMIT);
    assert.equal(res.cursor, undefined);
  });

  it('caps excessive limits to MAX_PAGE_LIMIT', () => {
    const res = parseCursorPagination(5000, 'abc');
    assert.equal(res.limit, MAX_PAGE_LIMIT);
    assert.equal(res.cursor, 'abc');
  });

  it('rejects non-positive or non-integer limits', () => {
    assert.throws(() => parseCursorPagination(0));
    assert.throws(() => parseCursorPagination(-5));
    assert.throws(() => parseCursorPagination('abc'));
  });

  it('builds cursor metadata from limit + 1 rows', () => {
    const rows = [{ id: '1' }, { id: '2' }, { id: '3' }];
    const page = buildCursorPage(rows, 2);
    assert.equal(page.data.length, 2);
    assert.equal(page.pagination.hasMore, true);
    assert.equal(page.pagination.nextCursor, '2');

    const last = buildCursorPage([{ id: '3' }], 2);
    assert.equal(last.data.length, 1);
    assert.equal(last.pagination.hasMore, false);
    assert.equal(last.pagination.nextCursor, null);
  });
});
