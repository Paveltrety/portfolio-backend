import { createHash, randomBytes } from 'node:crypto';
import { Request } from 'express';

export const randomToken = () => randomBytes(32).toString('base64url');
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
export const tokenFormat = (token: unknown): token is string => typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);
export const pkceChallenge = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');

export function getBearerToken(req: Request): string | null {
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(req.get('Authorization') ?? '');
  return match?.[1] ?? null;
}
