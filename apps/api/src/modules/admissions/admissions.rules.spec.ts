import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildApplicationNumber,
  canTransitionAdmissionStatus,
  computeMissingDocuments,
  DEFAULT_REQUIRED_DOCS,
  normalizeDocCodes,
} from './admissions.rules';

test('computeMissingDocuments detects missing required documents accurately', () => {
  assert.deepEqual(normalizeDocCodes([' id_proof ', 'ID_PROOF', 'high school marksheet']), [
    'ID_PROOF',
    'HIGH_SCHOOL_MARKSHEET',
  ]);
  const missing = computeMissingDocuments(['id_proof']);
  assert.deepEqual(missing, ['HIGH_SCHOOL_MARKSHEET', 'TRANSFER_CERTIFICATE']);
  assert.deepEqual(computeMissingDocuments([...DEFAULT_REQUIRED_DOCS]), []);
});

test('canTransitionAdmissionStatus enforces valid admission lifecycle', () => {
  assert.equal(canTransitionAdmissionStatus('SUBMITTED', 'UNDER_REVIEW'), true);
  assert.equal(canTransitionAdmissionStatus('SUBMITTED', 'DOCUMENTS_PENDING'), true);
  assert.equal(canTransitionAdmissionStatus('SUBMITTED', 'ENROLLED'), false);
  assert.equal(canTransitionAdmissionStatus('UNDER_REVIEW', 'APPROVED'), true);
  assert.equal(canTransitionAdmissionStatus('APPROVED', 'ENROLLED'), true);
  assert.equal(canTransitionAdmissionStatus('REJECTED', 'APPROVED'), false);
  assert.equal(canTransitionAdmissionStatus('ENROLLED', 'REJECTED'), false);
});

test('buildApplicationNumber produces consistent uppercase IDs', () => {
  assert.equal(buildApplicationNumber(2026, 'cse', 'ab12cd'), 'ADM2026-CSE-AB12CD');
});
