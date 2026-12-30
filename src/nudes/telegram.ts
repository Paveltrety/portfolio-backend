import { createRemoteJWKSet, jwtVerify } from 'jose';
import { NudesConfig } from './config';
import { pkceChallenge } from './tokens';

const ISSUER = 'https://oauth.telegram.org';
const jwks = createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks.json`), { timeoutDuration: 5_000 });

const callbackUrl = (config: NudesConfig) => `${config.apiOrigin}/api/nudes/auth/callback`;

export function telegramAuthUrl(config: NudesConfig, state: string, verifier: string): string {
  const url = new URL(`${ISSUER}/auth`);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: callbackUrl(config),
    response_type: 'code',
    scope: 'openid profile', // profile contains the verified numeric Telegram user ID.
    state,
    code_challenge: pkceChallenge(verifier),
    code_challenge_method: 'S256',
  }).toString();
  return url.toString();
}

export async function exchangeTelegramCode(config: NudesConfig, code: string, verifier: string): Promise<string> {
  const response = await fetch(`${ISSUER}/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: callbackUrl(config),
      client_id: config.clientId,
      code_verifier: verifier,
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('Telegram login failed');
  const result = (await response.json()) as { id_token?: unknown };
  if (typeof result.id_token !== 'string' || result.id_token.length > 16_384) throw new Error('Missing ID token');
  const { payload } = await jwtVerify(result.id_token, jwks, {
    algorithms: ['RS256'],
    issuer: ISSUER,
    audience: config.clientId,
    requiredClaims: ['sub', 'iat', 'exp', 'id'],
    maxTokenAge: '10m',
    clockTolerance: '30s',
  });
  // Do not accept tokens issued for multiple clients or use a username / unverified client ID.
  if (payload.aud !== config.clientId && !(Array.isArray(payload.aud) && payload.aud.length === 1 && payload.aud[0] === config.clientId)) {
    throw new Error('Invalid audience');
  }
  if (payload.azp !== undefined && payload.azp !== config.clientId) throw new Error('Invalid authorized party');
  const id = payload.id;
  if (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) return String(id);
  if (typeof id === 'string' && /^[1-9]\d{0,19}$/.test(id)) return id;
  throw new Error('Invalid Telegram user ID');
}
