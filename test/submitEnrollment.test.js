import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { submitEnrollment } from '../src/submitEnrollment.js';
import { createMemoryPorts } from './doubles/memoryPorts.js';

const VALID_KEY = 'abcdefghijklmnop'; // 16 karakter

describe('submitEnrollment - Paket Kasus U8 v1.0', () => {
  it('UT01: Key baru, kursi ada, satu enrollment berhasil', () => {
    const { ports, state, calls } = createMemoryPorts({ initialSeats: { KLS001: 5 } });

    const res = submitEnrollment(
      {
        studentId: 'MHS001',
        classId: 'KLS001',
        term: '2026-GANJIL',
        idempotencyKey: VALID_KEY,
      },
      ports
    );

    assert.equal(res.code, 'OK');
    assert.equal(res.enrollmentId, 'ENR-001');
    assert.equal(state.getSeats('KLS001'), 4);
    assert.equal(state.getEnrollments().length, 1);
    assert.equal(calls.save, 1);
    assert.equal(calls.complete, 1);
  });


});