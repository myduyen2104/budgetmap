import { ConflictException } from '@nestjs/common';
import { createHash } from 'node:crypto';

export function requestHash(value: Record<string, unknown>) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function ensureSameRequest(
  savedHash: string | null,
  incomingHash: string,
) {
  if (savedHash !== incomingHash) {
    throw new ConflictException('IDEMPOTENCY_KEY_REUSED');
  }
}

export function isUniqueConstraintError(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
}
