import crypto from 'node:crypto';

export function hashAuthToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}
