function buildScope(studentId, term) {
  return `${studentId}:${term}`;
}

function buildDeterministicFingerprint({ studentId, classId, term }) {
  return JSON.stringify({
    classId: String(classId),
    studentId: String(studentId),
    term: String(term),
  });
}

export function submitEnrollment(payload, ports) {
  const { studentId, classId, term, idempotencyKey } = payload ?? {};

  if (
    typeof idempotencyKey !== 'string' ||
    idempotencyKey.length < 16 ||
    idempotencyKey.length > 64
  ) {
    return { code: 'INVALID_KEY' };
  }

  const scope = buildScope(studentId, term);
  const fingerprint = buildDeterministicFingerprint({ studentId, classId, term });

  const token = ports.idempotency.reserve(scope, idempotencyKey, fingerprint);
  const reservation = ports.seat.tryReserve(classId);
  if (reservation === 'full') {
    ports.idempotency.abort(token);
    return { code: 'CLASS_FULL' };
  }

  try {
    const saved = ports.enrollment.save({ studentId, classId, term });
    const finalResult = { code: 'OK', enrollmentId: saved.enrollmentId };
    ports.idempotency.complete(token, finalResult);
    return finalResult;
  } catch {
    ports.seat.release(reservation);
    ports.idempotency.abort(token);
    return { code: 'SAVE_FAILED' };
  }
}