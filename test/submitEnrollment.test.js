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

  it('UT02: Replay key dan payload sama mengembalikan hasil pertama tanpa efek tambahan', () => {
    const { ports, state, calls } = createMemoryPorts({ initialSeats: { KLS001: 5 } });

    const first = submitEnrollment(
      {
        studentId: 'MHS001',
        classId: 'KLS001',
        term: '2026-GANJIL',
        idempotencyKey: VALID_KEY,
      },
      ports
    );

    // Kirim ulang dengan urutan properti berbeda untuk menguji fingerprint deterministik (U8-R02)
    const replay = submitEnrollment(
      {
        idempotencyKey: VALID_KEY,
        term: '2026-GANJIL',
        classId: 'KLS001',
        studentId: 'MHS001',
      },
      ports
    );

    assert.deepEqual(replay, first);
    assert.equal(state.getSeats('KLS001'), 4);
    assert.equal(state.getEnrollments().length, 1);
    assert.equal(calls.tryReserve, 1);
    assert.equal(calls.save, 1);
  });

  it('UT03: Key sama, classId berbeda menghasilkan conflict dan tidak mengubah hasil pertama', () => {
    const { ports, state, calls } = createMemoryPorts({
      initialSeats: { KLS001: 5, KLS002: 5 },
    });

    const first = submitEnrollment(
      {
        studentId: 'MHS001',
        classId: 'KLS001',
        term: '2026-GANJIL',
        idempotencyKey: VALID_KEY,
      },
      ports
    );

    const conflict = submitEnrollment(
      {
        studentId: 'MHS001',
        classId: 'KLS002',
        term: '2026-GANJIL',
        idempotencyKey: VALID_KEY,
      },
      ports
    );

    assert.deepEqual(conflict, { code: 'IDEMPOTENCY_CONFLICT' });
    assert.equal(state.getSeats('KLS001'), 4);
    assert.equal(state.getSeats('KLS002'), 5);
    assert.equal(state.getEnrollments().length, 1);
    assert.equal(calls.save, 1);
    assert.deepEqual(state.getCompletedResult('MHS001:2026-GANJIL', VALID_KEY), first);
  });

  it('UT04: Kelas penuh tidak membuat enrollment dan key dapat dicoba lagi jika kursi tersedia', () => {
    const { ports, state, calls } = createMemoryPorts({ initialSeats: { KLS001: 0 } });

    const res = submitEnrollment(
      {
        studentId: 'MHS001',
        classId: 'KLS001',
        term: '2026-GANJIL',
        idempotencyKey: VALID_KEY,
      },
      ports
    );

    assert.deepEqual(res, { code: 'CLASS_FULL' });
    assert.equal(state.getSeats('KLS001'), 0);
    assert.equal(state.getEnrollments().length, 0);
    assert.equal(calls.save, 0);
    assert.equal(calls.complete, 0);
    assert.equal(state.getActiveClaimsCount(), 0);
  });

  it('UT05: Save gagal setelah reservasi, kursi dilepas sekali dan klaim key dibersihkan', () => {
    const { ports, state, calls } = createMemoryPorts({
      initialSeats: { KLS001: 3 },
      failSaveOnAttempt: 1,
    });

    const res = submitEnrollment(
      {
        studentId: 'MHS001',
        classId: 'KLS001',
        term: '2026-GANJIL',
        idempotencyKey: VALID_KEY,
      },
      ports
    );

    assert.deepEqual(res, { code: 'SAVE_FAILED' });
    assert.equal(state.getSeats('KLS001'), 3);
    assert.equal(state.getEnrollments().length, 0);
    assert.equal(calls.tryReserve, 1);
    assert.equal(calls.release, 1);
    assert.equal(calls.abort, 1);
    assert.equal(calls.complete, 0);
    assert.equal(state.getActiveClaimsCount(), 0);
  });

  it('UT06: Retry setelah save gagal dapat berhasil tanpa kehilangan atau menggandakan kursi', () => {
    const { ports, state, calls } = createMemoryPorts({
      initialSeats: { KLS001: 3 },
      failSaveOnAttempt: 1,
    });

    const failed = submitEnrollment(
      {
        studentId: 'MHS001',
        classId: 'KLS001',
        term: '2026-GANJIL',
        idempotencyKey: VALID_KEY,
      },
      ports
    );
    assert.deepEqual(failed, { code: 'SAVE_FAILED' });

    const retried = submitEnrollment(
      {
        studentId: 'MHS001',
        classId: 'KLS001',
        term: '2026-GANJIL',
        idempotencyKey: VALID_KEY,
      },
      ports
    );

    assert.deepEqual(retried, { code: 'OK', enrollmentId: 'ENR-001' });
    assert.equal(state.getSeats('KLS001'), 2);
    assert.equal(state.getEnrollments().length, 1);
    assert.equal(calls.release, 1);
  });

  it('UT07: Panjang key 15 ditolak tanpa mutasi', () => {
    const { ports, state, calls } = createMemoryPorts({ initialSeats: { KLS001: 5 } });
    const key15 = 'a'.repeat(15);

    const res = submitEnrollment(
      {
        studentId: 'MHS001',
        classId: 'KLS001',
        term: '2026-GANJIL',
        idempotencyKey: key15,
      },
      ports
    );

    assert.deepEqual(res, { code: 'INVALID_KEY' });
    assert.equal(state.getSeats('KLS001'), 5);
    assert.equal(calls.find, 0);
    assert.equal(calls.reserve, 0);
    assert.equal(calls.tryReserve, 0);
    assert.equal(calls.save, 0);
  });

  it('UT08: Panjang key 16 diterima jika syarat lain sah', () => {
    const { ports, state } = createMemoryPorts({ initialSeats: { KLS001: 5 } });
    const key16 = 'b'.repeat(16);

    const res = submitEnrollment(
      {
        studentId: 'MHS001',
        classId: 'KLS001',
        term: '2026-GANJIL',
        idempotencyKey: key16,
      },
      ports
    );

    assert.equal(res.code, 'OK');
    assert.equal(state.getSeats('KLS001'), 4);
  });

  it('UT09: Panjang key 64 diterima jika syarat lain sah', () => {
    const { ports, state } = createMemoryPorts({ initialSeats: { KLS001: 5 } });
    const key64 = 'c'.repeat(64);

    const res = submitEnrollment(
      {
        studentId: 'MHS001',
        classId: 'KLS001',
        term: '2026-GANJIL',
        idempotencyKey: key64,
      },
      ports
    );

    assert.equal(res.code, 'OK');
    assert.equal(state.getSeats('KLS001'), 4);
  });

  it('UT10: Panjang key 65 ditolak tanpa mutasi', () => {
    const { ports, state, calls } = createMemoryPorts({ initialSeats: { KLS001: 5 } });
    const key65 = 'd'.repeat(65);

    const res = submitEnrollment(
      {
        studentId: 'MHS001',
        classId: 'KLS001',
        term: '2026-GANJIL',
        idempotencyKey: key65,
      },
      ports
    );

    assert.deepEqual(res, { code: 'INVALID_KEY' });
    assert.equal(state.getSeats('KLS001'), 5);
    assert.equal(calls.find, 0);
    assert.equal(calls.reserve, 0);
    assert.equal(calls.tryReserve, 0);
    assert.equal(calls.save, 0);
  });

  it('UT11: Nilai key sama pada mahasiswa atau term berbeda tidak saling mengambil hasil', () => {
    const { ports, state } = createMemoryPorts({ initialSeats: { KLS001: 5 } });

    const res1 = submitEnrollment(
      {
        studentId: 'MHS001',
        classId: 'KLS001',
        term: '2026-GANJIL',
        idempotencyKey: VALID_KEY,
      },
      ports
    );

    const resDiffStudent = submitEnrollment(
      {
        studentId: 'MHS002',
        classId: 'KLS001',
        term: '2026-GANJIL',
        idempotencyKey: VALID_KEY,
      },
      ports
    );

    const resDiffTerm = submitEnrollment(
      {
        studentId: 'MHS001',
        classId: 'KLS001',
        term: '2026-GENAP',
        idempotencyKey: VALID_KEY,
      },
      ports
    );

    assert.equal(res1.enrollmentId, 'ENR-001');
    assert.equal(resDiffStudent.enrollmentId, 'ENR-002');
    assert.equal(resDiffTerm.enrollmentId, 'ENR-003');
    assert.equal(state.getEnrollments().length, 3);
    assert.equal(state.getSeats('KLS001'), 2);
  });

  it('UT12: Replay tetap mengembalikan hasil pertama walau double seat sekarang menyatakan penuh', () => {
    // Hanya tersedia 1 kursi; setelah enrollment pertama, kursi menjadi 0 (penuh)
    const { ports, state, calls } = createMemoryPorts({ initialSeats: { KLS001: 1 } });

    const first = submitEnrollment(
      {
        studentId: 'MHS001',
        classId: 'KLS001',
        term: '2026-GANJIL',
        idempotencyKey: VALID_KEY,
      },
      ports
    );
    assert.equal(first.code, 'OK');
    assert.equal(state.getSeats('KLS001'), 0);

    const replayWhenFull = submitEnrollment(
      {
        studentId: 'MHS001',
        classId: 'KLS001',
        term: '2026-GANJIL',
        idempotencyKey: VALID_KEY,
      },
      ports
    );

    assert.deepEqual(replayWhenFull, first);
    assert.equal(calls.tryReserve, 1);
    assert.equal(calls.save, 1);
  });
});