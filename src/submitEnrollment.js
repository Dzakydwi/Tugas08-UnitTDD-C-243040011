function buildScope(studentId, term) {
  return `${studentId}:${term}`;
}

function buildDeterministicFingerprint({ studentId, classId, term }) {
  // Urutan kunci dibakukan secara eksplisit agar tidak bergantung pada urutan properti input
  return JSON.stringify({
    classId: String(classId),
    studentId: String(studentId),
    term: String(term),
  });
}

export function submitEnrollment(payload, ports) {
  const { studentId, classId, term, idempotencyKey } = payload ?? {};

  // U8-R01: Key harus string 16-64 karakter inklusif sebelum memanggil port mutasi
  if (
    typeof idempotencyKey !== 'string' ||
    idempotencyKey.length < 16 ||
    idempotencyKey.length > 64
  ) {
    return { code: 'INVALID_KEY' };
  }

  // U8-R02: Scope dan fingerprint deterministik
  const scope = buildScope(studentId, term);
  const fingerprint = buildDeterministicFingerprint({ studentId, classId, term });

  // U8-R04 & U8-R05: Cek hasil tersimpan lebih dulu
  const existing = ports.idempotency.find(scope, idempotencyKey);
  if (existing) {
    if (existing.fingerprint !== fingerprint) {
      return { code: 'IDEMPOTENCY_CONFLICT' };
    }
    return { ...existing.result };
  }

  // Klaim sementara untuk key baru
  const reserveResult = ports.idempotency.reserve(scope, idempotencyKey, fingerprint);
  if (reserveResult === 'conflict') {
    const raced = ports.idempotency.find(scope, idempotencyKey);
    if (raced && raced.fingerprint !== fingerprint) {
      return { code: 'IDEMPOTENCY_CONFLICT' };
    }
    if (raced) {
      return { ...raced.result };
    }
    return { code: 'IDEMPOTENCY_CONFLICT' };
  }

  const token = reserveResult;

  // U8-R06: Cek ketersediaan kursi
  const reservation = ports.seat.tryReserve(classId);
  if (reservation === 'full') {
    ports.idempotency.abort(token);
    return { code: 'CLASS_FULL' };
  }

  // U8-R03 & U8-R07: Simpan enrollment dan tangani kegagalan
  try {
    const saved = ports.enrollment.save({ studentId, classId, term });
    const finalResult = {
      code: 'OK',
      enrollmentId: saved.enrollmentId,
    };
    ports.idempotency.complete(token, finalResult);
    return finalResult;
  } catch {
    ports.seat.release(reservation);
    ports.idempotency.abort(token);
    return { code: 'SAVE_FAILED' };
  }
}