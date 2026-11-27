export function createMemoryPorts({
  initialSeats = { KLS001: 10 },
  failSaveOnAttempt = null, // angka percobaan ke-n yang dipaksa gagal (misal: 1)
} = {}) {
  const seats = new Map(Object.entries(initialSeats));
  const enrollments = [];
  // key map: `${scope}::${key}` -> { status: 'PENDING' | 'COMPLETED', token, fingerprint, result }
  const idempotencyStore = new Map();

  let tokenCounter = 0;
  let enrollmentCounter = 0;
  let saveAttempts = 0;

  const calls = {
    find: 0,
    reserve: 0,
    complete: 0,
    abort: 0,
    tryReserve: 0,
    save: 0,
    release: 0,
  };

  const ports = {
    idempotency: {
      find(scope, key) {
        calls.find += 1;
        const entry = idempotencyStore.get(`${scope}::${key}`);
        if (!entry || entry.status !== 'COMPLETED') {
          return null;
        }
        return {
          fingerprint: entry.fingerprint,
          result: { ...entry.result },
        };
      },

      reserve(scope, key, fingerprint) {
        calls.reserve += 1;
        const compositeKey = `${scope}::${key}`;
        if (idempotencyStore.has(compositeKey)) {
          return 'conflict';
        }
        tokenCounter += 1;
        const token = `TOK-${tokenCounter}`;
        idempotencyStore.set(compositeKey, {
          status: 'PENDING',
          token,
          fingerprint,
          result: null,
        });
        return token;
      },

      complete(token, result) {
        calls.complete += 1;
        for (const [compositeKey, entry] of idempotencyStore.entries()) {
          if (entry.token === token) {
            idempotencyStore.set(compositeKey, {
              ...entry,
              status: 'COMPLETED',
              result: { ...result },
            });
            return;
          }
        }
        throw new Error(`Invalid token: ${token}`);
      },

      abort(token) {
        calls.abort += 1;
        for (const [compositeKey, entry] of idempotencyStore.entries()) {
          if (entry.token === token) {
            idempotencyStore.delete(compositeKey);
            return;
          }
        }
      },
    },

    seat: {
      tryReserve(classId) {
        calls.tryReserve += 1;
        const available = seats.get(classId) ?? 0;
        if (available <= 0) {
          return 'full';
        }
        seats.set(classId, available - 1);
        return { reservationId: `RES-${classId}-${Date.now()}`, classId };
      },

      release(reservation) {
        calls.release += 1;
        const current = seats.get(reservation.classId) ?? 0;
        seats.set(reservation.classId, current + 1);
      },
    },

    enrollment: {
      save(record) {
        calls.save += 1;
        saveAttempts += 1;
        if (failSaveOnAttempt === saveAttempts) {
          throw new Error('SIMULATED_DB_WRITE_ERROR');
        }
        enrollmentCounter += 1;
        const saved = {
          enrollmentId: `ENR-${String(enrollmentCounter).padStart(3, '0')}`,
          ...record,
        };
        enrollments.push(saved);
        return saved;
      },
    },
  };

  return {
    ports,
    state: {
      getSeats: (classId) => seats.get(classId) ?? 0,
      getEnrollments: () => [...enrollments],
      getActiveClaimsCount: () => idempotencyStore.size,
      getCompletedResult: (scope, key) =>
        idempotencyStore.get(`${scope}::${key}`)?.result ?? null,
    },
    calls,
  };
}